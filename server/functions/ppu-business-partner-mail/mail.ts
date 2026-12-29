// Builds the Business Partner emails with the shared Patriot Peptides template. No sending here, so it can be previewed.
import { buildBrandedEmail, esc, firstName } from "../_shared/ppu-email.ts";

type Rec = Record<string, any>;
const money = (n: unknown) => Number(n || 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
const td = "padding:9px 0;border-bottom:1px solid #e8e3da;font-size:15px;color:#24303b";
export function trackUrl(carrier: unknown, num: unknown) {
  const raw = String(num || "").replace(/\s+/g, ""), n = encodeURIComponent(raw); let c = String(carrier || "").toLowerCase();
  if (!c || c === "other") c = /^1Z/i.test(raw) ? "ups" : /^(\d{12}|\d{15})$/.test(raw) ? "fedex" : /^(9[2-5]\d{18,24}|\d{20,22}|[A-Z]{2}\d{9}US)$/i.test(raw) ? "usps" : /^\d{10}$/.test(raw) ? "dhl" : "";
  return c.includes("usps") ? `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}` : c.includes("ups") ? `https://www.ups.com/track?tracknum=${n}`
    : c.includes("fedex") ? `https://www.fedex.com/fedextrack/?trknbr=${n}` : c.includes("dhl") ? `https://www.dhl.com/us-en/home/tracking/tracking-express.html?submit=1&tracking-id=${n}`
    : `https://t.17track.net/en#nums=${n}`;
}

// One number is stored plain with its carrier beside it; two or more are CARRIER:NUMBER lines (js/ppu-tracks.js).
function tracks(o: Rec): { c: string; n: string }[] {
  const lines = String(o.tracking_number || "").split("\n").map(s => s.trim()).filter(Boolean);
  return lines.map(l => { const m = l.match(/^(USPS|UPS|FedEx|DHL|Other):(.+)$/i), c = m ? m[1] : lines.length === 1 ? String(o.tracking_carrier || "") : ""; return { c: c === "Other" ? "" : c, n: m ? m[2] : l }; });
}

function orderHtml(o: Rec) {
  const row = (l: string, v: string, big = false) => `<tr><td style="padding:8px 0 0;font-size:${big ? 18 : 15}px;font-weight:${big ? 800 : 400};color:#0A1020">${l}</td><td align="right" style="padding:8px 0 0;font-size:${big ? 18 : 15}px;font-weight:${big ? 800 : 600};color:#0A1020">${v}</td></tr>`;
  const quoted = o.shipping_quote != null;
  const addr = [o.name, o.address1, o.address2, `${o.city}, ${o.state} ${o.zip}`].filter(Boolean).map(esc).join("<br>");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0;border-top:2px solid #12266E">${o.items.map((i: Rec) =>
    `<tr><td style="${td}"><b>${esc(i.name)}</b> ${esc(i.strength || "")}<br><span style="font-size:13px;color:#6b7385">${i.qty} × ${money(i.unit_price)} · kit of ${Number(i.kit_size)}</span></td><td align="right" valign="top" style="${td};font-weight:600">${money(i.qty * i.unit_price)}</td></tr>`).join("")}
${row("Items", money(o.subtotal))}${row("Shipping", quoted ? money(o.shipping_quote) : "Quote coming")}${row(quoted ? "Total" : "Total before shipping", money(o.total), true)}${o.paid > 0 ? row("Paid", money(o.paid)) + row("Balance due", money(o.due)) : ""}</table>
${o.tracking_number ? `<div style="margin:20px 0 0;padding:16px;border-radius:10px;background:#f4f6fa;border:1px solid #e3e7ef;font-size:15px;color:#24303b">${tracks(o).map((t, i, a) => `<b>${a.length > 1 ? `Box ${i + 1}` : "Tracking"}:</b> ${esc(t.c)} <a href="${esc(trackUrl(t.c, t.n))}" style="color:#12266E;font-weight:700">${esc(t.n)}</a>`).join("<br>")}</div>` : ""}
<div style="margin:20px 0 0;padding:16px;border-radius:10px;background:#faf9f6;border:1px solid #e8e3da;font-size:15px;line-height:1.6;color:#24303b"><b>Ships to</b><br>${addr}<br>${esc(o.phone)}</div>
${o.notes ? `<p style="margin:14px 0 0;font-size:14px;color:#66717d;white-space:pre-line"><b>Your notes:</b> ${esc(o.notes)}</p>` : ""}`;
}
const orderText = (o: Rec) => [`Order ${o.order_number}`, ...o.items.map((i: Rec) => `${i.qty} x ${i.name} ${i.strength || ""}: ${money(i.qty * i.unit_price)}`), `Shipping: ${o.shipping_quote != null ? money(o.shipping_quote) : "quote coming"}`, `Total: ${money(o.total)}`,
  ...tracks(o).map((t, i, a) => `${a.length > 1 ? `Box ${i + 1}` : "Tracking"}: ${t.c} ${t.n}\n${trackUrl(t.c, t.n)}`)].filter(Boolean).join("\n");
const button = (href: string, label: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:24px auto 4px"><tr><td style="border-radius:10px;background:#C8102E" bgcolor="#C8102E"><a href="${esc(href)}" style="display:inline-block;padding:15px 34px;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-weight:700;font-size:16px;text-decoration:none;border-radius:10px">${esc(label)}</a></td></tr></table>`;

