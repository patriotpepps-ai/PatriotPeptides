/* Patriot Peptides USA · owner app: who a PO is for (Dec 22 2026, Jeff). box(po) = the name box next to a PO number, saves by itself;
   tag(po) = the name shown where it can't be typed. One name per PO in ppu_po_names, filled in everywhere on screen. On a group buy PO it also prints as the Customer (Dec 29 2026); store POs print without it. */
(() => {
  "use strict";
  const P = window.PST; if (!P) return;
  const esc = P.esc, names = {}, last = {}; let at = 0, busy = null;
  const all = (sel, po) => [...document.querySelectorAll(sel)].filter(x => po == null || x.getAttribute(sel.slice(1, -1)) === po);
  const paint = po => {
    all("[data-poname]", po).forEach(i => { if (i !== document.activeElement && !i.dataset.dirty) i.value = names[i.dataset.poname] || ""; });
    all("[data-ponametag]", po).forEach(t => { t.textContent = tagText(t.dataset.ponametag); });
  };
  const tagText = po => names[po] ? ` · ${names[po]}` : "";
  function load() { // fresh names at most every 20 seconds
    if (busy) return busy; if (Date.now() - at < 2e4) return Promise.resolve();
    return busy = (async () => { try { const { data, error } = await P.client().from("ppu_po_names").select("po_number,name").limit(1000); if (error) throw error;
      at = Date.now(); Object.keys(names).forEach(k => delete names[k]); (data || []).forEach(r => { names[r.po_number] = r.name; }); paint(); } catch (e) { console.warn("PO names", e); } finally { busy = null; } })();
  }
  async function save(po, v) {
    v = String(v || "").trim().slice(0, 40); if (busy) await busy; const t = P.client().from("ppu_po_names");
    const { error } = v ? await t.upsert({ po_number: po, name: v, updated_at: new Date().toISOString() }, { onConflict: "po_number" }) : await t.delete().eq("po_number", po);
    if (error) throw error; if (v) names[po] = v; else delete names[po];
  }
  // saves run one after another per PO, so the last thing typed is what's kept
  const commit = i => { clearTimeout(i._t); if (!i.dataset.dirty) return; const po = i.dataset.poname, v = i.value; delete i.dataset.dirty;
    last[po] = (last[po] || Promise.resolve()).then(() => save(po, v)).then(() => { i.classList.remove("bad"); i.classList.add("ok"); setTimeout(() => i.classList.remove("ok"), 1200); paint(po); })
      .catch(() => { if (i.value === v) i.dataset.dirty = "1"; i.classList.add("bad"); P.toast(`The name for ${po} didn't save. Check your connection and try again.`); }); };
  document.addEventListener("input", e => { const i = e.target; if (!i.matches?.("[data-poname]")) return; i.dataset.dirty = "1"; clearTimeout(i._t); i._t = setTimeout(() => commit(i), 800); });
  document.addEventListener("focusout", e => { if (e.target.matches?.("[data-poname]")) commit(e.target); });
  document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches?.("[data-poname]")) { e.preventDefault(); e.target.blur(); } });
  document.head.insertAdjacentHTML("beforeend", `<style>.ponw{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.ponw>b,.ponw>h2{margin:0;flex:none}input.pon{width:auto;flex:1 1 110px;min-width:0;max-width:190px;min-height:36px;height:36px;margin:0;padding:4px 10px;font-size:16px;border:1px solid var(--line);border-radius:6px;background:transparent;color:inherit}.sheet .ponw{padding-right:52px}.sheet input.pon{min-height:40px;height:40px;background:transparent}input.pon.ok{border-color:#3fbf7f}input.pon.bad{border-color:#e2374f}.pohd>div:first-child{flex:1;min-width:0}</style>`);
  window.PPUPoName = { load, save, get: po => names[po] || "",
    box: po => { load(); return `<input class="pon" data-poname="${esc(po)}" value="${esc(names[po] || "")}" maxlength="40" placeholder="Name" aria-label="Who ${esc(po)} is for" autocomplete="off" autocapitalize="words" enterkeyhint="done">`; },
    tag: po => { load(); return `<span data-ponametag="${esc(po)}">${esc(tagText(po))}</span>`; } };
})();
