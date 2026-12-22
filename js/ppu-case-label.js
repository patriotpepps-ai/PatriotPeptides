/* Patriot Peptides USA · case labels (Dec 22 2026): Jeff's 2.2 x 1.2 in thermal label. Shop name, product, strength, lot number.
   Shared by Lots & labels (js/ppu-owner-lots.js) and print-labels.html, which prints straight to the Bluetooth label printer
   (Omezizy D450BT) with TSPL commands, so every job carries its own label size. iPhone Safari has no Bluetooth for websites:
   Lots opens print-labels.html in the free Bluefy browser. The labels travel in the link (?l=), so that page needs no sign-in.
   window.PPUCaseLabel = { W, H, fonts, draw, link, read, tspl, print, rows, adjust, saved, forget } */
(() => {
  const W = 2.2, H = 1.2, DW = 448, DH = 244; // inches; dots at 203 dpi (width a multiple of 8)
  let fontsP = null;
  const wait = ms => new Promise(ok => setTimeout(ok, ms));
  const fonts = () => fontsP || (fontsP = (async () => {
    await new Promise(ok => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=Noto+Sans:wght@500&family=Noto+Serif:wght@400&display=swap"; l.onload = l.onerror = ok; setTimeout(ok, 3000); document.head.appendChild(l); });
    await Promise.race([Promise.all([document.fonts.load('500 40px "Noto Sans"'), document.fonts.load('400 40px "Noto Serif"')]).catch(() => {}), wait(3000)]);
  })());
  function draw(l, w = 1320, h = 720) { // l = { product_name, strength, lot_number }
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.fillStyle = "#000"; g.textAlign = "center";
    const X = 1320, Y = 720; g.scale(w / X, h / Y);
    const put = (t, wt, fam, size, max, x, y) => { const f = s => g.font = `${wt} ${s}px ${fam}`; f(size); const m = g.measureText(t).width; if (m > max) f(Math.floor(size * max / m)); g.fillText(t, x, y); };
    const sans = '"Noto Sans",Arial,sans-serif', mg = String(l.strength || "").trim();
    put("Patriot Peptides USA", 500, sans, 122, X * .88, X / 2, Y * .235);
    put(l.product_name, 400, '"Noto Serif",Georgia,serif', 250, X * .92, X / 2, Y * .6);
    if (mg) { put(mg, 500, sans, 122, X * .3, X * .215, Y * .875); put(l.lot_number, 500, sans, 114, X * .53, X * .68, Y * .875); }
    else put(l.lot_number, 500, sans, 122, X * .88, X / 2, Y * .875);
    return c;
  }
  // list = [[lot, copies], …] ↔ the ?l= part of the link
  const link = list => new URL("print-labels.html?l=" + btoa(unescape(encodeURIComponent(JSON.stringify(list.map(([l, n]) => [l.product_name, l.strength || "", l.lot_number, n]))))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") + `&b=${navigator.standalone ? "h" : /CriOS/i.test(navigator.userAgent) ? "c" : "s"}`, location.href).href; // b = where Back goes: home screen app, Chrome or Safari
  function read(s) {
    try { return JSON.parse(decodeURIComponent(escape(atob(String(s).replace(/-/g, "+").replace(/_/g, "/"))))).slice(0, 200)
      .map(([a, b, c, n]) => [{ product_name: String(a), strength: String(b), lot_number: String(c) }, Math.max(1, Math.min(99, parseInt(n, 10) || 1))]); } catch { return []; }
  }
  // one label as a TSPL job. In a TSPL bitmap 0 = black, 1 = white. opt: x, y nudge in mm, flip
  function tspl(l, copies, opt = {}) {
    const px = draw(l, DW, DH).getContext("2d").getImageData(0, 0, DW, DH).data, row = DW / 8, bits = new Uint8Array(row * DH).fill(255);
    const dx = Math.round((opt.x || 0) * 8), dy = Math.round((opt.y || 0) * 8);
    for (let y = 0; y < DH; y++) for (let x = 0; x < DW; x++) if (px[(y * DW + x) * 4] < 150) {
      const a = x + dx, b = y + dy; if (a >= 0 && a < DW && b >= 0 && b < DH) bits[b * row + (a >> 3)] &= ~(128 >> (a & 7)); }
    const enc = new TextEncoder(), head = enc.encode(`\r\nSIZE ${(W * 25.4).toFixed(1)} mm,${(H * 25.4).toFixed(1)} mm\r\nGAP 3 mm,0 mm\r\nDIRECTION ${opt.flip ? 1 : 0}\r\nDENSITY 8\r\nCLS\r\nBITMAP 0,0,${row},${DH},0,`), tail = enc.encode(`\r\nPRINT 1,${copies}\r\n`);
    const out = new Uint8Array(head.length + bits.length + tail.length); out.set(head); out.set(bits, head.length); out.set(tail, head.length + bits.length); return out;
  }
  // full-length ids: Bluefy refuses the short ones
  const full = s => `0000${s}-0000-1000-8000-00805f9b34fb`;
  const SERVICES = [full("ff00"), full("18f0"), "49535343-fe7d-4ae5-8fa9-9fafd205e455", "e7810a71-73ae-499d-8c15-faa9aef0c3f2", full("ffe0"), full("fff0"), full("ae30"), full("fee7")];
  const BEST = /^(0000)?(ff02|2af1)|^49535343-8841/i;
  // Quin / Phomemo printers usually show up under their serial number (Jeff's D450BT starts Q356E)
  const NAMES = ["Q", "D450", "PM-", "PM2", "Phomemo", "Label"].map(namePrefix => ({ namePrefix }));
  // The printer picked once is remembered on this device. Bluefy hands it back without the list when "Allow future connections" is on;
  // where a browser can't, the list is cut down to that one printer.
  const PKEY = "ppu_label_printer", AKEY = "ppu_label_adjust";
  const get = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch { return null; } }, put = (k, v) => { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch {} };
  const saved = () => get(PKEY), forget = () => { drop(); dev = null; put(PKEY, null); };
  const adjust = v => { if (v) put(AKEY, v); return get(AKEY) || {}; };
  let dev = null, ch = null, busy = false, stale = false; // stale = the remembered printer didn't answer, so show the list next time
  const drop = () => { ch = null; try { dev?.gatt?.disconnect(); } catch {} };
  // let go of the printer when this page isn't in front: it only talks to one page or app at a time
  document.addEventListener("visibilitychange", () => { if (document.hidden && !busy) drop(); });
  window.addEventListener("pagehide", drop);
  const inTime = (p, ms, msg) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(msg)), ms); })]).finally(() => clearTimeout(t)); };
  async function open() {
    const gatt = await dev.gatt.connect(), found = [];
    for (const s of await gatt.getPrimaryServices()) for (const c of await s.getCharacteristics().catch(() => [])) if (c.properties.write || c.properties.writeWithoutResponse) found.push(c);
    ch = found.find(c => BEST.test(c.uuid)) || found[0] || null;
    if (!ch) { const e = new Error("That device isn't a label printer this page can use. Tap Print and pick the printer."); e.wrong = true; throw e; }
  }
  async function connect(say, all) {
    if (dev?.gatt?.connected && ch) return;
    ch = null; const mem = saved();
    if (!dev && mem && !stale && !all && navigator.bluetooth.getDevices) {
      const known = await inTime(navigator.bluetooth.getDevices(), 3000, "").catch(() => []);
      dev = (known || []).find(d => d.id === mem.id) || (known || []).find(d => mem.name && d.name === mem.name) || null;
    }
    if (!dev) {
      const one = mem?.name && !stale && !all; say(one ? `Tap ${mem.name}.` : "Pick your printer: the name starting with Q356, or D450BT.");
      dev = await navigator.bluetooth.requestDevice({ ...(all ? { acceptAllDevices: true } : { filters: one ? [{ name: mem.name }] : NAMES }), optionalServices: SERVICES });
    }
    say("Connecting to your printer…");
    try { await inTime(open(), 12000, "The printer didn't answer. Check that it's on and the label app is closed, then tap Print."); }
    catch (e) { drop(); dev = null; stale = true; if (e.wrong) put(PKEY, null); throw e; }
    stale = false; put(PKEY, { id: dev.id, name: dev.name || "" });
  }
  async function send(bytes) {
    const ack = ch.properties.write, put = b => ack ? (ch.writeValueWithResponse ? ch.writeValueWithResponse(b) : ch.writeValue(b)) : (ch.writeValueWithoutResponse ? ch.writeValueWithoutResponse(b) : ch.writeValue(b));
    for (let i = 0; i < bytes.length; i += 180) { await put(bytes.slice(i, i + 180)); if (!ack) await wait(18); }
  }
  async function print(list, opt, say) {
    if (busy) return; busy = true; try { await job(list, opt, say); } finally { busy = false; if (document.hidden) drop(); }
  }
  async function job(list, opt, say) {
    await fonts(); await connect(say, opt?.all);
    const total = list.reduce((s, x) => s + x[1], 0); let done = 0;
    try { for (const [l, n] of list) { say(`Printing ${done + 1} of ${total}…`); await send(tspl(l, n, opt)); done += n; await wait(400 + n * 400); } }
    catch (e) { drop(); const er = new Error(`The printer stopped at ${l10(list, done)}. Check it, then print again.`); er.cause = e; throw er; }
    say(`Sent ${total} label${total === 1 ? "" : "s"} to the printer.`);
  }
  const l10 = (list, done) => { let n = 0; for (const [l, c] of list) { if (done < n + c) return `${l.product_name} ${l.strength} (${l.lot_number})`; n += c; } return "the last label"; };
  /* the list both screens show: each label's picture (tap it to edit the words), and how many. Edits are for this print only: the lot's
     record stays as it is. rows(box, [[lot, copies], …], total => …) returns a function giving what's picked, with the edits. */
  function rows(box, list, onCount) {
    const items = list.map(([l, n]) => ({ l: { product_name: l.product_name || "", strength: l.strength || "", lot_number: l.lot_number || "" }, n, qty: l.qty }));
    const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
    const picked = () => items.filter(x => x.n > 0).map(x => [x.l, x.n]), count = () => onCount(items.reduce((s, x) => s + x.n, 0));
    box.textContent = ""; box.append(el("style", "", `.clrow{border-top:1px solid #2d3160;padding:10px 0}.cltop{display:grid;grid-template-columns:minmax(0,1fr) 132px;gap:12px;align-items:center}.clpic{display:block;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;width:100%;min-height:0;letter-spacing:0;text-transform:none}.clpic canvas{display:block;width:100%;max-width:210px;height:auto;border-radius:4px;border:1px solid #46508c}.clpic span{display:block;margin-top:5px;font-size:13px;text-decoration:underline}.clq{display:flex;gap:4px;align-items:center}.clq button{width:40px;min-height:44px;flex:none;padding:0;border:1px solid #46508c;border-radius:6px;background:none;color:inherit;font:700 18px/1 inherit}.clq input{min-width:0;width:100%;min-height:44px;text-align:center;padding:0;border:1px solid #46508c;border-radius:6px;background:#11142e;color:#eef0ff;font:inherit;font-size:16px}.cled{display:grid;gap:8px;margin-top:10px}.cled[hidden]{display:none}.cled label{display:block;font-size:13px}.cled input{display:block;width:100%;min-height:44px;margin-top:3px;padding:8px 10px;border:1px solid #46508c;border-radius:6px;background:#11142e;color:#eef0ff;font:inherit;font-size:16px}.cled small{opacity:.75}`));
    for (const x of items) {
      const row = el("div", "clrow"), top = el("div", "cltop"), pic = el("button", "clpic"), tap = el("span", "", "Edit label"), q = el("div", "clq"), form = el("div", "cled"), num = el("input");
      pic.type = "button"; form.hidden = true;
      const paint = () => { pic.querySelector("canvas")?.remove(); pic.prepend(draw(x.l, 660, 360)); const name = `${x.l.product_name} ${x.l.strength}`.trim(); pic.setAttribute("aria-label", `Edit label: ${name}, ${x.l.lot_number}`); num.setAttribute("aria-label", `Labels for ${name}, ${x.l.lot_number}`); };
      pic.onclick = () => { form.hidden = !form.hidden; tap.textContent = form.hidden ? "Edit label" : "Done editing"; if (!form.hidden) form.querySelector("input").focus(); };
      for (const [k, t] of [["product_name", "Product name"], ["strength", "Strength"], ["lot_number", "Lot number"]]) { const lb = el("label", "", t), i = el("input"); i.type = "text"; i.maxLength = 40; i.autocomplete = "off"; i.spellcheck = false; i.value = x.l[k]; i.dataset.k = k; i.oninput = () => { x.l[k] = i.value.trim(); paint(); }; i.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); pic.click(); } }; lb.append(i); form.append(lb); }
      form.append(el("small", "", "Changes this print only."));
      const set = v => { x.n = Math.max(0, Math.min(99, parseInt(v, 10) || 0)); count(); };
      num.type = "text"; num.maxLength = 2; num.inputMode = "numeric"; num.autocomplete = "off"; num.style.cssText = "padding:0;text-align:center"; num.onfocus = () => num.select(); num.value = x.n; num.oninput = () => set(num.value);
      const step = (t, d, a) => { const b = el("button", "", t); b.type = "button"; b.setAttribute("aria-label", a); b.onclick = () => { set(x.n + d); num.value = x.n; }; return b; };
      q.append(step("−", -1, "One fewer"), num, step("+", 1, "One more")); pic.append(tap);
      const right = el("div"); right.append(q); if (x.qty != null) { const s = el("small", "", `${x.qty} vials received`); s.style.cssText = "display:block;text-align:center;margin-top:5px;opacity:.75"; right.append(s); }
      paint(); top.append(pic, right); row.append(top, form); box.append(row);
    }
    count(); picked.items = items; return picked;
  }
  window.PPUCaseLabel = { W, H, fonts, draw, link, read, tspl, print, rows, adjust, saved, forget };
})();
