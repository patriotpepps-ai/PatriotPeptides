/* Patriot Peptides USA · "See what they see" for the owner (Dec 23 2026).
   business-partners.html?see=business · vendor.html?see=promoter | partner | vendor | general (shown by their new names). Loads after pst-core.js and before the page's own script.
   Without ?see= this does nothing. With it, the page's script gets a stand-in for the shop code whose database calls are answered from
   ppu_view_as (owner only, read only). Anything not listed here is refused, so no order, test, email or detail can be saved from this view. */
(() => {
  "use strict";
  const biz = document.body?.dataset.page === "business-partners" || /business-partners/.test(location.pathname);
  const see = new URLSearchParams(location.search).get("see"), VIEWS = { business: "Business Partner", promoter: "Recruit", partner: "Sergeant", vendor: "Captain", general: "General" };
  if (!Object.hasOwn(VIEWS, see || "") || (see === "business") !== biz) return;
  const real = window.PST, NO = "You're only looking, so nothing was saved or sent.", no = () => Promise.resolve({ data: null, error: { message: NO } }), ok = data => Promise.resolve({ data, error: null });
  const hrefOf = k => (k === "business" ? "business-partners.html" : "vendor.html") + "?see=" + k;

  // what's saved on this device for a real bag or login is neither read nor changed
  const MINE = new Set(["ppu_partner_bag_v1", "ppu-bp-order", "ppu-bp-signup", "ppu-last-email"]), S = Storage.prototype, { getItem, setItem, removeItem } = S;
  S.getItem = function (k) { return MINE.has(k) ? null : getItem.call(this, k); };
  S.setItem = function (k, v) { if (!MINE.has(k)) setItem.call(this, k, v); };
  S.removeItem = function (k) { if (!MINE.has(k)) removeItem.call(this, k); };

  let seen = null; const view = () => seen ||= real.client().rpc("ppu_view_as", { p_kind: see }).then(r => { if (r.error) { seen = null; throw new Error(/owners only/i.test(r.error.message) ? "Only the store owner can use this view. Sign in to the owner app first." : r.error.message); } return r.data; });
  const from = pick => view().then(d => ({ data: pick(d), error: null }), error => ({ data: null, error }));
  const member = { name: "Sample Partner", email: "partner@example.com", phone: "555-555-0100", address1: "123 Main St", address2: "", city: "Austin", state: "TX", zip: "78701", status: "approved" };
  const zero = { earned: 0, earned_month: 0, code_orders: 0, paid_out: 0, balance: 0, kits_month: 0, spend_month: 0 };
  const READ = {
    bp_page: () => real.client().rpc("bp_page"), ppu_partner_ship_fee: () => from(d => d.ship_fee), ppu_partner_home_fee: () => real.client().rpc("ppu_partner_home_fee"),
    bp_me: () => from(d => ({ member, orders: [], products: d.products, list_note: d.list_note, pay: d.pay })), bp_tests: () => from(d => d.tests),
    bp_test_request: a => a?.p ? no() : ok([]),
    ppu_my_partner: () => from(d => ({ id: "sample", name: "Sample", company: "", email: member.email, tier: d.tier, tier_name: d.tier_name, has_prices: d.has_prices, status: "active", discount_code: d.tier === 1 ? "THEIRCODE" : null })),
    ppu_price_list: () => real.client().rpc("ppu_price_list", { p_tier: ({ vendor: 3, general: 4 })[see] || 2 }), ppu_partner_stats: () => ok([zero]), ppu_promoter_mine: () => ok({ signed_in: true, spent: 240, orders: 3, to_next: 60, earned: 20, balance: 20, cash: 20, paid_out: 0, asked: 0, request: null, history: [] }), ppu_tests_mine: () => from(d => ({ tests: d.tests, this_month: 0, last_month: 0 })), ppu_group_mine: () => from(d => d.groups)
  };
  const empty = new Proxy({}, { get: (_, k, me) => k === "then" ? (res, rej) => ok([]).then(res, rej) : ["insert", "update", "upsert", "delete"].includes(k) ? no : () => me });
  const client = {
    rpc: (fn, args) => Object.hasOwn(READ, fn) ? READ[fn](args) : no(),
    from: () => empty,
    functions: { invoke: no }, auth: { updateUser: no, signOut: no, signInWithPassword: no, signUp: no, verifyOtp: no }
  };
  window.PST = Object.assign(Object.create(real), {
    client: () => client, postEmail: no, payCard: async () => "", store: { ...real.store, set() {} },
    getUser: async fresh => { const u = await real.getUser(fresh); if (!u) { location.replace("login.html?redirect=" + encodeURIComponent(hrefOf(see))); return new Promise(() => {}); } return { ...u, email: member.email, user_metadata: { bp_password: true } }; },
    getProfile: async () => ({ shipping_address: member.address1, shipping_city: member.city, shipping_state: member.state, shipping_zip: member.zip })
  });

  // buttons and links that would leave the view or act on the owner's own login
  document.addEventListener("click", e => {
    if (!e.target.closest("[data-logout],[data-password],[data-shoplogin],[data-pshare],[data-pcopy],[data-portal] a[href^='account.html']")) return;
    e.preventDefault(); e.stopImmediatePropagation(); real.toast("You're only looking, so that button is off here.");
  }, true);

  document.addEventListener("DOMContentLoaded", () => {
    const bar = document.createElement("nav"); bar.setAttribute("aria-label", "See what they see"); bar.className = "seeas";
    bar.innerHTML = `<style>.seeas{position:relative;z-index:5;background:#16245c;color:#fff;border-bottom:1px solid #33437f;padding:10px 14px;font:600 14px/1.35 Inter,system-ui,sans-serif}.seeas>div{max-width:1100px;margin:auto}.seeas p{margin:0 0 8px;display:flex;justify-content:space-between;gap:12px;align-items:center}.seeas a{color:#fff;text-decoration:none;border:1.5px solid #8d9ac9;border-radius:8px;min-height:44px;display:flex;align-items:center;justify-content:center;text-align:center;padding:4px 6px}.seeas .v{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px;font-size:12px}.seeas .v a[aria-current]{background:#c8102e;border-color:#c8102e;color:#fff}.seeas .x{padding:4px 14px;flex:none}</style><div><p><span>Seeing what a new ${VIEWS[see]} sees. Nothing you tap is saved.</span><a class="x" href="owner.html#more">Done</a></p><div class="v">${Object.entries(VIEWS).map(([k, n]) => `<a href="${hrefOf(k)}"${k === see ? ' aria-current="page"' : ""}>${n}</a>`).join("")}</div></div>`;
    document.getElementById("main").prepend(bar);
  });
})();
