// ppu-inbound-track (Jan 1 2027, Jeff): follows packages coming TO Jeff (supplier boxes) and alerts his phone when one moves.
// Numbers come from the group orders and purchase orders in the owner app, so a new one is picked up by itself.
// FedEx, UPS and USPS numbers: Shippo's tracking service. Everything else (the China side): 17TRACK, once SEVENTEEN_TRACK_KEY is saved.
// POST { action: "tick", dry?: true } + x-hook-key (database only). dry looks up and returns, but saves and alerts nothing.
// Deploy with JWT verification off. Table: server/sql/99by_inbound_tracking.sql.
import { hookOk, serviceKey } from "../_shared/keys.ts";

const SB = Deno.env.get("SUPABASE_URL") || "";
const SHIPPO = Deno.env.get("SHIPPO_API_KEY") || "", T17 = Deno.env.get("SEVENTEEN_TRACK_KEY") || "";
type Rec = Record<string, any>;
const json = (b: Rec, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
async function rest(path: string, init: RequestInit = {}) {
  const k = serviceKey();
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { apikey: k, Authorization: `Bearer ${k}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const t = await r.text(); if (!r.ok) throw new Error(`Database request failed (${r.status}): ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}
export function parse(text: string, picked = ""): { num: string; carrier: string }[] {
  const out: { num: string; carrier: string }[] = [];
  for (const line of String(text || "").split(/[\n,;]+/)) {
    const m = line.trim().match(/^(?:(USPS|UPS|FedEx|DHL|Other)\s*:)?\s*(.+)$/i); if (!m) continue;
    const num = m[2].replace(/[\s-]+/g, "").toUpperCase(); if (!/^[0-9A-Z]{8,34}$/.test(num) || !/\d{6}/.test(num)) continue;
    const c = (m[1] || "").toLowerCase();
    const carrier = /^1Z[0-9A-Z]{16}$/.test(num) ? "ups" : /^(420\d{5}(\d{4})?)?9[1-5]\d{18,20}$/.test(num) ? "usps" : ["ups", "usps", "fedex"].includes(c) ? c
      : /^\d{12}$|^\d{15}$|^96\d{20}$/.test(num) ? "fedex" : ["ups", "usps", "fedex"].includes(picked.toLowerCase()) && !/[A-Z]/.test(num) ? picked.toLowerCase() : "17track";
    if (!out.some((x) => x.num === num)) out.push({ num, carrier });
  }
  return out;
}
const WORD: Rec = { PRE_TRANSIT: "Label made", TRANSIT: "On the way", OUT: "Out for delivery", DELIVERED: "Delivered", RETURNED: "Being returned", FAILURE: "Problem", UNKNOWN: "No scans yet" };

async function shippo(c: string, n: string) {
  const r = await fetch(`https://api.goshippo.com/tracks/${c}/${encodeURIComponent(n)}`, { headers: { Authorization: `ShippoToken ${SHIPPO}` } });
  const d = await r.json().catch(() => null); if (!r.ok) throw new Error(String(d?.detail || `Lookup failed (${r.status})`).slice(0, 200));
  const t = d?.tracking_status || {}, l = t.location || {};
  const st = /out_for_delivery/i.test(String(t.substatus?.code || "")) ? "OUT" : String(t.status || "UNKNOWN").toUpperCase();
  return { status: st, detail: String(t.status_details || "").slice(0, 300), place: [l.city, l.state, l.country].filter(Boolean).join(", "), status_at: t.status_date || null, eta: d?.eta || null };
}
async function t17(path: string, body: unknown) {
  const r = await fetch(`https://api.17track.net/track/v2.2/${path}`, { method: "POST", headers: { "17token": T17, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => null); if (!r.ok || (d && d.code)) throw new Error(`17TRACK: ${String(d?.data?.errors?.[0]?.message || d?.message || r.status).slice(0, 160)}`);
  return d;
}
async function seventeen(n: string, known: boolean) {
  if (!T17) throw new Error("Waiting for the 17TRACK key");
  if (!known) await t17("register", [{ number: n }]); // registering an already registered number is only reported as rejected
  const d = await t17("gettrackinfo", [{ number: n }]), a = d?.data?.accepted?.[0]?.track_info;
  if (!a) throw new Error(`17TRACK: ${String(d?.data?.rejected?.[0]?.error?.message || "no answer yet").slice(0, 160)}`);
  const s = String(a.latest_status?.status || ""), e = a.latest_event || {};
  const map: Rec = { InfoReceived: "PRE_TRANSIT", InTransit: "TRANSIT", AvailableForPickup: "TRANSIT", OutForDelivery: "OUT", Delivered: "DELIVERED", DeliveryFailure: "FAILURE", Exception: "FAILURE", Expired: "FAILURE" };
  return { status: map[s] || "UNKNOWN", detail: String(e.description || "").slice(0, 300), place: String(e.location || "").slice(0, 120), status_at: e.time_utc || e.time_iso || null, eta: a.time_metrics?.estimated_delivery_date?.to || null };
}
async function alert(title: string, body: string, num: string) {
  const hook = (await rest("pst_app_secrets?select=value&key=eq.hook_key"))?.[0]?.value || "";
  await rest("pst_inbox", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ user_id: null, role: "owner", kind: "inbound", title: title.slice(0, 160), body: body.slice(0, 400), url: "owner.html" }) });
  await fetch(`${SB}/functions/v1/ppu-owner-push`, { method: "POST", headers: { "Content-Type": "application/json", "x-hook-key": hook }, body: JSON.stringify({ field: "new_orders", title, body, url: "owner.html", tag: `inbound-${num.slice(-8)}` }) }).catch(() => {});
}
export async function tick(dry: boolean) {
  const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  const groups: Rec[] = await rest(`ppu_group_orders?select=order_date,tracking_number,tracking_carrier&tracking_number=not.is.null&order_date=gte.${since}`) || [];
  const gpos: Rec[] = await rest(`ppu_group_pos?select=po_number,tracking,carrier&tracking=not.is.null`) || [];
  const pos: Rec[] = await rest(`incoming_inventory?select=po_number,tracking_number&tracking_number=not.is.null&status=not.in.(received,cancelled)`) || [];
  const want = new Map<string, Rec>();
  const add = (text: string, picked: string, label: string) => parse(text, picked).forEach((x) => { if (!want.has(x.num)) want.set(x.num, { ...x, label }); });
  groups.forEach((g) => add(g.tracking_number, g.tracking_carrier || "", `${new Date(g.order_date + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })} group order`));
  gpos.forEach((p) => add(p.tracking, p.carrier || "", p.po_number)); pos.forEach((p) => add(p.tracking_number, "", p.po_number));
  const have = new Map((await rest("ppu_inbound_tracking?select=*") || []).map((r: Rec) => [r.num, r])) as Map<string, Rec>;
  const out: Rec[] = [];
  for (const x of want.values()) {
    const p = have.get(x.num); if (p?.status === "DELIVERED") continue;
    let row: Rec;
    try { row = { ...(x.carrier === "17track" ? await seventeen(x.num, !!p && !p.error) : await shippo(x.carrier, x.num)), error: null }; }
    catch (e) { row = { status: p?.status || "UNKNOWN", detail: p?.detail || "", place: p?.place || "", status_at: p?.status_at || null, eta: p?.eta || null, error: String((e as Error)?.message || e).slice(0, 200) }; }
    row = { num: x.num, carrier: x.carrier, label: x.label, ...row, checked_at: new Date().toISOString() };
    const moved = !!p && !row.error && (p.status !== row.status || (row.detail && p.detail !== row.detail) || (row.place && p.place !== row.place));
    if (!dry) {
      await rest("ppu_inbound_tracking?on_conflict=num", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(row) });
      if (moved) await alert(`Package ${WORD[row.status] ? WORD[row.status].toLowerCase() : "update"} · ${x.label}`, [row.detail, row.place, row.eta && row.status !== "DELIVERED" ? `due ${new Date(row.eta).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}` : "", `#${x.num}`].filter(Boolean).join(" · "), x.num);
    }
    out.push({ ...row, moved });
  }
  return { ok: true, dry, packages: out };
}
Deno.serve(async (req: Request) => {
  try {
    if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
    if (!(await hookOk(req))) return json({ ok: false, error: "Not allowed." }, 401);
    const b = await req.json().catch(() => ({})); if (b.action !== "tick") return json({ ok: false, error: "Unknown action" }, 400);
    return json(await tick(b.dry === true));
  } catch (e) { return json({ ok: false, error: (e as Error)?.message || "error" }, 500); }
});
