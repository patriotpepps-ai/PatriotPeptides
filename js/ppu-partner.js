/* Patriot Peptides USA · Partner portal (vendor.html) v1, Oct 31 2026.
   Only approved partners see anything here. Pricing comes from the server under row-level security
   (a partner can read only their own tier's sheet), and orders are priced again on the server.
   v5 (Nov 19 2026): group orders. Jeff opens a group order for a date; partners add kits from their own sheet until the cutoff
   (ppu_group_mine / ppu_group_save, which only ever return or accept this partner's own lines at their own tier's prices),
   get a confirmation email (ppu-group-mail confirm), and pay only once Jeff places it. vendor.html?group=ID opens one directly. */
(() => {
  const P = window.PST, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], esc = P.esc, money = P.money;
  const BAGKEY = "ppu_partner_bag_v1";
  let me = null, user = null, profile = null, sheet = [], bag = {}, q = "", methods = [], pay = "", notes = "", busy = false, stats = null, rev = null; // rev: Jan 1 2027, moving up or down (99bt), new program only
  let tests = { tests: [] }; // Dec 15 2026: weekly lab tests partners + vendors can join (ppu_tests_mine / ppu_test_join)
  let groups = [], grp = null, nbag = {}, gpay = "", gnotes = ""; // group order mode: bag holds the group lines, nbag the normal bag
  const el = () => $("[data-portal]");
  const loadBag = () => { try { const b = JSON.parse(localStorage.getItem(BAGKEY) || "{}"); return b && typeof b === "object" ? b : {}; } catch { return {}; } };
  const saveBag = () => { if (grp) return; try { localStorage.setItem(BAGKEY, JSON.stringify(bag)); } catch {} };
  const lines = () => sheet.filter(x => bag[x.id] > 0).map(x => ({ x, n: bag[x.id] }));
  const state = () => P.stateCode(profile?.shipping_state || profile?.state || "");
  // Dec 3 2026: flat shipping on every partner order (direct, and each partner's part of a group order); the database adds the same fee
  // Dec 22 2026 (Jeff): two charges. SHIP = their split of the supplier's shipping; HOME = flat rate from Jeff to them
  let SHIP = 30, HOME = 15; // owner settings (owner app > Partners > Prices), read at load
  // Dec 24 2026 (Jeff): SHIP is automatic on a group order. HOME is added only when they pick "Jeff ships it to me" (own orders: dlv; group part: ghand, true/false/null = not picked).
  // An own order also says what it is (src): "group" = part of the group order, "stock" = from Jeff's stock, no SHIP. Nothing is picked for them.
  let src = "", dlv = "", ghand = null;
  // Dec 22 2026 (Jeff): on a group order a partner can have the supplier drop ship to them. They pay the supplier's quote (Jeff enters it) in place of SHIP + HOME
  let gship = "group";
  const dropOn = () => !!grp && gship === "drop_ship", quote = g => g?.drop_ship_fee == null ? null : Number(g.drop_ship_fee), waitQuote = g => g.ship_mode === "drop_ship" && quote(g) == null;
  const gShipFor = g => g.ship_mode === "drop_ship" ? quote(g) || 0 : P.round(SHIP + (g.hand_deliver === false ? HOME : 0));
  const dlvOn = () => grp ? (ghand == null ? "" : ghand ? "hand" : "ship") : dlv;
  const shipNow = () => P.round((grp || src === "group" ? SHIP : 0) + (dlvOn() === "ship" ? HOME : 0));
  const totals = () => { const ls = lines(), sub = ls.reduce((s, l) => s + Number(l.x.price) * l.n, 0), n = ls.reduce((s, l) => s + l.n, 0), ship = !n ? 0 : dropOn() ? quote(grp) || 0 : shipNow(); return { sub: P.round(sub), ship, total: P.round(sub + ship), n, label: count(ls.map(l => l.x), n) }; };
  const pick = (name, title, opts, cur) => `<fieldset class="ship-choice" style="border:0;padding:0;margin:14px 0 0"><legend class="kick" style="margin:0 0 6px;padding:0">${title}</legend>${opts.map(([v, t, d]) => `<label style="display:flex;gap:10px;align-items:flex-start;margin:0 0 8px;padding:10px 12px;border:1px solid var(--line);border-radius:6px;cursor:pointer"><input type="radio" name="${name}" value="${v}"${cur === v ? " checked" : ""} style="width:20px;height:20px;flex:none;margin:1px 0 0"><span><b>${t}</b><br><small class="muted">${d}</small></span></label>`).join("")}</fieldset>`;
  // Dec 24 2026 (Jeff): one question, three answers. Group order = $30, plus $15 only if Jeff ships it (people on the old terms still pay $25). From his stock = neither, but he approves it first
  const howBox = () => pick("vhow", "How do you want this order?", [
    ["ship", "Group order, shipped to me", `${money(SHIP)} supplier shipping + ${money(HOME)} shipping from Jeff to you.`],
    ["hand", "Group order, hand delivered by Jeff", `${money(SHIP)} supplier shipping. No ${money(HOME)} charge.`],
    ["stock", "From Jeff's stock", "No shipping charge. Approval needed: Jeff has to approve it before you can pay."]], src === "stock" ? "stock" : dlv);
  const dlvBox = name => pick(name, "How are you getting it from Jeff?", [["ship", "Shipped to me", `${money(HOME)} shipping from Jeff to you.`], ["hand", "Hand delivered by Jeff", `No ${money(HOME)} charge.`]], dlvOn());
  // An order from Jeff's stock goes to him for approval, and there's no way to pay until he decides (99av)
  const NEEDS_OK = /^Delivery: HAND DELIVERY.*APPROVAL NEEDED/m;
  const okNote = () => src !== "stock" ? "" : `<div role="alert" style="margin:4px 0 10px;padding:12px 14px;border:2px solid var(--red,#c8102e);border-radius:6px"><b>Approval needed</b><br><span class="small">Jeff approves every order from his stock before you can pay. If it has to be shipped, he'll add shipping to your total. We'll email you either way.</span></div>`;
  const shipChoice = () => pick("gship", "Shipping", [["group", "Keep it with the group", `The ${money(SHIP)} supplier shipping split is added.`], ["drop_ship", "Drop ship from the supplier", "It ships straight to you. You pay what the supplier charges to ship it. Jeff adds the amount once they quote it."]], gship);
  const shipTo = () => [profile?.shipping_address, [profile?.shipping_city, state(), profile?.shipping_zip].filter(Boolean).join(" ")];
  const shipToLine = () => `<p class="addr small">${shipTo()[0] ? `Ships to: ${esc(shipTo().filter(Boolean).join(", "))} · <a href="account.html#profile">Change</a>` : `<span style="color:var(--bad)">Add your shipping address so the supplier can ship to you.</span> <a href="account.html#profile">Add it</a>`}</p>`;
  const shipRow = () => !grp && src === "stock" ? `<div class="r"><span>Shipping</span><b>No charge</b></div>` : dropOn() ? `<div class="r"><span>Drop ship from the supplier</span><b>${quote(grp) == null ? "Quote pending" : money(quote(grp))}</b></div>`
    : `${grp || src === "group" ? `<div class="r"><span>Supplier shipping split</span><b>${money(SHIP)}</b></div>` : ""}<div class="r"><span>${{ hand: "Hand delivery", ship: "Shipping from Jeff to you" }[dlvOn()] || "Delivery from Jeff"}</span><b>${{ hand: "No charge", ship: money(HOME) }[dlvOn()] || "Pick below"}</b></div>`;
  const kits = n => `${n} kit${n === 1 ? "" : "s"}`;
  // v6 (Nov 19 2026): items can be sold each (pens, cartridges: ppu_partner_prices.pack = 1) instead of kits of 10
  const each = x => Number(x?.pack ?? 10) <= 1, unit = x => each(x) ? "each" : `kit of ${x?.pack || 10}`, per = x => each(x) ? "ea" : "kit";
  const cnt = (x, n) => each(x) ? `${n}` : kits(n); // "× 2" for each-items, "× 2 kits" for kits
  const count = (rows, n) => rows.every(r => !each(r)) ? kits(n) : `${n} item${n === 1 ? "" : "s"}`; // a total across lines
  const loadStats = async () => { const [r, v] = await Promise.all([P.client().rpc("ppu_partner_stats"), P.client().rpc("ppu_tier_review_mine").then(x => x.error ? null : x.data, () => null)]); stats = (r.data || [])[0] || null; rev = v; };
  // Jan 1 2027 (Jeff): miss a month and you move down a tier on the 1st. Meet it and you're asked: stay, or jump up to the next tier
  const tierCount = r => [`${money(r.spend)} of ${money(r.need_spend)} in product`, Number(r.need_tests) ? `${r.tests} of ${r.need_tests} lab tests` : ""].filter(Boolean).join(" and ");
  function tierNote() {
    const r = rev?.review; if (!r) return "";
    if (r.open) return `<section class="notice" data-tiernote style="margin:0 0 14px"><b style="font-size:17px">You met your ${esc(r.month)} requirements</b><p class="small" style="margin:6px 0">Would you like to stay a ${esc(r.from)} or jump up to ${esc(r.next.name)}?</p><p class="small" style="margin:6px 0">${esc(r.next.name)} is ${money(r.next.spend)} in product and ${r.next.tests} lab tests each month, with ${money(r.next.ship)} shipping per group order. It starts right away and counts for this whole month.</p>
<div class="pinvb"><button class="btn primary" type="button" data-tierup>Jump up to ${esc(r.next.name)}</button><button class="btn ghost" type="button" data-tierstay>Stay a ${esc(r.from)}</button></div><p class="muted small" style="margin:8px 0 0">Choose by the end of ${esc(r.by)}. If you don't, you'll stay a ${esc(r.from)}.</p></section>`;
    if (r.result === "down" && r.here) return `<section class="notice" data-tiernote style="margin:0 0 14px"><b>You're a ${esc(r.to)} this month</b><p class="small" style="margin:6px 0 0">${esc(r.month)} came in at ${tierCount(r)}, so you moved down from ${esc(r.from)}. ${me.tier > 1 ? `Meet your ${esc(r.to)} requirements this month and you can move back up.` : `Want to move back up? <a href="contact.html">Contact Jeff</a>.`}</p></section>`;
    return "";
  }
  async function answerTier(up, btn) {
    const r = rev.review; if (up && !confirm(`Jump up to ${r.next.name}?\n\nYour new prices and your new monthly minimum (${money(r.next.spend)} in product and ${r.next.tests} lab tests) start now.`)) return;
    $$("[data-tierup],[data-tierstay]").forEach(b => b.disabled = true);
    const { data, error } = await P.client().rpc("ppu_tier_review_answer", { p_id: r.id, p_up: up });
    if (error) { P.toast(error.message); $$("[data-tierup],[data-tierstay]").forEach(b => b.disabled = false); return; }
    P.toast(up ? `You're a ${data.tier_name} now` : `You're staying a ${data.tier_name}`); await boot(); window.scrollTo(0, 0);
  }

  function msg(icon, title, body, actions = "") { el().innerHTML = `<div class="mgate">${P.icon(icon, 28)}<h2 class="serif">${title}</h2><p class="muted">${body}</p>${actions}</div>`; }

  async function boot() {
    user = await P.getUser().catch(() => null);
    if (!user) return msg("lock", "Partner sign in", "Approved Patriot Peptides USA partners sign in here with the email Jeff has on file. We'll email you a sign-in code.", `<a class="btn primary" href="login.html?redirect=${encodeURIComponent("vendor.html" + location.search)}">Sign in</a>`);
    const r = await P.client().rpc("ppu_my_partner");
    me = r.data;
    if (r.error || !me) return msg("lock", "Partners only", `This area is for approved Patriot Peptides USA partners. You're signed in as <b>${esc(user.email || "")}</b>. If Jeff invited you with a different email, sign out and sign in with that one. Not a partner yet? <a href="partner-program.html">See the Partner Program</a>.`, `<a class="btn ghost" href="index.html">Go to the shop</a> <a class="btn ghost" href="contact.html">Contact us</a>`);
    if (me.status !== "active") return msg("lock", "Account paused", "Your partner account is paused right now. Reach out and we'll get it sorted.", `<a class="btn primary" href="contact.html">Contact us</a>`);
    document.title = `${me.tier_name} portal | Patriot Peptides USA`;
    await loadStats().catch(() => {});
    if (me.tier === 5) return msg("user", esc(me.tier_name), "You have your own vetted supplier, with no minimums and no maximums. Jeff sets you up with them, and you order from them directly. Your only requirement is to join every test the Business Partners run on your supplier.", `<a class="btn primary" href="contact.html">Contact Jeff</a> <a class="btn ghost" href="index.html">Go to the shop</a>`);
    if (!me.has_prices) return promoter();
    profile = await P.getProfile(user).catch(() => null);
    const [s, m] = await Promise.all([P.client().rpc("ppu_price_list") /* v112: their own list at their own prices (new program people pay more per kit) */, P.paymentMethods().catch(() => [])]);
    if (s.error) return msg("lock", "Couldn't load your pricing", esc(s.error.message));
    sheet = s.data || []; methods = (m || []).filter(x => !P.isOtherPay?.(x.label));
    bag = loadBag(); Object.keys(bag).forEach(k => { if (!sheet.some(x => x.id === k) || !(bag[k] > 0)) delete bag[k]; }); saveBag();
    pay = pay || (methods.find(x => /venmo/i.test(x.id + x.label)) || methods[0] || {}).label || "";
    try { const f = await P.client().rpc("ppu_partner_ship_fee"); if (f.data != null && !isNaN(Number(f.data))) SHIP = Number(f.data); const h = await P.client().rpc("ppu_partner_home_fee"); if (h.data != null && !isNaN(Number(h.data))) HOME = Number(h.data); } catch {}
    await Promise.all([loadGroups(), loadTests().catch(() => {})]);
    const want = new URLSearchParams(location.search).get("group"), g = want && groups.find(x => x.id === want);
    if (g) return enterGroup(g);
    draw(); recent();
    if (want) P.toast("That group order is closed or no longer available.");
  }

  // ---- group orders ----
  const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const when = t => new Date(t).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles", timeZoneName: "short" });
  const gName = g => g.title ? `${g.title} · ${day(g.order_date)}` : `Group order · ${day(g.order_date)}`;
  const gSum = g => (g.lines || []).reduce((s, l) => s + Number(l.price) * l.qty, 0), gKits = g => (g.lines || []).reduce((s, l) => s + l.qty, 0), gCount = g => count(g.lines || [], gKits(g));
  async function loadTests() { const r = await P.client().rpc("ppu_tests_mine"); if (!r.error && r.data) tests = r.data; }
  // Dec 24 2026 (Jeff): the page opens with one block and an "Open tests" button. The list only shows after they tap it
  let testsOpen = false;
  function testsBanner() {
    const list = tests.tests || [], can = list.filter(t => t.open && !t.joined && t.spots_left !== 0).length, inN = list.filter(t => t.joined).length;
    const by = t => t.join_by ? new Date(t.join_by).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
    return `<section class="vtests"><div class="vtest" style="padding:14px 16px"><div><b style="font-size:17px">Lab tests</b><small>${esc([can ? `${can} open to join` : "None open to join right now", inN ? `you're in ${inN}` : ""].filter(Boolean).join(" · "))}</small></div>${list.length ? `<button class="btn ${testsOpen ? "ghost" : "primary"} sm" type="button" data-testsopen aria-expanded="${testsOpen}">${testsOpen ? "Close tests" : "Open tests"}</button>` : ""}</div>${!testsOpen || !list.length ? "" : `<div class="vth"><span class="vtcount"><b>${Number(tests.this_month || 0)}</b> joined this month${tests.last_month ? ` · ${tests.last_month} last month` : ""}</span></div>
${list.map(t => `<div class="vtest${t.joined ? " in" : ""}"><div><span class="kick">${t.status === "results" ? "Results in" : `Week of ${esc(day(t.test_week))}`}</span><b>${esc(t.title)}</b>
<small>${esc([t.compound && `${t.compound}${t.strength ? " " + t.strength : ""}`, t.lab, t.tests].filter(Boolean).join(" · "))}</small>
${t.joined && t.sample_code ? `<small>Sample # <b>${esc(t.sample_code)}</b>${t.lot_number ? ` · batch ${esc(t.lot_number)}` : ""}</small>` : ""}${t.note ? `<small>${esc(t.note)}</small>` : ""}<small>${[t.cost_each != null ? `${money(t.cost_each)} each` : "", t.open && t.join_by ? `Join by ${esc(by(t))}` : "", t.spots_left != null && t.open ? `${t.spots_left} spot${t.spots_left === 1 ? "" : "s"} left` : "", t.people ? `${t.people} ${t.people === 1 ? "person" : "people"} in${t.owner_in ? ", including the owner" : ""}` : "", t.joined ? (t.paid ? "Paid" : t.cost_each ? "Not paid yet" : "") : ""].filter(Boolean).join(" · ")}</small>
${t.joined && t.results_url ? `${t.results_note ? `<small>${esc(t.results_note)}</small>` : ""}<a class="btn ghost sm" href="${esc(t.results_url)}" target="_blank" rel="noopener">View results</a>` : ""}</div>
${t.open ? (t.joined ? `<button class="btn ghost sm" type="button" data-tleave="${esc(t.id)}"${t.paid ? " disabled title=\"Paid, so ask Jeff to take you off\"" : ""}>You're in · Leave</button>` : t.spots_left === 0 ? `<span class="gchip">Full</span>` : `<button class="btn primary sm" type="button" data-tjoin="${esc(t.id)}">Join</button>`) : t.joined ? `<span class="gchip ok">You're in</span>` : `<span class="gchip">Joining closed</span>`}</div>`).join("")}`}</section>`;
  }
  async function joinTest(id, on, btn) {
    if (btn) btn.disabled = true;
    const { error } = await P.client().rpc("ppu_test_join", { p_test: id, p_join: on });
    if (error) { P.toast(error.message || "Couldn't update that test."); if (btn) btn.disabled = false; return; }
    await Promise.all([loadTests().catch(() => {}), loadStats().catch(() => {})]); P.toast(on ? "You're in. Jeff will share the results when they're back." : "You're off this test."); draw();
  }
  async function loadGroups() { const r = await P.client().rpc("ppu_group_mine"); groups = Array.isArray(r.data) ? r.data : []; }
  function groupBanner() {
    if (!groups.length) return "";
    return `<div class="gbox">${groups.map(g => {
      const n = gKits(g), sub = gSum(g), placed = g.status === "submitted" && g.order_id, due = Number(g.order_total) || sub + gShipFor(g), hold = placed && waitQuote(g);
      const line = hold ? `Placed · your order <b>${esc(g.order_number || "")}</b>. Waiting on the supplier's shipping quote. You'll get your total and how to pay once Jeff adds it.`
        : placed ? `Placed · your order <b>${esc(g.order_number || "")}</b> · ${money(due)}. Check your email for how to pay.`
        : g.open ? (n ? `You're in: ${gCount(g)} · ${money(sub)}. Change until ${esc(when(g.cutoff_at))}.` : `Add your kits by ${esc(when(g.cutoff_at))}. Nothing is charged until Jeff places it.`)
        : (n ? `Changes closed. Your ${gCount(g)} (${money(sub)}) go in when Jeff places it.` : `Changes closed ${esc(when(g.cutoff_at))}.`);
      const act = hold ? "" : placed ? `<button class="btn primary sm" type="button" data-gpay="${esc(g.id)}">Pay ${money(due)}</button>` : g.open ? `<button class="btn primary sm" type="button" data-gopen="${esc(g.id)}">${n ? "Change my kits" : "Add to this order"}</button>` : n ? `<button class="btn ghost sm" type="button" data-gopen="${esc(g.id)}">View</button>` : "";
      // Dec 15 2026: the block's shipment tracking (set by Jeff) and this partner's own order tracking, each a tap to the carrier's page
      const tk = (num, car, label) => num ? `<a class="gtrk" href="${esc(P.trackLink(num, car))}" target="_blank" rel="noopener"><span>${label}</span><b>${esc(car || "Track")} · ${esc(num)}</b><i aria-hidden="true">›</i></a>` : "";
      const gTracks = window.PPUTracks ? PPUTracks.fromGroup(g) : (g.tracking_number ? [{ c: g.tracking_carrier || "", n: g.tracking_number }] : []);
      const gTrk = !gTracks.length ? "" : gTracks.length === 1 ? tk(gTracks[0].n, gTracks[0].c, "Group shipment") : (window.PPUTracks ? PPUTracks.linksHtml(gTracks, { label: "Group shipment", box: true }) : gTracks.map((t, i) => tk(t.n, t.c, `Box ${i + 1}`)).join(""));
      const poTrk = (Array.isArray(g.po_shipments) ? g.po_shipments : []).map(po => { const list = window.PPUTracks ? PPUTracks.parse(po.tracking, po.carrier) : (po.tracking ? [{ c: po.carrier || "", n: po.tracking }] : []); if (!list.length) return ""; return window.PPUTracks ? PPUTracks.linksHtml(list, { label: po.po_number || "PO", box: list.length > 1 }) : list.map((t, i) => tk(t.n, t.c, list.length > 1 ? `${po.po_number} box ${i + 1}` : (po.po_number || "PO"))).join(""); }).join("");
      const trk = placed ? gTrk + poTrk + (g.tracking_note ? `<small class="gtrknote">${esc(g.tracking_note)}</small>` : "") + tk(g.my_tracking_number, g.my_tracking_carrier, "Your package") : "";
      return `<div class="gcard${placed ? " placed" : g.open ? "" : " closed"}${trk ? " hastrk" : ""}"><div><span class="kick">${placed ? "Group order placed" : "Group order"}</span><b>${esc(gName(g))}</b><small>${line}</small>${trk ? `<div class="gtrks">${trk}</div>` : ""}</div>${act}</div>`;
    }).join("")}</div>`;
  }
  function enterGroup(g) {
    if (!grp) nbag = bag;
    grp = g; q = ""; bag = {}; (g.lines || []).forEach(l => { if (sheet.some(x => x.id === l.price_id)) bag[l.price_id] = l.qty; });
    gpay = g.payment_method || pay; gnotes = g.notes || ""; ghand = g.saved_at && g.ship_mode !== "drop_ship" ? g.hand_deliver ?? null : null; gship = g.ship_mode === "drop_ship" ? "drop_ship" : "group";
    try { history.replaceState(null, "", `vendor.html?group=${g.id}`); } catch {}
    drawGroup(); window.scrollTo(0, 0);
  }
  function leaveGroup() { if (grp) bag = nbag; grp = null; q = ""; try { history.replaceState(null, "", "vendor.html"); } catch {} draw(); recent(); window.scrollTo(0, 0); }
  function drawGroup() {
    const g = grp, info = `<div class="ginfo"><div class="r"><span>Order date</span><b>${esc(day(g.order_date))}</b></div><div class="r"><span>${g.open ? "Add or change kits until" : "Changes closed"}</span><b>${esc(when(g.cutoff_at))}</b></div>${g.note ? `<p class="small">${esc(g.note)}</p>` : ""}</div>`;
    const head = `<button class="btn ghost sm" type="button" data-gback>← My price sheet</button><div class="phead" style="margin-top:12px"><span class="ptier t${me.tier}">${me.tier}</span><div><span class="kick">Group order · Tier ${me.tier}</span><h1 class="serif">${esc(g.title || day(g.order_date))}</h1></div></div>${info}`;
    if (!g.open) { el().innerHTML = `${head}<p class="muted">${gKits(g) ? "Your kits on this order:" : "You didn't add anything to this one."}</p><div class="vrl">${(g.lines || []).map(l => `<div class="r"><span>${esc(l.name)} ${esc(l.amount || "")} <small class="muted">× ${cnt(l, l.qty)}</small></span><b>${money(Number(l.price) * l.qty)}</b></div>`).join("")}</div>`; return; }
    el().innerHTML = `${head}<p class="muted small">Add the kits you want from your price sheet. <b>Nothing is charged now.</b> When Jeff places the order you'll get an email with your total and how to pay. The ${money(SHIP)} supplier shipping split is added to your part. When you review, pick how you get it from Jeff: shipped to you (${money(HOME)}) or hand delivered (no ${money(HOME)} charge). Or have the supplier drop ship to you and pay their shipping quote.</p>
<input class="psearch" type="search" data-vsearch placeholder="Search ${sheet.length} products" aria-label="Search your price sheet">
<div class="vlist" data-vlist>${sheet.map(rowHtml).join("")}</div><div data-vbar>${barHtml()}</div>`;
  }
  function reviewGroup() {
    const t = totals(), g = grp, out = !t.n;
    const w = P.sheet(`<div class="vrev"><h2 class="serif">${out ? "Take me off this order" : "Your part of the group order"}</h2><p class="muted small">${esc(gName(g))} · change until ${esc(when(g.cutoff_at))}</p>
${out ? `<p>Your kits will be removed from this group order. You can add some again until the cutoff.</p>` : `<div class="vrl">${lines().map(l => `<div class="r"><span>${esc(l.x.name)} ${esc(l.x.amount || "")} <small class="muted">× ${cnt(l.x, l.n)}</small></span><b>${money(Number(l.x.price) * l.n)}</b></div>`).join("")}</div>
<div class="sum" data-gsum></div>${shipChoice()}<div data-gdlv></div>
<h3 class="kick" style="margin:14px 0 6px">How you'll pay when it's placed</h3><div class="pm">${methods.map(m => `<label><input type="radio" name="gpm" value="${esc(m.label)}"${m.label === gpay ? " checked" : ""}><span>${esc(P.payLabel ? P.payLabel(m) : m.label)}</span></label>`).join("")}</div>
<label class="form" style="display:block;margin-top:10px"><span class="sr">Notes</span><textarea data-gnotes placeholder="Notes for Jeff (optional)" style="width:100%;min-height:56px">${esc(gnotes)}</textarea></label>`}
<button class="btn primary wide" type="button" data-gsave style="margin-top:12px">${out ? "Remove me" : "Save my part"}</button><p class="status" data-gst role="status"></p>
${out ? "" : `<p class="muted small" style="text-align:center">We'll email you a copy. Nothing is charged until Jeff places the order.</p>`}</div>`, { label: "Group order" });
    const paint = box => { if (out) return; const t = totals();
      $("[data-gsum]", w).innerHTML = `<div class="r"><span>Kits</span><b>${money(t.sub)}</b></div>${shipRow()}<div class="r tot"><span>${dropOn() ? (quote(g) == null ? "Your total before shipping" : "Your total") : dlvOn() ? "Your total" : "Your total so far"}</span><b>${money(t.total)}</b></div><div class="r"><span>Due now</span><b>$0.00</b></div>`;
      if (box) $("[data-gdlv]", w).innerHTML = dropOn() ? shipToLine() : dlvBox("gdlv");
      $("[data-gsave]", w).disabled = !(gpay && (dropOn() || dlvOn())); };
    paint(true);
    w.addEventListener("change", e => { if (e.target.name === "gpm") gpay = e.target.value; if (e.target.name === "gship") gship = e.target.value; if (e.target.name === "gdlv") ghand = e.target.value === "hand"; paint(e.target.name === "gship"); });
    w.addEventListener("input", e => { if (e.target.matches("[data-gnotes]")) gnotes = e.target.value; });
    w.addEventListener("click", e => { if (e.target.closest("[data-gsave]") && !busy) saveGroup(w); });
  }
  async function saveGroup(w) {
    const st = $("[data-gst]", w), btn = $("[data-gsave]", w), ls = lines(), id = grp.id; busy = true; btn.disabled = true; st.textContent = "Saving…"; st.className = "status";
    try {
      const { error } = await P.client().rpc("ppu_group_save", { p_group: id, p_lines: ls.map(l => ({ id: l.x.id, qty: l.n })), p_payment: gpay, p_notes: gnotes.trim(), p_hand_deliver: dropOn() ? false : ghand, p_ship_mode: gship });
      if (error) throw error;
      P.client().functions.invoke("ppu-group-mail", { body: { action: "confirm", group_id: id } }).catch(() => {});
      P.closeSheet(); await loadGroups().catch(() => {});
      const g = groups.find(x => x.id === id) || grp; grp = g;
      el().innerHTML = `<div class="vdone"><span class="kick">${ls.length ? "Added to the group order" : "Removed"}</span><h1 class="serif">${ls.length ? "You're in" : "You're off this one"}</h1><p class="muted">${ls.length ? `${gCount(g)} · ${money(gSum(g))} on ${esc(gName(g))}. We emailed you a copy. <b>Nothing is charged now.</b> When Jeff places the order you'll get an email with how to pay. You can change your kits until ${esc(when(g.cutoff_at))}.` : `Your kits were taken off ${esc(gName(g))}. You can add some again until ${esc(when(g.cutoff_at))}.`}</p>
<div class="pinvb" style="margin-top:14px"><button class="btn primary" type="button" data-gopen="${esc(id)}">${ls.length ? "Change my kits" : "Add kits"}</button><button class="btn ghost" type="button" data-gback>Back to my price sheet</button></div></div>`;
    } catch (err) { st.textContent = err.message || "Couldn't save. Try again."; st.className = "status bad"; btn.disabled = false; }
    busy = false;
  }
  async function payGroup(id) {
    const g = groups.find(x => x.id === id); if (!g?.order_id || waitQuote(g)) return;
    const amt = Number(g.order_total) || gSum(g) + gShipFor(g);
    const card = await P.payCard(g.payment_method || pay, amt, g.order_number, g.order_id).catch(() => "");
    P.sheet(`<div class="vrev"><h2 class="serif">Pay for ${esc(g.order_number || "your order")}</h2><p class="muted small">${esc(gName(g))} · ${money(amt)} for ${gCount(g)}${amt > gSum(g) ? `, including ${money(amt - gSum(g))} shipping` : ""}.</p>${card || `<p>Check your email for payment instructions, or <a href="account.html#orders">open your orders</a>.</p>`}</div>`, { label: "Pay" });
  }

  // Dec 31 2026 (Jeff): shoppers still save 10% with the code. The promoter earns $10 for every $100 they spend (99be), as store credit or cash back
  let mine = null;
  async function promoter() {
    const code = me.discount_code || "";
    const share = `Save 10% at Patriot Peptides USA with my code ${code}: https://www.patriotpeptides-usa.com`;
    const r = await P.client().rpc("ppu_promoter_mine"); mine = r.error ? null : r.data;
    const paint = () => { el().innerHTML = `<div class="phead"><span class="ptier t1">1</span><div><span class="kick">Tier 1 · ${esc(me.tier_name)}</span><h1 class="serif">Welcome${me.name ? `, ${esc(String(me.name).split(/\s+/)[0])}` : ""}</h1></div></div>
${tierNote()}<div class="pcode"><small>Your code</small><b>${esc(code || "Coming soon")}</b><p class="muted small">Shoppers get 10% off when they use it. You earn $10 for every $100 they spend.</p>
${code ? `<div class="pinvb"><button class="btn primary" type="button" data-pshare>Share my code</button><button class="btn ghost" type="button" data-pcopy>Copy</button></div>` : ""}</div>
${mine ? account() : `<p class="notice err small">Your balance didn't load. Please refresh.</p>`}
<p class="muted small">Questions about your earnings? <a href="contact.html">Contact us</a>.</p>`; };
    const account = () => { const m = mine, into = 100 - Number(m.to_next), q = m.request;
      return `<div class="pstats"><div><small>Earned</small><b>${money(m.earned)}</b></div><div><small>Cash paid</small><b>${money(m.paid_out)}</b></div><div><small>Balance</small><b>${money(m.balance)}</b></div></div>
<div class="pmin"><div class="pmint"><b>${money(into)} of $100 toward your next $10</b><small>${m.orders} paid order${Number(m.orders) === 1 ? "" : "s"} counted. Product totals after discounts count. Shipping and your own orders don't.</small></div><div class="shipbar"><i style="width:${into}%"></i></div></div>
<h2 class="serif osec" style="margin-top:20px">Use your balance</h2>
<p class="small">Spend it on product: tick <b>Use my store credit</b> in your bag. Or take it as cash back.</p>
${q ? `<div class="notice small" data-pwait><b>${money(q.amount)} cash back requested</b><br>We'll send it to ${esc(q.pay_to)}. <button type="button" class="gtext" data-pcashx>Cancel request</button></div>` : ""}
<div class="pinvb"><a class="btn ghost" href="products.html">Shop with it</a>${q ? "" : `<button class="btn primary" type="button" data-pcash${Number(m.cash) > 0 ? "" : " disabled"}>Ask for cash back</button>`}</div>
${(m.history || []).length ? `<h3 class="kick" style="margin:18px 0 6px">Paid to you</h3><div class="vrl">${m.history.map(x => `<div class="r"><span>${esc(P.fmtDate(x.paid_at + "T12:00:00"))} · ${x.kind === "product" ? "Product" : "Cash"}</span><b>${money(x.amount)}</b></div>`).join("")}</div>` : ""}`; };
    const ask = () => {
      const w = P.sheet(`<form class="pmform" novalidate><h2 class="serif">Ask for cash back</h2><p class="muted small">You can take up to ${money(mine.cash)}. It comes off your balance now, and Jeff sends it to you.</p>
<label>Amount ($)<input name="amt" type="number" min="0.01" step="0.01" max="${Number(mine.cash)}" inputmode="decimal" value="${Number(mine.cash).toFixed(2)}"></label>
<label>How should we pay you?<input name="to" maxlength="120" placeholder="e.g. Venmo @yourname"></label>
<button class="btn primary wide" type="submit">Send request</button><p class="status" role="status" data-cst></p></form>`, { label: "Ask for cash back" });
      const f = $("form", w), st = $("[data-cst]", w), bad = t => { st.textContent = t; st.className = "status bad"; };
      f.addEventListener("submit", async e => { e.preventDefault(); const amt = Math.round(Number(f.amt.value) * 100) / 100, to = f.to.value.trim();
        if (!(amt > 0)) return bad("Enter an amount."); if (amt > Number(mine.cash)) return bad(`The most you can take is ${money(mine.cash)}.`); if (to.length < 3) return bad("Tell us how to pay you, like your Venmo name.");
        const b = $("[type=submit]", f); b.disabled = true; const { data, error } = await P.client().rpc("ppu_promoter_cash_out", { p_amount: amt, p_pay_to: to });
        if (error) { b.disabled = false; return bad(error.message); } mine = data; P.closeSheet(); paint(); P.toast("Request sent"); });
    };
    paint();
    el().onclick = async e => {
      if (e.target.closest("[data-pshare]")) { try { if (navigator.share) await navigator.share({ text: share }); else { await navigator.clipboard.writeText(share); P.toast("Copied. Paste it anywhere."); } } catch {} }
      if (e.target.closest("[data-pcopy]")) { try { await navigator.clipboard.writeText(code); P.toast("Code copied"); } catch {} }
      if (e.target.closest("[data-pcash]")) ask();
      const x = e.target.closest("[data-pcashx]"); if (x && confirm("Cancel this request? The money goes back to your balance.")) { x.disabled = true; const { data, error } = await P.client().rpc("ppu_promoter_cash_cancel"); if (error) { x.disabled = false; return P.toast(error.message); } mine = data; paint(); P.toast("Request cancelled"); }
    };
  }

  function rowHtml(x) {
    const n = bag[x.id] || 0;
    return `<div class="vrow${n ? " in" : ""}" data-vname="${esc(`${x.name} ${x.amount || ""} ${x.sku || ""}`.toLowerCase())}"><span class="vtx"><b>${esc(x.name)}</b><small>${esc([x.amount, unit(x)].filter(Boolean).join(" · "))}</small></span><b class="vpr">${money(x.price)}<small>/${per(x)}</small></b>
<div class="qty sm"><button type="button" data-vq="${esc(x.id)}" data-d="-1" aria-label="Fewer ${esc(x.name)} ${esc(x.amount || "")}"${n ? "" : " disabled"}>−</button><input type="number" min="0" max="9999" inputmode="numeric" value="${n || ""}" placeholder="0" data-vn="${esc(x.id)}" aria-label="${esc(x.name)} ${esc(x.amount || "")} quantity"><button type="button" data-vq="${esc(x.id)}" data-d="1" aria-label="More ${esc(x.name)} ${esc(x.amount || "")}">+</button></div></div>`;
  }
  function barHtml() { const t = totals();
    if (grp) return t.n ? `<div class="vbar"><span><b>${t.label}</b><small>${money(t.sub)} · nothing charged now</small></span><button class="btn primary" type="button" data-greview>Review my part</button></div>` : grp.saved_at ? `<div class="vbar"><span><b>No kits</b><small>You're on this order with nothing</small></span><button class="btn primary" type="button" data-greview>Take me off</button></div>` : "";
    return t.n ? `<div class="vbar"><span><b>${t.label}</b><small>${money(t.sub)} before shipping</small></span><button class="btn primary" type="button" data-vreview>Review order</button></div>` : ""; }
  function draw() {
    el().innerHTML = `<div class="phead"><span class="ptier t${me.tier}">${me.tier}</span><div><span class="kick">Tier ${me.tier} · ${esc(me.tier_name)}${me.company ? ` · ${esc(me.company)}` : ""}</span><h1 class="serif">Your price sheet</h1></div></div>
${tierNote()}${testsBanner()}${groupBanner()}${progress()}<p class="muted small">Prices are per 10-vial kit (pens and other items marked "each" are per piece) and for your account only. Group orders pay ${money(SHIP)} supplier shipping, plus ${money(HOME)} only if Jeff ships it to you. Orders from Jeff's stock have no shipping charge, but he has to approve them first.</p>
<input class="psearch" type="search" data-vsearch placeholder="Search ${sheet.length} products" aria-label="Search your price sheet" value="${esc(q)}">
<div class="vlist" data-vlist>${sheet.map(rowHtml).join("") || `<p class="muted">Your price sheet is being set up. Check back soon.</p>`}</div>
<div data-vbar>${barHtml()}</div><div data-vrecent></div>`;
    filter();
  }
  function progress() {
    if (!stats || !(me.tier > 1)) return "";
    const kit = !!stats.minimum_kits /* only the old Partner terms go by kits */, have = kit ? Number(stats.kits_month) : Number(stats.spend_month), need = kit ? Number(stats.minimum_kits) : Number(stats.minimum_spend) || ({ 2: 750, 4: 2500 }[me.tier] || 1500), pct = Math.min(100, have / need * 100);
    const month = new Date().toLocaleString("en-US", { month: "long", timeZone: "America/Los_Angeles" });
    // Dec 31 2026 (Jeff): new people order half of the minimum the day they join and the rest by the end of that month
    const mk = d => new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "2-digit", timeZone: "America/Los_Angeles" }), fresh = me.old_terms === false && me.joined_at && mk(me.joined_at) === mk(Date.now()), half = need / 2, amt = n => kit ? kits(n) : `${money(n)} in product`;
    const join = fresh && have < need ? `<div class="notice" data-pjoin style="margin:0 0 10px"><b>${have < half ? `To join: order ${amt(half)} today` : "You're in. Finish your first month"}</b><br><span class="small">${have < half ? `That's half of your monthly minimum${kit ? "" : " (shipping doesn't count)"}. The other ${amt(half)} ${kit && half > 1 ? "are" : "is"}` : `The last ${amt(need - have)} of your monthly minimum ${kit && need - have > 1 ? "are" : "is"}`} due by the end of ${month}.</span></div>` : "";
    return `${join}<div class="pmin${have >= need ? " met" : ""}"><div class="pmint"><b>${month}: ${kit ? `${have} of ${need} kits` : `${money(have)} of ${money(need)}`}</b><small>${have >= need ? "Monthly minimum met. Thank you!" : `${kit ? kits(need - have) : money(need - have)} to go for your monthly minimum${me.tier === 2 ? " (PP-BAC-W, PP-AA-W, pens and other per-piece items don't count)" : ""}. Paid orders count.`}</small></div><div class="shipbar"><i style="width:${pct}%"></i></div>${rev?.rule_tests ? `<p class="small" data-ptests style="margin:10px 0 0"><b>Lab tests: ${rev.tests} of ${rev.rule_tests}</b> joined this month</p>` : ""}</div>`;
  }
  function filter() { $$("[data-vname]").forEach(r => r.hidden = !!q && !r.dataset.vname.includes(q)); }
  function setN(id, n) {
    n = Math.max(0, Math.min(9999, Math.floor(Number(n) || 0))); if (n) bag[id] = n; else delete bag[id]; saveBag();
    const x = sheet.find(s => s.id === id), row = $(`[data-vn="${CSS.escape(id)}"]`)?.closest(".vrow");
    if (row && x) { const tmp = document.createElement("div"); tmp.innerHTML = rowHtml(x); const nr = tmp.firstElementChild; nr.hidden = row.hidden; row.replaceWith(nr); }
    $("[data-vbar]").innerHTML = barHtml();
  }

  function review() {
    const st = state(), addr = [profile?.shipping_address, [profile?.shipping_city, st, profile?.shipping_zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    const w = P.sheet(`<div class="vrev"><h2 class="serif">Review your order</h2>
<div class="vrl">${lines().map(l => `<div class="r"><span>${esc(l.x.name)} ${esc(l.x.amount || "")} <small class="muted">× ${cnt(l.x, l.n)}</small></span><b>${money(Number(l.x.price) * l.n)}</b></div>`).join("")}</div>
${howBox()}<div data-vok></div>
<p class="addr small" data-vaddr>${addr ? `Ships to: ${esc(addr)} · <a href="account.html#profile">Change</a>` : `<span style="color:var(--bad)">Add your shipping address first.</span> <a href="account.html#profile">Add it</a>`}</p>
<h3 class="kick" style="margin:14px 0 6px">Pay with</h3><div class="pm">${methods.map(m => `<label><input type="radio" name="vpm" value="${esc(m.label)}"${m.label === pay ? " checked" : ""}><span>${esc(P.payLabel ? P.payLabel(m) : m.label)}</span></label>`).join("") || `<p class="muted small">Payment options are loading. Close and try again.</p>`}</div>
<label class="form" style="display:block;margin-top:10px"><span class="sr">Order notes</span><textarea data-vnotes placeholder="Notes for Jeff (optional)" style="width:100%;min-height:56px">${esc(notes)}</textarea></label>
<div class="sum" data-vsum style="margin-top:12px"></div>
<button class="btn primary wide" type="button" data-vplace style="margin-top:12px">Place order</button><p class="status" data-vst role="status"></p>
<p class="muted small" style="text-align:center">Nothing ships until payment is confirmed. Final pricing is checked on our end.</p></div>`, { label: "Review order" });
    const paint = () => { const t = totals(), ready = src && dlv, b = $("[data-vplace]", w);
      $("[data-vsum]", w).innerHTML = `<div class="r"><span>Kits</span><b>${money(t.sub)}</b></div>${src ? shipRow().replace("Pick below", "Pick above") : `<div class="r"><span>Shipping</span><b>Pick above</b></div>`}<div class="r tot"><span>${!ready ? "Total so far" : src === "stock" ? "Total if approved" : "Due now"}</span><b>${money(t.total)}</b></div>`;
      $("[data-vaddr]", w).hidden = dlv === "hand"; $("[data-vok]", w).innerHTML = okNote();
      b.disabled = !(ready && pay && (addr || dlv === "hand"));
      b.textContent = !ready ? "Pick an option above" : src === "stock" ? "Send to Jeff for approval" : `Place order · ${money(t.total)}`; };
    paint();
    w.addEventListener("change", e => { if (e.target.name === "vpm") pay = e.target.value; if (e.target.name === "vhow") { src = e.target.value === "stock" ? "stock" : "group"; dlv = src === "stock" ? "hand" : e.target.value; } paint(); });
    w.addEventListener("input", e => { if (e.target.matches("[data-vnotes]")) notes = e.target.value; });
    w.addEventListener("click", async e => { if (!e.target.closest("[data-vplace]") || busy) return; place(w); });
  }

  async function place(w) {
    const st = $("[data-vst]", w), btn = $("[data-vplace]", w); busy = true; btn.disabled = true; st.textContent = "Placing your order…"; st.className = "status";
    try {
      const ls = lines(), { data, error } = await P.client().rpc("ppu_partner_place_order", { p_lines: ls.map(l => ({ id: l.x.id, qty: l.n })), p_payment: pay, p_notes: notes.trim(), p_hand_deliver: dlv === "hand", p_source: src, p_delivery: dlv });
      if (error) throw error;
      const orderNo = data.order_number || data.id;
      // order email (same branded email as the shop; never blocks the order)
      try { await P.postEmail(P.emailPayload({ id: data.id, order_number: data.order_number, created_at: data.created_at }, { customerName: data.name || me.name || "", customerEmail: data.email, items: ls.map(l => ({ product_key: null, product_name: l.x.name, product_strength: [l.x.amount, unit(l.x)].filter(Boolean).join(" · "), quantity: l.n, unit_price: Number(l.x.price), line_total: P.round(Number(l.x.price) * l.n) })), subtotal: data.subtotal, discount: 0, shipping: Number(data.shipping) || 0, total: data.total, paymentMethod: pay, deliveryMethod: data.hand_deliver ? "Hand delivery by Jeff" : "Shipping" })); } catch {}
      bag = {}; saveBag(); notes = ""; const stock = src === "stock"; src = dlv = ""; P.closeSheet(); loadStats().catch(() => {});
      const wait = data.source === "stock", card = wait ? "" : await P.payCard(pay, data.total, orderNo, data.id).catch(() => "");
      el().innerHTML = `<div class="vdone"><span class="kick">${wait ? "Approval needed" : "Order placed"}</span><h1 class="serif">Thanks${me.name ? `, ${esc(String(me.name).split(/\s+/)[0])}` : ""}</h1><p class="muted">Order <b>${esc(orderNo)}</b> · ${money(data.total)} for ${count(ls.map(l => l.x), ls.reduce((s, l) => s + l.n, 0))}. ${wait ? "<b>Please don't pay yet.</b> Jeff has to approve orders from his stock first. We'll email you how to pay once he does. If it has to be shipped, he'll add shipping to your total." : `We emailed you a copy. Send payment below and ${stock ? "Jeff will get it ready from his stock" : "we'll add it to the group order"}.`}</p>${card}
<div class="pinvb" style="margin-top:14px"><button class="btn ghost" type="button" data-gback>Back to my price sheet</button><a class="btn ghost" href="account.html#orders">My orders</a></div></div>`; window.scrollTo(0, 0);
    } catch (err) { st.textContent = err.message || "Couldn't place the order. Try again."; st.className = "status bad"; btn.disabled = false; }
    busy = false;
  }

  async function recent() {
    const box = $("[data-vrecent]"); if (!box) return;
    const { data } = await P.client().from("orders").select("id,order_number,total,payment_status,order_status,status,created_at,customer_notes").eq("customer_id", user.id).eq("storefront", "partner_portal").order("created_at", { ascending: false }).limit(5);
    if (!data?.length) return;
    const s = o => { const os = String(o.order_status || o.status || "").toLowerCase(), ps = String(o.payment_status || "").toLowerCase(); return ["cancelled", "canceled", "rejected"].includes(os) ? "Cancelled" : ["shipped", "delivered", "complete", "completed"].includes(os) ? "Shipped" : ps === "paid" ? (/^Order type: FROM JEFF/m.test(o.customer_notes || "") ? "Paid · from Jeff's stock" : "Paid · in the group order") : NEEDS_OK.test(o.customer_notes || "") ? "Approval needed" : "Waiting on payment"; };
    box.innerHTML = `<h2 class="serif osec" style="margin-top:24px">Recent partner orders</h2><div class="vord">${data.map(o => `<a href="account.html#orders" class="r"><span><b>${esc(o.order_number || "Order")}</b><small>${P.fmtDate(o.created_at)} · ${s(o)}</small></span><b>${money(o.total)}</b></a>`).join("")}</div>`;
  }

  function bindList() {
    el().onclick = e => { const tu = e.target.closest("[data-tierup],[data-tierstay]"); if (tu) return answerTier(tu.matches("[data-tierup]"), tu);
      const b = e.target.closest("[data-vq]"); if (b) return setN(b.dataset.vq, (bag[b.dataset.vq] || 0) + Number(b.dataset.d)); if (e.target.closest("[data-vreview]")) review();
      if (e.target.closest("[data-greview]")) reviewGroup();
      const go = e.target.closest("[data-gopen]"); if (go) { const g = groups.find(x => x.id === go.dataset.gopen); if (g) enterGroup(g); }
      if (e.target.closest("[data-gback]")) leaveGroup();
      const gp = e.target.closest("[data-gpay]"); if (gp) payGroup(gp.dataset.gpay);
      if (e.target.closest("[data-testsopen]")) { testsOpen = !testsOpen; el().querySelector(".vtests").outerHTML = testsBanner(); el().querySelector("[data-testsopen]").focus({ preventScroll: true }); }
      const tj = e.target.closest("[data-tjoin]"); if (tj) joinTest(tj.dataset.tjoin, true, tj);
      const tl = e.target.closest("[data-tleave]"); if (tl && confirm("You're in this test. Do you want to leave it?\n\nOK takes you off. Cancel keeps you in.")) joinTest(tl.dataset.tleave, false, tl); };
    el().oninput = e => { if (e.target.matches("[data-vsearch]")) { q = e.target.value.trim().toLowerCase(); filter(); } };
    el().onchange = e => { if (e.target.matches("[data-vn]")) setN(e.target.dataset.vn, e.target.value); };
  }

  document.addEventListener("DOMContentLoaded", async () => { if (!el()) return; try { await boot(); if (me?.has_prices && me.status === "active") bindList(); } catch (err) { msg("lock", "Something went wrong", esc(err.message || "Please refresh.")); } });
})();
