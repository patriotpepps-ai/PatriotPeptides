/* Patriot Peptides USA · Business Partner order as a printable page / PDF (Dec 21 2026). Same look as the purchase orders
   (#poprint in css/patriot.css). Used by business-partners.html and the owner app. */
(() => {
  const P = window.PST; if (!P) return;
  const esc = P.esc, money = P.money;
  const STATUS = { open: "Open", placed: "Placed", shipped: "Shipped", cancelled: "Cancelled" };
  function build(o) {
    const d = document.createElement("div"); d.id = "poprint";
    const quoted = o.shipping_quote != null, kits = o.items.reduce((s, i) => s + i.qty, 0);
    const trk = o.tracking_number ? [o.tracking_carrier, o.tracking_number].filter(Boolean).join(" ") : "";
    d.innerHTML = `<div class="ppw"><header class="pph"><img class="pplogo" src="img/po-lockup.jpg" alt="Patriot Peptides USA"><div class="ppt"><h1>Business Partner Order</h1><div class="ppno"><small>Order number</small><b>${esc(o.order_number)}</b></div></div></header>
<div class="ppstripe"><i></i><i></i><i></i></div>
<section class="ppm"><div class="ppc"><small>Business Partner</small><b>${esc(o.name)}</b><span>${esc(o.email)}</span><span>${esc(o.phone)}</span></div>
<div class="ppc"><small>${o.hand_delivery ? "Hand deliver to" : "Ship to"}</small><b>${esc(o.name)}</b><span>${esc(o.address1)}</span>${o.address2 ? `<span>${esc(o.address2)}</span>` : ""}<span>${esc(`${o.city}, ${o.state} ${o.zip}`)}</span></div>
<div class="ppc ppd"><small>Order details</small><dl><dt>Date</dt><dd>${esc(P.fmtDate(o.created_at))}</dd><dt>Status</dt><dd><em class="pps ${o.status === "shipped" ? "received" : o.status === "cancelled" ? "cancelled" : ""}">${esc(STATUS[o.status] || o.status)}</em></dd>${o.placed_at ? `<dt>Placed</dt><dd>${esc(P.fmtDate(o.placed_at))}</dd>` : ""}${trk ? `<dt>Tracking</dt><dd style="overflow-wrap:anywhere">${esc(trk)}</dd>` : ""}</dl></div></section>
<table class="ppl"><thead><tr><th>#</th><th>Item</th><th>Size</th><th>Kits</th><th>Price</th><th>Amount</th></tr></thead><tbody>${o.items.map((i, n) => `<tr><td class="n">${n + 1}</td><td>${esc(i.name)}<small>${esc([i.sku, `kit of ${i.kit_size}`].filter(Boolean).join(" · "))}</small></td><td>${esc(i.strength || "")}</td><td>${Number(i.qty)}</td><td>${money(i.unit_price)}</td><td>${money(i.qty * i.unit_price)}</td></tr>`).join("")}</tbody></table>
<div class="ppbot"><div class="ppnote">${o.notes ? `<small>Notes</small><p style="white-space:pre-line;margin:0 0 10px">${esc(o.notes)}</p>` : ""}${o.message ? `<small>From Patriot Peptides USA</small><p style="white-space:pre-line;margin:0 0 10px">${esc(o.message)}</p>` : ""}<small>Good to know</small><ul><li>Questions about this order: ${esc(P.CFG.support)}</li><li>Products are for research use only.</li></ul></div>
<table class="ppx"><tr><td>Items <small>${kits} kit${kits === 1 ? "" : "s"}</small></td><td>${money(o.subtotal)}</td></tr><tr><td>Supplier shipping split</td><td>${quoted ? money(o.shipping_quote) : "Quote coming"}</td></tr>${o.hand_delivery ? `<tr><td>Hand delivery</td><td>${money(0)}</td></tr>` : `<tr><td>Shipping to you <small>flat rate</small></td><td>${money(o.shipping_home)}</td></tr>`}<tr class="g"><td>${quoted ? "Total" : "Before supplier shipping"}</td><td>${money(o.total)}</td></tr></table></div>
<footer class="ppf"><span>Patriot Peptides USA · patriotpeptides-usa.com</span><span>${esc(o.order_number)} · Printed ${new Date().toLocaleDateString()}</span></footer></div>`;
    return { d, no: o.order_number };
  }
  window.PPUBizDoc = { STATUS, print: o => PPUOrderPrint.printDoc(() => build(o)), pdf: o => PPUOrderPrint.pdfDoc(() => build(o)) };
})();
