// Patriot Peptides USA · login-code
// Emails a 6-digit sign-in code (plus a one-tap button) so nobody needs to remember a password.
// POST { email, next, kind? } -> { ok:true } | { ok:false, reason:"no_account"|"too_many"|"bad_email"|"error" }
// Dec 22 2026: a code asked for on the Business Partners page comes without the button. The button opened a different browser from the
// email app, and a second tap failed, so people went in circles. They type the code on the page that's already open.
// Dec 27 2026: { email, kind:"reset" } emails a "choose a new password" button instead. Supabase's own mailer sent those before, and it only
// delivers to our own team. The button carries a one-time token that reset-password.html checks. It never says whether an account exists.
import { serviceKey } from "../_shared/keys.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") || "";
const FROM_EMAIL = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>";
const REPLY_TO_EMAIL = Deno.env.get("REPLY_TO_EMAIL") || "info@patriotpeptides-usa.com";
const SITE_URL = (Deno.env.get("SITE_URL") || "https://www.patriotpeptides-usa.com").replace(/\/$/, "");
const LOGO = `${SITE_URL}/img/email/emblem-96.png`;
const sb = createClient(Deno.env.get("SUPABASE_URL") || "", serviceKey(), { auth: { persistSession: false } });

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function mail(code: string, link: string, name: string) { // link "" = code only
  const digits = code.split("").map(d => `<td style="width:40px;height:52px;background:#0A1020;border:1px solid #2a3550;border-radius:8px;text-align:center;font:700 28px/52px -apple-system,Segoe UI,Arial,sans-serif;color:#ffffff">${d}</td><td style="width:6px"></td>`).join("");
  const how = link ? "this code on the sign-in screen." : "this code on the Business Partners page you already have open.";
  const html = `<!doctype html><html><body style="margin:0;background:#eef1f6;padding:24px 12px;font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#0A1020">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#0A1020;padding:20px;text-align:center"><img src="${LOGO}" width="56" height="56" alt="Patriot Peptides USA" style="display:inline-block"></td></tr>
<tr><td style="height:4px;background:#B22234"></td></tr>
<tr><td style="padding:28px 24px 8px;text-align:center"><h1 style="margin:0 0 8px;font-size:22px">Your sign-in code</h1>
<p style="margin:0 0 20px;color:#4a5568;font-size:15px">${name ? `Hi ${esc(name)}, type` : "Type"} ${how}</p>
<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr>${digits}</tr></table>
${link ? `<p style="margin:20px 0 6px;color:#4a5568;font-size:14px">Or skip typing and tap here:</p>
<a href="${link}" style="display:inline-block;background:#B22234;color:#ffffff;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:8px;font-size:15px">Sign me in</a>
` : ""}<p style="margin:22px 0 0;color:#4a5568;font-size:13px">Asked for more than one code? Use the newest email. Each new code replaces the last one.</p>
<p style="margin:10px 0 0;color:#718096;font-size:12px">Use it soon; it expires. If you didn't ask for it, ignore this email. Nobody can sign in without it.</p></td></tr>
<tr><td style="padding:18px 24px 24px;text-align:center;color:#a0aec0;font-size:11px">Patriot Peptides USA · patriotpeptides-usa.com</td></tr>
</table></td></tr></table></body></html>`;
  const text = `Your Patriot Peptides USA sign-in code: ${code}\n\nType ${link ? `it on the sign-in screen, or open this link to sign in without typing: ${link}` : how}\n\nAsked for more than one code? Use the newest email. Each new code replaces the last one.\nUse it soon; it expires. If you didn't ask for it, ignore this email.`;
  return { html, text };
}

function resetMail(link: string, name: string) {
  const html = `<!doctype html><html><body style="margin:0;background:#eef1f6;padding:24px 12px;font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#0A1020">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td style="background:#0A1020;padding:20px;text-align:center"><img src="${LOGO}" width="56" height="56" alt="Patriot Peptides USA" style="display:inline-block"></td></tr>
<tr><td style="height:4px;background:#B22234"></td></tr>
<tr><td style="padding:28px 24px 8px;text-align:center"><h1 style="margin:0 0 8px;font-size:22px">Choose a new password</h1>
<p style="margin:0 0 20px;color:#4a5568;font-size:15px">${name ? `Hi ${esc(name)}, tap` : "Tap"} the button to set a new password for your account.</p>
<a href="${link}" style="display:inline-block;background:#B22234;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:8px;font-size:16px">Choose a new password</a>
<p style="margin:22px 0 0;color:#4a5568;font-size:13px">Asked more than once? Use the newest email. The button works one time.</p>
<p style="margin:10px 0 0;color:#718096;font-size:12px">Use it soon; it expires. If you didn't ask for this, ignore this email and your password stays the same.</p></td></tr>
<tr><td style="padding:18px 24px 24px;text-align:center;color:#a0aec0;font-size:11px">Patriot Peptides USA · patriotpeptides-usa.com</td></tr>
</table></td></tr></table></body></html>`;
  const text = `Choose a new password for your Patriot Peptides USA account: ${link}\n\nAsked more than once? Use the newest email. The link works one time.\nUse it soon; it expires. If you didn't ask for this, ignore this email and your password stays the same.`;
  return { html, text };
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return out({ ok: false, reason: "error" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || "").trim().toLowerCase();
    const next = /^[a-z0-9._-]+\.html([?#][^\s"'<>]*)?$/i.test(String(body.next || "")) ? String(body.next) : "account.html";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return out({ ok: false, reason: "bad_email" });
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null;

    // throttle: 5 codes per email per 15 min, 20 per IP per 15 min
    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const [{ count: ce }, { count: ci }] = await Promise.all([
      sb.from("ppu_login_code_log").select("id", { count: "exact", head: true }).eq("email", email).gte("created_at", since),
      ip ? sb.from("ppu_login_code_log").select("id", { count: "exact", head: true }).eq("ip", ip).gte("created_at", since) : Promise.resolve({ count: 0 } as { count: number }),
    ]);
    if ((ce || 0) >= 5 || (ci || 0) >= 20) return out({ ok: false, reason: "too_many" });

    const { data: uid } = await sb.rpc("ppu_user_id_by_email", { p_email: email });
    await sb.from("ppu_login_code_log").insert({ email, ip, found: !!uid });
    const reset = body.kind === "reset";
    if (!uid) return out(reset ? { ok: true } : { ok: false, reason: "no_account" });

    const { data, error } = await sb.auth.admin.generateLink({ type: reset ? "recovery" : "magiclink", email, options: { redirectTo: `${SITE_URL}/${reset ? "reset-password.html" : next}` } });
    if (error || !data?.properties?.email_otp || !data.properties.hashed_token) throw error || new Error("no code");
    const meta = (data.user?.user_metadata || {}) as Record<string, string>;
    const link = /^business-partners\.html/i.test(next) ? "" : data.properties.action_link;
    const first = String(meta.first_name || "").trim();
    const { html, text } = reset ? resetMail(`${SITE_URL}/reset-password.html#reset=${encodeURIComponent(data.properties.hashed_token)}`, first) : mail(data.properties.email_otp, link, first);
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM_EMAIL, to: [email], reply_to: REPLY_TO_EMAIL, subject: reset ? "Choose a new Patriot Peptides password" : `${data.properties.email_otp} is your Patriot Peptides sign-in code`, html, text }) });
    if (!r.ok) { console.log("resend failed", r.status, await r.text().catch(() => "")); return out({ ok: false, reason: "error" }); }
    return out({ ok: true });
  } catch (e) { console.log("login-code error", String((e as Error)?.message || e)); return out({ ok: false, reason: "error" }); }
});
