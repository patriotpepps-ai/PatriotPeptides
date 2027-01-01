// ppu-order-intake (Dec 27 2026): keeps orders that vendors email in, so the owner can approve them.
//   POST from Resend (event email.received, signed) -> reads the email and saves it in ppu_order_intake. Nothing is ordered or charged.
//   POST {action:"check"} + x-hook-key -> says whether the Resend key may receive mail (status codes only).
//   POST {action:"setup"} + x-hook-key -> creates the Resend webhook once and keeps its signing secret in pst_app_secrets.
//   POST {action:"domain"} + x-hook-key -> adds the site's domain to this Resend account if needed and lists its DNS records (public values).
//   POST {action:"domain_verify"} + x-hook-key -> asks Resend to check those records.
//   POST {action:"domain_link"} + x-hook-key -> Resend's link where the owner signs in at their website company and approves those records.
// The sending key can't receive mail, so this uses its own secret, RESEND_INBOUND_KEY.
// Only senders in ppu_intake_senders are read. Anyone else's email is dropped, keeping just the address and subject for 30 days.
// Deploy with verify_jwt off (it checks the signature or the hook key itself).
import { serviceKey, hookOk } from "../_shared/keys.ts";
import { signedOk, htmlToText, addressOf, readOrder } from "./core.mjs";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
const json = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const resend = (path: string, init: RequestInit = {}) => fetch(`https://api.resend.com${path}`, { ...init, headers: { Authorization: `Bearer ${(Deno.env.get("RESEND_INBOUND_KEY") || "").trim()}`, "Content-Type": "application/json" } });
const secret = async () => String((await admin.from("pst_app_secrets").select("value").eq("key", "intake_webhook_secret").maybeSingle()).data?.value || "");
const DOMAIN = "mail.patriotpeptides-usa.com"; // the main domain is registered on another Resend account, so the site sends from this one
const SELF = `${Deno.env.get("SUPABASE_URL")}/functions/v1/ppu-order-intake`;

async function setup(action: string) {
  if (action === "check") {
    const [rec, hooks, dom] = await Promise.all([resend("/emails/receiving?limit=1"), resend("/webhooks"), resend("/domains")]);
    const domains = dom.ok ? ((await dom.json().catch(() => ({})))?.data || []).map((d: any) => `${d.name} ${d.status}`) : `error ${dom.status}`; // the sending domains on this Resend account
    const name = async (r: Response) => r.ok ? null : String((await r.json().catch(() => ({})))?.name || "error");
    const k = Deno.env.get("RESEND_INBOUND_KEY") || ""; // yes or no answers only, never the key
    return json(200, { domains, key_set: !!k, key_shape_ok: /^re_[A-Za-z0-9_]{20,}$/.test(k), key_has_spaces: /\s/.test(k), receiving: rec.status, receiving_error: await name(rec), webhooks: hooks.status, webhooks_error: await name(hooks), saved_secret: !!(await secret()) });
  }
  if (["domain", "domain_verify", "domain_link"].includes(action)) { // the site's own domain on this Resend account: add it once, list its DNS records, ask Resend to look at them
    const list = await resend("/domains"), all = (await list.json().catch(() => ({})))?.data || [];
    if (!list.ok) return json(502, { error: `domains ${list.status}` });
    let id = all.find((d: any) => d.name === DOMAIN)?.id;
    if (!id && action === "domain") {
      const r = await resend("/domains", { method: "POST", body: JSON.stringify({ name: DOMAIN }) }), d = await r.json().catch(() => ({}));
      if (!r.ok) return json(502, { error: String(d?.name || "not added"), message: String(d?.message || "").slice(0, 300), status: r.status });
      id = d.id;
    }
    if (!id) return json(404, { error: "domain not added yet" });
    if (action === "domain_verify") { const v = await resend(`/domains/${id}/verify`, { method: "POST" }); if (!v.ok) return json(502, { error: `verify ${v.status}` }); }
    if (action === "domain_link") { const l = await resend(`/domains/${id}/connect-link`); return json(200, { status: l.status, link: await l.json().catch(() => null) }); }
    const g = await (await resend(`/domains/${id}`)).json();
    return json(200, { domain: g.name, status: g.status, region: g.region, records: g.records });
  }
  if (await secret()) return json(200, { ok: true, already: true });
  const r = await resend("/webhooks", { method: "POST", body: JSON.stringify({ endpoint: SELF, events: ["email.received"] }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.signing_secret) return json(502, { error: String(d?.name || "webhook not created"), status: r.status });
  const { error } = await admin.from("pst_app_secrets").upsert({ key: "intake_webhook_secret", value: d.signing_secret }, { onConflict: "key" });
  return error ? json(500, { error: "secret not saved" }) : json(200, { ok: true });
}

Deno.serve(async req => {
  try {
    if (req.method !== "POST") return json(405, { error: "POST only" });
    const body = await req.text();
    if (body.length > 1_000_000) return json(413, { error: "too big" });
    let p: any; try { p = JSON.parse(body); } catch { return json(400, { error: "bad json" }); }
    if (["check", "setup", "domain", "domain_verify", "domain_link"].includes(p?.action)) return (await hookOk(req)) ? await setup(p.action) : json(401, { error: "bad hook key" });
    if (!(await signedOk(await secret(), req.headers, body))) return json(401, { error: "bad signature" });
    const id = String(p?.data?.email_id || "");
    if (p?.type !== "email.received" || !/^[0-9a-f-]{36}$/i.test(id)) return json(200, { skipped: true });
    const r = await resend(`/emails/receiving/${id}`);
    if (!r.ok) return json(502, { error: "email not readable yet" }); // Resend tries again later
    const m = await r.json(), from = addressOf(m.from || p.data.from), subject = String(m.subject || p.data.subject || "").slice(0, 300);
    const { data: who, error: e1 } = await admin.from("ppu_intake_senders").select("tier").eq("email", from).eq("active", true).maybeSingle();
    if (e1) return json(500, { error: "sender not checked" });
    let row: Record<string, unknown> = { email_id: id, from, subject };
    if (who) {
      const { data: prices, error: e2 } = await admin.from("ppu_partner_prices").select("sku,name,amount,pack,price,old_price").eq("tier", who.tier).eq("active", true).order("sort").range(0, 1999);
      if (e2) return json(500, { error: "prices not read" });
      // Jan 1 2027: people in the old program keep their own prices (99bu)
      const { data: old } = await admin.from("ppu_partners").select("id").ilike("email", from.replace(/[\\%_]/g, "\\$&")).eq("old_terms", true).limit(1);
      if (old?.length) for (const x of prices || []) if (x.old_price != null) x.price = x.old_price;
      const text = String(m.text || "").trim() || htmlToText(m.html), { items, unread } = readOrder(text, prices || []);
      row = { ...row, body: text.slice(0, 20000), items, unread, files: Array.isArray(m.attachments) ? m.attachments.length : 0 };
    }
    const { error } = await admin.rpc("ppu_order_intake_add", { p: row });
    if (error) return json(500, { error: "not saved" });
    return json(200, { ok: true });
  } catch { return json(500, { error: "error" }); }
});
