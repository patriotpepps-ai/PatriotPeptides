// ppu-group-mail (Nov 19 2026; v3 same day: items sold each (pack = 1) read "2 × $14.00 each"): emails for partner group orders (server/sql/99i_group_orders.sql).
//   announce {group_id}  owner signed in    -> every active Runner + Vendor: "Group order <date>: add your kits by <cutoff>" (no prices)
//   confirm  {group_id}  partner signed in  -> that partner: what they added, priced from their own tier only
//   remind   {}          x-hook-key (cron) or owner -> once per group, about a day before the cutoff, to every Runner + Vendor
//   placed   {group_id}  owner signed in    -> each member: "Your group order is placed" with their order #, total and how to pay (+ their linked orders)
//   linked   {group_id}  owner signed in    -> partners with linked orders: "Your order is in the group order" (no payment ask)
//   tracking {group_id}  owner signed in    -> everyone with an order in the group: shipment tracking (v7, Dec 15 2026)
// Each partner gets their own email (never a shared To/CC), so nobody sees another partner. Deploy with verify_jwt off.
// v5 (Dec 3 2026): flat partner shipping (ppu_partner_ship_fee, owner setting) named in the confirm email and shown as its own line in the placed email.
import { serviceKey } from "../_shared/keys.ts";
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { brandedShell } from "../_shared/ppu-email.ts";

const SB = Deno.env.get("SUPABASE_URL") || "", SR = serviceKey(), ANON = Deno.env.get("SUPABASE_ANON_KEY") || "";
const RESEND = Deno.env.get("RESEND_API_KEY") || "", FROM = Deno.env.get("FROM_EMAIL") || "Patriot Peptides USA <onboarding@resend.dev>";
const REPLY = Deno.env.get("REPLY_TO_EMAIL") || "info@patriotpeptides-usa.com", SITE = Deno.env.get("SITE_URL") || "https://www.patriotpeptides-usa.com";
const ASSET = (Deno.env.get("ASSET_URL") || "https://www.patriotpeptides-usa.com").replace(/\/$/, "");
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-hook-key", "Access-Control-Allow-Methods": "POST, OPTIONS" };
type Rec = Record<string, any>;
const json = (b: Rec, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const H = { apikey: SR, Authorization: `Bearer ${SR}`, "Content-Type": "application/json" };
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const d = await r.json().catch(() => null); if (!r.ok) throw new Error(d?.message || `Database error (${r.status})`); return d;
}
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (n: unknown) => `$${Number(n || 0).toFixed(2)}`;
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const when = (t: string) => new Date(t).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles", timeZoneName: "short" });
const first = (n: unknown) => String(n || "").trim().split(/\s+/)[0] || "there";
const isUuid = (s: unknown) => /^[0-9a-f-]{36}$/i.test(String(s || ""));

async function signedIn(req: Request) {
  const a = req.headers.get("Authorization") || ""; if (!a.startsWith("Bearer ")) return null;
  const r = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: ANON || SR, Authorization: a } }); const u = await r.json().catch(() => null);
  return r.ok && isUuid(u?.id) ? u : null;
}
const isOwner = async (uid: string) => (await rest(`admin_users?select=user_id&is_active=eq.true&user_id=eq.${uid}&limit=1`)).length > 0;
const hookOk = async (req: Request) => { const k = req.headers.get("x-hook-key") || ""; if (!k) return false; const r = await rest("pst_app_secrets?select=value&key=eq.hook_key"); return !!r?.[0]?.value && r[0].value === k; };

function shell(inner: string, pre: string) {
  return brandedShell(inner, pre, { site_url: SITE, reply_to: REPLY, show_hero: false, show_vials: false });
}
const pill = (t: string, c = "#12266E") => `<span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${c}1a;color:${c};font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase">${esc(t)}</span>`;
const h1 = (t: string) => `<h1 style="margin:12px 0 0;font-size:25px;line-height:1.2;font-weight:800;color:#0A1020">${esc(t)}</h1>`;
const p = (t: string) => `<p style="margin:10px 0 0;font-size:16px;line-height:1.55;color:#3a4356">${t}</p>`;
const btn = (href: string, label: string, bg = "#C8102E") => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:20px auto 6px"><tr><td style="border-radius:10px;background:${bg}" bgcolor="${bg}"><a href="${esc(href)}" style="display:inline-block;padding:14px 30px;color:#fff;font-weight:700;font-size:15px;text-decoration:none;border-radius:10px">${esc(label)}</a></td></tr></table>`;
const box = (inner: string) => `<div style="margin:18px 0 0;padding:16px;border-radius:12px;background:#f6f8fb;border:1px solid #e3e8ef">${inner}</div>`;
const dates = (g: Rec) => box(`<p style="margin:0;font-size:14px;line-height:1.7;color:#24303b"><b>Order date:</b> ${esc(day(g.order_date))}<br><b>Add or change kits until:</b> ${esc(when(g.cutoff_at))}</p>${g.note ? `<p style="margin:8px 0 0;font-size:14px;color:#4a5563;white-space:pre-line">${esc(g.note)}</p>` : ""}`);
const link = (g: Rec) => `${SITE}/vendor.html?group=${g.id}`;
const name = (g: Rec) => g.title ? `${g.title} (${day(g.order_date)})` : `the ${day(g.order_date)} group order`;

