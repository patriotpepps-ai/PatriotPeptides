/* Patriot Peptides USA · refer-a-friend helpers (Dec 20 2026).
   Shared by the shop, the bag, My Account, rewards, and the owner report.
   Works in the browser (window.PPUReferral) and in Node tests (module.exports). */
(function (root) {
  "use strict";
  const REF_RE = /^REF[-A-Z0-9]{2,27}$/;
  const CODE_TTL_MS = 14 * 864e5;
  const REF_OFF = 10;

  const up = c => String(c || "").trim().toUpperCase();
  const isRefCode = c => REF_RE.test(up(c));
  const isWelcomeCode = c => up(c) === "WELCOME10";

  function pendingFresh(saved, now = Date.now()) {
    if (!saved || !saved.code) return "";
    const at = Number(saved.at || 0);
    if (!at || now - at >= CODE_TTL_MS) return "";
    return up(saved.code);
  }

  /* Keep a saved REF-… code when WELCOME10 tries to replace it (welcome popup / ?code=WELCOME10). */
  function shouldKeepPending(existingCode, incomingCode, existingAt, now = Date.now()) {
    const have = pendingFresh({ code: existingCode, at: existingAt }, now);
    return isRefCode(have) && isWelcomeCode(incomingCode);
  }

  function nextPending(existing, incoming, now = Date.now()) {
    const next = up(incoming);
    if (!next) return existing && pendingFresh(existing, now) ? existing : null;
    if (shouldKeepPending(existing?.code, next, existing?.at, now)) return existing;
    return { code: next, at: now };
  }

  function merchandiseTotal(items) {
    return round2((items || []).reduce((s, i) => s + Number(i && i.t || 0), 0));
  }

  function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

  /* Production codeBase excludes sale, kit-tier, BAC kit, and wholesale lines.
     REF-… codes skip those exclusions so a friend still gets $10 off. */
  function referralCodeBase(items) {
    return merchandiseTotal(items);
  }

  function referralDiscount(base, amountOff = REF_OFF) {
    const b = Math.max(0, Number(base) || 0);
    return round2(Math.min(b, Math.max(0, Number(amountOff) || 0)));
  }

  function orderTotalAfterReferral(sub, ship, kitDisc, codeDisc, payDisc) {
    return Math.max(0, round2(Number(sub || 0) + Number(ship || 0) - Number(kitDisc || 0) - Number(codeDisc || 0) - Number(payDisc || 0)));
  }

  function savePpuCode(code, codeDisc) {
    const c = String(code || "").trim();
    if (!c) return null;
    if (Number(codeDisc) > 0 || isRefCode(c)) return c;
    return null;
  }

  function arrivalCopy(signedIn) {
    return signedIn
      ? { title: "Your friend's $10 off is ready", body: "Sign in is done. $10 comes off your first order at checkout, including sale items and kits." }
      : { title: "A friend sent you $10 off", body: "$10 off your first order from a friend. Create an account or sign in, then check out. The $10 applies automatically." };
  }

  function arrivalBannerNeeded(code) { return isRefCode(code); }

  const digits = v => String(v || "").replace(/\D/g, "");
  function normPhone(v) {
    const d = digits(v);
    if (d.length === 11 && d[0] === "1") return d.slice(1);
    return d.length === 10 ? d : "";
  }
  function normEmail(v) { return String(v || "").trim().toLowerCase(); }
  function normAddr(parts) {
    return String(Array.isArray(parts) ? parts.filter(Boolean).join(" ") : parts || "")
      .toLowerCase()
      .replace(/\bstreet\b/g, "st").replace(/\bavenue\b/g, "ave").replace(/\broad\b/g, "rd")
      .replace(/\bdrive\b/g, "dr").replace(/\blane\b/g, "ln").replace(/\bboulevard\b/g, "blvd")
      .replace(/[^a-z0-9]+/g, "");
  }
  function profileAddr(p) {
    if (!p) return "";
    return normAddr([p.shipping_address || p.address || p.shipping_address_line1, p.shipping_city || p.city, p.shipping_state || p.state, p.shipping_zip || p.zip]);
  }
  function orderAddr(o) {
    if (!o) return "";
    return normAddr([o.shipping_address || o.shipping_address_line1, o.shipping_city, o.shipping_state, o.shipping_zip]);
  }

  /* Flags when the referred customer looks like the referrer: same email, phone, or shipping address. */
  function selfReferralFlags(referrer, friend) {
    const flags = [];
    const re = normEmail(referrer?.email), fe = normEmail(friend?.email || friend?.customer_email);
    if (re && fe && re === fe) flags.push("email");
    const rp = normPhone(referrer?.phone), fp = normPhone(friend?.phone || friend?.customer_phone || friend?.shipping_phone);
    if (rp && fp && rp === fp) flags.push("phone");
    const ra = profileAddr(referrer) || orderAddr(referrer), fa = orderAddr(friend) || profileAddr(friend);
    if (ra && fa && ra === fa) flags.push("address");
    return flags;
  }

  function referralLink(code, origin) {
    const host = String(origin || "https://www.patriotpeptides-usa.com").replace(/\/$/, "");
    return `${host}/?code=${encodeURIComponent(up(code))}`;
  }

  const api = {
    REF_RE, CODE_TTL_MS, REF_OFF, isRefCode, isWelcomeCode, pendingFresh, shouldKeepPending, nextPending,
    merchandiseTotal, referralCodeBase, referralDiscount, orderTotalAfterReferral, savePpuCode,
    arrivalCopy, arrivalBannerNeeded, normPhone, normEmail, normAddr, selfReferralFlags, referralLink
  };
  root.PPUReferral = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
