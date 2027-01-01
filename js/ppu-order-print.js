/* Patriot Peptides USA · owner app: print (or save as PDF) one order (Dec 17 2026, Jeff: "a print option on every partner's order").
   Uses the printable purchase order's look (#poprint styles in css/patriot.css, print + .pdfmode), titled "Partner Order" for
   partner portal orders. Print opens the browser's print sheet in the same tap (Safari blocks a delayed print());
   PDF makes the file directly, which is the way to print from the iPhone home-screen app (it ignores print()). */
(function () {
  "use strict";
  const P = window.PST; if (!P) return;
  const esc = P.esc, usd = n => `$${Number(n || 0).toFixed(2)}`;
  const SYS = /^(Partner order|Group order|Shipping|Delivery|Wholesale shipping|Kit savings|Payment discount|Reorder reminder|Backorder):/i;
  const word = s => String(s || "").replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());

  function build(o, items) {
    const notes = String(o.customer_notes || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const partner = o.storefront === "partner_portal";
    const pLine = notes.find(l => /^Partner order:/i.test(l)) || "", gLine = notes.find(l => /^Group order:/i.test(l)) || "";
    const tier = (pLine.match(/Tier\s+(\d+[^·]*)/i) || [])[1]?.trim() || "", company = pLine.split("·").slice(1).join("·").trim();
    const hand = notes.some(l => /HAND DELIVERY/i.test(l)) || /^hand delivered$/i.test(String(o.tracking_number || ""));
    const pickup = /pickup/i.test(String(o.delivery_method || "")) || notes.some(l => /^Delivery method:\s*Local pickup/i.test(l));
    const extra = notes.filter(l => !SYS.test(l) && !/^Delivery method:/i.test(l) && !/^No shipping address/i.test(l));
    const name = o.shipping_name || o.customer_name || o.customer_email || "Customer";
    const email = o.customer_email || o.shipping_email || "", phone = o.customer_phone || o.shipping_phone || "";
    const addr = [o.shipping_address_line1 || o.shipping_address, o.shipping_address_line2, [o.shipping_city, o.shipping_state, o.shipping_zip].filter(Boolean).join(" ")].filter(Boolean);
    const live = (items || []).filter(i => Number(i.quantity || 0) > 0);
    const sub = Number(o.subtotal ?? live.reduce((s, i) => s + Number(i.line_total || 0), 0)), ship = Number(o.shipping || 0), disc = Number(o.discount_amount || 0), credit = Number(o.store_credit_applied || 0);
    const qty = live.reduce((s, i) => s + Number(i.quantity || 0), 0);
    const ost = String(o.order_status || o.status || "pending").toLowerCase(), pst = String(o.payment_status || "pending").toLowerCase();
    const stCls = /cancel|reject/.test(ost) ? "cancelled" : /deliver|complete|shipped/.test(ost) ? "received" : "";
    const no = o.order_number || String(o.id).slice(0, 8);
    // partner orders since Dec 22 2026 name both charges in their notes; if the owner changed the shipping since, one line is shown
    const two = notes.map(l => l.match(/supplier split \$([\d.]+)(?: \+ \$([\d.]+) to you)?/i)).find(Boolean), a = two ? Number(two[1]) : 0, h = two ? Number(two[2] || 0) : 0;
    const tr = (l, v) => `<tr><td>${l}</td><td>${v > 0.004 ? usd(v) : "Free"}</td></tr>`;
    const shipRows = two && Math.abs(a + h - ship) < 0.005 ? tr("Supplier shipping split", a) + (hand || h > 0.004 ? tr(hand ? "Hand delivery" : "Shipping to you <small>flat rate</small>", h) : "") : tr(hand && ship < 0.005 ? "Hand delivery" : pickup ? "Pickup" : "Shipping", ship);
    const d = document.createElement("div"); d.id = "poprint";
    d.innerHTML = `<div class="ppw"><header class="pph"><img class="pplogo" src="img/po-lockup.jpg" alt="Patriot Peptides USA"><div class="ppt"><h1>${partner ? "Partner Order" : "Order"}</h1><div class="ppno"><small>Order number</small><b>${esc(no)}</b></div></div></header>
<div class="ppstripe"><i></i><i></i><i></i></div>
<section class="ppm"><div class="ppc"><small>${partner ? "Partner" : "Customer"}</small><b>${esc(name)}</b>${company ? `<span>${esc(company)}</span>` : ""}${email ? `<span>${esc(email)}</span>` : ""}${phone ? `<span>${esc(phone)}</span>` : ""}</div>
<div class="ppc"><small>${hand ? "Delivery" : pickup ? "Pickup" : "Ship to"}</small>${hand ? `<b>Hand delivery by Jeff</b>${ship > 0.004 ? "" : "<span>No shipping</span>"}` : pickup ? `<b>Local pickup</b>` : addr.length ? `<b>${esc(name)}</b>${addr.map(a => `<span>${esc(a)}</span>`).join("")}` : `<b>No address on file</b>`}</div>
<div class="ppc ppd"><small>Order details</small><dl><dt>Date</dt><dd>${esc(new Date(o.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }))}</dd>
<dt>Status</dt><dd><em class="pps ${stCls}">${esc(word(ost))}</em></dd><dt>Payment</dt><dd>${esc(o.payment_method || "Not chosen")}</dd><dt>Paid</dt><dd>${esc(/paid|complete|confirm/.test(pst) ? "Yes" : word(pst))}</dd>
${tier ? `<dt>Tier</dt><dd>${esc(tier)}</dd>` : ""}${gLine ? `<dt>Group</dt><dd>${esc(gLine.replace(/^Group order:\s*/i, ""))}</dd>` : ""}${o.tracking_number && !hand ? `<dt>Tracking</dt><dd>${esc([o.tracking_carrier, o.tracking_number].filter(Boolean).join(" "))}</dd>` : ""}</dl></div></section>
<table class="ppl"><thead><tr><th>#</th><th>Item</th><th>Size</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead><tbody>${live.map((i, n) => `<tr><td class="n">${n + 1}</td><td>${esc(i.product_name || "Item")}${Number(i.backorder_quantity) ? `<small>${Number(i.backorder_quantity)} on backorder</small>` : ""}</td><td>${esc(i.product_strength || "")}</td><td>${Number(i.quantity)}</td><td>${Number(i.unit_price) ? usd(i.unit_price) : "Free"}</td><td>${Number(i.line_total) ? usd(i.line_total) : "Free"}</td></tr>`).join("") || `<tr><td colspan="6" style="text-align:center;color:#888;padding:16px">No items on this order.</td></tr>`}</tbody></table>
<div class="ppbot"><div class="ppnote">${extra.length ? `<small>Notes</small><ul>${extra.map(l => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}${partner ? `<small style="margin-top:${extra.length ? 10 : 0}px">Thank you</small><ul><li>Questions about this order: info@patriotpeptides-usa.com</li><li>Products are for research use only.</li></ul>` : ""}</div>
<table class="ppx"><tr><td>Subtotal <small>${qty} item${qty === 1 ? "" : "s"}</small></td><td>${usd(sub)}</td></tr>${disc > 0.004 ? `<tr><td>Discount</td><td>−${usd(disc)}</td></tr>` : ""}${shipRows}${credit > 0.004 ? `<tr><td>Store credit</td><td>−${usd(credit)}</td></tr>` : ""}<tr class="g"><td>Total</td><td>${usd(Number(o.total || 0) - credit)}</td></tr></table></div>
<footer class="ppf"><span>Patriot Peptides USA · patriotpeptides-usa.com</span><span>${esc(no)} · Printed ${new Date().toLocaleDateString()}</span></footer></div>`;
    return { d, no };
  }


  /* Dec 31 2026 (Jeff: "won't pull up a print page or PDF page"): an iPhone only opens its print and share screens inside a fresh tap,
     and drops them without a word otherwise. So on iPhone and iPad, Print and PDF open this page right away, show the paper when
     it's ready, and the red button (a fresh tap) opens the phone's own Print / Save / Send screen. */
  const iosApp = () => navigator.standalone === true || /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const box = () => document.getElementById("ppushare");
  function waiting() {
    if (!iosApp()) return; box()?.remove();
    const w = document.createElement("div"); w.id = "ppushare"; w.setAttribute("role", "dialog"); w.setAttribute("aria-label", "Print page");
    w.style.cssText = "position:fixed;inset:0;z-index:99999;background:#0B1224;color:#fff;display:flex;flex-direction:column;font:16px/1.4 Inter,-apple-system,sans-serif;padding:calc(env(safe-area-inset-top) + 12px) 14px calc(env(safe-area-inset-bottom) + 14px)";
    const btn = "flex:1;min-height:50px;padding:12px;border-radius:8px;font:700 16px/1.2 Inter,-apple-system,sans-serif;cursor:pointer;";
    w.innerHTML = `<p data-say role="status" style="margin:0 0 10px;text-align:center;font-weight:600">Making your page…</p><div data-pages style="flex:1;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch"></div><div style="display:flex;gap:10px;margin-top:12px"><button type="button" data-x style="${btn}border:1px solid #8b97ad;background:transparent;color:#fff">Close</button><button type="button" data-go hidden style="${btn}border:0;background:#C8102E;color:#fff">Print or send</button></div>`;
    w.addEventListener("click", e => { if (e.target.closest("[data-x]")) w.remove(); });
    document.body.appendChild(w);
  }
  const failed = msg => { const say = box()?.querySelector("[data-say]"); if (say) say.textContent = msg; else P.toast(msg); };
  function sharePdf(doc, name, pages = []) {
    if (!iosApp()) { doc.save(name); return; }
    const w = box(); if (!w) return; // closed while it was being made
    let file = null; try { file = new File([doc.output("blob")], name, { type: "application/pdf" }); } catch {}
    const say = w.querySelector("[data-say]"), go = w.querySelector("[data-go]");
    w.querySelector("[data-pages]").innerHTML = pages.map((src, i) => `<img src="${src}" alt="Page ${i + 1}" style="display:block;width:100%;height:auto;background:#fff;padding:12px;box-sizing:border-box;border-radius:6px;margin-bottom:10px">`).join("");
    say.textContent = "Ready. Tap Print or send."; go.hidden = false;
    go.onclick = async () => {
      if (!file || !navigator.canShare?.({ files: [file] })) { doc.save(name); return; }
      try { await navigator.share({ files: [file] }); } catch (err) { if (err?.name !== "AbortError") { say.textContent = "Opening the PDF instead…"; doc.save(name); } }
    };
  }
  // never wait forever: soft = carry on without it, otherwise say what to do
  const within = (job, ms, soft) => new Promise((ok, no) => { const t = setTimeout(() => soft ? ok() : no(new Error("That took too long. Check your connection and tap Print again.")), ms); Promise.resolve(job).then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); soft ? ok() : no(e); }); });
  const print = (o, items) => printDoc(() => build(o, items)), pdf = (o, items) => pdfDoc(() => build(o, items));
  // make() returns { d: the #poprint element, no: the number used for the file name }. Also used by Business Partner orders.
  function printDoc(make) {
    if (iosApp()) return pdfDoc(make); // iPhone app: print() does nothing there
    document.getElementById("poprint")?.remove();
    const { d, no } = make(); document.body.appendChild(d);
    const prev = document.title; document.title = `${no} · Patriot Peptides USA`; // the file name if they save as PDF
    const restore = () => { document.title = prev; window.removeEventListener("focus", restore); };
    window.addEventListener("focus", restore); setTimeout(restore, 4000);
    fitPrint(d); void d.offsetHeight; window.print(); // same tap: Safari blocks print() after a delay
  }

  const loadJs = src => new Promise((ok, no) => { const had = document.querySelector(`script[src="${src}"]`); if (had?.dataset.ok) return ok(); const s = document.createElement("script"); s.src = src; s.onload = () => { s.dataset.ok = "1"; ok(); }; s.onerror = () => no(new Error("Couldn't load the PDF maker. Check your connection.")); document.head.appendChild(s); });
  /* Dec 31 2026 (Jeff): one side of one sheet, unless there are too many products. It shrinks to fit down to SMALL of full size;
     past that it prints full size on more pages, and a page never ends in the middle of a line. */
  const SMALL = .72;
  function toPdf(d, c) {
    const doc = new window.jspdf.jsPDF({ unit: "pt", format: "letter" }), H = 792 - 80, fit = c.width * H / c.height, one = fit >= 532 * SMALL;
    const W = one ? Math.min(532, fit) : 532, L = (612 - W) / 2, perPt = c.width / W, pageH = Math.ceil(H * perPt), pages = [];
    const box = d.getBoundingClientRect(), k = c.width / box.width, stops = [...d.querySelectorAll(".pph,.ppm,.ppl tr,.ppbot,.ppf")].map(e => Math.round((e.getBoundingClientRect().bottom - box.top) * k));
    for (let y = 0; y < c.height;) {
      const end = y + pageH >= c.height ? c.height : Math.max(...stops.filter(v => v > y && v <= y + pageH), 0) || y + pageH;
      const part = document.createElement("canvas"); part.width = c.width; part.height = end - y;
      part.getContext("2d").drawImage(c, 0, y, c.width, part.height, 0, 0, c.width, part.height);
      if (pages.length) doc.addPage();
      pages.push(part.toDataURL("image/jpeg", 0.92)); doc.addImage(pages[pages.length - 1], "JPEG", L, 40, W, part.height / perPt); y = end;
    }
    return { doc, pages };
  }
  // the same for a computer's print window: a letter page inside the margins is about 710 x 950
  function fitPrint(d) {
    const w = d.querySelector(".ppw"); if (!w) return; // the site leaves room on top for its header bar: not on paper
    d.insertAdjacentHTML("afterbegin", "<style>@media print{html,body{padding:0!important;margin:0!important}}</style>"); d.classList.add("pdfmode"); d.style.setProperty("width", "710px", "important");
    const tall = () => w.getBoundingClientRect().height + (d.querySelector(".pplogo")?.complete === false ? 30 : 0);
    let z = 1; while (tall() > 925 && z > SMALL) { z = Math.round((z - .02) * 100) / 100; w.style.zoom = z; }
    if (tall() > 925) w.style.zoom = ""; d.style.removeProperty("width"); d.classList.remove("pdfmode");
  }
  // copy only the paper, not the whole owner app behind it: much quicker on a phone
  const skip = d => el => el.parentElement === document.body && el !== d && !/^(STYLE|LINK)$/.test(el.tagName);
  async function pdfDoc(make) {
    document.getElementById("poprint")?.remove();
    const { d, no } = make(); d.classList.add("pdfmode"); document.body.appendChild(d); waiting();
    try {
      if (!iosApp()) P.toast("Making the PDF…");
      await within(Promise.all([window.jspdf?.jsPDF ? 0 : loadJs("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js"), window.html2canvas ? 0 : loadJs("https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js")]), 15000);
      await within(Promise.all([...d.querySelectorAll("img")].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))), 5000, true);
      await within(document.fonts?.ready, 2000, true);
      const c = await within(window.html2canvas(d, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false, imageTimeout: 5000, ignoreElements: skip(d) }), 20000);
      const { doc, pages } = toPdf(d, c);
      { const nm = `${String(no).replace(/[^\w.-]+/g, "_")}.pdf`; if (d.isConnected) sharePdf(doc, nm, pages); }
    } catch (err) { if (d.isConnected) failed(err.message || "Couldn't make the PDF."); }
    finally { d.classList.remove("pdfmode"); }
  }

  window.PPUOrderPrint = { print, pdf, printDoc, pdfDoc, sharePdf, within, iosApp, waiting, failed, skip, toPdf, fitPrint };
})();