async function send(to: string, subject: string, html: string, text: string) {
  const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" }, body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY, subject, html, text }) });
  const d = await r.json().catch(() => ({})); return { ok: r.ok, id: d?.id || null, error: r.ok ? null : (d?.message || r.status) };
}
const partners = async () => (await rest("ppu_partners?select=id,name,email,tier,user_id&status=eq.active&tier=in.(2,3)&email=not.is.null")) as Rec[];
const group = async (id: string) => { if (!isUuid(id)) throw new Error("Unknown group order."); const g = (await rest(`ppu_group_orders?id=eq.${id}&select=*`))?.[0]; if (!g) throw new Error("Group order not found."); return g; };
// one partner's own lines, priced from their own tier (never another tier's sheet)
async function linesFor(g: Rec, pt: Rec) {
  const ls = await rest(`ppu_group_lines?group_id=eq.${g.id}&partner_id=eq.${pt.id}&select=qty,price_id`) as Rec[];
  if (!ls.length) return [];
  const pr = await rest(`ppu_partner_prices?tier=eq.${pt.tier}&id=in.(${ls.map(l => l.price_id).join(",")})&select=id,name,amount,price,sort,pack`) as Rec[];
  return ls.map(l => ({ ...l, x: pr.find(p => p.id === l.price_id) })).filter(l => l.x).sort((a, b) => (a.x.sort ?? 0) - (b.x.sort ?? 0) || String(a.x.name).localeCompare(b.x.name));
}
const linesHtml = (ls: Rec[]) => { const sub = ls.reduce((s, l) => s + Number(l.x.price) * l.qty, 0), kits = ls.reduce((s, l) => s + l.qty, 0);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 0;border-top:1px solid #e8e3da">${ls.map(l => `<tr><td style="padding:9px 0;border-bottom:1px solid #e8e3da;font-size:15px"><b>${esc(l.x.name)}</b> ${esc(l.x.amount || "")}<br><span style="font-size:13px;color:#6b7385">${Number(l.x.pack ?? 10) <= 1 ? `${l.qty} × ${money(l.x.price)} each` : `${l.qty} kit${l.qty === 1 ? "" : "s"} × ${money(l.x.price)}`}</span></td><td align="right" style="padding:9px 0;border-bottom:1px solid #e8e3da;font-size:15px;font-weight:600">${money(Number(l.x.price) * l.qty)}</td></tr>`).join("")}
<tr><td style="padding:10px 0 0;font-size:17px;font-weight:800;color:#0A1020">${ls.every(l => Number(l.x.pack ?? 10) > 1) ? `${kits} kit${kits === 1 ? "" : "s"}` : `${kits} item${kits === 1 ? "" : "s"}`}</td><td align="right" style="padding:10px 0 0;font-size:17px;font-weight:800;color:#0A1020">${money(sub)}</td></tr></table>`; };
const linesText = (ls: Rec[]) => ls.map(l => `${l.qty} × ${l.x.name} ${l.x.amount || ""} · ${money(Number(l.x.price) * l.qty)}`).join("\n") + `\nTotal: ${money(ls.reduce((s, l) => s + Number(l.x.price) * l.qty, 0))}`;

async function announce(g: Rec) {
  if (g.status !== "open") throw new Error("This group order isn't open.");
  const out = [];
  for (const pt of await partners()) {
    const html = shell(`${pill("Group order")}${h1(`Group order: ${day(g.order_date)}`)}${p(`Hi ${esc(first(pt.name))}, Jeff is placing a group order on <b>${esc(day(g.order_date))}</b>. Add the kits you want from your price sheet. Nothing is charged now: you'll get a payment email once the order is placed.`)}${dates(g)}${btn(link(g), "Add to this order")}<p style="margin:4px 0 0;font-size:13px;color:#6b7385;text-align:center">Sign in with this email address. You can change your kits until the cutoff.</p>`, `Add your kits by ${when(g.cutoff_at)}.`);
    const text = `Hi ${first(pt.name)}, Jeff is placing a group order on ${day(g.order_date)}. Add your kits by ${when(g.cutoff_at)}. Nothing is charged now.\n${g.note ? g.note + "\n" : ""}\nAdd to this order: ${link(g)}`;
    out.push({ partner: pt.id, ...(await send(pt.email, `Group order ${day(g.order_date)}: add your kits by ${when(g.cutoff_at)}`, html, text)) });
  }
  await rest(`ppu_group_orders?id=eq.${g.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ announced_at: new Date().toISOString(), updated_at: new Date().toISOString() }) });
  return out;
}
async function confirm(g: Rec, pt: Rec) {
  const ls = await linesFor(g, pt), fee = Number(await rest("rpc/ppu_partner_ship_fee", { method: "POST", body: "{}" }).catch(() => 25)) || 0, home = Number(await rest("rpc/ppu_partner_home_fee", { method: "POST", body: "{}" }).catch(() => 15)) || 0;
  // v10 (Dec 17 2026): a partner who picked "Jeff will hand deliver" doesn't pay the flat rate to them (Dec 22 2026: the supplier split stays)
  // v11 (Dec 22 2026): or has the supplier drop ship it, and pays the supplier's quote in place of both charges
  const mem = ((await rest(`ppu_group_members?group_id=eq.${g.id}&partner_id=eq.${pt.id}&select=hand_deliver,ship_mode,drop_ship_fee`).catch(() => [])) as Rec[])[0] || {}, hand = mem.hand_deliver === true, ships = mem.hand_deliver === false, /* v12 (Dec 24 2026): the flat rate is added only when they picked shipping from Jeff */ drop = mem.ship_mode === "drop_ship";
  if (!ls.length) return send(pt.email, `You're out of ${name(g)}`, shell(`${pill("Group order")}${h1("You're not on this one")}${p(`Hi ${esc(first(pt.name))}, you removed all your kits from ${esc(name(g))}. You can still add some until ${esc(when(g.cutoff_at))}.`)}${btn(link(g), "Add kits")}`, "No kits on this group order."), `You removed all your kits from ${name(g)}. Add some until ${when(g.cutoff_at)}: ${link(g)}`);
  const html = shell(`${pill("Added to the group order", "#0f8a3b")}${h1("You're in")}${p(`Hi ${esc(first(pt.name))}, here's what you added to ${esc(name(g))}. <b>Nothing is charged now.</b> Once Jeff places the order, you'll get an email with your total and how to pay.`)}${linesHtml(ls)}<p style="margin:8px 0 0;font-size:13px;color:#6b7385">${drop ? (mem.drop_ship_fee == null ? "You picked drop ship, so the supplier ships straight to you. Jeff adds the supplier's shipping quote to your total once he has it." : `You picked drop ship, so the supplier ships straight to you. Shipping is ${money(mem.drop_ship_fee)}.`) : fee + (ships ? home : 0) > 0 ? `Shipping is added to your total when Jeff places the order: ${[fee > 0 ? `${money(fee)} supplier split` : "", ships && home > 0 ? `${money(home)} flat rate from Jeff to you` : ""].filter(Boolean).join(", plus ")}.${hand ? ` You asked for hand delivery, which Jeff has to approve.${home > 0 ? ` If he can't, ${money(home)} shipping from Jeff to you is added.` : ""}` : ""}` : "Shipping is free on this order."}</p>${dates(g)}${btn(link(g), "Change my kits", "#0A1020")}`, `${ls.reduce((s, l) => s + l.qty, 0)} items on the ${day(g.order_date)} group order. Nothing charged yet.`);
  return send(pt.email, `Your kits for ${name(g)}`, html, `Here's what you added to ${name(g)}. Nothing is charged now.\n\n${linesText(ls)}\n\nChange until ${when(g.cutoff_at)}: ${link(g)}`);
}
async function remind(only = "") { // only = a group id Jeff chose to remind now (skips the "about a day before" timing)
  const now = Date.now(), gs = (await rest(only ? `ppu_group_orders?id=eq.${only}&status=eq.open&select=*` : "ppu_group_orders?status=eq.open&reminded_at=is.null&select=*")) as Rec[], out = [];
  for (const g of gs) {
    const left = new Date(g.cutoff_at).getTime() - now; if (left <= 0 || (!only && left > 26 * 36e5)) continue; // automatic: about a day before the cutoff
    for (const pt of await partners()) {
      const ls = await linesFor(g, pt);
      const html = ls.length
        ? shell(`${pill("Reminder")}${h1("Changes close soon")}${p(`Hi ${esc(first(pt.name))}, you're in on ${esc(name(g))}. Kits can be changed until <b>${esc(when(g.cutoff_at))}</b>.`)}${linesHtml(ls)}${btn(link(g), "Review my kits", "#0A1020")}`, `Changes close ${when(g.cutoff_at)}.`)
        : shell(`${pill("Reminder")}${h1("Last call for the group order")}${p(`Hi ${esc(first(pt.name))}, Jeff places ${esc(name(g))} soon. Add your kits by <b>${esc(when(g.cutoff_at))}</b>. Nothing is charged until the order is placed.`)}${dates(g)}${btn(link(g), "Add to this order")}`, `Add your kits by ${when(g.cutoff_at)}.`);
      out.push({ group: g.id, partner: pt.id, ...(await send(pt.email, ls.length ? `Changes close ${when(g.cutoff_at)}` : `Last call: group order ${day(g.order_date)}`, html, `${ls.length ? "Your kits:\n" + linesText(ls) : "Add your kits"} by ${when(g.cutoff_at)}: ${link(g)}`)) });
    }
    await rest(`ppu_group_orders?id=eq.${g.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ reminded_at: new Date().toISOString() }) });
  }
  return out;
}

// placed: after Jeff submits, each member's order gets "Your group order is placed" with their total and how to pay (their chosen method).
async function payMethods() { const r = await rest("site_payment_options?select=payment_methods&id=eq.1&limit=1"); let v = r?.[0]?.payment_methods; if (typeof v === "string") v = JSON.parse(v); return (Array.isArray(v) ? v : []).filter((m: Rec) => m.enabled === true || String(m.enabled).toLowerCase() === "true"); }
// v4 (Nov 21 2026): orders a partner placed on their own and Jeff linked to the group (ppu_group_linked) are named in the
// "placed" email ("Also riding with this group order"), and partners who only have linked orders get a short note of their own.
async function linkedByPartner(g: Rec) {
  const ln = await rest(`ppu_group_linked?group_id=eq.${g.id}&select=order_id`) as Rec[]; if (!ln.length) return new Map<string, Rec[]>();
  const ids = ln.map(x => x.order_id).join(",");
  const os = await rest(`orders?id=in.(${ids})&select=id,order_number,total,payment_status,customer_id`) as Rec[];
  const its = await rest(`order_items?order_id=in.(${ids})&select=order_id,product_name,product_strength,quantity`) as Rec[];
  const pts = await rest(`ppu_partners?status=eq.active&user_id=in.(${[...new Set(os.map(o => o.customer_id).filter(Boolean))].join(",") || "00000000-0000-0000-0000-000000000000"})&select=id,name,email,user_id`) as Rec[];
  const out = new Map<string, Rec[]>();
  for (const o of os) { const pt = pts.find(x => x.user_id === o.customer_id); if (!pt) continue;
    const l = out.get(pt.id) || []; l.push({ ...o, pt, items: its.filter(i => i.order_id === o.id) }); out.set(pt.id, l); }
  return out;
}
const isPaid = (o: Rec) => String(o.payment_status || "").toLowerCase() === "paid";
const linkedHtml = (list: Rec[], title = "Also riding with this group order") => box(`<p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#0f8a3b">${esc(title)}</p>${list.map(o => `<p style="margin:6px 0 0;font-size:14px;line-height:1.5;color:#24303b"><b>${esc(o.order_number)}</b> · ${money(o.total)} · ${isPaid(o) ? "<span style=\"color:#0f8a3b;font-weight:700\">already paid</span>" : "awaiting payment"}<br><span style="color:#6b7385">${o.items.map((i: Rec) => `${i.quantity} × ${esc(i.product_name)}${i.product_strength ? ` (${esc(String(i.product_strength).split(" · ")[0])})` : ""}`).join(", ")}</span></p>`).join("")}<p style="margin:8px 0 0;font-size:13px;color:#6b7385">${list.every(isPaid) ? "Nothing more to pay on these." : "Pay any order marked awaiting payment the same way as before."} They ship with the group.</p>`);
const linkedText = (list: Rec[]) => list.map(o => `${o.order_number} · ${money(o.total)} · ${isPaid(o) ? "already paid" : "awaiting payment"} · ${o.items.map((i: Rec) => `${i.quantity} x ${i.product_name}`).join(", ")}`).join("\n");
async function linkedOnly(g: Rec, byP: Map<string, Rec[]>, skip: Set<string>) {
  const out = [];
  for (const [pid, list] of byP) {
    if (skip.has(pid)) continue; const pt = list[0].pt; if (!pt?.email) continue;
    const html = shell(`${pill("Group order placed", "#0f8a3b")}${h1("Your order is in the group order")}${p(`Hi ${esc(first(pt.name))}, Jeff placed ${esc(name(g))}. ${list.length === 1 ? "Your order below is" : "Your orders below are"} part of it.`)}${linkedHtml(list, list.length === 1 ? "Your order" : "Your orders")}${btn(`${SITE}/account.html#orders`, "View my orders", "#0A1020")}`, `${list.map(o => o.order_number).join(", ")} ships with the group.`);
    out.push({ partner: pid, linked: list.map(o => o.order_number), ...(await send(pt.email, `Group order placed · ${list.map(o => o.order_number).join(", ")} is included`, html, `Jeff placed ${name(g)}. Included:\n${linkedText(list)}\n\n${SITE}/account.html#orders`)) });
  }
  return out;
}
// v7 (Dec 15 2026): tracking {group_id} owner -> everyone with an order in the group (members + linked orders): the block's shipment
// tracking with a tap to the carrier page, plus their own order # and package tracking when Jeff has shipped theirs.
function trackLink(num: string, carrier = "") {
  const n = String(num || "").replace(/\s+/g, ""), e = encodeURIComponent(n); let c = String(carrier || "").toLowerCase();
  if (!c || c === "other") c = /^1Z/i.test(n) ? "ups" : /^(\d{12}|\d{15})$/.test(n) ? "fedex" : /^(9[2-5]\d{18,24}|\d{20,22}|[A-Z]{2}\d{9}US)$/i.test(n) ? "usps" : /^\d{10}$/.test(n) ? "dhl" : c || "any";
  return c.includes("ups") ? `https://www.ups.com/track?tracknum=${e}` : c.includes("fedex") ? `https://www.fedex.com/fedextrack/?trknbr=${e}`
    : c.includes("usps") ? `https://tools.usps.com/go/TrackConfirmAction?tLabels=${e}` : c.includes("dhl") ? `https://www.dhl.com/us-en/home/tracking/tracking-express.html?submit=1&tracking-id=${e}`
    : `https://t.17track.net/en#nums=${e}`;
}
function track17(num: string) { return `https://t.17track.net/en#nums=${encodeURIComponent(String(num || "").replace(/\s+/g, ""))}`; }
function track17All(nums: string[]) { const clean = nums.map(n => String(n || "").replace(/\s+/g, "")).filter(Boolean); return clean.length ? `https://t.17track.net/en#nums=${clean.map(encodeURIComponent).join(",")}` : ""; }
// Dec 20 2026: one number stays a plain string; two or more are newline-separated CARRIER:NUMBER lines in tracking_number.
function parseTracks(g: Rec) {
  const raw = String(g.tracking_number || "").trim(); if (!raw) return [] as { n: string; c: string }[];
  const line = /^(USPS|UPS|FedEx|DHL|Other):([A-Za-z0-9-]{6,40})$/i;
  if (raw[0] === "[") { try { const arr = JSON.parse(raw); if (Array.isArray(arr)) return arr.map((x: Rec) => ({ n: String(x?.n || x?.number || "").replace(/\s+/g, ""), c: String(x?.c || x?.carrier || "") })).filter((x: { n: string }) => x.n); } catch { /* fall through */ } }
  const parts = raw.split(/\n+|,\s*/).map(s => s.trim()).filter(Boolean);
  if (parts.length > 1 || line.test(parts[0] || "")) return parts.map(p => { const m = p.match(line); return m ? { c: m[1], n: m[2] } : { c: "", n: p.replace(/\s+/g, "") }; }).filter(x => x.n);
  return [{ n: raw.replace(/\s+/g, ""), c: String(g.tracking_carrier || "") }];
}
async function poShipments(g: Rec) {
  const out: { po: string; tracks: { n: string; c: string }[] }[] = [];
  const groupPos = await rest(`ppu_group_pos?group_id=eq.${g.id}&select=po_number,tracking,carrier`).catch(() => []) as Rec[];
  for (const po of groupPos || []) { const tracks = parseTracks({ tracking_number: po.tracking, tracking_carrier: po.carrier }); if (tracks.length) out.push({ po: po.po_number, tracks }); }
  const store = await rest(`ppu_group_store_pos?group_id=eq.${g.id}&select=po_number`).catch(() => []) as Rec[];
  for (const row of store || []) {
    const line = (await rest(`incoming_inventory?po_number=eq.${encodeURIComponent(row.po_number)}&tracking_number=not.is.null&select=tracking_number&limit=1`).catch(() => []) as Rec[])?.[0];
    const tracks = parseTracks({ tracking_number: line?.tracking_number }); if (tracks.length) out.push({ po: row.po_number, tracks });
  }
  return out;
}
async function tracking(g: Rec) {
  const tracks = parseTracks(g), pos = await poShipments(g);
  if (!tracks.length && !pos.length) throw new Error("Add the tracking number first.");
  const lead = tracks[0] || pos[0]?.tracks[0], url = track17(lead.n), carrier = lead.c && lead.c !== "Other" ? lead.c : (g.tracking_carrier && g.tracking_carrier !== "Other" ? g.tracking_carrier : "Tracking");
  const many = tracks.length > 1;
  const groupHtml = !tracks.length ? "" : many
    ? tracks.map((t, i) => `${box(`<p style="margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#12266E">Box ${i + 1}</p><p style="margin:0;font-size:18px;font-weight:800;color:#0A1020;word-break:break-all">${esc(t.c && t.c !== "Other" ? t.c : "Tracking")} · ${esc(t.n)}</p>${i === 0 && g.tracking_note ? `<p style="margin:8px 0 0;font-size:14px;color:#4a5563">${esc(g.tracking_note)}</p>` : ""}`)}${btn(track17(t.n), `Track box ${i + 1}`)}`).join("") + btn(track17All(tracks.map(t => t.n)), "Track all boxes")
    : `${box(`<p style="margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#12266E">Group shipment</p><p style="margin:0;font-size:18px;font-weight:800;color:#0A1020;word-break:break-all">${esc(carrier)} · ${esc(lead.n)}</p>${g.tracking_note ? `<p style="margin:8px 0 0;font-size:14px;color:#4a5563">${esc(g.tracking_note)}</p>` : ""}`)}${btn(url, "Track package")}`;
  const poHtml = pos.map(po => po.tracks.map((t, i) => `${box(`<p style="margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#12266E">${esc(po.po)}${po.tracks.length > 1 ? ` · Box ${i + 1}` : ""}</p><p style="margin:0;font-size:18px;font-weight:800;color:#0A1020;word-break:break-all">${esc(t.c && t.c !== "Other" ? t.c : "Tracking")} · ${esc(t.n)}</p>`)}${btn(track17(t.n), po.tracks.length > 1 ? `Track ${esc(po.po)} box ${i + 1}` : `Track ${esc(po.po)}`)}`).join("") + (po.tracks.length > 1 ? btn(track17All(po.tracks.map(t => t.n)), `Track all ${esc(po.po)} boxes`) : "")).join("");
  const shipHtml = `${groupHtml}${poHtml}`;
  const shipText = [
    tracks.length ? (many ? tracks.map((t, i) => `Box ${i + 1}: ${t.c && t.c !== "Other" ? t.c + " " : ""}${t.n}\nTrack it: ${track17(t.n)}`).join("\n") + (many ? `\nTrack all boxes: ${track17All(tracks.map(t => t.n))}` : "") : `${carrier}: ${lead.n}\nTrack it: ${url}`) : "",
    ...pos.map(po => `${po.po}:\n${po.tracks.map((t, i) => `${po.tracks.length > 1 ? `Box ${i + 1}: ` : ""}${t.n}\nTrack it: ${track17(t.n)}`).join("\n")}`)
  ].filter(Boolean).join("\n\n");
  const shipSub = tracks.length ? (many ? `${tracks.length} shipments` : `${carrier} ${lead.n}`) : `${pos.length} PO${pos.length === 1 ? "" : "s"}`;
  const ms = await rest(`ppu_group_members?group_id=eq.${g.id}&order_id=not.is.null&select=partner_id,order_id`) as Rec[];
  const byP = await linkedByPartner(g).catch(() => new Map<string, Rec[]>()), who = new Map<string, { pt: Rec; orders: Rec[] }>();
  for (const m of ms) {
    const pt = (await rest(`ppu_partners?id=eq.${m.partner_id}&select=id,name,email`))?.[0]; if (!pt?.email) continue;
    const o = (await rest(`orders?id=eq.${m.order_id}&select=order_number,tracking_number,tracking_carrier`))?.[0];
    who.set(pt.id, { pt, orders: o ? [o] : [] });
  }
  for (const [pid, list] of byP) { const w = who.get(pid) || { pt: list[0].pt, orders: [] }; const os = await rest(`orders?id=in.(${list.map(o => o.id).join(",")})&select=order_number,tracking_number,tracking_carrier`) as Rec[]; w.orders.push(...os); if (w.pt?.email) who.set(pid, w); }
  const out = [];
  for (const [pid, { pt, orders }] of who) {
    const own = orders.filter(o => o.tracking_number);
    const html = shell(`${pill("On the way", "#0f8a3b")}${h1("Your group order is on the way")}${p(`Hi ${esc(first(pt.name))}, ${esc(name(g))} has shipped${orders.length ? ` (your order${orders.length === 1 ? "" : "s"} ${esc(orders.map(o => o.order_number).join(", "))})` : ""}. Tap below to follow it.`)}
${shipHtml}
${own.length ? box(`<p style="margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#0f8a3b">Your package</p>${own.map(o => `<p style="margin:6px 0 0;font-size:15px"><a href="${esc(trackLink(o.tracking_number, o.tracking_carrier || ""))}" style="color:#12266E;font-weight:700">${esc(o.tracking_carrier || "Track")} · ${esc(o.tracking_number)}</a> <span style="color:#6b7385">(${esc(o.order_number)})</span></p>`).join("")}`) : ""}
<p style="margin:14px 0 0;font-size:13px;color:#6b7385;text-align:center">It's also on your partner page: <a href="${SITE}/vendor.html" style="color:#12266E">${SITE.replace(/^https?:\/\//, "")}/vendor.html</a></p>`, shipSub);
    const text = `Your group order is on the way.\n${name(g)}\n${shipText}${g.tracking_note ? `\n${g.tracking_note}` : ""}${own.length ? `\n\nYour package:\n${own.map(o => `${o.order_number}: ${o.tracking_number} ${trackLink(o.tracking_number, o.tracking_carrier || "")}`).join("\n")}` : ""}`;
    out.push({ partner: pid, ...(await send(pt.email, `On the way: ${name(g)} · ${shipSub}`, html, text)) });
  }
  await rest(`ppu_group_orders?id=eq.${g.id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ tracking_emailed_at: new Date().toISOString() }) }).catch(() => {});
  return out;
}
async function placed(g: Rec, only = "") {
  if (g.status !== "submitted") throw new Error("Submit the group order first.");
  const ms = await rest(`ppu_group_members?group_id=eq.${g.id}&order_id=not.is.null&select=partner_id,order_id,payment_method,ship_mode,drop_ship_fee${only ? `&partner_id=eq.${only}` : ""}`) as Rec[];
  const methods = await payMethods(), out = [], byP = await linkedByPartner(g).catch(() => new Map<string, Rec[]>());
  for (const m of ms) {
    const pt = (await rest(`ppu_partners?id=eq.${m.partner_id}&select=id,name,email,tier`))?.[0]; if (!pt?.email) continue;
    const o = (await rest(`orders?id=eq.${m.order_id}&select=order_number,total,shipping,customer_notes`))?.[0]; if (!o) continue;
    // v11: no supplier quote yet, so the total isn't final: tell them it's placed and don't ask for money
    if (m.ship_mode === "drop_ship" && m.drop_ship_fee == null) {
      out.push({ partner: pt.id, order: o.order_number, ...(await send(pt.email, `Group order placed · ${o.order_number} · shipping quote coming`, shell(`${pill("Order placed", "#0f8a3b")}${h1("Your group order is placed")}${p(`Hi ${esc(first(pt.name))}, Jeff placed ${esc(name(g))}. Your part is order <b>${esc(o.order_number)}</b>.`)}${p("<b>Please don't pay yet.</b> You picked drop ship, and Jeff is waiting on the supplier's shipping quote. You'll get another email with your total and how to pay.")}${btn(`${SITE}/vendor.html`, "Open my partner page", "#0A1020")}`, "Please don't pay yet. Your shipping quote is coming."), `Your group order is placed. Order ${o.order_number}.\nPlease don't pay yet. You picked drop ship, and Jeff is waiting on the supplier's shipping quote. You'll get another email with your total and how to pay.\n\n${SITE}/vendor.html`)) });
      continue;
    }
    // Dec 24 2026 (Jeff): hand delivery waits for his OK, so no way to pay yet (99av). send-order-email tells them once he decides
    if (/^Delivery: HAND DELIVERY.*APPROVAL NEEDED/m.test(String(o.customer_notes || ""))) {
      out.push({ partner: pt.id, order: o.order_number, ...(await send(pt.email, `Group order placed · ${o.order_number} · approval needed`, shell(`${pill("Approval needed")}${h1("Your group order is placed")}${p(`Hi ${esc(first(pt.name))}, Jeff placed ${esc(name(g))}. Your part is order <b>${esc(o.order_number)}</b>.`)}${p("<b>Please don't pay yet.</b> You asked for hand delivery, and Jeff has to approve it first. You'll get another email with your total and how to pay. If he can't hand deliver it, shipping will be added.")}${btn(`${SITE}/vendor.html`, "Open my partner page", "#0A1020")}`, "Please don't pay yet. Hand delivery needs approval."), `Your group order is placed. Order ${o.order_number}.\nPlease don't pay yet. You asked for hand delivery, and Jeff has to approve it first. You'll get another email with your total and how to pay. If he can't hand deliver it, shipping will be added.\n\n${SITE}/vendor.html`)) });
      continue;
    }
    // the order's note names both charges (Dec 22 2026); if Jeff changed the shipping since, it shows as one line
    const two = String(o.customer_notes || "").match(/supplier split \$([\d.]+)(?: \+ \$([\d.]+) to you)?/i), split = Number(two?.[1] || 0), toYou = Number(two?.[2] || 0);
    const shipLines: [string, number][] = two && Math.abs(split + toYou - Number(o.shipping)) < 0.005 ? [["Supplier shipping split", split], ["Shipping to you (flat rate)", toYou]] : [[m.ship_mode === "drop_ship" ? "Drop ship from the supplier" : "Shipping", Number(o.shipping)]];
    const shipRow = shipLines.filter(([, v]) => v > 0).map(([l, v]) => `<tr><td style="padding:8px 0;border-bottom:1px solid #e8e3da;font-size:15px">${l}</td><td align="right" style="padding:8px 0;border-bottom:1px solid #e8e3da;font-size:15px;font-weight:600">${money(v)}</td></tr>`).join("");
    const its = await rest(`order_items?order_id=eq.${m.order_id}&select=product_name,product_strength,quantity,unit_price,line_total`) as Rec[];
    const pm = methods.find((x: Rec) => [String(x.label).toLowerCase(), String(x.id).toLowerCase()].includes(String(m.payment_method || "").toLowerCase())) || {};
    const acct = pm.account || pm.handle || pm.wallet || "", qr = pm.qrUrl || pm.qr_url || "", label = pm.label || m.payment_method || "your payment app";
    const rows = its.map(i => `<tr><td style="padding:8px 0;border-bottom:1px solid #e8e3da;font-size:15px"><b>${esc(i.product_name)}</b><br><span style="font-size:13px;color:#6b7385">${esc(i.product_strength || "")}${i.product_strength ? " · " : ""}Qty ${i.quantity}</span></td><td align="right" style="padding:8px 0;border-bottom:1px solid #e8e3da;font-size:15px;font-weight:600">${money(i.line_total ?? Number(i.unit_price) * i.quantity)}</td></tr>`).join("");
    const pay = `<div style="margin:18px 0 0;padding:18px;border-radius:12px;background:#fff7f8;border:1px solid #f6d3d9"><p style="margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#C8102E">How to pay</p><p style="margin:0 0 4px;font-size:15px">Send <b>${money(o.total)}</b> by <b>${esc(label)}</b>${acct ? " to" : "."}</p>${acct ? `<p style="margin:0 0 12px;font-size:22px;font-weight:800;color:#0A1020;word-break:break-all">${esc(acct)}</p>` : ""}<p style="margin:0;font-size:14px;line-height:1.5;color:#4a5563">In the payment note, put only <b>${esc(o.order_number)}</b>. Please don't list any product names.</p>${pm.instructions ? `<p style="margin:8px 0 0;font-size:13px;color:#6b7385;white-space:pre-line">${esc(pm.instructions)}</p>` : ""}${/^https:/.test(qr) ? `<p style="margin:14px 0 0;text-align:center"><img src="${esc(qr)}" alt="Scan to pay" width="160" style="width:160px;max-width:60%;border-radius:8px;border:1px solid #e8e3da;background:#fff;padding:6px"></p>` : ""}</div>`;
    const html = shell(`${pill("Order placed", "#0f8a3b")}${h1("Your group order is placed")}${p(`Hi ${esc(first(pt.name))}, Jeff placed ${esc(name(g))}. Your part is order <b>${esc(o.order_number)}</b>. Please send payment now so it can ${m.ship_mode === "drop_ship" ? "ship to you from the supplier" : "ship with the group"}.`)}${pay}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 0;border-top:1px solid #e8e3da">${rows}${shipRow}<tr><td style="padding:10px 0 0;font-size:17px;font-weight:800;color:#0A1020">Total</td><td align="right" style="padding:10px 0 0;font-size:17px;font-weight:800;color:#0A1020">${money(o.total)}</td></tr></table>${byP.get(pt.id)?.length ? linkedHtml(byP.get(pt.id)!) : ""}${btn(`${SITE}/account.html#orders`, "View my order", "#0A1020")}`, `Send ${money(o.total)} by ${label} for ${o.order_number}.`);
    const text = `Your group order is placed. Order ${o.order_number}, total ${money(o.total)}.\nSend ${money(o.total)} by ${label}${acct ? " to " + acct : ""}. In the payment note put only ${o.order_number}.\n\n${its.map(i => `${i.quantity} x ${i.product_name}`).join("\n")}${byP.get(pt.id)?.length ? `\n\nAlso riding with this group order:\n${linkedText(byP.get(pt.id)!)}` : ""}\n\nView: ${SITE}/account.html#orders`;
    out.push({ partner: pt.id, order: o.order_number, ...(await send(pt.email, `Group order placed · ${o.order_number} · please pay ${money(o.total)}`, html, text)) });
  }
  if (only) return out;
  return out.concat(await linkedOnly(g, byP, new Set(ms.map(m => m.partner_id))));
}

serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json().catch(() => ({})), u = await signedIn(req);
    if (b.action === "remind") {
      const owner = !!(u && await isOwner(u.id));
      if (!(await hookOk(req)) && !owner) return json({ ok: false, error: "forbidden" }, 403);
      return json({ ok: true, sent: await remind(owner && isUuid(b.group_id) ? b.group_id : "") });
    }
    if (!u) return json({ ok: false, error: "Sign in first." }, 401);
    if (b.action === "announce") { if (!(await isOwner(u.id))) return json({ ok: false, error: "Owners only." }, 403); return json({ ok: true, sent: await announce(await group(b.group_id)) }); }
    if (b.action === "tracking") { if (!(await isOwner(u.id))) return json({ ok: false, error: "Owners only." }, 403); return json({ ok: true, sent: await tracking(await group(b.group_id)) }); }
    if (b.action === "linked") { if (!(await isOwner(u.id))) return json({ ok: false, error: "Owners only." }, 403); const g = await group(b.group_id); return json({ ok: true, sent: await linkedOnly(g, await linkedByPartner(g), new Set()) }); }
    if (b.action === "placed") { if (!(await isOwner(u.id))) return json({ ok: false, error: "Owners only." }, 403); return json({ ok: true, sent: await placed(await group(b.group_id), isUuid(b.partner_id) ? b.partner_id : "") }); }
    if (b.action === "confirm") {
      const pt = (await rest(`ppu_partners?select=id,name,email,tier&user_id=eq.${u.id}&status=eq.active&limit=1`))?.[0];
      if (!pt) return json({ ok: false, error: "Partners only." }, 403);
      return json({ ok: true, sent: await confirm(await group(b.group_id), pt) });
    }
    return json({ ok: false, error: "Unknown action." }, 400);
  } catch (e) { return json({ ok: false, error: (e as Error).message }, 400); }
});
