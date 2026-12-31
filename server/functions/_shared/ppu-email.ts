// Shared Patriot Peptides USA branded HTML email template (Dec 20 2026).
// Every outgoing customer/owner email should use this chrome: cream page, 640px card,
// lockup logo, patriotic stripe, optional hero + vial strip, social row, navy footer.

export const SITE_URL = "https://www.patriotpeptides-usa.com";
export const REPLY_TO = "info@patriotpeptides-usa.com";
export const LOGO_URL = `${SITE_URL}/img/patriot-lockup.png`;
export const HERO_URL = `${SITE_URL}/img/hero-vials-on-flag.jpg`;
export const CATALOG_URL = `${SITE_URL}/catalog.html`;
export const FOLLOW_FB = "https://www.facebook.com/share/1ESatDqV3b/";
export const FOLLOW_IG = "https://www.instagram.com/inkfreak_69/";

export const RED = "#C8102E";
export const NAVY = "#12266E";
export const NAVY_DEEP = "#0A1020";
export const CREAM = "#f4f2ed";
export const INK = "#24303b";
export const LINE = "#e3ded3";
export const MUTED = "#C7CCD4";

// Email vial PNGs are 191×480. Display at 70×176, the same aspect ratio, with height:auto.
export const VIAL_NATIVE_W = 191;
export const VIAL_NATIVE_H = 480;
export const VIAL_DISPLAY_W = 70;
export const VIAL_DISPLAY_H = 176;
export const VIAL_URLS = [
  `${SITE_URL}/img/email/vials/PP-3-RT-30MG.png`,
  `${SITE_URL}/img/email/vials/PP-KLW-80MG.png`,
  `${SITE_URL}/img/email/vials/PP-TESA-20MG.png`,
  `${SITE_URL}/img/email/vials/PP-BPC-157-10MG.png`,
  `${SITE_URL}/img/email/vials/PP-GHK-CU-50MG.png`,
  `${SITE_URL}/img/email/vials/PP-KPV-10MG.png`,
];

export const RESEARCH_DISCLAIMER =
  "All products sold by Patriot Peptides USA are intended strictly for laboratory and in-vitro research purposes only. Not for human or veterinary consumption.";

export type Rec = Record<string, any>;
export type Perk = { title?: string; body?: string; link_text?: string; link_url?: string; accent?: string };

export function esc(v: unknown) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function firstName(v: unknown) {
  const raw = String(v ?? "").trim().split(/\s+/)[0] || "";
  if (!raw || raw.includes("@") || /[<>&]/.test(raw) || /^(customer|guest|unknown|n\/a|na|none|null|undefined|there)$/i.test(raw)) return "there";
  return raw;
}

export function personalize(text: unknown, name: string) {
  const first = firstName(name);
  return String(text ?? "")
    .replace(/\{\{\s*FIRST_NAME\s*\}\}/gi, first)
    .replace(/\[\s*First Name\s*\]/gi, first);
}

export function safeUrl(v: unknown) {
  const value = String(v ?? "").trim();
  if (!value) return "";
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(candidate);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.toString() : "";
  } catch {
    return "";
  }
}

export function boolFlag(v: unknown, fallback: boolean) {
  if (v === undefined || v === null || v === "") return fallback;
  if (v === true || v === 1) return true;
  if (v === false || v === 0) return false;
  const s = String(v).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(s)) return true;
  if (["false", "0", "no", "off"].includes(s)) return false;
  return fallback;
}

export function paragraphs(v: unknown, name = "there") {
  return personalize(v, name)
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim())
    .map((line) => {
      const trimmed = line.trim();
      if (/^[A-Z][A-Z0-9 &'/+.-]{2,}$/.test(trimmed) && trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed) && trimmed.length <= 48) {
        return `<p style="margin:20px 0 8px;color:${RED};font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase">${esc(trimmed)}</p>`;
      }
      const bullet = trimmed.startsWith("•") || trimmed.startsWith("…");
      return `<p style="margin:0 0 ${bullet ? 6 : 13}px;color:${INK};font-size:16px;line-height:1.7">${esc(trimmed)}</p>`;
    })
    .join("");
}

