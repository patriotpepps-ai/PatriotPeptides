/* Patriot Peptides USA · Business Partners page (business-partners.html, Dec 21 2026).
   Sign up (name, email, phone, shipping address) or log in with a password (or an emailed code), then order from the Honey Pot list.
   Not part of the partner program and not tied to vendor.html. All data goes through the bp_* functions in
   server/sql/99ac_business_partners.sql: the server decides who sees the list, sets every price, and locks placed orders. */
(() => {
  "use strict";
  const P = window.PST, $ = (s, r = document) => r.querySelector(s), esc = P.esc, money = P.money;
  const WAIT = "ppu-bp-signup", BAG = "ppu-bp-order", PAGE = "business-partners.html";
  const el = () => $("[data-bp]");
  const PILL = { open: ["Open", "pend"], placed: ["Placed · locked", "ok"], shipped: ["Shipped", "ship"], cancelled: ["Cancelled", "bad"] };
  let tests = null, asked = []; // asked = the tests they requested that aren't scheduled yet. tests = lab tests they can join (bp_tests): what's tested and the dates only, never cost or names
  let page = { page_title: "Business Partners", page_intro: "" }, user = null, data = null;
  let cur = null, qty = {}, notes = "", dirty = false, q = "", busy = false, openId = null; // cur = the open order being changed (null = a new one)
  const rpc = async (fn, args) => { const { data: d, error } = await P.client().rpc(fn, args); if (error) throw error; return d; };
  const say = (n, m, k = "err") => { if (!n) return; n.textContent = m; n.className = `notice ${k}`; n.hidden = !m; };
  const oops = e => /schema cache|does not exist|Could not find/i.test(e?.message || "") ? "This page isn't switched on yet." : /fetch|network|load failed/i.test(e?.message || "") ? "Couldn't connect. Check your connection and try again." : (e?.message || "Something went wrong. Try again.");
  const head = (sub = "") => `<span class="kick">Patriot Peptides USA</span><h1 class="serif">${esc(page.page_title)}</h1>${sub ? `<p class="muted" style="white-space:pre-line">${esc(sub)}</p>` : ""}`;
  const local = { get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } }, set(k, v) { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch { /* private mode */ } } };

  /* ---------- sign up / log in ---------- */
  let newPw = null; // the password typed at sign-up, in memory only until the code is entered. Never saved on the device
  const pwBox = (name, label, id, neu) => `<label class="pw">${label}<input id="${id}" name="${name}" type="password" ${neu ? 'minlength="8" autocomplete="new-password"' : 'autocomplete="current-password"'} maxlength="72" required><button type="button" data-pw="${id}" aria-label="Show password">Show</button></label>`;
  const pwErr = e => /different from the old|same.?password/i.test(e.message) ? "That's already your password. Choose a new one." : /reauth|nonce|not.*recent|session/i.test(e.message) ? "To change your password, log out, log in with an emailed code, then try again." : e.message;
  async function setPw(pw) { // others = signs out anywhere else that was logged in
    if (pw.length < 8) throw new Error("Use at least 8 characters.");
    const { data: d, error } = await P.client().auth.updateUser({ password: pw, data: { bp_password: true } }); if (error) throw new Error(pwErr(error));
    user = d?.user || user; await P.client().auth.signOut({ scope: "others" }).catch(() => {});
  }
  const hasPw = () => !!user?.user_metadata?.bp_password;
  const pwNudge = () => hasPw() ? "" : `<div class="authcard" data-pwnudge style="margin:14px 0"><p style="margin:0 0 10px"><b>Create a password</b><br><span class="muted small">Then you can log in without waiting on an emailed code.</span></p><button type="button" class="btn ghost" data-password>Create a password</button></div>`;
  const pwForm = back => `<form class="form" data-f="password"${back ? " data-first" : ""}><input type="email" autocomplete="username" value="${esc(user.email || "")}" hidden readonly>${pwBox("password", "New password", "np", true)}<p class="muted small" style="margin:0">At least 8 characters. If you also have a shop account with this email, this is your password there too.</p><button class="btn primary wide" type="submit">Save password</button><p class="notice" data-msg hidden role="status"></p></form>`;
  function choosePw() { window.__holdReload = true; el().innerHTML = `${head()}<div class="authcard" style="margin-top:20px"><h1 class="serif">Choose your password</h1><p class="authsub">You'll use it with <b>${esc(user.email || "")}</b> to log in here.</p>${pwForm(true)}<p class="codealt"><button type="button" class="linkish" data-pwskip>Skip for now</button></p></div>`; }
  const fields = (m = {}, email = true) => `<label>Name<input name="name" autocomplete="name" maxlength="200" required value="${esc(m.name || "")}"></label>
${email ? `<label>Email<input name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" maxlength="200" required value="${esc(m.email || "")}"></label>` : ""}
<label>Phone<input name="phone" type="tel" autocomplete="tel" maxlength="40" required value="${esc(m.phone || "")}"></label>
<label>Shipping address<input name="address1" autocomplete="shipping address-line1" maxlength="200" required value="${esc(m.address1 || "")}"></label>
<label>Apt or suite (optional)<input name="address2" autocomplete="shipping address-line2" maxlength="200" value="${esc(m.address2 || "")}"></label>
<label>City<input name="city" autocomplete="shipping address-level2" maxlength="200" required value="${esc(m.city || "")}"></label>
<label>State${P.stateSelect("state", m.state || "", 'autocomplete="shipping address-level1" required')}</label>
<label>ZIP<input name="zip" autocomplete="shipping postal-code" inputmode="numeric" maxlength="20" required value="${esc(m.zip || "")}"></label>`;
  const read = f => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, String(v).trim()]));

  function welcome(view = "login") {
    const up = view === "signup";
    el().innerHTML = `${head(page.page_intro)}<div class="authcard" style="margin-top:20px"><div data-where style="margin:0 0 20px;padding:0 0 6px;border-bottom:1px solid var(--line)"><p class="muted small" style="margin:0">Where are you logging in?</p><div class="oseg two"><button type="button" data-shoplogin>Regular site</button><button type="button" class="on" aria-current="page">Business Partners</button></div></div><div class="oseg two" role="tablist"><button type="button" role="tab" aria-selected="${!up}" class="${up ? "" : "on"}" data-view="login">Log in</button><button type="button" role="tab" aria-selected="${up}" class="${up ? "on" : ""}" data-view="signup">Sign up</button></div>
