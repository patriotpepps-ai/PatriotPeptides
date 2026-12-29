// ppu-owner-order-mail (Dec 24 2026): emails the owner about new orders that nothing else emailed about (server/sql/99au_owner_order_emails.sql).
// Called once a minute by our own database with x-hook-key, only when something is waiting. It takes no input, and only ever writes to the owner.
// Deploy with verify_jwt off (it checks the caller itself).
import { serviceKey } from "../_shared/keys.ts";
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { buildOwnerMail } from "./mail.ts";

const SB = Deno.env.get("SUPABASE_URL") || "", SR = serviceKey();
const RESEND = Deno.env.get("RESEND_API_KEY") || "", FROM = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>";
const REPLY = Deno.env.get("REPLY_TO_EMAIL") || "info@patriotpeptides-usa.com", SITE = (Deno.env.get("SITE_URL") || "https://www.patriotpeptides-usa.com").replace(/\/$/, "");
const H = { apikey: SR, Authorization: `Bearer ${SR}`, "Content-Type": "application/json" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

async function rows(q: string) {
  const r = await fetch(`${SB}/rest/v1/${q}`, { headers: H }); if (!r.ok) throw new Error(`${q.split("?")[0]}: ${r.status}`); return await r.json();
}
async function rpc(fn: string, args: unknown = {}) {
  const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: "POST", headers: H, body: JSON.stringify(args) });
  const t = await r.text(); if (!r.ok) throw new Error(`${fn}: ${r.status}`); return t ? JSON.parse(t) : null;
}
const list = (v: unknown) => [...new Set(String(v ?? "").split(/[;,\n]/).map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@")))];
async function owners() { // the same people send-order-email tells
  const set = list(Deno.env.get("ADMIN_ALERT_EMAILS")); if (set.length) return set;
  return list((await rows("admin_users?select=email&is_active=eq.true")).map((x: any) => x.email).join(","));
}

serve(async (req) => {
  const k = req.headers.get("x-hook-key") || "";
  let held = "", sent = 0;
  try {
    if (req.method !== "POST" || !k || (await rows("pst_app_secrets?select=value&key=eq.hook_key"))[0]?.value !== k) return json({ ok: false, error: "Not allowed." }, 403);
    const to = await owners(); if (!to.length || !RESEND) throw new Error("no owner address or mail key");
    for (let n = 0; n < 20; n++) {
      const o = await rpc("ppu_owner_mail_claim"); if (!o?.id) break;
      held = o.id;
      const m = buildOwnerMail(o, SITE);
      const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json", "Idempotency-Key": `owner-order-${o.id}` }, body: JSON.stringify({ from: FROM, to, reply_to: REPLY, subject: m.subject, html: m.html, text: m.text }) });
      if (!r.ok) throw new Error(`resend ${r.status}`);
      held = ""; sent++;
      await new Promise((ok) => setTimeout(ok, 600)); // stay under the mail service's per-second limit
    }
    return json({ ok: true, sent });
  } catch (e) {
    console.log("owner order mail failed", String((e as Error)?.message || e));
    if (held) await rpc("ppu_email_release", { p_kind: "owner", p_claim: held }).catch(() => {}); // tried again next minute
    return json({ ok: false, sent }, 502);
  }
});