function ctaButton(href: string, label: string) {
  if (!href || !label) return "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:18px auto 4px"><tr><td style="border-radius:10px;background:${RED}" bgcolor="${RED}"><a href="${esc(href)}" style="display:inline-block;padding:15px 34px;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-weight:700;font-size:16px;text-decoration:none;border-radius:10px">${esc(label)}</a></td></tr></table>`;
}

function stripeRow() {
  return `<tr><td style="padding:0;font-size:0;line-height:0;background:#ffffff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="33%" height="4" bgcolor="${RED}" style="width:33%;height:4px;background:${RED};font-size:0;line-height:0">&nbsp;</td><td width="34%" height="4" bgcolor="#ffffff" style="width:34%;height:4px;background:#ffffff;border-bottom:1px solid ${LINE};font-size:0;line-height:0">&nbsp;</td><td width="33%" height="4" bgcolor="${NAVY}" style="width:33%;height:4px;background:${NAVY};font-size:0;line-height:0">&nbsp;</td></tr></table></td></tr>`;
}

function logoRow(site: string, logo: string) {
  return `<tr><td align="center" style="padding:28px 24px 18px;background:#ffffff"><a href="${esc(site)}" style="text-decoration:none"><img src="${esc(logo)}" width="245" alt="Patriot Peptides USA" style="display:block;width:245px;max-width:72%;height:auto;border:0;margin:0 auto"></a></td></tr>`;
}

function heroRow(src: string, href: string) {
  if (!src) return "";
  const img = `<img src="${esc(src)}" width="640" alt="Patriot Peptides USA" style="display:block;width:100%;max-width:640px;height:auto;border:0">`;
  return `<tr><td style="padding:0;background:#ffffff;line-height:0;font-size:0">${href ? `<a href="${esc(href)}" style="text-decoration:none">${img}</a>` : img}</td></tr>`;
}

