/* Patriot Peptides USA · owner app: Lots & labels (Dec 1 2026). More → Lots & labels (#lots).
   Every store PO line that's received gets a PP lot number (database trigger ppu_lot_on_receive → ppu_lots). Here owners search
   lots (PP #, product, PO, vendor, supplier batch), fill in the supplier's batch #, purity, COA, expiry and status, add a lot by hand,
   bring lots over from the Patriot Label Maker's CSV, export CSV, and open the label maker filled from a lot (labels.html?lot=…).
   Settings: lot number format (same blocks as the label maker), running-number digits, default shelf life, product codes. */
(() => {
  const P = window.PST; if (!P) return;
  const esc = P.esc, db = () => P.client();
  const ST = { active: "Active", quarantine: "Quarantine", depleted: "Used up" };
  const CHIP = { active: "ok", quarantine: "warn", depleted: "pend" };
  let host = null, rows = [], view = "lots", q = "", show = "active", settings = null, codes = [];
  const day = d => d ? new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
  const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
  const labelUrl = l => `labels.html?lot=${encodeURIComponent(l.lot_number)}`;

  /* Case labels (Dec 22 2026): Jeff's 2.2 x 1.2 in thermal label, filled from the lot. Shop name, product, strength, lot number.
     iPhone: a PDF (one page per label) opens the share sheet, because the Bluetooth label printer only prints from its own app.
     Computer: the normal print dialog, page already set to the label size. */
  const LW = 2.2, LH = 1.2, JSPDF = "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js";
  const isPhone = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let readyP = null; // PDF tool and fonts load when Lots opens, so a tap can go straight to the share sheet
  const ready = () => readyP || (readyP = (async () => {
    if (!document.querySelector("link[data-lblfont]")) await new Promise(ok => { const l = document.createElement("link"); l.rel = "stylesheet"; l.dataset.lblfont = "1"; l.href = "https://fonts.googleapis.com/css2?family=Noto+Sans:wght@500&family=Noto+Serif:wght@400&display=swap"; l.onload = l.onerror = ok; setTimeout(ok, 3000); document.head.appendChild(l); });
    await Promise.race([Promise.all([document.fonts.load('500 40px "Noto Sans"'), document.fonts.load('400 40px "Noto Serif"')]).catch(() => {}), new Promise(ok => setTimeout(ok, 3000))]);
    if (!window.jspdf?.jsPDF) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = JSPDF; s.onload = ok; s.onerror = () => no(new Error("The label tool didn't load. Check your connection and try again.")); document.head.appendChild(s); });
  })().catch(e => { readyP = null; throw e; }));
  function caseLabel(l) {
    const W = 1320, H = 720, c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.fillStyle = "#000"; g.textAlign = "center";
    const put = (t, wt, fam, size, max, x, y) => { const f = s => g.font = `${wt} ${s}px ${fam}`; f(size); const w = g.measureText(t).width; if (w > max) f(Math.floor(size * max / w)); g.fillText(t, x, y); };
    const sans = '"Noto Sans",Arial,sans-serif', mg = String(l.strength || "").trim();
    put("Patriot Peptides USA", 500, sans, 122, W * .88, W / 2, H * .235);
    put(l.product_name, 400, '"Noto Serif",Georgia,serif', 250, W * .92, W / 2, H * .6);
    if (mg) { put(mg, 500, sans, 122, W * .3, W * .215, H * .875); put(l.lot_number, 500, sans, 114, W * .53, W * .68, H * .875); }
    else put(l.lot_number, 500, sans, 122, W * .88, W / 2, H * .875);
    return c.toDataURL("image/png");
  }
  async function printLabels(list, btn) { // list = [lot, copies]
    const pages = []; if (!list.length) return P.toast("Pick at least one label.");
    const old = btn?.textContent; if (btn) { btn.disabled = true; btn.textContent = "Making labels…"; }
    try {
      await ready();
      for (const [l, n] of list) { const src = caseLabel(l); for (let i = 0; i < n; i++) pages.push([src, l.id]); }
      const name = list.length === 1 ? `${list[0][0].lot_number}-label.pdf` : `case-labels-${today()}.pdf`;
      if (isPhone()) {
        const doc = new window.jspdf.jsPDF({ unit: "in", format: [LW, LH], orientation: "landscape", compress: true });
        pages.forEach(([src, id], i) => { if (i) doc.addPage([LW, LH], "landscape"); doc.addImage(src, "PNG", 0, 0, LW, LH, id, "FAST"); });
        const blob = doc.output("blob"), file = new File([blob], name, { type: "application/pdf" });
        if (navigator.canShare?.({ files: [file] })) {
          try { await navigator.share({ files: [file] }); }
          catch (e) { if (e?.name !== "NotAllowedError") throw e; // took too long since the tap: ask for a fresh one
            const w = P.sheet(`<div class="osheet"><h2 class="serif">${pages.length} label${pages.length === 1 ? "" : "s"} ready</h2><div class="obar"><button class="btn primary wide" type="button" data-lgo>Print</button></div></div>`, "Labels ready");
            w.querySelector("[data-lgo]").onclick = () => navigator.share({ files: [file] }).then(() => P.closeSheet(), () => {}); }
        } else doc.save(name);
      } else {
        const f = document.createElement("iframe"); f.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0"; f.title = "Labels"; document.body.appendChild(f);
        const d = f.contentDocument; d.open(); d.write(`<!doctype html><title>${esc(name.replace(".pdf", ""))}</title><style>@page{size:${LW}in ${LH}in;margin:0}html,body{margin:0}img{display:block;width:${LW}in;height:${LH}in;break-after:page}img:last-child{break-after:auto}</style>${pages.map(([s]) => `<img src="${s}" alt="">`).join("")}`); d.close();
        await Promise.all([...d.images].map(i => i.decode().catch(() => {}))); f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000);
      }
    } catch (e) { if (e?.name !== "AbortError") P.toast(e?.message || "Couldn't make the labels."); }
    finally { if (btn) { btn.disabled = false; btn.textContent = old; } }
  }
  // every label from one receive, newest first
  function printAll(first) {
    const act = rows.filter(l => l.status === "active"), key = l => l.po_number || "No PO", pos = [...new Set(act.map(key))];
    if (!pos.length) return P.toast("No active lots to print.");
    let po = first || pos[0];
    const w = P.sheet(`<div class="osheet"><h2 class="serif">Print case labels</h2><label>PO<select data-lpo>${pos.map(p => `<option${p === po ? " selected" : ""}>${esc(p)}</option>`).join("")}</select></label><p class="muted small">How many of each label. Put 0 to skip one.</p><div data-lpl></div><div class="obar"><button class="btn primary wide" type="button" data-lpgo>Print</button></div></div>`, "Print case labels");
    const list = () => act.filter(l => key(l) === po), box = w.querySelector("[data-lpl]"), go = w.querySelector("[data-lpgo]");
    const picked = () => list().map(l => [l, Math.max(0, Math.min(50, parseInt(box.querySelector(`[data-ln="${l.id}"]`)?.value, 10) || 0))]).filter(x => x[1]);
    const count = () => { const n = picked().reduce((s, x) => s + x[1], 0); go.textContent = `Print ${n} label${n === 1 ? "" : "s"}`; };
    const fill = () => { box.innerHTML = list().map(l => `<div class="lotcode"><span>${esc(l.product_name)} ${esc(l.strength || "")}<br><small class="muted">${esc(l.lot_number)}</small></span><input type="number" min="0" max="50" inputmode="numeric" value="1" data-ln="${esc(l.id)}" aria-label="Labels for ${esc(l.lot_number)}"></div>`).join(""); count(); };
    w.querySelector("[data-lpo]").onchange = e => { po = e.target.value; fill(); }; box.oninput = count; go.onclick = () => printLabels(picked(), go); fill();
  }

  async function load() {
    const [a, b, c] = await Promise.all([
      db().from("ppu_lots").select("*").order("created_at", { ascending: false }).limit(2000),
      db().from("ppu_lot_settings").select("*").eq("id", 1).maybeSingle(),
      db().from("ppu_lot_codes").select("*").order("code")]);
    if (a.error) throw a.error;
    rows = a.data || []; settings = b.data || { format: "PP-{YY}{MM}-{SEQ}", digits: 3, exp_months: 24 }; codes = c.data || [];
  }
  function card(l) {
    return `<article class="lotc" data-lot="${esc(l.id)}">
<header><b class="lotno">${esc(l.lot_number)}</b><span class="gchip ${CHIP[l.status] || ""}">${ST[l.status] || l.status}</span></header>
<div class="lotp">${esc(l.product_name)} ${esc(l.strength || "")}${l.code ? ` <small class="muted">· ${esc(l.code)}</small>` : ""}</div>
<dl>${l.po_number || l.vendor_name ? `<dt>PO</dt><dd>${esc([l.po_number, l.vendor_name].filter(Boolean).join(" · "))}</dd>` : ""}
<dt>Received</dt><dd>${esc(day(l.received_on))}${l.qty != null ? ` · ${esc(l.qty)} vials` : ""}</dd>
<dt>Expires</dt><dd>${esc(day(l.expires_on))}</dd>
<dt>Supplier batch</dt><dd>${l.vendor_batch ? esc(l.vendor_batch) : `<span class="muted">Not entered</span>`}</dd>
${l.purity ? `<dt>Purity</dt><dd>${esc(l.purity)}%</dd>` : ""}${l.coa_ref ? `<dt>COA</dt><dd>${/^https?:\/\//.test(l.coa_ref) ? `<a href="${esc(l.coa_ref)}" target="_blank" rel="noopener">Open</a>` : esc(l.coa_ref)}</dd>` : ""}
${l.notes ? `<dt>Notes</dt><dd>${esc(l.notes)}</dd>` : ""}</dl>
<div class="lotact"><button class="btn primary sm" type="button" data-lprint="${esc(l.id)}">Print case label</button><a class="btn ghost sm" href="${esc(labelUrl(l))}">Vial labels</a><button class="btn ghost sm" type="button" data-ledit="${esc(l.id)}">Edit</button><button class="btn ghost sm" type="button" data-lcopy="${esc(l.lot_number)}">Copy lot #</button></div></article>`;
  }
  function draw() {
    const seg = `<div class="oseg two" role="tablist" style="margin:0 0 10px"><button type="button" class="${view === "lots" ? "on" : ""}" data-lview="lots">Lots (${rows.length})</button><button type="button" class="${view === "set" ? "on" : ""}" data-lview="set">Settings</button></div>`;
    if (view === "set") { host.innerHTML = seg + drawSettings(); preview(); return; }
    const t = q.trim().toLowerCase();
    const list = rows.filter(l => show === "all" || l.status === show)
      .filter(l => !t || [l.lot_number, l.product_name, l.strength, l.code, l.po_number, l.vendor_name, l.vendor_batch, l.notes].join(" ").toLowerCase().includes(t));
    host.innerHTML = `${seg}<p class="muted small" style="margin:0 0 8px">Receiving a PO line makes its PP lot number. Add the supplier's batch # so you can trace it back, then tap <b>Print case label</b>.</p>
<div class="lotbar"><input type="search" data-lq value="${esc(q)}" placeholder="Search PP #, product, PO, vendor, supplier batch" aria-label="Search lots" autocomplete="off">
<select data-lshow aria-label="Show">${[["active", "Active"], ["all", "All lots"], ["quarantine", "Quarantine"], ["depleted", "Used up"]].map(([v, n]) => `<option value="${v}"${show === v ? " selected" : ""}>${n}</option>`).join("")}</select></div>
<div class="lottools"><button class="btn primary sm" type="button" data-lpall>Print a PO's labels</button><button class="btn ghost sm" type="button" data-ladd>+ Add a lot</button><a class="btn ghost sm" href="labels.html">Label maker</a><button class="btn ghost sm" type="button" data-lcsv>Export CSV</button><button class="btn ghost sm" type="button" data-limp>Import from Label Maker</button></div>
<div data-llist>${list.length ? list.map(card).join("") : `<div class="nalbox"><p class="muted small" style="margin:0">${rows.length ? "No lots match." : "No lots yet. Receive a PO and its lot numbers show up here."}</p></div>`}</div>`;
  }
  function drawSettings() {
    const s = settings;
    return `<form class="gbox lotset" data-lset><h3 class="kick" style="margin-top:0">Lot number format</h3>
<label>Format<input name="format" value="${esc(s.format)}" autocomplete="off" spellcheck="false"></label>
<p class="muted small">Building blocks: {YY} year, {YYYY} full year, {MM} month, {DD} day, {SEQ} running number (restarts each month), {CODE} product code, {VEN} first three letters of the vendor.</p>
<div class="lot2"><label>Running number digits<input name="digits" type="number" min="2" max="5" value="${esc(String(s.digits))}"></label>
<label>Default shelf life (months)<input name="exp" type="number" min="1" max="120" value="${esc(String(s.exp_months))}"></label></div>
<p class="small">Next lot would look like: <b data-lprev></b></p>
<button class="btn primary sm">Save</button></form>
<div class="gbox" style="margin-top:12px"><h3 class="kick" style="margin-top:0">Product codes</h3>
<p class="muted small">Used by {CODE}. Made for each product the first time it gets a lot. Change any of them.</p>
${codes.length ? codes.map(c => `<div class="lotcode"><span>${esc(rows.find(l => l.product_key === c.product_key)?.product_name || c.product_key)} ${esc(rows.find(l => l.product_key === c.product_key)?.strength || "")}</span><input value="${esc(c.code)}" data-lcode="${esc(c.product_key)}" aria-label="Code for ${esc(c.product_key)}" autocomplete="off"></div>`).join("") : `<p class="muted small" style="margin:0">None yet.</p>`}</div>`;
  }
  function build(fmt, d, seq, digits, code, ven) {
    const [y, m, dd] = d.split("-");
    return fmt.replace(/\{YYYY\}/g, y).replace(/\{YY\}/g, y.slice(2)).replace(/\{MM\}/g, m).replace(/\{DD\}/g, dd).replace(/\{SEQ\}/g, String(seq).padStart(digits, "0"))
      .replace(/\{CODE\}/g, code || "").replace(/\{VEN\}/g, String(ven || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3));
  }
  function preview() {
    const f = host.querySelector("[data-lset]"); if (!f) return;
    const d = today(), mk = d.slice(0, 7), seq = rows.filter(l => l.seq_month === mk).reduce((m, l) => Math.max(m, l.seq || 0), 0) + 1;
    host.querySelector("[data-lprev]").textContent = build(f.format.value || "PP-{YY}{MM}-{SEQ}", d, seq, Math.max(2, Math.min(5, +f.digits.value || 3)), "PP-BPC157-10", "Sophia");
  }

  // edit one lot
  function edit(l) {
    const w = P.sheet(`<form class="osheet" data-lform><div class="oshead"><div><small class="muted">${esc(l.product_name)} ${esc(l.strength || "")}</small><h2 class="serif">${esc(l.lot_number)}</h2></div></div>
<label>Supplier batch / lot #<input name="vendor_batch" value="${esc(l.vendor_batch || "")}" autocomplete="off"></label>
<div class="lot2"><label>Purity % (from COA)<input name="purity" value="${esc(l.purity || "")}" inputmode="decimal" placeholder="99.1"></label>
<label>Vials<input name="qty" type="number" min="0" value="${esc(l.qty ?? "")}" inputmode="numeric"></label></div>
<div class="lot2"><label>Received<input name="received_on" type="date" value="${esc(l.received_on || "")}"></label>
<label>Expires<input name="expires_on" type="date" value="${esc(l.expires_on || "")}"></label></div>
<label>COA link or reference<input name="coa_ref" value="${esc(l.coa_ref || "")}" autocomplete="off"></label>
<label>Status<select name="status">${Object.entries(ST).map(([v, n]) => `<option value="${v}"${l.status === v ? " selected" : ""}>${n}</option>`).join("")}</select></label>
<label>Notes<textarea name="notes" rows="2">${esc(l.notes || "")}</textarea></label>
<div class="obar"><button class="btn primary wide">Save</button><a class="btn ghost wide" href="${esc(labelUrl(l))}">Make labels</a></div>
<p class="muted small">PO ${esc(l.po_number || "none")}${l.vendor_name ? ` · ${esc(l.vendor_name)}` : ""}. The PP number can't be changed, so labels you've printed always match.</p></form>`, l.lot_number);
    w.querySelector("[data-lform]").addEventListener("submit", async e => {
      e.preventDefault(); const f = e.target, v = k => f[k].value.trim() || null;
      const patch = { vendor_batch: v("vendor_batch"), purity: v("purity"), qty: f.qty.value === "" ? null : Math.max(0, parseInt(f.qty.value, 10) || 0), received_on: v("received_on"), expires_on: v("expires_on"), coa_ref: v("coa_ref"), status: f.status.value, notes: v("notes"), updated_at: new Date().toISOString() };
      const { error } = await db().from("ppu_lots").update(patch).eq("id", l.id);
      if (error) return P.toast(error.message);
      Object.assign(l, patch); P.closeSheet(); P.toast("Lot saved"); draw();
    });
  }

  // add a lot by hand
  async function add() {
    const prods = (await P.allProducts().catch(() => [])).filter(p => !p.merch);
    const w = P.sheet(`<form class="osheet" data-laddf><div class="oshead"><div><small class="muted">For stock that didn't come in on a PO</small><h2 class="serif">Add a lot</h2></div></div>
<label>Product<select name="pk" required><option value="">Choose a product…</option>${prods.sort((a, b) => (a.display_name + a.strength).localeCompare(b.display_name + b.strength)).map(p => `<option value="${esc(p.product_key)}">${esc(p.display_name)} ${esc(p.strength || "")}</option>`).join("")}</select></label>
<div class="lot2"><label>Vendor<input name="vendor_name" autocomplete="off"></label><label>PO # (optional)<input name="po_number" autocomplete="off"></label></div>
<div class="lot2"><label>Supplier batch #<input name="vendor_batch" autocomplete="off"></label><label>Vials<input name="qty" type="number" min="0" inputmode="numeric"></label></div>
<div class="lot2"><label>Received<input name="received_on" type="date" value="${today()}"></label><label>Expires (blank = ${esc(String(settings?.exp_months || 24))} months)<input name="expires_on" type="date"></label></div>
<div class="obar"><button class="btn primary wide">Make the lot number</button></div></form>`, "Add a lot");
    w.querySelector("[data-laddf]").addEventListener("submit", async e => {
      e.preventDefault(); const f = e.target; if (!f.pk.value) return P.toast("Choose a product.");
      const { data, error } = await db().rpc("ppu_add_lot", { p: { product_key: f.pk.value, vendor_name: f.vendor_name.value, po_number: f.po_number.value, vendor_batch: f.vendor_batch.value, qty: f.qty.value, received_on: f.received_on.value, expires_on: f.expires_on.value } });
      if (error) return P.toast(error.message);
      rows.unshift(data); P.closeSheet(); P.toast(`${data.lot_number} made`); draw();
    });
  }

  // CSV out
  function csv() {
    const cols = [["lot_number", "Lot"], ["code", "Product code"], ["product_name", "Product"], ["strength", "Strength"], ["po_number", "PO"], ["vendor_name", "Vendor"], ["vendor_batch", "Supplier batch"], ["received_on", "Received"], ["expires_on", "Expires"], ["qty", "Vials"], ["purity", "Purity %"], ["coa_ref", "COA"], ["status", "Status"], ["notes", "Notes"]];
    const qv = v => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const text = [cols.map(c => c[1]).join(",")].concat(rows.slice().reverse().map(l => cols.map(c => qv(c[0] === "status" ? ST[l.status] : l[c[0]])).join(","))).join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv" })), a = document.createElement("a");
    a.href = url; a.download = `patriot-lots-${today()}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 8000);
  }
  // CSV in: the Patriot Label Maker's "Export CSV" (Lot, Product code, Product, Strength, PO, Vendor, Vendor batch, Received, Expires, Vials, Purity %, COA, Status)
  function parseCsv(t) {
    const out = []; let row = [], cur = "", inq = false;
    for (let i = 0; i < t.length; i++) { const ch = t[i];
      if (inq) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else inq = false; } else cur += ch; }
      else if (ch === '"') inq = true; else if (ch === ",") { row.push(cur); cur = ""; } else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; row.push(cur); out.push(row); row = []; cur = ""; } else cur += ch; }
    if (cur || row.length) { row.push(cur); out.push(row); }
    return out.filter(r => r.some(x => x.trim()));
  }
  async function importCsv(file) {
    const grid = parseCsv(await file.text()); if (grid.length < 2) return P.toast("That file has no lots in it.");
    const h = grid[0].map(x => x.trim().toLowerCase()), col = (...names) => h.findIndex(x => names.includes(x));
    const ix = { lot: col("lot", "lot number"), code: col("product code"), name: col("product"), str: col("strength"), po: col("po"), ven: col("vendor"), batch: col("vendor batch", "supplier batch"), rec: col("received"), exp: col("expires"), qty: col("vials"), pur: col("purity %", "purity"), coa: col("coa"), st: col("status") };
    if (ix.lot < 0 || ix.name < 0) return P.toast("That doesn't look like a Label Maker lots file (it needs Lot and Product columns).");
    const prods = await P.allProducts().catch(() => []);
    const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9.]/g, "");
    const dt = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "").trim()) ? String(s).trim() : null;
    const stMap = { active: "active", quarantine: "quarantine", depleted: "depleted", "used up": "depleted" };
    const have = new Set(rows.map(l => l.lot_number.toUpperCase()));
    const ins = grid.slice(1).map(r => {
      const g = i => i < 0 ? "" : String(r[i] ?? "").trim(), name = g(ix.name), str = g(ix.str);
      const p = prods.find(x => norm(x.display_name) === norm(name) && norm(x.strength) === norm(str));
      return { lot_number: g(ix.lot), product_key: p?.product_key || null, product_name: p?.display_name || name, strength: p?.strength || str || null, code: g(ix.code) || null, po_number: g(ix.po) || null, vendor_name: g(ix.ven) || null, vendor_batch: g(ix.batch) || null, received_on: dt(g(ix.rec)), expires_on: dt(g(ix.exp)), qty: /^\d+$/.test(g(ix.qty)) ? +g(ix.qty) : null, purity: g(ix.pur) || null, coa_ref: g(ix.coa) || null, status: stMap[g(ix.st).toLowerCase()] || "active", source: "import" };
    }).filter(l => l.lot_number && l.product_name && !have.has(l.lot_number.toUpperCase()));
    if (!ins.length) return P.toast("Every lot in that file is already here.");
    const { data, error } = await db().from("ppu_lots").insert(ins).select("*");
    if (error) return P.toast(error.message);
    rows = (data || []).concat(rows); P.toast(`Brought over ${data.length} lot${data.length === 1 ? "" : "s"}. Their numbers are unchanged.`); draw();
  }

  async function pane(el) {
    host = el; el.innerHTML = `<p class="muted small">Loading…</p>`;
    if (!el.dataset.lbound) { el.dataset.lbound = "1";
      el.addEventListener("click", async e => {
        const vw = e.target.closest("[data-lview]"); if (vw) { view = vw.dataset.lview; draw(); return; }
        const ed = e.target.closest("[data-ledit]"); if (ed) { const l = rows.find(x => x.id === ed.dataset.ledit); if (l) edit(l); return; }
        const pr = e.target.closest("[data-lprint]"); if (pr) { const l = rows.find(x => x.id === pr.dataset.lprint); if (l) printLabels([[l, 1]], pr); return; }
        if (e.target.closest("[data-lpall]")) return printAll();
        const cp = e.target.closest("[data-lcopy]"); if (cp) { try { await navigator.clipboard.writeText(cp.dataset.lcopy); P.toast("Lot # copied"); } catch { P.toast(cp.dataset.lcopy); } return; }
        if (e.target.closest("[data-ladd]")) return add();
        if (e.target.closest("[data-lcsv]")) return csv();
        if (e.target.closest("[data-limp]")) { const i = document.createElement("input"); i.type = "file"; i.accept = ".csv,text/csv"; i.onchange = () => i.files[0] && importCsv(i.files[0]).catch(err => P.toast(err.message)); i.click(); }
      });
      el.addEventListener("input", e => {
        if (e.target.matches("[data-lq]")) { q = e.target.value; const pos = e.target.selectionStart; draw(); const n = host.querySelector("[data-lq]"); n.focus(); try { n.setSelectionRange(pos, pos); } catch {} }
        if (e.target.closest("[data-lset]")) preview();
      });
      el.addEventListener("change", async e => {
        if (e.target.matches("[data-lshow]")) { show = e.target.value; draw(); }
        const c = e.target.closest("[data-lcode]"); if (c) {
          const v = c.value.trim().toUpperCase(); if (!v) return draw();
          const { error } = await db().from("ppu_lot_codes").update({ code: v, updated_at: new Date().toISOString() }).eq("product_key", c.dataset.lcode);
          if (error) { P.toast(/duplicate|unique/i.test(error.message) ? "Another product already uses that code." : error.message); return draw(); }
          const x = codes.find(k => k.product_key === c.dataset.lcode); if (x) x.code = v; c.value = v; P.toast("Code saved");
        }
      });
      el.addEventListener("submit", async e => {
        if (!e.target.matches("[data-lset]")) return; e.preventDefault(); const f = e.target;
        const patch = { format: f.format.value.trim(), digits: Math.max(2, Math.min(5, parseInt(f.digits.value, 10) || 3)), exp_months: Math.max(1, Math.min(120, parseInt(f.exp.value, 10) || 24)), updated_at: new Date().toISOString() };
        if (!/\{SEQ\}/.test(patch.format)) return P.toast("The format needs {SEQ} so every lot number is different.");
        const { error } = await db().from("ppu_lot_settings").update(patch).eq("id", 1);
        if (error) return P.toast(error.message);
        settings = { ...settings, ...patch }; P.toast("Saved. New lots use this format.");
      }); }
    ready().catch(() => {});
    try { await load(); draw(); } catch (err) { el.innerHTML = `<p class="notice err">${esc(err.message)}</p>`; }
  }

  // right after a receive: show the new PP numbers so the supplier batch can go in and labels can be made
  async function afterReceive(po, lineIds) {
    let lots = [];
    for (let i = 0; i < 4 && !lots.length; i++) { const r = await db().from("ppu_lots").select("*").in("incoming_id", lineIds); lots = r.data || []; if (!lots.length) await new Promise(ok => setTimeout(ok, 500)); }
    if (!lots.length) return;
    ready().catch(() => {});
    const w = P.sheet(`<form class="osheet" data-lnew><div class="oshead"><div><small class="muted">${esc(po)} received</small><h2 class="serif">New lot number${lots.length === 1 ? "" : "s"}</h2></div></div>
<p class="muted small">Type the supplier's batch # from each box or COA (optional, you can add it later under More → Lots &amp; labels).</p>
${lots.map(l => `<div class="lotnew"><div><b class="lotno">${esc(l.lot_number)}</b><small>${esc(l.product_name)} ${esc(l.strength || "")}${l.qty != null ? ` · ${esc(l.qty)} vials` : ""}</small></div>
<input data-nb="${esc(l.id)}" placeholder="Supplier batch #" aria-label="Supplier batch for ${esc(l.lot_number)}" autocomplete="off"><button class="btn ghost sm" type="button" data-nlbl="${esc(l.id)}">Print label</button></div>`).join("")}
<div class="obar"><button class="btn primary wide" type="button" data-nall>Print all ${lots.length} label${lots.length === 1 ? "" : "s"}</button><button class="btn primary wide">Save batch numbers</button><button class="btn ghost wide" type="button" data-nskip>Later</button></div></form>`, "New lots");
    const save = async () => { for (const i of w.querySelectorAll("[data-nb]")) { const v = i.value.trim(); if (v) await db().from("ppu_lots").update({ vendor_batch: v, updated_at: new Date().toISOString() }).eq("id", i.dataset.nb); } };
    w.querySelector("[data-nskip]").onclick = () => P.closeSheet();
    w.querySelectorAll("[data-nlbl]").forEach(b => b.onclick = () => printLabels([[lots.find(l => l.id === b.dataset.nlbl), 1]], b));
    w.querySelector("[data-nall]").onclick = e => printLabels(lots.map(l => [l, 1]), e.currentTarget);
    w.querySelector("[data-lnew]").addEventListener("submit", async e => { e.preventDefault(); await save(); P.closeSheet(); P.toast("Batch numbers saved"); });
  }
  window.PPULotsOwner = { pane, afterReceive };
})();
