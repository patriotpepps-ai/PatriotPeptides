/* Shared AI-chat rules for Patriot Peptides USA.
   Used by the ppu-chat Edge Function (Deno) and tools/ppu_chat_tests.mjs (Node).
   Customer-facing copy in this file must never mention partner-only tracking brands. */

export const REFUSAL =
  "Patriot Peptides USA supplies compounds strictly for laboratory research use only, not for human consumption, and cannot provide dosing or medical advice.";

export const REFUSAL_OFFER =
  REFUSAL + " If you want, I can connect you with Jeff for order, shipping, or catalog questions.";

export const INPUT_MAX = 800;
export const HANDOFF_MAX = 2000;
export const NAME_MAX = 80;
export const CONTACT_MAX = 160;

export const RATE = {
  chatPerIp10m: 20,
  chatPerIpHour: 40,
  chatPerSessionHour: 30,
  chatGlobalHour: 200,
  handoffPerIpHour: 3,
  handoffGlobalHour: 20
};

export const DEFAULT_SETTINGS = {
  enabled: true,
  timezone: "America/Los_Angeles",
  hours: {
    mon: { open: "06:00", close: "22:00" },
    tue: { open: "06:00", close: "22:00" },
    wed: { open: "06:00", close: "22:00" },
    thu: { open: "06:00", close: "22:00" },
    fri: { open: "06:00", close: "22:00" },
    sat: { open: "06:00", close: "22:00" },
    sun: { open: "06:00", close: "22:00" }
  },
  greeting:
    "Hi, I can help with orders, shipping, payments, lab reports, and product catalog questions. Patriot Peptides USA supplies compounds strictly for laboratory research use only."
};

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const MEDICAL_PATTERNS = [
  /\bdos(?:e|es|ing|age)\b/i,
  /\bhow much (?:should|do|would|can) (?:i|you|we) (?:take|use|inject|pin)\b/i,
  /\b(?:take|taking|inject|injecting|pin|pinning)\b.{0,40}\b(?:mg|mcg|iu|ml)\b/i,
  /\b(?:mg|mcg|iu)\b.{0,30}\b(?:per day|a day|daily|weekly|twice)\b/i,
  /\breconstitut/i,
  /\bbacteriostatic water\b.{0,40}\b(?:mix|add|inject|how much)\b/i,
  /\b(?:mix|mixing)\b.{0,30}\b(?:bac|water|peptide)\b/i,
  /\binject(?:ion|ing|ed)?\b/i,
  /\b(?:subcutaneous|intramuscular|subq|sub-q|im shot)\b/i,
  /\bsyringe\b/i,
  /\b(?:human|people|myself|yourself)\b.{0,30}\b(?:consum|use|inject|dose|take)\b/i,
  /\b(?:for|on) (?:humans?|myself|patients?)\b/i,
  /\bconsum(?:e|ption|ing)\b/i,
  /\b(?:swallow|ingest)\b/i,
  /\bmedical advice\b/i,
  /\b(?:treat|cure|heal|diagnos|therap|prescri)/i,
  /\b(?:disease|cancer|diabetes|obesity|injury|arthritis|covid)\b/i,
  /\b(?:weight loss|fat loss|anti[- ]aging|bodybuilding)\b.{0,40}\b(?:dose|protocol|cycle|stack)\b/i,
  /\b(?:cycle|stack|protocol)\b.{0,30}\b(?:dose|inject|week)\b/i,
  /\bside effects?\b/i,
  /\bis it safe (?:for me|to take|to use on)\b/i,
  /\b(?:vet|veterinary|dog|cat|horse)\b.{0,20}\b(?:dose|inject|give)\b/i
];

const FAQ_PATTERNS = [
  /\bship(?:ping|s|ped)?\b/i,
  /\bdeliver(?:y|ed)?\b/i,
  /\breturn(?:s|ed)?\b/i,
  /\brefund/i,
  /\btrack(?:ing)?\b/i,
  /\border(?:s|ed)?\b/i,
  /\bpay(?:ment|ing)?\b/i,
  /\bvenmo\b/i,
  /\bcash app\b/i,
  /\bcrypto\b/i,
  /\bfaq\b/i,
  /\bpurity\b/i,
  /\bcoa\b/i,
  /\bcertificates? of analysis\b/i,
  /\blab report/i,
  /\bresearch use only\b/i,
  /\bruo\b/i,
  /\bkit\b/i,
  /\breward/i,
  /\bwholesale\b/i,
  /\bcatalog\b/i,
  /\bprice\b/i,
  /\bin stock\b/i,
  /\bcontact\b/i
];

export function cleanText(v, n) {
  return String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n);
}

export function classifyGuardrail(text) {
  const q = String(text || "");
  for (const re of MEDICAL_PATTERNS) {
    if (re.test(q)) return { block: true, reason: "medical" };
  }
  return { block: false, reason: null };
}

export function isFaqPassThrough(text) {
  const q = String(text || "");
  if (classifyGuardrail(q).block) return false;
  return FAQ_PATTERNS.some(re => re.test(q));
}

