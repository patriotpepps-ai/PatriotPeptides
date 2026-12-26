/* Patriot Peptides USA · owner app: Gold Standard's shared test pools (Dec 26 2026, Jeff). More → Gold Standard lab → Shared pools.
   Reads through the pst-gsa server function (owners only). Joining and paying always happen on Gold Standard's own page. */
(() => {
  const P = window.PST, esc = P.esc, GROUP = "https://www.goldstandardanalytics.com/group-testing";
  const usd = c => (Number(c || 0) / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  const clean = s => String(s || "").replace(/\b(?:(?:bacteriostatic|bac|sterile)\s+)?water\b/gi, "PP-BAC-W"); // Jeff never uses that word
  // test names, panel names, titles and closing times are written the way Gold Standard's own pool cards write them (checked Dec 26 2026)
  const TEST = { "net-content": "Net content", "impurity-breakdown": "Impurity breakdown", fentanyl: "Fentanyl-analog screen", endotoxin: "Endotoxin, USP <85>", heavy: "Heavy metals", "heavy-extreme": "Heavy Metals Extreme", sterility: "Sterility, USP <71>", "vial-vacuum": "Container closure integrity", ph: "pH", solubility: "Solubility / stability", pesticide: "Pesticide residues", mycotoxin: "Mycotoxins" };
  const label = t => clean(TEST[t] || String(t).replace(/-/g, " ").replace(/^./, c => c.toUpperCase()));
  const BRONZE = ["net-content", "impurity-breakdown"], SILVER = [...BRONZE, "fentanyl", "endotoxin", "heavy"], GOLD = [...SILVER, "sterility", "vial-vacuum", "ph", "solubility"];
  function panel(p) {
    const t = p.tests || [], has = x => t.includes(x) || (x === "heavy" && t.includes("heavy-extreme")), pep = p.category === "peptides" && !/water/i.test((p.compounds || []).join(" "));
    const hit = pep && [["Gold", GOLD], ["Silver", SILVER], ["Bronze", BRONZE]].find(x => x[1].every(has)), rest = t.filter(x => x !== "identity-purity-content" && !(hit && hit[1].includes(x))).map(label);
    return pep ? `${hit ? hit[0] : "Purity and identity"} panel${rest.length ? ` with ${rest.join("; ")}` : ""}` : rest.join("; ");
  }
  const title = p => { const c = (p.compounds || []).join(", "), t = String(p.title || ""); return clean(!t || t === `${c} — ${p.category}` ? c || t || p.code : t); };
  const sum = p => { const n = Number(p.targetContributors), fee = Number(p.feeCents); if (!(n > 0) || !(p.panelTotalCents > 0) || !(fee >= 0)) return "";
    return `${p.shippingCents ? `(${usd(p.panelTotalCents)} + ${usd(p.shippingCents)} shipping label)` : usd(p.panelTotalCents)} ÷ ${n} = ${usd(p.shareCents - fee)}, plus ${usd(fee)} collection fee`; };
  let el = null, api = null, d = null, showHidden = false, showOld = false;

  const left = p => {
    const md = x => new Date(x).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" }), at = new Date(p.deadlineAt), ms = at - Date.now();
    if (p.status === "ordered") return `Ordered${p.orderNumber ? ` · ${esc(p.orderNumber)}` : ""}`; if (p.status === "filled") return `Filled${p.filledAt ? ` ${md(p.filledAt)}` : ""}`;
    if (p.status === "cancelled") return "Cancelled"; if (p.status === "expired") return `Expired ${md(at)}`; if (!(ms > 0)) return "Deadline passed";
    const D = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4), when = at.toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    return `Closes in ${D ? `${D}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`} · ${esc(when)} Central`;
  };
  const link = p => /^https:\/\/www\.goldstandardanalytics\.com\//.test(p.joinUrl || "") ? p.joinUrl : `${GROUP}#pool/${encodeURIComponent(p.code)}`;
  // one list: pools Gold Standard says he's in, plus the ones he marked himself
  function rows() {
    const by = new Map(); const at = c => by.get(c) || by.set(c, { code: c, payments: [] }).get(c);
    d.open.forEach(p => { at(p.code).pool = p; }); d.saved.forEach(s => { const r = at(s.code); r.pool = r.pool || s.pool; r.payments = s.payments || []; r.joined = s.joined; r.hidden = s.hidden; });
    d.mine.forEach(p => { const r = at(p.code); r.pool = p; r.share = p.myShare; r.role = p.role; }); return [...by.values()].filter(r => r.pool?.code);
  }
  // cancelled or expired with nothing paid by him: Gold Standard keeps every one ever started, so these fold away
  const over = r => ["cancelled", "expired"].includes(r.pool.status) && !r.joined && !r.payments.length && !["paid", "refunded"].includes(r.share?.status);
  const isIn = r => r.joined || r.role === "organizer" || ["pending", "paid"].includes(r.share?.status);
  function card(r) {
    const p = r.pool, inn = isIn(r), sh = r.share, live = p.status === "open" && new Date(p.deadlineAt) > Date.now();
    const pill = over(r) ? ["Closed", "bad"] : r.role === "organizer" ? ["Yours", "ok"] : sh?.status === "pending" && !r.payments.length ? ["Not paid yet", "bad"] : inn ? ["Joined", "ok"] : null;
    return `<article class="osheet" data-pool="${esc(p.code)}" style="border:1px solid var(--line);border-radius:10px;padding:14px${inn ? ";border-left:3px solid #C8102E" : ""}"><div class="emhd" style="margin:0">${pill ? `<span class="opill ${pill[1]}">${pill[0]}</span>` : `<small class="muted">${esc(p.code)}</small>`}<button class="btn ghost sm" type="button" data-phide="${r.hidden ? 0 : 1}">${r.hidden ? "Show" : "Hide"}</button></div>
<h3 class="serif" style="margin:0;overflow-wrap:anywhere">${esc(title(p))}</h3>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div><small class="muted">Each share</small><br><b>${usd(p.shareCents)}</b><br><small class="muted">${p.shippingCents ? "label and fee included" : "fee included"}</small></div><div><small class="muted">Spots</small><br><b>${Number(p.paidShares || 0)} of ${Number(p.targetContributors || 0)} paid</b>${p.pendingShares ? `<br><small class="muted">${Number(p.pendingShares)} pending</small>` : ""}</div></div>
<p class="small" style="margin:0">${panel(p) ? `${esc(panel(p))}<br>` : ""}${left(p)}</p>
${sum(p) || p.organizerLabel ? `<details class="small muted"><summary>Details</summary><p style="margin:6px 0 0">${[sum(p), p.organizerLabel ? `Organizer: ${esc(p.organizerLabel)}` : "", esc(p.code)].filter(Boolean).join("<br>")}</p></details>` : ""}
${sh?.status === "paid" ? `<p class="small okc" style="margin:0">Gold Standard shows your ${usd(sh.amountCents)} share as paid.</p>` : ""}${r.payments.map(x => `<div class="small" style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--line);border-radius:6px"><span style="min-width:0;overflow-wrap:anywhere">${esc(x.who)} paid ${usd(x.cents)}${x.method ? ` · ${esc(x.method)}` : ""}</span><button class="btn ghost sm" type="button" data-punpay="${esc(x.id)}" aria-label="Remove ${esc(x.who)}'s payment">Remove</button></div>`).join("")}
${live && inn && need(p) ? `<button class="btn primary wide" type="button" data-pinvite>Invite people (${need(p)} more needed)</button>` : ""}${p.status === "ordered" && r.role === "organizer" ? `<button class="btn primary wide" type="button" data-plab>See the lab order</button>` : ""}
<a class="btn ${live && !inn ? "primary" : "ghost"} wide" href="${esc(link(p))}" target="_blank" rel="noopener">Open on Gold Standard</a>
${over(r) ? "" : `<button class="btn ghost wide" type="button" data-ppay>${r.payments.length ? "Log another payment" : inn ? "Log a payment" : "We joined this one"}</button>`}${r.joined && !r.payments.length && !sh && r.role !== "organizer" ? `<button class="linkish" type="button" data-pleave>We're not in this one</button>` : ""}</article>`;
  }
  const need = p => Math.max(0, Number(p.targetContributors || 0) - Number(p.paidShares || 0));
  const invite = p => `Want to split a lab test with me? It's ${title(p)}${panel(p) ? ` (${panel(p)})` : ""} at Gold Standard Analytics. Your share is ${usd(p.shareCents)}, and we need ${need(p)} more ${need(p) === 1 ? "person" : "people"} by ${new Date(p.deadlineAt).toLocaleDateString("en-US", { timeZone: "America/Chicago", weekday: "long", month: "long", day: "numeric" })}. Everyone who pays gets the certificate. Shares are final, so there's no refund if it doesn't fill.\n\nJoin here: ${link(p)}`;
  function inviteSheet(r) {
    const w = P.sheet(`<div class="osheet"><h2 class="serif">Invite people</h2><p class="muted small" style="margin:0">${esc(title(r.pool))}. Change the words if you like. ${r.pool.visibility === "private" ? "Anyone with this link can join, so only send it to people you want in." : ""}</p><label>Message<textarea rows="9" data-pmsg>${esc(invite(r.pool))}</textarea></label>
<button class="btn primary wide" type="button" data-ptext>Text it</button>${navigator.share ? `<button class="btn ghost wide" type="button" data-pshare>Send another way</button>` : ""}<button class="btn ghost wide" type="button" data-pcopy>Copy</button></div>`, { label: "Invite people" });
    const msg = () => w.querySelector("[data-pmsg]").value;
    w.addEventListener("click", async e => {
      if (e.target.closest("[data-ptext]")) location.href = `sms:${/iphone|ipad/i.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(msg())}`;
      else if (e.target.closest("[data-pshare]")) { try { await navigator.share({ text: msg() }); } catch (er) { if (er?.name !== "AbortError") P.toast("Couldn't open sharing. Use Copy."); } }
      else if (e.target.closest("[data-pcopy]")) { try { await navigator.clipboard.writeText(msg()); P.toast("Copied"); } catch { P.toast("Couldn't copy"); } }
    });
  }
  function draw() {
    const all = rows(), seen = all.filter(r => !r.hidden), hid = all.filter(r => r.hidden), old = seen.filter(r => isIn(r) && over(r)), mine = seen.filter(r => isIn(r) && !over(r)).sort((a, b) => (a.pool.status === "open" ? 0 : 1) - (b.pool.status === "open" ? 0 : 1) || String(a.pool.deadlineAt).localeCompare(String(b.pool.deadlineAt))), openNow = seen.filter(r => !isIn(r) && r.pool.status === "open" && new Date(r.pool.deadlineAt) > Date.now());
    const grid = l => `<div class="rtable">${l.map(card).join("")}</div>`;
    el.innerHTML = `<p class="muted small">Split the cost of one lab test. You join and pay on Gold Standard's site. You pay your share now, and <b>shares are final</b>: no refund, even if the pool doesn't fill by its deadline.</p>
${!d.access ? `<div class="notice" style="border-color:#C8102E"><b>One more step to turn this on</b><br>Your Gold Standard key isn't allowed to read pools yet. A new key with pools turned on fixes it.<button type="button" class="btn primary wide" data-pkey style="margin-top:10px">Add the new key</button></div>` : d.error ? `<p class="notice err">Gold Standard: ${esc(d.error)}</p>` : ""}
<h2 class="serif osec">Pools we're in <span class="muted small">(${mine.length})</span></h2>${mine.length ? grid(mine) : `<p class="muted small">None yet. Pools you join show up here.</p>`}
<h2 class="serif osec">Open pools <span class="muted small">(${openNow.length})</span></h2>${openNow.length ? grid(openNow) : `<p class="muted small">${d.access && !d.error ? "No public pools are open right now." : "Open pools show here once Gold Standard is connected for pools."}</p>`}
<div class="pmtop" style="margin-top:14px"><button class="btn ghost" type="button" data-padd>Add a pool by code</button>${old.length ? `<button class="btn ghost" type="button" data-pold>${showOld ? "Close old pools" : `Old closed pools (${old.length})`}</button>` : ""}${hid.length ? `<button class="btn ghost" type="button" data-phid>${showHidden ? "Close hidden" : `Hidden pools (${hid.length})`}</button>` : ""}</div>${showOld && old.length ? `<h2 class="serif osec">Old closed pools</h2>${grid(old)}` : ""}${showHidden && hid.length ? `<h2 class="serif osec">Hidden pools</h2>${grid(hid)}` : ""}`;
  }
  async function pane(root, call) {
    el = root; api = call; el.innerHTML = `<p class="muted small">Loading…</p>`;
    try { d = await api("pools"); } catch (e) { d = null; if (root.isConnected) root.innerHTML = `<p class="notice err">${esc(e.message)}</p>`; return; }
    if (root.isConnected && el === root) draw();
  }
  const again = async () => { d = await api("pools"); if (el.isConnected) draw(); };

  function paySheet(r) {
    const w = P.sheet(`<form class="osheet"><h2 class="serif">Log a payment</h2><p class="muted small">${esc(title(r.pool))}. This is only your own record. It doesn't pay Gold Standard.</p>
<label>Who paid<input name="who" required maxlength="60" autocomplete="off"></label><label>Amount<input name="amt" required inputmode="decimal" value="${(Number(r.pool.shareCents || 0) / 100).toFixed(2)}"></label>
<label>How<select name="how"><option>Card</option><option>Venmo</option><option>Bank transfer</option><option>Cash</option><option>Other</option></select></label>
<button class="btn primary wide" type="submit">Save</button>${isIn(r) ? "" : `<button class="btn ghost wide" type="button" data-pjoin>Joined, no payment yet</button>`}<p class="status" role="status"></p></form>`, { label: "Log a payment" });
    const f = w.querySelector("form"), st = w.querySelector(".status");
    const go = async (act, body) => { const bs = [...f.querySelectorAll("button")]; bs.forEach(b => b.disabled = true); st.className = "status"; st.textContent = "Saving…"; try { await api(act, { code: r.pool.inviteCode || r.code, ...body }); P.closeSheet?.(); P.toast("Saved"); await again().catch(() => {}); } catch (er) { st.textContent = er.message; st.className = "status bad"; bs.forEach(b => b.disabled = false); } };
    f.addEventListener("submit", e => { e.preventDefault(); const n = Number(f.amt.value.replace(/[$,\s]/g, "")); if (!(n > 0)) { st.textContent = "Enter the amount that was paid."; st.className = "status bad"; return; } go("pool_pay", { who: f.who.value.trim(), cents: Math.round(n * 100), method: f.how.value }); });
    f.querySelector("[data-pjoin]")?.addEventListener("click", () => go("pool_save", { joined: true, hidden: false }));
  }
  function addSheet() {
    const w = P.sheet(`<form class="osheet"><h2 class="serif">Add a pool</h2><p class="muted small">Paste the pool code or invite link. A private pool needs the full invite link.</p><label>Code or link<input name="ref" required placeholder="GSA-POOL-7K2Q" autocapitalize="off" autocomplete="off"></label><button class="btn primary wide" type="submit">Add to Pools we're in</button><p class="status" role="status"></p></form>`, { label: "Add a pool" });
    w.querySelector("form").addEventListener("submit", async e => { e.preventDefault(); const st = w.querySelector(".status"), b = w.querySelector("[type=submit]"); b.disabled = true; st.className = "status"; st.textContent = "Checking with Gold Standard…"; try { await api("pool_save", { ref: e.target.ref.value.trim(), joined: true, hidden: false }); P.closeSheet?.(); P.toast("Added"); await again().catch(() => {}); } catch (er) { st.textContent = er.message; st.className = "status bad"; b.disabled = false; } });
  }
  function keySheet() {
    const w = P.sheet(`<form class="osheet"><h2 class="serif">New lab key</h2><ol class="small" style="margin:0;padding-left:20px"><li>Sign in to <a class="linkish" href="https://www.goldstandardanalytics.com" target="_blank" rel="noopener">Gold Standard</a> and open <b>Account</b>, then <b>Developer API</b>.</li><li>Make a new key and turn on these permissions: <b style="overflow-wrap:anywhere">catalog:read, quotes:write, orders:read, orders:write, shipments:read, results:read, webhooks:read, webhooks:write, pools:read</b>.</li><li>Copy the key and paste it here. Don't send it to anyone.</li></ol>
<label>New key<input name="key" type="password" required autocomplete="off" autocapitalize="off" spellcheck="false"></label><button class="btn primary wide" type="submit">Check and save</button><p class="status" role="status"></p></form>`, { label: "New Gold Standard key" });
    w.querySelector("form").addEventListener("submit", async e => { e.preventDefault(); const st = w.querySelector(".status"), b = w.querySelector("[type=submit]"); b.disabled = true; st.className = "status"; st.textContent = "Checking with Gold Standard…"; try { await api("set_key", { key: e.target.key.value.trim() }); P.closeSheet?.(); P.toast("Pools are on"); await again().catch(() => {}); } catch (er) { st.textContent = er.message; st.className = "status bad"; b.disabled = false; } });
  }
  document.addEventListener("click", async e => {
    if (!el || !d || !el.contains(e.target)) return; const b = e.target.closest("button"); if (!b) return;
    if (b.matches("[data-padd]")) return addSheet(); if (b.matches("[data-pkey]")) return keySheet(); if (b.matches("[data-pold]")) { showOld = !showOld; return draw(); } if (b.matches("[data-phid]")) { showHidden = !showHidden; return draw(); }
    const c = b.closest("[data-pool]"), r = c && rows().find(x => x.code === c.dataset.pool); if (!r) return;
    if (b.matches("[data-pinvite]")) return inviteSheet(r); if (b.matches("[data-plab]")) { document.querySelector('[data-gtab="lab"]')?.click(); return scrollTo(0, 0); }
    if (b.matches("[data-ppay]")) return paySheet(r);
    const ref = { code: r.pool.inviteCode || r.code }, act = b.matches("[data-phide]") ? ["pool_save", { ...ref, hidden: b.dataset.phide === "1" }] : b.matches("[data-pleave]") ? ["pool_save", { ...ref, joined: false }] : b.matches("[data-punpay]") ? ["pool_unpay", { ...ref, id: b.dataset.punpay }] : null;
    if (!act) return; if (act[0] === "pool_unpay" && !confirm("Remove this payment from your records?")) return;
    b.disabled = true; try { await api(...act); await again(); } catch (er) { P.toast(er.message); b.disabled = false; }
  });
  window.PPUPools = { pane };
})();
