/* Patriot Peptides USA · Owner app → Custom order (v1, Dec 24 2026, Jeff).
   Pick products from the shop or any supplier's list, or type an item. Every name, quantity, price, the shipping and the discount are
   Jeff's to type, and all of it can be edited until the order ships. "Save and send for payment" previews the email, which lists every
   payment method that is switched on. Supplier names and costs show only here: they live in ppu_custom_order_lines (owner only).
   Saved by ppu_save_custom_order (server/sql/99ar_custom_orders.sql). Shop items come off stock; supplier and typed items don't. */
(() => {
  "use strict";
  const P = window.PST, { esc, money } = P, db = () => P.client();
  const r2 = n => Math.round(Number(n || 0) * 100) / 100;
  const bacName = s => /\bbac(teriostatic)?\.?\s*water\b/i.test(s) ? "PP-BAC-W" : s;
  let shop = null, vendors = null, people = null; const lists = {};

  async function base() {
    const [c, i, v, a, b] = await Promise.all([
      db().from("product_catalog").select("product_key,display_name,strength,price,sale_enabled,sale_price,is_active").order("display_name"),
      db().from("product_inventory").select("product_key,current_inventory"),
      db().from("vendors").select("id,company_name,is_active").order("company_name"),
      db().from("customer_profiles").select("user_id,first_name,last_name,email,phone,shipping_address,shipping_city,shipping_state,shipping_zip").order("first_name"),
      db().from("manual_customers").select("id,first_name,last_name,email,phone,shipping_address,shipping_city,shipping_state,shipping_zip").order("first_name")]);
    const err = c.error || i.error || v.error; if (err) throw err;
    const st = Object.fromEntries((i.data || []).map(x => [x.product_key, Number(x.current_inventory || 0)]));
    shop = (c.data || []).filter(p => p.product_key in st).map(p => ({ id: p.product_key, name: p.display_name || p.product_key, strength: p.strength || "", price: P.unitPrice(p), stock: st[p.product_key], active: p.is_active !== false, stock_key: p.product_key })).sort(byName);
    vendors = (v.data || []).filter(x => x.is_active !== false);
    people = [...(a.data || []), ...(b.data || [])].map(x => ({ ...x, name: [x.first_name, x.last_name].filter(Boolean).join(" ") || x.email || "Customer" })).sort((x, y) => x.name.localeCompare(y.name));
  }
  const byName = (x, y) => `${x.name} ${x.strength}`.localeCompare(`${y.name} ${y.strength}`, undefined, { numeric: true, sensitivity: "base" });
  async function vendorList(id) {
    if (lists[id]) return lists[id];
    const { data, error } = await db().from("pst_vendor_catalog_items").select("id,product_key,product_name,strength,vendor_item_number,kit_cost,kit_size").eq("vendor_id", id).order("product_name").range(0, 999); if (error) throw error;
    const mine = Object.fromEntries(shop.map(s => [s.id, s]));
    return lists[id] = (data || []).map(x => { const m = mine[x.product_key], n = Number(x.kit_size || 10), size = String(x.strength || "").replace(/\s*(\/\s*vial)?\s*[*x×]\s*\d+\s*vials?\s*$/i, "").trim();
      return { id: x.id, name: m ? m.name : bacName(x.product_name || "Item"), theirs: bacName(x.product_name || ""), strength: [m?.strength || size, n > 1 ? `kit of ${n}` : ""].filter(Boolean).join(" · "), cost: x.kit_cost == null ? null : Number(x.kit_cost), sku: x.vendor_item_number || "", vendor_id: id }; }).sort(byName);
  }

  // draft = an emailed order to start from (ppu-owner-intake.js): { email, name, lines, unread }
  // o = an existing custom order to edit; done({ id, send }) runs after saving
  async function open(o, done, draft) {
    P.toast("Opening…");
    let lines = [];
    try {
      await base();
      if (o) {
        const [i, c] = await Promise.all([db().from("order_items").select("*").eq("order_id", o.id).order("created_at"), db().from("ppu_custom_order_lines").select("*").eq("order_id", o.id)]);
        if (i.error || c.error) throw i.error || c.error;
        const by = Object.fromEntries((c.data || []).map(x => [x.order_item_id, x]));
        lines = (i.data || []).map(x => { const m = by[x.id] || {}; return { id: x.id, name: x.product_name || "", strength: x.product_strength || "", qty: Number(x.quantity || 1), price: Number(x.unit_price || 0).toFixed(2), stock_key: m.stock_key || null, vendor_id: m.vendor_id || null, vendor_name: m.vendor_name || "", sku: m.vendor_item_number || "", cost: m.unit_cost == null ? null : Number(m.unit_cost) }; });
      }
    } catch (e) { P.toast("Couldn't open the custom order: " + (e.message || e)); return; }
    if (draft) lines = draft.lines.map(l => ({ name: l.name, strength: l.strength, qty: l.qty, price: l.price, note: l.note, stock_key: null, vendor_id: null, vendor_name: "", sku: "", cost: null }));
    const hand = o ? /local pickup/i.test(o.customer_notes || "") : false, v = k => esc(o ? o[k] ?? "" : ""), paid = o && String(o.payment_status || "").toLowerCase() === "paid";
    const w = P.sheet(`<form class="osheet" data-cof novalidate><h2 class="serif">${o ? `Edit ${esc(o.order_number || "order")}` : "Custom order"}</h2>
${paid ? `<p class="notice">This order is already marked paid. Changing it won't charge or refund anyone.</p>` : ""}
${draft ? `<p class="notice">From an emailed order. Check it over. Nothing is ordered or sent until you save.${draft.unread.length ? ` <b>Not matched to a product:</b> ${draft.unread.map(esc).join(" · ")}` : ""}</p>` : ""}
<p class="kick" style="margin:6px 0 0">Who it's for</p>
<label>Choose a customer<select data-copick><option value="">Someone new (type below)</option>${people.map((x, k) => `<option value="${k}">${esc(x.name)}${x.email ? ` · ${esc(x.email)}` : ""}</option>`).join("")}</select></label>
<label>Name<input name="name" maxlength="120" autocomplete="off" autocapitalize="words" value="${v("shipping_name")}"></label>
<label>Email (the payment email goes here)<input name="email" type="email" inputmode="email" autocapitalize="none" autocomplete="off" value="${v("customer_email")}"></label>
<label>Phone (optional)<input name="phone" type="tel" inputmode="tel" autocomplete="off" value="${v("shipping_phone")}"></label>
<p class="kick" style="margin:14px 0 0">Items</p><div data-colines></div>
<div class="mkcard" style="display:grid;gap:10px"><b>Add an item</b>
<label>Supplier<select data-covendor><option value="">My shop products (my stock)</option>${vendors.map(x => `<option value="${x.id}">${esc(x.company_name)}</option>`).join("")}</select></label>
<label>Narrow the list (optional)<input type="search" data-cofind autocomplete="off" placeholder="TZ, 10mg, NAD"></label>
<label>Product<select data-coprod></select></label>
<button type="button" class="linkish" data-coown>Type my own item instead</button></div>
<p class="kick" style="margin:14px 0 0">Delivery</p>
<div class="chips"><label class="chip"><input type="radio" name="dl" value="ship"${hand ? "" : " checked"}><span>Ship</span></label><label class="chip"><input type="radio" name="dl" value="hand"${hand ? " checked" : ""}><span>Hand deliver</span></label></div>
<div data-coship style="display:grid;gap:10px"><label>Shipping cost ($)<input name="shipping" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Type 0 for free" value="${o && !hand ? Number(o.shipping || 0).toFixed(2) : ""}"></label>
<label>Street address<input name="address1" autocomplete="off" value="${v("shipping_address_line1")}"></label><label>Apt or unit (optional)<input name="address2" autocomplete="off" value="${v("shipping_address_line2")}"></label>
<div class="pm2"><label>City<input name="city" autocomplete="off" value="${v("shipping_city")}"></label><label>State${P.stateSelect("state", o?.shipping_state || "")}</label></div><label>ZIP<input name="zip" inputmode="numeric" maxlength="10" autocomplete="off" value="${v("shipping_zip")}"></label></div>
<label>Discount ($, optional)<input name="discount" type="number" min="0" step="0.01" inputmode="decimal" value="${o && Number(o.discount_amount) ? Number(o.discount_amount).toFixed(2) : ""}"></label>
<label>Message to the customer (optional, goes in the email)<textarea name="message" rows="3" maxlength="1000">${v("custom_message")}</textarea></label>
<div class="ntot" data-cotot></div><p class="status" data-cos role="status"></p>
<div class="obar"><button class="btn primary wide" type="button" data-cosave="send">Save and send for payment</button><button class="btn ghost wide" type="button" data-cosave="keep">${o ? "Save changes" : "Save, send later"}</button></div>
<p class="muted small" style="margin:0">You see the email before it goes out.</p></form>`, { label: o ? "Edit custom order" : "Custom order" });
    w.classList.add("full");
    const f = w.querySelector("[data-cof]"), q = s => f.querySelector(s), fe = f.elements, ven = q("[data-covendor]"), prod = q("[data-coprod]"), find = q("[data-cofind]"), st = q("[data-cos]");
    f.addEventListener("submit", e => e.preventDefault());
    const say = (t, bad) => { st.textContent = t; st.className = "status" + (bad ? " bad" : ""); };
    const isHand = () => q("[name=dl]:checked").value === "hand";
    const src = l => l.stock_key ? "From my stock" : l.vendor_name ? `From ${l.vendor_name}${l.sku ? ` (${l.sku})` : ""}${l.cost != null ? ` · costs you ${money(l.cost)} each` : ""}` : draft ? "From the email" : "Typed in";
    const lineTotal = l => String(l.price).trim() === "" ? "" : money(r2(Number(l.price) * l.qty));
    const totals = () => {
      const sub = r2(lines.reduce((n, l) => n + r2(Number(l.price || 0) * l.qty), 0)), typed = fe.shipping.value !== "", ship = isHand() ? 0 : r2(fe.shipping.value), disc = r2(fe.discount.value), cost = r2(lines.reduce((n, l) => n + (l.cost != null ? l.cost * l.qty : 0), 0));
      q("[data-coship]").style.display = isHand() ? "none" : "grid";
      q("[data-cotot]").innerHTML = lines.length ? `<div><span>Items</span><b>${money(sub)}</b></div>${disc ? `<div><span>Discount</span><b>−${money(disc)}</b></div>` : ""}<div><span>${isHand() ? "Hand delivered" : "Shipping"}</span><b>${isHand() ? "Free" : !typed ? "Not typed yet" : ship ? money(ship) : "Free"}</b></div><div class="big"><span>Total</span><b>${money(sub - disc + ship)}</b></div>${cost ? `<small class="muted">Supplier cost ${money(cost)}. Only you see this.</small>` : ""}` : "";
    };
    const draw = () => {
      q("[data-colines]").innerHTML = lines.map((l, k) => `<div class="edrow"><small class="muted">${esc(src(l))}</small>${l.note ? `<small style="color:#E5384F"><b>Check:</b> ${esc(l.note)}</small>` : ""}<div class="pm2"><label>Item<input data-cf="name" data-k="${k}" maxlength="200" value="${esc(l.name)}"></label><label>Size<input data-cf="strength" data-k="${k}" maxlength="100" value="${esc(l.strength)}"></label></div>
<div class="pm2"><label>Quantity<input data-cf="qty" data-k="${k}" type="number" min="1" step="1" inputmode="numeric" value="${l.qty}"></label><label>Price each ($)<input data-cf="price" data-k="${k}" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Your price" value="${esc(l.price)}"></label></div>
<div class="edctl" style="justify-content:space-between"><b data-coline="${k}">${lineTotal(l)}</b><button type="button" class="linkish" data-codel="${k}">Remove</button></div></div>`).join("") || `<p class="muted small">No items yet. Pick a supplier and product below.</p>`;
      totals();
    };
    let cur = [], tick = 0;
    const fill = async () => {
      const t = ++tick, id = ven.value; prod.disabled = true; prod.innerHTML = `<option value="">Loading…</option>`;
      try {
        const all = id ? await vendorList(id) : shop; if (t !== tick) return;
        const words = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        cur = all.filter(x => { const h = `${x.name} ${x.theirs || ""} ${x.strength} ${x.sku || ""}`.toLowerCase(); return words.every(y => h.includes(y)); });
        const opt = x => `<option value="${esc(x.id)}">${esc(x.name)}${x.theirs && x.theirs.toLowerCase() !== x.name.toLowerCase() ? ` (${esc(x.theirs)})` : ""} ${esc(x.strength)}${id ? (x.cost != null ? ` · cost ${money(x.cost)}` : "") : ` · ${money(x.price)} · ${x.stock} in stock`}</option>`;
        const on = cur.filter(x => x.active !== false), off = cur.filter(x => x.active === false);
        prod.innerHTML = `<option value="">${cur.length ? `Choose a product (${cur.length})` : "Nothing matches"}</option>` + (id ? cur.map(opt).join("") : (on.length ? `<optgroup label="In your shop">${on.map(opt).join("")}</optgroup>` : "") + (off.length ? `<optgroup label="Hidden from your shop">${off.map(opt).join("")}</optgroup>` : ""));
        prod.disabled = !cur.length;
      } catch (e) { if (t === tick) { prod.innerHTML = `<option value="">Couldn't load the list</option>`; say(e.message || String(e), true); } }
    };
    const added = () => { draw(); const k = lines.length - 1, i = f.querySelector(`[data-cf=${lines[k].name ? "price" : "name"}][data-k="${k}"]`); i?.scrollIntoView({ block: "center" }); i?.focus(); };
    ven.addEventListener("change", () => { find.value = ""; fill(); });
    find.addEventListener("input", fill);
    prod.addEventListener("change", () => {
      const x = cur.find(y => String(y.id) === prod.value); if (!x) return; prod.value = "";
      lines.push(x.stock_key ? { name: x.name, strength: x.strength, qty: 1, price: Number(x.price || 0).toFixed(2), stock_key: x.stock_key, vendor_id: null, vendor_name: "", sku: "", cost: null }
        : { name: x.name, strength: x.strength, qty: 1, price: "", stock_key: null, vendor_id: x.vendor_id, vendor_name: vendors.find(y => y.id === x.vendor_id)?.company_name || "Supplier", sku: x.sku, cost: x.cost });
      added();
    });
    q("[data-copick]").addEventListener("change", e => {
      const x = e.target.value === "" ? null : people[e.target.value]; if (!x) return;
      fe.name.value = x.name; fe.email.value = x.email || ""; fe.phone.value = x.phone || ""; fe.address1.value = x.shipping_address || ""; fe.address2.value = ""; fe.city.value = x.shipping_city || ""; fe.zip.value = x.shipping_zip || "";
      const t = document.createElement("div"); t.innerHTML = P.stateSelect("state", x.shipping_state || ""); fe.state.value = t.querySelector("select").value;
    });
    f.addEventListener("input", e => {
      say("");
      const c = e.target.closest("[data-cf]");
      if (c) { const l = lines[+c.dataset.k]; l[c.dataset.cf] = c.dataset.cf === "qty" ? Number(c.value || 0) : c.value; const b = f.querySelector(`[data-coline="${c.dataset.k}"]`); if (b) b.textContent = lineTotal(l); }
      totals();
    });
    f.addEventListener("click", async e => {
      const d = e.target.closest("[data-codel]"); if (d) { lines.splice(+d.dataset.codel, 1); draw(); return; }
      if (e.target.closest("[data-coown]")) { lines.push({ name: "", strength: "", qty: 1, price: "", stock_key: null, vendor_id: null, vendor_name: "", sku: "", cost: null }); added(); return; }
      const s = e.target.closest("[data-cosave]"); if (!s) return;
      const send = s.dataset.cosave === "send", val = k => String(fe[k]?.value || "").trim(), who = l => l.name || "the item you typed";
      if (!val("name")) return say("Type who the order is for.", true);
      if (send && !val("email")) return say("Add their email so the payment email has somewhere to go.", true);
      if (!lines.length) return say("Add at least one item.", true);
      const np = lines.find(l => String(l.price).trim() === "" || !(Number(l.price) >= 0)); if (np) return say(`Type a price for ${who(np)}.`, true);
      const nq = lines.find(l => !Number.isInteger(l.qty) || l.qty < 1); if (nq) return say(`Check the quantity for ${who(nq)}.`, true);
      if (!isHand() && val("shipping") === "") return say("Type the shipping cost (0 for free).", true);
      const bs = [...f.querySelectorAll("[data-cosave]")], was = s.textContent; bs.forEach(b => { b.disabled = true; }); s.textContent = "Saving…"; say("");
      const { data, error } = await db().rpc("ppu_save_custom_order", { p: { id: o?.id || null, name: val("name"), email: val("email"), phone: val("phone"), address1: val("address1"), address2: val("address2"), city: val("city"), state: val("state"), zip: val("zip"),
        delivery: isHand() ? "hand" : "ship", shipping: isHand() ? 0 : Number(val("shipping")), discount: Number(val("discount") || 0), message: val("message"),
        lines: lines.map(l => ({ id: l.id || null, name: l.name, strength: l.strength, quantity: l.qty, unit_price: Number(l.price), stock_key: l.stock_key, vendor_id: l.vendor_id, vendor_item_number: l.sku, unit_cost: l.cost })) } });
      if (error) { say(error.message || "Couldn't save the order.", true); bs.forEach(b => { b.disabled = false; }); s.textContent = was; return; }
      P.closeSheet(); P.toast(`${data.order_number} saved · ${money(data.total)}`);
      if (done) done({ id: data.id, send, total: data.total, created: data.created });
    });
    if (draft) { // pick the sender when that email is a customer, otherwise fill in what we know
      const k = people.findIndex(x => String(x.email || "").toLowerCase() === draft.email), sel = q("[data-copick]");
      if (k >= 0) { sel.value = String(k); sel.dispatchEvent(new Event("change")); } else { fe.name.value = draft.name || ""; fe.email.value = draft.email || ""; }
    }
    draw(); fill();
  }
  // the order screen: where each item comes from (owner only)
  async function sources(id) {
    const { data } = await db().from("ppu_custom_order_lines").select("order_item_id,stock_key,vendor_name,vendor_item_number").eq("order_id", id);
    return Object.fromEntries((data || []).map(x => [x.order_item_id, x.stock_key ? "Your stock" : x.vendor_name ? `Order from ${x.vendor_name}${x.vendor_item_number ? ` (${x.vendor_item_number})` : ""}` : "Typed in"]));
  }
  window.PPUCustomOrder = { open, sources };
})();