function vialStrip() {
  const cells = VIAL_URLS.map((src) =>
    `<td align="center" valign="bottom" style="padding:0 5px;vertical-align:bottom"><a href="${esc(CATALOG_URL)}" style="text-decoration:none"><img src="${esc(src)}" width="${VIAL_DISPLAY_W}" height="${VIAL_DISPLAY_H}" alt="" style="display:block;width:${VIAL_DISPLAY_W}px;height:auto;border:0;margin:0 auto"></a></td>`
  ).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 8px"><tr><td align="center" style="padding:8px 0 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>${cells}</tr></table><p style="margin:14px 0 0;color:#66717d;font-size:13px;line-height:1.5;text-align:center">Every batch third-party lab tested · Published Certificates of Analysis</p></td></tr></table>`;
}

function promoBox(opts: Rec, name: string) {
  const code = String(opts.promo_code || opts.coupon_code || opts.discount_code || "").trim().toUpperCase();
  const featureTitle = personalize(opts.feature_title || opts.promo_headline || "", name);
  const featureBody = personalize(opts.feature_body || opts.promo_subtext || "", name);
  const featureLabel = personalize(opts.feature_label || opts.promo_label || "", name);
  const buttonText = personalize(opts.button_text || "", name);
  const buttonUrl = safeUrl(opts.button_url);
  const usePromoCard = Boolean(code || (featureTitle && buttonText) || opts.promo_headline);
  if (!code && !featureTitle && !featureBody && !buttonText) return "";

  if (usePromoCard) {
    const eyebrow = featureLabel || (code ? "Promo code" : "Featured");
    const headline = featureTitle || (code ? `Use code ${code}` : "");
    const sub = featureBody;
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px"><tr><td bgcolor="${NAVY_DEEP}" style="background:${NAVY_DEEP};border-radius:12px;padding:26px 22px 24px;text-align:center">${eyebrow ? `<p style="margin:0 0 8px;color:${MUTED};font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase">${esc(eyebrow)}</p>` : ""}${headline ? `<h2 style="margin:0 0 16px;color:#ffffff;font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:1.15;font-weight:500">${esc(headline)}</h2>` : ""}${code ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 12px"><tr><td style="border:2px dashed ${RED};border-radius:8px;padding:12px 22px"><p style="margin:0;color:${RED};font-size:34px;line-height:1;font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-family:Arial,Helvetica,sans-serif">${esc(code)}</p></td></tr></table>` : ""}${sub ? `<div style="margin:0 0 8px;color:${MUTED};font-size:13px;line-height:1.55">${paragraphs(sub, name).replace(/color:#24303b/g, `color:${MUTED}`).replace(/font-size:16px/g, "font-size:13px")}</div>` : ""}${ctaButton(buttonUrl, buttonText)}</td></tr></table>`;
  }

  const light = `<div style="margin:24px 0;padding:24px;border:1px solid #e8e3da;border-radius:10px;background:#faf9f6">${featureLabel ? `<p style="margin:0 0 8px;color:${RED};font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase">${esc(featureLabel)}</p>` : ""}${featureTitle ? `<h2 style="margin:0 0 12px;color:${NAVY};font-family:Georgia,'Times New Roman',serif;font-size:25px;line-height:1.25;font-weight:500">${esc(featureTitle)}</h2>` : ""}${featureBody ? paragraphs(featureBody, name) : ""}${ctaButton(buttonUrl, buttonText)}</div>`;
  return light;
}

function perksBlock(perks: Perk[] | undefined, name: string) {
  const list = Array.isArray(perks) ? perks.filter((p) => p && (p.title || p.body)) : [];
  if (!list.length) return "";
  const rows = list.map((p, i) => {
    const accent = p.accent || (i % 2 === 0 ? RED : NAVY);
    const href = safeUrl(p.link_url);
    const link = p.link_text && href ? `<p style="margin:8px 0 0"><a href="${esc(href)}" style="color:${NAVY};font-weight:700;text-decoration:none">${esc(personalize(p.link_text, name))}</a></p>` : "";
    return `<tr><td style="padding:0 0 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#faf9f6;border:1px solid #e8e3da;border-radius:10px"><tr><td width="6" bgcolor="${esc(accent)}" style="width:6px;background:${esc(accent)};border-radius:10px 0 0 10px;font-size:0;line-height:0">&nbsp;</td><td style="padding:14px 16px">${p.title ? `<p style="margin:0 0 6px;color:${NAVY};font-size:16px;font-weight:700">${esc(personalize(p.title, name))}</p>` : ""}${p.body ? `<p style="margin:0;color:${INK};font-size:14px;line-height:1.6">${esc(personalize(p.body, name))}</p>` : ""}${link}</td></tr></table></td></tr>`;
  }).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 6px">${rows}</table>`;
}

function socialRow() {
  return `<tr><td bgcolor="#f4f6fa" style="background:#f4f6fa;padding:18px 20px;text-align:center;font-family:Arial,Helvetica,sans-serif;border-top:1px solid #e3e7ef"><p style="margin:0 0 4px;font-size:15px;font-weight:800;color:${NAVY}">Follow, like &amp; share Patriot Peptides USA</p><p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#4a5568">Restocks, new lab reports and giveaways go up there first.</p><table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td style="border-radius:8px;background:#1877F2" bgcolor="#1877F2"><a href="${FOLLOW_FB}" style="display:inline-block;padding:10px 18px;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;border-radius:8px">Follow on Facebook</a></td><td width="10" style="width:10px"></td><td style="border-radius:8px;background:#B22234" bgcolor="#B22234"><a href="${FOLLOW_IG}" style="display:inline-block;padding:10px 18px;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;border-radius:8px">Follow on Instagram</a></td></tr></table></td></tr>`;
}

