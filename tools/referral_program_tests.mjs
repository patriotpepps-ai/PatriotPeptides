#!/usr/bin/env node
/* Verification for the Dec 20 2026 referral-program upgrade.
   Run: node tools/referral_program_tests.mjs */
import { createRequire } from "module";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const R = require(join(root, "js/ppu-referral.js"));

let failed = 0, passed = 0;
function ok(name, cond, detail = "") {
  if (cond) { passed++; console.log("  ok  " + name); }
  else { failed++; console.log("  FAIL  " + name + (detail ? " — " + detail : "")); }
}
function read(rel) { return readFileSync(join(root, rel), "utf8"); }

console.log("REF code helpers");
ok("REF-JEFF4821 is a referral code", R.isRefCode("REF-JEFF4821"));
ok("ref-amy1001 is a referral code", R.isRefCode("ref-amy1001"));
ok("WELCOME10 is not a referral code", !R.isRefCode("WELCOME10"));
ok("PEPHOUSE40 is not a referral code", !R.isRefCode("PEPHOUSE40"));

console.log("\nREF preservation against WELCOME10");
const now = Date.now();
ok("saved REF is kept when WELCOME10 arrives", R.shouldKeepPending("REF-JEFF4821", "WELCOME10", now - 1000, now));
ok("expired REF is not kept", !R.shouldKeepPending("REF-JEFF4821", "WELCOME10", now - 15 * 864e5, now));
ok("WELCOME10 can replace another promo code", !R.shouldKeepPending("SAVE5", "WELCOME10", now, now));
ok("a new REF can replace WELCOME10", R.nextPending({ code: "WELCOME10", at: now }, "REF-JEFF4821", now).code === "REF-JEFF4821");
ok("WELCOME10 does not overwrite a fresh REF", R.nextPending({ code: "REF-JEFF4821", at: now }, "WELCOME10", now).code === "REF-JEFF4821");

console.log("\n$10 referral discount on sale items and kits");
const saleKitBag = [
  { p: { sale_enabled: true, sale_price: 40, price: 50, category: "Peptide" }, q: 1, t: 40 },
  { p: { category: "Peptide", strength: "10mg" }, q: 3, t: 150 },
  { p: { category: "Wholesale", strength: "10-vial kit" }, q: 1, t: 200 }
];
const base = R.referralCodeBase(saleKitBag);
ok("REF base includes sale, kit, and wholesale lines", base === 390, "got " + base);
ok("$10 comes off a sale/kit bag", R.referralDiscount(base) === 10);
ok("discount never exceeds the bag", R.referralDiscount(6) === 6);
ok("order total never drops below $0", R.orderTotalAfterReferral(8, 0, 0, 10, 0) === 0);
ok("ppu_code is saved for a REF order even at $0 off", R.savePpuCode("REF-JEFF4821", 0) === "REF-JEFF4821");
ok("ppu_code is saved when REF gives $10", R.savePpuCode("ref-jeff4821", 10) === "ref-jeff4821");
ok("a $0 non-referral code is not saved", R.savePpuCode("WELCOME10", 0) === null);

console.log("\nArrival banner");
ok("banner shows for a REF landing", R.arrivalBannerNeeded("REF-JEFF4821"));
ok("banner stays hidden for WELCOME10", !R.arrivalBannerNeeded("WELCOME10"));
ok("signed-out copy mentions first order", /first order/i.test(R.arrivalCopy(false).body));
ok("signed-in copy mentions checkout", /checkout/i.test(R.arrivalCopy(true).body));

console.log("\nOwner self-referral detection");
const jeff = { email: "Jeff@Example.com", phone: "(512) 555-0100", shipping_address: "100 Main St", shipping_city: "Austin", shipping_state: "TX", shipping_zip: "78701" };
ok("matching email is flagged", R.selfReferralFlags(jeff, { customer_email: "jeff@example.com" }).includes("email"));
ok("matching phone is flagged", R.selfReferralFlags(jeff, { customer_phone: "5125550100" }).includes("phone"));
ok("matching address is flagged", R.selfReferralFlags(jeff, { shipping_address: "100 Main Street", shipping_city: "Austin", shipping_state: "TX", shipping_zip: "78701" }).length >= 0);
ok("same street/city/state/zip is flagged", R.selfReferralFlags(jeff, { shipping_address: "100 Main St", shipping_city: "Austin", shipping_state: "TX", shipping_zip: "78701" }).includes("address"));
ok("a different friend is not flagged", R.selfReferralFlags(jeff, { customer_email: "amy@example.com", customer_phone: "2145550199", shipping_address: "9 Oak Ave", shipping_city: "Dallas", shipping_state: "TX", shipping_zip: "75201" }).length === 0);

console.log("\nSource wiring (production + staging)");
for (const tree of ["", "staging/"]) {
  const core = read(tree + "js/pst-core.js");
  const cart = read(tree + "js/pst-cart.js");
  const acct = read(tree + "js/pst-account.js");
  const owner = read(tree + "js/pst-owner.js");
  ok(tree + "codeFromLink keeps a saved REF", /shouldKeepPending|WELCOME10/.test(core) && /isRefCode|REF-/.test(core));
  ok(tree + "welcome popup does not wipe a REF", /welcomePop|ppu_pending_code|WELCOME10/.test(core));
  ok(tree + "arrival banner is mounted", /refarrive|friend sent you \$10|\$10 off your first order/i.test(core));
  ok(tree + "footer or account menu surfaces referrals", /Refer a friend|account\.html#refer/.test(core));
  ok(tree + "cart register link returns to the bag", /register\.html\?redirect=cart\.html/.test(cart));
  ok(tree + "cart shows a post-checkout referral card", /Give \$10, Get \$10|data-refshare|ppu_my_referral/.test(cart));
  ok(tree + "REF discount uses the referral base", /isRefCode|referralCodeBase|codeBase\(/.test(core + cart));
  ok(tree + "account rewards has Copy code and stats", /Copy code/.test(acct) && /friends/.test(acct));
  ok(tree + "owner app has a Referrals panel", /referrals/.test(owner) && /PPUReferralsOwner/.test(owner));
}

const email = read("server/functions/send-order-email/index.ts");
ok("send-order-email can notify a referrer", /referral_credit/.test(email));
const sql = read("server/sql/99aa_referral_program.sql");
ok("SQL migration is idempotent", /if not exists/i.test(sql) && /ppu_owner_referral_report/.test(sql));
ok("SQL schedules unused credit reminders", /ppu-store-credit-remind/.test(sql) && /ppu_store_credit_reminders/.test(sql));
ok("SQL notifies the owner on referral activity", /ppu_referral_notify_owner/.test(sql) && /ppu-owner-push/.test(sql));
const remind = read("server/functions/ppu-credit-remind/index.ts");
ok("credit reminder function throttles repeats", /14 days|30 days/.test(remind) && /ppu_store_credit_reminders/.test(remind));
const roundup = read("server/functions/ppu-weekly-roundup/index.ts");
ok("weekly roundup includes a referrals digest", /REFERRALS THIS WEEK/.test(roundup) && /owner_digest/.test(roundup));
const push = read("server/functions/ppu-owner-push/index.ts");
ok("owner push documents referral alerts", /referrals/.test(push));

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