${up ? `<form class="form" data-f="signup">${fields(local.get(WAIT)?.form)}${pwBox("password", "Create a password (at least 8 characters)", "sp", true)}<button class="btn primary wide" type="submit">Sign up</button><p class="notice" data-msg hidden role="status"></p></form>`
      : `<form class="form" data-f="login"><label>Email<input name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="none" required value="${esc(local.get(WAIT)?.email || "")}"></label>${pwBox("password", "Password", "lp")}<button class="btn primary wide" type="submit">Log in</button><p class="notice" data-msg hidden role="status"></p><button class="btn ghost wide" type="button" data-codelogin>Email me a login code instead</button><p class="authhelp"><button type="button" class="linkish" data-forgot>Forgot or never made a password?</button></p></form>`}</div>`;
  }
  function codeStep(email) {
    window.__holdReload = true; // don't swap in a new site version while someone is waiting on a code
    el().innerHTML = `${head()}<div class="authcard" style="margin-top:20px"><h1 class="serif">Check your email</h1><p class="authsub">We sent a code to <b>${esc(email)}</b>. Type it below.</p>
<form class="form" data-f="code" data-email="${esc(email)}"><label>Login code<input name="code" class="codein" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="8" required></label><button class="btn primary wide" type="submit">Log in</button><p class="notice" data-msg hidden role="status"></p>
<p class="codealt"><button type="button" class="linkish" data-resend>Send a new code</button><button type="button" class="linkish" data-view="login">Use a different email</button></p></form></div>`;
    $("[name=code]")?.focus();
  }
  async function sendCode(email) {
    const r = await fetch(`${P.CFG.url}/functions/v1/login-code`, { method: "POST", headers: { "Content-Type": "application/json", apikey: P.CFG.key, Authorization: `Bearer ${P.CFG.key}` }, body: JSON.stringify({ email, next: PAGE }) });
    const d = await r.json().catch(() => ({})); if (d.ok) return;
    throw new Error(d.reason === "no_account" ? "No account uses that email. Check the spelling, or tap Sign up." : d.reason === "too_many" ? "Too many codes sent. Use the newest one in your email, or wait 15 minutes." : d.reason === "bad_email" ? "That doesn't look like an email address." : "Couldn't send the code. Try again.");
  }
  async function emailCode(email, pw) { await sendCode(email); local.set(WAIT, { email, t: Date.now(), ...(pw ? { pw: true } : {}) }); codeStep(email); } // pw = choose a password once the code is in
  async function login(email, password) {
    const { error } = await P.client().auth.signInWithPassword({ email, password });
    if (!error) return boot(true);
    if (/not confirmed/i.test(error.message)) return emailCode(email);
    throw new Error(/invalid/i.test(error.message) ? "That email and password don't match. Try again, or have a login code emailed to you." : error.message);
  }
  async function signup({ password: pw, ...form }) {
    const email = form.email.toLowerCase(); if (pw.length < 8) throw new Error("Use a password with at least 8 characters.");
    local.set(WAIT, { email, form, pw: true, t: Date.now() }); // kept until the code is entered, even if they leave to check email
    const [first_name, ...rest] = form.name.split(/\s+/);
    const { data: su, error } = await P.client().auth.signUp({ email, password: pw, options: { emailRedirectTo: new URL(PAGE, location.href).href, data: { first_name, last_name: rest.join(" "), marketing_opt_in: "business_partner", bp_password: true } } });
    // ^ on purpose not true/false: the shop's sign-up trigger (ppu_profile_from_signup) then skips making a shop customer profile, so no WELCOME10 or other shop promotions. Nothing in the shop had to change.
    if (error && !/already|registered|exists/i.test(error.message)) throw error;
    if (su?.session) { local.set(WAIT, { email, form, t: Date.now() }); return boot(true); }
    newPw = !error && su?.user?.identities?.length ? { email, pw } : null; // brand-new account only: a shop account's password is never changed without asking
    await sendCode(email); codeStep(email); // already has a shop account (or must confirm the email first): the code proves it's theirs
  }
  async function verify(f) {
    const email = f.dataset.email, token = f.code.value.replace(/\D/g, "");
    let { error } = await P.client().auth.verifyOtp({ email, token, type: "email" });
    if (error) ({ error } = await P.client().auth.verifyOtp({ email, token, type: "magiclink" }));
    if (error) throw new Error(/expired|invalid/i.test(error.message) ? "That code didn't work. Use the newest email, or send a new code." : error.message);
    window.__holdReload = false; await boot(true);
  }

  /* ---------- load ---------- */
  async function boot(fresh) {
    page = (await rpc("bp_page")) || page;
    user = await P.getUser(fresh);
    if (!user) { const w = local.get(WAIT); return w && Date.now() - w.t < 20 * 60000 ? codeStep(w.email) : welcome(); }
    data = await rpc("bp_me");
    const w = local.get(WAIT), mine = w?.form && w.email === String(user.email || "").toLowerCase();
    if (!data.member && mine) data = await rpc("bp_save_me", { p: w.form });
    local.set(WAIT, null);
    if (w?.pw && w.email === String(user.email || "").toLowerCase()) { const n = newPw?.email === w.email ? newPw.pw : null; newPw = null;
      if (!n) return choosePw();
      await setPw(n).catch(() => {}); } // already saved at sign-up; this makes sure of it
    show();
  }
  function show() {
    const m = data.member, who = `<p class="muted small">Logged in as <b>${esc(user.email || "")}</b> · <button type="button" class="linkish" data-password>Password</button> · <button type="button" class="linkish" data-logout>Log out</button></p>`;
    if (!m) { el().innerHTML = `${head("Finish signing up so we know where to ship your orders.")}${who}<form class="form authcard" data-f="finish">${fields({}, false)}<button class="btn primary wide" type="submit">Sign up</button><p class="notice" data-msg hidden role="status"></p></form>`; return; }
    if (m.status !== "approved") {
      el().innerHTML = `${head()}<div class="mgate">${P.icon(m.status === "pending" ? "check" : "lock", 28)}<h2 class="serif">${m.status === "pending" ? "You're signed up" : "Account paused"}</h2><p class="muted">${m.status === "pending" ? "We'll review your sign-up and email you when your account is ready. Then log in here to see the list and order." : "Your Business Partner account is paused right now."}</p><a class="btn ghost" href="contact.html">Contact us</a></div>${pwNudge()}${who}`; return; }
    P.store.set("ppu-bp-home", localStorage.getItem("pst-is-owner") ? 0 : 1); // the Home Screen app opens here from now on (appLaunch in the shop code); not for the store owner
    pick(); draw(); loadTests();
  }
  function pick() { // the open order, or a new one from what they'd started
    cur = data.orders.find(o => o.status === "open") || null; dirty = false; qty = {}; notes = cur?.notes || "";
    if (cur) cur.items.forEach(i => { qty[data.products.some(p => p.id === i.product_id) && !qty["p:" + i.product_id] ? "p:" + i.product_id : "l:" + i.id] = i.qty; });
    else { const b = local.get(BAG); if (b?.who === user.id) { data.products.forEach(p => { const n = Number(b.qty?.["p:" + p.id]); if (n > 0) qty["p:" + p.id] = n; }); notes = b.notes || ""; } }
  }
  const lineOf = k => cur?.items.find(i => k === "p:" + i.product_id || k === "l:" + i.id);
  // the list: items on their order that are no longer sold come first, then everything on sale. Lines already ordered keep their price.
  function rows() {
    const extra = (cur?.items || []).filter(i => ("l:" + i.id) in qty).map(i => ({ k: "l:" + i.id, ...i, price: i.unit_price }));
    return [...extra, ...data.products.map(p => ({ k: "p:" + p.id, ...p, price: lineOf("p:" + p.id)?.unit_price ?? p.price }))];
  }
  const totals = () => { let n = 0, sub = 0; rows().forEach(r => { const c = qty[r.k] || 0; n += c; sub += c * r.price; }); return { n, sub: P.round(sub) }; };
  const kits = n => `${n} kit${n === 1 ? "" : "s"}`;

  /* ---------- draw ---------- */
  const row = r => { const n = qty[r.k] || 0; return `<div class="vrow${n ? " in" : ""}" data-k="${esc(r.k)}"><div><b>${esc(r.name)}</b> ${esc(r.strength || "")}<br><small class="muted">${esc([r.sku, `kit of ${r.kit_size}`].filter(Boolean).join(" · "))}</small></div><span class="vpr">${money(r.price)}</span><div class="qty"><button type="button" data-step="-1" aria-label="One less ${esc(r.name)} ${esc(r.strength || "")}"${n ? "" : " disabled"}>−</button><input type="number" inputmode="numeric" min="0" max="1000" value="${n}" data-qty aria-label="Kits of ${esc(r.name)} ${esc(r.strength || "")}"><button type="button" data-step="1" aria-label="One more ${esc(r.name)} ${esc(r.strength || "")}">+</button></div></div>`; };
  const shown = () => { const t = q.toLowerCase().split(/\s+/).filter(Boolean); return rows().filter(r => t.every(w => `${r.name} ${r.strength || ""} ${r.sku || ""}`.toLowerCase().includes(w))); };
  function list() { const s = shown(); $("[data-list]").innerHTML = s.map(row).join("") || `<p class="muted" style="padding:16px 0">${q ? `Nothing matches "${esc(q)}".` : "The list is empty right now."}</p>`; }
  function bar() {
    const t = totals(), b = $("[data-vbar]"); if (!b) return;
    const h = cur && !dirty ? "" : !cur && !t.n ? "" : `<div class="vbar"><span><b>${kits(t.n)} · ${money(t.sub)}</b><small>${cur ? `Changes to ${esc(cur.order_number)} not saved yet` : "Before shipping"}</small></span><button class="btn sm" type="button" data-review>${cur ? "Review changes" : "Review order"}</button></div>`;
    if (b.dataset.h !== h) { b.innerHTML = h; b.dataset.h = h; } // redrawing it mid-tap (leaving a quantity box) would swallow the tap
  }
  // his Venmo, Cash App and wallet (owner app > Business Partners > Page + pay). The links open with the amount and order number filled in.
  function payHtml(o) {
    const s = data.pay || {}, v = String(s.pay_venmo || "").replace(/^@/, ""), c = String(s.pay_cashapp || "").replace(/^\$/, ""), w = s.pay_crypto, amt = Number(o.due).toFixed(2), copy = x => `<button type="button" class="pccopy" data-copyval="${esc(x)}">Copy</button>`;
    if (o.status === "cancelled" || !(v || c || w)) return "";
    if (!(o.due > 0)) return o.paid > 0 ? `<p class="notice ok">Paid${o.shipping_quote == null ? " so far. Shipping is still being quoted." : " in full. Thank you!"}</p>` : "";
    return `<div class="paycard paycard2" data-pay style="margin:14px 0"><div class="vh"><div><b>Pay ${money(o.due)}</b><span>${o.shipping_quote == null ? "Shipping isn't in this amount yet. You can pay for the kits now and the shipping once it's quoted, or wait and pay it all together." : "Shipping is included."}</span></div></div>
