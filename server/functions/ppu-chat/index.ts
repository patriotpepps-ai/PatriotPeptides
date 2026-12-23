// ppu-chat (Dec 20 2026): storefront AI chat + Talk to Jeff handoff.
// Grounded in live catalog, kit rules, payment methods, and published store policies.
// Hard-blocks dosing / reconstitution-for-use / injection / medical questions before any model call.
// Rate limits protect a small prepaid API balance. Deploy with verify_jwt off (public widget).
// Secrets: OPENAI_API_KEY (required for the default provider). Optional: CHAT_PROVIDER=openai|anthropic,
// CHAT_MODEL=gpt-6-luna|gpt-4o-mini|claude-haiku-5-5. Defaults: CHAT_PROVIDER=openai, CHAT_MODEL=gpt-6-luna.
// Talk to Jeff live alerts go to the owner bell, ppu-owner-push, and Resend owner email.
import { serviceKey } from "../_shared/keys.ts";
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { brandedShell } from "../_shared/ppu-email.ts";
import {
  DEFAULT_SETTINGS, HANDOFF_MAX, INPUT_MAX, REFUSAL_OFFER,
  buildSystemPrompt, checkRateLimit, classifyGuardrail, cleanText, faqAnswer,
  inBusinessHours, replyLooksMedical, sanitizeCustomerText, staticStoreFacts,
  validateChatInput, validateHandoff
} from "./core.mjs";

type Rec = Record<string, any>;
const SB = Deno.env.get("SUPABASE_URL") || "", SR = serviceKey(), ANON = Deno.env.get("SUPABASE_ANON_KEY") || "";
const RESEND = Deno.env.get("RESEND_API_KEY") || "", FROM = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>";
const REPLY = Deno.env.get("REPLY_TO_EMAIL") || "", SITE = (Deno.env.get("SITE_URL") || "https://www.patriotpeptides-usa.com").replace(/\/$/, "");
const PROVIDER = (Deno.env.get("CHAT_PROVIDER") || "openai").toLowerCase();
const MODEL = Deno.env.get("CHAT_MODEL") || (PROVIDER === "anthropic" ? "claude-haiku-5-5" : "gpt-6-luna");
const OPENAI = Deno.env.get("OPENAI_API_KEY") || "", ANTHROPIC = Deno.env.get("ANTHROPIC_API_KEY") || "";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: Rec, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const H = { apikey: SR, Authorization: `Bearer ${SR}`, "Content-Type": "application/json" };
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const d = await r.json().catch(() => null); if (!r.ok) throw new Error(d?.message || `Database error (${r.status})`); return d;
}
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
async function sha(s: string) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 32); }
async function sendMail(to: string[], subject: string, html: string, text: string, replyTo?: string) {
  if (!RESEND || !to.length) return { ok: false, skipped: true };
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: FROM, to, subject, html, text, ...(replyTo ? { reply_to: replyTo } : REPLY ? { reply_to: REPLY } : {}) }) });
  return { ok: r.ok };
}

async function isOwnerRequest(req: Request) {
  try {
    const auth = req.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ") || (ANON && auth.endsWith(ANON))) return false;
    const r = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: ANON || SR, Authorization: auth } });
    const u = await r.json().catch(() => null);
    if (!r.ok || !u?.id) return false;
    const rows = await rest(`admin_users?select=user_id&user_id=eq.${encodeURIComponent(u.id)}&is_active=eq.true&limit=1`);
    return Array.isArray(rows) && rows.length > 0;
  } catch { return false; }
}