function footerRow(opts: Rec) {
  const site = String(opts.site_url || SITE_URL).replace(/\/$/, "");
  const reply = String(opts.reply_to || REPLY_TO);
  const unsub = String(opts.unsubscribe_url || "");
  const reason = opts.unsubscribe_reason || "You are receiving this email because you subscribed to Patriot Peptides USA updates.";
  return `<tr><td style="padding:24px 34px 26px;background:${NAVY};font-family:Arial,Helvetica,sans-serif"><p style="margin:0 0 8px;color:#ffffff;font-size:14px;font-weight:700">Patriot Peptides USA</p><p style="margin:0 0 14px;color:${MUTED};font-size:13px;line-height:1.6">${esc(RESEARCH_DISCLAIMER)}</p><p style="margin:0;color:#c9d1d9;font-size:12px;line-height:1.7"><a href="${esc(site)}" style="color:#ffffff;text-decoration:none">patriotpeptides-usa.com</a> &nbsp;|&nbsp; <a href="mailto:${esc(reply)}" style="color:#ffffff;text-decoration:none">${esc(reply)}</a></p>${unsub ? `<p style="margin:14px 0 0;color:#9eabb7;font-size:11px;line-height:1.6">${esc(reason)} <a href="${esc(unsub)}" style="color:${MUTED}">Unsubscribe</a></p>` : `<p style="margin:14px 0 0;color:#9eabb7;font-size:11px;line-height:1.6">Questions? Just reply to this email.</p>`}</td></tr>`;
}

export type BrandEmailOpts = Rec & {
  first_name?: string;
  category?: string;
  headline?: string;
  message?: string;
  greeting?: boolean;
  show_hero?: boolean;
  show_vials?: boolean;
  show_social?: boolean;
  image_url?: string;
  extra_html?: string;
  banner_html?: string;
  perks?: Perk[];
  signoff?: string;
  preheader?: string;
  final_note?: string;
  unsubscribe_url?: string;
  site_url?: string;
  logo_url?: string;
  reply_to?: string;
};

