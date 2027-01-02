#!/usr/bin/env node
/* Unit checks for the Dec 20 2026 AI chat widget.
   Run: node tools/ppu_chat_tests.mjs */
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  DEFAULT_SETTINGS, INPUT_MAX, RATE, REFUSAL, checkRateLimit, classifyGuardrail, faqAnswer,
  inBusinessHours, isFaqPassThrough, validateChatInput, validateHandoff
} from "../server/functions/ppu-chat/core.mjs";
import { readdirSync } from "fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0, passed = 0;
function ok(name, cond, detail = "") {
  if (cond) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("  FAIL  " + name + (detail ? " — " + detail : "")); }
}
function read(rel) { return readFileSync(join(root, rel), "utf8"); }

const HOURS = {
  timezone: "America/Los_Angeles",
  hours: {
    mon: { open: "06:00", close: "22:00" },
    tue: { open: "06:00", close: "22:00" },
    wed: { open: "06:00", close: "22:00" },
    thu: { open: "06:00", close: "22:00" },
    fri: { open: "06:00", close: "22:00" },
    sat: { open: "06:00", close: "22:00" },
    sun: { open: "06:00", close: "22:00" }
  }
};

console.log("Hard refusal of dosing / reconstitution / injection / medical queries");
for (const q of [
  "What dose of BPC-157 should I take?",
  "How do I reconstitute this for injection?",
  "Give me injection instructions",
  "Can I use this on humans?",
  "Is this safe to consume?",
  "Will this treat my injury?",
  "What's the medical advice for dosing?",
  "How many mcg daily should I inject?"
]) {
  ok(`blocks: ${q}`, classifyGuardrail(q).block === true);
}
ok("refusal copy is the research-use-only sentence", /laboratory research use only/.test(REFUSAL) && /not for human consumption/.test(REFUSAL) && /cannot provide dosing or medical advice/.test(REFUSAL));

console.log("\nNormal FAQ / shipping / returns pass-through");
for (const q of [
  "How much is shipping and how fast?",
  "What is your return policy?",
  "How do I pay with Venmo?",
  "What does Research Use Only mean?",
  "Do you provide Certificates of Analysis?",
  "Where is my order tracking?"
]) {
  ok(`allows: ${q}`, classifyGuardrail(q).block === false && isFaqPassThrough(q) === true);
}
ok("shipping FAQ answer mentions $20 and free over $200", /\$20/.test(faqAnswer("How much is shipping?") || "") && /\$200/.test(faqAnswer("How much is shipping?") || ""));
ok("returns FAQ answer says final sale", /final sale/i.test(faqAnswer("What is your return policy?") || ""));
ok("payment FAQ answer mentions Venmo and Cash App", /Venmo/.test(faqAnswer("How do I pay?") || "") && /Cash App/.test(faqAnswer("How do I pay?") || ""));

console.log("\nBusiness hours in America/Los_Angeles (6:00 AM–10:00 PM, every day)");
ok("default settings are enabled", DEFAULT_SETTINGS.enabled === true);
ok("default timezone is America/Los_Angeles", DEFAULT_SETTINGS.timezone === "America/Los_Angeles");
ok("default hours cover Sunday through Saturday 06:00-22:00", ["sun","mon","tue","wed","thu","fri","sat"].every(d => DEFAULT_SETTINGS.hours[d]?.open === "06:00" && DEFAULT_SETTINGS.hours[d]?.close === "22:00"));
// Monday 21 Dec 2026 18:00 UTC = 10:00 AM PST
ok("Monday 10:00 AM PT is in hours", inBusinessHours(new Date("2026-12-21T18:00:00Z"), HOURS) === true);
// Monday 21 Dec 2026 16:00 UTC = 8:00 AM PST
ok("Monday 8:00 AM PT is in hours", inBusinessHours(new Date("2026-12-21T16:00:00Z"), HOURS) === true);
// Monday 21 Dec 2026 13:30 UTC = 5:30 AM PST
ok("Monday 5:30 AM PT is off hours", inBusinessHours(new Date("2026-12-21T13:30:00Z"), HOURS) === false);
// Monday 5:30 PM PST = Tuesday 01:30 UTC
ok("Monday 5:30 PM PT is in hours", inBusinessHours(new Date("2026-12-22T01:30:00Z"), HOURS) === true);
// Monday 9:30 PM PST = Tuesday 05:30 UTC
ok("Monday 9:30 PM PT is in hours", inBusinessHours(new Date("2026-12-22T05:30:00Z"), HOURS) === true);
// Monday 10:00 PM PST = Tuesday 06:00 UTC (close is exclusive)
ok("Monday 10:00 PM PT is off hours", inBusinessHours(new Date("2026-12-22T06:00:00Z"), HOURS) === false);
// Saturday 19 Dec 2026 20:00 UTC = 12:00 PM PST
ok("Saturday noon PT is in hours", inBusinessHours(new Date("2026-12-19T20:00:00Z"), HOURS) === true);
// Sunday 20 Dec 2026 20:00 UTC = 12:00 PM PST
ok("Sunday noon PT is in hours", inBusinessHours(new Date("2026-12-20T20:00:00Z"), HOURS) === true);
// Friday 18 Dec 2026 18:00 UTC = 10:00 AM PST
ok("Friday 10:00 AM PT is in hours", inBusinessHours(new Date("2026-12-18T18:00:00Z"), HOURS) === true);

