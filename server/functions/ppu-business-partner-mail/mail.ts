// Builds the Business Partner emails with the shared Patriot Peptides template. No sending here, so it can be previewed.
import { buildBrandedEmail, esc, firstName } from "../_shared/ppu-email.ts";

type Rec = Record<string, any>;
const money = (n: unknown) => Number(n || 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
const td = "padding:9px 0;border-bottom:1px solid #e8e3da;font-size:15px;color:#24303b";
export function trackUrl(carrier: unknown, num: unknown) {
  const c = String(carrier || "").toLowerCase(), n = encodeURIComponent(String(num || ""));
  return c.includes("usps") ? `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}` : c.includes("ups") ? `https://www.ups.com/track?tracknum=${n}`
    : c.includes("fedex") ? `https://www.fedex.com/fedextrack/?trknbr=${n}` : `https://t.17track.net/en#nums=${n}`;
}

function orderHtml(o: Rec) {
  const row = (l: string, v: string, big = false) => `<tr><td style="padding:8px 0 0;font-size:${big ? 18 : 15}px;font-weight:${big ? 800 : 400};color:#0A1020">${l}</td><td align="right" style="padding:8px 0 0;font-size:${big ? 18 : 15}px;font-weight:${big ? 800 : 600};color:#0A1020">${v}</td></tr>`;
  const quoted = o.shipping_quote != null;
  const addr = [o.name, o.address1, o.address2, `${o.city}, ${o.state} ${o.zip}`].filter(Boolean).map(esc).join("<br>");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0;border-top:2px solid #12266E">${o.items.map((i: Rec) =>
    `<tr><td style="${td}"><b>${esc(i.name)}</b> ${esc(i.strength || "")}<br><span style="font-size:13px;color:#6b7385">${i.qty} × ${money(i.unit_price)} · kit of ${Number(i.kit_size)}</span></td><td align="right" valign="top" style="${td};font-weight:600">${money(i.qty * i.unit_price)}</td></tr>`).join("")}
${row("Items", money(o.subtotal))}${row("Supplier shipping split", quoted ? money(o.shipping_quote) : "Quote coming")}${o.hand_delivery ? row("Hand delivery", money(0)) : row("Shipping to you (flat rate)", money(o.shipping_home))}${row(quoted ? "Total" : "Total before supplier shipping", money(o.total), true)}</table>
${o.tracking_number ? `<div style="margin:20px 0 0;padding:16px;border-radius:10px;background:#f4f6fa;border:1px solid #e3e7ef;font-size:15px;color:#24303b"><b>Tracking:</b> ${esc(o.tracking_carrier || "")} <a href="${esc(trackUrl(o.tracking_carrier, o.tracking_number))}" style="color:#12266E;font-weight:700">${esc(o.tracking_number)}</a></div>` : ""}
<div style="margin:20px 0 0;padding:16px;border-radius:10px;background:#faf9f6;border:1px solid #e8e3da;font-size:15px;line-height:1.6;color:#24303b"><b>${o.hand_delivery ? "Hand delivery to" : "Ships to"}</b><br>${addr}<br>${esc(o.phone)}</div>
${o.notes ? `<p style="margin:14px 0 0;font-size:14px;color:#66717d;white-space:pre-line"><b>Your notes:</b> ${esc(o.notes)}</p>` : ""}`;
}
const orderText = (o: Rec) => [`Order ${o.order_number}`, ...o.items.map((i: Rec) => `${i.qty} x ${i.name} ${i.strength || ""}: ${money(i.qty * i.unit_price)}`), `Supplier shipping split: ${o.shipping_quote != null ? money(o.shipping_quote) : "quote coming"}`, o.hand_delivery ? "Hand delivery: $0.00" : `Shipping to you (flat rate): ${money(o.shipping_home)}`, `Total: ${money(o.total)}`,
  o.tracking_number ? `Tracking: ${o.tracking_carrier || ""} ${o.tracking_number}` : ""].filter(Boolean).join("\n");
const button = (href: string, label: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:24px auto 4px"><tr><td style="border-radius:10px;background:#C8102E" bgcolor="#C8102E"><a href="${esc(href)}" style="display:inline-block;padding:15px 34px;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-weight:700;font-size:16px;text-decoration:none;border-radius:10px">${esc(label)}</a></td></tr></table>`;

export function buildMail(kind: string, data: Rec, site: string, reply: string) {
  const link = `${site}/business-partners.html`, base = { site_url: site, reply_to: reply, category: "Business Partners", show_hero: false, show_vials: false, show_social: false }; // no promotions of any kind
  if (kind === "approved") {
    const m = data.member, message = "Your Business Partner account is approved. Log in with this email address to see the Sophia Peptides list and place your order.";
    const e = buildBrandedEmail({ ...base, first_name: firstName(m.name), headline: "You're approved", message, extra_html: button(link, "Log in") });
    return { to: m.email, subject: "Your Business Partner account is ready", html: e.html, text: `${e.text}\n\nLog in: ${link}` };
  }
  const o = data.order, s = data.settings, fill = (t: string) => String(t || "").replace(/\{order\}/gi, () => o.order_number);
  const status: Rec = { open: "Here is your order as it stands now.", placed: "Your order has been placed with Sophia Peptides, so it is locked now.", shipped: "Your order has shipped.", cancelled: "Your order was cancelled." };
  const first = kind === "ordered";
  const headline = first ? fill(s.email_headline) : `Update on order ${o.order_number}`;
  const message = first ? fill(s.email_message) : [status[o.status], o.message].filter(Boolean).join("\n");
  const e = buildBrandedEmail({ ...base, first_name: firstName(o.name), headline, message, preheader: `Order ${o.order_number} · ${money(o.total)}`,
    extra_html: `<p style="margin:18px 0 0;font-size:14px;color:#66717d">Order number<br><b style="font-size:20px;color:#C8102E">${esc(o.order_number)}</b></p>${orderHtml(o)}${button(link, "View my order")}` });
  return { to: o.email, subject: first ? fill(s.email_subject) : `Update on your order ${o.order_number}`, html: e.html, text: `${e.text}\n\n${orderText(o)}\n\nView it: ${link}` };
}
