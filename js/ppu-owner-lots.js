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

  /* Case labels (Dec 22 2026, js/ppu-case-label.js). Phone: opens print-labels.html, which prints over Bluetooth at 2.2 x 1.2 in; on
     iPhone that page opens in the free Bluefy browser (Safari has no Bluetooth for websites). Computer (Dec 29 2026, Jeff): Chrome and
     Edge print over Bluetooth right from the sheet too. A label printer added to the computer itself has no working driver, so the
     print window sends it pages it can't read and nothing comes out. The print window stays as the second button. */
  const isPhone = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const BF = "ppu_bluefy_ok", bluefyOk = v => { try { if (v) localStorage.setItem(BF, "1"); else if (v === false) localStorage.removeItem(BF); return localStorage.getItem(BF) === "1"; } catch { return false; } };
  function openBluefy(url, onMiss) { // the page goes to the background when Bluefy opens; if it doesn't, Bluefy isn't there
    let left = false; const seen = () => { if (document.hidden) { left = true; bluefyOk(true); } };
    document.addEventListener("visibilitychange", seen);
    setTimeout(() => { document.removeEventListener("visibilitychange", seen); if (!left) { bluefyOk(false); onMiss?.(); } }, 2500);
    location.href = "bluefy://open?url=" + encodeURIComponent(url);
  }
  function setupSheet(url) {
    const w = P.sheet(`<div class="osheet"><h2 class="serif">Print from your iPhone</h2><p class="small">Bluefy is a free app that lets this site talk to your label printer. You only install it once.</p><div class="obar"><a class="btn ghost wide" href="https://apps.apple.com/app/id1492822055" target="_blank" rel="noopener">1. Get Bluefy</a><button class="btn primary wide" type="button" data-lgo>2. Print</button></div></div>`, "Print from your iPhone");
    w.querySelector("[data-lgo]").onclick = () => openBluefy(url, () => P.toast("Bluefy didn't open. Install it, then tap Print."));
  }
  // owner app open in Bluefy: print right from this sheet, no second page
  async function printHere(run, btn) { // run(opt, say) does the printing
    const box = btn.closest(".osheet"); let st = box.querySelector("[data-lst]");
    if (!st) { btn.insertAdjacentHTML("beforebegin", `<p class="status" data-lst role="status"></p><label class="small" data-lall style="display:none"><input type="checkbox"> Show every Bluetooth device</label>`); st = box.querySelector("[data-lst]"); }
    const all = box.querySelector("[data-lall]"), old = btn.textContent; btn.disabled = true;
    try { await run({ all: all.firstElementChild.checked }, t => { st.textContent = t; }); all.style.display = "none"; all.firstElementChild.checked = false; }
    catch (e) { all.style.display = ""; st.textContent = e?.name === "NotFoundError" ? isPhone() ? "No printer picked. Close the label app, turn the printer off and on, then tap Print." : "No printer picked. If yours wasn't listed: close Bluefy and the label app on your phone, remove the printer from this computer's Bluetooth settings, turn it off and on, then tap Print." : e?.message || "Couldn't print. Try again."; }
    btn.disabled = false; btn.textContent = old;
  }
  // straight to the label printer. false = this browser can't (a computer without Bluetooth printing), so use its print window
  async function direct(btn, run, url) {
    if (navigator.bluetooth) {
      if (isPhone() || await navigator.bluetooth.getAvailability?.().catch(() => true) !== false) await printHere(run, btn);
      else P.toast("Bluetooth is off on this computer. Turn it on, then tap Print.");
      return true;
    }
    if (isPhone()) { if (bluefyOk()) openBluefy(url, () => setupSheet(url)); else setupSheet(url); return true; }
    return false;
  }
  window.PPUThermal = { direct };
  async function printLabels(list, btn, win) { // list = [[lot, copies], …]; win = use the computer's print window
    const L = window.PPUCaseLabel; if (!list.length) return P.toast("Pick at least one label."); if (!L) return P.toast("The label tool didn't load. Reload and try again.");
    if (!win && await direct(btn, (opt, say) => L.print(list, { ...L.adjust(), ...opt }, say), L.link(list))) return;
    const old = btn?.textContent; if (btn) { btn.disabled = true; btn.textContent = "Making labels…"; }
    try {
      await L.fonts(); const pages = [];
      for (const [l, n] of list) { const src = L.draw(l).toDataURL("image/png"); for (let i = 0; i < n; i++) pages.push(src); }
      const f = document.createElement("iframe"); f.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0"; f.title = "Labels"; document.body.appendChild(f);
      const d = f.contentDocument; d.open(); d.write(`<!doctype html><title>Case labels</title><style>@page{size:${L.W}in ${L.H}in;margin:0}html,body{margin:0}img{display:block;width:${L.W}in;height:${L.H}in;break-after:page}img:last-child{break-after:auto}</style>${pages.map(s => `<img src="${s}" alt="">`).join("")}`); d.close();
      await Promise.all([...d.images].map(i => i.decode().catch(() => {}))); f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000);
    } catch (e) { P.toast(e?.message || "Couldn't make the labels."); }
    finally { if (btn) { btn.disabled = false; btn.textContent = old; } }
  }
  // pick how many of each, tap a label to edit it. from = these lots only (one PO, one lot); none = choose the PO here
  async function printAll(from, at) { // at = the PO to start on
    const L = window.PPUCaseLabel, act = from || rows.filter(l => l.status === "active"), key = l => l.po_number || "No PO", pos = [...new Set(act.map(key))];
    if (!pos.length) return P.toast("No active lots to print."); if (!L) return P.toast("The label tool didn't load. Reload and try again.");
    await Promise.all([L.fonts(), window.PPUPoName?.load()]); const who = p => window.PPUPoName?.get(p) ? `${p} · ${PPUPoName.get(p)}` : p; let po = pos.includes(at) ? at : pos[0], picked = null; const shown = () => act.filter(l => from || key(l) === po);
    const w = P.sheet(`<div class="osheet"><h2 class="serif">Print case labels</h2>${from ? `<p style="margin:0"><b>${esc(who(po))}</b></p>` : `<label>PO<select data-lpo>${pos.map(p => `<option value="${esc(p)}"${p === po ? " selected" : ""}>${esc(who(p))}</option>`).join("")}</select></label>`}<p class="muted small">Set how many of each. Tap a label to change what it says.</p><button class="btn ghost wide" type="button" data-lpadd style="margin:0 0 10px">+ Add a product</button><div data-lpl></div><div class="obar"><button class="btn primary wide" type="button" data-lpgo>Print</button>${isPhone() ? "" : navigator.bluetooth ? `<button class="btn ghost wide" type="button" data-lpwin>Use the computer's print window</button>` : `<p class="muted small" style="margin:8px 0 0">For the D450 label printer, open this page in Chrome. This browser can't reach it.</p>`}</div></div>`, "Print case labels");
    const go = w.querySelector("[data-lpgo]"), fill = () => { picked = L.rows(w.querySelector("[data-lpl]"), shown().map(l => [l, l._n ?? 1]), n => { go.textContent = `Print ${n} label${n === 1 ? "" : "s"}`; go.disabled = !n; }); };
    const pick = w.querySelector("[data-lpo]"); if (pick) pick.onchange = e => { po = e.target.value; fill(); }; go.onclick = () => printLabels(picked(), go); fill(); const wb = w.querySelector("[data-lpwin]"); if (wb) wb.onclick = () => printLabels(picked(), wb, true);
    w.querySelector("[data-lpadd]").onclick = () => { // the counts and edits made so far come back with the new product
      const keep = shown().map((l, i) => ({ ...l, ...picked.items[i].l, _n: picked.items[i].n })), l0 = keep[0];
      l0.po_number ? addToPo(l0.po_number, l => printAll([l, ...keep]), () => printAll(keep)) : add();
    };
  }

  // "Add a product" on a purchase order
  document.addEventListener("click", e => { const b = e.target.closest("[data-poextra]"); if (!b) return; e.preventDefault(); const po = b.dataset.poextra; addToPo(po, l => printAll([l]), () => window.PSTOps3 ? PSTOps3.poOpen(po) : P.closeSheet()); });
  // "Print case labels" on a purchase order
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-polabels]"); if (!b) return; e.preventDefault(); b.disabled = true;
    const { data, error } = await db().from("ppu_lots").select("*").eq("po_number", b.dataset.polabels).order("lot_number"); b.disabled = false;
    if (error) return P.toast(error.message); if (!data?.length) return P.toast("No lot numbers on this PO yet. Receive it first."); printAll(data);
  });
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
<dl>${l.po_number || l.vendor_name ? `<dt>PO</dt><dd>${l.po_number ? `${esc(l.po_number)}${window.PPUPoName ? PPUPoName.tag(l.po_number) : ""}${l.vendor_name ? " · " : ""}` : ""}${esc(l.vendor_name || "")}</dd>` : ""}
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
      .filter(l => !t || [l.lot_number, l.product_name, l.strength, l.code, l.po_number, window.PPUPoName?.get(l.po_number), l.vendor_name, l.vendor_batch, l.notes].join(" ").toLowerCase().includes(t));
    host.innerHTML = `${seg}<p class="muted small" style="margin:0 0 8px">Receiving a PO line makes its PP lot number. Add the supplier's batch # so you can trace it back, then tap <b>Print case label</b>.</p>
<div class="lotbar"><input type="search" data-lq value="${esc(q)}" placeholder="Search PP #, product, PO, name, vendor, supplier batch" aria-label="Search lots" autocomplete="off">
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

  // something came with a PO that wasn't on it: goes on the PO as received (stock goes up) and gets its lot number (ppu_po_add_received)
  async function addToPo(po, done, back) {
    const prods = (await P.allProducts().catch(() => [])).filter(p => !p.merch);
    const w = P.sheet(`<form class="osheet" data-lpof><div class="oshead"><div><small class="muted">Came with ${esc(po)} but wasn't on it</small><h2 class="serif">Add a product</h2></div></div>
