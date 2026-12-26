// Patriot Peptides USA · pst-gsa (Nov 6 2026, ported from Pep Shop Texas v545/v546): the bridge to Gold Standard Analytics.
//
// 1) Webhook (Gold Standard → here). Signed with HMAC-SHA256 over "<t>.<raw body>" in X-GSA-Signature
//    (t=<unix seconds>,v1=<hex>); deduped on X-GSA-Event-Id. A published certificate is matched to a
//    product by the item # written in its lot ("PP-2-TZ-20MG · vendor lot": any of Jeff's product codes) and attached
//    to that product's lab report link. Without an item #, a name match becomes a suggestion Jeff approves with one tap.
//    Jeff's product names are code names (PP-2-TZ, PP-WLV…), so ALIAS maps them to the compound Gold Standard reports.
//    A sample number from a posted test (PPT-0012, Dec 18 2026) is matched first: it files the certificate on the test, the product and the test's batch.
//    Next, a received batch number (PP-2612-016) names the product and the exact batch. Then Jeff's product codes, then a name match.
//    A failed or retracted certificate is never attached. Every outcome lands in the owners' bell.
// 2) Owner actions (owner app → here, signed-in owner only): connect, status, attach, dismiss, and
//    ordering tests (catalog, quote + shipping price, order with the item # on each sample's lot).
//
// Secrets: GSA_API_KEY (Edge Function secret) or, if that isn't set, pst_app_secrets 'gsa_api_key' (RLS on, service role only). The webhook signing secret Gold Standard returns when we
// connect is kept in public.pst_app_secrets (key 'gsa_webhook_secret'), like the existing hook key.
// Deploy with "Verify JWT" OFF: Gold Standard can't send a Supabase login; owner actions check the
// caller's login against admin_users here instead.
import { serviceKey } from "../_shared/keys.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const SB_URL = Deno.env.get("SUPABASE_URL")!, SRK = serviceKey();
const ENV_KEY = Deno.env.get("GSA_API_KEY") || ""; // else pst_app_secrets.gsa_api_key, read on every call so a new key works right away
const apiKey = async () => ENV_KEY || await secret("gsa_api_key");
const GSA = "https://www.goldstandardanalytics.com", API = `${GSA}/api/v1/agent`;
const SELF = `${SB_URL}/functions/v1/pst-gsa`;
const db = createClient(SB_URL, SRK, { auth: { persistSession: false } });

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const now = () => new Date().toISOString();
const idem = (p: string) => `pst-${p}-${crypto.randomUUID()}`;

/* ---------- Gold Standard API ---------- */
class GsaError extends Error { status = 0; code = ""; details: unknown = null; }
async function gsa(path: string, init: RequestInit & { idemKey?: string } = {}) {
  const KEY = await apiKey();
  if (!KEY) { const e = new GsaError("The Gold Standard key (GSA_API_KEY) isn't set on the server yet."); e.status = 500; throw e; }
  const headers: Record<string, string> = { Authorization: `Bearer ${KEY}`, Accept: "application/json", "Content-Type": "application/json" };
  if (init.idemKey) headers["Idempotency-Key"] = init.idemKey;
  const r = await fetch(API + path, { ...init, headers });
  const ct = r.headers.get("content-type") || "";
  if (r.ok && /pdf/i.test(ct)) return { pdfBase64: btoa(String.fromCharCode(...new Uint8Array(await r.arrayBuffer()))) };
  const t = await r.text(); let j: any; try { j = t ? JSON.parse(t) : {}; } catch { j = { raw: t.slice(0, 500) }; }
  if (!r.ok) { const e = new GsaError(j?.error?.message || `Gold Standard answered ${r.status}`); e.status = r.status; e.code = j?.error?.code || ""; e.details = j?.error?.details ?? null; throw e; }
  return j;
}
const unwrap = (j: any) => (j && typeof j === "object" && "data" in j && j.data && typeof j.data === "object" ? j.data : j);

/* ---------- small helpers ---------- */
const secret = async (k: string) => (await db.from("pst_app_secrets").select("value").eq("key", k).maybeSingle()).data?.value || "";
const setSecret = (k: string, v: string) => db.from("pst_app_secrets").upsert({ key: k, value: v }, { onConflict: "key" });
async function hmacHex(key: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg)))].map(b => b.toString(16).padStart(2, "0")).join("");
}
const safeEq = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

