// vs-promos: reads each active seller's homepage (banners, top bars, popups in the HTML) and records
// store-wide promotions such as "Buy 2 Get 1 Free", "20% off sitewide", coupon codes, free-shipping offers.
// Runs on a schedule; POST {"vendor":"id"} to check one seller, {"debug":true} to return raw matches.
import { hookOk, serviceKey } from "../_shared/keys.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

function textOf(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, m => /promo|banner|announcement|notice|sale|offer|free|% off/i.test(m) ? m.replace(/<[^>]+>/g, " ") : " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&#8211;|&ndash;/g, "-")
    .replace(/\\u0026/g, "&").replace(/\\n|\\t/g, " ")
    .replace(/\s+/g, " ");
}
const NUM: Record<string, string> = { one: "1", two: "2", three: "3", four: "4", second: "2", third: "3", fourth: "4" };
const num = (x: string) => NUM[x.toLowerCase()] || x.replace(/\D/g, "");
const NOISE = /cookie|privacy|terms|newsletter|subscribe|sign up|first order|email|volume savings|units|rewards|tier|move up|points|subscribe & save|every month|review|bought:|ordered/i;
type Offer = { kind: string; headline: string; code?: string; ends?: string; ctx: string };
function endsAt(ctx: string) {
  const m = ctx.match(/ends?\s+in\s+(\d+)\s*days?\s*(\d+)?\s*h(?:ou)?rs?\s*(\d+)?\s*min/i);
  if (m) return new Date(Date.now() + ((+m[1] * 24 + (+m[2] || 0)) * 60 + (+m[3] || 0)) * 60000).toISOString();
  const d = ctx.match(/\b(?:ends?|through|thru|until)\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})/i);
  if (d) { const t = new Date(`${d[1]} ${d[2]} ${new Date().getFullYear()} 23:59`); if (!isNaN(+t)) return t.toISOString(); }
  return undefined;
}
function saleName(ctx: string) { return ctx.match(/\b((?:[A-Z][a-z']+\s){0,3}(?:Day|Friday|Monday|Holiday|Anniversary|Flash|Summer|Winter|Spring|Fall|Birthday|Clearance|Thanksgiving|Christmas))\s+Sale\b/)?.[0]; }
function findOffers(text: string): Offer[] {
  const out: Offer[] = [];
  const add = (o: Offer) => { if (!out.some(x => x.headline.toLowerCase() === o.headline.toLowerCase())) out.push(o); };
  // Buy X get Y free, incl. "Buy 2, get the 3rd one free", "B2G1", "BOGO"
  for (const m of text.matchAll(/\b(?:buy|purchase)\s+(\d+|one|two|three|four)\b[^.!]{0,12}?\bget\s+(?:the\s+|a\s+|an\s+)?(\d+(?:st|nd|rd|th)?|one|two|third|second|fourth)\s*(?:one|item|vial|bottle)?s?\s*(free|half off|50% off|for free)/gi)) {
    const ctx = text.slice(Math.max(0, (m.index ?? 0) - 80), (m.index ?? 0) + m[0].length + 160);
    if (NOISE.test(m[0])) continue;
    const buy = num(m[1]); let get = num(m[2]); const ordinal = /st|nd|rd|th|third|second|fourth/i.test(m[2]);
    const free = /half|50/.test(m[3]) ? "half off" : "free";
    add({ kind: "bogo", headline: ordinal ? `Buy ${buy}, get the ${get === "3" ? "3rd" : get === "2" ? "2nd" : get + "th"} ${free}` : `Buy ${buy}, get ${get} ${free}`, ends: endsAt(ctx), ctx: (saleName(ctx) || "") });
  }
  for (const m of text.matchAll(/\b(B(\d)G(\d))\b/g)) add({ kind: "bogo", headline: `Buy ${m[2]}, get ${m[3]} free`, ctx: "" });
  // Sitewide % or $ off (not volume tiers)
  for (const m of text.matchAll(/(\d{1,2})\s?%\s*off\s+(?:your\s+)?(?:entire\s+order|everything|sitewide|site-wide|store-?wide|all\s+(?:orders|products|peptides))/gi)) {
    const ctx = text.slice(Math.max(0, (m.index ?? 0) - 120), (m.index ?? 0) + m[0].length + 160);
    const code = ctx.match(/\b(?:code\s*:?\s*)?["“']?([A-Z]{3,}[0-9]{1,3}|[A-Z]{4,}[0-9]*)["”']?\s+(?:tap to copy|copied|applied|at checkout)/)?.[1] || ctx.match(/\bcode\s*:?\s*["“']?([A-Z0-9]{4,20})\b/)?.[1];
    add({ kind: "pct", headline: `${m[1]}% off sitewide`, code: code && !/^(SITEWIDE|ORDER|SALE)$/.test(code) ? code : undefined, ends: endsAt(ctx), ctx: /automatic/i.test(ctx) ? "auto" : "" });
  }
  for (const m of text.matchAll(/\$\s?(\d{1,3})\s*off\s+(?:your\s+)?(?:entire\s+)?(?:order|orders)\s+(?:over|of)\s+\$\s?(\d{2,4})/gi)) add({ kind: "dollar", headline: `$${m[1]} off orders over $${m[2]}`, ctx: "" });
  return out.slice(0, 3);
}
function summarize(offers: Offer[]) {
  if (!offers.length) return null;
  const order = { bogo: 0, pct: 1, dollar: 2 } as Record<string, number>;
  offers.sort((a, b) => order[a.kind] - order[b.kind]);
  const parts = offers.map(o => o.headline + (o.code ? ` with code ${o.code}` : o.ctx === "auto" ? " (applied automatically)" : ""));
  const name = offers.map(o => o.ctx).find(c => c && c !== "auto");
  const ends = offers.map(o => o.ends).find(Boolean) || null;
  return { headline: parts.join(" + ").slice(0, 160), detail: name || null, ends };
}

async function check(v: { id: string; name: string; url: string; promo_text: string | null }, debug: boolean) {
  const pages = [v.url.replace(/\/+$/, "") + "/", v.url.replace(/\/+$/, "") + "/shop/"];
  let found: Offer[] = [], err = "";
  for (const u of pages) {
    try {
      const r = await fetch(u, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(20000) });
      if (!r.ok) { err = `${r.status}`; continue; }
      for (const o of findOffers(textOf(await r.text()))) if (!found.some(f => f.headline === o.headline)) found.push(o);
      if (found.length) break;
    } catch (e) { err = String((e as Error).message).slice(0, 80); }
  }
  const sum = summarize(found);
  const now = new Date().toISOString();
  const newText = sum ? sum.headline : null;
  await sb.from("market_vendors").update({ promo_detail: sum?.detail ?? null, promo_ends: sum?.ends ?? null }).eq("id", v.id);
  if (newText !== v.promo_text) {
    await sb.from("market_vendors").update({ promo_text: newText, promo_since: newText ? now : null }).eq("id", v.id);
    if (newText) await sb.from("market_alerts").insert({ vendor_id: v.id, peptide: "Store-wide", size_label: "", kind: "promo", old_price: null, new_price: 0, url: v.url, note: newText });
  }
  await sb.from("market_vendors").update({ promo_checked_at: now }).eq("id", v.id);
  return { id: v.id, promo: newText, ...(debug ? { found, err } : {}) };
}

Deno.serve(async req => {
  if (!(await hookOk(req))) return new Response("Not allowed.", { status: 401 }); // x-hook-key, sent by the database
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* cron sends empty */ }
  let q = sb.from("market_vendors").select("id,name,url,promo_text").eq("active", true);
  if (typeof body.vendor === "string") q = q.eq("id", body.vendor);
  const { data } = await q;
  const res = await Promise.all((data || []).map(v => check(v, !!body.debug)));
  return new Response(JSON.stringify(res), { headers: { "Content-Type": "application/json" } });
});