let catalogCache: { at: number; facts: string; kitText: string } | null = null;
async function loadKnowledge() {
  if (catalogCache && Date.now() - catalogCache.at < 5 * 60e3) return catalogCache;
  const [products, kits, pays] = await Promise.all([
    rest("product_catalog?select=display_name,sort_name,strength,category,price,sale_enabled,sale_price,is_active&is_active=eq.true&order=display_name.asc&limit=300").catch(() => []),
    rest("ppu_store_settings?select=kit_rules&id=eq.1").catch(() => []),
    rest("site_payment_options?select=payment_methods&id=eq.1").catch(() => [])
  ]);
  const rows = (Array.isArray(products) ? products : []).filter((p: Rec) => p && p.category !== "Merch");
  const catalog = rows.map((p: Rec) => {
    const price = p.sale_enabled && p.sale_price != null ? p.sale_price : p.price;
    return `${p.display_name || p.sort_name} ${p.strength || ""} · ${p.category || "item"} · $${Number(price || 0).toFixed(2)}`.replace(/\s+/g, " ").trim();
  }).join("\n");
  const rules = kits?.[0]?.kit_rules || {};
  const tiers = Array.isArray(rules.tiers) ? rules.tiers.map((t: Rec) => `${t.vials} vials ${t.pct}% off`).join(", ") : "see kit.html";
  const bac = rules.bac?.on === false ? "BAC water kit deal off" : `BAC water: ${rules.bac?.vials || 5}+ = ${rules.bac?.pct ?? 10}% off`;
  const kitText = `Build-A-Kit savings currently: ${tiers}. ${bac}. Savings apply automatically in the bag. Wholesale 10-vial kits do not count toward research-vial kit tiers.`;
  const methods = Array.isArray(pays?.[0]?.payment_methods) ? pays[0].payment_methods.filter((m: Rec) => m && m.enabled !== false) : [];
  const payLine = methods.length
    ? "Live checkout methods: " + methods.map((m: Rec) => `${m.label}${m.account ? ` (${m.account})` : ""}${m.discountPercent ? `, ${m.discountPercent}% off` : ""}`).join("; ") + "."
    : "";
  const facts = [staticStoreFacts(), kitText, payLine, "CATALOG (active, customer prices):", catalog || "(catalog unavailable; send shoppers to catalog.html)"].filter(Boolean).join("\n");
  catalogCache = { at: Date.now(), facts, kitText };
  return catalogCache;
}

async function loadSettings() {
  try {
    const row = (await rest("ppu_chat_settings?select=enabled,timezone,hours,greeting&id=eq.1"))?.[0];
    if (!row) return { ...DEFAULT_SETTINGS };
    return {
      enabled: row.enabled === true,
      timezone: row.timezone || DEFAULT_SETTINGS.timezone,
      hours: row.hours && typeof row.hours === "object" ? row.hours : DEFAULT_SETTINGS.hours,
      greeting: row.greeting || DEFAULT_SETTINGS.greeting
    };
  } catch { return { ...DEFAULT_SETTINGS }; }
}

async function rateCounts(ipHash: string | null, sessionKey: string, kind: string) {
  const hourAgo = new Date(Date.now() - 36e5).toISOString();
  const tenAgo = new Date(Date.now() - 6e5).toISOString();
  const q = async (filter: string) => ((await rest(`ppu_chat_rate?select=id&${filter}`).catch(() => [])) as Rec[]).length;
  const kindEq = `kind=eq.${kind}`;
  return {
    ip10m: ipHash ? await q(`${kindEq}&ip_hash=eq.${ipHash}&created_at=gte.${tenAgo}`) : 0,
    ipHour: ipHash ? await q(`${kindEq}&ip_hash=eq.${ipHash}&created_at=gte.${hourAgo}`) : 0,
    sessionHour: sessionKey ? await q(`${kindEq}&session_key=eq.${encodeURIComponent(sessionKey)}&created_at=gte.${hourAgo}`) : 0,
    globalHour: await q(`${kindEq}&created_at=gte.${hourAgo}`)
  };
}

async function touchRate(ipHash: string | null, sessionKey: string, kind: string) {
  await rest("ppu_chat_rate", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ ip_hash: ipHash, session_key: sessionKey, kind }) }).catch(() => {});
}