<label>Product<select name="pk"><option value="">Choose a product…</option><option value="+">Not on my website: type the name</option>${prods.sort((a, b) => (a.display_name + a.strength).localeCompare(b.display_name + b.strength)).map(p => `<option value="${esc(p.product_key)}">${esc(p.display_name)} ${esc(p.strength || "")}</option>`).join("")}</select></label>
<div class="lot2" data-lnm style="display:none"><label>Product name<input name="product_name" maxlength="40" autocomplete="off"></label><label>Strength<input name="strength" maxlength="20" autocomplete="off" placeholder="10mg"></label></div>
<div class="lot2"><label>Vials received<input name="qty" type="number" min="1" max="99999" inputmode="numeric" required></label><label>Cost per kit of 10 (blank = none)<input name="kit_cost" inputmode="decimal" autocomplete="off"></label></div>
<label>Supplier batch # (optional)<input name="vendor_batch" maxlength="60" autocomplete="off"></label>
<p class="muted small" data-lpn>This goes on the PO as received, adds the vials to your stock and makes the lot number.</p>
<p class="status" data-lps role="status"></p><div class="obar"><button class="btn primary wide">Add to PO</button><button class="btn ghost wide" type="button" data-lback>Back</button></div></form>`, "Add a product");
    const f = w.querySelector("form"), nm = f.querySelector("[data-lnm]"), st = f.querySelector("[data-lps]"), own = () => f.pk.value === "+"; f.querySelector("[data-lback]").onclick = back;
    f.pk.onchange = () => { nm.style.display = own() ? "" : "none"; f.querySelector("[data-lpn]").textContent = own() ? "This goes on the PO as received and makes the lot number. It isn't on your website, so there's no stock count to add to." : "This goes on the PO as received, adds the vials to your stock and makes the lot number."; if (own()) f.product_name.focus(); };
    f.addEventListener("submit", async e => { e.preventDefault(); const b = f.querySelector(".btn.primary"); if (!f.pk.value) { st.textContent = "Choose a product."; return; } if (own() && !f.product_name.value.trim()) { st.textContent = "Type the product name."; return; }
      b.disabled = true; st.textContent = "Adding…";
      const { data, error } = await db().rpc("ppu_po_add_received", { p: { po, ...(own() ? { product_name: f.product_name.value, strength: f.strength.value } : { product_key: f.pk.value }), qty: f.qty.value.trim(), kit_cost: f.kit_cost.value.replace(/[$,\s]/g, ""), vendor_batch: f.vendor_batch.value } });
      if (error) { st.textContent = error.message; b.disabled = false; return; }
      rows.unshift(data); P.toast(`${data.lot_number} made`); if (host?.isConnected && settings) draw(); done(data);
    });
  }
  // add a lot by hand
  async function add() {
    const prods = (await P.allProducts().catch(() => [])).filter(p => !p.merch);
    const w = P.sheet(`<form class="osheet" data-laddf><div class="oshead"><div><small class="muted">For stock that didn't come in on a PO</small><h2 class="serif">Add a lot</h2></div></div>