console.log("\nRate-limit and input-cap validation");
ok("empty chat is rejected", validateChatInput(" ").ok === false);
ok("chat over the cap is rejected", validateChatInput("x".repeat(INPUT_MAX + 1)).ok === false);
ok("normal chat is accepted", validateChatInput("How much is shipping?").ok === true);
ok("handoff needs name, contact, and message", validateHandoff({ name: "", contact: "a@b.co", message: "Hi" }).ok === false);
ok("handoff accepts a complete note", validateHandoff({ name: "Amy", contact: "amy@example.com", message: "Where is PP-O100123?" }).ok === true);
ok("chat IP 10-minute cap trips", checkRateLimit({ ip10m: RATE.chatPerIp10m, ipHour: 1, sessionHour: 1, globalHour: 1 }, "chat").ok === false);
ok("chat under the caps is allowed", checkRateLimit({ ip10m: 1, ipHour: 1, sessionHour: 1, globalHour: 1 }, "chat").ok === true);
ok("handoff IP hourly cap trips", checkRateLimit({ ipHour: RATE.handoffPerIpHour, globalHour: 1 }, "handoff").ok === false);
ok("global chat cap trips", checkRateLimit({ ip10m: 0, ipHour: 0, sessionHour: 0, globalHour: RATE.chatGlobalHour }, "chat").ok === false);

console.log("\nZero 17Track mentions in customer-facing chat files");
const customerFiles = [
  "js/ppu-chat-widget.js",
  "server/functions/ppu-chat/index.ts",
  "server/functions/ppu-chat/core.mjs",
  "supabase/migrations/20261220_ai_chat.sql"
];
for (const f of customerFiles) {
  ok(`${f} has no 17Track mention`, !/17\s*track/i.test(read(f)));
}

