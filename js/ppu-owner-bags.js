/* Patriot Peptides USA · owner app: Insights, what's in visitors' bags right now (Dec 31 2026, Jeff).
   Signed in or not. Reads ppu_visitor_bags (owners only, read-only); the store keeps it current (sendBag in pst-core.js). */
(function () {
  "use strict";
  const P = window.PST, { esc, money } = P, SHOW = 8, open = new Set();
  let NAMES = {}, PRICE = {}, all = false, timer = null, rows = [];
  const s = (n, w) => `${n} ${w}${Number(n) === 1 ? "" : "s"}`, nm = k => NAMES[k] || k;
  const ago = t => { const m = Math.floor((Date.now() - new Date(t)) / 6e4); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${s(Math.floor(m / 60), "hour")} ago` : `${s(Math.floor(m / 1440), "day")} ago`; };
  const worth = b => b.items.reduce((n, i) => n + (PRICE[i.key] || 0) * i.qty, 0);
  const list = (a, n) => a.slice(0, n).join(", ") + (a.length > n ? ` and ${a.length - n} more` : "");
  const id = b => `${b.user_id || ""}|${b.updated_at}`;
  function card(b) {
    const who = b.name || b.email, dev = b.app ? "app" : { desktop: "computer", mobile: "phone", tablet: "tablet" }[b.device], v = worth(b);
    const looked = (b.looked || []).filter(k => !b.items.some(i => i.key === k)).map(nm);
    const chips = `${b.now ? ` <span class="gchip ok">On now</span>` : ""}${b.checkout ? ` <span class="gchip">Started checkout</span>` : ""}${b.kind && b.kind !== "Customer" ? ` <span class="gchip">${esc(b.kind)}</span>` : ""}`;
    return `<details data-bag="${esc(id(b))}"${open.has(id(b)) ? " open" : ""} style="padding:11px 0;border-top:1px solid var(--line)"><summary style="cursor:pointer;overflow-wrap:anywhere"><b>${who ? `${b.probably ? "Probably " : ""}${esc(who)}` : "Visitor, not signed in"}</b>${chips}
<br><small>${s(b.items.reduce((n, i) => n + i.qty, 0), "item")}${v ? ` · about ${money(v)}` : ""} · ${b.now ? "here now" : `last here ${ago(b.last_seen)}`}</small></summary>
<div style="padding:8px 0 0 14px;overflow-wrap:anywhere">${b.items.map(i => `<div style="display:flex;justify-content:space-between;gap:12px;padding:3px 0"><span>${esc(nm(i.key))} ×${i.qty}</span>${PRICE[i.key] ? `<span style="white-space:nowrap">${money(PRICE[i.key] * i.qty)}</span>` : ""}</div>`).join("")}
<p class="muted small" style="margin:8px 0 0">Bag last changed ${ago(b.updated_at)}<br>${[s(b.visits, "visit") + " in 30 days", dev, b.came_from ? `came from ${esc(b.came_from)}` : ""].filter(Boolean).join(" · ")}${looked.length ? `<br>Also looked at: ${esc(list(looked, 8))}` : ""}${b.searched?.length ? `<br>Searched for: ${esc(list(b.searched, 6))}` : ""}</p>
${b.user_id ? `<p style="margin:8px 0 0"><button type="button" class="btn ghost sm" data-ppl="${esc(b.user_id)}">See activity</button>${b.now && !b.probably && window.PPUPopup ? ` ${window.PPUPopup.button({ user: b.user_id, name: who })}` : ""}</p>` : ""}</div></details>`;
  }
  function render(box) {
    const tot = rows.reduce((n, b) => n + worth(b), 0), pop = new Map();
    rows.forEach(b => b.items.forEach(i => { const x = pop.get(i.key) || { bags: 0, qty: 0 }; x.bags++; x.qty += i.qty; pop.set(i.key, x); }));
    const top = [...pop].sort((a, b) => b[1].bags - a[1].bags || b[1].qty - a[1].qty).slice(0, 5), cut = all ? rows : rows.slice(0, SHOW);
    box.innerHTML = `<h3 class="kick">In bags right now (${rows.length})</h3>${rows.length ? `<p class="muted small">${tot ? `About ${money(tot)} at regular prices, from the last 30 days. ` : ""}Tap one to see what's in it.</p>
${rows.length > 1 ? `<p class="small" style="overflow-wrap:anywhere"><b>In the most bags:</b> ${top.map(([k, x]) => `${esc(nm(k))} (${s(x.bags, "bag")})`).join(", ")}</p>` : ""}
${cut.map(card).join("")}${rows.length > cut.length ? `<button type="button" class="btn ghost sm wide" data-bagall>Show all ${rows.length}</button>` : ""}` : `<p class="muted small">No bags yet. Each one shows here once that shopper opens the store or adds something.</p>`}`;
    box.querySelectorAll("[data-bag]").forEach(d => d.addEventListener("toggle", () => d.open ? open.add(d.dataset.bag) : open.delete(d.dataset.bag)));
    box.querySelector("[data-bagall]")?.addEventListener("click", () => { all = true; render(box); });
  }
  async function draw(box, names) {
    clearTimeout(timer); if (!box) return; NAMES = names || {};
    if (document.hidden) { timer = setTimeout(() => { if (box.isConnected && !box.closest("[hidden]")) draw(box, names); }, 5000); return; } // in the background: wait, ask nothing
    const [r, ps] = await Promise.all([P.client().rpc("ppu_visitor_bags", { p_days: 30 }), Object.keys(PRICE).length ? null : P.allProducts().catch(() => [])]);
    if (!box.isConnected) return;
    if (ps) PRICE = Object.fromEntries(ps.map(p => [p.product_key, Number(P.unitPrice(p)) || 0]));
    timer = setTimeout(() => { if (box.isConnected && !box.closest("[hidden]")) draw(box, names); }, 30000);
    if (r.error) { box.innerHTML = `<h3 class="kick">In bags right now</h3><p class="muted small">Couldn't load this: ${esc(r.error.message)}</p>`; return; }
    rows = r.data || []; render(box);
  }
  window.PPUBags = { draw };
})();
