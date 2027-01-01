/* Patriot Peptides USA · Partner Program page (Dec 31 2026, replaces the wholesale application of Dec 18).
   Everyone sees the invitation. The terms come from ppu_program_info and only load for people who are signed in.
   They apply here (ppu_wholesale_apply) and Jeff approves or declines in the owner app (Partner program → Partners). */
(() => {
  const P = window.PST; if (!P) return;
  const esc = P.esc, $ = s => document.querySelector(s), HERE = "partner-program.html";
  const STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");
  const css = `.pgsteps{display:grid;gap:10px;margin:18px 0}.pgsteps div,.pgt{border:1px solid var(--line2);border-radius:12px;background:var(--card);padding:16px}.pgsteps b{display:block;margin-bottom:2px}
.pgt{margin:0 0 12px;border-left:3px solid var(--red)}.pgt h3{margin:2px 0 4px;font-size:1.35rem}.pgt ul{margin:8px 0 0;padding-left:18px}.pgf{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}.pgf div{flex:1 1 130px;border:1px solid var(--line);border-radius:10px;padding:10px 12px}.pgf b{display:block;font-size:1.2rem}.pgf small{color:var(--muted)}
.pgr{margin:0 0 14px}.pgr b{display:block}@media(min-width:760px){.pgsteps{grid-template-columns:repeat(3,1fr)}}`;
  const terms = d => `<h2 class="serif" style="margin-top:22px">Pick your tier</h2>${(d.tiers || []).map(t => `${t.alone ? `<h2 class="serif" style="margin-top:26px">Or get your own supplier</h2>` : ""}<section class="pgt"><span class="kick">Tier ${esc(t.n)}</span><h3 class="serif">${esc(t.name)}</h3>${t.tag ? `<p class="small" style="margin:0 0 4px">“${esc(t.tag)}”</p>` : ""}<p class="muted" style="margin:0">${esc(t.sub)}</p><div class="pgf">${(t.facts || []).map(f => `<div><b>${esc(f[0])}</b><small>${esc(f[1])}</small></div>`).join("")}</div><ul class="small">${(t.points || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul></section>`).join("")}
<h2 class="serif" style="margin-top:26px">How it works</h2>${(d.rules || []).map(r => `<div class="pgr"><b>${esc(r[0])}</b><span class="muted">${esc(r[1])}</span></div>`).join("")}`;

  async function run() {
    const box = $("[data-program]"); if (!box) return;
    document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);
    const user = await P.getUser().catch(() => null);
    if (!user) {
      const to = encodeURIComponent(HERE);
      box.innerHTML = `<p style="display:flex;flex-wrap:wrap;gap:10px"><a class="btn primary" href="login.html?redirect=${to}">Sign in to see the program</a> <a class="btn ghost" href="register.html?redirect=${to}">Create an account</a></p>
<div class="pgsteps"><div><b>1. Sign in</b><span class="muted small">Use your Patriot Peptides USA account, or make one. It's free.</span></div><div><b>2. See the details</b><span class="muted small">Each tier, what you get and what's expected.</span></div><div><b>3. Apply</b><span class="muted small">Every applicant has to be approved before they join.</span></div></div>`; return; }
    const partner = await P.client().rpc("ppu_my_partner").then(r => r.data, () => null);
    if (partner && partner.tier === 5) { box.innerHTML = `<div class="notice ok"><p>You're ${esc(partner.tier_name)}. Jeff sets you up with your own supplier, and you order from them directly. Your only requirement is to join every test the Business Partners run on your supplier.</p><a class="btn primary" href="contact.html">Contact Jeff</a></div>`; return; }
    if (partner && partner.has_prices) { box.innerHTML = `<div class="notice ok"><p>You're already in the program. Your terms are on your partner page.</p><a class="btn primary" href="vendor.html">Open my partner page</a></div>`; return; }
    const [info, mine] = await Promise.all([P.client().rpc("ppu_program_info").then(r => r.data, () => null), P.client().rpc("ppu_wholesale_mine").then(r => r.data, () => null)]);
    const body = info ? terms(info) : `<p class="notice err">The program details didn't load. Please refresh the page.</p>`;
    if (mine && mine.status === "pending") { box.innerHTML = `<div class="notice"><p style="margin:0"><b>Your application is in.</b> Jeff approves every applicant himself and will get back to you.</p></div>${body}`; return; }
    if (partner) { box.innerHTML = `<div class="notice ok"><p>You're a ${esc(partner.tier_name)} now. To move up a tier, <a href="contact.html">contact us</a>.</p></div>${body}`; return; }
    if (!info) { box.innerHTML = body; return; }
    const prof = await P.getProfile(user).catch(() => null) || {};
    box.innerHTML = `${mine && mine.status === "declined" ? `<p class="notice err">Your last application wasn't approved. You're welcome to apply again with more detail, or <a href="contact.html">contact us</a>.</p>` : ""}${body}
<h2 class="serif" style="margin-top:26px" id="apply">Apply</h2><p class="muted small">Every applicant has to be approved. Nothing is charged when you apply.</p>
<form class="osheet" data-pgform style="display:grid;gap:12px">
<fieldset style="border:0;padding:0;margin:0"><legend style="padding:0;margin:0 0 6px">Which tier do you want?</legend>${info.tiers.map(t => `<label style="display:flex;gap:10px;align-items:center;margin:0 0 8px;padding:10px 12px;border:1px solid var(--line2);border-radius:8px"><input type="radio" name="wants_tier" value="${esc(t.n)}" required style="width:20px;height:20px;flex:none;margin:0"><span><b>${esc(t.name)}</b>${t.tag ? ` <span class="small">“${esc(t.tag)}”</span>` : ""}<br><span class="muted small">${esc(t.sub)}</span></span></label>`).join("")}</fieldset>
<label>Business name, or your own name<input name="business_name" required maxlength="120" autocomplete="organization"></label>
<label>Your name<input name="contact_name" required maxlength="120" value="${esc([prof.first_name, prof.last_name].filter(Boolean).join(" "))}" autocomplete="name"></label>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><label>Phone<input name="phone" type="tel" maxlength="40" value="${esc(prof.phone || "")}" autocomplete="tel"></label>
<label>State<select name="state"><option value="">Choose…</option>${STATES.map(s => `<option${(prof.shipping_state || "") === s ? " selected" : ""}>${s}</option>`).join("")}</select></label></div>
<label>Website or social page (optional)<input name="website" maxlength="200" placeholder="https://"></label>
<label>What do you do?<select name="business_type"><option>Online research supply store</option><option>Retail or local reseller</option><option>Research lab or university</option><option>Clinic research program</option><option>Just getting started</option><option>Other</option></select></label>
<label>Which products are you most interested in? (optional)<input name="interests" maxlength="500" placeholder="e.g. PP-2-TZ, PP-3-RT, PP-BPC-157"></label>
<label>Anything else we should know? (optional)<textarea name="notes" rows="3" maxlength="1000"></textarea></label>
<label data-pgjoin hidden style="gap:10px;align-items:flex-start;font-size:14px"><input type="checkbox" name="agrees_join" style="margin-top:4px"><span>If I'm approved, I'll order <b>half of my tier's monthly minimum the day I join</b> and the rest before the end of that month.</span></label>
<label data-pgtests hidden style="gap:10px;align-items:flex-start;font-size:14px"><input type="checkbox" name="agrees_tests" style="margin-top:4px"><span>If I'm approved, I'll make the one-time payment and join <b>every test the Business Partners run on my supplier</b>.</span></label>
<label style="display:flex;gap:10px;align-items:flex-start;font-size:14px"><input type="checkbox" name="agrees_ruo" required style="margin-top:4px"><span>I understand every product is sold for <b>research use only</b>, not for human or veterinary use. If I resell, I will keep research-use-only labeling and will not make health or treatment claims.</span></label>
<button class="btn primary wide" type="submit">Send my application</button><p class="status" role="status" data-pgst></p></form>`;
    const f = box.querySelector("[data-pgform]"), jl = f.querySelector("[data-pgjoin]");
    f.addEventListener("change", e => { if (e.target.name !== "wants_tier") return; const buys = ["2", "3", "4"].includes(e.target.value); /* tier 5 has no minimum */ jl.hidden = !buys; jl.style.display = buys ? "flex" : "none"; f.agrees_join.required = buys;
      const five = e.target.value === "5", tl = f.querySelector("[data-pgtests]"); tl.hidden = !five; tl.style.display = five ? "flex" : "none"; f.agrees_tests.required = five; });
    f.addEventListener("submit", async e => {
      e.preventDefault(); const st = f.querySelector("[data-pgst]"), btn = f.querySelector("button[type=submit]");
      const p = Object.fromEntries(["business_name", "contact_name", "phone", "state", "website", "business_type", "interests", "notes"].map(k => [k, f[k].value.trim()]));
      p.wants_tier = f.wants_tier.value; p.agrees_ruo = f.agrees_ruo.checked; btn.disabled = true; st.textContent = "Sending…"; st.className = "status";
      const r = await P.client().rpc("ppu_wholesale_apply", { p });
      if (r.error) { st.textContent = r.error.message; st.className = "status bad"; btn.disabled = false; return; }
      box.innerHTML = `<div class="notice ok"><p><b>Thanks, your application is in.</b> Jeff approves every applicant himself and will get back to you.</p><a class="btn ghost" href="catalog.html">Browse the collection</a></div>`; scrollTo(0, 0);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
})();
