#!/usr/bin/env node
/* Unit checks for the Dec 20 2026 AI chat widget.
   Run: node tools/ppu_chat_tests.mjs */
import { readFileSync, readdirSync, statSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  INPUT_MAX, RATE, REFUSAL, checkRateLimit, classifyGuardrail, faqAnswer,
  inBusinessHours, isFaqPassThrough, validateChatInput, validateHandoff
} from "../server/functions/ppu-chat/core.mjs";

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
    mon: { open: "09:00", close: "17:00" },
    tue: { open: "09:00", close: "17:00" },
    wed: { open: "09:00", close: "17:00" },
    thu: { open: "09:00", close: "17:00" },
    fri: { open: "09:00", close: "17:00" },
    sat: null,
    sun: null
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

console.log("\nBusiness hours in America/Los_Angeles");
// Monday 21 Dec 2026 18:00 UTC = 10:00 AM PST
ok("Monday 10:00 AM PT is in hours", inBusinessHours(new Date("2026-12-21T18:00:00Z"), HOURS) === true);
// Monday 21 Dec 2026 16:00 UTC = 8:00 AM PST
ok("Monday 8:00 AM PT is off hours", inBusinessHours(new Date("2026-12-21T16:00:00Z"), HOURS) === false);
// Monday 21 Dec 2026 02:00 UTC next day...  Monday 5:30 PM PST = Tuesday 01:30 UTC
ok("Monday 5:30 PM PT is off hours", inBusinessHours(new Date("2026-12-22T01:30:00Z"), HOURS) === false);
// Saturday 19 Dec 2026 20:00 UTC = 12:00 PM PST
ok("Saturday noon PT is closed", inBusinessHours(new Date("2026-12-19T20:00:00Z"), HOURS) === false);
// Sunday 20 Dec 2026 20:00 UTC = 12:00 PM PST
ok("Sunday noon PT is closed", inBusinessHours(new Date("2026-12-20T20:00:00Z"), HOURS) === false);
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
  const top14 = ["partners", "insights", "compare", "vendors", "vprices", "gsa", "coa", "stock", "blast", "texts", "promos", "discounts", "emailpromos", "lots"];
  ok("top 14 More items are unchanged", keys.slice(0, 14).join(",") === top14.join(","), keys.slice(0, 14).join(","));
  ok("AI Chat is after the top 14", keys.indexOf("aichat") > 13);
}
const ownerHtml = read("js/pst-owner.js");
ok("What's new still sits after View the shop", /View the shop[\s\S]*What's new/.test(ownerHtml));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