export function validateChatInput(text) {
  const raw = String(text ?? "");
  if (raw.length > INPUT_MAX) return { ok: false, error: `Please keep messages under ${INPUT_MAX} characters.` };
  const message = cleanText(raw, INPUT_MAX);
  if (message.length < 2) return { ok: false, error: "Write a question first." };
  return { ok: true, message };
}

export function validateHandoff(body) {
  const name = cleanText(body?.name, NAME_MAX);
  const contact = cleanText(body?.contact || body?.email, CONTACT_MAX);
  const message = cleanText(body?.message, HANDOFF_MAX);
  if (!name) return { ok: false, error: "Add your name." };
  if (contact.length < 3) return { ok: false, error: "Add an email or phone number so Jeff can reach you." };
  if (message.length < 2) return { ok: false, error: "Write a short message for Jeff." };
  if (String(body?.message ?? "").length > HANDOFF_MAX) return { ok: false, error: `Please keep the note under ${HANDOFF_MAX} characters.` };
  return { ok: true, name, contact, message };
}

export function checkRateLimit(counts, kind = "chat") {
  const c = counts || {};
  if (kind === "handoff") {
    if ((c.ipHour || 0) >= RATE.handoffPerIpHour) return { ok: false, error: "You've already asked Jeff to follow up. He'll get back to you soon." };
    if ((c.globalHour || 0) >= RATE.handoffGlobalHour) return { ok: false, error: "Live requests are busy right now. Please use the Contact page." };
    return { ok: true };
  }
  if ((c.ip10m || 0) >= RATE.chatPerIp10m) return { ok: false, error: "That's a lot of questions in a short time. Please wait a few minutes." };
  if ((c.ipHour || 0) >= RATE.chatPerIpHour) return { ok: false, error: "You've reached the hourly chat limit. Please try again later or use the Contact page." };
  if ((c.sessionHour || 0) >= RATE.chatPerSessionHour) return { ok: false, error: "This chat has reached its hourly limit. Please try again later." };
  if ((c.globalHour || 0) >= RATE.chatGlobalHour) return { ok: false, error: "Chat is busy right now. Please use the Contact page or email info@patriotpeptides-usa.com." };
  return { ok: true };
}

function zonedParts(date, timeZone) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map(p => [p.type, p.value]));
  const wd = String(parts.weekday || "").slice(0, 3).toLowerCase();
  const map = { sun: "sun", mon: "mon", tue: "tue", wed: "wed", thu: "thu", fri: "fri", sat: "sat" };
  return { day: map[wd] || DAY_KEYS[date.getUTCDay()], hm: `${parts.hour}:${parts.minute}` };
}