<p class="pcnote">Put only your order number in the payment note: <code>${esc(o.order_number)}</code></p>
${v ? `<a class="btn venmo wide" target="_blank" rel="noopener" href="https://venmo.com/${encodeURIComponent(v)}?txn=pay&amp;amount=${amt}&amp;note=${encodeURIComponent(o.order_number)}">Pay with Venmo · @${esc(v)}</a>` : ""}
${c ? `<a class="btn wide" style="margin-top:8px;background:#00D632;color:#05230d" target="_blank" rel="noopener" href="https://cash.app/$${encodeURIComponent(c)}/${amt}">Pay with Cash App · $${esc(c)}</a>` : ""}
${w ? `<div style="margin-top:12px"><b>Pay with crypto · ${esc(s.pay_crypto_coin)}</b><br><span class="pcacct" style="overflow-wrap:anywhere">${esc(w)}</span> ${copy(w)}<p class="muted small" style="margin:6px 0 0">Send only ${esc(s.pay_crypto_coin)}, worth ${money(o.due)}. Anything else can't be recovered.</p></div>` : ""}</div>`;
  }
  function card(o) {
    const [lbl, cls] = PILL[o.status] || [o.status, ""], n = o.items.reduce((s, i) => s + i.qty, 0);
    return `<details class="ocard" data-oid="${esc(o.id)}"${(openId || data.orders[0].id) === o.id ? " open" : ""}><summary class="oh"><div><b>${esc(o.order_number)}</b><span>${esc(P.fmtDate(o.created_at))} · ${kits(n)} · ${money(o.total)}</span></div><span class="opill ${cls}">${esc(lbl)}</span></summary><div class="ob">
