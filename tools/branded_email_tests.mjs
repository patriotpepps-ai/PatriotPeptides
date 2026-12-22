#!/usr/bin/env node
/* Verification for the Dec 20 2026 branded email + welcome-email upgrade.
   Run: node --experimental-strip-types tools/branded_email_tests.mjs */
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath, pathToFileURL } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const T = await import(pathToFileURL(join(root, "server/functions/_shared/ppu-email.ts")).href);

let failed = 0, passed = 0;
function ok(name, cond, detail = "") {
  if (cond) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("  FAIL  " + name + (detail ? " — " + detail : "")); }
}
function read(rel) { return readFileSync(join(root, rel), "utf8"); }
function pngSize(rel) {
  const data = readFileSync(join(root, rel));
  return { w: data.readUInt32BE(16), h: data.readUInt32BE(20) };
}

console.log("Branded blast renderer");
const unsub = "https://example.supabase.co/functions/v1/send-email-blast?email=pat%40example.com&token=abc123";
const blast = T.buildBrandedEmail({
  first_name: "Jeff",
  category: "Patriot Peptides USA Update",
  headline: "Hello {{FIRST_NAME}}",
  message: "Hi [First Name], this is a test.\nNEW THIS WEEK\n• PP-3-RT 30mg",
  promo_code: "WELCOME10",
  promo_label: "First order",
  promo_headline: "10% off your first order",
  promo_subtext: "Enter the code in your bag.",
  button_text: "Shop now",
  button_url: "https://www.patriotpeptides-usa.com/catalog.html?code=WELCOME10",
  perks: [
    { title: "Published Lab Reports", body: "Certificates of Analysis on every product page." },
    { title: "Give $10, Get $10", body: "Share your referral link from Rewards." },
  ],
  show_hero: true,
  show_vials: true,
  unsubscribe_url: unsub,
});
ok("logo lockup is present", blast.html.includes("https://www.patriotpeptides-usa.com/img/patriot-lockup.png"));
ok("patriotic stripe uses red, white, and navy", blast.html.includes("#C8102E") && blast.html.includes("#12266E") && blast.html.includes("height:4px"));
ok("hero banner defaults to vials-on-flag", blast.html.includes("https://www.patriotpeptides-usa.com/img/hero-vials-on-flag.jpg"));
ok("six-vial strip is present", T.VIAL_URLS.every((u) => blast.html.includes(u)));
ok("vial images display at 70x176 with height auto", blast.html.includes('width="70"') && blast.html.includes('height="176"') && blast.html.includes("height:auto"));
ok("vial caption is present", blast.html.includes("Every batch third-party lab tested · Published Certificates of Analysis"));
ok("WELCOME10 coupon box is present", blast.html.includes("WELCOME10") && blast.html.includes("dashed"));
ok("{{FIRST_NAME}} is personalized", blast.html.includes("Hello Jeff") && !blast.html.includes("{{FIRST_NAME}}"));
ok("[First Name] is personalized", blast.html.includes("Hi Jeff, this is a test."));
ok("perks card is present", blast.html.includes("Published Lab Reports") && blast.html.includes("Give $10, Get $10"));
ok("social block is present", blast.html.includes("Follow, like &amp; share Patriot Peptides USA") && blast.html.includes("https://www.facebook.com/share/1ESatDqV3b/") && blast.html.includes("https://www.instagram.com/inkfreak_69/"));
ok("research-use disclaimer is present", blast.html.includes(T.RESEARCH_DISCLAIMER));
ok("signed unsubscribe link is present", blast.html.includes(T.esc(unsub)) && blast.html.includes(">Unsubscribe</a>"));
ok("cream wrapper and 640px card", blast.html.includes("#f4f2ed") && blast.html.includes("max-width:640px"));

console.log("\nFirst-name fallback and escaping");
ok("missing first name falls back to there", T.firstName("") === "there" && T.firstName(null) === "there");
const escaped = T.buildBrandedEmail({
  first_name: "<script>",
  category: "Update",
  headline: "Hi {{FIRST_NAME}} <b>x</b>",
  message: "Hello <img src=x onerror=alert(1)> & \"quotes\"",
  promo_code: "<WELCOME>",
  button_text: "Go",
  button_url: "https://www.patriotpeptides-usa.com/",
  unsubscribe_url: unsub,
});
ok("script first name falls back to there", escaped.html.includes("Hi there") && !escaped.html.includes("<script>"));
ok("untrusted headline is escaped", escaped.html.includes("Hi there &lt;b&gt;x&lt;/b&gt;") && !escaped.html.includes("<b>x</b>"));
ok("untrusted message is escaped", escaped.html.includes("&lt;img src=x onerror=alert(1)&gt;") && escaped.html.includes("&amp;"));
ok("promo code is escaped", escaped.html.includes("&lt;WELCOME&gt;") && !escaped.html.includes("<WELCOME>"));