<label>Product<select name="pk" required><option value="">Choose a product…</option><option value="+">Not on my website: type the name</option>${prods.sort((a, b) => (a.display_name + a.strength).localeCompare(b.display_name + b.strength)).map(p => `<option value="${esc(p.product_key)}">${esc(p.display_name)} ${esc(p.strength || "")}</option>`).join("")}</select></label>
<div class="lot2" data-lnm hidden style="display:none"><label>Product name<input name="product_name" maxlength="40" autocomplete="off"></label><label>Strength<input name="strength" maxlength="20" autocomplete="off" placeholder="10mg"></label></div>
<div class="lot2"><label>Vendor<input name="vendor_name" autocomplete="off"></label><label>PO # (optional)<input name="po_number" autocomplete="off"></label></div>
<div class="lot2"><label>Supplier batch #<input name="vendor_batch" autocomplete="off"></label><label>Vials<input name="qty" type="number" min="0" inputmode="numeric"></label></div>
<div class="lot2"><label>Received<input name="received_on" type="date" value="${today()}"></label><label>Expires (blank = ${esc(String(settings?.exp_months || 24))} months)<input name="expires_on" type="date"></label></div>
<p class="muted small">This makes a lot number and a label. It doesn't change your stock count.</p>
<div class="obar"><button class="btn primary wide">Make the lot number</button></div></form>`, "Add a lot");
    const lf = w.querySelector("[data-laddf]"), nm = lf.querySelector("[data-lnm]");
    lf.pk.onchange = () => { const own = lf.pk.value === "+"; nm.hidden = !own; nm.style.display = own ? "" : "none"; lf.product_name.required = own; if (own) lf.product_name.focus(); };
    w.querySelector("[data-laddf]").addEventListener("submit", async e => {
      e.preventDefault(); const f = e.target; if (!f.pk.value) return P.toast("Choose a product."); const own = f.pk.value === "+", btn = f.querySelector(".btn.primary"); if (own && !f.product_name.value.trim()) return P.toast("Type the product name."); btn.disabled = true;
      const { data, error } = await db().rpc("ppu_add_lot", { p: { ...(own ? { product_name: f.product_name.value, strength: f.strength.value } : { product_key: f.pk.value }), vendor_name: f.vendor_name.value, po_number: f.po_number.value, vendor_batch: f.vendor_batch.value, qty: f.qty.value, received_on: f.received_on.value, expires_on: f.expires_on.value } });
      btn.disabled = false; if (error) return P.toast(error.message);
      rows.unshift(data); P.toast(`${data.lot_number} made`); if (host?.isConnected && settings) draw(); P.closeSheet();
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
        const pr = e.target.closest("[data-lprint]"); if (pr) { const l = rows.find(x => x.id === pr.dataset.lprint); if (l) printAll([l]); return; }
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
    try { await load(); draw(); } catch (err) { el.innerHTML = `<p class="notice err">${esc(err.message)}</p>`; }
  }

  // right after a receive: show the new PP numbers so the supplier batch can go in and labels can be made
  async function afterReceive(po, lineIds) {
    let lots = [];
    for (let i = 0; i < 4 && !lots.length; i++) { const r = await db().from("ppu_lots").select("*").in("incoming_id", lineIds); lots = r.data || []; if (!lots.length) await new Promise(ok => setTimeout(ok, 500)); }
    if (!lots.length) return;
    const w = P.sheet(`<form class="osheet" data-lnew><div class="oshead"><div><small class="muted">${esc(po)} received</small><h2 class="serif">New lot number${lots.length === 1 ? "" : "s"}</h2></div></div>