${o.message ? `<p class="notice" style="white-space:pre-line;margin-top:12px">${esc(o.message)}</p>` : ""}
<div class="oitems">${o.items.map(i => `<div class="oline"><span>${esc(i.name)} ${esc(i.strength || "")} × ${i.qty}</span><b>${money(i.qty * i.unit_price)}</b></div>`).join("")}
<div><span class="muted">Shipping</span><span>${o.shipping_quote != null ? money(o.shipping_quote) : "Quote coming"}</span></div><div><b>${o.shipping_quote != null ? "Total" : "Total before shipping"}</b><b>${money(o.total)}</b></div>${o.paid > 0 ? `<div><span class="muted">Paid</span><span>${money(o.paid)}</span></div>` : ""}
${o.tracking_number ? `<div><span class="muted">Tracking</span><a class="linkish" target="_blank" rel="noopener" style="overflow-wrap:anywhere" href="${esc(P.trackLink(o.tracking_number, o.tracking_carrier))}">${esc([o.tracking_carrier, o.tracking_number].filter(Boolean).join(" "))}</a></div>` : ""}
<div><span class="muted">Ships to</span><span style="text-align:right">${esc([o.name, o.address1, o.address2, `${o.city}, ${o.state} ${o.zip}`].filter(Boolean).join(", "))}</span></div></div>
${payHtml(o)}
<p class="muted small">${o.status === "open" ? "You can add or remove items below until we place this order." : o.status === "placed" ? "Placed with Honey Pot, so it can't be changed." : ""}</p>
<div class="oacts"><button class="btn ghost sm" type="button" data-print>Print</button><button class="btn ghost sm" type="button" data-pdf>Save as PDF</button>${o.status === "open" ? `${o.confirm_sent_at ? "" : `<button class="btn ghost sm" type="button" data-mail>Email me a copy</button>`}<button class="btn danger sm" type="button" data-cancel>Cancel order</button>` : ""}</div></div></details>`;
  }
  /* ---------- lab tests ---------- */
  const shortDay = d => new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const joinBy = t => new Date(t).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  function testsHtml() {
    if (!tests) return "";
    return `<section class="vtests"><h2 class="serif" style="margin:22px 0 6px">Join a test</h2><p class="muted small">When you join a test, you'll receive a payment link for it once the test is initiated. The payment link is also where you'll submit your information for the COA.</p>${tests.length ? "" : `<p class="muted small">No tests are open to join right now.</p>`}${tests.map(t => `<div class="vtest${t.joined ? " in" : ""}" data-test="${esc(t.id)}"><div><b>${esc(t.title)}</b>${t.tests ? `<small>${esc(t.tests)}</small>` : ""}<small>${esc([`Week of ${shortDay(t.test_week)}`, t.open && t.join_by ? `join by ${joinBy(t.join_by)}` : ""].filter(Boolean).join(" · "))}</small>${/^https:\/\//i.test(t.results_url || "") ? `<a class="btn ghost sm" style="margin-top:6px" href="${esc(t.results_url)}" target="_blank" rel="noopener">View results</a>` : ""}</div>
${t.open && t.joined && !t.locked ? `<div style="text-align:right"><span class="gchip ok">You're in</span><br><button class="linkish" type="button" data-testjoin="0" style="margin-top:8px;padding:8px 0;min-height:40px;font-size:13px">Leave test</button></div>` : t.joined ? `<span class="gchip ok">You're in</span>` : t.full ? `<span class="gchip">Full</span>` : `<button class="btn primary sm" type="button" data-testjoin="1">Join</button>`}</div>`).join("")}
<p class="muted small" style="margin:14px 0 8px">Want something tested that isn't listed? Send a request and we'll schedule it.${asked.length ? ` <b>Waiting to be scheduled:</b> ${esc(asked.map(r => [r.product, r.strength].filter(Boolean).join(" ")).join(", "))}` : ""}</p><button class="btn ghost sm" type="button" data-testask>Request a test</button></section>`;
  }
  const drawTests = () => { const n = $("[data-tests]"); if (n) n.innerHTML = testsHtml(); };
  async function loadTests() { try { [tests, asked] = (await Promise.all([rpc("bp_tests"), rpc("bp_test_request")])).map(x => x || []); } catch { tests = null; } drawTests(); } // ordering still works if this doesn't load
  function askTest() {
    P.sheet(`<h2 class="serif">Request a test</h2><form class="form" data-f="testask"><label>Peptide you want tested<input name="product" maxlength="80" required placeholder="e.g. BPC-157"></label><label>Strength<input name="strength" maxlength="40" placeholder="e.g. 10mg"></label><label>Anything we should know? (optional)<textarea name="note" rows="3" maxlength="500"></textarea></label><button class="btn primary wide" type="submit">Send request</button><p class="notice" data-msg hidden role="status"></p></form>`, { label: "Request a test" });
  }
  async function joinTest(b) {
    const id = b.closest("[data-test]").dataset.test, on = b.dataset.testjoin === "1"; if (!on && !confirm("You're in this test. Do you want to leave it?\n\nOK takes you off. Cancel keeps you in.")) return;
    b.disabled = true;
    try { tests = (await rpc("bp_test_join", { p_test: id, p_join: on })) || []; drawTests(); P.toast(on ? "You're in. Results will show here when they're back." : "You're off this test."); }
    catch (e) { P.toast(oops(e)); await loadTests(); }
  }
  function draw() {
    const m = data.member;
    el().innerHTML = `${head()}<p class="muted small">Hi ${esc(m.name.split(/\s+/)[0])} · <button type="button" class="linkish" data-details>My details</button> · <button type="button" class="linkish" data-password>Password</button> · <button type="button" class="linkish" data-logout>Log out</button></p>${pwNudge()}
