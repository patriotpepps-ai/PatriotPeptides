// Patriot Peptides USA · pepkeep-send
// Sends orders a customer chose to "Send to my PepKeep" (checkout opt-in) to orders@pepkeep.io, PepKeep's invoice inbox.
// Rows come from ppu_pepkeep_outbox (filled by a trigger when the order is marked paid). Only products, strengths,
// quantities and prices go out, plus the checkout email so PepKeep can hold it for that account. Never address/phone/payment.
// Called every 5 minutes by pg_cron with x-hook-key (pst_app_secrets.hook_key). POST {mode:"test", to?, email} sends one sample.
import { serviceKey } from "../_shared/keys.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") || "";
const FROM_EMAIL = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <orders@patriotpeptides-usa.com>";
const PK_INBOX = Deno.env.get("PEPKEEP_INBOX") || "orders@pepkeep.io";
const STAGING = (Deno.env.get("STAGING") ?? "") === "1";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const money = (n: unknown) => `$${Number(n || 0).toFixed(2)}`;
type Item = { name: string; sku?: string; strength?: string; qty: number; price: number };
type Payload = { shop: string; order_number: string; event: string; email: string; ordered_at: string; items: Item[]; claim: string };

function build(p: Payload) {
  const lines = p.items.map(i => `${i.name}${i.strength ? " " + i.strength : ""} × ${i.qty} @ ${money(i.price)}`);
  const total = p.items.reduce((s, i) => s + Number(i.qty || 0) * Number(i.price || 0), 0);
  const subject = `Patriot Peptides USA order ${p.order_number} for ${p.email}`;
  const text = [`PepKeep-For: ${p.email}`, `Shop: Patriot Peptides USA (patriotpeptides-usa.com)`, `Order: ${p.order_number}`, `Date: ${p.ordered_at}`, "",
    ...lines, "", `Items total: ${money(total)}`, "",
    `The customer ticked "Send this order to my PepKeep" at checkout. Only products, strengths, quantities and prices are included.`].join("\n");
  const html = `<div style="font:14px/1.5 -apple-system,Segoe UI,Arial,sans-serif;color:#0A1020">
<p style="margin:0 0 10px"><b>PepKeep-For:</b> ${esc(p.email)}<br><b>Shop:</b> Patriot Peptides USA (patriotpeptides-usa.com)<br><b>Order:</b> ${esc(p.order_number)}<br><b>Date:</b> ${esc(p.ordered_at)}</p>
<table cellpadding="6" cellspacing="0" style="border-collapse:collapse;border:1px solid #dde3ee"><tr style="background:#f4f6fb"><th align="left">Product</th><th align="left">Strength</th><th align="right">Qty</th><th align="right">Unit price</th></tr>
${p.items.map(i => `<tr><td>${esc(i.name)}</td><td>${esc(i.strength || "")}</td><td align="right">${esc(i.qty)}</td><td align="right">${money(i.price)}</td></tr>`).join("")}
<tr><td colspan="3" align="right"><b>Items total</b></td><td align="right"><b>${money(total)}</b></td></tr></table>
<p style="margin:12px 0 0;color:#556">The customer ticked "Send this order to my PepKeep" at checkout. Only products, strengths, quantities and prices are included.</p></div>`;
  const json = btoa(unescape(encodeURIComponent(JSON.stringify(p, null, 2))));
  return { subject, text, html, json };
}

async function send(p: Payload, to = PK_INBOX) {
  const { subject, text, html, json } = build(p);
  if (STAGING) { console.log("STAGING (not sent):", subject); return ""; }
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM_EMAIL, to: [to], reply_to: p.email, subject, text, html,
      headers: { "X-PepKeep-For": p.email, "X-PepKeep-Shop": p.shop, "X-PepKeep-Order": p.order_number },
      attachments: [{ filename: `pepkeep-order-${p.order_number}.json`, content: json }] }) });
  return r.ok ? "" : `${r.status} ${(await r.text().catch(() => "")).slice(0, 200)}`;
}

Deno.serve(async req => {
  const { data: k } = await sb.from("pst_app_secrets").select("value").eq("key", "hook_key").maybeSingle();
  if (!k?.value || req.headers.get("x-hook-key") !== k.value) return new Response("no", { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (body.mode === "test") {
    const p: Payload = { shop: "patriotpeptides", order_number: "PP-OTEST", event: "ordered", email: String(body.email || "").trim().toLowerCase(), ordered_at: new Date().toISOString().slice(0, 10),
      items: [{ name: "Retatrutide", sku: "PP-3-RT-30MG", strength: "30mg", qty: 1, price: 120 }, { name: "BAC Water", sku: "BAC-W-10ML", strength: "10ml", qty: 1, price: 10 }], claim: "test" };
    if (!p.email.includes("@")) return Response.json({ ok: false, error: "email?" });
    const e = await send(p, String(body.to || PK_INBOX)); return Response.json({ ok: !e, error: e });
  }
  const { data: rows, error } = await sb.from("ppu_pepkeep_outbox").select("id,payload,attempts").eq("event", "ordered").eq("status", "held").lt("attempts", 5).order("id").limit(20);
  if (error) return Response.json({ ok: false, error: error.message });
  const out = { sent: 0, failed: 0 };
  for (const r of rows || []) {
    const p = r.payload as Payload;
    const e = p?.email?.includes("@") && p.items?.length ? await send(p) : "missing email or items";
    if (e) { out.failed++; await sb.from("ppu_pepkeep_outbox").update({ attempts: r.attempts + 1, last_error: e, status: r.attempts + 1 >= 5 ? "failed" : "held" }).eq("id", r.id); }
    else { out.sent++; await sb.from("ppu_pepkeep_outbox").update({ status: "sent", sent_at: new Date().toISOString(), attempts: r.attempts + 1, last_error: null }).eq("id", r.id); }
  }
  return Response.json({ ok: true, ...out });
});
