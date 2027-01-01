/* Patriot Peptides USA · Owner app → More → Partner program → Group orders (v119, Nov 19 2026).
   Jeff opens a group order for a date with a cutoff (1/2/3/5/7 days before, or a set date and time). Partners and Vendors get an
   email (ppu-group-mail announce) and/or a WhatsApp link, add kits from their own price sheet until the cutoff (vendor.html?group=ID),
   get a reminder about a day before (hourly cron), and Jeff watches the totals here. Submit turns each partner's part into a normal
   partner order awaiting payment (ppu_group_submit) and emails each one their total and how to pay (ppu-group-mail placed).
   The combined supplier PO is saved as a group buy PO (ppu_group_pos, v3) apart from the store's POs, so partner kits never touch shelf stock, reorder suggestions or costs.
   Prices: owners see every tier here; partners only ever see their own lines at their own tier (server functions). */
(() => {
  const P = window.PST, esc = P.esc, money = P.money, $ = (s, r = document) => r.querySelector(s);
  const db = () => P.client(), TZ = "America/Los_Angeles";
  const LINK = id => new URL(`vendor.html?group=${id}`, location.href).href; // staging links to staging
  let host = null, groups = [], partners = [], vendors = [], cur = null, board = null, stats = {};

  const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const when = t => new Date(t).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ });
  const gName = g => g.title ? `${g.title} · ${day(g.order_date)}` : `Group order · ${day(g.order_date)}`;
  const kits = n => `${n} kit${n === 1 ? "" : "s"}`;
  const packOf = x => Number(x?.pack ?? 10) || 10, units = (x, n) => packOf(x) <= 1 ? `${n} each` : kits(n); // pens/cartridges sell each (v5)
  // Pacific wall-clock date + time → ISO, whatever time zone this phone is in
  function ptISO(date, time) {
    const [y, m, d] = date.split("-").map(Number), [h, mi] = (time || "17:00").split(":").map(Number), want = Date.UTC(y, m - 1, d, h, mi);
    let t = want; for (let i = 0; i < 3; i++) { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(t)).map(x => [x.type, x.value]));
      const seen = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute); t += want - seen; }
    return new Date(t).toISOString();
  }
  const ptParts = iso => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso)).map(x => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; };
  const addDays = (date, n) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const waNum = ph => { let d = String(ph || "").replace(/\D/g, ""); if (d.length === 10) d = "1" + d; return d.length >= 11 ? d : ""; };
  const groupMsg = g => `Patriot Peptides group order for ${day(g.order_date)}${g.title ? ` (${g.title})` : ""}. Add your kits by ${when(g.cutoff_at)} Pacific. Nothing is charged until the order is placed.\n${LINK(g.id)}`;
  const hush = async () => window.PPUQuiet ? PPUQuiet.check() : false; // Quiet changes: nothing goes out by itself
  const callMail = async (action, group_id, more = {}) => { const { data, error } = await db().functions.invoke("ppu-group-mail", { body: { action, group_id, ...more } }); if (error || data?.ok === false) throw new Error(data?.error || error?.message || "Email failed"); return data.sent || []; };
  const T = window.PPUTracks, tracksOf = g => T ? T.fromGroup(g) : (g?.tracking_number ? [{ c: g.tracking_carrier || "", n: g.tracking_number }] : []);
  const poTracks = po => T ? T.fromPO(po) : (po?.tracking || po?.tracking_number ? [{ c: po.carrier || po.tracking_carrier || "", n: po.tracking || po.tracking_number }] : []);
  const trackLabel = (raw, car) => T ? T.display(raw, car) : String(raw || "");
  const groupPos = () => board?.pos || (board?.po ? [board.po] : []);
  const storePos = () => board?.storePos || [];
  const linkedPoCount = () => groupPos().length + storePos().length;
  const syncsTogether = () => T ? T.syncsTogether(groupPos(), storePos()) : linkedPoCount() === 1;
  const poStore = list => T ? T.store(list) : { tracking: list[0]?.n || null, carrier: list[0]?.c || null, packed: { packed: list[0]?.n || null, carrier: list[0]?.c || null, number: list[0]?.n || null } };
  const missingMulti = err => /unique|duplicate|ppu_group_pos_group/i.test(String(err?.message || err || ""));

  async function pane(el) {
    host = el; el.innerHTML = `<p class="muted small">Loading…</p>`;
    try { await loadList(); } catch (err) { el.innerHTML = `<p class="notice err">${esc(err.message)}</p>`; return; }
    cur ? openBoard(cur) : drawList();
  }
  async function loadList() {
    const [g, p, v] = await Promise.all([db().from("ppu_group_orders").select("*").order("order_date", { ascending: false }).limit(30),
      db().from("ppu_partners").select("id,name,email,company,phone,tier,status,user_id").in("tier", [2, 3, 4]).order("name"),
      db().from("vendors").select("id,company_name").order("company_name")]);
    const err = g.error || p.error; if (err) throw err;
    groups = g.data || []; partners = p.data || []; vendors = v.data || [];
    const st = await db().rpc("ppu_partner_stats"); stats = Object.fromEntries((st.data || []).map(x => [x.partner_id, x]));
  }
  const isClosed = g => !!g.closed_at; // Dec 29 2026 (Jeff): finished group orders are closed out by hand (99bb)
  const statusChip = g => isClosed(g) ? `<span class="gchip">Closed</span>` : g.status === "submitted" ? `<span class="gchip ok">Placed</span>` : g.status === "cancelled" ? `<span class="gchip">Cancelled</span>` : new Date(g.cutoff_at) <= new Date() ? `<span class="gchip warn">Cutoff passed · ready to place</span>` : `<span class="gchip pend">Open</span>`;
  function drawList() {
    cur = null;
    const live = groups.filter(g => !isClosed(g) && g.status !== "cancelled"), gone = groups.filter(g => !live.includes(g));
    const card = g => `<button type="button" class="gcard${g.status === "submitted" && !isClosed(g) ? " placed" : g.status === "cancelled" || isClosed(g) ? " closed" : ""}" data-gboard="${esc(g.id)}" style="text-align:left;width:100%;color:inherit;font:inherit"><div><span class="kick">${day(g.order_date)}</span><b>${esc(g.title || "Group order")}</b><small>Cutoff ${esc(when(g.cutoff_at))}</small></div>${statusChip(g)}</button>`;
    host.innerHTML = `<div class="pmtop"><p class="muted small" style="margin:0;flex:1">Open a group order for a date. Partners and Vendors add kits from their own price sheet until your cutoff; you place it once and everyone gets a payment email.</p><button class="btn primary sm" type="button" data-gnew>+ New group order</button></div>
${groups.length ? `${live.length ? `<div class="gbox">${live.map(card).join("")}</div>` : `<div class="nalbox"><p class="muted small" style="margin:0">Nothing active right now.</p></div>`}${gone.length ? `<details class="gbmore" data-gclosed style="margin-top:14px"><summary>Closed (${gone.length})</summary><div class="gbox" style="margin-top:10px">${gone.map(card).join("")}</div></details>` : ""}`
  : `<div class="nalbox"><p class="muted small" style="margin:0">No group orders yet.</p></div>`}`;
  }

  /* ---------- create / edit ---------- */
  function edit(g) {
    const isNew = !g, next = (() => { const d = new Date(); d.setDate(d.getDate() + 3); d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7)); /* first Friday at least 3 days out */ return d.toLocaleDateString("en-CA", { timeZone: TZ }); })();
    const v = g || { order_date: next, title: "", note: "" }, c = g ? ptParts(g.cutoff_at) : { date: addDays(next, -1), time: "17:00" };
    const preset = g ? [1, 2, 3, 5, 7].find(n => addDays(v.order_date, -n) === c.date) || "custom" : 1;
    const w = P.sheet(`<form class="pmform" data-gform novalidate><h2 class="serif">${isNew ? "New group order" : "Edit group order"}</h2>
<div class="pm2"><label>Order date<input name="order_date" type="date" required value="${esc(v.order_date)}"></label><label>Name <span class="muted small">(optional)</span><input name="title" maxlength="60" value="${esc(v.title || "")}" placeholder="e.g. Late November block"></label></div>
<div class="pm2"><label>Cutoff<select name="preset">${[1, 2, 3, 5, 7].map(n => `<option value="${n}"${preset === n ? " selected" : ""}>${n} day${n === 1 ? "" : "s"} before</option>`).join("")}<option value="custom"${preset === "custom" ? " selected" : ""}>A specific date</option></select></label>
<label data-cdate${preset === "custom" ? "" : ` style="display:none"`}>Cutoff date<input name="cdate" type="date" value="${esc(c.date)}"></label><label>Time (Pacific)<input name="ctime" type="time" value="${esc(c.time)}"></label></div>
<p class="small muted" data-cprev></p>
<label>Note to partners <span class="muted small">(optional)</span><textarea name="note" maxlength="500" rows="3" placeholder="Shown in the email and on their order page">${esc(v.note || "")}</textarea></label>
${isNew ? `<label class="chk"><input type="checkbox" name="announce" checked> Email every Partner and Vendor now</label>` : ""}
<button class="btn primary wide" type="submit">${isNew ? "Open the group order" : "Save changes"}</button><p class="status" data-gst role="status"></p></form>`, { label: "Group order" });
    const f = $("[data-gform]", w);
    const cutoff = () => { const d = f.preset.value === "custom" ? f.cdate.value : f.order_date.value && addDays(f.order_date.value, -Number(f.preset.value)); return d ? ptISO(d, f.ctime.value || "17:00") : ""; };
    const prev = () => { $("[data-cdate]", w).style.display = f.preset.value === "custom" ? "" : "none"; const c2 = cutoff(); $("[data-cprev]", w).textContent = c2 ? `Partners can add or change kits until ${when(c2)} Pacific.` : ""; };
    f.addEventListener("input", prev); f.addEventListener("change", prev); prev();
    f.addEventListener("submit", async e => {
      e.preventDefault(); const st = $("[data-gst]", w), btn = f.querySelector("[type=submit]"), cut = cutoff();
      if (!f.order_date.value) { st.textContent = "Pick the order date."; st.className = "status bad"; return; }
      if (!cut || new Date(cut) <= new Date()) { st.textContent = "The cutoff has to be in the future."; st.className = "status bad"; return; }
      if (cut.slice(0, 10) > f.order_date.value) { st.textContent = "The cutoff should be on or before the order date."; st.className = "status bad"; return; }
      btn.disabled = true; st.textContent = "Saving…"; st.className = "status";
      const row = { order_date: f.order_date.value, title: f.title.value.trim() || null, note: f.note.value.trim() || null, cutoff_at: cut, updated_at: new Date().toISOString() };
      try {
        let id = g?.id;
        if (isNew) { const u = await P.getUser(); const { data, error } = await db().from("ppu_group_orders").insert({ ...row, created_by: u?.id || null }).select("id").single(); if (error) throw error; id = data.id; }
        else { if (new Date(cut) > new Date(g.cutoff_at)) row.reminded_at = null; const { error } = await db().from("ppu_group_orders").update(row).eq("id", id); if (error) throw error; }
        if (isNew && f.announce.checked && !(await hush())) { st.textContent = "Emailing partners…"; try { const s = await callMail("announce", id); P.toast(`Opened · emailed ${s.filter(x => x.ok).length} partner${s.length === 1 ? "" : "s"}`); } catch (er) { P.toast(`Opened, but the email didn't go: ${er.message}`); } }
        else P.toast(isNew ? "Group order opened" : "Saved");
        P.closeSheet(); await loadList(); openBoard(id);
      } catch (err) { st.textContent = err.message; st.className = "status bad"; btn.disabled = false; }
    });
  }

  /* ---------- board ---------- */
  async function loadBoard(id) {
    const [m, l] = await Promise.all([db().from("ppu_group_members").select("*").eq("group_id", id),
      db().from("ppu_group_lines").select("partner_id,qty,price_id,unit_price,ppu_partner_prices(sku,name,amount,price,tier,pack)").eq("group_id", id)]);
    const err = m.error || l.error; if (err) throw err;
    const g = groups.find(x => x.id === id);
    const ord = (m.data || []).map(x => x.order_id).filter(Boolean);
    const o = ord.length ? (await db().from("orders").select("id,order_number,total,payment_status,order_status,status").in("id", ord)).data || [] : [];
    const poRows = await db().from("ppu_group_pos").select("*").eq("group_id", id).order("created_at", { ascending: true });
    const pos = poRows.data || [];
    const storeLinked = await loadStorePOs(id);
    const linked = await loadLinked(id);
    board = { g, po: pos[0] || null, pos, storePos: storeLinked, cat: [], linked, extra: linked.flatMap(o => o.lines), members: m.data || [], lines: (l.data || []).map(x => ({ ...x, pr: { ...(x.ppu_partner_prices || {}), price: x.unit_price ?? x.ppu_partner_prices?.price } })), orders: o };
    // Dec 31 2026 (Jeff): a Business Partner whose PO is on this group order pays too
    const nos = [...new Set(pos.filter(p => p.status !== "cancelled").map(bizNo).filter(Boolean))];
    const biz = await Promise.all(nos.map(n => Promise.resolve(window.PPUBizPartnersOwner?.findNo?.(n)).catch(() => null)));
    board.bizMissing = nos.filter((n, i) => !biz[i]);
    board.biz = biz.filter(o => o && o.status !== "cancelled").map(o => { const total = (o.items || []).reduce((s, i) => s + Number(i.qty || 0) * Number(i.unit_price || 0), 0) + Number(o.shipping_quote || 0); return { no: o.order_number, name: o.name, kits: (o.items || []).reduce((s, i) => s + Number(i.qty || 0), 0), total, paid: total > 0 && Number(o.paid || 0) >= total - .005, rec: o }; });
    readyToPrint(board);
    await loadCosts(g.supplier_vendor_id);
  }
  // linked orders (ppu_group_linked): partner orders placed on their own that ride with this group; their kits join the combined PO
  const fromItem = i => { const parts = String(i.product_strength || "").split(" · "), last = parts[parts.length - 1] || "", isPack = /^(each|kit of \d+)$/i.test(last);
    return { qty: Number(i.quantity || 0), pr: { sku: String(i.product_key || "").replace(/^PTR-/i, ""), name: i.product_name, amount: (isPack ? parts.slice(0, -1) : parts).join(" · "), price: Number(i.unit_price || 0), pack: /^each$/i.test(last) ? 1 : Number((last.match(/kit of (\d+)/i) || [])[1] || 10) } }; };
  async function loadLinked(id) {
    const { data: ln } = await db().from("ppu_group_linked").select("order_id").eq("group_id", id); const ids = (ln || []).map(x => x.order_id); if (!ids.length) return [];
    const [o, it] = await Promise.all([db().from("orders").select("id,order_number,total,shipping,payment_status,order_status,status,shipping_name,customer_email,customer_id,user_id,created_at").in("id", ids),
      db().from("order_items").select("order_id,product_key,product_name,product_strength,quantity,unit_price").in("order_id", ids)]);
    return (o.data || []).map(x => ({ ...x, lines: (it.data || []).filter(i => i.order_id === x.id).map(fromItem) }));
  }
  // a store PO's items, one row per product and cost (a part-received line is stored in pieces)
  function addItem(items, r) {
    const cost = r.kit_cost == null ? null : Number(r.kit_cost), size = Number(r.kit_vial_count || 0) || 10, hit = items.find(i => i.name === r.product_name && i.cost === cost && i.size === size);
    if (hit) hit.vials += Number(r.ordered_quantity || 0); else items.push({ name: r.product_name || "Item", cost, size, vials: Number(r.ordered_quantity || 0) });
  }
  document.head.insertAdjacentHTML("beforeend", `<style>.gpoi{border:1px solid var(--line);border-radius:10px;padding:4px 12px}.gpoi summary{cursor:pointer;padding:8px 0;font-weight:700;font-size:14px}.gpoi ul{list-style:none;margin:0;padding:0}.gpoi li{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--line);font-size:14px}.gpoi li small{display:block;color:var(--muted)}.gpoi li>span:last-child{white-space:nowrap}.gpoi .t{font-weight:700}.gbsum .gpobtn{display:flex;justify-content:flex-start;gap:8px;padding:0 0 8px}.gpobtn .btn{flex:1;min-height:42px}.gbsum .gpoall{display:block;margin-top:12px;padding-top:12px;border-top:1px solid var(--line)}.gpoall>b,.gpoall>small{display:block}.gpoall .gpobtn{padding:8px 0}</style>`);
  const storeItems = po => !po.items?.length ? "" : `<details class="gpoi" open><summary>Items and your cost</summary><ul>${po.items.map(i => { const k = i.vials / i.size, n = Number.isInteger(k) ? `${k} kit${k === 1 ? "" : "s"}` : `${i.vials} vials`; return `<li><span><b>${esc(i.name)}</b><small>${n}${i.cost == null ? " · no cost entered" : ` × ${money(i.cost)}${Number.isInteger(k) ? "" : " a kit"}`}</small></span><span>${i.cost == null ? "" : money(k * i.cost)}</span></li>`; }).join("")}${po.ship ? `<li><span>Shipping</span><span>${money(po.ship)}</span></li>` : ""}<li class="t"><span>Your cost</span><span>${money(po.total)}</span></li></ul></details>`;
  // cancelled lines don't count, unless the whole PO was cancelled
  const live = rows => { const off = r => /cancel/i.test(r.status || ""), on = new Set((rows || []).filter(r => !off(r)).map(r => r.po_number)); return (rows || []).filter(r => !off(r) || !on.has(r.po_number)); };
  async function loadStorePOs(id) {
    const ln = await db().from("ppu_group_store_pos").select("po_number").eq("group_id", id);
    if (ln.error) return []; // table appears after server/sql/99aa_group_multi_pos.sql
    const nos = (ln.data || []).map(x => x.po_number).filter(Boolean); if (!nos.length) return [];
    const { data } = await db().from("incoming_inventory").select("*").in("po_number", nos).order("product_name");
    const map = {}; live(data).forEach(r => { const k = r.po_number; if (!k) return; (map[k] ||= { kind: "store", po_number: k, vendor_name: r.vendor_name || r.supplier_name || "", ordered_at: r.ordered_at, status: r.status, tracking_number: r.tracking_number || "", lines: 0, qty: 0, total: 0, ship: 0, items: [], rows: [] }); map[k].rows.push(r); map[k].lines += 1; map[k].ship += Number(r.shipping_cost || 0); addItem(map[k].items, r); map[k].qty += Number(r.ordered_quantity || 0); map[k].total += Number(r.total_cost || 0); if (!map[k].tracking_number && r.tracking_number) map[k].tracking_number = r.tracking_number; });
    return nos.map(n => map[n] || { kind: "store", po_number: n, vendor_name: "", tracking_number: "", lines: 0, qty: 0, total: 0, ship: 0, items: [], rows: [] });
  }
  async function linkSheet() {
    const g = board.g, since = new Date(Date.now() - 60 * 864e5).toISOString();
    const cols = "id,order_number,total,payment_status,order_status,status,shipping_name,customer_email,created_at,customer_notes", ids = partners.filter(p => p.status === "active" && p.user_id).map(p => p.user_id);
    // Dec 29 2026 (Jeff): custom orders made for a partner count too; they are saved as store orders, so they never showed here
    const [o, c, ln] = await Promise.all([db().from("orders").select(cols).eq("storefront", "partner_portal").gte("created_at", since).order("created_at", { ascending: false }).limit(60),
      ids.length ? db().from("orders").select(cols).eq("is_custom", true).neq("storefront", "partner_portal").in("customer_id", ids).gte("created_at", since).order("created_at", { ascending: false }).limit(60) : { data: [] },
      db().from("ppu_group_linked").select("order_id")]);
    if (o.error || c.error) return P.toast((o.error || c.error).message);
    const taken = new Set([...(ln.data || []).map(x => x.order_id), ...board.members.map(m => m.order_id).filter(Boolean)]);
    const list = (o.data || []).concat(c.data || []).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).filter(x => !taken.has(x.id) && !/^Order type: FROM JEFF/m.test(x.customer_notes || "") /* bought from his stock, not a group order */ && !/cancel|reject/i.test(`${x.order_status || x.status || ""}`));
    const w = P.sheet(`<div class="gob"><h2 class="serif">Link a partner order</h2><p class="muted small">Pick an order a partner placed on their own, or a custom order you made for them. It rides with ${esc(gName(g))}: it shows here and its items go into the combined supplier PO. It stays its own order, so nothing is charged or emailed again.</p>
<div>${list.map(x => `<button type="button" class="r" data-glinkpick="${esc(x.id)}" style="width:100%;background:none;border:0;border-bottom:1px solid var(--line);color:inherit;font:inherit;text-align:left;cursor:pointer"><span><b>${esc(x.order_number || "Order")}</b> · ${esc(x.shipping_name || x.customer_email || "")}<small>${esc(P.fmtDate(x.created_at))} · ${String(x.payment_status).toLowerCase() === "paid" ? "paid" : "awaiting payment"}</small></span><b>${money(x.total)}</b></button>`).join("") || `<p class="muted small">No partner orders from the last 60 days are free to link.</p>`}</div></div>`, { label: "Link an order" });
    w.addEventListener("click", async e => { const b = e.target.closest("[data-glinkpick]"); if (!b) return; b.disabled = true; const u = await P.getUser().catch(() => null);
      const { error } = await db().from("ppu_group_linked").insert({ group_id: g.id, order_id: b.dataset.glinkpick, linked_by: u?.id || null });
      if (error) { b.disabled = false; return P.toast(/duplicate|unique/i.test(error.message) ? "That order is already linked to a group order." : error.message); }
      P.closeSheet(); P.toast("Linked"); openBoard(g.id); });
  }
  // your cost for one item on the chosen supplier's list: by item number (and strength when they reuse a number), then by the same name and strength
  const shown = n => String(n || "").replace(/\bbac water\b/gi, "PP-BAC-W"); // old orders carry the old name
  const amt = a => String(a || "").toLowerCase().split(/[\/*]/)[0].replace(/\s+/g, ""), nm = n => String(n || "").toLowerCase().replace(/\bacetate\b/g, "").split(/[^a-z0-9]+/).filter(w => w && w !== "pp").join("");
  const one = rows => new Set(rows.map(r => Number(r.kit_cost))).size === 1 ? rows[0] : null;
  function findCost(x) {
    const cat = (board.cat || []).filter(r => r.kit_cost != null), sku = String(x?.sku || "").toUpperCase(), same = r => amt(r.strength) === amt(x.amount);
    const byNo = sku ? cat.filter(r => String(r.vendor_item_number || "").toUpperCase() === sku) : [];
    return one(byNo) || one(byNo.filter(same)) || one(cat.filter(r => same(r) && nm(r.product_name) === nm(x.name)));
  }
  const costOf = x => { const h = findCost(x); return h ? Number(h.kit_cost) : null; };
  async function loadCosts(vid) {
    board.cat = [];
    // custom order items carry no item number: it comes from the chosen supplier's list
    const bare = (board.extra || []).filter(l => l.pr.bare || !l.pr.sku); bare.forEach(l => { l.pr.bare = true; l.pr.sku = ""; });
    if (!vid) return;
    const { data, error } = await db().from("pst_vendor_catalog_items").select("vendor_item_number,product_name,strength,kit_cost,kit_size").eq("vendor_id", vid).limit(1000);
    if (error) P.toast(error.message);
    board.cat = data || [];
    bare.forEach(l => { l.pr.sku = findCost(l.pr)?.vendor_item_number || ""; });
  }
  // Dec 29 2026 (Jeff): what the partner pays, what it costs him, and what's left, on each order
  function moneyBox(lines, paid, shipping) {
    if (!board.g.supplier_vendor_id) return `<p class="gbmeta" style="margin:8px 0 0">Choose a supplier to see your cost.</p>`;
    const rows = lines.map(l => { const c = costOf(l.pr), q = Number(l.qty || 0); return { l, q, pay: Number(l.pr.price || 0) * q, cost: c == null ? null : c * q }; });
    const none = rows.filter(x => x.cost == null), cost = rows.reduce((s, x) => s + (x.cost || 0), 0), td = (v, b) => `<span style="text-align:right;white-space:nowrap;${b ? "color:var(--ink)" : ""}">${v}</span>`;
    return `<div class="gbsum" data-gmoney style="flex-basis:100%;margin:0 0 12px"><div style="display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:7px 14px;font-size:13px;padding:0"><span></span>${td("<small>They pay</small>")}${td("<small>Your cost</small>")}${rows.map(x => `<span style="min-width:0;overflow-wrap:anywhere">${x.q} × ${esc(shown(x.l.pr.name))} ${esc(x.l.pr.amount)}</span>${td(money(x.pay), 1)}${td(x.cost == null ? `<span class="short">No cost</span>` : money(x.cost), 1)}`).join("")}</div>
<div style="margin-top:8px;border-top:1px solid var(--line);padding-top:8px"><span>They pay</span><b>${money(paid)}</b></div><div><span>Your cost</span><b>−${money(cost)}</b></div><div class="tot"><span>${none.length ? "Left so far" : "You keep"}</span><b data-gkeep>${money(paid - cost)}</b></div>${none.length ? `<small class="short">${none.length} item${none.length === 1 ? " has" : "s have"} no cost on this supplier's list, so it isn't subtracted.</small>` : ""}${shipping ? `<small>The ${money(shipping)} shipping they paid isn't counted.</small>` : ""}</div>`;
  }
  async function openBoard(id) {
    cur = id; host.innerHTML = `<p class="muted small">Loading…</p>`;
    try { await loadBoard(id); } catch (err) { host.innerHTML = `<p class="notice err">${esc(err.message)}</p>`; return; }
    drawBoard();
  }
  function byPartner() {
    return partners.filter(p => p.status === "active").map(p => {
      const ls = board.lines.filter(l => l.partner_id === p.id), m = board.members.find(x => x.partner_id === p.id);
      // Dec 18 2026 (Jeff): a partner whose own order is linked to this group is part of it too
      const lk = (board.linked || []).filter(o => (p.user_id && (o.customer_id === p.user_id || o.user_id === p.user_id)) || (!p.user_id && p.email && String(o.customer_email || "").toLowerCase() === String(p.email).toLowerCase()));
      return { p, m, ls, lk, n: ls.reduce((s, l) => s + l.qty, 0), sub: ls.reduce((s, l) => s + Number(l.pr.price || 0) * l.qty, 0), o: m?.order_id && board.orders.find(x => x.id === m.order_id) };
    }).sort((a, b) => b.sub - a.sub || String(a.p.name || a.p.email).localeCompare(b.p.name || b.p.email));
  }
  function minNote(r) {
    const s = stats[r.p.id] || {}, kit = s.minimum_kits != null || (r.p.tier === 2 && s.minimum_spend == null), need = kit ? Number(s.minimum_kits) || 5 : Number(s.minimum_spend) || 1000, have = kit ? Number(s.kits_month || 0) + r.n : Number(s.spend_month || 0) + r.sub;
    return have >= need ? "" : `<small class="short">Under monthly minimum: ${kit ? `${have} of ${need} kits` : `${money(have)} of ${money(need)}`}</small>`;
  }
  function byProduct() {
    const map = {};
    board.lines.concat(board.extra || []).forEach(l => { const k = `${l.pr.sku || l.pr.name} ${amt(l.pr.amount)}`.toUpperCase(); const x = map[k] ||= { sku: l.pr.sku || "", name: l.pr.name, amount: l.pr.amount || "", pack: packOf(l.pr), kits: 0, sales: 0 }; x.kits += l.qty; x.sales += Number(l.pr.price || 0) * l.qty; });
    return Object.values(map).sort((a, b) => a.name.localeCompare(b.name) || a.amount.localeCompare(b.amount));
  }
  // v7 (Nov 21 2026): board redesign. One header, a cutoff countdown, equal-size actions, cards per section.
  const IC = {
    wa: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.1 5.1 0 0 0 1.1 2.7 11.7 11.7 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.7-1.2 2.2 2.2 0 0 0 .2-1.2c-.1-.1-.3-.2-.5-.3Z"/></svg>',
    link: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.1-1.1"/></svg>',
    mail: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
    bell: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
  };
  const left = t => { const ms = new Date(t) - Date.now(); if (ms <= 0) return ""; const h = Math.floor(ms / 36e5), m = Math.floor(ms % 36e5 / 6e4); return h >= 48 ? `${Math.round(h / 24)} days left` : h >= 1 ? `${h}h ${m}m left` : `${m}m left`; };
  const initials = n => String(n || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
  const paidTxt = o => String(o?.payment_status).toLowerCase() === "paid" ? `<span class="gbtag ok">Paid</span>` : `<span class="gbtag">Awaiting payment</span>`;
  function drawBoard() {
    const shut = isClosed(board.g), g = shut ? { ...board.g, status: "closed" } : board.g; // closed out: everything stays readable, the working buttons are put away
    const open = g.status === "open", rows = byPartner(), inRows = rows.filter(r => r.n || r.lk.length), outRows = rows.filter(r => !r.n && !r.lk.length), prods = byProduct();
    const lk = board.linked || [], lkKits = (board.extra || []).reduce((s, l) => s + l.qty, 0), lkSales = lk.reduce((s, o) => s + Number(o.total || 0), 0);
    const tKits = inRows.reduce((s, r) => s + r.n, 0) + lkKits, tSales = inRows.reduce((s, r) => s + r.sub, 0) + lkSales, nOrders = inRows.filter(r => r.n).length + lk.length;
    const biz = board.biz || [], bizPay = biz.reduce((s, o) => s + o.total, 0), bizKits = biz.reduce((s, o) => s + o.kits, 0), allPay = tSales + bizPay, allOrders = nOrders + biz.length;
    const costKnown = prods.every(x => costOf(x) != null), lkShip = lk.reduce((s, o) => s + Number(o.shipping || 0), 0), pays = tSales - lkShip;
    const cost = prods.reduce((s, x) => s + (costOf(x) || 0) * x.kits, 0), missing = prods.filter(x => costOf(x) == null);
    const supSel = label => `<label class="gbsel"><small>${label}</small><select data-gvendor><option value="">Choose a supplier</option>${vendors.map(v => `<option value="${esc(v.id)}"${v.id === g.supplier_vendor_id ? " selected" : ""}>${esc(v.company_name)}</option>`).join("")}</select></label>`;
    const past = new Date(g.cutoff_at) <= new Date(), soon = !past && new Date(g.cutoff_at) - Date.now() < 24 * 36e5;
    const first = n => String(n || "").split(/\s+/)[0] || "there";
    // Dec 22 2026 (Jeff): each partner keeps their part with the group or has the supplier drop ship it; the supplier's quote goes in here (before or after placing, until they pay)
    const shipBit = r => { if (!r.n || !r.m || shut || g.status === "cancelled") return "";
      if (r.m.ship_mode !== "drop_ship") return `<small>${r.m.hand_deliver ? "You hand deliver" : r.m.hand_deliver === false ? "You ship it to them" : "Hand delivery or shipping not picked"}</small>`;
      const fee = r.m.drop_ship_fee, paid = r.o && String(r.o.payment_status).toLowerCase() !== "pending";
      if (paid) return `<small><b>Drop ship</b> · supplier quote ${fee == null ? "never entered" : money(fee)}</small>`;
      return `<form data-gdrop="${esc(r.p.id)}" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0 0"><label for="gd-${esc(r.p.id)}" style="font-size:13px"><b>Drop ship</b>, supplier quote $</label><input id="gd-${esc(r.p.id)}" name="fee" type="number" min="0" max="5000" step="0.01" inputmode="decimal" placeholder="Pending" value="${fee == null ? "" : Number(fee).toFixed(2)}" style="width:100px;min-height:40px;font-size:16px"><button class="btn ${fee == null ? "primary" : "ghost"} sm">Save</button></form>`; };
    const partnerRow = r => { const wa = waNum(r.p.phone), msg = r.n ? `Hi ${first(r.p.name)}, you're in on the ${day(g.order_date)} group order with ${kits(r.n)}. You can change them until ${when(g.cutoff_at)} Pacific: ${LINK(g.id)}` : `Hi ${first(r.p.name)}, I'm placing a group order for ${day(g.order_date)}. Add your kits by ${when(g.cutoff_at)} Pacific: ${LINK(g.id)}`;
      const lkTxt = r.lk.length ? `Linked order${r.lk.length === 1 ? "" : "s"} ${r.lk.map(o => esc(o.order_number || "")).join(", ")}` : "";
      const detail = !r.n && r.lk.length ? lkTxt : r.n ? [lkTxt, `${r.ls.every(l => packOf(l.pr) > 1) ? kits(r.n) : `${r.n} items`}`, r.m?.payment_method ? `pays by ${esc(r.m.payment_method)}` : "", r.m?.saved_at ? `saved ${esc(when(r.m.saved_at))}` : ""].filter(Boolean).join(" · ") : (r.p.user_id ? "Not in yet" : "Not in yet · hasn't signed in to the portal");
      return `<div class="gbrow"><span class="gbav t${r.p.tier}">${esc(initials(r.p.name || r.p.email))}</span><span class="gbmain"><b>${esc(r.p.name || r.p.email)}</b> <span class="gbtier">Tier ${r.p.tier}</span><small>${detail}</small>${r.o ? `<small>Order <b>${esc(r.o.order_number)}</b> ${paidTxt(r.o)}</small>` : ""}${shipBit(r)}${r.m?.notes ? `<small class="gbq">“${esc(r.m.notes)}”</small>` : ""}${r.n && open ? minNote(r) : ""}</span><span class="gbend">${r.n ? `<b>${money(r.sub)}</b>` : ""}${open && wa ? `<a class="gbwa" href="https://wa.me/${wa}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener" aria-label="WhatsApp ${esc(r.p.name || "")}">${IC.wa}</a>` : ""}</span></div>${r.n && g.supplier_vendor_id ? moneyBox(r.ls, r.sub, 0) : ""}`; };
    host.innerHTML = `<div class="gb">
<div class="gbtop"><button class="gback" type="button" data-glist>‹ Group orders</button>${open ? `<button class="gtext" type="button" data-gedit>Edit</button>` : ""}</div>
<header class="gbhead"><span class="gbdate">${esc(day(g.order_date))}</span><h2 class="serif">${esc(g.title || "Group order")}</h2>${statusChip(g)}</header>
${open ? `<div class="gbcut${soon ? " soon" : ""}${past ? " past" : ""}">${IC.clock}<span>${past ? "Changes closed" : "Changes close"} <b>${esc(when(g.cutoff_at))}</b> PT</span>${left(g.cutoff_at) ? `<em>${left(g.cutoff_at)}</em>` : ""}</div>` : ""}
<div class="gbstats"><div class="gbtot"><small>Partners pay</small><b data-gpaytop>${money(allPay)}</b></div><div class="gbcounts"><span><b>${allOrders}</b> order${allOrders === 1 ? "" : "s"}<small>${inRows.length + biz.length} partner${inRows.length + biz.length === 1 ? "" : "s"}${lk.length ? ` · ${lk.length} linked` : ""}</small></span><span><b>${tKits + bizKits}</b> kit${tKits + bizKits === 1 ? "" : "s"}<small>${prods.length} product${prods.length === 1 ? "" : "s"}</small></span></div></div>
${open ? `<div class="gbact"><a class="gbbtn wa" href="https://wa.me/?text=${encodeURIComponent(groupMsg(g))}" target="_blank" rel="noopener">${IC.wa}<span>WhatsApp</span></a><button class="gbbtn" type="button" data-gcopy>${IC.link}<span>Copy link</span></button><button class="gbbtn" type="button" data-gmail>${IC.mail}<span>${g.announced_at ? "Email again" : "Email partners"}</span></button><button class="gbbtn" type="button" data-gremind>${IC.bell}<span>Remind now</span></button></div>
<p class="gbmeta">${g.announced_at ? `Emailed ${esc(when(g.announced_at))}` : "Not emailed yet"} · ${g.reminded_at ? `reminder sent ${esc(when(g.reminded_at))}` : "reminder goes out about a day before the cutoff"}</p>` : ""}
${shut ? `<div class="gbnote" data-gshut><small>Closed out ${esc(day(new Date(g.closed_at).toLocaleDateString("en-CA", { timeZone: TZ })))}</small>${tracksOf(g).length && T ? T.linksHtml(tracksOf(g), { label: "Group shipment", box: tracksOf(g).length > 1 }) : ""}<button class="btn ghost sm" type="button" data-greopen style="margin-top:8px">Reopen</button></div>` : ""}
${g.note ? `<div class="gbnote"><small>Your note to partners</small><p>${esc(g.note)}</p></div>` : ""}
${payBox(inRows)}${poBox()}${open ? `<button class="btn primary wide gbplace" type="button" data-gsubmit${nOrders ? "" : " disabled"}><span>Place the order</span><small>${allOrders} order${allOrders === 1 ? "" : "s"} · partners pay ${money(allPay)}</small>${poCosts().length ? `<small>${poCosts().length} PO${poCosts().length === 1 ? "" : "s"} · you pay ${money(youPay())}</small>` : ""}</button><p class="gbmeta center">${past ? "The cutoff has passed." : "Closes changes now, even before the cutoff."} Partners get their payment email.</p>` : ""}
${g.status === "submitted" ? `${!groupPos().length && !storePos().length ? `<button class="btn ghost wide" type="button" data-gsavepo>Save the group buy PO</button>` : ""}
<form class="gbtrack" data-gtrack><h3>Shipment tracking <span>partners see this on their group order · opens the carrier's site</span></h3>
${linkedPoCount() > 1 ? `<p class="muted small" style="margin:0">Each linked PO keeps its own tracking. Saving here updates the group shipment partners see, and does not change the other POs.</p>` : ""}
${T ? T.editorHtml(tracksOf(g).length ? tracksOf(g) : (linkedPoCount() === 1 ? poTracks(groupPos()[0] || storePos()[0] || {}) : [])) : `<div class="gbtrow"><select name="c" aria-label="Carrier">${[["", "Carrier: auto"], ["USPS", "USPS"], ["UPS", "UPS"], ["FedEx", "FedEx"], ["DHL", "DHL"], ["Other", "Other / international"]].map(([v, l]) => `<option value="${v}"${(g.tracking_carrier || "") === v ? " selected" : ""}>${l}</option>`).join("")}</select>
<input name="n" value="${esc(g.tracking_number || (linkedPoCount() === 1 ? (board.po?.tracking || storePos()[0]?.tracking_number || "") : ""))}" placeholder="Tracking number" autocomplete="off" spellcheck="false" aria-label="Tracking number"></div>`}
<input name="note" value="${esc(g.tracking_note || "")}" placeholder="Note for partners (optional), e.g. arriving Friday, ships out Monday" aria-label="Tracking note">
<label class="toggle small"><input type="checkbox" name="mail"${g.tracking_emailed_at ? "" : " checked"}> Email it to everyone in this group order${g.tracking_emailed_at ? ` <span class="muted">(last sent ${esc(new Date(g.tracking_emailed_at).toLocaleDateString("en-US", { month: "short", day: "numeric" }))})</span>` : ""}</label>
<div class="gbtrow"><button class="btn primary sm" type="submit">Save tracking</button>${tracksOf(g).length ? `<button class="btn ghost sm" type="button" data-gtshare>Share / copy</button>${tracksOf(g).length === 1 ? `<a class="btn ghost sm" href="${esc(P.trackLink(tracksOf(g)[0].n, tracksOf(g)[0].c))}" target="_blank" rel="noopener">Track on ${esc(T ? T.siteName(tracksOf(g)[0].n, tracksOf(g)[0].c) : "carrier site")}</a>` : ""}` : ""}</div>
${tracksOf(g).length && T ? T.linksHtml(tracksOf(g), { label: "Group shipment", box: tracksOf(g).length > 1 }) : ""}
${g.tracking_updated_at ? `<p class="gbmeta">Updated ${esc(new Date(g.tracking_updated_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}</p>` : ""}</form>
<button class="gtext" type="button" data-gplaced style="margin:4px 0 0">Resend payment emails</button>` : ""}
<section class="gbsec"><h3>Partners <span>${inRows.length} in${outRows.length ? ` · ${outRows.length} not yet` : ""}</span></h3>${inRows.map(partnerRow).join("")}${outRows.length ? `<details class="gbmore"${inRows.length ? "" : " open"}><summary>${outRows.length} not in yet</summary>${outRows.map(partnerRow).join("")}</details>` : ""}${rows.length ? "" : `<p class="gbempty">No active Partners or Vendors yet.</p>`}</section>
<section class="gbsec"><h3>Linked orders <span>${lk.length ? `${lk.length} · ${money(lkSales)}` : "none"}</span></h3>${lk.length ? supSel("Supplier (sets your cost)") : ""}${lk.map(o => `<div class="gbrow"><span class="gbav">#</span><span class="gbmain"><b>${esc(o.order_number || "Order")}</b> <span class="gbtier">${esc(o.shipping_name || o.customer_email || "")}</span>${g.supplier_vendor_id ? "" : `<small>${o.lines.map(l => `${l.qty} × ${esc(shown(l.pr.name))} ${esc(l.pr.amount)}`).join(", ")}</small>`}<small>${paidTxt(o)}${!shut && g.status !== "cancelled" ? ` <button class="gtext sm" type="button" data-gunlink="${esc(o.id)}">Unlink</button>` : ""}</small></span><span class="gbend"><b>${money(o.total)}</b></span></div>${moneyBox(o.lines, Number(o.total || 0) - Number(o.shipping || 0), Number(o.shipping || 0))}`).join("")}${!shut && g.status !== "cancelled" ? `<button class="gbadd" type="button" data-glink>+ Link an order a partner already placed</button><button class="gbadd" type="button" data-gpolink>+ Link a PO</button>` : ""}</section>
<section class="gbsec"><h3>Linked POs <span>${linkedPoCount() ? `${linkedPoCount()} · each keeps its own tracking` : "none"}</span></h3>${groupPos().map(po => { const tr = poTracks(po); return `<div class="gpoitem"><button type="button" class="gcard" data-popen="${esc(po.id)}" style="text-align:left;width:100%;color:inherit;font:inherit"><div><span class="kick">Group buy PO</span><b>${esc(po.po_number)}${window.PPUPoName ? PPUPoName.tag(po.po_number) : ""} · ${esc(po.vendor_name || "Supplier not set")}</b><small>${poKits(po)} items · ${money(poTotal(po))}${tr.length ? ` · ${esc(T ? T.label(tr) : po.tracking)}` : " · no tracking yet"}</small></div>${poChip(po)}</button>${tr.length && T ? T.linksHtml(tr, { label: po.po_number, box: tr.length > 1 }) : ""}${!shut && g.status !== "cancelled" ? `<button class="gtext sm" type="button" data-gpounlink="${esc(po.id)}">Unlink this PO</button>` : ""}</div>`; }).join("")}${storePos().map(po => { const tr = poTracks(po); return `<div class="gpoitem"><div class="gcard" style="text-align:left;width:100%"><div><span class="kick">Store PO</span><b>${esc(po.po_number)}${window.PPUPoName ? PPUPoName.tag(po.po_number) : ""} · ${esc(po.vendor_name || "Supplier not set")}</b><small>${money(po.total)} · ${po.items.length} item${po.items.length === 1 ? "" : "s"} · ${po.qty} vials${tr.length ? ` · ${esc(T ? T.label(tr) : po.tracking_number)}` : " · no tracking yet"}</small></div></div>${storeItems(po)}${tr.length && T ? T.linksHtml(tr, { label: po.po_number, box: tr.length > 1 }) : ""}${!shut && g.status !== "cancelled" ? `<button class="gtext sm" type="button" data-gstoreunlink="${esc(po.po_number)}">Unlink this PO</button>` : ""}</div>`; }).join("")}${!linkedPoCount() ? `<p class="gbempty">No POs linked yet. Link a group buy PO or a store PO; each one keeps its own tracking.</p>` : ""}${!shut && g.status !== "cancelled" ? `<button class="gbadd" type="button" data-gpolink>+ Link a PO</button>${g.status === "submitted" ? `<button class="gbadd" type="button" data-gsavepo>+ Save another group buy PO</button>` : ""}` : ""}</section>
<section class="gbsec"><h3>By product <span>${tKits} kit${tKits === 1 ? "" : "s"}</span></h3>${prods.length ? `${supSel("Supplier for the combined PO")}
${prods.map(x => { const c = costOf(x); return `<div class="gbrow"><span class="gbmain"><b>${esc(shown(x.name))} ${esc(x.amount)}</b><small>${esc(x.sku || "no SKU")}${g.supplier_vendor_id ? c != null ? ` · ${money(c)}/${packOf(x) <= 1 ? "ea" : "kit"}` : ` · <span class="short">not on this supplier's list</span>` : ""}</small></span><span class="gbend"><b>${units(x, x.kits)}</b></span></div>`; }).join("")}
${g.supplier_vendor_id ? `<div class="gbsum"><div><span>Supplier cost${costKnown ? "" : " (known items)"}</span><b>${money(cost)}</b></div><div><span>Partner total${lkShip ? " (without shipping)" : ""}</span><b>${money(pays)}</b></div>${costKnown ? `<div class="tot"><span>You keep</span><b>${money(pays - cost)}</b></div>` : ""}</div>${missing.length ? `<p class="gbmeta">Not on this supplier's list: ${missing.map(x => esc(`${shown(x.name)} ${x.amount}`.trim())).join(", ")}</p>` : ""}${g.status === "open" ? `<button class="btn ghost wide" type="button" data-gpo>Print a draft supplier PO</button><p class="gbmeta center">The final PO saves to Group POs when you place the order.</p>` : ""}` : ""}` : `<p class="gbempty">Nothing added yet.</p>`}</section>
${open ? `<button class="gtext danger" type="button" data-gcancel>Cancel this group order</button>` : ""}${g.status === "submitted" ? `<button class="btn ghost wide" type="button" data-gclose style="margin-top:16px">Close out this group order</button><p class="gbmeta center">Moves it to Closed. Nobody is notified, and you can reopen it.</p>` : ""}</div>`;
  }
  function printPO() {
    const g = board.g, v = vendors.find(x => x.id === g.supplier_vendor_id), at = new Date().toISOString(), skus = {};
    const rows = byProduct().map((x, i) => { const c = costOf(x) || 0, id = `g${i}`; skus[id] = x.sku || "—";
      return { id, product_name: `${x.name} ${x.amount}`.trim(), ordered_quantity: x.kits * x.pack, kit_vial_count: x.pack, kit_cost: c, shipping_cost: 0, total_cost: c * x.kits, status: "ordered", ordered_at: g.order_date ? `${g.order_date}T12:00:00Z` : at, vendor_name: v?.company_name || "" }; });
    if (!window.PSTOps3?.poPrint) return P.toast("The PO printer didn't load. Refresh and try again.");
    PSTOps3.poPrint(`GO-${String(g.order_date).replace(/-/g, "")}`, rows, skus);
  }

  /* ---------- group buy POs (ppu_group_pos): saved apart from the store's POs ---------- */
  const dDay = d => new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }); // date-only, no time-zone shift
  const bizNo = po => /^(BP-\d+)-PO\d*$/.exec(po?.po_number || "")?.[1] || ""; // made from a Business Partner order (ppu-owner-bizpartners.js)
  const poKits = po => (po.lines || []).reduce((s, l) => s + Number(l.kits || 0), 0);
  const poSub = po => (po.lines || []).reduce((s, l) => s + Number(l.kits || 0) * Number(l.kit_cost || 0), 0);
  const poTotal = po => poSub(po) + Number(po.shipping || 0);
  const PO_ST = { ordered: ["Ordered", "pend"], shipped: ["Shipped", "warn"], arrived: ["Arrived", "ok"], cancelled: ["Cancelled", ""] };
  const poChip = po => { const [t, k] = PO_ST[po.status] || [po.status, ""]; return `<span class="gchip ${k}">${t}</span>`; };
  async function costsFor(vid, skus) {
    const out = {}; if (!vid || !skus.length) return out;
    const { data } = await db().from("pst_vendor_catalog_items").select("vendor_item_number,kit_cost").eq("vendor_id", vid).in("vendor_item_number", skus);
    (data || []).forEach(r => { if (r.kit_cost != null) out[String(r.vendor_item_number).toUpperCase()] = Number(r.kit_cost); }); return out;
  }
  // Dec 31 2026 (Jeff): what he pays the supplier for every PO on this group order
  const together = po => combined().some(g => g.nos.includes(po.po_number)); // on a combined PO, shipping is counted once, from the supplier
  const youPay = () => poCosts().reduce((s, x) => s + x.t, 0) + combined().reduce((s, g) => s + (g.ship || 0), 0);
  const poCosts = () => [...groupPos().map(po => ({ no: po.po_number, who: po.vendor_name, off: po.status === "cancelled", t: together(po) ? poSub(po) : poTotal(po), miss: (po.lines || []).some(l => l.kit_cost == null) })),
    ...storePos().map(po => ({ no: po.po_number, who: po.vendor_name, off: /cancel/i.test(po.status || ""), t: together(po) ? po.total - po.ship : po.total, miss: (po.items || []).some(i => i.cost == null) }))].filter(x => !x.off);
  // who pays what: kits added here, orders linked here, and Business Partner orders that came in with their PO
  function payBox(rows) {
    const l = [...rows.filter(r => r.n).map(r => ({ who: r.p.name || r.p.email, no: r.o?.order_number || "", t: r.sub, paid: String(r.o?.payment_status).toLowerCase() === "paid" })),
      ...(board.linked || []).map(o => ({ who: o.shipping_name || o.customer_email || "", no: o.order_number, t: Number(o.total || 0), paid: String(o.payment_status).toLowerCase() === "paid" })), ...(board.biz || []).map(o => ({ who: o.name, no: o.no, t: o.total, paid: o.paid }))];
    const warn = board.bizMissing?.length ? `<small class="short">Couldn't load ${esc(board.bizMissing.join(", "))}, so it isn't counted here.</small>` : "";
    if (!l.length) return warn;
    return `<div class="gbsum" data-gpaybox style="margin:0 0 12px">${l.map(x => `<div><span>${esc(x.who)}${x.no ? ` <small>${esc(x.no)} · ${x.paid ? "paid" : "not paid yet"}</small>` : ""}</span><b>${money(x.t)}</b></div>`).join("")}<div class="tot"><span>Partners pay</span><b data-gpaytotal>${money(l.reduce((s, x) => s + x.t, 0))}</b></div>${warn}</div>`;
  }
  // names, addresses and item numbers load with the page, so Print stays inside the tap (Safari needs that)
  function readyToPrint(b) {
    b.skus = {}; const bad = () => { b.printBad = true; };
    b.printReady = Promise.all([loadShipBook(), window.PPUPoName?.load?.(), ...(b.storePos || []).map(async po => { b.skus[po.po_number] = await PSTOps3.poSkus(po.rows); })].map(p => Promise.resolve(p).catch(bad))).then(() => { b.printDone = true; });
  }
  async function printFrom(no, send) {
    const b = board; if (!b.printDone) { window.PPUOrderPrint?.iosApp?.() ? PPUOrderPrint.waiting() : P.toast("Getting the PO ready…"); await Promise.race([b.printReady, new Promise(r => setTimeout(r, 15000))]); if (!b.printDone) b.printBad = true; }
    if (b.printBad) P.toast("Couldn't load everyone's details. Check the PO before you send it.");
    const st = (b.storePos || []).find(x => x.po_number === no); if (st) return window.PSTOps3?.poPrint ? PSTOps3.poPrint(no, st.rows, b.skus[no] || {}, { pdf: send }) : P.toast("The PO printer didn't load. Refresh and try again.");
    const po = groupPos().find(x => x.po_number === no); if (!po) return;
    const biz = bizNo(po), rec = biz && (b.biz || []).find(o => o.no === biz)?.rec; if (biz && !rec) return P.toast(`Couldn't load ${biz}, so the customer's info is missing. Close this and open it again.`);
    printSavedPO(po, send, rec || null);
  }
  /* Dec 31 2026 (Jeff): one PO for the supplier with every PO on this group order: PP USA as the Buyer, his cost. The same item on two POs is one line.
     Only POs for the same supplier go together. */
  const vkey = v => String(v || "").trim().toLowerCase();
  function combined() {
    const out = {}, add = (v, no, x) => { const k = String(v || "").trim().toLowerCase(), g = out[k] ||= { vendor: v || "", nos: [], lines: {}, ship: 0, total: 0, store: "" }; if (!g.nos.includes(no)) g.nos.push(no); if (x) { const id = [x.sku || x.name, x.sku ? amt(x.amount) : "", x.pack, x.cost].join("|").toUpperCase(), l = g.lines[id] ||= { ...x, vials: 0, total: 0 }; l.vials += x.vials; l.total += x.total; } return g; }; // shipping: partners' own shipping payments never go on the supplier's PO. The supplier says what shipping is (board.g.supplier_shipping)
    groupPos().filter(po => po.status !== "cancelled").forEach(po => { const g = add(po.vendor_name, po.po_number); (po.lines || []).filter(l => Number(l.kits) > 0).forEach(l => { const c = Number(l.kit_cost || 0); add(po.vendor_name, po.po_number, { sku: l.sku || "", name: `${l.name} ${l.amount || ""}`.trim(), amount: l.amount || "", pack: packOf(l), cost: c, vials: Number(l.kits) * packOf(l), total: c * Number(l.kits) }); }); });
    (board.storePos || []).forEach(po => { const rows = (po.rows || []).filter(r => !/cancel|removed/i.test(r.status || "") && Number(r.ordered_quantity) > 0); if (!rows.length) return; const g = add(po.vendor_name, po.po_number); g.store ||= po.po_number;
      rows.forEach(r => { const n = String(r.product_name || "Product").replace(/\s*[—-]\s*(?:PSTP|PP)\d{5,}\s*$/i, ""), ship = Number(r.shipping_cost || 0); add(po.vendor_name, po.po_number, { sku: board.skus?.[po.po_number]?.[r.id] || "", name: n, amount: n.split("—").pop(), pack: Number(r.kit_vial_count) || 10, cost: Number(r.kit_cost || 0), vials: Number(r.ordered_quantity), total: Number(r.total_cost || 0) - ship }); g.ship += ship; }); });
    return Object.values(out).filter(g => g.nos.length > 1).map(g => { const lines = Object.values(g.lines).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })); const own = board.g.supplier_shipping?.[vkey(g.vendor)], ship = own != null ? Number(own) : g.ship > 0 ? g.ship : null; return { ...g, lines, ship, total: lines.reduce((s, l) => s + l.total, 0) + (ship || 0) }; });
  }
  async function printAll(i, send) {
    const b = board; if (!b.printDone) { window.PPUOrderPrint?.iosApp?.() ? PPUOrderPrint.waiting() : P.toast("Getting the PO ready…"); await Promise.race([b.printReady, new Promise(r => setTimeout(r, 15000))]); if (!b.printDone) b.printBad = true; }
    if (b.printBad) return (window.PPUOrderPrint?.failed || P.toast)("Couldn't load everything for this PO. Close the group order and open it again.");
    if (!window.PSTOps3?.poPrint) return P.toast("The PO printer didn't load. Refresh and try again.");
    const all = combined(), g = all[i]; if (!g) return;
    const skus = {};
    const rows = g.lines.map((l, n) => { const id = `c${n}`, sh = n ? 0 : g.ship || 0; skus[id] = l.sku || "—"; return { id, product_name: l.name, ordered_quantity: l.vials, kit_vial_count: l.pack, kit_cost: l.cost, shipping_cost: sh, total_cost: l.total + sh, status: "ordered", ordered_at: b.g.order_date ? `${b.g.order_date}T12:00:00Z` : new Date().toISOString(), vendor_name: g.vendor }; });
    PSTOps3.poPrint(`GO-${String(b.g.order_date).replace(/-/g, "")}${i ? `-${i + 1}` : ""}`, rows, skus, { pdf: send, shipOpen: g.ship == null }); // Dec 31 2026 (Jeff): his own POs show the Buyer only, no Customer or Ship to
  }
  const allBox = () => combined().map((g, i, a) => `<div class="gpoall" data-gpoall><b>One PO for ${esc(a.length > 1 || g.vendor ? g.vendor || "supplier not set" : "your supplier")}</b><small>All ${g.nos.length} POs together · Buyer is PP USA, your cost · ${money(g.total)}${g.ship == null ? " before shipping" : " with shipping"}</small><form data-gship="${esc(vkey(g.vendor))}" style="display:flex;gap:8px;align-items:flex-end;margin:10px 0 2px"><label style="flex:1;min-width:0;margin:0;font-size:13px">Supplier's shipping $<input name="fee" type="number" min="0" max="5000" step="0.01" inputmode="decimal" placeholder="Enter it when they reply" value="${g.ship == null ? "" : g.ship.toFixed(2)}" style="display:block;width:100%;box-sizing:border-box;min-height:42px;margin:4px 0 0;padding:8px 10px;border:1px solid var(--line);border-radius:6px;background:transparent;color:inherit;font-size:16px"></label><button class="btn ghost sm" type="submit" style="min-height:42px">Save</button></form><div class="gpobtn"><button class="btn ghost sm" type="button" data-gpoallprint="${i}">Print</button><button class="btn primary sm" type="button" data-gpoallsend="${i}">Send PDF</button></div><small>Send this one or the separate POs, not both, so nothing gets ordered twice.</small></div>`).join("");
  function poBox() {
    const l = poCosts(); if (!l.length) return "";
    return `<div class="gbsum" data-gpocost style="margin:0 0 12px">${l.map(x => `<div><span>${esc(x.no)}${window.PPUPoName ? PPUPoName.tag(x.no) : ""}${x.miss ? ` <span class="short">some items have no cost</span>` : ""}</span><b>${money(x.t)}</b></div><div class="gpobtn"><button class="btn ghost sm" type="button" data-gpoprint="${esc(x.no)}">Print</button><button class="btn ghost sm" type="button" data-gposend="${esc(x.no)}">Send PDF</button></div>`).join("")}${combined().map(g => `<div><span>Shipping from ${esc(g.vendor || "supplier")}</span><b>${g.ship == null ? "Not entered yet" : money(g.ship)}</b></div>`).join("")}<div class="tot"><span>You pay for ${l.length === 1 ? "this PO" : `all ${l.length} POs`}</span><b data-gpototal>${money(youPay())}</b></div>${allBox()}</div>`;
  }
  // kits already on this group's own GB- PO are not put on another one
  function notOnPO(g, lines) {
    const base = `GB-${String(g.order_date).replace(/-/g, "")}`, key = x => `${x.sku || x.name} ${amt(x.amount)}`.toUpperCase(), have = {};
    groupPos().filter(po => po.status !== "cancelled" && String(po.po_number).startsWith(base)).forEach(po => (po.lines || []).forEach(l => { have[key(l)] = (have[key(l)] || 0) + Number(l.kits || 0); }));
    return lines.map(x => { const k = key(x), used = Math.min(have[k] || 0, x.kits); have[k] = (have[k] || 0) - used; return { ...x, kits: x.kits - used }; }).filter(x => x.kits > 0);
  }
  async function savePO(g, onlyNew) {
    const v = vendors.find(x => x.id === g.supplier_vendor_id), base = `GB-${String(g.order_date).replace(/-/g, "")}`;
    const { data: taken } = await db().from("ppu_group_pos").select("po_number").like("po_number", `${base}%`);
    let no = base, i = 2; while ((taken || []).some(x => x.po_number === no)) no = `${base}-${i++}`;
    const all = byProduct(), use = onlyNew ? notOnPO(g, all) : all; if (onlyNew && all.length && !use.length) return null; // everything is on a PO already
    const lines = use.map(x => ({ sku: x.sku, name: x.name, amount: x.amount, pack: x.pack, kits: x.kits, kit_cost: costOf(x) }));
    const u = await P.getUser().catch(() => null);
    const first = !linkedPoCount(), inherit = first ? poStore(tracksOf(g)) : { tracking: null, carrier: null };
    const { data, error } = await db().from("ppu_group_pos").insert({ group_id: g.id, po_number: no, vendor_id: v?.id || null, vendor_name: v?.company_name || null, lines, tracking: inherit.tracking, carrier: inherit.carrier, ordered_at: new Date().toLocaleDateString("en-CA", { timeZone: TZ }), created_by: u?.id || null }).select("*").single();
    if (error) throw new Error(missingMulti(error) ? "This group order can keep more than one PO after server/sql/99aa_group_multi_pos.sql is run in Supabase." : error.message); return data;
  }
  /* Dec 29 2026 (Jeff): who a group PO is for. A Business Partner's details come from their record; a Partner's or Vendor's come from their
     newest order that wasn't cancelled. Only an exact full name, or a first name just one of them has; anyone else is the name alone. */
  let shipBook = [];
  async function loadShipBook() {
    const p = await db().from("ppu_partners").select("name,email,phone,user_id").in("tier", [2, 3, 4]).eq("status", "active").not("user_id", "is", null); if (p.error) throw p.error;
    const ids = p.data.map(x => x.user_id); if (!ids.length) { shipBook = []; return; }
    const o = await db().from("orders").select("customer_id,user_id,order_status,shipping_phone,shipping_address_line1,shipping_address_line2,shipping_city,shipping_state,shipping_zip,created_at").or(`customer_id.in.(${ids}),user_id.in.(${ids})`).order("created_at", { ascending: false }).limit(300); if (o.error) throw o.error;
    shipBook = p.data.map(x => { const a = o.data.find(r => (r.customer_id === x.user_id || r.user_id === x.user_id) && r.shipping_address_line1 && r.shipping_city && r.shipping_zip && !/cancel|reject/i.test(r.order_status || "")) || {};
      return { name: x.name, email: x.email, phone: x.phone || a.shipping_phone, address1: a.shipping_address_line1, address2: a.shipping_address_line2, city: a.shipping_city, state: a.shipping_state, zip: a.shipping_zip }; });
  }
  function whoFor(name) {
    const k = v => String(v || "").trim().toLowerCase().replace(/\s+/g, " "), q = k(name); if (!q) return null;
    const bp = window.PPUBizPartnersOwner?.findName?.(name); if (bp) return bp;
    const full = shipBook.filter(x => k(x.name) === q), hit = full.length ? full : shipBook.filter(x => k(x.name).split(" ")[0] === q);
    return hit.length === 1 ? hit[0] : { name: String(name).trim() };
  }
  const whoLine = name => { const w = whoFor(name); return !w ? "" : w.address1 ? `Prints: ship to ${w.name}, ${[w.address1, w.address2, w.city].filter(Boolean).join(", ")}, ${w.state || ""} ${w.zip}` : `Prints: ${w.name}, with no ship-to address`; };
  function printSavedPO(po, pdf, who) {
    if (!window.PSTOps3?.poPrint) return P.toast("The PO printer didn't load. Refresh and try again.");
    const skus = {}, rows = (po.lines || []).map((l, i) => { const id = `p${i}`, c = Number(l.kit_cost || 0); skus[id] = l.sku || "—";
      return { id, product_name: `${l.name} ${l.amount || ""}`.trim(), ordered_quantity: Number(l.kits) * packOf(l), kit_vial_count: packOf(l), kit_cost: c, shipping_cost: i ? 0 : Number(po.shipping || 0), total_cost: c * Number(l.kits) + (i ? 0 : Number(po.shipping || 0)), status: po.status === "arrived" ? "received" : po.status === "cancelled" ? "cancelled" : "ordered", ordered_at: `${po.ordered_at}T12:00:00Z`, vendor_name: po.vendor_name || "", tracking_number: i ? null : trackLabel(po.tracking, po.carrier) }; });
    // Dec 29 2026 (Jeff): the name typed next to the PO number prints as the Customer (a Business Partner PO already has its own)
    const typed = [...document.querySelectorAll("[data-poname]")].find(i => i.dataset.poname === po.po_number)?.value, name = String(typed ?? window.PPUPoName?.get(po.po_number) ?? "").trim();
    PSTOps3.poPrint(po.po_number, rows, skus, { pdf: !!pdf, who: who || whoFor(name) }); // with an address it prints "Ship to" too: the supplier drop ships (Jeff)
  }
  let poHost = null, pos = [];
  async function poPane(el) {
    poHost = el; el.innerHTML = `<p class="muted small">Loading…</p>`;
    const [r, v] = await Promise.all([db().from("ppu_group_pos").select("*").order("created_at", { ascending: false }).limit(60), vendors.length ? { data: vendors } : db().from("vendors").select("id,company_name").order("company_name")]);
    if (r.error) { el.innerHTML = `<p class="notice err">${esc(r.error.message)}</p>`; return; }
    pos = r.data || []; vendors = v.data || vendors;
    el.innerHTML = `<p class="muted small">Your supplier POs. Kept apart from your store POs, so they never change your stock, reorder suggestions or costs.</p>
${pos.length ? `<div class="gbox">${pos.map(po => { const tr = poTracks(po); return `<div class="gpoitem"><button type="button" class="gcard${po.status === "arrived" ? " placed" : po.status === "cancelled" ? " closed" : ""}" data-popen="${esc(po.id)}" style="text-align:left;width:100%;color:inherit;font:inherit"><div><span class="kick">${esc(dDay(po.ordered_at))}</span><b>${esc(po.po_number)}${window.PPUPoName ? PPUPoName.tag(po.po_number) : ""} · ${esc(po.vendor_name || "Supplier not set")}</b><small>${poKits(po)} items · ${money(poTotal(po))}${tr.length ? ` · ${esc(T ? T.label(tr) : po.tracking)}` : ""}</small></div>${poChip(po)}</button>${tr.length && T ? T.linksHtml(tr, { label: "PO tracking", box: tr.length > 1 }) : ""}</div>`; }).join("")}</div>` : `<div class="nalbox"><p class="muted small" style="margin:0">No group buy POs yet. Place a group order and its PO lands here.</p></div>`}`;
    if (!el.dataset.pobound) { el.dataset.pobound = "1"; el.addEventListener("click", e => { const o = e.target.closest("[data-popen]"); if (o) openPO(o.dataset.popen); }); }
  }
  async function openPO(id) {
    const { data: po, error } = await db().from("ppu_group_pos").select("*").eq("id", id).single(); if (error) return P.toast(error.message);
    if (!vendors.length) vendors = (await db().from("vendors").select("id,company_name").order("company_name")).data || [];
    let lines = (po.lines || []).map(l => ({ ...l }));
    const who = bizNo(po) ? await window.PPUBizPartnersOwner?.findNo(bizNo(po)).catch(() => null) : null; // loaded now so Print stays inside the tap
    if (!bizNo(po)) await Promise.all([window.PPUBizPartnersOwner?.ready?.(), loadShipBook(), window.PPUPoName?.load()]).catch(() => P.toast("Couldn't load everyone's addresses. Open this PO again before you print.")); // same reason
    if (bizNo(po) && !who) P.toast("Couldn't load the partner's info for this PO. Open it again before you print.");
    const w = P.sheet(`<form class="pmform" data-poform novalidate><div class="ponw"><h2 class="serif">${esc(po.po_number)} ${poChip(po)}</h2>${window.PPUPoName ? PPUPoName.box(po.po_number) : ""}</div>${bizNo(po) ? "" : `<p class="small" data-powho style="margin:6px 0 0">${esc(whoLine(window.PPUPoName?.get(po.po_number)))}</p>`}<p class="muted small">Purchase order · ordered ${esc(dDay(po.ordered_at))}${po.shipped_at ? ` · shipped ${esc(P.fmtDate(po.shipped_at))}` : ""}${po.arrived_at ? ` · arrived ${esc(P.fmtDate(po.arrived_at))}` : ""}</p>
<label>Supplier<select name="vendor"><option value="">Not set</option>${vendors.map(v => `<option value="${esc(v.id)}"${v.id === po.vendor_id ? " selected" : ""}>${esc(v.company_name)}</option>`).join("")}</select></label>
<div class="gob" data-polines></div>
<div class="pm2"><label>Shipping &amp; fees ($)<input name="shipping" type="number" min="0" step="0.01" inputmode="decimal" value="${Number(po.shipping || 0) ? Number(po.shipping).toFixed(2) : ""}"></label></div>
<div class="gbtrack"><h3>Tracking numbers <span>this PO only</span></h3>${T ? T.editorHtml(poTracks(po)) : `<label>Tracking number<input name="tracking" value="${esc(po.tracking || "")}" autocapitalize="characters"></label>`}${T && poTracks(po).length ? T.linksHtml(poTracks(po), { label: "PO tracking", box: poTracks(po).length > 1 }) : ""}</div>
<label>Notes<textarea name="notes" rows="2" maxlength="500">${esc(po.notes || "")}</textarea></label>
<div class="pinvb" style="flex-wrap:wrap;margin:10px 0">${po.status === "ordered" ? `<button class="btn ghost sm" type="button" data-post="shipped">Mark shipped</button>` : ""}${["ordered", "shipped"].includes(po.status) ? `<button class="btn ghost sm" type="button" data-post="arrived">Mark arrived</button>` : ""}${po.status !== "cancelled" && po.status !== "arrived" ? `<button class="btn ghost sm" type="button" data-post="cancelled" style="color:var(--bad)">Cancel PO</button>` : `<button class="btn ghost sm" type="button" data-post="ordered">Reopen</button>`}</div>
<button class="btn primary wide" type="submit">Save</button><button class="btn ghost wide" type="button" data-popdf style="margin-top:8px">Download PDF</button><button class="btn ghost wide" type="button" data-poprint style="margin-top:8px">Print PO</button>${bizNo(po) && window.PPUBizPartnersOwner ? `<button class="btn ghost wide" type="button" data-pobiz style="margin-top:8px">Back to order ${esc(bizNo(po))}</button>` : ""}${po.group_id ? `<button class="btn ghost wide" type="button" data-pogroup style="margin-top:8px">Open the group order</button>` : ""}<p class="status" data-post2 role="status"></p></form>`, { label: po.po_number });
    const f = $("[data-poform]", w), st = $("[data-post2]", w); if (T) T.bind(w);
    const drawLines = () => { const tmp = { lines, shipping: Number(f.shipping.value || 0) };
      $("[data-polines]", w).innerHTML = `<div style="margin:10px 0">${lines.map((l, i) => `<div class="r"><span><b>${esc(l.name)} ${esc(l.amount || "")}</b><small>${esc(l.sku || "no SKU")} · <span data-pounits="${i}">${units(l, l.kits)}</span></small></span>${bizNo(po) ? `<label class="small" style="display:grid;gap:3px;flex:none">Qty<input type="number" min="0" step="1" inputmode="numeric" data-pokits="${i}" value="${Number(l.kits || 0)}" style="width:60px"></label>` : ""}<label class="small" style="display:grid;gap:3px;flex:none">${packOf(l) <= 1 ? "$ each" : "$ per kit"}<input type="number" min="0" step="0.01" inputmode="decimal" data-pocost="${i}" value="${l.kit_cost != null ? Number(l.kit_cost).toFixed(2) : ""}" placeholder="—" style="width:84px"></label></div>`).join("")}<div class="r"><span data-pocount>Total (${poKits(tmp)} items)</span><b data-posum>${money(poTotal(tmp))}</b></div></div>`; };
    drawLines();
    f.addEventListener("input", e => { if (e.target.matches("[data-poname]") && !bizNo(po)) $("[data-powho]", w).textContent = whoLine(e.target.value); const c = e.target.closest("[data-pocost]"); if (c) { const v = c.value === "" ? null : Math.round(Number(c.value) * 100) / 100; lines[Number(c.dataset.pocost)].kit_cost = v; }
      const k = e.target.closest("[data-pokits]"); if (k) { const i = Number(k.dataset.pokits); lines[i].kits = Math.max(0, Math.floor(Number(k.value) || 0)); $(`[data-pounits="${i}"]`, w).textContent = units(lines[i], lines[i].kits); }
      if (c || k || e.target.name === "shipping") { const tmp = { lines, shipping: Number(f.shipping.value || 0) }; $("[data-pocount]", w).textContent = `Total (${poKits(tmp)} items)`; $("[data-posum]", w).textContent = money(poTotal(tmp)); } });
    f.vendor.addEventListener("change", async () => { const c = await costsFor(f.vendor.value, lines.map(l => l.sku).filter(Boolean)); lines = lines.map(l => ({ ...l, kit_cost: c[String(l.sku).toUpperCase()] ?? null })); drawLines(); st.textContent = f.vendor.value ? "Costs filled from this supplier's price list. Save to keep them." : ""; st.className = "status"; });
    const row = () => { const v = vendors.find(x => x.id === f.vendor.value), packed = T ? T.store(T.read(w)) : { tracking: f.tracking?.value.trim() || null, carrier: null }; return { vendor_id: v?.id || null, vendor_name: v?.company_name || null, lines: bizNo(po) ? lines.filter(l => Number(l.kits) > 0) : lines, shipping: Math.round(Number(f.shipping.value || 0) * 100) / 100, carrier: packed.carrier, tracking: packed.tracking, notes: f.notes.value.trim() || null, updated_at: new Date().toISOString() }; };
    const save = async extra => { const { data, error } = await db().from("ppu_group_pos").update({ ...row(), ...extra }).eq("id", po.id).select("*").single(); if (error) throw error; return data; };
    const syncGroupFromPO = async saved => {
      if (!po.group_id) return;
      const others = await db().from("ppu_group_pos").select("id").eq("group_id", po.group_id);
      const store = await db().from("ppu_group_store_pos").select("po_number").eq("group_id", po.group_id);
      const n = (others.data || []).length + (store.error ? 0 : (store.data || []).length);
      if (n !== 1) return; // several POs: leave the group shipment and the other POs alone
      const packed = T ? T.store(T.fromPO(saved)) : { number: saved.tracking || null, carrier: saved.carrier || null };
      await db().from("ppu_group_orders").update({ tracking_number: packed.number ?? packed.tracking ?? null, tracking_carrier: packed.carrier, tracking_updated_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", po.group_id);
    };
    f.addEventListener("submit", async e => { e.preventDefault(); try { if (T && T.read(w).some(x => !T.valid(x.n))) throw new Error("That tracking number doesn't look right."); const saved = await save({}); await syncGroupFromPO(saved); P.toast("PO saved"); P.closeSheet(); refreshPO(); } catch (err) { st.textContent = err.message; st.className = "status bad"; } });
    w.addEventListener("click", async e => {
      const s2 = e.target.closest("[data-post]"); if (s2) { const to = s2.dataset.post; if (to === "cancelled" && !confirm(`Cancel ${po.po_number}?`)) return; s2.disabled = true;
        try { await save({ status: to, ...(to === "shipped" ? { shipped_at: new Date().toISOString() } : {}), ...(to === "arrived" ? { arrived_at: new Date().toISOString() } : {}), ...(to === "ordered" ? { arrived_at: null } : {}) }); P.toast(`${po.po_number}: ${PO_ST[to][0]}`); P.closeSheet(); refreshPO(); } catch (err) { st.textContent = err.message; st.className = "status bad"; s2.disabled = false; } return; }
      if (e.target.closest("[data-popdf]")) return printSavedPO({ ...po, ...row() }, true, who);
      if (e.target.closest("[data-poprint]")) return printSavedPO({ ...po, ...row() }, false, who); // prints what's on screen; Safari needs print() inside the tap
      if (e.target.closest("[data-pobiz]")) return PPUBizPartnersOwner.openNo(bizNo(po));
      if (e.target.closest("[data-pogroup]")) { P.closeSheet(); if (host && document.body.contains(host)) { await loadList().catch(() => {}); openBoard(po.group_id); } else P.toast("Open Partner program → Group orders to see it."); }
    });
  }
  function refreshPO() { if (poHost && document.body.contains(poHost)) poPane(poHost); if (board?.g && host && document.body.contains(host)) openBoard(board.g.id); }
  async function linkPOSheet() {
    const g = board.g;
    const [gb, storeTaken, storeRows] = await Promise.all([
      db().from("ppu_group_pos").select("id,po_number,vendor_name,group_id,tracking,carrier,status,ordered_at").is("group_id", null).order("created_at", { ascending: false }).limit(40),
      db().from("ppu_group_store_pos").select("po_number"),
      db().from("incoming_inventory").select("po_number,vendor_name,supplier_name,ordered_at,status,tracking_number,total_cost").order("ordered_at", { ascending: false }).limit(200)
    ]);
    const takenStore = new Set((storeTaken.data || []).map(x => x.po_number));
    const seen = new Set(), stores = [], cost = {}; live(storeRows.data).forEach(r => { cost[r.po_number] = (cost[r.po_number] || 0) + Number(r.total_cost || 0); });
    (storeRows.data || []).forEach(r => { const n = r.po_number; if (!n || seen.has(n) || takenStore.has(n)) return; seen.add(n); stores.push(r); });
    const freeGb = (gb.data || []).filter(po => !bizNo(po));
    const w = P.sheet(`<div class="gob"><h2 class="serif">Link a PO</h2><p class="muted small">Each PO stays its own order with its own tracking. Linking it here shows it on ${esc(gName(g))} without combining shipments.</p>
${g.status === "submitted" ? `<button class="btn ghost wide" type="button" data-gsavepo style="margin:8px 0">Save another group buy PO</button>` : ""}
<h3 class="kick">Unlinked group buy POs</h3>
${freeGb.map(po => `<button type="button" class="r" data-gpopick="${esc(po.id)}" style="width:100%;background:none;border:0;border-bottom:1px solid var(--line);color:inherit;font:inherit;text-align:left;cursor:pointer"><span><b>${esc(po.po_number)}${window.PPUPoName ? PPUPoName.tag(po.po_number) : ""}</b> · ${esc(po.vendor_name || "Supplier not set")}<small>${esc(dDay(po.ordered_at))}${po.tracking ? ` · ${esc(trackLabel(po.tracking, po.carrier))}` : ""}</small></span></button>`).join("") || `<p class="muted small">No unlinked group buy POs.</p>`}
<h3 class="kick">Store POs</h3>
${storeTaken.error ? `<p class="muted small">Store POs can be linked after server/sql/99aa_group_multi_pos.sql is run in Supabase.</p>` : stores.slice(0, 40).map(po => `<button type="button" class="r" data-gstorepick="${esc(po.po_number)}" style="width:100%;background:none;border:0;border-bottom:1px solid var(--line);color:inherit;font:inherit;text-align:left;cursor:pointer"><span><b>${esc(po.po_number)}${window.PPUPoName ? PPUPoName.tag(po.po_number) : ""}</b> · ${esc(po.vendor_name || po.supplier_name || "Supplier not set")}<small>${esc(P.fmtDate(po.ordered_at))} · ${money(cost[po.po_number])}${po.tracking_number ? ` · ${esc(trackLabel(po.tracking_number))}` : ""}</small></span></button>`).join("") || `<p class="muted small">No free store POs in the latest incoming list.</p>`}</div>`, { label: "Link a PO" });
    w.addEventListener("click", async e => {
      if (e.target.closest("[data-gsavepo]")) { P.closeSheet(); try { const po = await savePO(g); P.toast(`Saved ${po.po_number}`); openBoard(g.id); } catch (err) { P.toast(err.message); } return; }
      const gbPick = e.target.closest("[data-gpopick]");
      if (gbPick) { gbPick.disabled = true; const { error } = await db().from("ppu_group_pos").update({ group_id: g.id, updated_at: new Date().toISOString() }).eq("id", gbPick.dataset.gpopick).is("group_id", null);
        if (error) { gbPick.disabled = false; return P.toast(missingMulti(error) ? "Run server/sql/99aa_group_multi_pos.sql in Supabase to link more than one PO." : error.message); }
        P.closeSheet(); P.toast("PO linked"); openBoard(g.id); return; }
      const stPick = e.target.closest("[data-gstorepick]");
      if (stPick) { stPick.disabled = true; const u = await P.getUser().catch(() => null);
        const { error } = await db().from("ppu_group_store_pos").insert({ group_id: g.id, po_number: stPick.dataset.gstorepick, linked_by: u?.id || null });
        if (error) { stPick.disabled = false; return P.toast(/does not exist|schema cache|ppu_group_store_pos/i.test(error.message) ? "Run server/sql/99aa_group_multi_pos.sql in Supabase to link store POs." : /duplicate|unique/i.test(error.message) ? "That PO is already linked to a group order." : error.message); }
        P.closeSheet(); P.toast("PO linked"); openBoard(g.id); }
    });
  }

  // what isn't finished yet, so closing out is never a surprise
  function looseEnds() {
    const all = [...new Map([...board.orders, ...(board.linked || [])].map(o => [o.id, o])).values()].filter(o => !/cancel|reject/i.test(o.order_status || o.status || ""));
    const no = l => l.map(o => o.order_number).join(", "), unpaid = all.filter(o => String(o.payment_status).toLowerCase() !== "paid"), out = all.filter(o => !unpaid.includes(o) && !/deliver|complete/i.test(o.order_status || o.status || ""));
    const pos = [...groupPos(), ...storePos()].filter(p => ["ordered", "shipped"].includes(p.status));
    return [unpaid.length && `Not paid: ${no(unpaid)}`, out.length && `Not delivered: ${no(out)}`, pos.length && `PO not marked arrived: ${pos.map(p => p.po_number).join(", ")}`].filter(Boolean);
  }

  async function onClick(e) {
    const t = e.target, b = sel => t.closest(sel);
    if (b("[data-gnew]")) return edit(null);
    if (b("[data-gboard]")) return openBoard(b("[data-gboard]").dataset.gboard);
    if (b("[data-popen]")) return openPO(b("[data-popen]").dataset.popen);
    if (b("[data-glist]")) { cur = null; await loadList().catch(() => {}); return drawList(); }
    if (!board) return;
    const g = board.g, busy = async (el, fn) => { el.disabled = true; try { await fn(); } catch (err) { P.toast(err.message || "Something went wrong"); } el.disabled = false; };
    if (b("[data-gedit]")) return edit(g);
    if (b("[data-gcopy]")) { try { await navigator.clipboard.writeText(groupMsg(g)); P.toast("Copied. Paste it anywhere."); } catch { P.toast(LINK(g.id)); } return; }
    if (b("[data-gmail]")) return busy(b("[data-gmail]"), async () => { if (g.announced_at && !confirm("Email every Partner and Vendor about this group order again?")) return; const s = await callMail("announce", g.id); P.toast(`Emailed ${s.filter(x => x.ok).length} partner${s.length === 1 ? "" : "s"}`); await loadList(); openBoard(g.id); });
    if (b("[data-gremind]")) return busy(b("[data-gremind]"), async () => { if (!confirm("Send the reminder email to every Partner and Vendor now?")) return; const s = await callMail("remind", g.id); P.toast(`Reminder sent to ${s.filter(x => x.ok).length}`); await loadList(); openBoard(g.id); });
    if (b("[data-gplaced]")) return busy(b("[data-gplaced]"), async () => { if (!confirm("Send each partner their payment email again?")) return; const s = await callMail("placed", g.id); P.toast(`Sent ${s.filter(x => x.ok).length} payment email${s.length === 1 ? "" : "s"}`); });
    if (b("[data-gtshare]")) return shareTrack(g);
    if (b("[data-gpo]")) return printPO();
    if (b("[data-gpoprint]")) return printFrom(b("[data-gpoprint]").dataset.gpoprint, false);
    if (b("[data-gpoallprint]")) return printAll(Number(b("[data-gpoallprint]").dataset.gpoallprint), false);
    if (b("[data-gpoallsend]")) return printAll(Number(b("[data-gpoallsend]").dataset.gpoallsend), true);
    if (b("[data-gposend]")) return printFrom(b("[data-gposend]").dataset.gposend, true);
    if (b("[data-glink]")) return linkSheet();
    if (b("[data-gpolink]")) return linkPOSheet();
    if (b("[data-gunlink]")) return busy(b("[data-gunlink]"), async () => { if (!confirm("Unlink this order from the group order? The order itself isn't changed.")) return; const { error } = await db().from("ppu_group_linked").delete().eq("group_id", g.id).eq("order_id", b("[data-gunlink]").dataset.gunlink); if (error) throw error; P.toast("Unlinked"); openBoard(g.id); });
    if (b("[data-gpounlink]")) return busy(b("[data-gpounlink]"), async () => { if (!confirm("Unlink this PO from the group order? The PO itself isn't deleted, and its tracking stays on the PO.")) return; const { error } = await db().from("ppu_group_pos").update({ group_id: null, updated_at: new Date().toISOString() }).eq("id", b("[data-gpounlink]").dataset.gpounlink); if (error) throw error; P.toast("PO unlinked"); openBoard(g.id); });
    if (b("[data-gstoreunlink]")) return busy(b("[data-gstoreunlink]"), async () => { if (!confirm("Unlink this store PO from the group order? The PO itself isn't changed.")) return; const { error } = await db().from("ppu_group_store_pos").delete().eq("group_id", g.id).eq("po_number", b("[data-gstoreunlink]").dataset.gstoreunlink); if (error) throw error; P.toast("PO unlinked"); openBoard(g.id); });
    if (b("[data-gsavepo]")) return busy(b("[data-gsavepo]"), async () => { const po = await savePO(g); P.toast(`Saved ${po.po_number}`); openBoard(g.id); });
    if (b("[data-gclose]") || b("[data-greopen]")) { const shutIt = !!b("[data-gclose]"); return busy(b("[data-gclose]") || b("[data-greopen]"), async () => {
      if (shutIt) { const ends = looseEnds(); if (!confirm(`Close out this group order?${ends.length ? `\n\nStill unfinished:\n${ends.map(x => `• ${x}`).join("\n")}\n\nThose stay as they are.` : ""}\n\nIt moves to Closed. Nobody is notified, and you can reopen it.`)) return; }
      const { data, error } = await db().from("ppu_group_orders").update({ closed_at: shutIt ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq("id", g.id).select("id"); if (error) throw error; if (!data?.length) throw new Error("That didn't save. Try again.");
      P.toast(shutIt ? "Group order closed out" : "Group order reopened"); await loadList(); if (shutIt) drawList(); else openBoard(g.id); }); }
    if (b("[data-gcancel]")) return busy(b("[data-gcancel]"), async () => { if (!confirm("Cancel this group order? Partners won't be able to add to it. Nobody is emailed.")) return; const { error } = await db().from("ppu_group_orders").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", g.id); if (error) throw error; P.toast("Cancelled"); await loadList(); openBoard(g.id); });
    if (b("[data-gsubmit]")) return busy(b("[data-gsubmit]"), async () => {
      const n = byPartner().filter(r => r.n).length, nl = (board.linked || []).length;
      const ride = nl ? `\n\n${nl} linked order${nl === 1 ? " rides" : "s ride"} along as ${nl === 1 ? "it is" : "they are"}: nothing new is charged for ${nl === 1 ? "it" : "them"}.` : "";
      const noQuote = byPartner().filter(r => r.n && r.m?.ship_mode === "drop_ship" && r.m.drop_ship_fee == null).map(r => r.p.name || r.p.email);
      const wait = noQuote.length ? `\n\nNo drop-ship quote yet for ${noQuote.join(", ")}. They won't be asked to pay until you enter it.` : "";
      if (!confirm(`Place the group order now?\n\n${n ? `${n} new partner order${n === 1 ? "" : "s"} will be created, awaiting payment, and ${window.PPUQuiet?.on ? "nobody is emailed, because Quiet changes is on" : "each partner gets an email with their total and how to pay"}.` : "No new partner orders are created."}${ride}${wait}\n\nPartners can't change their kits after this.`)) return;
      const { data, error } = await db().rpc("ppu_group_submit", { p_group: g.id }); if (error) throw error;
      const quiet = await hush(); let sent = 0; if (quiet) P.toast("Placed. Nobody was emailed. Use \"Resend payment emails\" when you're ready."); else try { sent = (await callMail("placed", g.id)).filter(x => x.ok).length; } catch (er) { P.toast(`Placed, but the payment emails didn't go: ${er.message}. Use "Resend payment emails".`); }
      let po = null; try { po = await savePO(g, true); } catch (er) { P.toast(`Placed, but the group buy PO didn't save: ${er.message}. Use "Save the group buy PO".`); }
      if (sent) P.toast(`Placed: ${(data || []).length} order${(data || []).length === 1 ? "" : "s"} · ${sent} payment email${sent === 1 ? "" : "s"} sent${po ? ` · ${po.po_number} saved` : ""}`);
      await loadList(); openBoard(g.id);
    });
  }
  async function onChange(e) {
    if (!e.target.matches("[data-gvendor]") || !board) return;
    const vid = e.target.value || null; const { error } = await db().from("ppu_group_orders").update({ supplier_vendor_id: vid }).eq("id", board.g.id);
    if (error) return P.toast(error.message); board.g.supplier_vendor_id = vid; await loadCosts(vid); drawBoard();
  }
  // Dec 15 2026: supplier tracking for the whole block, shown to partners on their group order (and copied to the group buy PO)
  async function saveDrop(f) {
    const pid = f.dataset.gdrop, v = f.fee.value.trim(), fee = v === "" ? null : Math.round(Number(v) * 100) / 100, r = byPartner().find(x => x.p.id === pid), g = board.g, btn = $("button", f);
    if (fee != null && !(fee >= 0 && fee <= 5000)) return P.toast("Enter a shipping amount from $0 to $5,000.");
    const who = r?.p.name || r?.p.email || "this partner"; btn.disabled = true;
    try {
      const { error } = await db().rpc("ppu_group_set_drop_ship_fee", { p_group: g.id, p_partner: pid, p_fee: fee }); if (error) throw error;
      if (r?.m) r.m.drop_ship_fee = fee;
      let msg = fee == null ? `${who}: quote cleared` : `${who}: drop ship ${money(fee)} saved`;
      if (r?.o && fee != null && confirm(`Saved. Email ${who} their new total and how to pay?`)) {
        try { const s = await callMail("placed", g.id, { partner_id: pid }); msg += s.some(x => x.ok) ? " and emailed" : ", but the email didn't go"; } catch (er) { msg += `, but the email didn't go: ${er.message}`; }
      }
      P.toast(msg); openBoard(g.id);
    } catch (err) { P.toast(err.message || "Couldn't save the quote."); btn.disabled = false; }
  }
  // Dec 31 2026 (Jeff): the supplier replies to the PO with the shipping, and it goes in here. Blank = not known yet.
  async function saveShip(f) {
    const v = f.fee.value.trim(), fee = v === "" ? null : Math.round(Number(v) * 100) / 100, g = board.g, btn = $("button", f);
    if (fee != null && !(fee >= 0 && fee <= 5000)) return P.toast("Enter a shipping amount from $0 to $5,000.");
    const all = { ...(g.supplier_shipping || {}) }; if (fee == null) delete all[f.dataset.gship]; else all[f.dataset.gship] = fee;
    btn.disabled = true; const { error } = await db().from("ppu_group_orders").update({ supplier_shipping: all, updated_at: new Date().toISOString() }).eq("id", g.id);
    if (error) { btn.disabled = false; return P.toast(error.message); }
    g.supplier_shipping = all; P.toast(fee == null ? "Shipping cleared" : `Shipping ${money(fee)} saved`); const y = scrollY; drawBoard(); scrollTo(0, y);
  }
  async function onSubmit(e) {
    const sh = e.target.closest("[data-gship]"); if (sh && board) { e.preventDefault(); return saveShip(sh); }
    const d = e.target.closest("[data-gdrop]"); if (d && board) { e.preventDefault(); return saveDrop(d); }
    const f = e.target.closest("[data-gtrack]"); if (!f || !board) return; e.preventDefault();
    const list = T ? T.read(f) : [{ c: f.c?.value || "", n: (f.n?.value || "").trim().replace(/\s+/g, "") }].filter(x => x.n);
    if (list.some(x => !(T ? T.valid(x.n) : /^[A-Za-z0-9-]{6,40}$/.test(x.n)))) return P.toast("That tracking number doesn't look right.");
    const packed = T ? T.store(list) : { number: list[0]?.n || null, carrier: list[0]?.c || null, tracking: list[0]?.n || null };
    const patch = { tracking_number: packed.number, tracking_carrier: packed.carrier, tracking_note: f.note.value.trim() || null, tracking_updated_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    const { error } = await db().from("ppu_group_orders").update(patch).eq("id", board.g.id);
    if (error) return P.toast(error.message);
    if (syncsTogether() && groupPos()[0]) {
      const po = groupPos()[0], poPatch = { tracking: packed.tracking, carrier: packed.carrier, updated_at: new Date().toISOString() };
      const up = await db().from("ppu_group_pos").update(poPatch).eq("id", po.id);
      if (up.error) P.toast(`Group tracking saved, but the PO didn't update: ${up.error.message}`);
      else { po.tracking = packed.tracking; po.carrier = packed.carrier; if (board.po?.id === po.id) { board.po.tracking = packed.tracking; board.po.carrier = packed.carrier; } }
    } else if (syncsTogether() && storePos()[0]) {
      const po = storePos()[0];
      const up = await db().from("incoming_inventory").update({ tracking_number: packed.tracking, updated_at: new Date().toISOString() }).eq("po_number", po.po_number);
      if (up.error) P.toast(`Group tracking saved, but the store PO didn't update: ${up.error.message}`);
      else po.tracking_number = packed.tracking;
    }
    Object.assign(board.g, patch);
    if (list.length && f.mail.checked && !(await hush())) { try { const r = await callMail("tracking", board.g.id), k = r.filter(x => x.ok).length; board.g.tracking_emailed_at = new Date().toISOString(); P.toast(`Tracking saved and emailed to ${k} partner${k === 1 ? "" : "s"}`); } catch (err) { P.toast(`Saved, but the emails didn't go: ${err.message}`); } }
    else P.toast(list.length ? "Tracking saved. Partners see it on their partner page." : "Tracking removed");
    drawBoard();
  }
  // one message with the tracking link, for WhatsApp / text / the group chat
  const trackMsg = g => { const list = tracksOf(g); // each number links to its carrier's own site
    const body = T ? T.shareLines(list) : `${g.tracking_carrier && g.tracking_carrier !== "Other" ? g.tracking_carrier + " " : ""}tracking: ${g.tracking_number}\n${P.trackLink(g.tracking_number, g.tracking_carrier)}`;
    return `${g.title || "Group order"} (${new Date(`${g.order_date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}) shipped!\n${body}${g.tracking_note ? `\n${g.tracking_note}` : ""}\nIt's on your partner page too: https://www.patriotpeptides-usa.com/vendor.html`; };
  async function shareTrack(g) {
    const text = trackMsg(g);
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (err) { if (err?.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(text); P.toast("Copied. Paste it in WhatsApp or a text."); } catch { P.sheet(`<div class="osheet"><h2 class="serif">Tracking message</h2><textarea rows="6" style="width:100%">${esc(text)}</textarea></div>`, "Tracking"); }
  }
  function bind(el) { el.addEventListener("click", onClick); el.addEventListener("change", onChange); el.addEventListener("submit", onSubmit); if (T) T.bind(el); }
  window.PPUGroupOwner = { focus: id => { cur = id || null; }, poPane, openPO, pane: el => { if (!el.dataset.gbound) { bind(el); el.dataset.gbound = "1"; } return pane(el); } };
})();
