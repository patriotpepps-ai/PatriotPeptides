/* Patriot Peptides USA · "Quiet changes" (Dec 24 2026, Jeff): make changes without anyone being notified.
   One switch, saved to the owner's login (rpc ppu_quiet, server/sql/99aw_quiet_changes.sql), so it's the same on every device.
   On: automatic emails are skipped here, and the database skips the phone alerts. Emails sent with a Send button still go. */
(() => {
  const P = window.PST; if (!P) return;
  const KEY = "ppu_quiet_v1"; let on = false; try { on = localStorage.getItem(KEY) === "1"; } catch { /* private mode */ }
  const html = () => `<label class="toggle small" style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px;padding:8px 12px;border:1px solid ${on ? "#C8102E" : "var(--line)"};border-radius:8px"><span><b>Quiet changes${on ? " is on" : ""}</b><small style="display:block" class="muted">${on ? "Nobody is notified when you change something. Turn it off when you're done." : "Turn on to make changes without anyone being notified."}</small></span><input type="checkbox" data-quietsw${on ? " checked" : ""} aria-label="Quiet changes"></label>`;
  // data-quiet="always": the switch. data-quiet="on": only shows while it's on, as a reminder
  const draw = () => document.querySelectorAll("[data-quiet]").forEach(el => { el.innerHTML = el.dataset.quiet === "always" || on ? html() : ""; });
  const set = v => { on = !!v; try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* private mode */ } draw(); return on; };
  const ask = async p => { const { data, error } = await P.client().rpc("ppu_quiet", p); if (error) throw error; return set(data === true); };
  document.addEventListener("change", async e => {
    const sw = e.target.closest?.("[data-quietsw]"); if (!sw) return; e.stopPropagation(); const want = sw.checked; sw.disabled = true;
    try { await ask({ p_on: want }); P.toast(on ? "Quiet changes is on" : "Quiet changes is off. People are notified again."); }
    catch { draw(); P.toast(`Couldn't turn it ${want ? "on" : "off"}. Try again.`); }
  }, true);
  // Orders has its own switch, so the reminder hides there
  document.head.insertAdjacentHTML("beforeend", `<style>[data-quiet="on"]:has(~ [data-pane="orders"]:not([hidden])){display:none}</style>`);
  window.PPUQuiet = {
    draw, get on() { return on; },
    check: () => ask({}).catch(() => on), // ask the server, in case it was switched on another device
    slot: kind => `<div data-quiet="${kind}">${kind === "always" || on ? html() : ""}</div>`
  };
})();
