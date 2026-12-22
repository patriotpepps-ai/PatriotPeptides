/* Patriot Peptides USA · case labels (Dec 22 2026): Jeff's 2.2 x 1.2 in thermal label. Shop name, product, strength, lot number.
   Shared by Lots & labels (js/ppu-owner-lots.js) and print-labels.html, which prints straight to the Bluetooth label printer
   (Omezizy D450BT) with TSPL commands, so every job carries its own label size. iPhone Safari has no Bluetooth for websites:
   Lots opens print-labels.html in the free Bluefy browser. The labels travel in the link (?l=), so that page needs no sign-in.
   window.PPUCaseLabel = { W, H, fonts, draw, link, read, tspl, print } */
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
  const link = list => new URL("print-labels.html?l=" + btoa(unescape(encodeURIComponent(JSON.stringify(list.map(([l, n]) => [l.product_name, l.strength || "", l.lot_number, n]))))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), location.href).href;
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
  let dev = null, ch = null;
  async function connect(say) {
    if (dev?.gatt?.connected && ch) return;
    ch = null;
    if (!dev) { say("Pick your label printer from the list."); dev = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES }); }
    say("Connecting…");
    try {
      const late = wait(15000).then(() => { throw new Error("The printer didn't answer. Turn it off and on, close the label app, and try again."); });
      await Promise.race([late, (async () => {
        const gatt = await dev.gatt.connect(), found = [];
        for (const s of await gatt.getPrimaryServices()) for (const c of await s.getCharacteristics().catch(() => [])) if (c.properties.write || c.properties.writeWithoutResponse) found.push(c);
        ch = found.find(c => BEST.test(c.uuid)) || found[0];
      })()]); late.catch(() => {});
      if (!ch) throw new Error("That device isn't a label printer this page can use. Tap Print and pick the printer.");
    } catch (e) { try { dev.gatt.disconnect(); } catch {} dev = null; ch = null; throw e; }
  }
  async function send(bytes) {
    const ack = ch.properties.write, put = b => ack ? (ch.writeValueWithResponse ? ch.writeValueWithResponse(b) : ch.writeValue(b)) : (ch.writeValueWithoutResponse ? ch.writeValueWithoutResponse(b) : ch.writeValue(b));
    for (let i = 0; i < bytes.length; i += 180) { await put(bytes.slice(i, i + 180)); if (!ack) await wait(18); }
  }
  async function print(list, opt, say) {
    await fonts(); await connect(say);
    const total = list.reduce((s, x) => s + x[1], 0); let done = 0;
    try { for (const [l, n] of list) { say(`Printing ${done + 1} of ${total}…`); await send(tspl(l, n, opt)); done += n; await wait(400 + n * 400); } }
    catch (e) { try { dev.gatt.disconnect(); } catch {} dev = null; ch = null; const er = new Error(`The printer stopped at ${l10(list, done)}. Check it, then print again.`); er.cause = e; throw er; }
    say(`Sent ${total} label${total === 1 ? "" : "s"} to the printer.`);
  }
  const l10 = (list, done) => { let n = 0; for (const [l, c] of list) { if (done < n + c) return `${l.product_name} ${l.strength} (${l.lot_number})`; n += c; } return "the last label"; };
  window.PPUCaseLabel = { W, H, fonts, draw, link, read, tspl, print };
})();
