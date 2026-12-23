// ppu-review-thanks (Dec 17 2026, Jeff): "rate your order + 10% off your next one with THANKYOU10".
// POST { action: "blast", dry?: true }  -> every past paying retail customer (not opted out), once, linked to their latest shipped order
// POST { action: "weekly", dry?: true } -> orders shipped 7-21 days ago that were never asked (pg_cron, Tuesdays)
// Header x-roundup-token (same secret as ppu-weekly-roundup). Each order asked is kept in ppu_review_asks, so nobody is asked twice.
// Unsubscribe links are send-email-blast's (same signing key); anyone opted out is skipped.
import { linkKey, serviceKey } from "../_shared/keys.ts";
import { buildBrandedEmail, firstName } from "../_shared/ppu-email.ts";

const SB = Deno.env.get("SUPABASE_URL") || "", SR = serviceKey();
const RESEND = Deno.env.get("RESEND_API_KEY") || "", FROM = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>", REPLY = Deno.env.get("REPLY_TO_EMAIL") || "info@patriotpeptides-usa.com";
const SITE = "https://www.patriotpeptides-usa.com", CODE = "THANKYOU10";
type Rec = Record<string, any>;
const json = (b: Rec, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const esc = (v: any) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { apikey: SR, Authorization: `Bearer ${SR}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const d = await r.json().catch(() => null); if (!r.ok) throw new Error(d?.message || `Database request failed (${r.status})`); return d;
}
async function hmac(t: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(await linkKey()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, "0")).join("");
}
const unsub = async (e: string) => `${SB}/functions/v1/send-email-blast?email=${encodeURIComponent(e)}&token=${await hmac(e)}`;
const SHIPPED = ["shipped", "delivered", "complete", "completed"];

function email(first: string, order: string, u: string) {
  const name = firstName(first);
  const link = `${SITE}/rate.html?order=${encodeURIComponent(order)}`, shop = `${SITE}/catalog.html?code=${CODE}`;
  const built = buildBrandedEmail({
    first_name: name,
    category: "Thank you",
    headline: "A quick favor, and 10% off your next order",
    message: "Thank you for ordering from Patriot Peptides USA. If you have 20 seconds, would you rate your order? It's four quick star ratings: order accuracy, shipping, packaging and communication.",
    extra_html: `<p style="margin:8px 0 18px"><a href="${link}" style="display:inline-block;padding:15px 34px;border-radius:10px;background:#C8102E;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px">Rate my order</a></p>`,
    promo_code: CODE,
    promo_label: "Our thank-you",
    promo_headline: "10% off your next order",
    promo_subtext: "Enter it in your bag on your next order. It comes off items that aren't already on sale or kit-priced.",
    button_text: "Shop now",
    button_url: shop,
    show_hero: true,
    show_vials: true,
    signoff: "Thank you,\nJeff",
    final_note: "Anything we could do better? Just reply to this email.",
    unsubscribe_url: u,
    unsubscribe_reason: "You're receiving this because you ordered from Patriot Peptides USA.",
  });
  return { html: built.html, text: built.text, subject: `${name !== "there" ? `${name}, a` : "A"} quick favor + 10% off your next order` };
}

async function candidates(kind: "blast" | "weekly") {
  const sel = "order_number,customer_email,customer_id,shipping_name,status,order_status,payment_status,storefront,shipped_at,created_at";
  let q = `orders?select=${sel}&payment_status=in.(paid,completed,confirmed,PAID,Paid)&customer_email=like.*@*&order=created_at.desc&limit=2000`;
  if (kind === "weekly") { const from = new Date(Date.now() - 21 * 864e5).toISOString(), to = new Date(Date.now() - 7 * 864e5).toISOString(); q += `&shipped_at=gte.${from}&shipped_at=lte.${to}`; }
  const [orders, asked, p1, p2] = await Promise.all([rest(q), rest("ppu_review_asks?select=order_number,email&limit=10000"), rest("customer_profiles?select=email,first_name,marketing_opt_out&limit=10000"), rest("manual_customers?select=email,first_name,marketing_opt_out&limit=10000")]);
  const out = new Set([...p1, ...p2].filter((r: Rec) => r.marketing_opt_out === true).map((r: Rec) => String(r.email || "").trim().toLowerCase()));
  const firsts = new Map([...p2, ...p1].filter((r: Rec) => r.first_name).map((r: Rec) => [String(r.email || "").trim().toLowerCase(), String(r.first_name).trim()]));
  const askedOrders = new Set(asked.map((a: Rec) => a.order_number)), askedEmails = new Set(asked.map((a: Rec) => String(a.email).toLowerCase()));
  const byEmail = new Map<string, Rec>();
  for (const o of orders) {
    const st = String(o.order_status || o.status || "").toLowerCase(), em = String(o.customer_email || "").trim().toLowerCase();
    if (o.storefront === "partner_portal" || /cancel|reject/.test(st) || !SHIPPED.includes(String(o.status || "").toLowerCase())) continue;
    if (out.has(em) || askedOrders.has(o.order_number)) continue;
    if (kind === "blast" && askedEmails.has(em)) continue;
    if (!byEmail.has(em)) byEmail.set(em, o); // newest shipped order per customer
  }
  return [...byEmail.entries()].map(([em, o]) => ({ email: em, order: o.order_number, first: firsts.get(em) || String(o.shipping_name || "").trim().split(/\s+/)[0] || "" }));
}

Deno.serve(async req => {
  try {
    if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
    const tok = req.headers.get("x-roundup-token") || "", real = String((await rest("ppu_roundup_secret?id=eq.1&select=token"))[0]?.token || "");
    if (!real || tok !== real) return json({ ok: false, error: "Bad token" }, 401);
    const b = await req.json().catch(() => ({})), kind = b.action === "weekly" ? "weekly" : b.action === "blast" ? "blast" : "";
    if (!kind) return json({ ok: false, error: "Unknown action" }, 400);
    const list = await candidates(kind);
    if (b.dry) return json({ ok: true, dry: true, count: list.length, sample: list.slice(0, 3).map(x => ({ first: x.first, order: x.order })) });
    if (!RESEND) throw new Error("Email provider is not configured.");
    let sent = 0;
    for (let i = 0; i < list.length; i += 100) {
      const chunk = list.slice(i, i + 100), msgs = [];
      for (const x of chunk) { const u = await unsub(x.email), m = email(x.first, x.order, u); msgs.push({ from: FROM, to: [x.email], reply_to: REPLY, subject: m.subject, html: m.html, text: m.text, headers: { "List-Unsubscribe": `<${u}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }, tags: [{ name: "message_type", value: `review_${kind}` }] }); }
      const r = await fetch("https://api.resend.com/emails/batch", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" }, body: JSON.stringify(msgs) });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(`${d?.message || `Email provider said no (${r.status})`} after ${sent} sent.`); }
      await rest("ppu_review_asks?on_conflict=order_number", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" }, body: JSON.stringify(chunk.map(x => ({ order_number: x.order, email: x.email, kind: kind === "blast" ? "thank_you_blast" : "weekly" }))) });
      sent += chunk.length;
    }
    return json({ ok: true, sent });
  } catch (e) { return json({ ok: false, error: (e as Error)?.message || "Something went wrong." }, 400); }
});