// same three ways to pay as the page (owner app > Business Partners > Page + pay)
function pay(o: Rec, s: Rec) {
  const v = String(s?.pay_venmo || "").replace(/^@/, ""), c = String(s?.pay_cashapp || "").replace(/^\$/, ""), w = s?.pay_crypto, amt = Number(o.due || 0).toFixed(2);
  if (o.status !== "cancelled" && o.due > 0 && o.shipping_quote == null) { // nothing to pay with until the shipping is in
    const h = "Can't finalize order until shipping is updated.", t = "You'll be able to pay once we add your shipping cost.";
    return { html: `<div style="margin:20px 0 0;padding:18px;border-radius:10px;background:#f4f6fa;border:1px solid #e3e7ef;font-size:15px;line-height:1.6;color:#24303b"><b style="color:#12266E">${h}</b><br>${t}</div>`, text: `${h} ${t}` };
  }
  if (o.status === "cancelled" || !(o.due > 0) || !(v || c || w)) return { html: "", text: "" };
  const vl = `https://venmo.com/${encodeURIComponent(v)}?txn=pay&amount=${amt}&note=${encodeURIComponent(o.order_number)}`, cl = `https://cash.app/$${encodeURIComponent(c)}/${amt}`;
  const ship = "Shipping is included.";
  const b = (href: string, label: string, bg: string, fg: string) => `<a href="${esc(href)}" style="display:block;margin:10px 0 0;padding:14px 16px;border-radius:10px;background:${bg};color:${fg};font-weight:700;font-size:16px;text-align:center;text-decoration:none">${esc(label)}</a>`;
  return { html: `<div style="margin:20px 0 0;padding:18px;border-radius:10px;background:#f4f6fa;border:1px solid #e3e7ef;font-size:15px;line-height:1.6;color:#24303b"><b style="font-size:18px;color:#12266E">Pay ${money(o.due)}</b><br>${ship}<br>Put only your order number in the payment note: <b>${esc(o.order_number)}</b>
${v ? b(vl, `Pay with Venmo · @${v}`, "#0074DE", "#ffffff") : ""}${c ? b(cl, `Pay with Cash App · $${c}`, "#00D632", "#05230d") : ""}${w ? `<p style="margin:14px 0 0"><b>Pay with crypto · ${esc(s.pay_crypto_coin)}</b><br><span style="word-break:break-all">${esc(w)}</span><br><span style="font-size:13px;color:#66717d">Send only ${esc(s.pay_crypto_coin)}, worth ${money(o.due)}. Anything else can't be recovered.</span></p>` : ""}</div>`,
    text: [`Pay ${money(o.due)}. ${ship} Put only ${o.order_number} in the payment note.`, v && `Venmo: ${vl}`, c && `Cash App: ${cl}`, w && `Crypto (${s.pay_crypto_coin} only): ${w}`].filter(Boolean).join("\n") };
}

export function buildMail(kind: string, data: Rec, site: string, reply: string) {
  const link = `${site}/business-partners.html`, base = { site_url: site, reply_to: reply, category: "Business Partners", show_hero: false, show_vials: false, show_social: false }; // no promotions of any kind
  if (kind === "approved") {
    const m = data.member, message = "Your Business Partner account is approved. Log in with this email address to see the Honey Pot list and place your order.";
    const e = buildBrandedEmail({ ...base, first_name: firstName(m.name), headline: "You're approved", message, extra_html: button(link, "Log in") });
    return { to: m.email, subject: "Your Business Partner account is ready", html: e.html, text: `${e.text}\n\nLog in: ${link}` };
  }
  const o = data.order, s = data.settings, fill = (t: string) => String(t || "").replace(/\{order\}/gi, () => o.order_number);
  const status: Rec = { open: "Here is your order as it stands now.", placed: "Your order has been placed with Honey Pot, so it is locked now.", shipped: "Your order has shipped.", cancelled: "Your order was cancelled." };
  const p = pay(o, s), first = kind === "ordered";
  const headline = first ? fill(s.email_headline) : `Update on order ${o.order_number}`;
  const message = first ? fill(s.email_message) : [status[o.status], o.message].filter(Boolean).join("\n");
  const e = buildBrandedEmail({ ...base, first_name: firstName(o.name), headline, message, preheader: `Order ${o.order_number} · ${money(o.total)}`,
    extra_html: `<p style="margin:18px 0 0;font-size:14px;color:#66717d">Order number<br><b style="font-size:20px;color:#C8102E">${esc(o.order_number)}</b></p>${orderHtml(o)}${p.html}${button(link, "View my order")}` });
  return { to: o.email, subject: first ? fill(s.email_subject) : `Update on your order ${o.order_number}`, html: e.html, text: `${e.text}\n\n${orderText(o)}\n\n${p.text ? p.text + "\n\n" : ""}View it: ${link}` };
}
