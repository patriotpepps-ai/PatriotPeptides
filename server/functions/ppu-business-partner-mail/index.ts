// ppu-business-partner-mail (Dec 21 2026): emails for Business Partners (server/sql/99ac_business_partners.sql). Not part of the partner program.
//   ordered  {id: order}    the partner who placed it -> their order confirmation, once per order
//   update   {id: order}    owner signed in           -> the partner: the order as it stands (shipping quote, tracking, message)
//   approved {id: user}     owner signed in, or x-hook-key (our own database) -> the partner: your account is ready
// Same branded template as every other email. Deploy with verify_jwt off (it checks the caller itself).
import { serviceKey } from "../_shared/keys.ts";
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { buildMail } from "./mail.ts";

const SB = Deno.env.get("SUPABASE_URL") || "", SR = serviceKey(), ANON = Deno.env.get("SUPABASE_ANON_KEY") || "";
const RESEND = Deno.env.get("RESEND_API_KEY") || "", FROM = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>";
const REPLY = Deno.env.get("REPLY_TO_EMAIL") || "info@patriotpeptides-usa.com", SITE = (Deno.env.get("SITE_URL") || "https://www.patriotpeptides-usa.com").replace(/\/$/, "");
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const isUuid = (s: unknown) => /^[0-9a-f-]{36}$/i.test(String(s || ""));

async function rpc(fn: string, args: unknown) {
  const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: SR, Authorization: `Bearer ${SR}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const t = await r.text(); if (!r.ok) throw new Error(`${fn}: ${r.status} ${t}`); return t ? JSON.parse(t) : null;
}
async function signedIn(req: Request) {
  const a = req.headers.get("Authorization") || ""; if (!a.startsWith("Bearer ")) return null;
  const r = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: ANON || SR, Authorization: a } }); const u = await r.json().catch(() => null);
  return r.ok && isUuid(u?.id) ? u : null;
}

// our own database, with the key it already uses for the other emails. Only 'approved' accepts it; it acts as the owner.
async function hookOwner(req: Request) {
  const k = req.headers.get("x-hook-key") || ""; if (!k) return null;
  const get = async (q: string) => { const r = await fetch(`${SB}/rest/v1/${q}`, { headers: { apikey: SR, Authorization: `Bearer ${SR}` } }); return r.ok ? await r.json() : []; };
  const s = await get("pst_app_secrets?select=value&key=eq.hook_key"); if (!s[0]?.value || s[0].value !== k) return null;
  const a = await get("admin_users?select=user_id&is_active=eq.true&limit=1"); return isUuid(a[0]?.user_id) ? { id: a[0].user_id } : null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  let claimed = "";
  try {
    const { action, id } = await req.json().catch(() => ({}));
    if (!["ordered", "update", "approved"].includes(action) || !isUuid(id)) return json({ ok: false, error: "Bad request" }, 400);
    const user = (action === "approved" ? await hookOwner(req) : null) || await signedIn(req); if (!user) return json({ ok: false, error: "Please log in." }, 401);
    const data = await rpc("bp_mail_claim", { p_kind: action, p_id: id, p_user: user.id });
    if (!data) return json({ ok: false, error: "Nothing to send." }, 404);
    if (action === "ordered") claimed = id;
    const m = buildMail(action, data, SITE, REPLY);
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: FROM, to: [m.to], reply_to: REPLY, subject: m.subject, html: m.html, text: m.text }) });
    if (!r.ok) throw new Error(`resend ${r.status} ${await r.text().catch(() => "")}`);
    return json({ ok: true });
  } catch (e) {
    console.log("business partner mail failed", String((e as Error)?.message || e));
    if (claimed) await rpc("bp_mail_unclaim", { p_id: claimed }).catch(() => {}); // so it can be sent again
    return json({ ok: false, error: "The email didn't send." }, 502);
  }
});
