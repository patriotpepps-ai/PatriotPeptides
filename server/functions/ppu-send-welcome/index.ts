// ppu-send-welcome (Dec 20 2026): branded WELCOME10 email after a new account is created.
// Callers:
//   DB trigger ppu_welcome_email_on_profile  POST { user_id } + x-hook-key
//   owner / tests                             POST { preview_only: true, first_name? } + admin JWT or x-hook-key
// Live sends look up customer_profiles by user_id. Caller-supplied email is ignored.
// Dedup: ppu_welcome_emails.user_id primary key. A user never gets two welcome emails.
// Deploy with JWT verification off (this function checks the hook key or admin session itself).
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { buildWelcomeEmail, firstName, type Rec } from "../_shared/ppu-email.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") || "";
const FROM_EMAIL = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>";
const REPLY_TO_EMAIL = Deno.env.get("REPLY_TO_EMAIL") || "info@patriotpeptides-usa.com";
const STAGING = (Deno.env.get("STAGING") ?? "") === "1";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-hook-key", "Access-Control-Allow-Methods": "POST, OPTIONS" };

const json = (b: Rec, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const emailOk = (v: unknown) => { const s = String(v ?? "").trim().toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : ""; };
const isUuid = (s: unknown) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s || ""));

async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(d?.message || d?.error || `Database request failed (${r.status}).`);
  return d;
}
async function hmac(text: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SERVICE_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const unsub = async (address: string) => `${SUPABASE_URL}/functions/v1/send-email-blast?email=${encodeURIComponent(address)}&token=${await hmac(address)}`;

async function hookOk(req: Request) {
  const k = req.headers.get("x-hook-key") || "";
  if (!k) return false;
  const rows = await rest("pst_app_secrets?select=value&key=eq.hook_key");
  return !!rows?.[0]?.value && rows[0].value === k;
}
async function requireAdmin(req: Request) {
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return null;
  const userResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_ANON_KEY, Authorization: authorization } });
  const user = await userResponse.json().catch(() => null);
  if (!userResponse.ok || !user?.id) return null;
  const query = new URLSearchParams({ select: "user_id,email,is_active", is_active: "eq.true", limit: "1", or: `(user_id.eq.${user.id},email.ilike.${user.email || ""})` });
  const admins = await rest(`admin_users?${query.toString()}`);
  return Array.isArray(admins) && admins.length ? user : null;
}

async function claim(userId: string, address: string) {
  const inserted = await rest("ppu_welcome_emails", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify({ user_id: userId, email: address, status: "sending" }),
  });
  return Array.isArray(inserted) && inserted.length > 0;
}
async function mark(userId: string, patch: Rec) {
  await rest(`ppu_welcome_emails?user_id=eq.${userId}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }) });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
    const payload = await req.json().catch(() => ({}));
    const hooked = await hookOk(req);
    const admin = hooked ? null : await requireAdmin(req);
    if (!hooked && !admin) return json({ ok: false, error: "Unauthorized." }, 401);

    if (payload.preview_only === true || payload.dry === true) {
      const name = firstName(payload.first_name);
      const previewAddress = emailOk(admin?.email) || "preview@example.com";
      const built = buildWelcomeEmail(name, await unsub(previewAddress));
      return json({ ok: true, preview_only: true, preview: { subject: "Welcome to Patriot Peptides USA — 10% off your first order", first_name: name, ...built } });
    }

    if (!hooked) return json({ ok: false, error: "Live welcome emails can only be sent by the signup trigger." }, 403);
    const userId = String(payload.user_id || "");
    if (!isUuid(userId)) return json({ ok: false, error: "user_id is required." }, 400);

    const profiles = await rest(`customer_profiles?user_id=eq.${userId}&select=user_id,email,first_name&limit=1`);
    const profile = Array.isArray(profiles) ? profiles[0] : null;
    const address = emailOk(profile?.email);
    if (!profile || !address) return json({ ok: true, skipped: true, reason: "profile_or_email_missing" });

    const already = await rest(`ppu_welcome_emails?user_id=eq.${userId}&select=user_id,status&limit=1`);
    const prior = Array.isArray(already) ? already[0] : null;
    if (prior?.status === "sent") return json({ ok: true, skipped: true, reason: "already_sent" });
    if (prior?.status === "sending") return json({ ok: true, skipped: true, reason: "already_claimed" });
    if (prior?.status === "failed") {
      await mark(userId, { status: "sending", error: null });
    } else {
      const claimed = await claim(userId, address);
      if (!claimed) return json({ ok: true, skipped: true, reason: "already_claimed" });
    }

    const name = firstName(profile.first_name);
    const built = buildWelcomeEmail(name, await unsub(address));
    const subject = "Welcome to Patriot Peptides USA — 10% off your first order";
    if (STAGING || !RESEND_API_KEY) {
      await mark(userId, { status: "sent", sent_at: new Date().toISOString(), first_name: name, staging: STAGING || !RESEND_API_KEY });
      return json({ ok: true, sent: false, staging: true, to: address, first_name: name });
    }
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM_EMAIL, to: [address], reply_to: REPLY_TO_EMAIL, subject, html: built.html, text: built.text,
        headers: { "List-Unsubscribe": `<${await unsub(address)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
        tags: [{ name: "message_type", value: "welcome_email" }],
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      await mark(userId, { status: "failed", error: String(data?.message || data?.error || r.status).slice(0, 400) });
      throw new Error(data?.message || data?.error || `Email provider rejected the welcome email (${r.status}).`);
    }
    await mark(userId, { status: "sent", sent_at: new Date().toISOString(), email_id: data?.id || null, first_name: name, error: null });
    return json({ ok: true, sent: true, email_id: data?.id || null });
  } catch (e) {
    return json({ ok: false, error: (e as Error)?.message || "Something went wrong." }, 400);
  }
});
