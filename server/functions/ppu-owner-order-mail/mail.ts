// Builds the "New order" email to the owner with the shared Patriot Peptides template. No sending here, so it can be previewed.
import { brandedShell, esc } from "../_shared/ppu-email.ts";

type Rec = Record<string, any>;
const money = (n: unknown) => Number(n || 0).toLocaleString("en-US", { style: "currency", currency: "USD" });

export function buildOwnerMail(o: Rec, site: string) {
  const items: Rec[] = o.items || [], link = `${site}/owner.html#${o.biz ? "orders" : `o=${encodeURIComponent(o.id)}`}`;
  const kind = o.biz ? "New Business Partner order" : "New order", who = o.name || o.email || "Customer", noQuote = o.biz && o.shipping == null;
  const td = "padding:9px 0;border-bottom:1px solid #e8e3da;font-size:15px;color:#24303b";
  const row = (l: string, v: string, big = false) => `<tr><td style="padding:8px 0 0;font-size:${big ? 18 : 15}px;font-weight:${big ? 800 : 400};color:#0A1020">${l}</td><td align="right" style="padding:8px 0 0;font-size:${big ? 18 : 15}px;font-weight:${big ? 800 : 600};color:#0A1020">${v}</td></tr>`;
  const contact = [o.address, o.phone].filter(Boolean).map(esc).join("<br>");
  const inner = `<div style="font-family:Arial,Helvetica,sans-serif"><p style="margin:0;font-size:13px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#C8102E">${kind}</p>
<h1 style="margin:8px 0 0;font-size:25px;line-height:1.2;color:#0A1020">${esc(o.number)} · ${money(o.total)}</h1>
<p style="margin:8px 0 0;font-size:16px;line-height:1.5;color:#24303b"><b>${esc(who)}</b>${o.email ? `<br><a href="mailto:${esc(o.email)}" style="color:#12266E">${esc(o.email)}</a>` : ""}</p>
${o.payment ? `<p style="margin:6px 0 0;font-size:14px;color:#66717d">Paying by ${esc(o.payment)} · ${esc(o.payment_status || "pending")}</p>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0;border-top:2px solid #12266E">${items.map((i) =>
    `<tr><td style="${td}"><b>${esc(i.name)}</b> ${esc(i.strength || "")}<br><span style="font-size:13px;color:#66717d">Qty ${Number(i.qty)}</span></td><td align="right" valign="top" style="${td};font-weight:600">${money(i.total)}</td></tr>`).join("")}
${Number(o.discount) > 0 ? row("Discount", `-${money(o.discount)}`) : ""}${row("Shipping", noQuote ? "Needs your quote" : money(o.shipping))}${row(noQuote ? "Total before shipping" : "Total", money(o.total), true)}</table>
${contact ? `<div style="margin:18px 0 0;padding:14px 16px;border-radius:10px;background:#f4f6fa;border:1px solid #e3e7ef;font-size:15px;line-height:1.6;color:#24303b"><b>Ships to</b><br>${contact}</div>` : ""}
${o.notes ? `<p style="margin:14px 0 0;font-size:14px;line-height:1.5;color:#66717d;white-space:pre-line"><b>Notes:</b> ${esc(o.notes)}</p>` : ""}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:24px auto 4px"><tr><td style="border-radius:10px;background:#C8102E" bgcolor="#C8102E"><a href="${esc(link)}" style="display:inline-block;padding:15px 34px;color:#ffffff;font-weight:700;font-size:16px;text-decoration:none;border-radius:10px">Open in the owner app</a></td></tr></table></div>`;
  const subject = `${kind} · ${o.number} · ${money(o.total)} · ${who}`.replace(/[\r\n]+/g, " ");
  const e: any = brandedShell(inner, subject, { site_url: site, show_social: false });
  const text = [subject, o.email && `Email: ${o.email}`, o.phone && `Phone: ${o.phone}`, o.address && `Ships to: ${o.address}`, o.payment && `Paying by ${o.payment}`, "", ...items.map((i) => `${i.qty} x ${i.name} ${i.strength || ""}: ${money(i.total)}`),
    `Shipping: ${noQuote ? "needs your quote" : money(o.shipping)}`, `Total: ${money(o.total)}`, o.notes && `Notes: ${o.notes}`, "", `Owner app: ${link}`].filter((x) => x !== undefined && x !== null && x !== false).join("\n");
  return { subject, html: typeof e === "string" ? e : e.html, text };
}
