// ppu-review-ask (Nov 17 2026): one-time "How did we do?" email asking past customers to rate a delivered order (rate.html).
// POST {key, orders:["PP-O…"], dry?:true}. key must match pst_app_secrets.review_ask_key. Only delivered orders are emailed.
import { serviceKey } from "../_shared/keys.ts";
import { brandedShell, esc } from "../_shared/ppu-email.ts";

const SB = Deno.env.get("SUPABASE_URL")!, SR = serviceKey();
const RESEND = Deno.env.get("RESEND_API_KEY") || "", FROM = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>", REPLY = Deno.env.get("REPLY_TO_EMAIL") || "info@patriotpeptides-usa.com";
const H = { apikey: SR, Authorization: `Bearer ${SR}` };
const mask = (e: string) => e.replace(/^(.).*(@.*)$/, "$1***$2");
function html(first: string, on: string) {
  const link = `https://www.patriotpeptides-usa.com/rate.html?order=${encodeURIComponent(on)}`;
  return brandedShell(`<p style="margin:0 0 12px;color:#C8102E;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase">Quick favor</p>
<h1 style="margin:0 0 18px;color:#12266E;font-family:Georgia,'Times New Roman',serif;font-size:35px;line-height:1.12;font-weight:500">How did we do?</h1>
<p style="margin:0 0 15px;font-size:16px;line-height:1.7;color:#24303b">Hi ${esc(first)}, thanks for ordering from Patriot Peptides USA. We've just started posting order ratings on our site, and yours would really help.</p>
<div style="margin:20px 0 0;padding:18px;border-radius:12px;background:#fffaf0;border:1px solid #f1e2bd;text-align:center">
<p style="margin:0;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#6b7385">Order ${esc(on)}</p>
<p style="margin:8px 0 2px;font-size:30px;line-height:1;letter-spacing:4px"><a href="${link}" style="color:#E8B23A;text-decoration:none">&#9733;&#9733;&#9733;&#9733;</a></p>
<p style="margin:8px 0 0;font-size:14px;line-height:1.5;color:#3a4356">Four quick star ratings: <b>order accuracy</b>, <b>shipping speed</b>, <b>packaging</b> and <b>communication</b>. No writing, about 20 seconds.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:16px auto 4px"><tr><td style="border-radius:10px;background:#C8102E" bgcolor="#C8102E"><a href="${link}" style="display:inline-block;padding:15px 34px;color:#ffffff;font-weight:700;font-size:16px;text-decoration:none;border-radius:10px">Rate my order</a></td></tr></table>
<p style="margin:10px 0 0;font-size:12px;line-height:1.45;color:#6b7385">You'll sign in with the email you ordered with.</p></div>
<p style="margin:18px 0 0;font-size:14px;line-height:1.55;color:#4a5563">Only your first name and last initial are shown with your stars, and every rating is reviewed before it's posted. Anything we could do better? Just reply to this email.</p>
<p style="margin:16px 0 0;font-size:15px;line-height:1.5;color:#24303b">Thank you,<br><b>Jeff</b><br><span style="color:#6b7385">Patriot Peptides USA</span></p>`, "4 quick star ratings, about 20 seconds.", { show_hero: false, show_vials: false });
}
function text(first: string, on: string) {
  return [`Hi ${first}, thanks for ordering from Patriot Peptides USA. We've just started posting order ratings on our site, and yours would really help.`, "",
    `Rate order ${on} (4 quick star ratings: order accuracy, shipping speed, packaging and communication; about 20 seconds):`, `https://www.patriotpeptides-usa.com/rate.html?order=${encodeURIComponent(on)}`,
    "You'll sign in with the email you ordered with.", "", "Only your first name and last initial are shown with your stars, and every rating is reviewed before it's posted. Anything we could do better? Just reply to this email.", "",
    "Thank you,", "Jeff", "Patriot Peptides USA", "", `You're getting this one-time note because you ordered from us. Reply "stop" and we won't ask again.`, "For research use only. Not for human consumption."].join("\n");
}
Deno.serve(async req => {
  const j = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
  try {
    const p = await req.json().catch(() => ({}));
    const k = await fetch(`${SB}/rest/v1/pst_app_secrets?select=value&key=eq.review_ask_key`, { headers: H }).then(r => r.json());
    if (!p.key || !k?.[0]?.value || p.key !== k[0].value) return j({ ok: false, error: "forbidden" }, 403);
    const list = (Array.isArray(p.orders) ? p.orders : []).map(String).filter((x: string) => /^PP-O\d+$/.test(x));
    if (!list.length) return j({ ok: false, error: "no orders" }, 400);
    const rows = await fetch(`${SB}/rest/v1/orders?select=order_number,status,customer_email,shipping_name&order_number=in.(${list.join(",")})`, { headers: H }).then(r => r.json());
    const out = [];
    for (const o of rows) {
      const email = String(o.customer_email || "").trim(), first = String(o.shipping_name || "").trim().split(/\s+/)[0] || "there";
      if (String(o.status).toLowerCase() !== "delivered" || !email.includes("@")) { out.push({ order: o.order_number, skipped: o.status }); continue; }
      if (p.dry) { out.push({ order: o.order_number, to: mask(email), first, dry: true }); continue; }
      const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: FROM, to: [email], reply_to: REPLY, subject: `${first}, how did we do on your order?`, html: html(first, o.order_number), text: text(first, o.order_number) }) });
      const d = await r.json().catch(() => ({}));
      out.push({ order: o.order_number, to: mask(email), ok: r.ok, id: d.id || null, error: r.ok ? null : (d.message || d.error || r.status) });
    }
    return j({ ok: true, from: FROM.replace(/<.*>/, "").trim(), results: out });
  } catch (e) { return j({ ok: false, error: String((e as Error)?.message || e) }, 500); }
});