// Jeff's code names → the compound Gold Standard writes on the certificate (keep in step with js/pst-gsa.js ALIAS)
const ALIAS: Record<string, string> = { pp2tz: "tirzepatide", pp3rt: "retatrutide", pp5amino1mq: "5amino1mq", ppaod: "aod9604", ppara290: "ara290", ppbacw: "bacteriostaticwater",
  ppbpc157: "bpc157", ppcjcipa: "cjc1295", ppcjcnodac: "cjc1295", ppdsip: "dsip", ppepn: "epitalon", ppghkcu: "ghkcu", ppgluta: "glutathione", ppglw: "bpc157",
  ppigf1lr3: "igf1lr3", ppipa: "ipamorelin", ppkiss: "kisspeptin", ppklw: "bpc157", ppkpv: "kpv", ppmk677: "mk677", ppmltni: "melanotan", ppmtsc: "motsc", ppnad: "nad",
  pppt141: "pt141", ppserm: "sermorelin", ppslnk: "selank", ppslu332: "slupp332", ppsmx: "semax", ppss31: "ss31", pptesa: "tesamorelin", ppwlv: "bpc157" };
const norm = (s: unknown) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const cname = (n: unknown) => { const k = norm(String(n || "").split("(")[0]); return ALIAS[k] || k.replace(/^pp(?=[a-z0-9])/, ""); };
const sameCompound = (display: string, compound: string) => { const a = cname(display), b = cname(compound); return !!a && !!b && (a.includes(b) || b.includes(a)); };
const certUrl = (acc: string) => `${GSA}/coa/${acc}`;
const rxEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// the product code written in a lot: the longest of Jeff's codes that appears as a whole code (PP-2-TZ-20MG wins over nothing, PP-2-TZ-20MG-10VIAL over PP-2-TZ-20MG)
const keyIn = (lot: string, keys: string[]) => { const L = String(lot || "").toUpperCase(); return [...keys].sort((a, b) => b.length - a.length).find(k => new RegExp(`(^|[^A-Z0-9-])${rxEsc(k.toUpperCase())}($|[^A-Z0-9-])`).test(L)) || ""; };
const lotLabel = (lot: string, key = "") => { const v = String(lot || "").replace(key ? new RegExp(rxEsc(key), "i") : /$^/, "").replace(/^[\s·|:,\-]+|[\s·|:,\-]+$/g, "").replace(/^lot\b[\s:#]*/i, "").trim(); return (v ? `View COA · Lot ${v}` : "View COA").slice(0, 40); };

// Dec 18 2026: a test posted in the owner app has a sample number (PPT-0012) written on the vial; it wins over everything else
const testCodeIn = (lot: string) => (String(lot || "").toUpperCase().match(/\bPPT-?(\d{3,6})\b/) || [])[1] || "";
async function testFor(lot: string) {
  const n = testCodeIn(lot); if (!n) return null;
  const { data } = await db.from("ppu_tests").select("id,title,product_key,sample_code,status,lot_id").eq("sample_code", `PPT-${n.padStart(4, "0")}`).maybeSingle();
  return data as { id: string; title: string; product_key: string | null; sample_code: string; status: string; lot_id: string | null } | null;
}
// a received batch number in the lot (PP-2612-016, from receiving): names the product and the exact batch
async function batchFor(lot: string) {
  const m = String(lot || "").toUpperCase().match(/\bPP-\d{4}-\d{3,4}\b/); if (!m) return null;
  const { data } = await db.from("ppu_lots").select("id,product_key,lot_number").eq("lot_number", m[0]).maybeSingle();
  return data as { id: string; product_key: string; lot_number: string } | null;
}
// the certificate goes on the test (partners who joined see it), on the product's newest lot record, and tells the partners
async function fileOnTest(t: { id: string; title: string }, acc: string, verdict: string, productKey: string | null) {
  const note = verdict === "fail" ? "Did not pass at the lab" : verdict === "pass" ? "Passed · Gold Standard" : "Gold Standard certificate";
  await db.from("ppu_tests").update({ results_url: certUrl(acc), results_note: note, status: "results", accession: acc, updated_at: now() }).eq("id", t.id);
  const { data: ms } = await db.from("ppu_test_members").select("partner_id").eq("test_id", t.id);
  const ids = (ms || []).map((m: any) => m.partner_id);
  if (ids.length) {
    const { data: ps } = await db.from("ppu_partners").select("user_id").in("id", ids);
    const rows = (ps || []).filter((x: any) => x.user_id).map((x: any) => ({ user_id: x.user_id, role: "customer", kind: "test_results", title: `Results are in: ${t.title}`, body: `${note}. Open your partner page to see the certificate.`, url: "vendor.html" }));
    if (rows.length) await db.from("pst_inbox").insert(rows);
  }
}
async function stampLot(productKey: string, acc: string, lotId: string | null = null) { // that batch, or the newest batch of the product without a certificate
  if (lotId) { await db.from("ppu_lots").update({ coa_ref: certUrl(acc), updated_at: now() }).eq("id", lotId); return; }
  const { data: lot } = await db.from("ppu_lots").select("id").eq("product_key", productKey).is("coa_ref", null).order("received_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (lot) await db.from("ppu_lots").update({ coa_ref: certUrl(acc), updated_at: now() }).eq("id", (lot as any).id);
}

async function products() {
  const { data } = await db.from("product_catalog").select("product_key,display_name,strength").limit(2000);
  return (data || []) as { product_key: string; display_name: string; strength: string | null }[];
}
const pname = (p: { display_name: string; strength: string | null }) => `${p.display_name}${p.strength ? ` ${p.strength}` : ""}`;

async function bell(title: string, body: string) {
  const { data: owners } = await db.from("admin_users").select("user_id,is_active");
  const rows = (owners || []).filter((o: any) => o.user_id && o.is_active !== false).map((o: any) => ({ user_id: o.user_id, role: "owner", kind: "coa", title, body, url: "owner.html#gsa" }));
  if (rows.length) await db.from("pst_inbox").insert(rows);
}

// Dec 26 2026 (Jeff): the lab reports page reads the lab, lot and purity from the label. The lab's data often has no purity, so it comes from the certificate PDF.
const purityIn = (text: string) => { // only when every purity figure on the certificate agrees; a blend with several, or none, shows no number
  const found = [...String(text || "").replace(/\s+/g, " ").matchAll(/\bp ?u ?r ?i ?t ?y\b(?: \((?:hplc|area)[^)]{0,20}\))? ?:? ?(\d{2,3}(?:\.\d{1,3})?) ?%/gi)].map(m => m[1]), one = [...new Set(found)];
  return one.length === 1 && Number(one[0]) > 0 && Number(one[0]) <= 100 ? one[0] : "";
};
async function labelFor(acc: string, lot: string, key: string) {
  const plain = lotLabel(lot, key); let purity = "", issued = "";
  try {
    const j = unwrap(await gsa(`/results/${encodeURIComponent(acc)}`)), r = j.result || j; issued = String(r.issuedAt || r.publishedAt || "").slice(0, 10);
    if (Number(r.purityPercent) > 0) purity = String(r.purityPercent);
    else if (/^https:\/\//.test(r.pdfUrl || "")) {
      const res = await fetch(r.pdfUrl, { signal: AbortSignal.timeout(15000) });
      if (res.ok) { const { extractText, getDocumentProxy } = await import("npm:unpdf@0.12.1"); const { text } = await extractText(await getDocumentProxy(new Uint8Array(await res.arrayBuffer())), { mergePages: true }); purity = purityIn(text as string); }
    }
  } catch (e) { console.error("pst-gsa label", acc, (e as Error).message); }
  const lotPart = plain.replace(/^View COA(?: · )?/, ""), day = /^\d{4}-\d\d-\d\d$/.test(issued) ? new Date(`${issued}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "";
  return ["Gold Standard Analytics", lotPart, day, purity ? `${purity}%` : ""].filter(Boolean).join(" · ");
}

// Dec 26 2026 (Jeff): labs stay separate. Another lab's report on this product moves to its own card on the lab reports page instead of being replaced or hiding this one.
async function keepOtherLab(key: string) {
  const { error: e1 } = await db.from("coa_records").update({ product_key: null, extra_for: key, updated_at: now() }).eq("product_key", key); if (e1) throw e1;
  const { data: p } = await db.from("product_catalog").select("display_name,strength,coa_url,coa_label").eq("product_key", key).maybeSingle();
  const url = String((p as any)?.coa_url || "").replace(/^\//, ""), parts = String((p as any)?.coa_label || "").split(/\s*·\s*/).filter(Boolean);
  if (!/^coa\//.test(url) || /gold standard|GSA-/i.test(`${url} ${parts.join(" ")}`)) return; // only his own saved files; a newer Gold Standard certificate replaces the older one
  const { data: have } = await db.from("coa_records").select("id").eq("extra_for", key).eq("storage_path", url).limit(1); if (have?.length) return;
  const pct = parts.find(x => /^\d[\d.]*%$/.test(x)), lotp = parts.find(x => /^lot\b/i.test(x));
  const { error } = await db.from("coa_records").insert({ peptide_name: (p as any).display_name, strength: (p as any).strength || "", lot_number: lotp ? lotp.replace(/^lot\s*/i, "") : "", storage_path: url, is_published: true, product_key: null, extra_for: key, lab: parts.find(x => !/^lot\b|%$|^view coa$/i.test(x)) || null, purity: pct ? Number(pct.replace("%", "")) : null });
  if (error) throw error;
}

async function attach(acc: string, key: string, lot: string, lotId: string | null = null) {
  // listed under the Patriot lot number the batch got when it was received, when the certificate is tied to one
  const own = lotId ? (await db.from("ppu_lots").select("lot_number").eq("id", lotId).maybeSingle()).data as { lot_number: string } | null : null;
  const fields = { coa_url: certUrl(acc), coa_label: await labelFor(acc, own?.lot_number || lot, own ? "" : key), updated_at: now() };
  await keepOtherLab(key);
  const a = await db.from("product_catalog").update(fields).eq("product_key", key); if (a.error) throw a.error;
  await db.from("product_inventory").update(fields).eq("product_key", key); // the owner app keeps both in step
  await stampLot(key, acc, lotId).catch(e => console.error("pst-gsa stampLot", (e as Error).message));
}

async function verdictOf(acc: string) {
  try { const r = unwrap(await gsa(`/results/${encodeURIComponent(acc)}`)); return String(r?.verdict ?? r?.coa?.verdict ?? r?.result?.verdict ?? "unknown").toLowerCase(); }
  catch { try { const p = await fetch(`${GSA}/api/coa/${acc}.json`); if (p.ok) return String((await p.json()).verdict || "unknown").toLowerCase(); } catch { /* ignore */ } return "unknown"; }
}

/* ---------- a published certificate ---------- */
async function onPublished(d: any) {
  const acc = String(d.accession_number || d.accession || "").toUpperCase(); if (!acc) return;
  const lot = String(d.lot_number || d.lot || ""), compound = String(d.compound || "");
  const verdict = await verdictOf(acc), prods = await products(), test = await testFor(lot), batch = test ? null : await batchFor(lot);
  const lotId = test?.lot_id || batch?.id || null, given = test?.product_key || batch?.product_key || "";
  const hit = given && prods.some(x => x.product_key === given) ? given : keyIn(lot, prods.map(x => x.product_key)), km = hit ? [hit] : null;
  let status = "unmatched", product_key: string | null = null, candidates: string[] = [], note = "";
  if (verdict === "fail") { status = "failed"; note = "Did not pass at the lab, so it wasn't attached."; }
  else if (km) {
    const p = prods.find(x => x.product_key.toUpperCase() === km[0].toUpperCase());
    if (!p) { candidates = prods.filter(x => sameCompound(x.display_name, compound)).map(x => x.product_key); status = candidates.length ? "suggested" : "unmatched"; note = `Product code ${km[0].toUpperCase()} isn't one of your products.`; } // (can't happen: keyIn only returns his codes)
    else if (!compound || sameCompound(p.display_name, compound) || given === p.product_key) { product_key = p.product_key; status = "attached"; }
    else { candidates = [p.product_key, ...prods.filter(x => x.product_key !== p.product_key && sameCompound(x.display_name, compound)).map(x => x.product_key)]; status = "suggested"; note = `The lot says ${p.product_key} (${pname(p)}), but the certificate is for ${compound}.`; }
  } else {
    candidates = prods.filter(x => sameCompound(x.display_name, compound)).map(x => x.product_key);
    status = candidates.length ? "suggested" : "unmatched"; note = candidates.length ? "No product code on the lot, so it needs your OK." : `No product code on the lot and no product named ${compound || "like this"}.`;
  }
  if (status === "attached" && product_key) await attach(acc, product_key, lot, lotId);
  if (test) { await fileOnTest(test, acc, verdict, product_key); note = [note, `Filed on test ${test.sample_code}.`].filter(Boolean).join(" "); }
  await db.from("pst_gsa_coas").upsert({ accession: acc, coa_id: d.coa_id ?? null, submission_id: d.submission_id ?? null, compound, lot, verdict, product_key, status, candidates, note, updated_at: now() }, { onConflict: "accession" });
  const p = product_key ? prods.find(x => x.product_key === product_key) : null;
  if (status === "attached" && p) await bell(`${pname(p)} is verified by Gold Standard`, `${acc} is on the product page now.`);
  else if (status === "suggested") await bell(`New Gold Standard certificate: ${compound}`, `Tap to pick which product ${acc} belongs to.`);
  else if (status === "failed") await bell(`${compound} did not pass at Gold Standard`, `${acc} was not put on your site.`);
  else await bell(`New Gold Standard certificate: ${compound || acc}`, `${acc} didn't match a product. Tap to attach it.`);
}

async function onRetracted(d: any) {
  const acc = String(d.accession_number || d.accession || "").toUpperCase(); if (!acc) return;
  const { data: row } = await db.from("pst_gsa_coas").select("product_key,compound").eq("accession", acc).maybeSingle();
  await db.from("pst_gsa_coas").upsert({ accession: acc, status: "retracted", verdict: "retracted", product_key: row?.product_key ?? null, compound: row?.compound ?? d.compound ?? null, note: "Withdrawn by the lab. The product page shows COA pending until a new one is attached.", updated_at: now() }, { onConflict: "accession" });
  await bell(`Gold Standard withdrew ${acc}`, `${row?.compound || d.compound || "That product"} now shows "COA pending" on your site.`);
}

async function onOrderEvent(type: string, d: any) {
  const ref = String(d.reference || d.order_reference || d.submission_reference || d.order_id || d.submission_id || ""); if (!ref) return;
  const to = String(d.to_status || d.status || type);
  await db.from("pst_gsa_orders").update({ status: to, updated_at: now() }).eq("reference", ref);
  const say: Record<string, string> = { label_generated: "Shipping label is ready to print", sample_received: "Your samples arrived at the lab", in_lab: "Testing has started", completed: "Testing is complete" };
  if (say[to]) await bell(`Gold Standard order ${ref}`, say[to]);
}

async function webhook(req: Request, raw: string) {
  const sec = await secret("gsa_webhook_secret");
  if (!sec) return out({ error: "not connected" }, 503);
  const parts = Object.fromEntries(String(req.headers.get("x-gsa-signature") || "").split(",").map(p => { const i = p.indexOf("="); return [p.slice(0, i).trim(), p.slice(i + 1).trim()]; }));
  if (!parts.t || !parts.v1 || Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return out({ error: "bad signature" }, 401);
  if (!safeEq(parts.v1, await hmacHex(sec, `${parts.t}.${raw}`))) return out({ error: "bad signature" }, 401);
  let ev: any; try { ev = JSON.parse(raw); } catch { return out({ error: "bad json" }, 400); }
  const id = req.headers.get("x-gsa-event-id") || ev.id || "", type = String(ev.type || ev.event || "");
  if (id) { const ins = await db.from("pst_gsa_events").insert({ event_id: id, type }); if (ins.error && /duplicate|unique/i.test(ins.error.message)) return out({ ok: true, duplicate: true }); }
  const d = ev.data || ev.payload || {};
  try {
    if (type === "coa.published" || type === "results.published") { if (type === "results.published") { const acc = String(d.accession_number || "").toUpperCase(); const { data: seen } = await db.from("pst_gsa_coas").select("accession").eq("accession", acc).maybeSingle(); if (seen) return out({ ok: true }); } await onPublished(d); }
    else if (type === "coa.retracted") await onRetracted(d);
    else if (/^(order|shipment|sample|testing)\./.test(type)) await onOrderEvent(type, d);
  } catch (e) { console.error("pst-gsa webhook", type, (e as Error).message); if (id) await db.from("pst_gsa_events").delete().eq("event_id", id); return out({ error: "retry" }, 500); }
  return out({ ok: true });
}

/* ---------- shared test pools (Dec 26 2026, Jeff) ---------- */
// Reads need the key's pools:read permission. Nothing here joins or pays for a pool: that happens on Gold Standard's own page.
const POOL_RX = /GSA-POOL-[A-Z0-9]{3,10}(?:_[0-9a-f]{32})?/i;
const poolCode = (s: unknown) => (String(s || "").match(POOL_RX) || [""])[0].split("_")[0].toUpperCase();
const NO_POOLS = "Your Gold Standard key can't read pools yet.";
const noScope = (e: unknown) => (e as GsaError).status === 403;
async function readPool(ref: string) { // a private pool's invite code carries its key after the underscore
  const m = ref.match(POOL_RX)![0], [c, k] = m.split("_");
  return unwrap(await gsa(`/pools/${encodeURIComponent(c.toUpperCase() + (k ? `_${k}` : ""))}`)).pool;
}
async function poolAction(act: string, body: any) {
  const T = () => db.from("pst_gsa_pools");
  if (act === "pools") {
    const got = await T().select("*").order("created_at", { ascending: false }).limit(100); if (got.error) throw got.error;
    let access = true, error = "", open: any[] = [], mine: any[] = [];
    const [o, m] = await Promise.allSettled([gsa("/pools?limit=100"), gsa("/pools/mine")]);
    if (o.status === "fulfilled") open = unwrap(o.value).pools || []; else if (noScope(o.reason)) access = false; else error = (o.reason as Error).message;
    if (m.status === "fulfilled") mine = unwrap(m.value).pools || []; else if (noScope(m.reason)) access = false; else error ||= (m.reason as Error).message;
    const live = new Map<string, any>([...open, ...mine].map(p => [p.code, p]));
    const rows = got.data as any[];
    if (access && !error) await Promise.all(rows.filter(r => !live.has(r.code) && !["ordered", "expired", "cancelled"].includes(r.pool?.status)).slice(0, 20).map(async r => { // closed or private since: ask for it by itself
      try { const p = await readPool(r.pool?.inviteCode || r.code); if (p) live.set(p.code, p); } catch { /* keep the last copy */ } }));
    await Promise.all(rows.filter(r => live.has(r.code)).map(r => { const p = live.get(r.code); r.pool = { ...r.pool, ...p }; return T().update({ pool: r.pool }).eq("code", r.code); }));
    return out({ access, error, open, mine, saved: rows });
  }
  const code = poolCode(body.ref || body.code); if (!code) return out({ error: "That isn't a pool code or invite link. It looks like GSA-POOL-7K2Q." }, 400);
  const { data: had, error: e0 } = await T().select("*").eq("code", code).maybeSingle(); if (e0) throw e0;
  let pool = (had as any)?.pool;
  if (!pool?.code) {
    try { pool = await readPool(String(body.ref || body.code)); }
    catch (e) { const g = e as GsaError; return out({ error: g.status === 404 ? "Gold Standard has no pool with that code. A private pool needs the full invite link." : noScope(e) ? NO_POOLS : g.message }, g.status === 404 ? 400 : g.status || 500); }
    if (!pool?.code) return out({ error: "Gold Standard didn't send that pool. Try again." }, 502);
  }
  const row: any = { code, pool, payments: (had as any)?.payments || [], joined: !!(had as any)?.joined, hidden: !!(had as any)?.hidden, updated_at: now() };
  if (act === "pool_save") { if (typeof body.joined === "boolean") row.joined = body.joined; if (typeof body.hidden === "boolean") row.hidden = body.hidden; }
  else if (act === "pool_pay") {
    const who = String(body.who || "").trim().slice(0, 60), cents = Math.round(Number(body.cents)), method = String(body.method || "").trim().slice(0, 30);
    if (!who) return out({ error: "Enter who paid." }, 400);
    if (!(cents > 0 && cents <= 1000000)) return out({ error: "Enter the amount that was paid." }, 400);
    row.payments = [...row.payments, { id: crypto.randomUUID(), who, cents, method, on: now() }].slice(-50); row.joined = true; row.hidden = false;
  } else if (act === "pool_unpay") row.payments = row.payments.filter((p: any) => p.id !== body.id);
  else return out({ error: "Unknown action." }, 400);
  const { error } = await T().upsert(row, { onConflict: "code" }); if (error) throw error;
  return out({ ok: true });
}

// Dec 26 2026 (Jeff): paste a new Gold Standard key in the owner app. It has to work, belong to the same account and allow everything the app does before it replaces the old one.
const NEEDS = ["catalog:read", "quotes:write", "orders:read", "orders:write", "shipments:read", "results:read", "webhooks:read", "webhooks:write", "pools:read"];
async function setKey(key: string) {
  if (!/^\S{20,400}$/.test(key)) return out({ error: "That doesn't look like a Gold Standard key. Copy the whole key and paste it again." }, 400);
  if (ENV_KEY) return out({ error: "The key is set somewhere else on the server (GSA_API_KEY), so it can't be changed here." }, 409);
  const ask = (path: string) => fetch(API + path, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" } });
  const r = await ask("/account"); if (!r.ok) return out({ error: r.status === 401 || r.status === 403 ? "Gold Standard didn't accept that key. Your old key is still in use." : `Gold Standard answered ${r.status}. Try again in a minute.` }, 400);
  const acct = unwrap(await r.json()), scopes: string[] = (acct.account || acct).key?.scopes || [], miss = NEEDS.filter(n => !scopes.includes(n));
  if (miss.length) return out({ error: `That key is missing: ${miss.join(", ")}. Make one with those permissions too. Your old key is still in use.` }, 400);
  const hook = await secret("gsa_webhook_id");
  if (hook) { const h = await ask("/webhooks"); if (!h.ok) return out({ error: "Couldn't check which account that key is from. Try again in a minute. Your old key is still in use." }, 502); if (!(await h.text()).includes(hook)) return out({ error: "That key is from a different Gold Standard account. Your old key is still in use." }, 400); }
  const { error } = await setSecret("gsa_api_key", key); if (error) throw error;
  return out({ ok: true });
}

/* ---------- owner actions ---------- */
async function ownerOf(req: Request) {
  const t = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, ""); if (!t) return null;
  const { data } = await db.auth.getUser(t); const u = data?.user; if (!u) return null;
  const { data: a } = await db.from("admin_users").select("is_active").eq("user_id", u.id).maybeSingle();
  return a && a.is_active !== false ? u : null;
}

async function action(req: Request, body: any) {
  const u = await ownerOf(req); if (!u) return out({ error: "Owners only. Sign in to the owner app." }, 401);
  const act = String(body.action || "");
  if (act === "status") {
    const [hook, coas, orders] = await Promise.all([secret("gsa_webhook_id"), db.from("pst_gsa_coas").select("*").order("updated_at", { ascending: false }).limit(60), db.from("pst_gsa_orders").select("*").order("created_at", { ascending: false }).limit(30)]);
    let account: any = null, accountError = ""; try { account = unwrap(await gsa("/account")); } catch (e) { accountError = (e as Error).message; }
    return out({ connected: !!hook, keySet: !!(await apiKey()), account, accountError, coas: coas.data || [], orders: orders.data || [] });
  }
  if (act === "connect") {
    const have = await secret("gsa_webhook_id"); if (have && !body.force) return out({ connected: true, id: have });
    const k = idem("hook");
    const r = unwrap(await gsa("/webhooks", { method: "POST", idemKey: k, body: JSON.stringify({ url: SELF, events: ["coa.published", "coa.retracted", "order.status_changed", "shipment.updated", "sample.received"], description: "Patriot Peptides USA (pst-gsa)", idempotencyKey: k, confirm: true }) }));
    const ep = r.endpoint || r.webhook || r;
    const sec = ep.secret || ep.signingSecret || ep.signing_secret || r.secret || r.signingSecret || r.signing_secret || "";
    const id = ep.id || ep.endpointId || r.id || "";
    if (!sec || !id) return out({ error: "Gold Standard didn't return the signing secret. Nothing was saved; try again.", got: Object.keys(ep) }, 502);
    await setSecret("gsa_webhook_secret", String(sec)); await setSecret("gsa_webhook_id", String(id));
    return out({ connected: true, id });
  }
  if (act === "test") { const id = await secret("gsa_webhook_id"); if (!id) return out({ error: "Not connected yet." }, 400); const k = idem("test"); return out(unwrap(await gsa(`/webhooks/${id}/test`, { method: "POST", idemKey: k, body: JSON.stringify({ idempotencyKey: k, confirm: true }) }))); }
  if (act === "attach") {
    const acc = String(body.accession || "").toUpperCase(), key = String(body.product_key || "");
    const { data: row } = await db.from("pst_gsa_coas").select("*").eq("accession", acc).maybeSingle();
    if (!row) return out({ error: "Certificate not found." }, 404);
    if (["failed", "retracted"].includes(row.status)) return out({ error: "This certificate didn't pass or was withdrawn, so it can't go on the site." }, 400);
    if (!(await products()).some(p => p.product_key === key)) return out({ error: "Pick one of your products." }, 400);
    const t = await testFor(row.lot || ""), b = t ? null : await batchFor(row.lot || "");
    const lotId = t && t.product_key === key ? t.lot_id : b && b.product_key === key ? b.id : null;
    await attach(acc, key, row.lot || "", lotId);
    if (t) await fileOnTest(t, acc, row.verdict || "", key);
    await db.from("pst_gsa_coas").update({ status: "attached", product_key: key, note: null, updated_at: now() }).eq("accession", acc);
    return out({ ok: true });
  }
  if (act === "dismiss") { await db.from("pst_gsa_coas").update({ status: "dismissed", updated_at: now() }).eq("accession", String(body.accession || "").toUpperCase()); return out({ ok: true }); }
  if (act === "add") { // paste a GSA number by hand: runs the same matching as the webhook
    const acc = String(body.accession || "").toUpperCase(); if (!/^GSA-\d{4}-\d{6}$/.test(acc)) return out({ error: "That isn't a Gold Standard number (GSA-2026-000000)." }, 400);
    let r: any = null; try { r = unwrap(await gsa(`/results/${acc}`)); } catch { const p = await fetch(`${GSA}/api/coa/${acc}.json`); if (p.ok) r = await p.json(); }
    if (!r) return out({ error: `Gold Standard doesn't have ${acc} on your account.` }, 404);
    await onPublished({ accession_number: acc, compound: r.compound, lot_number: r.lot ?? r.lot_number, coa_id: r.id ?? null });
    return out({ ok: true });
  }
  /* --- v546: ordering --- */
  if (act === "catalog") return out(await gsa(`/catalog?category=${encodeURIComponent(body.category || "peptides")}&limit=200`));
  if (act === "quote") {
    const q = unwrap(await gsa("/quotes", { method: "POST", body: JSON.stringify({ categoryId: body.categoryId || "peptides", compoundNames: body.compoundNames, testIds: body.testIds, turnaround: body.turnaround || "standard", conformitySamples: 0 }) }));
    const qid = q.id || q.quoteId || q.quote?.id;
    let shipping: any = null, shippingError = ""; try { shipping = unwrap(await gsa(`/quotes/${qid}/shipping`)).shipping ?? null; } catch (e) { shippingError = (e as Error).message; }
    return out({ quote: q, quoteId: qid, shipping, shippingError });
  }
  if (act === "order") {
    const items = (body.items || []) as { product_key: string; compound: string; lot: string }[];
    const k = String(body.idempotencyKey || idem("order"));
    const req2: any = { quoteId: body.quoteId, paymentMethod: "stripe_checkout", clientReference: k.slice(0, 120), confirm: true,
      sampleMetadata: items.map(i => ({ compoundName: i.compound, lotNumber: String(i.lot || i.product_key).slice(0, 200) })) };
    if (body.quoteToken) req2.shipping = { quoteToken: body.quoteToken };
    try {
      const r = unwrap(await gsa("/orders", { method: "POST", idemKey: k, body: JSON.stringify(req2) }));
      const o = r.order || r, pay = r.payment || {}, ref = String(o.reference || o.publicReference || o.id || "");
      await db.from("pst_gsa_orders").upsert({ reference: ref, quote_id: body.quoteId, items, tests: body.tests || [], total_cents: (typeof o.amount === "number" ? o.amount : o.amount?.cents ?? o.amount?.total?.cents ?? o.amount?.total) ?? o.totalCents ?? null, payment_url: pay.hostedUrl || null, status: o.status || "placed", created_by: u.id, updated_at: now() }, { onConflict: "reference" });
      return out({ ok: true, reference: ref, paymentUrl: pay.hostedUrl || null, shipping: r.shipping || null, nextAction: r.nextAction || r.shipping?.nextAction || null });
    } catch (e) { const g = e as GsaError; return out({ error: g.message, code: g.code, details: g.details }, g.status || 500); }
  }
  if (act === "lab_orders") { // Dec 26 2026 (Jeff): every order on his Gold Standard account, wherever it was placed (their site, a pool, here)
    const [o, r] = await Promise.all([gsa("/orders?limit=100").then(unwrap), gsa("/results?limit=100").then(unwrap).catch(() => ({ results: [] }))]);
    const all = (o.orders || []) as any[], live = all.filter(x => x.status !== "cancelled"), certs = (r.results || []) as any[];
    const same = (a: unknown, b: unknown) => !!norm(a) && norm(a) === norm(b);
    const rows = await Promise.all(live.slice(0, 15).map(async x => {
      let d: any = x, partial = false; try { const j = unwrap(await gsa(`/orders/${encodeURIComponent(x.orderNumber)}`)); d = j.order || j; } catch { partial = true; }
      const mine = certs.filter(c => c.orderId === x.id && !c.superseded), used = new Set<string>();
      const samples = (d.items || []).map((i: any) => { // a certificate belongs to the sample with its lot number, else the one with its compound
        const c = mine.find(c => !used.has(c.accessionNumber) && same(c.lotNumber, i.lotNumber) && same(c.compound, i.compoundName)) || mine.find(c => !used.has(c.accessionNumber) && same(c.compound, i.compoundName) && (!i.lotNumber || !c.lotNumber));
        if (c) used.add(c.accessionNumber); return { compound: i.compoundName, lot: i.lotNumber, count: i.sampleCount || 1, cert: c ? c.accessionNumber : null, certStatus: c?.status || null }; });
      return { reference: x.orderNumber, status: d.status, created: x.createdAt, received: d.receivedAt || null, cents: x.totalCents, rush: !!x.expedited, pool: /^GSA-POOL-/.test(d.clientReference || "") ? d.clientReference : null, partial, samples, sampleCount: x.sampleCount,
        tests: (d.tests || []).map((t: any) => t.testName), paid: d.payment ? d.payment.status === "paid" : null, payUrl: d.payment && d.payment.status !== "paid" ? d.payment.hostedUrl || null : null,
        tracking: d.shipment?.trackingNumber || null, trackingUrl: d.shipment?.trackingUrl || null, carrier: d.shipment?.carrierName || null, labelReady: !!d.shipment?.labelUrl && !d.shipment?.voidedAt };
    }));
    return out({ orders: rows, cancelled: all.length - live.length, more: Math.max(0, live.length - rows.length) });
  }
  if (act === "order_detail") { const ref = encodeURIComponent(String(body.reference || "")); const [o, eta] = await Promise.all([gsa(`/orders/${ref}`).then(unwrap), gsa(`/orders/${ref}/eta`).then(unwrap).catch(() => null)]); return out({ order: o.order || o, eta: eta?.eta || eta }); }
  if (act === "label") return out(await gsa(`/orders/${encodeURIComponent(String(body.reference || ""))}/shipment/label`));
  if (act.startsWith("pool")) return await poolAction(act, body);
  if (act === "set_key") return await setKey(String(body.key || "").trim());
  return out({ error: "Unknown action." }, 400);
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return out({ ok: true, service: "pst-gsa" });
  const raw = await req.text();
  try {
    if (req.headers.get("x-gsa-signature")) return await webhook(req, raw);
    let body: any = {}; try { body = raw ? JSON.parse(raw) : {}; } catch { return out({ error: "bad json" }, 400); }
    return await action(req, body);
  } catch (e) { const g = e as GsaError; console.error("pst-gsa", g.message); return out({ error: g.message || "Something went wrong.", code: g.code || undefined }, g.status && g.status < 600 ? g.status : 500); }
});
