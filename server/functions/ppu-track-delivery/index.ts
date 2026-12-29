// ppu-track-delivery (Dec 29 2026, Jeff): follows shipped packages and marks orders Delivered by itself.
// Every few hours it looks up each open tracking number (UPS, USPS, FedEx) through Shippo's tracking service. When every box
// on a fully shipped order has arrived, the order becomes Delivered and the customer gets the usual Delivered email, once.
// Labels are bought in Pirate Ship; Shippo is only used to read tracking.
// POST { action: "tick", dry?: true } + x-hook-key (database only). dry looks everything up but saves, marks and emails nothing.
// Deploy with JWT verification off. Tables: server/sql/99ba_track_delivery.sql.
import { hookOk, serviceKey } from "../_shared/keys.ts";

const SB = Deno.env.get("SUPABASE_URL") || "";
const SHIPPO_API_KEY = Deno.env.get("SHIPPO_API_KEY") || "";
type Rec = Record<string, any>;
const json = (b: Rec, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
const DAY = 864e5;

async function rest(path: string, init: RequestInit = {}) {
  const k = serviceKey();
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { apikey: k, Authorization: `Bearer ${k}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`Database request failed (${r.status}): ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}

// The number itself says who carries it; the carrier picked in the app is only the fallback.
export function carrierOf(num: string, picked = ""): string {
  const n = String(num || "").replace(/\s+/g, "").toUpperCase(), c = picked.toLowerCase();
  if (/^1Z[0-9A-Z]{16}$/.test(n)) return "ups";
  if (/^(420\d{5}(\d{4})?)?9[1-5]\d{18,20}$/.test(n)) return "usps";
  if (/^96\d{20}$/.test(n)) return "fedex";
  if (!/^[0-9A-Z]{8,34}$/.test(n) || !/\d{6}/.test(n)) return "";
  return c.includes("usps") ? "usps" : c.includes("ups") ? "ups" : c.includes("fedex") ? "fedex" : "";
}
export const isHand = (s: Rec) => /hand|pickup|picked/i.test(`${s.carrier || ""} ${s.tracking_number || ""}`);

async function lookUp(carrier: string, num: string) {
  const r = await fetch(`https://api.goshippo.com/tracks/${carrier}/${encodeURIComponent(num)}`, { headers: { Authorization: `ShippoToken ${SHIPPO_API_KEY}` } });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error(String(d?.detail || `Tracking lookup failed (${r.status})`).slice(0, 200));
  const t = d?.tracking_status || {};
  return { status: String(t.status || "UNKNOWN").toUpperCase(), detail: String(t.status_details || "").slice(0, 300), at: t.status_date || null, eta: d?.eta || null };
}

// Same contents as the owner app's "Mark delivered" email
async function sendDelivered(o: Rec, sh: Rec) {
  const to = String(o.customer_email || o.shipping_email || "").trim();
  let sent = false, why = "Accepted by email service";
  if (!to.includes("@")) why = "No customer email on the order";
  else try {
    const its = await rest(`order_items?select=*&order_id=eq.${o.id}`) || [];
    const hook = (await rest("pst_app_secrets?select=value&key=eq.hook_key"))?.[0]?.value || "";
    const r = await fetch(`${SB}/functions/v1/send-order-email`, { method: "POST", headers: { "Content-Type": "application/json", "x-hook-key": hook }, body: JSON.stringify({
      type: "order_delivered", originalType: "order_delivered", rate: true, ...(o.is_custom ? { custom: true } : {}),
      to, customerName: o.customer_name || o.shipping_name || "Customer", orderNumber: o.order_number, orderDate: o.created_at,
      subtotal: Number(o.subtotal || 0), discount: Number(o.discount_amount || 0), shipping: Number(o.shipping || 0), tax: Number(o.tax || 0), total: Number(o.total || 0),
      carrier: o.tracking_carrier || sh.carrier || "", trackingNumber: o.tracking_number || sh.tracking_number || "",
      paymentMethod: o.payment_method || "", paymentStatus: o.payment_status || "",
      items: its.map((i: Rec) => ({ name: i.product_name || "Item", product_id: i.product_id || null, product_key: i.product_key || "", product_name: i.product_name || "", strength: i.product_strength || "", quantity: i.quantity || 1, price: i.unit_price ?? 0, total: i.line_total ?? null })),
    }) });
    const d = await r.json().catch(() => null);
    sent = r.ok && d?.ok !== false; if (!sent) why = String(d?.error || `Email failed (${r.status})`).slice(0, 200);
  } catch (e) { why = String((e as Error)?.message || e).slice(0, 200); }
  await rest("order_audit_log", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ order_id: o.id, order_number: o.order_number, action_type: sent ? "email_sent" : "email_failed", field_name: "customer_email", old_value: "Delivered", new_value: `${sent ? "SENT" : "FAILED"} | ${to} | ${why}`, changed_by: "Automatic (tracking)" }) }).catch(() => {});
  return sent;
}

