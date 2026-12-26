/* Patriot Peptides USA · owner app: Gold Standard lab (ported from Pep Shop Texas v545 + v546, Nov 6 2026)
   More → Gold Standard lab. Everything goes through the pst-gsa server function (owners only):
   - Connect once: Gold Standard then tells the shop the moment a certificate is published.
   - Needs you: certificates the server couldn't place by item # (pick the product, or "Not ours").
   - Certificates: what came back and where it went (on a product, didn't pass, withdrawn).
   - Order a test: pick products, tests and speed, see the price with the shipping label, pay by card.
     Each sample's lot is written as "<product code> · <vendor lot>" (e.g. PP-2-TZ-20MG · L2409), so the certificate finds its product by itself. */
(() => {
  const P = window.PST, esc = P.esc;
  const usd = c => (Number(c || 0) / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  const compoundOf = p => window.PSTGSA ? PSTGSA.compoundOf(p.display_name) : String(p.display_name || ""); // Jeff's code names → Gold Standard's (ALIAS in pst-gsa.js)
  const pname = p => p ? `${p.display_name}${p.strength ? ` ${p.strength}` : ""}` : "";
  let el = null, prods = [], byKey = {};

  async function api(action, body = {}) {
    const { data } = await P.client().auth.getSession(); const t = data?.session?.access_token;
    if (!t) throw new Error("Sign in to the owner app first.");
    const r = await fetch(`${P.CFG.url}/functions/v1/pst-gsa`, { method: "POST", headers: { "Content-Type": "application/json", apikey: P.CFG.key, Authorization: `Bearer ${t}` }, body: JSON.stringify({ action, ...body }) }).catch(() => null);
    if (!r) throw new Error("Couldn't reach the server. Check your connection.");
    if (r.status === 404) throw new Error("The Gold Standard connection isn't installed on the server yet.");
    const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.error || `Something went wrong (${r.status}).`); e.code = j.code; e.details = j.details; throw e; } return j;
  }

  const PILL = { attached: ["On the site", "ok"], suggested: ["Needs you", "pend"], unmatched: ["Needs you", "pend"], failed: ["Didn't pass", "bad"], retracted: ["Withdrawn", "bad"], dismissed: ["Hidden", "pend"] };
  const STATUS = { placed: "Placed", submitted: "Placed", received: "At the lab", published: "Done", invoice_sent: "Waiting on payment", overdue: "Payment overdue", paid: "Paid", label_generated: "Label ready", in_transit: "On the way to the lab", sample_received: "At the lab", in_lab: "Testing", reporting: "Writing the report", completed: "Done" };

  // Dec 26 2026 (Jeff): two tabs. Shared pools (ppu-owner-pools.js) first; a certificate that needs him opens the other one
  function pane(root) {
    if (root === el) return lab(root);
    root.innerHTML = `<div class="hask" role="tablist" style="margin:0 0 14px;flex-wrap:nowrap"><button class="btn sm" style="flex:1" type="button" role="tab" data-gtab="pools">Shared pools</button><button class="btn sm" style="flex:1" type="button" role="tab" data-gtab="lab">Orders &amp; COAs</button></div><div data-gpools></div><div data-glab hidden></div>`;
    const show = k => { root.querySelectorAll("[data-gtab]").forEach(b => { const on = b.dataset.gtab === k; b.classList.toggle("primary", on); b.classList.toggle("ghost", !on); b.setAttribute("aria-selected", on); }); root.querySelector("[data-gpools]").hidden = k !== "pools"; root.querySelector("[data-glab]").hidden = k !== "lab"; };
    let picked = false; root.querySelectorAll("[data-gtab]").forEach(b => b.addEventListener("click", () => { picked = true; show(b.dataset.gtab); }));
    show("pools"); window.PPUPools?.pane(root.querySelector("[data-gpools]"), api);
    return lab(root.querySelector("[data-glab]")).then(n => { if (n && !picked) show("lab"); });
  }
  async function lab(root) {
    el = root; el.innerHTML = `<p class="muted small">Loading…</p>`;
    let s; try { [s, prods] = await Promise.all([api("status"), P.products().catch(() => [])]); } catch (e) { el.innerHTML = `<p class="notice err">${esc(e.message)}</p>`; return; }
    byKey = Object.fromEntries(prods.map(p => [p.product_key, p]));
    const sorted = [...prods].sort((a, b) => pname(a).localeCompare(pname(b)));
    const need = s.coas.filter(c => ["suggested", "unmatched"].includes(c.status)), rest = s.coas.filter(c => !["suggested", "unmatched"].includes(c.status));
    const opts = (cands) => { const c = (cands || []).filter(k => byKey[k]); return `<option value="">Pick the product…</option>${c.length ? `<optgroup label="Best matches">${c.map(k => `<option value="${esc(k)}">${esc(pname(byKey[k]))} · ${esc(k)}</option>`).join("")}</optgroup>` : ""}<optgroup label="All products">${sorted.map(p => `<option value="${esc(p.product_key)}">${esc(pname(p))} · ${esc(p.product_key)}</option>`).join("")}</optgroup>`; };
    const cert = c => { const f = /^GSA-\d{4}-\d+-\d+-\d+$/.test(c.accession || "") && byKey[c.product_key] && /^\/?coa\//.test(byKey[c.product_key].coa_url || "") ? byKey[c.product_key].coa_url : ""; return f ? `<a class="linkish" href="${esc(f)}" target="_blank" rel="noopener">${esc(c.accession)} · PDF ↗</a>` : cert0(c); }, cert0 = c => `<a class="linkish" href="https://www.goldstandardanalytics.com/coa/${esc(c.accession)}" target="_blank" rel="noopener">${esc(c.accession)} ↗</a>`;
    el.innerHTML = `
${!s.keySet ? `<p class="notice err">The Gold Standard key isn't on the server yet (GSA_API_KEY). Send Mike the API key from your Gold Standard account and he'll add it. Lab report links with a GSA number already work on the shop without it.</p>` : s.accountError ? `<p class="notice err">Gold Standard: ${esc(s.accountError)}</p>` : ""}
${s.keySet && !s.connected ? `<div class="osheet"><b>Connect to Gold Standard</b><p class="muted small">One time. After this, Gold Standard tells your shop the moment a certificate is published, and it goes on the right product by itself when the lot has the product code.</p><button class="btn primary wide" type="button" data-gconnect>Connect</button><p class="status" data-gst role="status"></p></div>` : s.connected ? `<p class="small okc">Connected. New certificates arrive here by themselves.</p>` : ""}
${need.length ? `<h2 class="serif osec">Needs you <span class="muted small">(${need.length})</span></h2>${need.map(c => `<div class="osheet" data-gneed="${esc(c.accession)}"><div class="emhd"><b>${esc(c.compound || "Certificate")}</b><span class="opill pend">Needs you</span></div>
<small class="muted">${cert(c)}${c.lot ? ` · Lot ${esc(c.lot)}` : ""}${c.verdict && c.verdict !== "unknown" ? ` · ${esc(c.verdict)}` : ""}</small>${c.note ? `<p class="small">${esc(c.note)}</p>` : ""}
<label>Goes on<select data-gpick>${opts(c.candidates)}</select></label><div class="hask"><button class="btn primary sm" type="button" data-gattach>Attach</button><button class="btn ghost sm" type="button" data-gdismiss>Not ours</button></div></div>`).join("")}` : ""}
<div class="pmtop" style="margin-top:14px"><button class="btn primary" type="button" data-gorder>Order a test</button><button class="btn ghost" type="button" data-gadd>Add a certificate by number</button></div>
<h2 class="serif osec">Lab orders</h2><div data-gorders><p class="muted small">Loading your orders…</p></div>
<h2 class="serif osec">Certificates</h2>${rest.length ? `<div class="rtable">${rest.map(c => { const pl = PILL[c.status] || [c.status, "pend"]; return `<div class="osheet"><div class="emhd"><b>${esc(c.product_key && byKey[c.product_key] ? pname(byKey[c.product_key]) : c.compound || c.accession)}</b><span class="opill ${pl[1]}">${esc(pl[0])}</span></div><small class="muted">${cert(c)}${c.lot ? ` · Lot ${esc(c.lot)}` : ""} · ${P.fmtDate(c.updated_at)}</small>${c.note ? `<p class="small muted">${esc(c.note)}</p>` : ""}</div>`; }).join("")}</div>` : `<p class="muted small">Nothing yet. When Gold Standard publishes a certificate it shows up here.</p>`}
<p class="muted small" style="margin-top:14px">Tip: when you send samples any other way (their website or Telegram), put your Patriot lot number in the lot field, like <b>PP-2612-043</b>. The certificate then finds the right product and batch by itself.</p>`;
    labOrders(root.querySelector("[data-gorders]"), s.orders);
    return need.length;
  }

  async function onClick(e) {
    const t = e.target;
    if (t.closest("[data-gconnect]")) { const b = t.closest("button"), st = el.querySelector("[data-gst]"); b.disabled = true; st.textContent = "Connecting…"; try { await api("connect"); P.toast("Connected to Gold Standard"); pane(el); } catch (er) { st.textContent = er.message; st.className = "status bad"; b.disabled = false; } return; }
    const card = t.closest("[data-gneed]");
    if (card && t.closest("[data-gattach]")) { const key = card.querySelector("[data-gpick]").value; if (!key) { P.toast("Pick the product first."); return; } try { await api("attach", { accession: card.dataset.gneed, product_key: key }); P.toast(`On ${pname(byKey[key])} now`); pane(el); } catch (er) { P.toast(er.message); } return; }
    if (card && t.closest("[data-gdismiss]")) { try { await api("dismiss", { accession: card.dataset.gneed }); pane(el); } catch (er) { P.toast(er.message); } return; }
    if (t.closest("[data-gadd]")) { addSheet(); return; }
    if (t.closest("[data-gorder]")) { orderSheet(); return; }
    const lb = t.closest("[data-glabel]"); if (lb) { labelSheet(lb.dataset.glabel); return; }
    const tr = t.closest("[data-gtrack]"); if (tr) { trackSheet(tr.dataset.gtrack); return; }
  }

  function addSheet() {
    const w = P.sheet(`<form class="osheet" data-gaddf><h2 class="serif">Add a certificate</h2><p class="muted small">For a certificate from before the connection, or one that didn't come through. It's matched the same way: by the product code in its lot, or you pick.</p>
<label>Gold Standard number<input name="acc" required placeholder="GSA-2026-018432" autocapitalize="characters"></label><button class="btn primary wide" type="submit">Add</button><p class="status" role="status"></p></form>`, { label: "Add a certificate" });
    w.querySelector("form").addEventListener("submit", async e => { e.preventDefault(); const st = w.querySelector(".status"); st.textContent = "Checking with Gold Standard…"; try { await api("add", { accession: (window.PSTGSA?.acc(e.target.acc.value) || e.target.acc.value.trim()) }); P.closeSheet?.(); pane(el); } catch (er) { st.textContent = er.message; st.className = "status bad"; } });
  }

  // Dec 26 2026 (Jeff): every order on his Gold Standard account, not only the ones placed here
  const clean = t => String(t || "").replace(/\b(?:(?:bacteriostatic|bac|sterile)\s+)?water\b/gi, "PP-BAC-W");
  const day = x => new Date(x).toLocaleDateString("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric" });
  const okUrl = u => /^https:\/\//.test(u || "");
  async function labOrders(box, local) {
    let r; try { r = await api("lab_orders"); } catch (e) { if (box.isConnected) box.innerHTML = `<p class="notice err">Couldn't load your lab orders: ${esc(e.message)}</p>`; return; }
    if (!box.isConnected) return;
    const pay = Object.fromEntries((local || []).map(o => [o.reference, o.payment_url]));
    box.innerHTML = (r.orders.length ? `<div class="rtable">${r.orders.map(o => {
      const done = ["completed", "published"].includes(o.status), got = o.samples.filter(s => s.cert).length, ship = o.status === "label_generated" && o.labelReady, url = o.paid === false ? o.payUrl || pay[o.reference] : "";
      return `<article class="osheet" data-lab="${esc(o.reference)}" style="border:1px solid var(--line);border-radius:10px;padding:14px"><div class="emhd" style="margin:0"><b>${esc(o.reference)}</b><span class="opill ${done ? "ok" : ship || url ? "bad" : "ship"}">${esc(ship ? "Ship it" : STATUS[o.status] || String(o.status || "Placed").replace(/_/g, " "))}</span></div>
<small class="muted">${day(o.created)}${o.pool ? " · Shared pool" : ""}${o.rush ? " · Rush" : ""}${o.cents ? ` · ${usd(o.cents)}` : ""}${o.received ? ` · Lab got it ${day(o.received)}` : ""}</small>
${ship ? `<p class="small" style="margin:0"><b>Your turn:</b> print the label and mail ${o.sampleCount === 1 ? "one sealed vial" : `your ${Number(o.sampleCount)} samples`}.</p>` : ""}
${o.samples.map(s => `<div class="small" style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid var(--line)"><span style="min-width:0;overflow-wrap:anywhere"><b>${esc(clean(s.compound))}</b>${s.count > 1 ? ` × ${Number(s.count)}` : ""}${s.lot ? `<br><span class="muted">Lot ${esc(s.lot)}</span>` : ""}</span>${s.cert ? `<a class="linkish" style="text-align:right;flex:none" href="https://www.goldstandardanalytics.com/coa/${esc(s.cert)}" target="_blank" rel="noopener">${s.certStatus === "retracted" ? "Withdrawn" : "Certificate"} ↗</a>` : `<span class="muted" style="text-align:right;flex:none">${done ? "See their site" : o.received || ["sample_received", "in_lab", "reporting"].includes(o.status) ? "Waiting on results" : "Not at the lab yet"}</span>`}</div>`).join("") || `<p class="small muted" style="margin:0">${Number(o.sampleCount || 0)} sample${o.sampleCount === 1 ? "" : "s"}</p>`}
${o.samples.length > 1 && !done && got ? `<small class="muted">${got} of ${o.samples.length} certificates back</small>` : ""}
<div class="hask">${okUrl(url) ? `<a class="btn primary sm" href="${esc(url)}" target="_blank" rel="noopener">Pay</a>` : ""}${o.labelReady && ["label_generated", "paid", "submitted", "placed"].includes(o.status) ? `<button class="btn ${ship ? "primary" : "ghost"} sm" type="button" data-glabel="${esc(o.reference)}">Label &amp; packing</button>` : ""}<button class="btn ghost sm" type="button" data-gtrack="${esc(o.reference)}">Where is it?</button></div></article>`; }).join("")}</div>` : `<p class="muted small">No lab orders yet.</p>`)
      + (r.more ? `<p class="muted small">${r.more} older order${r.more === 1 ? "" : "s"} on Gold Standard's site.</p>` : "") + (r.cancelled ? `<p class="muted small">${r.cancelled} cancelled order${r.cancelled === 1 ? " isn't" : "s aren't"} shown.</p>` : "");
  }
  async function labelSheet(ref) {
    const w = P.sheet(`<div class="osheet"><h2 class="serif">Label &amp; packing</h2><p class="muted small" style="margin:0">${esc(ref)}</p><div data-glb><p class="muted small">Loading…</p></div></div>`, { label: "Label and packing" }), box = w.querySelector("[data-glb]");
    try { const r = await api("label", { reference: ref }), d0 = r.data || r, d = d0.label || d0, u = d.labelUrl || d.url || d.downloadUrl || (r.pdfBase64 ? URL.createObjectURL(new Blob([Uint8Array.from(atob(r.pdfBase64), c => c.charCodeAt(0))], { type: "application/pdf" })) : "");
      if (!u || d.voidedAt) { box.innerHTML = `<p class="small">The label isn't ready yet. It's made once the order is paid.</p>`; return; }
      const steps = (d.packingInstructions?.steps || []).map(s => clean(s).replace(/\s*\(gsa\.[^)]*\)/g, ""));
      box.innerHTML = `<a class="btn primary wide" href="${esc(u)}" target="_blank" rel="noopener">Open the label to print</a>${d.trackingNumber ? `<p class="small muted">${esc(d.serviceName || d.carrierName || "Tracking")} · ${esc(d.trackingNumber)}</p>` : ""}${steps.length ? `<h3 class="serif" style="margin:12px 0 4px">How to pack it</h3><ol class="small" style="margin:0;padding-left:20px;display:grid;gap:8px;overflow-wrap:anywhere">${steps.map(s => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}`;
    } catch (er) { box.innerHTML = `<p class="${/not.?found|404|not ready|isn't installed/i.test(er.message) ? "small" : "notice err"}">${/not.?found|404|not ready|isn't installed/i.test(er.message) ? "The label isn't ready yet. It's made once the order is paid." : esc(er.message)}</p>`; }
  }
  const STAGE = { order_placed: "Order placed", payment: "Paid", shipping_label: "Label made", in_transit: "On the way to the lab", sample_received: "At the lab", in_lab: "Testing", reporting: "Second person checks the results", published: "Certificate ready" };
  async function trackSheet(ref) {
    const w = P.sheet(`<div class="osheet"><h2 class="serif">Where is it?</h2><p class="muted small" style="margin:0">${esc(ref)}</p><div data-gtr><p class="muted small">Loading…</p></div></div>`, { label: "Track order" });
    try { const r = await api("order_detail", { reference: ref }), o = r.order || {}, sh = o.shipment || {}, st = r.eta?.stages || [];
      w.querySelector("[data-gtr]").innerHTML = `${st.length ? st.map(x => `<div style="display:flex;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);${x.status === "upcoming" ? "opacity:.6" : ""}"><span aria-hidden="true" style="flex:none;width:18px">${x.status === "completed" ? "✓" : x.status === "current" ? "●" : "○"}</span><span style="flex:1">${x.status === "current" ? "<b>" : ""}${esc(STAGE[x.stage] || x.title || "")}${x.status === "current" ? "</b> <small>(now)</small>" : ""}</span><small class="muted">${x.occurredAt ? day(x.occurredAt) : ""}</small></div>`).join("") : `<p>${esc(STATUS[o.status] || o.status || "")}</p>`}
${sh.trackingNumber ? `<p class="small" style="overflow-wrap:anywhere">${esc(sh.carrierName || "Tracking")}: ${okUrl(sh.trackingUrl) ? `<a class="linkish" href="${esc(sh.trackingUrl)}" target="_blank" rel="noopener">${esc(sh.trackingNumber)} ↗</a>` : esc(sh.trackingNumber)}</p>` : ""}<p class="muted small">Gold Standard doesn't give finish dates.</p>`;
    } catch (er) { w.querySelector("[data-gtr]").innerHTML = `<p class="notice err">${esc(er.message)}</p>`; }
  }

  /* ---------- v546: order a test ---------- */
  // Gold Standard's catalog: one list of { kind: category | compound | test | bundle | sample_requirement } (checked Oct 31, 2026)
  const catParse = j => { const a = j?.data?.items || j?.items || [];
    const tests = a.filter(x => x.kind === "test" && (x.categoryIds || ["peptides"]).includes("peptides") && (x.selectionMode || "toggle") === "toggle")
      .map(x => ({ id: String(x.id), name: String(x.name || x.label || x.id), cents: Number(x.priceCents || 0), included: !!x.included, extraVial: !!x.extraVialRequired, desc: String(x.description || "") }));
    const compounds = a.filter(x => x.kind === "compound").map(x => ({ name: String(x.name || x.id), cents: Number(x.basePriceCents || 0), family: x.family || "" }));
    return { tests, compounds }; };
  // best guess of Gold Standard's compound name for one of his products (he can change it)
  const nz = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const guessCompound = (p, list) => { const base = nz(compoundOf(p)), full = nz(p.display_name); if (!base) return "";
    const hit = list.find(c => nz(c.name) === base) || list.find(c => nz(c.name.split("(")[0]) === base) || list.find(c => nz(c.name).startsWith(base) && /blend/i.test(c.name)) || list.find(c => nz(c.name).startsWith(base)) || list.find(c => full.includes(nz(c.name)) && nz(c.name).length > 3);
    return hit ? hit.name : ""; };
  // a quote takes each compound once, so two strengths of one peptide go in separate orders
  const batches = picks => { const out = []; for (const p of picks) { let b = out.find(x => !x.some(y => y.compound.toLowerCase() === p.compound.toLowerCase())); if (!b) out.push(b = []); b.push(p); } return out; };

  async function orderSheet() {
    // each sample goes out under the Patriot lot number its newest batch got when it was received (ppu_lots)
    const lotFor = {}; try { const { data } = await P.client().from("ppu_lots").select("product_key,lot_number").order("received_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).limit(2000); for (const l of data || []) if (l.product_key && !lotFor[l.product_key]) lotFor[l.product_key] = l.lot_number; } catch {}
    const live = [...prods].filter(p => p.is_active !== false).sort((a, b) => pname(a).localeCompare(pname(b)));
    const w = P.sheet(`<div class="osheet gord"><h2 class="serif">Order a test</h2>
<p class="kick" style="margin:6px 0 4px">1 · Products</p><p class="muted small" style="margin:0 0 6px">The lot fills in with your newest Patriot lot number. Change it if you're sending an older batch.</p><input type="search" placeholder="Search products" data-gq style="width:100%;margin-bottom:6px">
<div data-gprods style="max-height:260px;overflow:auto;border:1px solid var(--line);padding:4px 8px">${live.map(p => `<label class="gpr" data-n="${esc(pname(p).toLowerCase())} ${esc(p.product_key.toLowerCase())}" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)"><input type="checkbox" value="${esc(p.product_key)}"><span style="flex:1">${esc(pname(p))} <small class="muted">${esc(p.product_key)}</small></span><span class="glot" data-row="${esc(p.product_key)}" hidden style="width:100%;display:none;grid-template-columns:1fr 1fr;gap:6px"><select data-cmp="${esc(p.product_key)}" aria-label="Gold Standard compound"></select><input data-lot="${esc(p.product_key)}" placeholder="Lot number" value="${esc(lotFor[p.product_key] || "")}" aria-label="Lot number"></span></label>`).join("")}</div>
<p class="kick" style="margin:12px 0 4px">2 · Tests</p><div data-gtests><p class="muted small">Loading Gold Standard's tests…</p></div>
<label style="margin-top:8px">Speed<select data-gspeed><option value="standard">Standard</option><option value="expedited">Expedited</option><option value="priority">Priority</option></select></label>
<button class="btn primary wide" type="button" data-gprice style="margin-top:10px">Get the price</button><div data-gquote></div><p class="status" data-gost role="status"></p></div>`, { label: "Order a test" });
    const q = s => w.querySelector(s), st = q("[data-gost]");
    q("[data-gq]").addEventListener("input", e => { const v = e.target.value.toLowerCase(); w.querySelectorAll(".gpr").forEach(r => r.hidden = v && !r.dataset.n.includes(v)); });
    let cat = { tests: [], compounds: [] };
    const cmpOpts = (p) => { const g = guessCompound(p, cat.compounds); return `<option value="">Gold Standard name…</option>${cat.compounds.map(c => `<option${c.name === g ? " selected" : ""}>${esc(c.name)}</option>`).join("")}`; };
    q("[data-gprods]").addEventListener("change", e => { const c = e.target.closest("input[type=checkbox]"); if (!c) return; const row = c.closest("label").querySelector(".glot"); row.hidden = !c.checked; row.style.display = c.checked ? "grid" : "none";
      const sel = row.querySelector("select"); if (c.checked && !sel.options.length) sel.innerHTML = cmpOpts(byKey[c.value]); });
    try { cat = catParse(await api("catalog"));
      q("[data-gtests]").innerHTML = cat.tests.length ? `<div class="chips">${cat.tests.map(t => `<label class="chip" title="${esc(t.desc)}"><input type="checkbox" value="${esc(t.id)}"${t.included ? " checked disabled" : ""}><span>${esc(t.name)} · ${t.included ? "included" : `+${usd(t.cents)}`}${t.extraVial ? " · needs an extra vial" : ""}</span></label>`).join("")}</div><p class="muted small">Each sample starts at the peptide's base price with the included test. Prices are per sample; the quote below is the real price.</p>` : `<p class="notice err">Couldn't read Gold Standard's test list. Order on their site for now and put the product code in the lot.</p>`;
    } catch (er) { q("[data-gtests]").innerHTML = `<p class="notice err">${esc(er.message)}</p>`; }

    let plan = [];
    q("[data-gprice]").addEventListener("click", async () => {
      const picks = [...w.querySelectorAll("[data-gprods] input[type=checkbox]:checked")].map(c => { const k = CSS.escape(c.value), vl = w.querySelector(`[data-lot="${k}"]`).value.trim(); return { product_key: c.value, compound: w.querySelector(`[data-cmp="${k}"]`).value, lot: `${c.value}${vl ? ` · ${vl}` : ""}` }; });
      const testIds = [...w.querySelectorAll("[data-gtests] input:checked")].map(c => c.value);
      const nameless = picks.filter(x => !x.compound); if (nameless.length) { st.textContent = `Pick Gold Standard's name for ${nameless.map(x => pname(byKey[x.product_key])).join(", ")}.`; st.className = "status bad"; return; }
      if (!picks.length) { st.textContent = "Pick at least one product."; st.className = "status bad"; return; }
      if (!testIds.length) { st.textContent = "Pick at least one test."; st.className = "status bad"; return; }
      st.textContent = "Getting the price…"; st.className = "status"; q("[data-gquote]").innerHTML = "";
      try {
        plan = [];
        for (const b of batches(picks)) { const r = await api("quote", { compoundNames: b.map(x => x.compound), testIds, turnaround: q("[data-gspeed]").value }); plan.push({ items: b, testIds, ...r }); }
        // Gold Standard money is { currency, cents } (checked Oct 31, 2026); plain numbers still work
        const cts = v => v == null ? null : typeof v === "number" ? v : v.cents ?? v.amount?.cents ?? null;
        const money = r => { const qt = r.quote || {}, sh = r.shipping || {}, sel = sh.selected || sh.recommended || (sh.options || [])[0] || {};
          const testing = cts(sh.testing) ?? cts(qt.amount), ship = cts(sel.amount), total = cts(sh.orderTotal) ?? (testing != null && ship != null ? testing + ship : null);
          return { testing, ship, total, token: sel.quoteToken || "", carrier: sel.service || sel.carrierName || sel.carrier || "" }; };
        plan.forEach(r => Object.assign(r, money(r)));
        const grand = plan.reduce((t, r) => t + (Number(r.total) || 0), 0);
        q("[data-gquote]").innerHTML = `<div class="notice" style="margin-top:10px">${plan.map((r, i) => `<p style="margin:0 0 6px"><b>${plan.length > 1 ? `Order ${i + 1}: ` : ""}${esc(r.items.map(x => pname(byKey[x.product_key])).join(", "))}</b><br><small>Testing ${r.testing != null ? usd(r.testing) : "—"} · Shipping label ${r.ship != null ? `${usd(r.ship)}${r.carrier ? ` (${esc(r.carrier)})` : ""}` : esc(r.shippingError || "priced at checkout")}${r.total != null ? ` · <b>${usd(r.total)}</b>` : ""}</small></p>`).join("")}
${plan.length > 1 ? `<p class="small muted">Split in ${plan.length} because Gold Standard takes each peptide once per order.</p>` : ""}${grand ? `<p style="margin:6px 0 0"><b>Total ${usd(grand)}</b></p>` : ""}
<p class="small muted">Each sample's lot will read: ${esc(plan.flatMap(r => r.items.map(x => x.lot)).join(" / "))}</p></div><button class="btn primary wide" type="button" data-gplace>Place order and pay by card</button>`;
        st.textContent = "";
      } catch (er) { st.textContent = er.message; st.className = "status bad"; }
    });
    w.addEventListener("click", async e => {
      const b = e.target.closest("[data-gplace]"); if (!b) return; b.disabled = true; st.textContent = "Placing the order…"; st.className = "status";
      const done = [];
      try {
        for (const r of plan) {
          const k = r.idem || (r.idem = `pst-order-${crypto.randomUUID()}`);
          const o = await api("order", { quoteId: r.quoteId, quoteToken: r.token, items: r.items, tests: r.testIds, idempotencyKey: k });
          done.push(o); if (o.paymentUrl) window.open(o.paymentUrl, "_blank", "noopener");
        }
        q("[data-gquote]").innerHTML = `<div class="notice ok" style="margin-top:10px"><b>Ordered: ${esc(done.map(d => d.reference).join(", "))}</b><p class="small">Pay in the page that opened (or tap Pay on the order). The shipping label is made once it's paid: open it from Lab orders and print it.</p>${done.map(d => (d.shipping?.packingInstructions?.steps || []).length ? `<ol class="small">${d.shipping.packingInstructions.steps.map(s => `<li>${esc(typeof s === "string" ? s : s.text || s.step || "")}</li>`).join("")}</ol>` : "").join("")}</div>`;
        st.textContent = ""; pane(el);
      } catch (er) { st.textContent = er.code === "SHIPPING_PRICE_CHANGED" ? "The shipping price changed. Tap Get the price again." : er.message; st.className = "status bad"; b.disabled = false; }
    });
  }

  document.addEventListener("click", e => { if (el && el.contains(e.target)) onClick(e); });
  window.PSTGsaOwner = { pane };
})();
