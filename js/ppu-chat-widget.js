/* Patriot Peptides USA · embeddable AI chat widget (Dec 20 2026)
   One script tag on a storefront page:
     <script defer src="js/ppu-chat-widget.js?v=4"></script>
   pst-core.js also loads this file on shop pages. The widget is on by default
   (6:00 AM–10:00 PM America/Los_Angeles, every day) and can be switched off in More → AI Chat.
   For laboratory research use only. */
(() => {
  if (window.PPUChatWidget) return;
  window.PPUChatWidget = true;
  const SKIP = /(?:^|\/)(?:owner|admin|admin-coa|vendor|vendor-prices|reports|report-writer|inventory|products|customers|discounts|discounts_promotions|catalog-ads|manual-order|availability-requests|bulk-requests|promotions|labels)\.html$/i;
  if (SKIP.test(location.pathname) || document.body?.dataset.page === "owner") return;

  const CFG = window.PST?.CFG || {
    url: "https://aoovvhbjugmqevwvekku.supabase.co",
    key: "sb_publishable_TBBWnARIoBJwvvJQAxJ0ug_Rw23NDsU"
  };
  const FN = `${CFG.url}/functions/v1/ppu-chat`;
  const PREVIEW = /(?:^|[?&])ppu-chat=1(?:&|$)/.test(location.search);
  const FALLBACK = {
    enabled: true,
    timezone: "America/Los_Angeles",
    hours: { mon: { open: "06:00", close: "22:00" }, tue: { open: "06:00", close: "22:00" }, wed: { open: "06:00", close: "22:00" }, thu: { open: "06:00", close: "22:00" }, fri: { open: "06:00", close: "22:00" }, sat: { open: "06:00", close: "22:00" }, sun: { open: "06:00", close: "22:00" } },
    greeting: "Hi, I can help with orders, shipping, payments, lab reports, and product catalog questions. Patriot Peptides USA supplies compounds strictly for laboratory research use only."
  };

  const css = `
#ppu-chat-root{all:initial;font-family:Inter,system-ui,sans-serif;--ppu-chat-top:calc(env(safe-area-inset-top,0px) + 148px);--ppu-chat-left:calc(12px + env(safe-area-inset-left,0px));--ppu-chat-tab:calc(64px + env(safe-area-inset-bottom,0px))}
#ppu-chat-root *{box-sizing:border-box}
@media (min-width:900px){#ppu-chat-root{--ppu-chat-top:calc(env(safe-area-inset-top,0px) + 128px);--ppu-chat-left:calc(16px + env(safe-area-inset-left,0px));--ppu-chat-tab:0px}}
.ppu-chat-launch{position:fixed;left:var(--ppu-chat-left);top:var(--ppu-chat-top);right:auto;bottom:auto;z-index:9200;width:52px;height:52px;border:0;border-radius:50%;background:linear-gradient(180deg,#E0203E,#A80C26);color:#fff;box-shadow:0 10px 24px rgba(0,0,0,.38);cursor:pointer;display:grid;place-items:center;transform:none;transition:none}
.ppu-chat-launch svg{display:block}
.ppu-chat-launch[hidden]{display:none!important}
.ppu-chat-back{position:fixed;inset:0;background:rgba(4,8,18,.55);z-index:9201;opacity:0;pointer-events:none;transition:opacity .2s}
.ppu-chat-back.on{opacity:1;pointer-events:auto}
.ppu-chat-draw{position:fixed;z-index:9202;background:#0A1020;color:#F3F1EC;border:1px solid #2E3A58;box-shadow:0 18px 40px rgba(0,0,0,.5);display:flex;flex-direction:column;overflow:hidden}
@media (max-width:899px){.ppu-chat-back{top:var(--ppu-chat-top);bottom:var(--ppu-chat-tab)}.ppu-chat-draw{left:8px;right:8px;top:var(--ppu-chat-top);bottom:calc(var(--ppu-chat-tab) + 8px);width:auto;height:auto;max-height:none;border-radius:16px;transform:translateY(-10px);opacity:0;pointer-events:none;transition:opacity .18s,transform .18s}.ppu-chat-draw.on{opacity:1;pointer-events:auto;transform:none}.ppu-chat-ft{padding-bottom:12px}}
@media (min-width:900px){.ppu-chat-draw{left:var(--ppu-chat-left);right:auto;top:calc(var(--ppu-chat-top) + 60px);bottom:auto;width:min(380px,calc(100vw - 32px));height:min(72vh,620px);max-height:calc(100dvh - var(--ppu-chat-top) - 76px);border-radius:16px;transform:translateY(-8px);opacity:0;pointer-events:none;transition:opacity .18s,transform .18s}.ppu-chat-draw.on{opacity:1;pointer-events:auto;transform:none}}
.ppu-chat-hd{display:flex;align-items:center;gap:10px;padding:12px 14px;background:#0E1838;border-bottom:3px solid #C8102E}
.ppu-chat-hd b{font:700 15px Inter,sans-serif;letter-spacing:.02em}
.ppu-chat-hd small{display:block;color:#C7CCD4;font-size:11px}
.ppu-chat-hd button{margin-left:auto;background:transparent;border:0;color:#F3F1EC;font-size:22px;cursor:pointer;line-height:1}
.ppu-chat-log{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#0A1020}
.ppu-chat-b{max-width:88%;padding:9px 11px;border-radius:12px;font:14px/1.45 Inter,sans-serif;white-space:pre-wrap}
.ppu-chat-b.bot{align-self:flex-start;background:#141F38;border:1px solid #243050}
.ppu-chat-b.me{align-self:flex-end;background:#12266E;color:#fff}
.ppu-chat-b.note{align-self:stretch;background:#111A30;border-left:3px solid #C8102E;font-size:13px}
.ppu-chat-ft{padding:10px 12px 12px;border-top:1px solid #243050;background:#0D1527}
.ppu-chat-row{display:flex;gap:8px}
.ppu-chat-row input,.ppu-chat-row textarea,.ppu-chat-jeff input,.ppu-chat-jeff textarea{flex:1;width:100%;background:#111A30;color:#F3F1EC;border:1px solid #2E3A58;border-radius:10px;padding:10px;font:14px Inter,sans-serif}
.ppu-chat-row button,.ppu-chat-jeff button,.ppu-chat-live{background:#C8102E;color:#fff;border:0;border-radius:10px;padding:10px 12px;font:700 13px Inter,sans-serif;cursor:pointer}
.ppu-chat-live{width:100%;margin:0 0 8px;background:#12266E}
.ppu-chat-ruo{margin:8px 0 0;color:#C7CCD4;font:11px/1.35 Inter,sans-serif;text-align:center}
.ppu-chat-jeff{display:none;gap:8px;flex-direction:column;margin-bottom:8px}
.ppu-chat-jeff.on{display:flex}
.ppu-chat-err{color:#E8475F;font-size:12px;margin:6px 0 0}
`;

  const $ = (s, r = document) => r.querySelector(s);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  };
  const sid = () => {
    let k = store.get("ppu_chat_sid", "");
    if (!/^[a-zA-Z0-9_-]{8,80}$/.test(k)) { k = (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random().toString(16).slice(2); store.set("ppu_chat_sid", k); }
    return k;
  };

  function zoned(date, tz) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date).map(p => [p.type, p.value]));
    const day = String(parts.weekday || "").slice(0, 3).toLowerCase();
    return { day, hm: `${parts.hour}:${parts.minute}` };
  }
  function toMin(hm) { const m = String(hm || "").match(/^(\d{1,2}):(\d{2})$/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
  function inHours(settings) {
    const s = settings || FALLBACK, tz = s.timezone || FALLBACK.timezone, hours = s.hours || FALLBACK.hours;
    const { day, hm } = zoned(new Date(), tz), slot = hours[day];
    if (!slot || !slot.open || !slot.close) return false;
    const now = toMin(hm), a = toMin(slot.open), b = toMin(slot.close);
    return now != null && a != null && b != null && now >= a && now < b;
  }

  async function api(body) {
    const headers = { "Content-Type": "application/json", apikey: CFG.key, Authorization: `Bearer ${CFG.key}` };
    try {
      const tok = window.PST?.client && (await window.PST.client().auth.getSession())?.data?.session?.access_token;
      if (tok) headers.Authorization = `Bearer ${tok}`;
    } catch {}
    let r, j = {};
    try {
      r = await fetch(FN, { method: "POST", headers, body: JSON.stringify({ ...body, session_key: sid(), preview: PREVIEW, page_url: location.href.slice(0, 300) }) });
      j = await r.json().catch(() => ({}));
    } catch {
      throw new Error("Chat is unavailable right now. Please use the Contact page.");
    }
    if (!r.ok || j.ok === false) throw new Error(j.error || "Chat is unavailable right now. Please use the Contact page.");
    if (j.session_key) store.set("ppu_chat_sid", j.session_key);
    return j;
  }

  async function loadSettings() {
    try {
      const r = await fetch(`${CFG.url}/rest/v1/ppu_chat_settings?select=enabled,timezone,hours,greeting&id=eq.1`, { headers: { apikey: CFG.key, Authorization: `Bearer ${CFG.key}` } });
      const rows = r.ok ? await r.json() : [];
      if (rows?.[0]) return { ...FALLBACK, ...rows[0], hours: rows[0].hours || FALLBACK.hours };
    } catch {}
    return { ...FALLBACK };
  }

  function mount(settings) {
    if ($("#ppu-chat-root")) return;
    const root = document.createElement("div");
    root.id = "ppu-chat-root";
    const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);
    root.innerHTML = `<button type="button" class="ppu-chat-launch" aria-label="Open chat">${icon()}</button>
<div class="ppu-chat-back" data-chat-back></div>
<section class="ppu-chat-draw" role="dialog" aria-label="Patriot Peptides USA chat" hidden>
  <header class="ppu-chat-hd"><div><b>Patriot Peptides USA</b><small data-chat-hours></small></div><button type="button" data-chat-close aria-label="Close chat">×</button></header>
  <div class="ppu-chat-log" data-chat-log></div>
  <div class="ppu-chat-ft">
    <button type="button" class="ppu-chat-live" data-chat-live hidden>Talk to Jeff live</button>
    <form class="ppu-chat-jeff" data-chat-jeff>
      <input name="name" maxlength="80" placeholder="Your name" autocomplete="name" required>
      <input name="contact" maxlength="160" placeholder="Email or phone" autocomplete="email" required>
      <textarea name="message" maxlength="2000" rows="3" placeholder="How can Jeff help?" required></textarea>
      <input name="website" tabindex="-1" autocomplete="off" hidden>
      <button type="submit">Send to Jeff</button>
    </form>
    <form class="ppu-chat-row" data-chat-form>
      <input name="message" maxlength="800" placeholder="Ask a store question" autocomplete="off">
      <button type="submit">Send</button>
    </form>
    <p class="ppu-chat-err" data-chat-err hidden></p>
    <p class="ppu-chat-ruo">For laboratory research use only</p>
  </div>
</section>`;
    document.body.appendChild(root);
    watchChatPlace();

    const draw = $(".ppu-chat-draw", root), back = $("[data-chat-back]", root), log = $("[data-chat-log]", root);
    const liveBtn = $("[data-chat-live]", root), jeff = $("[data-chat-jeff]", root), err = $("[data-chat-err]", root);
    const hoursOpen = () => inHours(settings);
    const paintHours = () => {
      const open = hoursOpen();
      $("[data-chat-hours]", root).textContent = open ? "Jeff is available · America/Los_Angeles hours" : "AI answers · Jeff is away right now";
      liveBtn.hidden = !open;
      liveBtn.textContent = "Talk to Jeff live";
    };
    const add = (text, cls) => { const d = document.createElement("div"); d.className = `ppu-chat-b ${cls}`; d.textContent = text; log.appendChild(d); log.scrollTop = log.scrollHeight; };
    const sayErr = t => { err.hidden = !t; err.textContent = t || ""; };
    const launch = $(".ppu-chat-launch", root);
    const open = () => { syncLaunch(); draw.hidden = false; launch.hidden = true; requestAnimationFrame(() => { draw.classList.add("on"); back.classList.add("on"); }); paintHours(); if (!log.childElementCount) add(settings.greeting || FALLBACK.greeting, "bot"); };
    const close = () => { draw.classList.remove("on"); back.classList.remove("on"); setTimeout(() => { draw.hidden = true; launch.hidden = overlayOpen(); syncLaunch(); }, 200); jeff.classList.remove("on"); };

    launch.onclick = open;
    $("[data-chat-close]", root).onclick = close;
    back.onclick = close;
    liveBtn.onclick = () => { jeff.classList.toggle("on"); sayErr(""); };
    $("[data-chat-form]", root).addEventListener("submit", async e => {
      e.preventDefault(); sayErr("");
      const inp = e.target.message, text = inp.value.trim(); if (text.length < 2) return;
      inp.value = ""; add(text, "me");
      try {
        const j = await api({ action: "chat", message: text });
        add(j.reply, j.guardrail ? "note" : "bot");
        if (j.offer_jeff) {
          add(hoursOpen() ? "You can tap Talk to Jeff live, or leave a note below." : "Jeff is away. You can leave a note and he will follow up.", "note");
          jeff.classList.add("on");
        }
      } catch (ex) { sayErr(ex.message); }
    });
    jeff.addEventListener("submit", async e => {
      e.preventDefault(); sayErr("");
      const f = e.target;
      try {
        const j = await api({ action: "handoff", name: f.name.value, contact: f.contact.value, message: f.message.value, live: hoursOpen(), website: f.website.value });
        add(j.reply, "bot"); jeff.reset(); jeff.classList.remove("on");
      } catch (ex) { sayErr(ex.message); }
    });
    setInterval(paintHours, 60000);
  }

  function icon() {
    return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 6h14v9H8l-3 3z"/></svg>`;
  }

  const TOP_CHROME = ".pvbar,.annc,.sister,.hd";
  const TOP_NOTES = "#updnote.in,#pushnote.in";
  let lockedTop = null, lockedTab = null, headerSeen = false;
  function boxOf(el) {
    if (!el || el.hidden) return null;
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    return r;
  }
  function overlayOpen() {
    const drawer = document.getElementById("drawer");
    const mega = document.getElementById("mega");
    return !!(document.getElementById("gate") || document.querySelector(".sheetwrap") || (drawer && !drawer.hidden) || (mega && !mega.hidden));
  }
  function chromeHeight(el) {
    if (!el || el.hidden) return 0;
    const st = getComputedStyle(el);
    if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) return 0;
    return el.offsetHeight > 1 ? el.offsetHeight : 0;
  }
  /* Resting header-stack height. Sum offsetHeight values so a mid-page reload
     cannot pick up the sticky header's scrolled offsetTop (Chrome reports that
     as the stuck position, which would shove the launcher off-screen). */
  function headerStackHeight() {
    let top = 0;
    TOP_CHROME.split(",").forEach(sel => {
      document.querySelectorAll(sel).forEach(el => { top += chromeHeight(el); });
    });
    return top;
  }
  function restBox(el) {
    const r = boxOf(el);
    if (!r) return null;
    const sy = window.scrollY || window.pageYOffset || 0;
    return { top: r.top + sy, bottom: r.bottom + sy, left: r.left, right: r.right };
  }
  function measureLaunchTop() {
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const mobile = window.matchMedia("(max-width:899px)").matches;
    let top = headerStackHeight();
    document.querySelectorAll(TOP_NOTES).forEach(el => {
      const h = chromeHeight(el);
      if (h) top = Math.max(top, h + 10);
    });
    if (top < 48) top = mobile ? 118 : 96;
    let launchTop = Math.ceil(top + 10);
    const launchLeft = mobile ? 12 : 16, launchSize = 52;
    const restBand = launchTop + 160;
    for (let i = 0; i < 6; i++) {
      let bumped = false;
      document.querySelectorAll("a,button").forEach(el => {
        if (el.closest("#ppu-chat-root") || el.closest(".hd") || el.closest(".tabbar") || el.closest(".annc") || el.closest(".sister")) return;
        const st = getComputedStyle(el);
        if (st.position === "fixed" || st.position === "sticky") return;
        const r = restBox(el);
        if (!r || r.top > restBand) return;
        if (r.top > launchTop + launchSize || r.bottom < launchTop) return;
        const hitX = r.left < launchLeft + launchSize + 4 && r.right > launchLeft - 4;
        if (!hitX) return;
        const next = Math.ceil(r.bottom + 8);
        if (next > launchTop) { launchTop = next; bumped = true; }
      });
      if (!bumped) break;
    }
    const maxTop = Math.max(56, vh - (mobile ? 80 : 24) - launchSize);
    return Math.min(launchTop, maxTop);
  }
  function measureTab() {
    const mobile = window.matchMedia("(max-width:899px)").matches;
    if (!mobile) return 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const tabBox = boxOf(document.querySelector(".tabbar"));
    return tabBox && tabBox.bottom >= vh - 4 ? Math.max(0, Math.ceil(vh - tabBox.top)) : 64;
  }
  function applyLockedPlace() {
    const root = $("#ppu-chat-root");
    if (!root || lockedTop == null) return;
    const topPx = `${lockedTop}px`, tabPx = `${lockedTab}px`;
    if (root.style.getPropertyValue("--ppu-chat-top") !== topPx) root.style.setProperty("--ppu-chat-top", topPx);
    if (root.style.getPropertyValue("--ppu-chat-tab") !== tabPx) root.style.setProperty("--ppu-chat-tab", tabPx);
  }
  function chatOpen() {
    const draw = document.querySelector("#ppu-chat-root .ppu-chat-draw");
    return !!(draw && !draw.hidden);
  }
  function syncLaunch() {
    const root = $("#ppu-chat-root");
    if (!root) return;
    applyLockedPlace();
    const launch = $(".ppu-chat-launch", root);
    if (launch) {
      const hide = overlayOpen() || chatOpen();
      if (launch.hidden !== hide) launch.hidden = hide;
    }
  }
  function placeChat() {
    lockedTop = measureLaunchTop();
    lockedTab = measureTab();
    headerSeen = !!document.querySelector(".hd");
    syncLaunch();
  }
  function watchChatPlace() {
    let tick = 0;
    const scheduleMeasure = () => { if (tick) return; tick = requestAnimationFrame(() => { tick = 0; placeChat(); }); };
    placeChat();
    requestAnimationFrame(() => placeChat());
    setTimeout(placeChat, 350);
    window.addEventListener("resize", scheduleMeasure);
    window.addEventListener("orientationchange", scheduleMeasure);
    window.visualViewport?.addEventListener("resize", scheduleMeasure);
    const mo = new MutationObserver(() => {
      if (!headerSeen && document.querySelector(".hd")) placeChat();
      else syncLaunch();
    });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class"] });
    document.addEventListener("pst-installed", scheduleMeasure);
  }

  async function boot() {
    const settings = await loadSettings();
    if (!settings.enabled && !PREVIEW) return;
    try {
      const st = await api({ action: "status" });
      if (st.hours) settings.hours = st.hours;
      if (st.timezone) settings.timezone = st.timezone;
      if (st.greeting) settings.greeting = st.greeting;
    } catch {}
    mount(settings);
  }
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", boot) : boot();
})();
