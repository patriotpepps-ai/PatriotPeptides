/* Patriot Peptides USA · owner app: Insights, send a pop-up to someone on the site and read what they write back (Dec 31 2026, Jeff).
   Any button with data-pop-user (a member) or data-pop-visitor (a browser that isn't signed in) opens the conversation.
   ppu_popup_send saves the message; the store shows it within about 10 seconds (popWatch in pst-core.js). Replies: 99bj. */
(function () {
  "use strict";
  const P = window.PST, { esc } = P;
  // name, message, who it's for ("m" = signed-in members only, "v" = not signed in only)
  const HI = "Hi, it's Jeff at Patriot Peptides USA.";
  const QUICK = [["Any questions?", "Welcome to Patriot Peptides! Do you have any questions?"],
    ["Can I help?", `${HI} Can I help you with anything?`],
    ["Need some help?", `${HI} Do you need some help?`],
    ["Checkout help", `${HI} Do you need a hand checking out?`],
    ["Thank you", "Thanks for shopping with Patriot Peptides USA!"],
    ["Welcome 10%", "Welcome to Patriot Peptides! Enjoy 10% off your first order. Create a free account and use code WELCOME10.", "v"],
    ["Review credit", "Thanks for your review! $10 store credit was just added to your account. Check \"Use my store credit\" in your bag to use it.", "m"]];
  const when = t => { const d = new Date(t); return (d.toDateString() === new Date().toDateString() ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + ", ") + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); };
  const button = (m, label) => `<button type="button" class="btn ghost sm" ${m.user ? `data-pop-user="${esc(m.user)}"` : `data-pop-visitor="${esc(m.visitor)}"`} data-pop-name="${esc(m.name || "")}">${esc(label || "Send message")}</button>`;
  function compose(user, visitor, name) {
    const w = P.sheet(`<div class="osheet"><div class="oshead"><div><small class="muted">Pop-up message</small><h2 class="serif" style="overflow-wrap:anywhere">${esc(name || "Visitor, not signed in")}</h2></div></div>
<p class="muted small">It pops up on their screen in about 10 seconds, and they can write back. If they've left, it shows if they come back within 24 hours.</p>
<div data-poplog aria-live="polite" style="max-height:38vh;overflow:auto"></div>
<div style="display:flex;flex-wrap:wrap;gap:8px;margin:10px 0">${QUICK.map((q, i) => !q[2] || q[2] === (user ? "m" : "v") ? `<button type="button" class="btn ghost sm" data-popq="${i}">${esc(q[0])}</button>` : "").join("")}</div>
<textarea data-poptext rows="3" maxlength="300" placeholder="Type your message" aria-label="Message" style="width:100%;font-size:16px"></textarea>
<button type="button" class="btn primary wide" data-popsend style="margin-top:10px">Send</button><p class="status" data-popstat role="status"></p></div>`, { label: "Messages" });
    const $ = s => w.querySelector(s), t = $("[data-poptext]"), st = $("[data-popstat]"), log = $("[data-poplog]"), who = { p_user: user || null, p_visitor: user ? null : visitor };
    let shown = "", timer = null, misses = 0; const BAD = "Your connection dropped for a moment. Trying again…";
    async function load() {
      clearTimeout(timer); if (!w.isConnected || !log.isConnected) return drawBox();
      if (!document.hidden) {
        const { data, error } = await P.client().rpc("ppu_popup_thread", who);
        if (error) { if (++misses >= 3 && !st.textContent.startsWith("Not sent")) { st.className = "status bad"; st.textContent = BAD; } } // one dropped check isn't worth a warning (Jeff)
        else {
          misses = 0; if (st.textContent === BAD) { st.className = "status"; st.textContent = ""; }
          const html = (data || []).map(m => `<div style="margin:0 0 10px;text-align:${m.mine ? "right" : "left"}"><p style="display:inline-block;max-width:88%;margin:0;padding:9px 12px;border-radius:14px;text-align:left;white-space:pre-line;overflow-wrap:anywhere;${m.mine ? "background:#C8102E;color:#fff" : "background:rgba(127,140,180,.2)"}">${esc(m.body)}</p><br><small class="muted">${m.mine ? "You" : esc(name || "Visitor")} · ${esc(when(m.at))}${m.mine ? (m.seen_at ? " · Seen" : " · Not seen yet") : ""}</small></div>`).join("");
          if (html !== shown) { shown = html; log.innerHTML = html; log.scrollTop = log.scrollHeight; }
        }
      }
      clearTimeout(timer); timer = setTimeout(load, 4000);
    }
    w.addEventListener("click", async e => {
      if (!log.isConnected) return;
      const q = e.target.closest("[data-popq]"); if (q) { t.value = QUICK[q.dataset.popq][1]; st.textContent = ""; return; }
      const b = e.target.closest("[data-popsend]"); if (!b) return;
      const body = t.value.trim(); if (!body) { st.className = "status bad"; st.textContent = "Type a message first."; return; }
      b.disabled = true; b.textContent = "Sending…"; st.textContent = "";
      const { error } = await P.client().rpc("ppu_popup_send", { ...who, p_body: body });
      b.disabled = false; b.textContent = "Send";
      if (error) { st.className = "status bad"; st.textContent = "Not sent: " + error.message; return; }
      t.value = ""; st.className = "status"; st.textContent = "Sent."; load();
    });
    load();
  }
  /* The Messages card at the top of Insights: people who wrote back in the last 14 days */
  let boxT = null;
  async function drawBox() {
    clearTimeout(boxT); const box = document.querySelector("[data-popbox]"); if (!box) return;
    boxT = setTimeout(drawBox, 15000); if (document.hidden || box.parentElement.closest("[hidden]")) return;
    const { data, error } = await P.client().rpc("ppu_popup_threads"), a = data || []; if (error) return;
    const n = a.reduce((s, x) => s + Number(x.unread), 0); box.hidden = !a.length;
    box.innerHTML = `<h3 class="kick">Messages${n ? ` (${n} new)` : ""}</h3>${a.map(x => `<div data-popthread style="padding:9px 0;border-top:1px solid var(--line);overflow-wrap:anywhere"><b>${esc(x.name || "Visitor, not signed in")}</b>${Number(x.unread) ? ` <span class="gchip ok">New</span>` : ""}<br><span>${esc(x.last_body)}</span><br><small class="muted">${esc(when(x.last_at))}</small><p style="margin:6px 0 0">${button({ user: x.user_id, visitor: x.visitor, name: x.name }, "Reply")}</p></div>`).join("")}`;
  }
  document.addEventListener("click", e => { const b = e.target.closest?.("[data-pop-user],[data-pop-visitor]"); if (b) { e.preventDefault(); compose(b.dataset.popUser, b.dataset.popVisitor, b.dataset.popName); } });
  window.PPUPopup = { button, drawBox };
})();
