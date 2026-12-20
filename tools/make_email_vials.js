// Renders high-resolution email vial PNGs with the shop's own vialCanvas renderer.
// Usage: node tools/make_email_vials.js [site root] [base url]
// Writes 191×480 transparent PNGs to img/email/vials/<product_key>.png
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(process.argv[2] || ".");
const SITE = (process.argv[3] || "http://127.0.0.1:8765").replace(/\/$/, "");
const OUT = path.join(ROOT, "img/email/vials");
const W = 191, H = 480;

function productsFromIndex() {
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, "img/share/index.json"), "utf8"));
  return Object.entries(idx).map(([key, row]) => {
    const parts = String(row.sig || "").split("|");
    return { product_key: key, display_name: parts[1] || key, strength: parts[2] || "" };
  });
}

(async () => {
  const list = productsFromIndex();
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined,
  });
  const context = await browser.newContext({ viewport: { width: 800, height: 900 } });
  await context.addInitScript(() => { try { localStorage.setItem("ppu_gate_v1", "1"); } catch {} });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error("page error:", e.message));
  await page.goto(SITE + "/index.html", { waitUntil: "load", timeout: 90000 });
  await page.waitForFunction(() => window.PST && typeof window.PST.vialCanvas === "function", null, { timeout: 90000 });
  await page.evaluate(() => document.fonts.ready);
  let n = 0;
  for (const p of list) {
    const dataUrl = await page.evaluate(async ({ product, W, H }) => {
      const cv = await window.PST.vialCanvas(product, 3);
      const em = document.createElement("canvas");
      em.width = W; em.height = H;
      const g = em.getContext("2d");
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      const r = Math.min(W / cv.width, H / cv.height);
      const w = cv.width * r, h = cv.height * r;
      g.clearRect(0, 0, W, H);
      g.drawImage(cv, (W - w) / 2, H - h, w, h); // bottom-align so glass bases sit on a clean edge
      return em.toDataURL("image/png");
    }, { product: p, W, H });
    fs.writeFileSync(path.join(OUT, p.product_key + ".png"), Buffer.from(dataUrl.split(",")[1], "base64"));
    n++;
    if (n % 10 === 0) console.log(`rendered ${n}/${list.length}`);
  }
  console.log(`wrote ${n} email vials at ${W}x${H}`);
  await context.close();
  await browser.close();
})().catch((err) => { console.error(err); process.exit(1); });
