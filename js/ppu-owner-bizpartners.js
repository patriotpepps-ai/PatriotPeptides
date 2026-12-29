/* Patriot Peptides USA · Owner app → More → Business Partners (Dec 21 2026).
   Orders (lock, shipping quote, tracking, edit everything, print / PDF), people, the Sophia Peptides price list, page + email wording.
   Not part of the partner program. Tables: server/sql/99ac_business_partners.sql. Prices here never touch vendor prices or the shop. */
(() => {
  "use strict";
  const P = window.PST; if (!P) return;
  const esc = P.esc, money = P.money, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const ST = { open: ["Open", "pend"], placed: ["Placed with Sophia", "ok"], shipped: ["Shipped", "ok"], cancelled: ["Cancelled", ""] };
  const MS = { pending: ["Waiting for you", "warn"], approved: ["Approved", "ok"], paused: ["Paused", ""] };
  let after = null; // Orders tab: refresh its list once a save goes through
  let host = null, tab = "orders", d = null, q = "", busy = false;
  const rpc = async (fn, args) => { const r = await P.client().rpc(fn, args); if (r.error) throw r.error; return r.data; };
  const load = async () => { d = await rpc("bp_admin"); };
  const kits = o => { const n = o.items.reduce((s, i) => s + i.qty, 0); return `${n} kit${n === 1 ? "" : "s"}`; };
  const opts = (o, sel) => Object.entries(o).map(([k, [t]]) => `<option value="${k}"${k === sel ? " selected" : ""}>${t}</option>`).join("");
  const inp = (name, label, v, extra = "") => `<label>${label}<input name="${name}" value="${esc(v ?? "")}" ${extra}></label>`;
  const area = (name, label, v) => `<label>${label}<textarea name="${name}" rows="3">${esc(v ?? "")}</textarea></label>`;
  const contact = (x, email) => `${inp("name", "Name", x.name, "required")}${email ? inp("email", "Email for this order", x.email, 'type="email" required') : ""}${inp("phone", "Phone", x.phone, 'type="tel" required')}${inp("address1", "Address", x.address1, "required")}${inp("address2", "Apt or suite", x.address2)}${inp("city", "City", x.city, "required")}<div class="lot2"><label>State${P.stateSelect("state", x.state, "required")}</label>${inp("zip", "ZIP", x.zip, "required")}</div>`;
  const vals = f => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, String(v).trim()]));
  const mail = async (action, id) => { const { data, error } = await P.client().functions.invoke("ppu-business-partner-mail", { body: { action, id } }); return !error && !!data?.ok; };

  /* ---------- tabs ---------- */
  function draw() {
    if (!host || !d) return;
    const waiting = d.members.filter(m => m.status === "pending").length, open = d.orders.filter(o => o.status === "open").length;
    const t = (k, l, n) => `<button type="button" role="tab" aria-selected="${tab === k}" class="${tab === k ? "on" : ""}" data-btab="${k}">${l}${n ? ` <i>${n}</i>` : ""}</button>`;
    host.innerHTML = `<style>[data-bizp] .vrow{padding:10px 12px;grid-template-columns:1fr auto auto}[data-bizp] .vrow b{display:inline}</style><div class="oseg four" role="tablist">${t("orders", "Orders", open)}${t("people", "People", waiting)}${t("prices", "Price list")}${t("page", "Page + pay")}</div><div data-bbody></div>`;
    ({ orders, people, prices, page })[tab]($("[data-bbody]", host));
  }
  function orders(b) {
    b.innerHTML = d.orders.map(o => { const [l, c] = ST[o.status]; return `<article class="tcard" data-bo="${esc(o.id)}"><header><div><span class="kick">${esc(o.order_number)} · ${esc(P.fmtDate(o.created_at))}</span><b>${esc(o.name)}</b></div><span class="gchip ${c}">${l}</span></header>
<small class="muted">${kits(o)} · ${money(o.total)}${o.shipping_quote == null ? " before shipping · <b>no shipping quote yet</b>" : ` with ${money(o.shipping_quote)} shipping`}${o.status === "cancelled" ? "" : o.paid > 0 ? (o.due > 0 ? ` · <b>${money(o.due)} still due</b>` : " · paid") : " · <b>not paid</b>"}</small>${PPUTracks.fromGroup(o).map(t => `<small class="muted">Tracking: <a href="${esc(PPUTracks.trackLink(t.n, t.c))}" target="_blank" rel="noopener">${esc(PPUTracks.label([t]))}</a></small>`).join("")}
<div class="tact"><button class="btn primary sm" type="button" data-bedit>Open</button>${o.status === "open" ? `<button class="btn ghost sm" type="button" data-block>Placed with Sophia (lock)</button>` : ""}<button class="btn ghost sm" type="button" data-bprint>Print</button><button class="btn ghost sm" type="button" data-bpdf>PDF</button></div></article>`; }).join("") || `<p class="muted small">No Business Partner orders yet.</p>`;
  }
  function people(b) {
    const link = new URL("business-partners.html", location.href).href;
    b.innerHTML = `<p class="muted small">Send people this link to sign up: <a href="${esc(link)}" target="_blank" rel="noopener">${esc(link)}</a></p><p style="margin:0 0 12px"><a class="btn ghost sm" href="business-partners.html?see=business">See what they see</a></p>${d.members.map(m => { const [l, c] = MS[m.status]; const n = d.orders.filter(o => o.user_id === m.user_id && o.status !== "cancelled").length; return `<article class="tcard" data-bm="${esc(m.user_id)}"><header><div><b>${esc(m.name)}</b></div><span class="gchip ${c}">${l}</span></header><small class="muted">${esc(m.email)} · ${esc(m.phone)} · ${esc(m.city)}, ${esc(m.state)} · ${n} order${n === 1 ? "" : "s"}</small><div class="tact">${m.status === "pending" ? `<button class="btn primary sm" type="button" data-bapprove>Approve</button>` : ""}<button class="btn ghost sm" type="button" data-bmedit>Edit</button><button class="btn ghost sm" type="button" data-bmremove>Remove</button></div></article>`; }).join("") || `<p class="muted small">Nobody has signed up yet.</p>`}`;
  }
  function prices(b) {
    b.innerHTML = `<p class="muted small">What Business Partners see and pay. This list is its own copy: changes here don't touch your vendor prices or the shop. Orders already made keep their prices.</p><div class="pmtop"><input class="psearch" type="search" data-bq value="${esc(q)}" placeholder="Search ${d.products.length} items" aria-label="Search the price list"><button class="btn primary sm" type="button" data-bnew>+ Add</button></div><div data-blist></div>`;
    plist();
  }
  function plist() {
    const t = q.toLowerCase().split(/\s+/).filter(Boolean), r = d.products.filter(p => t.every(w => `${p.name} ${p.strength || ""} ${p.sku || ""}`.toLowerCase().includes(w)));
    $("[data-blist]", host).innerHTML = r.map(p => `<div class="vrow" data-bp-id="${esc(p.id)}"${p.active ? "" : ' style="opacity:.55"'}><div><b>${esc(p.name)}</b> ${esc(p.strength || "")}<br><small class="muted">${esc([p.sku, `kit of ${p.kit_size}`, p.active ? "" : "hidden"].filter(Boolean).join(" · "))}</small></div><input type="number" inputmode="decimal" min="0" step="0.01" value="${Number(p.price).toFixed(2)}" data-bprice aria-label="Price of ${esc(p.name)} ${esc(p.strength || "")}" style="width:96px;min-height:40px;padding:6px 8px;font-size:16px;text-align:right;background:var(--bg);color:var(--ink);border:1px solid var(--line2);border-radius:6px"><button class="btn ghost xs" type="button" data-bpedit>Edit</button></div>`).join("") || `<p class="muted small">Nothing matches.</p>`;
  }
  function page(b) {
    const s = d.settings;
    b.innerHTML = `<form class="osheet" data-bset><h2 class="serif">The page</h2>${inp("page_title", "Title", s.page_title, "required")}${area("page_intro", "Text before they log in", s.page_intro)}${area("list_note", "Note above the price list", s.list_note)}
<label class="toggle"><span>Approve sign-ups automatically<small>When on, anyone who signs up sees your cost right away.</small></span><input type="checkbox" name="auto_approve"${s.auto_approve ? " checked" : ""}></label>
<h2 class="serif">How they pay you</h2><p class="muted small">Shown on each order and in the order email. Leave one blank to hide it. This is separate from the shop's payment settings.</p>${inp("pay_venmo", "Venmo", s.pay_venmo, 'autocapitalize="none"')}${inp("pay_cashapp", "Cash App", s.pay_cashapp, 'autocapitalize="none"')}${inp("pay_crypto", "Crypto wallet address", s.pay_crypto, 'autocapitalize="none" autocomplete="off" spellcheck="false"')}${inp("pay_crypto_coin", "Coin and network for that wallet", s.pay_crypto_coin, 'placeholder="USDT on Ethereum (ERC-20)"')}
<h2 class="serif">Order email</h2><p class="muted small">{order} becomes the order number. Items, total and address are added for you.</p>${inp("email_subject", "Subject", s.email_subject, "required")}${inp("email_headline", "Headline", s.email_headline, "required")}${area("email_message", "Message", s.email_message)}
<button class="btn primary wide">Save</button><p class="status" data-bst role="status"></p></form>`;
    $("[data-bset]", b).addEventListener("submit", e => { e.preventDefault(); const f = e.target; save(f, () => rpc("bp_admin_settings", { p: { ...vals(f), auto_approve: f.auto_approve.checked } }), "Saved"); });
  }
  // one save path: message in the form on trouble, reload + redraw when it worked
  async function save(f, run, ok) {
    if (busy) return false; busy = true; const st = f && $("[data-bst]", f), bs = f ? $$("button", f) : []; bs.forEach(b => b.disabled = true); if (st) { st.className = "status"; st.textContent = "Saving…"; }
    try { await run(); await load(); P.closeSheet(); draw(); after?.(); if (ok) P.toast(ok); return true; }
    catch (e) { const m = /check constraint|invalid input|out of range/i.test(e.message) ? "One of the numbers isn't right. Quantities are 1 to 1000 and prices can't be negative." : e.message || "Couldn't save."; if (st) { st.className = "status bad"; st.textContent = m; } else P.toast(m); return false; }
    finally { busy = false; bs.forEach(b => b.disabled = false); }
  }

  /* ---------- one order ---------- */
  /* ---------- supplier PO for one order (Dec 24 2026, Jeff) ----------
     Saved with the group buy POs (ppu_group_pos), so these kits never touch shelf stock. The number ties it to the order: BP-1002-PO, then BP-1002-PO2. */
  const posFor = async o => { const { data, error } = await P.client().from("ppu_group_pos").select("id,po_number,vendor_name,status,lines,shipping").like("po_number", `${o.order_number}-PO%`).order("created_at"); if (error) throw error; return data || []; };
  // supplier = whoever's list covers the most of the Business Partner price list; costs come from that same list
  const sz = t => String(t || "").toLowerCase().replace(/\s+/g, "");
  async function supplier() {
    const skus = [...new Set(d.products.map(p => p.sku).filter(Boolean))]; if (!skus.length) return { v: null, cost: {} };
    const [c, v] = await Promise.all([P.client().from("pst_vendor_catalog_items").select("vendor_id,vendor_item_number,strength,kit_cost").in("vendor_item_number", skus), P.client().from("vendors").select("id,company_name,is_active")]);
    if (c.error || v.error) throw c.error || v.error;
    const by = {}; (c.data || []).forEach(x => { const m = by[x.vendor_id] ||= {}, k = String(x.vendor_item_number).toUpperCase(), n = x.kit_cost == null ? null : Number(x.kit_cost); m[k] = k in m && m[k] !== n ? null : n; m[`${k}|${sz(x.strength)}`] = n; }); // same item number at two prices: only the size decides
    const cnt = x => Object.keys(by[x.id]).filter(k => !k.includes("|")).length;
    const best = (v.data || []).filter(x => x.is_active !== false && by[x.id]).sort((a, b) => cnt(b) - cnt(a))[0];
    return { v: best || null, cost: best ? by[best.id] : {} };
  }
  async function createPO(o) {
    const have = await posFor(o), { v, cost } = await supplier(), nos = have.map(x => x.po_number); let no = `${o.order_number}-PO`, n = 2; while (nos.includes(no)) no = `${o.order_number}-PO${n++}`;
    const lines = o.items.map(i => ({ sku: i.sku || "", name: i.name, amount: i.strength || "", pack: Number(i.kit_size || 10), kits: Number(i.qty), kit_cost: cost[`${String(i.sku || "").toUpperCase()}|${sz(i.strength)}`] ?? cost[String(i.sku || "").toUpperCase()] ?? null }));
    const u = await P.getUser().catch(() => null);
    const { data, error } = await P.client().from("ppu_group_pos").insert({ po_number: no, vendor_id: v?.id || null, vendor_name: v?.company_name || null, lines, shipping: have.some(x => x.status !== "cancelled") ? 0 : Number(o.shipping_quote || 0) /* on the first PO only */, ordered_at: new Date().toLocaleDateString("en-CA"), created_by: u?.id || null }).select("id,po_number").single();
    if (error) throw new Error(/duplicate|unique/i.test(error.message) ? "That PO was just made. Open the order again to see it." : error.message);
    const miss = lines.filter(l => l.kit_cost == null).length; return { ...data, miss };
  }
  const poKey = l => `${String(l.sku || l.name).toUpperCase()}|${l.amount ?? l.strength ?? ""}`;
  function changed(o, pos) { const m = {}; o.items.forEach(i => { const k = poKey(i); m[k] = (m[k] || 0) + Number(i.qty); }); pos.filter(p => p.status !== "cancelled").forEach(p => (p.lines || []).forEach(l => { const k = poKey(l); m[k] = (m[k] || 0) - Number(l.kits || 0); })); return Object.values(m).some(x => x !== 0); }
  async function drawPO(box, o) {
    try {
      const pos = await posFor(o), live = pos.filter(p => p.status !== "cancelled"), tot = p => (p.lines || []).reduce((s, l) => s + Number(l.kits || 0) * Number(l.kit_cost || 0), 0) + Number(p.shipping || 0);
      box.innerHTML = `<h3 class="kick" style="margin:10px 0 6px">Supplier PO</h3>${pos.map(p => `<button class="btn ghost wide" type="button" data-bpoopen="${esc(p.id)}" style="margin-bottom:8px">Open ${esc(p.po_number)} · ${esc(p.status === "ordered" ? money(tot(p)) : p.status)}</button>`).join("")}${live.length && changed(o, pos) ? `<p class="muted small" style="margin:0 0 8px">This order's items don't match its PO. Open the PO to fix the quantities.</p>` : ""}${o.status === "cancelled" ? (pos.length ? "" : `<p class="muted small" style="margin:0">This order is cancelled.</p>`) : `<button class="btn ${live.length ? "ghost sm" : "primary wide"}" type="button" data-bponew>${live.length ? "Create another PO" : "Create PO"}</button>`}`;
    } catch (e) { box.innerHTML = `<p class="muted small">Couldn't load the PO: ${esc(e.message || e)}</p>`; }
  }

  function orderPatch(o) { return { ...o, seen: o.updated_at }; }
  function editOrder(o) {
    let items = o.items.map(i => ({ ...i }));
    const w = P.sheet(`<form class="osheet" data-bof><h2 class="serif">${esc(o.order_number)}</h2><label>Status<select name="status">${opts(ST, o.status)}</select></label><p class="muted small" style="margin:0">Open: the partner can change it. Any other status locks it.</p>
<div data-bpos></div>
${inp("shipping_quote", "Shipping quote ($)", o.shipping_quote == null ? "" : Number(o.shipping_quote).toFixed(2), 'type="number" inputmode="decimal" min="0" step="0.01" placeholder="Not quoted"')}
${inp("paid", "Paid so far ($)", o.paid > 0 ? Number(o.paid).toFixed(2) : "", 'type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00"')}<p class="muted small" style="margin:0">They can't pay until you enter the shipping (0 is fine). After that, their pay buttons ask for whatever is left.</p>
<div class="gbtrack" data-btrk><h3>Tracking <span>opens the carrier's site</span></h3>${PPUTracks.editorHtml(PPUTracks.fromGroup(o))}${PPUTracks.linksHtml(PPUTracks.fromGroup(o), { box: true })}</div>
${area("message", "Message to the partner (they see this)", o.message)}
<h3 class="kick" style="margin:10px 0 0">Items</h3><div data-bitems></div><label>Add an item<select data-badd><option value="">Pick from the list…</option>${d.products.map(p => `<option value="${esc(p.id)}">${esc(`${p.name} ${p.strength || ""} · ${money(p.price)}`)}</option>`).join("")}</select></label><p style="margin:0" data-bsum></p>
<details><summary>Name, phone and address</summary><div style="display:grid;gap:10px;margin-top:10px">${contact(o, true)}</div></details>${area("notes", "Partner's notes", o.notes)}${area("owner_note", "Private note (only you see this)", o.owner_note)}
<button class="btn primary wide" value="save">Save</button><button class="btn ghost wide" value="mail">Save and email the partner</button><div class="lot2"><button class="btn ghost sm" type="button" data-bdoc="print">Print</button><button class="btn ghost sm" type="button" data-bdoc="pdf">PDF</button></div><p class="status" data-bst role="status"></p></form>`, { label: "Order " + o.order_number });
    const f = $("[data-bof]", w);
    const sum = () => { const sub = items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.unit_price) || 0), 0), sh = f.shipping_quote.value; $("[data-bsum]", f).innerHTML = `Items ${money(sub)} · Shipping ${sh === "" ? "not quoted" : money(sh)} · <b>Total ${money(sub + Number(sh || 0))}</b>`; };
    const rows = () => { $("[data-bitems]", f).innerHTML = items.map((i, n) => `<div style="padding:8px 0;border-bottom:1px solid var(--line)" data-n="${n}"><b>${esc(i.name)} ${esc(i.strength || "")}</b><div style="display:grid;grid-template-columns:1fr 1.4fr auto;gap:8px;align-items:end;margin-top:4px"><label>Kits<input type="number" inputmode="numeric" min="1" max="1000" step="1" required value="${esc(i.qty)}" data-bi="qty"></label><label>Price each kit<input type="number" inputmode="decimal" min="0" step="0.01" required value="${Number(i.unit_price).toFixed(2)}" data-bi="unit_price"></label><button class="gtext danger" type="button" data-brm>Remove</button></div></div>`).join("") || `<p class="muted small">No items.</p>`; sum(); };
    rows(); PPUTracks.bind(f); let dirty = false; const pbox = $("[data-bpos]", f); drawPO(pbox, o);
    f.addEventListener("change", () => { dirty = true; });
    f.addEventListener("input", e => { dirty = true; const k = e.target.dataset.bi; if (k) items[e.target.closest("[data-n]").dataset.n][k] = e.target.value; if (k || e.target.name === "shipping_quote") sum(); });
    f.addEventListener("click", e => { const doc = e.target.closest("[data-bdoc]"); if (doc) return PPUBizDoc[doc.dataset.bdoc](o);
      const po = e.target.closest("[data-bpoopen]"), mk = e.target.closest("[data-bponew]");
      if (po || mk) { if (dirty) return P.toast("Save your changes to this order first."); if (po) return PPUGroupOwner.openPO(po.dataset.bpoopen);
        if (/another/.test(mk.textContent) && !confirm("This order already has a PO. Make a second one with all of its items?")) return;
        mk.disabled = true; mk.textContent = "Creating…"; createPO(o).then(p => { P.toast(p.miss ? `${p.po_number} created. ${p.miss} item${p.miss === 1 ? " needs" : "s need"} a cost.` : `${p.po_number} created`); PPUGroupOwner.openPO(p.id); }).catch(err => { P.toast(err.message || "Couldn't create the PO."); drawPO(pbox, o); }); return; } if (e.target.closest("[data-trkrm]")) dirty = true; if (e.target.closest("[data-brm]")) { dirty = true; items.splice(Number(e.target.closest("[data-n]").dataset.n), 1); rows(); } });
    $("[data-badd]", f).addEventListener("change", e => { const p = d.products.find(x => x.id === e.target.value); e.target.value = ""; if (!p) return; const had = items.find(i => i.product_id === p.id); if (had) had.qty = Number(had.qty) + 1; else items.push({ product_id: p.id, sku: p.sku, name: p.name, strength: p.strength, kit_size: p.kit_size, qty: 1, unit_price: p.price }); rows(); });
    f.addEventListener("submit", async e => {
      e.preventDefault(); const send = e.submitter?.value === "mail", trk = PPUTracks.read(f);
      if (trk.some(t => !PPUTracks.valid(t.n))) return P.toast("That tracking number doesn't look right.");
      const { number: tracking_number, carrier: tracking_carrier } = PPUTracks.pack(trk);
      if (await save(f, () => rpc("bp_admin_order", { p: { ...orderPatch(o), ...vals(f), tracking_number, tracking_carrier, items } }), send ? "" : "Order saved") && send) P.toast(await mail("update", o.id) ? `Saved and emailed ${o.name}` : "Saved, but the email didn't send. Open the order to try again.");
    });
  }
  function editMember(m) {
    const w = P.sheet(`<form class="osheet"><h2 class="serif">${esc(m.name)}</h2><p class="muted small">Logs in with ${esc(m.email)}</p><label>Status<select name="status">${opts(MS, m.status)}</select></label>${contact(m, false)}${area("owner_note", "Private note (only you see this)", m.owner_note)}<button class="btn primary wide">Save</button><p class="status" data-bst role="status"></p><p class="muted small">Address changes here are for new orders. To change an order that's already in, open that order.</p></form>`, { label: "Edit Business Partner" });
    $("form", w).addEventListener("submit", e => { e.preventDefault(); const v = vals(e.target); m.status === "pending" && v.status === "approved" ? approve({ ...m, ...v }, e.target) : save(e.target, () => rpc("bp_admin_member", { p: { ...m, ...v } }), "Saved"); });
  }
  const remove = m => { const n = d.orders.filter(o => o.user_id === m.user_id).length; // no email goes out
    if (confirm(`Remove ${m.name} from Business Partners? They lose the page and come off any lab tests they joined there.${n ? ` Their ${n} order${n === 1 ? " stays" : "s stay"} in your Orders list.` : ""} They aren't emailed.`)) save(null, () => rpc("bp_admin_remove", { p_user: m.user_id }), `${m.name} is removed`); };
  async function approve(m, f = null) { if (await save(f, () => rpc("bp_admin_member", { p: { ...m, status: "approved" } }))) P.toast(window.PPUQuiet && await PPUQuiet.check() ? `${m.name} is approved. No email was sent.` : await mail("approved", m.user_id) ? `${m.name} is approved. We emailed them.` : `${m.name} is approved, but the email didn't send. Let them know.`); }
  function editProduct(p) {
    const w = P.sheet(`<form class="osheet"><h2 class="serif">${p ? "Edit item" : "Add an item"}</h2>${inp("name", "Name", p?.name, "required")}<div class="lot2">${inp("strength", "Strength", p?.strength)}${inp("sku", "Item number", p?.sku)}</div><div class="lot2">${inp("price", "Price per kit ($)", p ? Number(p.price).toFixed(2) : "", 'type="number" inputmode="decimal" min="0" step="0.01" required')}${inp("kit_size", "Vials in a kit", p?.kit_size ?? 10, 'type="number" inputmode="numeric" min="1" step="1" required')}</div>
<label class="toggle"><span>Show on the list</span><input type="checkbox" name="active"${!p || p.active ? " checked" : ""}></label><button class="btn primary wide">Save</button>${p ? `<button class="gtext danger" type="button" data-bdel>Delete item</button>` : ""}<p class="status" data-bst role="status"></p></form>`, { label: "Item" });
    const f = $("form", w);
    f.addEventListener("submit", e => { e.preventDefault(); save(f, () => rpc("bp_admin_product", { p: { ...vals(f), id: p?.id || "", active: f.active.checked } }), "Item saved"); });
    $("[data-bdel]", f)?.addEventListener("click", () => { if (confirm(`Delete ${p.name} ${p.strength || ""}? Orders that already have it keep it.`)) save(f, () => rpc("bp_admin_product", { p: { id: p.id, delete: true } }), "Item deleted"); });
  }

  function click(e) {
    const hit = s => e.target.closest(s), t = hit("[data-btab]"); if (t) { tab = t.dataset.btab; return draw(); }
    const o = d?.orders.find(x => x.id === hit("[data-bo]")?.dataset.bo), m = d?.members.find(x => x.user_id === hit("[data-bm]")?.dataset.bm);
    if (hit("[data-bnew]")) return editProduct(null);
    if (hit("[data-bpedit]")) return editProduct(d.products.find(p => p.id === hit("[data-bp-id]").dataset.bpId));
    if (m && hit("[data-bapprove]")) return approve(m);
    if (m && hit("[data-bmedit]")) return editMember(m);
    if (m && hit("[data-bmremove]")) return remove(m);
    if (!o) return;
    if (hit("[data-bedit]")) return editOrder(o);
    if (hit("[data-bprint]")) return PPUBizDoc.print(o);
    if (hit("[data-bpdf]")) return PPUBizDoc.pdf(o);
    if (hit("[data-block]") && confirm(`Lock ${o.order_number}? Do this once you've placed it with Sophia. ${o.name} won't be able to change it.`)) save(null, () => rpc("bp_admin_order", { p: { ...orderPatch(o), status: "placed" } }), "Order locked");
  }
  async function change(e) {
    const i = e.target.closest("[data-bprice]"); if (!i) return; const p = d.products.find(x => x.id === i.closest("[data-bp-id]").dataset.bpId), v = Number(i.value);
    if (i.value === "" || !(v >= 0)) { i.value = Number(p.price).toFixed(2); return P.toast("Type a price."); }
    try { await rpc("bp_admin_product", { p: { ...p, price: v } }); p.price = P.round(v); P.toast(`${p.name} ${p.strength || ""}: ${money(v)}`); } catch (err) { P.toast(err.message || "Couldn't save."); }
    i.value = Number(p.price).toFixed(2);
  }
  async function pane(el) {
    host = el; el.onclick = click; el.onchange = change; el.oninput = e => { if (e.target.matches("[data-bq]")) { q = e.target.value.trim(); plist(); } };
    el.innerHTML = `<p class="muted small">Loading…</p>`;
    try { await load(); draw(); } catch (err) { el.innerHTML = `<p class="notice err">${esc(/schema cache|does not exist|Could not find/i.test(err.message) ? "Business Partners isn't switched on yet." : err.message)}</p>`; }
  }
  // Dec 24 2026 (Jeff): these orders also show in the owner app's Orders tab (pst-owner.js)
  const stage = o => o.status === "cancelled" ? ["Cancelled", "bad"] : o.status === "shipped" ? (o.due > 0 ? ["Shipped, not paid", "pend"] : ["Shipped", "ship"]) : o.paid > 0 && !(o.due > 0) ? ["Paid", "ok"] : o.paid > 0 ? ["Part paid", "pend"] : ["Awaiting payment", "pend"];
  const list = async () => { await load(); return d.orders; };
  async function open(id, done) { await load(); const o = d.orders.find(x => x.id === id); if (!o) throw new Error("That order isn't there anymore."); after = done || null; editOrder(o); }
  async function openNo(no) { await load(); const o = d.orders.find(x => x.order_number === no); if (!o) return P.toast("That order isn't there anymore."); editOrder(o); }
  const findNo = async no => { await load(); return d.orders.find(x => x.order_number === no) || null; }; // the partner's details for the PO printout
  // Dec 29 2026 (Jeff): a group PO named for a Business Partner prints their details. Only an exact full name, or a first name just one approved partner has; anyone else prints as the name alone
  const findName = n => { const k = v => String(v || "").trim().toLowerCase().replace(/\s+/g, " "), q = k(n), all = (d?.members || []).filter(m => m.status === "approved"); if (!q) return null;
    const full = all.filter(m => k(m.name) === q), hit = full.length ? full : all.filter(m => k(m.name).split(" ")[0] === q); return hit.length === 1 ? hit[0] : null; };
  window.PPUBizPartnersOwner = { openNo, findNo, findName, ready: load, pane, orders: list, open, stage };
})();
