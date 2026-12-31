/* Patriot Peptides USA · owner app: Insights, send a pop-up to someone on the site (Dec 31 2026, Jeff).
   Any button with data-pop-user (a member) or data-pop-visitor (a browser that isn't signed in) opens it.
   ppu_popup_send saves the message; the store shows it within about 10 seconds (popWatch in pst-core.js). */
(function () {
  "use strict";
  const P = window.PST, { esc } = P;
  // name, message, who it's for ("m" = signed-in members only, "v" = not signed in only). Help messages point to the store's chat button, which reaches Jeff.
  const CHAT = "Tap the red chat button and choose \"Talk to Jeff live.\"";
  const QUICK = [["Can I help?", `Hi, it's Jeff at Patriot Peptides USA. Can I help you with anything? ${CHAT}`],
    ["Need some help?", `Hi, it's Jeff at Patriot Peptides USA. Do you need some help? ${CHAT}`],
    ["Checkout help", `Hi, it's Jeff at Patriot Peptides USA. Do you need a hand checking out? ${CHAT}`],
    ["Thank you", "Thanks for shopping with Patriot Peptides USA!"],
    ["Welcome 10%", "Welcome to Patriot Peptides! Enjoy 10% off your first order. Create a free account and use code WELCOME10.", "v"],
    ["Review credit", "Thanks for your review! $10 store credit was just added to your account. Check \"Use my store credit\" in your bag to use it.", "m"]];
  const button = m => `<button type="button" class="btn ghost sm" ${m.user ? `data-pop-user="${esc(m.user)}"` : `data-pop-visitor="${esc(m.visitor)}"`} data-pop-name="${esc(m.name || "")}">Send message</button>`;
  function compose(user, visitor, name) {
    const w = P.sheet(`<div class="osheet"><div class="oshead"><div><small class="muted">Pop-up message</small><h2 class="serif" style="overflow-wrap:anywhere">${esc(name || "Visitor, not signed in")}</h2></div></div>
<div data-popform><p class="muted small">It pops up on their screen in about 10 seconds. If they've left, it shows if they come back within 24 hours.</p>
<div style="display:flex;flex-wrap:wrap;gap:8px;margin:10px 0">${QUICK.map((q, i) => !q[2] || q[2] === (user ? "m" : "v") ? `<button type="button" class="btn ghost sm" data-popq="${i}">${esc(q[0])}</button>` : "").join("")}</div>
<textarea data-poptext rows="4" maxlength="300" placeholder="Type your message" aria-label="Message" style="width:100%;font-size:16px"></textarea>
<button type="button" class="btn primary wide" data-popsend style="margin-top:10px">Send</button></div><p class="status" data-popstat role="status"></p></div>`, { label: "Send a message" });
    const $ = s => w.querySelector(s), t = $("[data-poptext]"), st = $("[data-popstat]");
    w.addEventListener("click", async e => {
      const q = e.target.closest("[data-popq]"); if (q) { t.value = QUICK[q.dataset.popq][1]; st.textContent = ""; return; }
      const b = e.target.closest("[data-popsend]"); if (!b) return;
      const body = t.value.trim(); if (!body) { st.className = "status bad"; st.textContent = "Type a message first."; return; }
      b.disabled = true; b.textContent = "Sending…"; st.textContent = "";
      const { data: id, error } = await P.client().rpc("ppu_popup_send", { p_user: user || null, p_visitor: user ? null : visitor, p_body: body });
      if (error) { b.disabled = false; b.textContent = "Send"; st.className = "status bad"; st.textContent = "Not sent: " + error.message; return; }
      $("[data-popform]").innerHTML = `<p style="margin:12px 0;padding:12px;border:1px solid var(--line);border-radius:10px;overflow-wrap:anywhere;white-space:pre-line">${esc(body)}</p>`;
      st.className = "status"; st.textContent = "Sent. Waiting for them to see it…";
      const t0 = Date.now();
      (async function check() {
        if (!w.isConnected) return;
        const r = await P.client().rpc("ppu_popup_status", { p_id: id });
        if (r.data?.seen_at) { st.className = "status ok"; st.textContent = `It's on their screen (${new Date(r.data.seen_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}).`; return; }
        if (Date.now() - t0 > 45e3) st.textContent = "Sent, but not seen yet. They may have left or switched away. It shows if they come back within 24 hours.";
        if (Date.now() - t0 < 6e5) setTimeout(check, 3000);
      })();
    });
  }
  document.addEventListener("click", e => { const b = e.target.closest?.("[data-pop-user],[data-pop-visitor]"); if (b) { e.preventDefault(); compose(b.dataset.popUser, b.dataset.popVisitor, b.dataset.popName); } });
  window.PPUPopup = { button };
})();
