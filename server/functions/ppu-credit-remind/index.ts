// ppu-credit-remind (Dec 20 2026): email customers who still have unused store credit.
// First reminder after the credit has sat unused for 14 days, then at most once every 30 days.
// Tracking lives in ppu_store_credit_reminders so the same person is not emailed twice in a cooldown.
// POST { action: "tick", dry?: true } + x-hook-key. Deploy with JWT verification off.
import { linkKey, serviceKey } from "../_shared/keys.ts";
import { buildBrandedEmail, firstName } from "../_shared/ppu-email.ts";

const SB = Deno.env.get("SUPABASE_URL") || "";
const SR = serviceKey();
const RESEND = Deno.env.get("RESEND_API_KEY") || "";
const FROM = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>";
const REPLY = Deno.env.get("REPLY_TO_EMAIL") || "info@patriotpeptides-usa.com";
const SITE = (Deno.env.get("SITE_URL") || "https://www.patriotpeptides-usa.com").replace(/\/$/, "");
const STAGING = (Deno.env.get("STAGING") ?? "") === "1";
type Rec = Record<string, any>;
const json = (b: Rec, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const money = (cents: number) => `$${(Math.max(0, cents) / 100).toFixed(2)}`;

async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { apikey: SR, Authorization: `Bearer ${SR}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.message || `Database request failed (${r.status})`);
  return d;
}
async function hookOk(req: Request) {
  const k = req.headers.get("x-hook-key") || "";
  if (!k) return false;
  const rows = await rest("pst_app_secrets?select=value&key=eq.hook_key");
  return !!rows?.[0]?.value && rows[0].value === k;
}
async function hmac(text: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(await linkKey()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const unsub = async (address: string) => `${SB}/functions/v1/send-email-blast?email=${encodeURIComponent(address)}&token=${await hmac(address)}`;

function email(first: string, amount: string, unsubscribeUrl: string) {
  const name = firstName(first);
  const link = `${SITE}/account.html#rewards`;
  const built = buildBrandedEmail({
    first_name: name,
    category: "Store credit",
    headline: `You still have ${amount} in store credit`,
    message: `Your Patriot Peptides USA account still has ${amount} in unused store credit. You can apply it at checkout on your next order.`,
    button_text: "See my rewards",
    button_url: link,
    feature_title: `${amount} ready to use`,
    feature_body: "Apply it at checkout on your next order.",
    show_hero: true,
    show_vials: true,
    final_note: "This is a reminder about credit already on your account. We won't send another for 30 days unless new credit lands.",
    unsubscribe_url: unsubscribeUrl,
    unsubscribe_reason: "You are receiving this reminder because you have unused store credit on your Patriot Peptides USA account.",
    site_url: SITE,
    reply_to: REPLY,
  });
  return { subject: `You still have ${amount} in store credit`, html: built.html, text: built.text };
}

Deno.serve(async req => {
  try {
    if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
    if (!(await hookOk(req))) return json({ ok: false, error: "bad hook key" }, 401);
    const body = await req.json().catch(() => ({}));
    if (body.action && body.action !== "tick") return json({ ok: false, error: "Unknown action" }, 400);
    const rows = await rest("rpc/ppu_store_credit_remind_candidates", { method: "POST", body: "{}" });
    const list = Array.isArray(rows) ? rows : [];
    if (body.dry) return json({ ok: true, dry: true, count: list.length, sample: list.slice(0, 5) });
    if (!STAGING && !RESEND) throw new Error("Email provider is not configured.");
    let sent = 0;
    for (const row of list) {
      const to = String(row.customer_email || "").trim().toLowerCase();
      if (!to.includes("@")) continue;
      const built = email(String(row.first_name || "").trim(), money(Number(row.balance_cents || 0)), await unsub(to));
      if (!STAGING) {
        const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY, subject: built.subject, html: built.html, text: built.text, headers: { "List-Unsubscribe": `<${await unsub(to)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }) });
        if (!r.ok) continue;
      }
      await rest("ppu_store_credit_reminders?on_conflict=customer_user_id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ customer_user_id: row.customer_user_id, customer_email: to, last_emailed_at: new Date().toISOString(), last_balance_cents: row.balance_cents, credit_since: row.credit_since, updated_at: new Date().toISOString() }),
      });
      sent++;
    }
    return json({ ok: true, sent, checked: list.length, staging: STAGING });
  } catch (e) {
    return json({ ok: false, error: (e as Error)?.message || "error" }, 400);
  }
});