${data.orders.length ? `<h2 class="serif" style="margin:22px 0 10px">My orders</h2>${data.orders.map(card).join("")}` : ""}
<div data-tests>${testsHtml()}</div>
<h2 class="serif" style="margin:26px 0 6px">${cur ? `Change order ${esc(cur.order_number)}` : "New order"}</h2><p class="muted small" style="white-space:pre-line">${esc(data.list_note)}</p>
<input class="psearch" type="search" data-search value="${esc(q)}" placeholder="Search ${data.products.length} items" aria-label="Search the Honey Pot list"><div class="vlist" data-list></div><div data-vbar></div>`;
    list(); bar();
  }
  function setQty(k, n, input) {
    n = Math.max(0, Math.min(1000, Math.floor(Number(n)) || 0)); if (n || k[0] === "l") qty[k] = n; else delete qty[k]; // "l:" rows stay visible at 0 so it can be undone
    dirty = true; if (!cur) local.set(BAG, { who: user.id, qty, notes });
    const r = rows().find(x => x.k === k), node = el().querySelector(`[data-k="${CSS.escape(k)}"]`);
    if (r && node) { if (input) { node.classList.toggle("in", !!n); node.querySelector('[data-step="-1"]').disabled = !n; } else { const h = document.createElement("div"); h.innerHTML = row(r); const at = document.activeElement?.dataset?.step; node.replaceWith(h.firstChild); if (at) el().querySelector(`[data-k="${CSS.escape(k)}"] [data-step="${at}"]`)?.focus(); } }
    bar();
  }

  function review() {
    const t = totals(), ls = rows().filter(r => qty[r.k] > 0), m = data.member;
    if (!ls.length) return P.toast("Nothing left on the order. Use Cancel order to drop it.");
    const w = P.sheet(`<div class="vrev"><h2 class="serif">${cur ? `Save changes to ${esc(cur.order_number)}` : "Place your order"}</h2><div class="vrl">${ls.map(r => `<div class="r"><span>${esc(r.name)} ${esc(r.strength || "")} <small class="muted">× ${qty[r.k]}</small></span><b>${money(qty[r.k] * r.price)}</b></div>`).join("")}</div>