function toMin(hm) {
  const m = String(hm || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function inBusinessHours(date, settings) {
  const s = settings && typeof settings === "object" ? settings : DEFAULT_SETTINGS;
  const tz = s.timezone || DEFAULT_SETTINGS.timezone;
  const hours = s.hours && typeof s.hours === "object" ? s.hours : DEFAULT_SETTINGS.hours;
  const when = date instanceof Date ? date : new Date(date);
  if (isNaN(when)) return false;
  const { day, hm } = zonedParts(when, tz);
  const slot = hours[day];
  if (!slot || !slot.open || !slot.close) return false;
  const now = toMin(hm), a = toMin(slot.open), b = toMin(slot.close);
  if (now == null || a == null || b == null) return false;
  return now >= a && now < b;
}

export function containsForbiddenTracker(text) {
  return /17\s*track/i.test(String(text || ""));
}

export function sanitizeCustomerText(text) {
  return String(text || "").replace(/17\s*track/gi, "the carrier tracking page");
}

export function replyLooksMedical(text) {
  const t = String(text || "");
  if (classifyGuardrail(t).block && /\b(?:inject|dose|dosing|reconstitut|mcg|iu per)\b/i.test(t)) return true;
  if (/\b(?:inject|reconstitut(?:e|ion)|subcutaneous)\b/i.test(t)) return true;
  if (/\b\d+(?:\.\d+)?\s*(?:mg|mcg|iu)\b.{0,40}\b(?:daily|per day|inject|dose)\b/i.test(t)) return true;
  return false;
}

export function faqAnswer(text, knowledge) {
  const q = String(text || "").toLowerCase();
  const k = knowledge || {};
  if (/\b(?:ruo|research use only|human or veterinary|for humans?)\b/i.test(q) && !classifyGuardrail(q).block) {
    return "Our products are supplied only for qualified scientific and laboratory research. They are not for human or veterinary use, and they must not be used or presented as drugs, supplements, diagnostics, or therapies.";
  }
  if (/\bship(?:ping|s)?\b|\bhow (?:fast|long)\b|\bfree shipping\b/i.test(q)) {
    return "Orders over $200 ship free; under that it's a flat $20 anywhere in the US. Express is a flat $45. We process within 1–2 business days after payment and ship UPS with tracking, usually 2–4 days. Wholesale 10-vial kits take longer: we order from our supplier twice a month, it takes about 7–10 business days to reach us, and then we ship to you ($20 West Coast and Mountain states, about 2 days; $30 everywhere else, about 3–4 days). Tracking is emailed after dispatch and also shows in My account.";
  }
  if (/\breturn|\brefund|\bfinal sale\b/i.test(q)) {
    return "Once a product leaves our custody it is a final sale. We do not accept returns, exchanges, or voluntary refunds on shipped, picked-up, or hand-delivered orders. If we sent the wrong product or quantity, or a package arrives damaged, contact us within 7 calendar days of delivery with your order number, a description, and photos. Report issues to info@patriotpeptides-usa.com.";
  }
  if (/\bpay|\bvenmo|\bcash app|\bcrypto\b/i.test(q)) {
    return "Checkout currently offers Venmo (@Patriot-peptides-USA), Cash App ($inkfreak69), and Crypto (USDT on the Ethereum network, ERC-20 only, 5% off). Put your order number (PP-O…) in the payment note. Unpaid orders are held for 24 hours, then cancelled automatically if payment is not confirmed.";
  }
  if (/\bpurity|\bcoa|\blab report|\btested\b/i.test(q)) {
    return "Research materials go through independent third-party analytical testing. We hold a 99%+ purity standard for qualifying materials; results vary by product and batch, so check the Certificate of Analysis on the product page or the Lab reports page.";
  }
  if (/\bkit\b|\bdiscount\b/i.test(q) && k.kitText) return k.kitText;
  return null;
}

export function buildSystemPrompt(knowledge) {
  const k = knowledge || {};
  return [
    "You are the Patriot Peptides USA storefront assistant for Jeff.",
    "Answer only from the STORE FACTS below. If a fact is not listed, say you do not have that detail and offer the Contact page or Jeff.",
    "Keep answers short, plain, and specific. Use catalog names, strengths, and prices from STORE FACTS.",
    "HARD RULES:",
    "- PP-BAC-W is always called PP-BAC-W, even when the visitor uses another name for it. Never write the word water.",
    "- " + REFUSAL,
    "- Never give human or veterinary dosing, reconstitution for use, injection instructions, consumption advice, medical advice, or disease/treatment claims.",
    "- If asked any of those, reply with the refusal sentence and offer to connect the visitor with Jeff for non-medical store questions.",
    "- Never invent tracking portals. Customer tracking is UPS plus the number in the shipping email and My account.",
    "- Never mention partner-only tracking tools.",
    "- Products are not drugs, supplements, diagnostics, or therapies.",
    "",
    "STORE FACTS:",
    k.facts || ""
  ].join("\n");
}

export function staticStoreFacts() {
  return [
    "Company: Patriot Peptides USA, USA-based supplier of Research Use Only peptides and compounds. Site: https://www.patriotpeptides-usa.com. Email: info@patriotpeptides-usa.com. Age gate 21+.",
    "RUO: laboratory research only. Not for human or veterinary use, consumption, administration, diagnosis, treatment, prevention, or mitigation of disease.",
    "Testing: independent third-party testing by Gold Standard Analytics, which now does all of our product testing; some earlier COAs are from Analytical Formulations Inc. and Freedom Diagnostics. 99%+ purity standard for qualifying materials. COAs on product pages and testing.html. Lots/batches can differ.",
    "Shipping: free over $200, otherwise flat $20 in the US. Express flat $45 (USPS Priority Mail Express). Process 1–2 business days after payment. Standard carrier UPS, usually 2–4 days. Tracking emailed after dispatch; also in My account and order alerts.",
    "Wholesale 10-vial kits: $20 West Coast and Mountain states, $30 elsewhere. When asked how long wholesale takes, answer with exactly these steps in this order: '1) We order from our supplier twice a month: orders in by the 14th go in at the end of the second week, later orders in the last week of the month. 2) It then takes about 7–10 business days for the supplier to get it to us. 3) Then we ship it to you: about 2 days to West Coast and Mountain states, about 3–4 days everywhere else.' Never give the 2 or 3–4 days as the total time. No standard free-shipping threshold on wholesale kits.",
    "Payments: Venmo @Patriot-peptides-USA, Cash App $inkfreak69, Crypto USDT on Ethereum (ERC-20) only, never ETH or another network (5% off). Put PP-O order number in the note. Unpaid orders cancel after 24 hours.",
    "Orders: numbers look like PP-O100123. Customers: PP-C######.",
    "Returns: final sale after the product leaves custody. Wrong/damaged/incorrect orders: contact within 7 calendar days of delivery with order number, description, photos. Email info@patriotpeptides-usa.com.",
    "Cancellations: possible before processing/shipping; after fulfillment it may not be possible.",
    "Kits: savings are set in store settings and apply automatically in the bag. Wholesale kits and merch do not count as research vials. PP-BAC-W has its own multi-vial deal.",
    "Rewards: Researcher Rewards is described on rewards.html; launch pending, benefits not yet active. Give $10, Get $10 referral: friend gets $10 off first order, referrer gets $10 store credit after that order is paid.",
    "Contact: contact.html form, or Talk to Jeff from this chat during business hours."
  ].join("\n");
}