<p class="muted small">Type the supplier's batch # from each box or COA (optional, you can add it later under More → Lots &amp; labels).</p>
${lots.map(l => `<div class="lotnew"><div><b class="lotno">${esc(l.lot_number)}</b><small>${esc(l.product_name)} ${esc(l.strength || "")}${l.qty != null ? ` · ${esc(l.qty)} vials` : ""}</small></div>
<input data-nb="${esc(l.id)}" placeholder="Supplier batch #" aria-label="Supplier batch for ${esc(l.lot_number)}" autocomplete="off"><button class="btn ghost sm" type="button" data-nlbl="${esc(l.id)}">Print label</button></div>`).join("")}
<div class="obar"><button class="btn primary wide" type="button" data-nall>Print all ${lots.length} label${lots.length === 1 ? "" : "s"}</button><button class="btn primary wide">Save batch numbers</button><button class="btn ghost wide" type="button" data-nskip>Later</button></div></form>`, "New lots");
    const save = async () => { for (const i of w.querySelectorAll("[data-nb]")) { const v = i.value.trim(); if (v) await db().from("ppu_lots").update({ vendor_batch: v, updated_at: new Date().toISOString() }).eq("id", i.dataset.nb); } };
    w.querySelector("[data-nskip]").onclick = () => P.closeSheet();
    w.querySelectorAll("[data-nlbl]").forEach(b => b.onclick = () => { save(); printAll([lots.find(l => l.id === b.dataset.nlbl)]); }); // save() keeps any batch numbers typed so far
    w.querySelector("[data-nall]").onclick = () => { save(); printAll(lots); };
    w.querySelector("[data-lnew]").addEventListener("submit", async e => { e.preventDefault(); await save(); P.closeSheet(); P.toast("Batch numbers saved"); });
  }
  window.PPULotsOwner = { pane, afterReceive };
})();