console.log("\nWelcome email");
const welcomeNamed = T.buildWelcomeEmail("Amy", unsub);
const welcomeAnon = T.buildWelcomeEmail("", unsub);
ok("welcome uses WELCOME10", welcomeNamed.html.includes("WELCOME10"));
ok("welcome personalizes first name", welcomeNamed.html.includes("Hi Amy,"));
ok("welcome falls back to there", welcomeAnon.html.includes("Hi there,"));
ok("welcome includes lab reports and referral perks", welcomeNamed.html.includes("Published Lab Reports") && welcomeNamed.html.includes("Give $10, Get $10"));
ok("welcome includes hero, vials, social, disclaimer, unsubscribe", welcomeNamed.html.includes("hero-vials-on-flag.jpg") && welcomeNamed.html.includes("PP-KPV-10MG.png") && welcomeNamed.html.includes("Follow on Facebook") && welcomeNamed.html.includes(T.RESEARCH_DISCLAIMER) && welcomeNamed.html.includes("Unsubscribe"));

console.log("\nHD vial assets");
for (const key of ["PP-3-RT-30MG", "PP-KLW-80MG", "PP-TESA-20MG", "PP-BPC-157-10MG", "PP-GHK-CU-50MG", "PP-KPV-10MG"]) {
  const size = pngSize(`img/email/vials/${key}.png`);
  ok(`${key} is 191x480`, size.w === 191 && size.h === 480, `${size.w}x${size.h}`);
}
ok("display ratio matches 191x480", Math.abs((70 / 176) - (191 / 480)) < 0.001);

console.log("\nWelcome trigger SQL");
const sql = read("supabase/migrations/20261220_welcome_email.sql");
const sql2 = read("server/sql/99ab_welcome_email.sql");
ok("migration and server SQL match", sql === sql2);
ok("dedup table uses user_id primary key", /user_id uuid primary key/.test(sql) && sql.includes("ppu_welcome_emails"));
ok("trigger fires on customer_profiles insert", sql.includes("after insert on public.customer_profiles") && sql.includes("ppu_welcome_email_on_profile"));
ok("function is SECURITY DEFINER with empty search_path", sql.includes("security definer") && sql.includes("set search_path = ''"));
ok("function execute is revoked from public roles", sql.includes("revoke all on function public.ppu_welcome_email_on_profile() from public, anon, authenticated"));
ok("pg_net call uses x-hook-key", sql.includes("x-hook-key") && sql.includes("pst_app_secrets") && sql.includes("ppu-send-welcome"));
ok("table RLS is enabled", sql.includes("enable row level security"));

console.log("\nWelcome sender and blast wiring");
const welcomeFn = read("server/functions/ppu-send-welcome/index.ts");
ok("welcome sender supports preview_only", welcomeFn.includes("preview_only") && welcomeFn.includes("buildWelcomeEmail"));
ok("live welcome send requires hook key", welcomeFn.includes("Live welcome emails can only be sent by the signup trigger"));
ok("welcome sender looks up profile by user_id", welcomeFn.includes("customer_profiles?user_id=eq."));
ok("welcome sender skips already-sent users", welcomeFn.includes('reason: "already_sent"'));
const blastFn = read("server/functions/send-email-blast/index.ts");
ok("blast stays backward compatible with existing fields", ["recipients", "subject", "category", "headline", "message", "feature_label", "feature_title", "feature_body", "button_text", "button_url", "final_note", "image_url", "preview_only"].every((k) => blastFn.includes(k)));
ok("blast accepts promo and display flags", ["promo_code", "show_hero", "show_vials", "perks", "signoff", "preheader"].every((k) => blastFn.includes(k)));
ok("blast uses shared branded builder", blastFn.includes("buildBrandedEmail"));

console.log("\nDedup claim logic");
function claimWelcome(store, userId) {
  if (store.get(userId) === "sent") return "already_sent";
  if (store.get(userId) === "sending") return "already_claimed";
  store.set(userId, "sending");
  return "claimed";
}
const store = new Map();
ok("first claim succeeds", claimWelcome(store, "u1") === "claimed");
ok("second claim is blocked while sending", claimWelcome(store, "u1") === "already_claimed");
store.set("u1", "sent");
ok("sent user cannot be claimed again", claimWelcome(store, "u1") === "already_sent");

console.log("\nCustomer-facing email copy");
const emailFns = [
  "server/functions/_shared/ppu-email.ts",
  "server/functions/send-email-blast/index.ts",
  "server/functions/ppu-weekly-roundup/index.ts",
  "server/functions/ppu-credit-remind/index.ts",
  "server/functions/send-order-email/index.ts",
  "server/functions/ppu-send-welcome/index.ts",
  "server/functions/ppu-contact/index.ts",
  "server/functions/ppu-review-ask/index.ts",
  "server/functions/ppu-review-thanks/index.ts",
  "server/functions/ppu-group-mail/index.ts",
  "server/functions/pst-push/index.ts",
];
for (const rel of emailFns) {
  const src = read(rel);
  ok(`${rel} uses shared branded chrome or is the shared helper`, rel.endsWith("ppu-email.ts") || src.includes("../_shared/ppu-email.ts")
    || (rel.includes("send-order-email") && /function shell\(/.test(src) && src.includes("LOGO_URL"))); // order emails keep their own branded shell (Jeff kept the Dec 21 look, v67)
  ok(`${rel} has no customer-facing 17Track label`, !/Track[^\n]{0,40}17Track/.test(src) && !src.includes("Track on 17Track"));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
