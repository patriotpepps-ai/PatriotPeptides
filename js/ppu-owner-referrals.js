/* Patriot Peptides USA · owner app: More → Referrals (#referrals). v2, Dec 23 2026.
   Everything comes from ppu_owner_referral_report (server/sql/99ao_referral_report_fix.sql): everyone who has a code, every order
   that used one, and the credit really paid. Flags a friend whose email, phone or address matches the person who sent them. */
(() => {
  "use strict";
  const P = window.PST, R = window.PPUReferral || {};
  if (!P) return;
  const esc = P.esc, money = P.money;
  let host = null, d = null;
  const isPaid = o => ["paid", "completed", "confirmed"].includes(String(o.payment_status || "").toLowerCase());
  const isOff = o => /^cancel|^reject|^refund/i.test(o.order_status || "");
  const s = n => n === 1 ? "" : "s";

  async function load() {
    const { data, error } = await P.client().rpc("ppu_owner_referral_report"); if (error) throw error;
    const orders = data.orders || [], people = data.people || [];
    const by = Object.fromEntries(people.map(p => [p.code, p]));
    orders.forEach(o => { // a code whose owner is gone still shows
      const p = by[o.code] || (by[o.code] = { code: o.code, earned: 0, gone: true }); if (p.gone && !people.includes(p)) people.push(p);
      o.by = p; const friend = { email: o.friend_email, phone: o.friend_phone, shipping_address: o.address, shipping_city: o.city, shipping_state: o.state, shipping_zip: o.zip };
      o.flags = p.gone ? [] : p.user_id && p.user_id === o.friend_id ? ["own code"] : R.selfReferralFlags ? R.selfReferralFlags(p, friend) : [];
    });
    people.forEach(p => { p.orders = orders.filter(o => o.code === p.code && !isOff(o)); });
    people.sort((a, b) => b.earned - a.earned || b.orders.length - a.orders.length || String(b.since || "").localeCompare(String(a.since || "")));
    d = { people, orders };
  }
  const who = p => p.name || p.email || p.code;

  function draw() {
    const live = d.orders.filter(o => !isOff(o)), paid = live.filter(isPaid).length, flagged = live.filter(o => o.flags.length).length;
    const kpi = (l, v, n, bad) => `<div class="pckpi${bad ? " warn" : ""}"><small>${l}</small><b>${v}</b><span>${n}</span></div>`;
    host.innerHTML = `<p class="muted small">A friend gets $10 off their first order. The person who sent them gets $10 store credit when it's paid. It all happens on its own.</p>
<div class="pckpis" style="grid-template-columns:1fr 1fr">${kpi("Have a code", d.people.length, "people sharing")}${kpi("Friends' orders", live.length, `${paid} paid`)}${kpi("Credit paid out", money(d.people.reduce((n, p) => n + Number(p.earned || 0), 0)), "store credit")}${kpi("To check", flagged, "may be the same person", flagged)}</div>
<h3 class="kick" style="margin-top:18px">Friends' orders</h3>
${d.orders.slice(0, 60).map(o => `<article class="tcard"><header><div><span class="kick">${esc(o.order_number || "")} · ${esc(P.fmtDate(o.created_at))}</span><b>${esc(o.friend || o.friend_email || "Customer")}</b></div><span class="gchip ${isOff(o) ? "" : isPaid(o) ? "ok" : "pend"}">${isOff(o) ? "Cancelled" : isPaid(o) ? "Paid" : "Not paid"}</span></header>
<small class="muted">Sent by ${esc(who(o.by))} · ${money(o.total)}${Number(o.credit) > 0 ? ` · ${money(o.credit)} credit given` : ""}</small>${o.flags.length ? `<small style="color:var(--bad)">Same ${esc(o.flags.join(" and "))} as the person who sent them.</small>` : ""}
<div class="tact"><button class="btn ghost sm" type="button" data-ord="${esc(o.id)}">Open order</button></div></article>`).join("") || `<p class="muted small">None yet. When someone orders with a friend's code, it shows here and you get an alert.</p>`}
<h3 class="kick" style="margin-top:18px">People with a code</h3>
${d.people.map(p => `<article class="tcard"><header><div><b>${esc(who(p))}</b></div><span class="gchip">${esc(p.code)}</span></header>
<small class="muted">${p.email && p.name ? `${esc(p.email)} · ` : ""}${p.orders.length} friend${s(p.orders.length)} ordered · ${money(p.earned)} earned</small></article>`).join("") || `<p class="muted small">Nobody yet. A customer gets a code the first time they open Refer a friend in their account.</p>`}`;
  }

  async function pane(el) {
    host = el; el.innerHTML = `<p class="muted small">Loading referrals…</p>`;
    try { await load(); draw(); }
    catch (err) { el.innerHTML = `<p class="notice err">${esc(err.message || "Couldn't load referrals.")}</p>`; }
  }
  window.PPUReferralsOwner = { pane };
})();
