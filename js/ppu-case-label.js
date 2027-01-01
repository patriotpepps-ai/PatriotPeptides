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
  /* Packing slips (Dec 31 2026, Jeff: "goes directly to that printer like my labels"): the same printer and Bluetooth path on a 4 x 6 in
     label. s = { id, no, how, name, addr: [], date, count, trk, items: [[name, size, qty]], later: ["…"] }. It travels after the # of the link,
     so a customer's address is never sent to the web server. */
  const SW = 800, SH = 1200, SKEY = "ppu_slip_adjust"; // dots, inside a 4 x 6 in label (812 x 1218)
  const slipLink = s => new URL(`print-labels.html?b=${navigator.standalone ? "h" : /CriOS/i.test(navigator.userAgent) ? "c" : "s"}#s=` + btoa(unescape(encodeURIComponent(JSON.stringify(s)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), location.href).href;
  function readSlip(hash) {
    const m = String(hash || "").match(/[#&]s=([\w-]+)/); if (!m) return null;
    try { const s = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/"))))); return Array.isArray(s.items) && s.items.length ? s : null; } catch { return null; }
  }
  let logoP = null;
  const logo = () => logoP || (logoP = new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { logoP = null; ok(null); }; setTimeout(() => ok(null), 6000); i.src = "img/po-lockup-bw.png"; }));
  async function slipFonts() {
    await fonts(); await new Promise(ok => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=Noto+Sans:wght@500;800&display=swap"; l.onload = l.onerror = ok; setTimeout(ok, 3000); document.head.appendChild(l); });
    await Promise.race([document.fonts.load('800 30px "Noto Sans"').catch(() => {}), wait(3000)]);
  }
  async function drawSlip(s) { // one picture per 4 x 6 label; more than one only when the list is long
    const [img] = await Promise.all([logo(), slipFonts()]), pages = [], L = 22, R = SW - 22, END = SH - 24; let g, y;
    const put = (t, x, size, wt = 500, max = R - L, align = "left") => { g.textAlign = align; const f = z => g.font = `${wt} ${z}px "Noto Sans",Arial,sans-serif`; f(size); const m = g.measureText(t).width; if (m > max) f(Math.max(14, Math.floor(size * max / m))); g.fillText(t, x, y); };
    const line = h => { g.fillRect(L, y, R - L, h); }, cols = () => { y += 30; put("ITEM", L, 20, 800); put("SIZE", 430, 20, 800); put("QTY", R, 20, 800, 90, "right"); y += 10; line(4); };
    const page = () => { const c = document.createElement("canvas"); c.width = SW; c.height = SH; g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, SW, SH); g.fillStyle = "#000"; pages.push(c); y = 20;
      if (pages.length === 1 && img) { const w = 400, h = Math.round(w * img.height / img.width); g.drawImage(img, (SW - w) / 2, y, w, h); y += h; }
      y += 42; put(pages.length > 1 ? `PACKING SLIP, PAGE ${pages.length}` : "PACKING SLIP", L, 36, 800, 470); put(s.no, R, 30, 800, 270, "right"); y += 14; line(6); y += 6; };
    const room = (h, head) => { if (y + h > END) { page(); if (head) cols(); } };
    page(); y += 34; put(String(s.how || "Ship to").toUpperCase(), L, 20, 800); y += 38; put(s.name || "", L, 32, 800);
    for (const a of s.addr || []) { y += 34; put(a, L, 27); }
    y += 40; put(`Ordered ${s.date}   ·   Items in this box: ${s.count}`, L, 24); if (s.trk) { y += 32; put(s.trk, L, 24); } y += 10; cols();
    for (const [n, z, q] of s.items) { room(54, true); y += 40; put(n, L, 30, 800, 395); put(z || "", 430, 28, 500, 270); put(String(q), R, 32, 800, 70, "right"); y += 12; line(2); }
    if (s.later?.length) { room(84); y += 42; put("NOT IN THIS BOX", L, 20, 800); for (const t of s.later) { room(36); y += 33; put("•  " + t, L, 25); } }
    room(150); y += 44; put("THANK YOU FOR YOUR ORDER", L, 20, 800); y += 33; put("Questions? info@patriotpeptides-usa.com", L, 25); y += 33; put("Products are for research use only.", L, 25); y += 18; line(2); y += 28; put("patriotpeptides-usa.com", L, 22);
    return pages;
  }
  // only the parts with ink are sent, in strips, so a slip prints in seconds instead of sending a whole blank label over Bluetooth
  function slipTspl(c, opt = {}) {
    const SW = c.width, SH = c.height, px = c.getContext("2d").getImageData(0, 0, SW, SH).data, dx = Math.round((812 - SW) / 2) + Math.round((opt.x || 0) * 8), dy = Math.round((1218 - SH) / 2) + Math.round((opt.y || 0) * 8), enc = new TextEncoder(), parts = [enc.encode(`\r\nSIZE 101.6 mm,152.4 mm\r\nGAP 3 mm,0 mm\r\nDIRECTION ${opt.flip ? 1 : 0}\r\nDENSITY 8\r\nCLS\r\n`)];
    const span = []; for (let y = 0; y < SH; y++) { let a = -1, b = -1; for (let x = 0; x < SW; x++) if (px[(y * SW + x) * 4] < 150) { if (a < 0) a = x; b = x; } span.push([a, b]); }
    for (let y = 0; y < SH;) {
      if (span[y][0] < 0) { y++; continue; }
      let e = y, a = SW, b = 0; while (e < SH && span[e][0] >= 0) { a = Math.min(a, span[e][0]); b = Math.max(b, span[e][1]); e++; }
      const x0 = a & ~7, row = (b >> 3) - (x0 >> 3) + 1, top = y, bits = new Uint8Array(row * (e - y)).fill(255);
      for (let r = y; r < e; r++) for (let x = a; x <= b; x++) if (px[(r * SW + x) * 4] < 150) bits[(r - y) * row + ((x - x0) >> 3)] &= ~(128 >> ((x - x0) & 7));
      const cut = Math.max(0, -(top + dy)); // moved up past the edge: leave those rows off
      if (cut < e - y) parts.push(enc.encode(`BITMAP ${Math.max(0, x0 + dx)},${top + dy + cut},${row},${e - y - cut},0,`), bits.subarray(cut * row), enc.encode("\r\n"));
      y = e;
    }
    parts.push(enc.encode("PRINT 1,1\r\n")); const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
  }
  /* A shipping label bought in Pirate Ship (Jan 1 2027, Jeff: "when I hit print label, it goes directly to the D450 also"). Pirate Ship's own
     button can only open the phone's print screen, so the label's file is picked here and sent to the printer. The file never leaves the phone. */
  const LW = 812, LH = 1218, PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/"; // 4 x 6 in at 203 dpi
  const pdfjs = () => window.pdfjsLib ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement("script"); s.src = PDFJS + "pdf.min.js"; s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.js"; ok(); }; s.onerror = () => { s.remove(); no(new Error("Couldn't open the label. Check your connection and try again.")); }; document.head.appendChild(s); });
  const sheet = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); return [c, g]; };
  function inkBox(c) { const w = c.width, h = c.height, px = c.getContext("2d").getImageData(0, 0, w, h).data; let a = w, b = -1, t = h, u = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 1] < 150) { if (x < a) a = x; if (x > b) b = x; if (y < t) t = y; if (y > u) u = y; } return b < 0 ? null : [a, t, b - a + 1, u - t + 1]; }
  // any page or picture → one 4 x 6 label. A page that is 4 x 6 already stays exactly as it is; otherwise the label on it is found, turned upright and fitted
  function fitLabel(src) {
    const [c, g] = sheet(LW, LH), r = src.width / src.height; g.imageSmoothingQuality = "high";
    if (Math.abs(r - LW / LH) < .02) { g.drawImage(src, 0, 0, LW, LH); return c; }
    const k = inkBox(src); if (!k) return null; const [x, y, w, h] = k, turn = w > h, tw = turn ? h : w, th = turn ? w : h, z = Math.min((LW - 24) / tw, (LH - 24) / th);
    g.translate(LW / 2, LH / 2); if (turn) g.rotate(-Math.PI / 2); g.drawImage(src, x, y, w, h, -w * z / 2, -h * z / 2, w * z, h * z); g.setTransform(1, 0, 0, 1, 0, 0); return c;
  }
  async function labelFile(file) {
    const out = [], bad = () => new Error("That file isn't a label I can read. Pick the PDF from Pirate Ship.");
    if (/^image\//.test(file.type)) { const i = new Image(), u = URL.createObjectURL(file); try { await new Promise((ok, no) => { i.onload = ok; i.onerror = () => no(bad()); i.src = u; }); const [c, g] = sheet(i.naturalWidth, i.naturalHeight); g.drawImage(i, 0, 0); const p = fitLabel(c); if (p) out.push(p); } finally { URL.revokeObjectURL(u); } }
    else {
      await pdfjs(); let doc; try { doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise; } catch { throw bad(); }
      for (let n = 1; n <= Math.min(doc.numPages, 20); n++) {
        const pg = await doc.getPage(n), v0 = pg.getViewport({ scale: 1 }), four = Math.abs(v0.width / v0.height - LW / LH) < .02, v = pg.getViewport({ scale: four ? LW / v0.width : 406 / 72 }), [c, g] = sheet(Math.round(v.width), Math.round(v.height));
        await pg.render({ canvasContext: g, viewport: v }).promise; const p = fitLabel(c); if (p && inkBox(p)) out.push(p);
      }
    }
    if (!out.length) throw bad(); return out;
  }
  async function printSlip(s, opt, say) { // opt.label = pictures from labelFile, printed first; s can be empty to print only the label
    if (busy) return; busy = true;
    try {
      const ship = opt?.label || [], pages = s ? drawSlip(s) : Promise.resolve([]); await connect(say, opt?.all); const list = [...ship, ...await pages];
      try { for (let i = 0; i < list.length; i++) { say(i < ship.length ? "Printing the shipping label…" : "Printing the packing slip…"); await send(slipTspl(list[i], opt)); await wait(1200); } }
      catch (e) { drop(); const er = new Error("The printer stopped partway. Check it, then print again."); er.cause = e; throw er; }
      say(!ship.length ? "Packing slip sent to the printer." : s ? "Label and packing slip sent to the printer." : "Label sent to the printer.");
    } finally { busy = false; if (document.hidden) drop(); }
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
  const adjust = v => { if (v) put(AKEY, v); return get(AKEY) || {}; }, slipAdjust = v => { if (v) put(SKEY, v); return get(SKEY) || {}; };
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
  window.PPUCaseLabel = { W, H, fonts, draw, link, read, tspl, print, rows, adjust, saved, forget, slipLink, readSlip, drawSlip, slipTspl, labelFile, printSlip, slipAdjust };
})();
