#!/usr/bin/env node
/* Browser checks: the AI chat launcher stays fixed while the page scrolls.
   Run: node tools/ppu_chat_launcher_scroll_tests.mjs */
import { spawn } from "child_process";
import { createServer } from "http";
import { readFileSync, existsSync, mkdtempSync } from "fs";
import { tmpdir } from "os";
import { dirname, extname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0, passed = 0;
function ok(name, cond, detail = "") {
  if (cond) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("  FAIL  " + name + (detail ? " — " + detail : "")); }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json"
};

function startSite() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      let rel = decodeURIComponent(url.pathname);
      if (rel === "/") rel = "/index.html";
      const file = join(root, rel.replace(/^\/+/, ""));
      if (!file.startsWith(root) || !existsSync(file)) {
        res.writeHead(404); res.end("not found"); return;
      }
      res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
      res.end(readFileSync(file));
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function chromeBin() {
  return ["google-chrome", "chromium", "chromium-browser", "/usr/bin/google-chrome"].find(p => {
    try { return existsSync(p) || p === "google-chrome"; } catch { return false; }
  }) || "google-chrome";
}

async function waitFor(fn, ms = 8000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    try { const v = await fn(); if (v) return v; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error("timed out");
}

async function withChrome(run) {
  const dir = mkdtempSync(join(tmpdir(), "ppu-chat-chrome-"));
  const port = 9223 + Math.floor(Math.random() * 200);
  const chrome = spawn(chromeBin(), [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
    `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, "about:blank"
  ], { stdio: "ignore" });
  try {
    const version = await waitFor(async () => {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      return r.ok ? r.json() : null;
    });
    const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = pages.find(p => p.type === "page") || pages[0];
    const ws = new WebSocket(page.webSocketDebuggerUrl || version.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0;
    const pending = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg);
    };
    const send = (method, params = {}) => {
      const thisId = ++id;
      ws.send(JSON.stringify({ id: thisId, method, params }));
      return new Promise((res) => pending.set(thisId, res));
    };
    const evalExpr = async (expression) => {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
      return r.result?.result?.value;
    };
    await send("Page.enable");
    await send("Runtime.enable");
    await run({ send, evalExpr });
    ws.close();
  } finally {
    chrome.kill("SIGKILL");
  }
}

async function openPage(api, url, width, height, mobile) {
  await api.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await api.send("Page.navigate", { url });
  await new Promise(r => setTimeout(r, 1800));
  await api.evalExpr(`localStorage.setItem("ppu_gate_v1", "1"); document.getElementById("gate")?.remove();`);
  await api.send("Page.reload", { ignoreCache: true });
  await waitFor(async () => api.evalExpr(`!!document.querySelector(".ppu-chat-launch")`));
  await new Promise(r => setTimeout(r, 500));
}

async function launchState(api) {
  return api.evalExpr(`(() => {
    const launch = document.querySelector(".ppu-chat-launch");
    const r = launch.getBoundingClientRect();
    const draw = document.querySelector(".ppu-chat-draw");
    return {
      top: +r.top.toFixed(2),
      left: +r.left.toFixed(2),
      position: getComputedStyle(launch).position,
      hidden: launch.hidden,
      scrollY: window.scrollY,
      cssTop: document.getElementById("ppu-chat-root")?.style.getPropertyValue("--ppu-chat-top") || "",
      drawOpen: !!(draw && !draw.hidden && draw.classList.contains("on"))
    };
  })()`);
}

const site = await startSite();
const origin = `http://127.0.0.1:${site.address().port}`;

try {
  await withChrome(async (api) => {
    console.log("Mobile 390x844 launcher stays put while scrolling");
    await openPage(api, `${origin}/index.html`, 390, 844, true);
    const mobileTop = await launchState(api);
    ok("mobile launcher uses position:fixed", mobileTop.position === "fixed", mobileTop.position);
    ok("mobile launcher starts below the header on the left", mobileTop.top > 80 && mobileTop.left < 40, JSON.stringify(mobileTop));
    await api.evalExpr(`window.scrollTo(0, 220)`);
    await new Promise(r => setTimeout(r, 300));
    const mobileMid = await launchState(api);
    await api.evalExpr(`window.scrollTo(0, 640)`);
    await new Promise(r => setTimeout(r, 300));
    const mobileLow = await launchState(api);
    await api.evalExpr(`window.scrollTo(0, 0)`);
    await new Promise(r => setTimeout(r, 300));
    const mobileBack = await launchState(api);
    ok("mobile launcher top stays the same after scrolling down", mobileMid.top === mobileTop.top && mobileLow.top === mobileTop.top, `${mobileTop.top} -> ${mobileMid.top} -> ${mobileLow.top}`);
    ok("mobile launcher left stays the same after scrolling", mobileMid.left === mobileTop.left && mobileLow.left === mobileTop.left);
    ok("mobile launcher returns to the same viewport spot at the top", mobileBack.top === mobileTop.top && mobileBack.left === mobileTop.left);
    ok("mobile --ppu-chat-top is unchanged after scroll", mobileMid.cssTop === mobileTop.cssTop && mobileLow.cssTop === mobileTop.cssTop, `${mobileTop.cssTop} vs ${mobileLow.cssTop}`);

    await api.evalExpr(`document.querySelector(".ppu-chat-launch").click()`);
    await new Promise(r => setTimeout(r, 350));
    const mobileOpen = await launchState(api);
    ok("mobile chat panel opens from the launcher", mobileOpen.drawOpen === true);
    ok("mobile launcher hides while the chat panel is open", mobileOpen.hidden === true);
    await api.evalExpr(`document.querySelector("[data-chat-close]").click()`);
    await new Promise(r => setTimeout(r, 350));
    const mobileClosed = await launchState(api);
    ok("mobile launcher returns after close without moving", mobileClosed.hidden === false && mobileClosed.top === mobileTop.top);

    console.log("\nDesktop 1280x800 launcher stays put while scrolling");
    await openPage(api, `${origin}/index.html`, 1280, 800, false);
    const deskTop = await launchState(api);
    ok("desktop launcher uses position:fixed", deskTop.position === "fixed", deskTop.position);
    await api.evalExpr(`window.scrollTo(0, 280)`);
    await new Promise(r => setTimeout(r, 300));
    const deskMid = await launchState(api);
    await api.evalExpr(`window.scrollTo(0, 800)`);
    await new Promise(r => setTimeout(r, 300));
    const deskLow = await launchState(api);
    ok("desktop launcher top stays the same after scrolling down", deskMid.top === deskTop.top && deskLow.top === deskTop.top, `${deskTop.top} -> ${deskMid.top} -> ${deskLow.top}`);
    ok("desktop launcher left stays the same after scrolling", deskMid.left === deskTop.left && deskLow.left === deskTop.left);
    await api.evalExpr(`document.querySelector(".ppu-chat-launch").click()`);
    await new Promise(r => setTimeout(r, 350));
    const deskOpen = await launchState(api);
    ok("desktop chat panel opens from the launcher", deskOpen.drawOpen === true);
    await api.evalExpr(`document.querySelector("[data-chat-close]").click()`);
    await new Promise(r => setTimeout(r, 350));

    console.log("\nProduct page Collection back link stays clear of the locked launcher");
    await openPage(api, `${origin}/pp-bpc-157.html`, 390, 844, true);
    const product = await api.evalExpr(`(() => {
      const launch = document.querySelector(".ppu-chat-launch").getBoundingClientRect();
      const back = document.querySelector(".spot .back")?.getBoundingClientRect();
      const hit = back && launch.left < back.right && launch.right > back.left && launch.top < back.bottom && launch.bottom > back.top;
      return { top: launch.top, back: !!back, hit: !!hit };
    })()`);
    ok("product page still shows the Collection back link", product.back === true);
    ok("locked launcher does not cover the Collection back link", product.hit === false, JSON.stringify(product));
    await api.evalExpr(`window.scrollTo(0, 360)`);
    await new Promise(r => setTimeout(r, 300));
    const productScrolled = await launchState(api);
    ok("product page launcher stays fixed while scrolling", productScrolled.top === product.top, `${product.top} -> ${productScrolled.top}`);

    console.log("\nReload at scrollY=1200 keeps the launcher in the same upper-left spot");
    for (const cfg of [
      { name: "mobile", w: 390, h: 844, mobile: true },
      { name: "desktop", w: 1280, h: 800, mobile: false }
    ]) {
      await openPage(api, `${origin}/index.html`, cfg.w, cfg.h, cfg.mobile);
      const rest = await launchState(api);
      const header = await api.evalExpr(`(() => { const hd = document.querySelector(".hd").getBoundingClientRect(); return { top: hd.top, bottom: hd.bottom }; })()`);
      await api.evalExpr(`window.scrollTo(0, 1200)`);
      await new Promise(r => setTimeout(r, 250));
      await api.send("Page.reload", { ignoreCache: true });
      await waitFor(async () => api.evalExpr(`!!document.querySelector(".ppu-chat-launch")`));
      await api.evalExpr(`window.scrollTo(0, 1200)`);
      await new Promise(r => setTimeout(r, 700));
      const reloaded = await launchState(api);
      const afterHeader = await api.evalExpr(`(() => { const hd = document.querySelector(".hd").getBoundingClientRect(); const r = document.querySelector(".ppu-chat-launch").getBoundingClientRect(); return { hdBottom: hd.bottom, launchTop: r.top, launchBottom: r.bottom, vh: innerHeight, scrollY: window.scrollY }; })()`);
      ok(`${cfg.name} reload at scrollY=1200 restores a scrolled page`, afterHeader.scrollY >= 1100, String(afterHeader.scrollY));
      ok(`${cfg.name} reload at scrollY=1200 keeps the same launcher top`, reloaded.top === rest.top, `${rest.top} vs ${reloaded.top}`);
      ok(`${cfg.name} reload at scrollY=1200 keeps the same launcher left`, reloaded.left === rest.left, `${rest.left} vs ${reloaded.left}`);
      ok(`${cfg.name} reload launcher stays on screen`, reloaded.top >= 0 && reloaded.top + 52 <= cfg.h, JSON.stringify(reloaded));
      ok(`${cfg.name} reload launcher stays below the sticky header`, afterHeader.launchTop >= afterHeader.hdBottom - 0.5, JSON.stringify(afterHeader));
      ok(`${cfg.name} reload launcher does not overlap the header`, afterHeader.launchTop >= afterHeader.hdBottom - 0.5);
    }
  });
} catch (err) {
  failed++;
  console.log("  FAIL  browser launcher checks — " + (err && err.stack || err));
} finally {
  site.close();
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