async function getSession(sessionKey: string, extra: Rec) {
  const found = (await rest(`ppu_chat_sessions?select=*&session_key=eq.${encodeURIComponent(sessionKey)}`).catch(() => []))?.[0];
  if (found) {
    await rest(`ppu_chat_sessions?id=eq.${found.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ last_message_at: new Date().toISOString(), ...extra }) }).catch(() => {});
    return found;
  }
  const row = (await rest("ppu_chat_sessions", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ session_key: sessionKey, last_message_at: new Date().toISOString(), ...extra }) }))?.[0];
  return row;
}

async function addMessage(sessionId: string, row: Rec) {
  await rest("ppu_chat_messages", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ session_id: sessionId, ...row }) }).catch(() => {});
}

async function history(sessionId: string) {
  const rows = (await rest(`ppu_chat_messages?select=role,content&session_id=eq.${sessionId}&order=created_at.asc&limit=16`).catch(() => [])) as Rec[];
  return (rows || []).filter(r => r.role === "visitor" || r.role === "assistant").slice(-8);
}

async function callModel(system: string, turns: Rec[]) {
  const messages = turns.map(t => ({ role: t.role === "assistant" ? "assistant" : "user", content: String(t.content || "").slice(0, INPUT_MAX) }));
  if (PROVIDER === "anthropic") {
    if (!ANTHROPIC) throw new Error("missing anthropic key");
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 400, system, messages })
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d?.error?.message || `anthropic ${r.status}`);
    return String(d?.content?.[0]?.text || "").trim();
  }
  if (!OPENAI) throw new Error("missing openai key");
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${OPENAI}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_completion_tokens: 400, messages: [{ role: "system", content: system }, ...messages] })
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error?.message || `openai ${r.status}`);
  return String(d?.choices?.[0]?.message?.content || "").trim();
}

async function alertJeff(kind: string, session: Rec, name: string, contact: string, message: string) {
  const live = kind === "live";
  const title = `${live ? "Talk to Jeff live" : "Chat note"} · ${name}`.slice(0, 160);
  const preview = `${contact}: ${message.replace(/\s+/g, " ")}`.slice(0, 200);
  try {
    await rest("pst_inbox", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ role: "owner", user_id: null, kind: "message", title, body: preview, url: "owner.html#aichat" }) });
    const hk = (await rest("pst_app_secrets?select=value&key=eq.hook_key"))?.[0]?.value || "";
    await fetch(`${SB}/functions/v1/ppu-owner-push`, { method: "POST", headers: { "Content-Type": "application/json", "x-hook-key": hk }, body: JSON.stringify({ field: "messages", title, body: preview, url: "owner.html#aichat", tag: `chat-${session?.id || ""}` }) });
  } catch (e) { console.log("notify", (e as Error).message); }
  try {
    const env = (Deno.env.get("ADMIN_ALERT_EMAILS") || "").split(/[,;\s]+/).filter(e => e.includes("@"));
    const owners = env.length ? env : ((await rest("admin_users?select=email&is_active=eq.true")) as Rec[]).map(r => String(r.email || "").trim()).filter(e => e.includes("@"));
    const replyTo = contact.includes("@") ? contact : undefined;
    const shell = (inner: string) => brandedShell(inner, "Patriot Peptides USA", { site_url: SITE, show_hero: false, show_vials: false });
    await sendMail([...new Set(owners)], title, shell(`<p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#C8102E">AI Chat</p><h1 style="margin:0 0 12px;font-size:22px;color:#0A1020">${esc(title)}</h1><table style="font-size:14px;margin:0 0 12px"><tr><td style="padding:2px 12px 2px 0;color:#6b7385">From</td><td>${esc(name)}</td></tr><tr><td style="padding:2px 12px 2px 0;color:#6b7385">Contact</td><td>${esc(contact)}</td></tr><tr><td style="padding:2px 12px 2px 0;color:#6b7385">When</td><td>${live ? "During business hours" : "After hours / follow-up"}</td></tr></table><div style="padding:14px;border-radius:10px;background:#f6f8fb;border:1px solid #e3e8ef;white-space:pre-wrap;font-size:15px;line-height:1.5">${esc(message)}</div><p style="margin:14px 0 0;font-size:13px;color:#6b7385">Open More → AI Chat in the owner app.</p>`), `${title}\n${contact}\n\n${message}\n\n${SITE}/owner.html#aichat`, replyTo);
  } catch (e) { console.log("owner email", (e as Error).message); }
}

serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    if (cleanText(b.website, 200)) return json({ ok: true, reply: "Thanks." });
    const action = String(b.action || "chat");
    const settings = await loadSettings();
    // Preview (?ppu-chat=1) only bypasses the off switch for a signed-in active owner, so the
    // public can't spend the prepaid model balance while chat is switched off.
    const preview = b.preview === true && !settings.enabled ? await isOwnerRequest(req) : false;
    if (!settings.enabled && !preview) return json({ ok: false, error: "Chat is not switched on yet.", enabled: false }, 403);

    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
    const ipHash = ip ? await sha(`ppu-chat:${ip}`) : null;
    let sessionKey = cleanText(b.session_key, 80);
    if (!/^[a-zA-Z0-9_-]{8,80}$/.test(sessionKey)) sessionKey = crypto.randomUUID();
    const hoursOpen = inBusinessHours(new Date(), settings);
    const page = cleanText(b.page_url, 300) || null;
    const ua = cleanText(req.headers.get("user-agent"), 180) || null;

    if (action === "status") {
      return json({ ok: true, enabled: settings.enabled || preview, hours_open: hoursOpen, timezone: settings.timezone, hours: settings.hours, greeting: settings.greeting, session_key: sessionKey });
    }

    if (action === "handoff") {
      const v = validateHandoff(b);
      if (!v.ok) return json({ ok: false, error: v.error }, 400);
      const counts = await rateCounts(ipHash, sessionKey, "handoff");
      const lim = checkRateLimit(counts, "handoff");
      if (!lim.ok) return json({ ok: false, error: lim.error }, 429);
      await touchRate(ipHash, sessionKey, "handoff");
      const kind = hoursOpen && b.live !== false ? "live" : "offline";
      const session = await getSession(sessionKey, { visitor_name: v.name, visitor_contact: v.contact, ip_hash: ipHash, user_agent: ua, page_url: page, escalated: true, escalation_kind: kind });
      await addMessage(session.id, { role: "handoff", content: `${v.name} · ${v.contact}\n${v.message}`.slice(0, HANDOFF_MAX), escalated: true });
      await alertJeff(kind, session, v.name!, v.contact!, v.message!);
      const reply = kind === "live"
        ? "Jeff has been alerted. He'll follow up at the contact you left."
        : "Jeff is away right now. Your note is saved and he'll follow up at the contact you left.";
      return json({ ok: true, reply, session_key: sessionKey, hours_open: hoursOpen, escalated: true });
    }

    const vin = validateChatInput(b.message);
    if (!vin.ok) return json({ ok: false, error: vin.error }, 400);
    const counts = await rateCounts(ipHash, sessionKey, "chat");
    const lim = checkRateLimit(counts, "chat");
    if (!lim.ok) return json({ ok: false, error: lim.error }, 429);
    await touchRate(ipHash, sessionKey, "chat");

    let user_id: string | null = null;
    const auth = req.headers.get("Authorization") || "";
    if (auth.startsWith("Bearer ") && ANON && !auth.endsWith(ANON)) {
      const r = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: ANON || SR, Authorization: auth } });
      const u = await r.json().catch(() => null); if (r.ok && u?.id) user_id = u.id;
    }

    const session = await getSession(sessionKey, { ip_hash: ipHash, user_agent: ua, page_url: page, user_id });
    await addMessage(session.id, { role: "visitor", content: vin.message! });

    const gate = classifyGuardrail(vin.message!);
    if (gate.block) {
      await addMessage(session.id, { role: "assistant", content: REFUSAL_OFFER, guardrail_triggered: true, blocked_reason: gate.reason });
      await rest(`ppu_chat_sessions?id=eq.${session.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ escalated: true, escalation_kind: "guardrail", last_message_at: new Date().toISOString() }) }).catch(() => {});
      return json({ ok: true, reply: REFUSAL_OFFER, session_key: sessionKey, hours_open: hoursOpen, guardrail: true, offer_jeff: true });
    }

    const knowledge = await loadKnowledge();
    let reply = "";
    try {
      const turns = await history(session.id);
      reply = await callModel(buildSystemPrompt(knowledge), turns);
    } catch (e) {
      console.log("model", (e as Error).message);
      reply = faqAnswer(vin.message!, knowledge) || "I can help with shipping, returns, payments, lab reports, and catalog questions. For anything else, use the Contact page or ask to talk to Jeff.";
    }
    reply = sanitizeCustomerText(reply).slice(0, 2000);
    if (!reply || replyLooksMedical(reply)) reply = REFUSAL_OFFER;
    const blocked = reply === REFUSAL_OFFER;
    await addMessage(session.id, { role: "assistant", content: reply, guardrail_triggered: blocked, blocked_reason: blocked ? "model" : null });
    return json({ ok: true, reply, session_key: sessionKey, hours_open: hoursOpen, guardrail: blocked, offer_jeff: blocked });
  } catch (e) {
    console.log("ppu-chat", (e as Error).message);
    return json({ ok: false, error: "Chat is unavailable right now. Please use the Contact page." }, 500);
  }
});