export function buildBrandedEmail(opts: BrandEmailOpts = {}) {
  const site = String(opts.site_url || SITE_URL).replace(/\/$/, "");
  const logo = String(opts.logo_url || LOGO_URL);
  const name = firstName(opts.first_name);
  const showHero = boolFlag(opts.show_hero, true);
  const showVials = boolFlag(opts.show_vials, true);
  const showSocial = boolFlag(opts.show_social, true);
  const customHero = safeUrl(opts.image_url);
  const heroSrc = showHero ? (customHero || HERO_URL) : "";
  const cta = safeUrl(opts.button_url) || CATALOG_URL;
  const category = personalize(opts.category || "", name);
  const headline = personalize(opts.headline || "", name);
  const message = personalize(opts.message || "", name);
  const signoff = personalize(opts.signoff || "", name);
  const finalNote = personalize(opts.final_note || "", name);
  const preheader = personalize(opts.preheader || headline || category || "Patriot Peptides USA", name);
  const greet = opts.greeting !== false;
  const bodyBits = [
    category ? `<p style="margin:0 0 12px;color:${RED};font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase">${esc(category)}</p>` : "",
    headline ? `<h1 style="margin:0 0 18px;color:${NAVY};font-family:Georgia,'Times New Roman',serif;font-size:35px;line-height:1.12;font-weight:500">${esc(headline)}</h1>` : "",
    greet ? `<p style="margin:0 0 15px;color:${INK};font-size:16px;line-height:1.7">Hi ${esc(name)},</p>` : "",
    message ? paragraphs(message, name) : "",
    opts.message_html ? String(opts.message_html) : "",
    promoBox(opts, name),
    opts.extra_html ? String(opts.extra_html) : "",
    showVials ? vialStrip() : "",
    perksBlock(opts.perks, name),
    signoff ? `<p style="margin:18px 0 0;color:${INK};font-size:16px;line-height:1.7">${esc(signoff).replace(/\n/g, "<br>")}</p>` : "",
    finalNote ? `<div style="margin-top:20px;color:#66717d;font-size:13px;line-height:1.65">${paragraphs(finalNote, name)}</div>` : "",
  ].filter(Boolean).join("");

  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"></head><body style="margin:0;padding:0;background:${CREAM};-webkit-text-size-adjust:100%"><div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${CREAM}">${esc(preheader)}</div>${opts.banner_html || ""}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;background:${CREAM}"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;border-collapse:collapse;background:#ffffff;border:1px solid ${LINE};border-radius:12px;overflow:hidden">${logoRow(site, logo)}${stripeRow()}${heroRow(heroSrc, cta)}<tr><td style="padding:34px 34px 30px;font-family:Arial,Helvetica,sans-serif">${bodyBits}</td></tr>${showSocial ? socialRow() : ""}${footerRow(opts)}</table></td></tr></table></body></html>`;

  const text = [
    headline,
    greet ? `Hi ${name},` : "",
    message,
    opts.promo_code || opts.coupon_code || opts.discount_code ? `Code: ${String(opts.promo_code || opts.coupon_code || opts.discount_code).toUpperCase()}` : "",
    !opts.feature_body && opts.promo_subtext ? String(opts.promo_subtext) : "",
    opts.feature_title,
    opts.feature_body,
    opts.button_text && opts.button_url ? `${opts.button_text}: ${opts.button_url}` : "",
    Array.isArray(opts.perks) ? opts.perks.map((p: Perk) => [p.title, p.body].filter(Boolean).join(": ")).join("\n") : "",
    signoff,
    finalNote,
    showSocial ? `Follow, like & share: Facebook ${FOLLOW_FB} · Instagram ${FOLLOW_IG}` : "",
    RESEARCH_DISCLAIMER,
    opts.unsubscribe_url ? `Unsubscribe: ${opts.unsubscribe_url}` : "",
  ].filter(Boolean).join("\n\n");

  return { html, text };
}

export function brandedShell(inner: string, pre = "", opts: BrandEmailOpts = {}) {
  return buildBrandedEmail({
    ...opts,
    greeting: false,
    show_hero: boolFlag(opts.show_hero, false),
    show_vials: boolFlag(opts.show_vials, false),
    extra_html: inner,
    preheader: pre || opts.preheader,
    category: opts.category || "",
    headline: opts.headline || "",
    message: opts.message || "",
  }).html;
}

export function welcomeEmailOpts(first: string, unsubscribeUrl: string): BrandEmailOpts {
  const name = firstName(first);
  return {
    first_name: name,
    category: "Welcome",
    headline: "Welcome to Patriot Peptides USA",
    message: "Thanks for creating your account. Your first order comes with 10% off — enter the code below in your bag.\nEvery batch is third-party lab tested, and published Certificates of Analysis are on each product page.",
    promo_code: "WELCOME10",
    promo_label: "First order",
    promo_headline: "10% off your first order",
    promo_subtext: "Enter WELCOME10 at checkout. First order only, once per account. Doesn't apply to wholesale kits, items already on sale or items with kit savings.",
    button_text: "Shop with WELCOME10",
    button_url: `${CATALOG_URL}?code=WELCOME10`,
    show_hero: true,
    show_vials: true,
    perks: [
      { title: "Published Lab Reports", body: "Every batch is third-party lab tested, with Certificates of Analysis posted on the product page.", link_text: "Browse the catalog", link_url: CATALOG_URL },
      { title: "Give $10, Get $10", body: "Share your referral link from Rewards. A friend gets $10 off their first order, and you get $10 store credit when they pay.", link_text: "See Rewards", link_url: `${SITE_URL}/account.html#refer` },
    ],
    signoff: "Welcome aboard,\nPatriot Peptides USA",
    preheader: `${name === "there" ? "Welcome" : `${name}, welcome`} — 10% off your first order with WELCOME10.`,
    unsubscribe_url: unsubscribeUrl,
    unsubscribe_reason: "You are receiving this welcome email because you created a Patriot Peptides USA account.",
  };
}

export function buildWelcomeEmail(first: string, unsubscribeUrl: string) {
  return buildBrandedEmail(welcomeEmailOpts(first, unsubscribeUrl));
}

export async function hmacHex(secret: string, text: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function unsubscribeUrl(supabaseUrl: string, serviceKey: string, address: string) {
  const token = await hmacHex(serviceKey, address);
  return `${supabaseUrl.replace(/\/$/, "")}/functions/v1/send-email-blast?email=${encodeURIComponent(address)}&token=${token}`;
}