<div class="sum"><div class="r"><span>${kits(t.n)}</span><b>${money(t.sub)}</b></div><div class="r"><span>Shipping</span><b>${cur?.shipping_quote != null ? money(cur.shipping_quote) : "Quote coming"}</b></div></div>
${cur ? "" : `<p class="small muted">Ships to ${esc([m.name, m.address1, m.address2, `${m.city}, ${m.state} ${m.zip}`].filter(Boolean).join(", "))}</p>`}
<div class="form"><label>Notes (optional)<textarea data-notes maxlength="2000">${esc(notes)}</textarea></label></div>
<button class="btn primary wide" type="button" data-place style="margin-top:12px">${cur ? "Save changes" : "Place order"}</button><p class="status" data-st role="status"></p></div>`, { label: "Review order" });
    $("[data-notes]", w).addEventListener("input", e => { notes = e.target.value; });
    $("[data-place]", w).addEventListener("click", () => place(w));
  }
  async function place(w) {
    if (busy) return; busy = true; const b = $("[data-place]", w), st = $("[data-st]", w), isNew = !cur; b.disabled = true; st.className = "status"; st.textContent = "Saving…";
    try {
      const lines = Object.entries(qty).filter(([, n]) => n > 0).map(([k, n]) => k[0] === "p" ? { product: k.slice(2), qty: n } : { line: k.slice(2), qty: n });
      const d = await rpc("bp_save_order", { p_order: cur?.id || null, p_lines: lines, p_notes: notes, p_seen: cur?.updated_at || null });
      data = d; openId = d.order_id; local.set(BAG, null); P.closeSheet(); q = ""; pick(); draw(); window.scrollTo(0, 0);
      P.toast(isNew ? `Order ${cur?.order_number || ""} placed` : "Changes saved");
      if (isNew) await mail(d.order_id);
    } catch (e) { st.textContent = oops(e); st.className = "status bad"; b.disabled = false; }
    busy = false;
  }
  async function mail(id) {
    const { data: r, error } = await P.client().functions.invoke("ppu-business-partner-mail", { body: { action: "ordered", id } });
    if (error || !r?.ok) return P.toast("Your order is in, but the email didn't send. Tap Email me a copy to try again.");
    const o = data.orders.find(x => x.id === id); if (o) o.confirm_sent_at = new Date().toISOString();
    el().querySelector(`[data-oid="${CSS.escape(id)}"] [data-mail]`)?.remove(); P.toast("We emailed you a copy of your order");
  }
  function details() {
    if (dirty && cur) return P.toast("Save your order changes first."); // saving details reloads the order
    P.sheet(`<h2 class="serif">My details</h2><p class="muted small">Used for new orders and any order we haven't placed yet. You log in with ${esc(data.member.email)}.</p><form class="form" data-f="details">${fields(data.member, false)}<button class="btn primary wide" type="submit">Save</button><p class="notice" data-msg hidden role="status"></p></form>`, { label: "My details" });
  }

  /* ---------- events ---------- */
  document.addEventListener("submit", async e => {
    const f = e.target.closest("[data-f]"); if (!f) return; e.preventDefault(); if (busy) return; busy = true;
    const b = f.querySelector("[type=submit]"), t = b.textContent, msg = $("[data-msg]", f), v = read(f); b.disabled = true; b.textContent = "One moment…"; say(msg, "");
    try {
      if (f.password) v.password = f.password.value; // exactly as typed, spaces included
      if (f.dataset.f === "login") await login(v.email.toLowerCase(), v.password);
      else if (f.dataset.f === "password") { await setPw(v.password); if (f.dataset.first !== undefined) { window.__holdReload = false; show(); } else { P.closeSheet(); $("[data-pwnudge]")?.remove(); } P.toast("Password saved"); }
      else if (f.dataset.f === "signup") await signup(v);
      else if (f.dataset.f === "code") await verify(f);
      else if (f.dataset.f === "testask") { asked = (await rpc("bp_test_request", { p: v })) || []; P.closeSheet(); drawTests(); P.toast("Request sent. It'll show here once it's scheduled."); }
      else { data = await rpc("bp_save_me", { p: v }); P.closeSheet(); show(); if (f.dataset.f === "details") P.toast("Details saved"); }
    } catch (err) { say(msg, oops(err)); }
    busy = false; if (b.isConnected) { b.disabled = false; b.textContent = t; }
  });
  document.addEventListener("click", e => { const b = e.target.closest("[data-pw]"), i = b && document.getElementById(b.dataset.pw); if (!i) return; const on = i.type === "password"; i.type = on ? "text" : "password"; b.textContent = on ? "Hide" : "Show"; b.setAttribute("aria-label", on ? "Hide password" : "Show password"); });
  document.addEventListener("click", async e => {
    const hit = s => e.target.closest(s); if (!hit("[data-bp]")) return;
    const v = hit("[data-view]"); if (v) { local.set(WAIT, null); window.__holdReload = false; return welcome(v.dataset.view); }
    if (hit("[data-logout]")) { local.set(BAG, null); await P.client().auth.signOut(); location.reload(); return; }
    if (hit("[data-resend]")) { const f = hit("form"), msg = $("[data-msg]", f); try { await sendCode(f.dataset.email); say(msg, "New code sent. Use the newest one.", "ok"); } catch (err) { say(msg, oops(err)); } return; }
    if (hit("[data-codelogin]") || hit("[data-forgot]")) { const f = hit("form"), msg = $("[data-msg]", f), b = hit("button"); if (busy || !f.email.reportValidity()) return; busy = b.disabled = true; say(msg, ""); try { await emailCode(f.email.value.trim().toLowerCase(), !!hit("[data-forgot]")); } catch (err) { say(msg, oops(err)); } busy = b.disabled = false; return; }
    if (hit("[data-shoplogin]")) { P.store.set("ppu-bp-home", 0); location.href = "login.html?site=shop"; return; }
    if (hit("[data-pwskip]")) { window.__holdReload = false; return show(); }
    if (hit("[data-password]")) return P.sheet(`<h2 class="serif">${hasPw() ? "Change password" : "Create a password"}</h2>${pwForm()}`, { label: "Password" });
    if (hit("[data-details]")) return details();
    if (hit("[data-review]")) return review();
    if (hit("[data-testask]")) return askTest();
    const tj = hit("[data-testjoin]"); if (tj) return joinTest(tj);
    const st = hit("[data-step]"); if (st) { const k = st.closest("[data-k]").dataset.k; return setQty(k, (qty[k] || 0) + Number(st.dataset.step)); }
    const o = data?.orders?.find(x => x.id === hit("[data-oid]")?.dataset.oid); if (!o) return;
    if (hit("[data-print]")) return PPUBizDoc.print(o);
    if (hit("[data-pdf]")) return PPUBizDoc.pdf(o);
    if (hit("[data-mail]")) return mail(o.id);
    if (hit("[data-cancel]") && !busy && confirm(`Cancel order ${o.order_number}?`)) { busy = true; try { data = await rpc("bp_cancel_order", { p_order: o.id }); pick(); draw(); P.toast("Order cancelled"); } catch (err) { P.toast(oops(err)); } busy = false; }
  });
  document.addEventListener("input", e => {
    if (e.target.matches("[data-search]")) { q = e.target.value.trim(); list(); }
    else if (e.target.matches("[data-bp] [data-qty]")) setQty(e.target.closest("[data-k]").dataset.k, e.target.value, true);
  });
  document.addEventListener("change", e => { if (e.target.matches("[data-bp] [data-qty]")) setQty(e.target.closest("[data-k]").dataset.k, e.target.value); });
  window.addEventListener("beforeunload", e => { if (dirty && cur) e.preventDefault(); });
  document.addEventListener("DOMContentLoaded", () => boot().catch(e => { el().innerHTML = `${head()}<p class="notice err">${esc(oops(e))}</p>`; }));
})();
