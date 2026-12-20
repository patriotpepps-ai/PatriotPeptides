/* Patriot Peptides USA · owner app: Refer a friend report (Dec 20 2026). More → Referrals (#referrals).
   Tries ppu_owner_referral_report first. If that SQL has not been run, reads orders whose ppu_code
   starts with REF and customer_profiles, and still flags matching email, phone, or address. */
(() => {
  const P = window.PST, R = window.PPUReferral || {};
  if (!P) return;
  const esc = P.esc, money = P.money, db = () => P.client();
  let host = null, report = null;

  const paid = o => String(o.payment_status || "").toLowerCase() === "paid";
  const when = t => t ? new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
  const flagsOf = (referrer, friend) => (R.selfReferralFlags ? R.selfReferralFlags(referrer, friend) : []);

  async function loadFallback() {
    const { data: orders, error } = await db().from("orders")
      .select("id,order_number,created_at,payment_status,order_status,status,total,discount_code_amount,ppu_code,customer_id,customer_name,customer_email,customer_phone,shipping_phone,shipping_address,shipping_address_line1,shipping_city,shipping_state,shipping_zip")
      .ilike("ppu_code", "REF%")
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw error;
    const rows = orders || [];
    let refs = [];
    const table = await db().from("ppu_customer_referrals").select("*").limit(2000);
    if (!table.error) refs = table.data || [];
    const ids = [...new Set(refs.map(r => r.customer_id || r.referrer_id || r.user_id).filter(Boolean))];
    let profiles = [];
    if (ids.length) {
      const p = await db().from("customer_profiles").select("user_id,first_name,last_name,email,phone,shipping_address,shipping_city,shipping_state,shipping_zip").in("user_id", ids);
      profiles = p.data || [];
    }
    return build(rows, refs, profiles, "fallback");
  }

  function ownerOf(code, refs, profiles) {
    const hit = refs.find(r => String(r.code || "").toUpperCase() === String(code || "").toUpperCase());
    const id = hit && (hit.customer_id || hit.referrer_id || hit.user_id);
    const p = profiles.find(x => x.user_id === id) || {};
    return { id, code, name: [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email || code, email: p.email || "", phone: p.phone || "", ...p };
  }

  function build(orders, refs, profiles, source) {
    const by = {};
    const activity = [];
    let earned = 0, paidN = 0, flagged = 0;
    for (const o of orders) {
      const code = String(o.ppu_code || o.code || "").toUpperCase();
      const owner = ownerOf(code, refs, profiles);
      const friend = { email: o.customer_email, phone: o.customer_phone || o.shipping_phone, customer_email: o.customer_email, customer_phone: o.customer_phone, shipping_phone: o.shipping_phone, shipping_address: o.shipping_address || o.shipping_address_line1, shipping_city: o.shipping_city, shipping_state: o.shipping_state, shipping_zip: o.shipping_zip };
      const flags = owner.id || owner.email ? flagsOf(owner, friend) : [];
      if (flags.length) flagged++;
      const key = owner.id || code;
      if (!by[key]) by[key] = { ...owner, code, friends: 0, orders: 0, paid: 0, earned: 0, flags: 0 };
      by[key].orders++;
      by[key].friends++;
      if (paid(o)) { by[key].paid++; by[key].earned += 10; earned += 10; paidN++; }
      if (flags.length) by[key].flags++;
      activity.push({ ...o, code, referrer: owner, flags });
    }
    const referrers = Object.values(by).sort((a, b) => b.earned - a.earned || b.orders - a.orders);
    return { source, orders: orders.length, paid: paidN, earned, flagged, referrers, activity };
  }

  async function load() {
    const rpc = await db().rpc("ppu_owner_referral_report");
    if (!rpc.error && rpc.data && Array.isArray(rpc.data.orders)) {
      const orders = rpc.data.orders || [];
      const refs = (rpc.data.referrers || []).map(r => ({ code: r.code, customer_id: r.referrer_id }));
      const profiles = (rpc.data.referrers || []).map(r => ({ user_id: r.referrer_id, first_name: r.first_name, last_name: r.last_name, email: r.referrer_email, phone: r.referrer_phone, shipping_address: r.shipping_address, shipping_city: r.shipping_city, shipping_state: r.shipping_state, shipping_zip: r.shipping_zip }));
      report = build(orders, refs, profiles, "rpc");
      return;
    }
    report = await loadFallback();
  }

  function draw() {
    const r = report;
    host.innerHTML = `<p class="muted small">Give $10, Get $10. Friends use a REF- code for $10 off their first order. The referrer earns $10 store credit when that order is paid.${r.source === "fallback" ? " Showing orders with a REF code. Run <code>server/sql/99aa_referral_program.sql</code> for the full owner report." : ""}</p>
<div class="pckpis">
<div class="pckpi"><small>Referrers</small><b>${r.referrers.length}</b></div>
<div class="pckpi"><small>Referred orders</small><b>${r.orders}</b><span>${r.paid} paid</span></div>
<div class="pckpi"><small>Credit earned</small><b>${money(r.earned)}</b><span>$10 per paid friend</span></div>
<div class="pckpi${r.flagged ? " warn" : ""}"><small>Possible self-referrals</small><b>${r.flagged}</b><span>matching email, phone, or address</span></div>
</div>
<h3 class="kick" style="margin-top:18px">Top referrers</h3>
${r.referrers.length ? `<div class="gbox"><table class="pctab"><thead><tr><th>Referrer</th><th>Code</th><th>Friends</th><th>Paid</th><th>Earned</th><th>Flags</th></tr></thead><tbody>
${r.referrers.map(x => `<tr><td>${esc(x.name || x.email || "Referrer")}<small class="muted" style="display:block">${esc(x.email || "")}</small></td><td>${esc(x.code || "")}</td><td>${x.friends}</td><td>${x.paid}</td><td>${money(x.earned)}</td><td>${x.flags ? `<span class="gchip warn">${x.flags}</span>` : "—"}</td></tr>`).join("")}
</tbody></table></div>` : `<p class="muted small">No referred orders yet.</p>`}
<h3 class="kick" style="margin-top:18px">Recent referral activity</h3>
${r.activity.length ? `<div class="gbox"><table class="pctab"><thead><tr><th>Order</th><th>Friend</th><th>Code</th><th>Paid</th><th>Check</th></tr></thead><tbody>
${r.activity.slice(0, 40).map(o => `<tr><td><button type="button" class="linkish" data-ord="${esc(o.id)}">${esc(o.order_number || o.id)}</button> <small class="muted">${esc(when(o.created_at))}</small></td><td>${esc(o.customer_name || o.customer_email || "Customer")}<small class="muted" style="display:block">${esc(o.customer_email || "")}</small></td><td>${esc(o.code)}</td><td>${paid(o) ? money(o.total) : `<span class="gchip pend">Unpaid</span>`}</td><td>${o.flags.length ? `<span class="gchip warn">Possible self-referral · ${esc(o.flags.join(", "))}</span>` : "—"}</td></tr>`).join("")}
</tbody></table></div>` : `<p class="muted small">No referral orders yet.</p>`}`;
  }

  async function pane(el) {
    host = el; el.innerHTML = `<p class="muted small">Loading referrals…</p>`;
    try { await load(); draw(); }
    catch (err) { el.innerHTML = `<p class="notice err">${esc(err.message || "Couldn't load referrals.")}</p>`; }
  }
  window.PPUReferralsOwner = { pane };
})();
