// ppu-credit-remind (Dec 20 2026): email customers who still have unused store credit.
// First reminder after the credit has sat unused for 14 days, then at most once every 30 days.
// Tracking lives in ppu_store_credit_reminders so the same person is not emailed twice in a cooldown.
// POST { action: "tick", dry?: true } + x-hook-key. Deploy with JWT verification off.
const SB = Deno.env.get("SUPABASE_URL") || "";
const SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const RESEND = Deno.env.get("RESEND_API_KEY") || "";
const FROM = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>";
const REPLY = Deno.env.get("REPLY_TO_EMAIL") || "info@patriotpeptides-usa.com";
const SITE = (Deno.env.get("SITE_URL") || "https://www.patriotpeptides-usa.com").replace(/\/$/, "");
const STAGING = (Deno.env.get("STAGING") ?? "") === "1";
type Rec = Record<string, any>;
const json = (b: Rec, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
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

function email(first: string, amount: string) {
  const hi = first ? `Hi ${esc(first)},` : "Hi,";
  const link = `${SITE}/account.html#rewards`;
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#eef1f5"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef1f5"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#fff;border-radius:14px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#24303b">
<tr><td bgcolor="#0A1020" style="background:#0A1020;padding:18px 20px;text-align:center;color:#fff;font-weight:800;letter-spacing:.08em">PATRIOT PEPTIDES</td></tr>
<tr><td style="padding:28px 24px"><p style="margin:0 0 8px;color:#C8102E;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase">Store credit</p>
<h1 style="margin:0 0 14px;color:#12266E;font-family:Georgia,serif;font-size:28px;font-weight:500">You still have ${esc(amount)} in store credit</h1>
<p style="margin:0 0 14px;font-size:16px;line-height:1.55">${hi} Your Patriot Peptides USA account still has <b>${esc(amount)}</b> in unused store credit. You can apply it at checkout on your next order.</p>
<p style="margin:18px 0"><a href="${esc(link)}" style="display:inline-block;padding:13px 22px;border-radius:8px;background:#12266E;color:#fff;text-decoration:none;font-weight:700">See my rewards</a></p>
<p style="margin:0;font-size:14px;color:#66717d">This is a one-time reminder about credit already on your account. We won't send another for 30 days unless new credit lands.</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [`You still have ${amount} in store credit`, "", first ? `Hi ${first},` : "Hi,", `Your account still has ${amount} in unused store credit. Apply it at checkout on your next order.`, `See my rewards: ${link}`].join("\n");
  return { subject: `You still have ${amount} in store credit`, html, text };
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
      const built = email(String(row.first_name || "").trim(), money(Number(row.balance_cents || 0)));
      if (!STAGING) {
        const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY, subject: built.subject, html: built.html, text: built.text }) });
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