export async function tick(dry: boolean) {
  if (!SHIPPO_API_KEY) throw new Error("The tracking key is missing.");
  const orders: Rec[] = await rest("orders?select=*&order_status=in.(shipped,partially_shipped)&order=shipped_at.desc&limit=200") || [];
  if (!orders.length) return { ok: true, dry, looked_up: 0, delivered: [], packages: [] };
  const ships: Rec[] = await rest(`order_shipments?select=id,order_id,carrier,tracking_number,shipped_at&order_id=in.(${orders.map((o) => o.id).join(",")})`) || [];
  const known: Rec[] = dry || !ships.length ? [] : await rest(`ppu_tracking?select=*&shipment_id=in.(${ships.map((s) => s.id).join(",")})`) || [];
  const state = new Map(known.map((k) => [k.shipment_id, k]));
  const cache = new Map<string, Promise<Rec>>(), packages: Rec[] = [];
  for (const s of ships) {
    if (isHand(s) || state.get(s.id)?.status === "DELIVERED") continue;
    const num = String(s.tracking_number || "").replace(/\s+/g, "").toUpperCase(), c = carrierOf(num, s.carrier || "");
    const order = orders.find((o) => o.id === s.order_id)!, sentAt = Date.parse(s.shipped_at || "") || Date.now();
    if (!c || Date.now() - sentAt > 45 * DAY) continue; // not a carrier number, or too old to keep paying to look up
    let row: Rec;
    try {
      const key = `${c}/${num}`; if (!cache.has(key)) cache.set(key, lookUp(c, num)); // one box can hold several orders
      const t = await cache.get(key)!;
      // carriers reuse numbers: an arrival from before this box was shipped belongs to someone else's package
      const old = t.status === "DELIVERED" && t.at && Date.parse(t.at) < sentAt - 5 * DAY;
      row = { shipment_id: s.id, order_id: s.order_id, carrier: c, status: old ? "UNKNOWN" : t.status, detail: old ? "" : t.detail, status_at: old ? null : t.at, eta: t.eta, error: null, checked_at: new Date().toISOString() };
    } catch (e) {
      const p = state.get(s.id); // keep the last good answer; only note the problem
      row = { shipment_id: s.id, order_id: s.order_id, carrier: c, status: p?.status || "UNKNOWN", detail: p?.detail || "", status_at: p?.status_at || null, eta: p?.eta || null, error: String((e as Error)?.message || e).slice(0, 200), checked_at: new Date().toISOString() };
    }
    state.set(s.id, row); packages.push({ order: order.order_number, carrier: c, status: row.status, detail: row.detail, at: row.status_at, eta: row.eta, error: row.error });
    if (!dry) await rest("ppu_tracking?on_conflict=shipment_id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(row) });
  }
  // "Quiet changes" on: keep looking, but tell nobody and leave the order as it is until it's switched off
  const quiet = dry ? false : !!(await rest("ppu_quiet_changes?select=user_id&is_on=eq.true&limit=1"))?.length;
  const delivered: Rec[] = [];
  for (const o of orders) {
    const mine = ships.filter((s) => s.order_id === o.id);
    if (o.order_status !== "shipped" || !mine.some((s) => state.get(s.id)?.status === "DELIVERED") || !mine.every((s) => isHand(s) || state.get(s.id)?.status === "DELIVERED")) continue;
    if (dry || quiet) { delivered.push({ order: o.order_number, would: true }); continue; }
    // only the run that changes it from shipped gets the row back, so the email can't go twice
    const got = await rest(`orders?id=eq.${o.id}&order_status=eq.shipped`, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ order_status: "delivered", status: "delivered", last_admin_actor: "Automatic (tracking)", last_admin_actor_email: null, updated_at: new Date().toISOString() }) });
    if (got?.length) delivered.push({ order: o.order_number, email: await sendDelivered(got[0], mine[mine.length - 1]) });
  }
  return { ok: true, dry, quiet, looked_up: cache.size, delivered, packages };
}

Deno.serve(async (req: Request) => {
  try {
    if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
    if (!(await hookOk(req))) return json({ ok: false, error: "Not allowed." }, 401);
    const b = await req.json().catch(() => ({}));
    if (b.action !== "tick") return json({ ok: false, error: "Unknown action" }, 400);
    const out = await tick(b.dry === true);
    console.log("ppu-track-delivery", JSON.stringify({ looked_up: out.looked_up, delivered: out.delivered, problems: out.packages.filter((p) => p.error || /RETURNED|FAILURE/.test(p.status)) }));
    return json(out);
  } catch (e) { return json({ ok: false, error: (e as Error)?.message || "error" }, 500); }
});
