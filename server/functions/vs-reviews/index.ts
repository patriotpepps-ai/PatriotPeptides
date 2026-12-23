// vs-reviews: verified review intake + owner moderation for Vial Street.
// POST multipart (submit) or JSON {action, key, ...} (owner tools).
import { serviceKey } from "../_shared/keys.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const TAGS = new Set(["Fast shipping", "Well packaged", "Matches lab report", "Helpful support", "Would buy again", "Slow shipping", "Order problem", "Hard to reach"]);
const OK_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"]);

async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function isOwner(key: unknown) {
  if (typeof key !== "string" || !key) return false;
  const { data } = await sb.from("pf_secrets").select("v").eq("k", "admin_key").maybeSingle();
  return !!data && data.v === key;
}

async function submit(req: Request) {
  const f = await req.formData();
  const g = (k: string) => String(f.get(k) ?? "").trim();
  const vendor = g("vendor"), stars = parseInt(g("stars"), 10), name = g("name").slice(0, 40), order = g("order"), email = g("email").slice(0, 120);
  const body = g("body").slice(0, 2000) || null, peptide = g("peptide").slice(0, 80) || null;
  let tags: string[] = []; try { tags = (JSON.parse(g("tags") || "[]") as string[]).filter(t => TAGS.has(t)).slice(0, 8); } catch { /* ignore */ }
  const file = f.get("receipt");
  if (!vendor || !(stars >= 1 && stars <= 5)) return json({ error: "Pick a seller and a star rating." }, 400);
  if (!name) return json({ error: "Add the name to show on your review." }, 400);
  if (order.length < 3) return json({ error: "Add your order number from the receipt." }, 400);
  if (!(file instanceof File) || !file.size) return json({ error: "Add a photo or screenshot of your receipt." }, 400);
  if (file.size > 10 * 1024 * 1024) return json({ error: "That file is over 10 MB. Try a screenshot instead." }, 400);
  if (file.type && !OK_TYPES.has(file.type)) return json({ error: "Use a photo, screenshot or PDF of your receipt." }, 400);

  const { data: v } = await sb.from("market_vendors").select("id").eq("id", vendor).maybeSingle();
  if (!v) return json({ error: "We couldn't find that seller." }, 400);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "?";
  const ipHash = await sha("vs-ip:" + ip);
  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await sb.from("vs_reviews").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", since);
  if ((count ?? 0) >= 5) return json({ error: "You've sent several reviews today. Try again tomorrow." }, 429);

  const orderHash = await sha(vendor + ":" + order.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const { data: row, error } = await sb.from("vs_reviews").insert({ vendor_id: vendor, stars, tags, body, peptide, display_name: name, email: email || null, order_hash: orderHash, ip_hash: ipHash }).select("id").single();
  if (error) return json({ error: error.code === "23505" ? "A review for this order is already in." : "Couldn't save your review. Try again." }, error.code === "23505" ? 409 : 500);

  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
  const path = `${row.id}.${ext}`;
  const up = await sb.storage.from("vs-receipts").upload(path, file, { contentType: file.type || "application/octet-stream" });
  if (up.error) { await sb.from("vs_reviews").delete().eq("id", row.id); return json({ error: "Couldn't upload your receipt. Try again." }, 500); }
  await sb.from("vs_reviews").update({ receipt_path: path }).eq("id", row.id);
  return json({ ok: true, id: row.id });
}

async function owner(b: Record<string, unknown>) {
  if (!(await isOwner(b.key))) return json({ error: "not authorized" }, 401);
  if (b.action === "pending") {
    const { data } = await sb.from("vs_reviews").select("id,vendor_id,stars,tags,body,peptide,display_name,email,receipt_path,created_at").eq("status", "pending").order("created_at").limit(50);
    const out = [];
    for (const r of data ?? []) {
      let url = null;
      if (r.receipt_path) { const s = await sb.storage.from("vs-receipts").createSignedUrl(r.receipt_path, 3600); url = s.data?.signedUrl ?? null; }
      out.push({ ...r, receipt_url: url });
    }
    return json({ reviews: out });
  }
  if (b.action === "approve" || b.action === "reject") {
    const id = Number(b.id);
    const { data: r } = await sb.from("vs_reviews").select("receipt_path").eq("id", id).maybeSingle();
    if (!r) return json({ error: "not found" }, 404);
    // Receipt is deleted once a decision is made; only a hash of the order number is kept to block duplicates.
    if (r.receipt_path) await sb.storage.from("vs-receipts").remove([r.receipt_path]);
    await sb.from("vs_reviews").update({ status: b.action === "approve" ? "approved" : "rejected", reject_reason: b.action === "reject" ? String(b.reason ?? "").slice(0, 200) || null : null, decided_at: new Date().toISOString(), receipt_path: null, email: null }).eq("id", id);
    return json({ ok: true });
  }
  return json({ error: "unknown action" }, 400);
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const ct = req.headers.get("content-type") || "";
    if (ct.includes("multipart/form-data")) return await submit(req);
    return await owner(await req.json());
  } catch (e) { return json({ error: String((e as Error).message || e) }, 500); }
});
