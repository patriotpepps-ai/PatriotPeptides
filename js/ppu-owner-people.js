/* Patriot Peptides USA · owner app: Insights, people to follow up with (Dec 31 2026, Jeff).
   Left in the bag, looking but not buying, best customers, gone quiet. Tap anyone to see their activity.
   Reads ppu_insights_people and ppu_member_timeline (owners only, read-only). */
(function () {
  "use strict";
  const P = window.PST, { esc, money } = P;
  let NAMES = {}, PRICE = {}, data = null; const open = new Set(), all = new Set();
  const s = (n, w) => `${n} ${w}${Number(n) === 1 ? "" : "s"}`;
  const midnight = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const ago = t => { const d = Math.round((midnight(new Date()) - midnight(t)) / 864e5); return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 45 ? `${d} days ago` : new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" }); };
  const clock = t => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const day = t => { const a = ago(t); return a === "today" ? "Today" : a === "yesterday" ? "Yesterday" : new Date(t).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); };
  const prod = (k, fb) => NAMES[k] || fb || k || "a product";
  const chip = k => k && k !== "Customer" ? ` <span class="gchip">${esc(k)}</span>` : "";
  const list = (a, n) => a.slice(0, n).join(", ") + (a.length > n ? ` and ${a.length - n} more` : "");
  const row = (m, small, right) => `<button type="button" class="crow pplr" data-ppl="${esc(m.user_id)}"><span><b>${esc(m.name || m.email || "No name on file")}${chip(m.kind)}</b><small>${small}</small></span>${right ? `<em>${right}</em>` : ""}</button>`;
  const usual = m => m.gap != null && Number(m.gap) >= 1 ? `usually every ${s(Number(m.gap), "day")}` : "";
  const CARDS = [
    ["bag", "Left in the bag", "Added these in the last 30 days and hasn't ordered since. They may have taken some back out.", m => {
      const v = m.items.reduce((n, i) => n + (PRICE[i.key] || 0) * i.qty, 0);
      return row(m, `${esc(list(m.items.map(i => `${prod(i.key, i.name)} ×${i.qty}`), 4))}<br>Added ${ago(m.at)}`, v ? `about<br>${money(v)}` : ""); }],
    ["looking", "Looking but not buying", "Came back to the same product in the last 30 days without ordering it.", m =>
      row(m, `${esc(list(m.items.map(i => `${i.name || "a product"} (${i.visits > 1 ? s(i.visits, "visit") : s(i.views, "view")})`), 3))}<br>Last looked ${ago(m.at)}`)],
    ["best", "Best customers", "Most spent on paid orders, all time.", m => row(m, [s(m.orders, "order"), usual(m), `last ${ago(m.at)}`].filter(Boolean).join(" · "), money(m.spent))],
    ["quiet", "Gone quiet", "Bought before, but it's been longer than usual since the last order.", m => row(m, [`last order ${ago(m.at)}`, usual(m), s(m.orders, "order")].filter(Boolean).join(" · "), money(m.spent))]
  ];
  const SHOW = 8;
  function render(box) {
    box.innerHTML = `<h2 class="serif osec">Who to follow up with</h2><p class="muted small pplhint">Tap a name to see what they've been doing.</p>
${CARDS.map(([k, t, d, f]) => { const a = data[k] || [], cut = all.has(k) ? a : a.slice(0, SHOW);
      return `<details class="mkcard ppl" data-pplc="${k}"${open.has(k) ? " open" : ""}><summary><b>${t}</b><span class="gchip${a.length ? " ok" : ""}">${a.length}</span></summary><p class="muted small">${d}</p>${cut.map(f).join("") || `<p class="muted small">Nobody right now.</p>`}${a.length > cut.length ? `<button type="button" class="btn ghost sm wide" data-pplall="${k}">Show all ${a.length}</button>` : ""}</details>`; }).join("")}`;
    box.querySelectorAll("[data-pplc]").forEach(d => d.addEventListener("toggle", () => d.open ? open.add(d.dataset.pplc) : open.delete(d.dataset.pplc)));
  }
  async function draw(box, names) {
    if (!box) return; NAMES = names || {};
    const [r, ps] = await Promise.all([P.client().rpc("ppu_insights_people", { p_days: 30 }), P.allProducts().catch(() => [])]);
    if (!box.isConnected) return;
    if (r.error) { box.innerHTML = `<p class="muted small">Couldn't load who to follow up with: ${esc(r.error.message)}</p>`; return; }
    PRICE = Object.fromEntries((ps || []).map(p => [p.product_key, Number(P.unitPrice(p)) || 0])); data = r.data || {}; render(box);
  }

  /* one member, newest first: each visit in one block, with their orders in between */
  const PAGES = { index: "Home", "": "Home", cart: "Bag", catalog: "Shop", account: "My account", kit: "Build a kit", rewards: "Rewards", login: "Sign in", register: "Sign up", vendor: "Partner portal", coa: "Lab reports", rate: "Rate an order", install: "Install the app" };
  const page = p => { const k = String(p || "").replace(/^\//, "").replace(/[?#].*$/, "").replace(/\.html$/, ""); if (k in PAGES) return PAGES[k]; const n = k.replace(/-(?:pstp|pp)\d{5,}$/i, ""); return /^pp-/.test(n) ? n.toUpperCase() : n.replace(/-/g, " ").replace(/^\w/, c => c.toUpperCase()); };
  function visits(ev) {
    const m = new Map(); ev.forEach(e => { if (!m.has(e.session)) m.set(e.session, []); m.get(e.session).push(e); });
    return [...m.values()].map(v => {
      v.sort((a, b) => new Date(a.at) - new Date(b.at));
      const tally = (evn, f, w = () => 1) => { const c = new Map(); v.filter(e => e.event === evn).forEach(e => { const k = f(e); if (k) c.set(k, (c.get(k) || 0) + w(e)); }); return [...c.entries()].map(([k, n]) => n > 1 ? `${k} ×${n}` : k); };
      const has = evn => v.some(e => e.event === evn), shown = new Set(v.filter(e => e.event === "product_view").map(e => e.path));
      const views = tally("product_view", e => e.product_key && prod(e.product_key)), adds = tally("add_to_bag", e => e.product_key && prod(e.product_key), e => Math.max(1, Number(e.qty) || 1)), terms = tally("search", e => e.term);
      const pages = [...new Set(v.filter(e => e.event === "page_view" && !shown.has(e.path)).map(e => page(e.path)))], lines = [];
      if (has("signup")) lines.push(["Signed up", "", 1]);
      if (terms.length) lines.push(["Searched", terms.join(", ")]);
      if (views.length) lines.push(["Looked at", views.join(", ")]);
      if (adds.length) lines.push(["Added to bag", adds.join(", "), 1]);
      if (has("order_placed")) lines.push(["Placed an order", "", 1]); else if (has("checkout_start")) lines.push(["Started checkout,", "didn't finish", 1]);
      if (pages.length) lines.push(["Pages", pages.join(", ")]);
      const a = v[0].at, l = v[v.length - 1], b = l.at, dev = l.app ? "app" : { desktop: "computer", mobile: "phone", tablet: "tablet" }[l.device];
      return { at: b, html: `<div class="pplv"><small>${esc(day(a))} · ${clock(a)}${clock(a) === clock(b) ? "" : ` to ${clock(b)}`}${dev ? ` · ${dev}` : ""}</small>${lines.map(([k, t, hi]) => `<div${hi ? ' class="hi"' : ""}><b>${k}</b>${t ? ` ${esc(t)}` : ""}</div>`).join("")}</div>` };
    });
  }
  async function person(id) {
    const { data: d, error } = await P.client().rpc("ppu_member_timeline", { p_user: id });
    if (error || !d) { P.toast("Couldn't load their activity: " + (error?.message || "try again")); return; }
    const who = d.person || {}, name = who.name || who.email || "Member", paid = d.orders.filter(o => o.paid && !/cancel|reject|refund/i.test(o.status || "")), v = visits(d.events);
    const feed = [...v, ...d.orders.map(o => ({ at: o.at, html: `<button type="button" class="pplv pplo" data-ord="${esc(o.id)}"><small>${esc(day(o.at))} · ${clock(o.at)}</small><div class="hi"><b>Order ${esc(o.no || "")}</b> · ${money(o.total)} · ${esc(o.status || "")}${o.paid ? "" : " · not paid"}</div>${o.items ? `<div>${esc(o.items)}</div>` : ""}</button>` }))].sort((a, b) => new Date(b.at) - new Date(a.at));
    let n = 15;
    const w = P.sheet(`<div class="osheet"><div class="oshead"><div><small class="muted">${esc(who.kind || "Customer")}${d.joined ? ` · joined ${esc(P.fmtDate(d.joined))}` : ""}</small><h2 class="serif">${esc(name)}</h2></div></div>
<div class="tiles"><div class="tile"><small>Paid orders</small><b>${paid.length}</b><span class="muted small">${money(paid.reduce((t, o) => t + Number(o.total || 0), 0))}</span></div><div class="tile"><small>Visits, 90 days</small><b>${v.length}${d.events.length >= 400 ? "+" : ""}</b><span class="muted small">${v.length ? `last ${ago(d.events[0].at)}` : "none"}</span></div></div>
<button class="btn ghost sm wide" type="button" data-pplcust style="margin-top:12px">Open customer page</button>${window.PPUPopup ? `<p style="margin:8px 0 0">${window.PPUPopup.button({ user: id, name })}</p>` : ""}
<h3 class="kick" style="margin-top:18px">Activity</h3><div data-pplfeed></div><p class="muted small">Shows visits where they were signed in, or used a phone or computer only they sign in on.</p></div>`, { label: name });
    w.classList.add("full");
    const box = w.querySelector("[data-pplfeed]"), show = () => { box.innerHTML = feed.length ? feed.slice(0, n).map(f => f.html).join("") + (feed.length > n ? `<button type="button" class="btn ghost sm wide" data-pplmore>Show older</button>` : "") : `<p class="muted small">Nothing recorded yet.</p>`; }; show();
    w.addEventListener("click", async e => {
      if (e.target.closest("[data-pplmore]")) { n += 25; show(); return; }
      const c = e.target.closest("[data-pplcust]"); if (!c) return;
      c.disabled = true; try { await window.PSTOps.customersPane(document.createElement("div")); await window.PSTOps.openCustomer("online:" + id); } catch { /* said below */ }
      if (w.isConnected) { c.disabled = false; P.toast("They don't have a customer page yet."); }
    });
  }
  document.addEventListener("click", async e => {
    const a = e.target.closest?.("[data-pplall]"); if (a) { all.add(a.dataset.pplall); render(a.closest("[data-ppllist]")); return; }
    const b = e.target.closest?.("[data-ppl]"); if (b) { b.disabled = true; try { await person(b.dataset.ppl); } finally { b.disabled = false; } }
  });
  window.PPUPeople = { draw, person };
})();