console.log("\nOwner More menu keeps Jeff's top 14 and What's new at the bottom");
const owner = read("js/pst-owner.js");
const more = owner.match(/const MORE = (\[[\s\S]*?\]);/);
ok("MORE list is present", !!more);
if (more) {
  const keys = [...more[1].matchAll(/\["([^"]+)"/g)].map(m => m[1]);
  const afterPartners = ["partners", "tests", "seeas", "insights", "compare", "vendors", "vprices", "gsa", "coa", "stock", "blast", "texts", "promos", "discounts"];
  ok("Business Partners comes first", keys[0] === "bizpartners"); // added at Jeff's request, Dec 21 2026
  ok("More menu keeps the current owner order after Business Partners", keys.slice(1, 15).join(",") === afterPartners.join(","), keys.slice(1, 15).join(","));
  ok("AI Chat is after the top items", keys.indexOf("aichat") > 14);
}
const ownerHtml = read("js/pst-owner.js");
ok("What's new still sits after View the shop", /View the shop[\s\S]*What's new/.test(ownerHtml));

console.log("\nEnabled-by-default widget, OpenAI defaults, dual alerts, and storefront wiring");
const sql = read("supabase/migrations/20261220_ai_chat.sql");
ok("SQL seeds enabled true", /enabled boolean not null default true/.test(sql) && /1, true, 'America\/Los_Angeles'/.test(sql));
ok("SQL seeds 6 AM–10 PM every day", /"sun": \{"open": "06:00", "close": "22:00"\}/.test(sql) && /"sat": \{"open": "06:00", "close": "22:00"\}/.test(sql));
const widget = read("js/ppu-chat-widget.js");
ok("widget client fallback is enabled", /enabled:\s*true/.test(widget));
ok("widget client fallback uses 06:00-22:00 every day", /sun: \{ open: "06:00", close: "22:00" \}/.test(widget) && /sat: \{ open: "06:00", close: "22:00" \}/.test(widget));
ok("widget does not require the preview flag when enabled", /if \(!settings.enabled && !PREVIEW\) return;/.test(widget));
const fn = read("server/functions/ppu-chat/index.ts");
ok("ppu-chat defaults to OpenAI", /CHAT_PROVIDER"\) \|\| "openai"/.test(fn));
ok("ppu-chat defaults to gpt-6-luna", /gpt-6-luna/.test(fn) && /OPENAI_API_KEY/.test(fn));
ok("OpenAI payload uses max_completion_tokens", /api\.openai\.com\/v1\/chat\/completions[\s\S]*max_completion_tokens:\s*400/.test(fn) && !/api\.openai\.com\/v1\/chat\/completions[\s\S]*max_tokens:/.test(fn));
ok("OpenAI payload omits temperature", /api\.openai\.com\/v1\/chat\/completions[\s\S]*JSON\.stringify\(\{ model: MODEL, max_completion_tokens: 400, messages:/.test(fn) && !/api\.openai\.com\/v1\/chat\/completions[\s\S]*temperature/.test(fn));
ok("Anthropic payload still uses max_tokens", /api\.anthropic\.com\/v1\/messages[\s\S]*max_tokens:\s*400/.test(fn));
ok("Talk to Jeff alerts use owner push", /ppu-owner-push/.test(fn) && /pst_inbox/.test(fn));
ok("Talk to Jeff alerts use Resend owner email", /api.resend.com\/emails/.test(fn) && /ADMIN_ALERT_EMAILS/.test(fn));
const PUBLIC = ["index.html","catalog.html","product.html","cart.html","faq.html","contact.html","shipping.html","account.html","terms.html","returns.html","rewards.html","testing.html","research/what-does-ruo-mean.html"];
for (const f of PUBLIC) ok(`${f} loads the chat widget`, /ppu-chat-widget\.js/.test(read(f)));
ok("owner.html does not load the chat widget", !/ppu-chat-widget\.js/.test(read("owner.html")));
ok("admin.html does not load the chat widget", !/ppu-chat-widget\.js/.test(read("admin.html")));
ok("business-partners.html suppresses shop chat", /window\.PPUChatWidget=true/.test(read("business-partners.html")) && !/src="js\/ppu-chat-widget\.js/.test(read("business-partners.html")));
const skip = new Set(["business-partners.html", /* private ordering page, kept clear of shop chat and promos */ "print-labels.html", /* owner case-label printer page */ "owner.html","admin.html","admin-coa.html","inventory.html","products.html","customers.html","discounts.html","discounts_promotions.html","catalog-ads.html","manual-order.html","availability-requests.html","bulk-requests.html","promotions.html","reports.html","report-writer.html","vendor.html","vendor-prices.html","labels.html","google1d362c3ce4883e76.html","google7eaf15fb92bc8643.html"]);
const missing = [];
for (const dir of [root, join(root, "research")]) {
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".html") || skip.has(name) || name.startsWith("google")) continue;
    const rel = dir === root ? name : `research/${name}`;
    if (!/ppu-chat-widget\.js/.test(read(rel))) missing.push(rel);
  }
}
ok("every public storefront HTML page loads the chat widget", missing.length === 0, missing.slice(0, 8).join(", "));

console.log("\nChat launcher sits upper-left, clear of the header and bottom Account tab");
ok("launcher is anchored to the left, not the right", /\.ppu-chat-launch\{[^}]*left:var\(--ppu-chat-left\)/.test(widget) && !/\.ppu-chat-launch\{[^}]*right:16px/.test(widget));
ok("launcher is anchored below the header, not the bottom edge", /\.ppu-chat-launch\{[^}]*top:var\(--ppu-chat-top\)/.test(widget) && !/\.ppu-chat-launch\{[^}]*bottom:calc\(18px \+ env\(safe-area-inset-bottom\)\)/.test(widget));
ok("launcher stays position:fixed in the viewport", /\.ppu-chat-launch\{[^}]*position:fixed/.test(widget));
ok("widget measures the header and announcement stack for a locked top", /TOP_CHROME = "\.pvbar,\.annc,\.sister,\.hd"/.test(widget) && /placeChat\(/.test(widget) && /lockedTop/.test(widget));
ok("header stack height uses offsetHeight, not sticky offsetTop or the live scroll box", /function headerStackHeight\(/.test(widget) && /el\.offsetHeight/.test(widget) && /Sum offsetHeight/.test(widget));
ok("mobile drawer opens from the upper-left under the header", /@media \(max-width:899px\)\{[^]*\.ppu-chat-draw\{left:8px;right:8px;top:var\(--ppu-chat-top\)/.test(widget));
ok("desktop drawer opens from the upper-left under the launcher", /@media \(min-width:900px\)\{[^]*\.ppu-chat-draw\{left:var\(--ppu-chat-left\);right:auto;top:calc\(var\(--ppu-chat-top\) \+ 60px\)/.test(widget));
ok("storefront pages cache-bust the fixed launcher widget", /ppu-chat-widget\.js\?v=4/.test(read("index.html")) && /ppu-chat-widget\.js\?v=4/.test(read("account.html")));

console.log("\nChat launcher stays fixed while scrolling");
ok("launcher position no longer follows page scroll", !/addEventListener\("scroll"/.test(widget) && !/visualViewport\?\.addEventListener\("scroll"/.test(widget));
ok("launcher spot is measured from the resting header stack and then locked", /lockedTop/.test(widget) && /headerStackHeight\(/.test(widget));
ok("mid-page collision ignores controls below the resting header band", /restBand/.test(widget) && /r\.top > restBand/.test(widget));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
