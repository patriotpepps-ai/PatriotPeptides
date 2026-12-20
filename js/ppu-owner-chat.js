/* Patriot Peptides USA · owner app: AI Chat (Dec 20 2026). More → AI Chat.
   Recent storefront conversations, Talk to Jeff requests, and business hours.
   Does not change the saved More-card order. */
(() => {
  const P = window.PST, esc = P.esc, db = () => P.client();
  let host = null, sessions = [], messages = {}, settings = null, view = "all", openId = null;
  const when = t => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const DAYS = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]];
  const FALLBACK_HOURS = { mon: { open: "06:00", close: "22:00" }, tue: { open: "06:00", close: "22:00" }, wed: { open: "06:00", close: "22:00" }, thu: { open: "06:00", close: "22:00" }, fri: { open: "06:00", close: "22:00" }, sat: { open: "06:00", close: "22:00" }, sun: { open: "06:00", close: "22:00" } };

  async function load() {
    const [s, set] = await Promise.all([
      db().from("ppu_chat_sessions").select("*").order("last_message_at", { ascending: false }).limit(80),
      db().from("ppu_chat_settings").select("*").eq("id", 1).maybeSingle()
    ]);
    if (s.error) throw s.error;
    sessions = s.data || [];
    settings = set.data || { enabled: true, timezone: "America/Los_Angeles", hours: FALLBACK_HOURS, greeting: "" };
    if (openId) {
      const m = await db().from("ppu_chat_messages").select("*").eq("session_id", openId).order("created_at", { ascending: true }).limit(200);
      if (!m.error) messages[openId] = m.data || [];
    }
  }

  function hoursForm() {
    const h = settings.hours || FALLBACK_HOURS;
    return `<form class="nalbox" data-chat-hours>
<h2 class="serif">Widget &amp; hours</h2>
<label class="toggle"><input type="checkbox" name="enabled" ${settings.enabled ? "checked" : ""}><span>Show the chat widget on the shop<small>On by default. Uncheck to hide it from shoppers.</small></span></label>
<p class="muted small">Timezone is America/Los_Angeles. Default hours are 6:00 AM–10:00 PM PT, every day. You can edit them here.</p>
${DAYS.map(([k, lab]) => {
      const slot = h[k];
      return `<div class="cf2" style="margin-top:8px"><label>${lab} open<input name="${k}_open" type="time" value="${esc(slot?.open || "")}"></label><label>${lab} close<input name="${k}_close" type="time" value="${esc(slot?.close || "")}"></label></div>`;
    }).join("")}
<p class="muted small">Clear both times on a day to mark it closed.</p>
<button class="btn primary" type="submit">Save hours</button>
<p class="status" data-chat-saved></p>
</form>`;
  }

  function draw() {
    const list = view === "jeff" ? sessions.filter(s => s.escalated) : sessions;
    const detail = openId && sessions.find(s => s.id === openId);
    host.innerHTML = `<p class="muted small">Storefront chat logs. Guardrail refusals and Talk to Jeff requests are flagged. Shoppers cannot read these rows.</p>
${hoursForm()}
<div class="oseg two" role="tablist" style="margin:14px 0"><button type="button" class="${view === "all" ? "on" : ""}" data-cview="all">All (${sessions.length})</button><button type="button" class="${view === "jeff" ? "on" : ""}" data-cview="jeff">Talk to Jeff (${sessions.filter(s => s.escalated).length})</button></div>
${detail ? `<article class="nalbox" data-chat-detail>
<header><b>${esc(detail.visitor_name || "Visitor")}</b> ${detail.escalated ? `<span class="gchip warn">${esc(detail.escalation_kind || "escalated")}</span>` : ""}<small class="muted"> · ${esc(when(detail.last_message_at))}</small></header>
<p class="small muted">${esc(detail.visitor_contact || "No contact left")}${detail.page_url ? ` · ${esc(detail.page_url)}` : ""}</p>
${(messages[detail.id] || []).map(m => `<p class="msgbody"><b>${esc(m.role)}</b>${m.guardrail_triggered ? " · guardrail" : ""}${m.escalated ? " · Jeff" : ""}<br>${esc(m.content)}</p>`).join("") || `<p class="muted small">No messages.</p>`}
<button class="btn ghost sm" type="button" data-cclose>Back to list</button>
</article>` : (list.length ? `<div class="gbox">${list.map(s => `<button type="button" class="gcard" data-copen="${esc(s.id)}" style="text-align:left;width:100%;color:inherit;font:inherit"><div><span class="kick">${esc(when(s.last_message_at))}</span><b>${esc(s.visitor_name || "Visitor")}${s.escalated ? " · Talk to Jeff" : ""}</b><small>${esc(s.visitor_contact || s.page_url || "Chat session")}${s.escalation_kind ? ` · ${esc(s.escalation_kind)}` : ""}</small></div></button>`).join("")}</div>` : `<div class="nalbox"><p class="muted small" style="margin:0">${view === "jeff" ? "No Talk to Jeff requests yet." : "No chat conversations yet."}</p></div>`)}`;
  }

  async function saveHours(form) {
    const hours = {};
    DAYS.forEach(([k]) => {
      const open = form[`${k}_open`].value, close = form[`${k}_close`].value;
      hours[k] = open && close ? { open, close } : null;
    });
    const patch = { enabled: !!form.enabled.checked, timezone: "America/Los_Angeles", hours, updated_at: new Date().toISOString() };
    const { error } = await db().from("ppu_chat_settings").update(patch).eq("id", 1);
    const st = form.querySelector("[data-chat-saved]");
    if (error) { if (st) { st.textContent = error.message; st.className = "status bad"; } return; }
    settings = { ...settings, ...patch };
    if (st) { st.textContent = "Saved."; st.className = "status ok"; }
    P.toast?.("Chat settings saved");
  }

  async function pane(el) {
    host = el; el.innerHTML = `<p class="muted small">Loading…</p>`;
    if (!el.dataset.cbound) {
      el.dataset.cbound = "1";
      el.addEventListener("click", async e => {
        const v = e.target.closest("[data-cview]"); if (v) { view = v.dataset.cview; openId = null; return draw(); }
        const o = e.target.closest("[data-copen]"); if (o) { openId = o.dataset.copen; try { await load(); } catch {} return draw(); }
        if (e.target.closest("[data-cclose]")) { openId = null; return draw(); }
      });
      el.addEventListener("submit", e => { const f = e.target.closest("[data-chat-hours]"); if (!f) return; e.preventDefault(); saveHours(f); });
    }
    try { await load(); draw(); } catch (err) { el.innerHTML = `<p class="notice err">${esc(err.message)}. Apply the AI chat migration and deploy ppu-chat before this page can load logs.</p>`; }
  }
  window.PPUChatOwner = { pane };
})();
