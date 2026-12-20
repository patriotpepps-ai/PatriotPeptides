/* Patriot Peptides USA · one or more tracking numbers on a group order or PO (Dec 20 2026).
   A single number stays stored as today (plain tracking number, carrier in its own field when there is one).
   Two or more are stored as newline-separated CARRIER:NUMBER lines in the same text column, so no SQL
   migration is needed and old single-number rows keep loading as they always did. */
(function (root) {
  "use strict";
  const CARRIERS = [["", "Carrier: auto"], ["USPS", "USPS"], ["UPS", "UPS"], ["FedEx", "FedEx"], ["DHL", "DHL"], ["Other", "Other / international"]];
  const KNOWN = ["USPS", "UPS", "FedEx", "DHL", "Other"];
  const NUM_RE = /^[A-Za-z0-9-]{6,40}$/;
  const LINE_RE = /^(USPS|UPS|FedEx|DHL|Other):([A-Za-z0-9-]{6,40})$/i;
  const cleanNum = n => String(n || "").trim().replace(/\s+/g, "");
  const normCarrier = c => { const s = String(c || "").trim(); if (!s) return ""; return KNOWN.find(x => x.toLowerCase() === s.toLowerCase()) || s; };
  const valid = n => NUM_RE.test(cleanNum(n));
  const esc = v => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function trackLink(num, carrier) {
    const n = cleanNum(num), e = encodeURIComponent(n); let c = String(carrier || "").toLowerCase();
    if (!c || c === "other") c = /^1Z/i.test(n) ? "ups" : /^(\d{12}|\d{15})$/.test(n) ? "fedex" : /^(9[2-5]\d{18,24}|\d{20,22}|[A-Z]{2}\d{9}US)$/i.test(n) ? "usps" : /^\d{10}$/.test(n) ? "dhl" : c || "any";
    return c.includes("ups") ? `https://www.ups.com/track?tracknum=${e}` : c.includes("fedex") ? `https://www.fedex.com/fedextrack/?trknbr=${e}`
      : c.includes("usps") ? `https://tools.usps.com/go/TrackConfirmAction?tLabels=${e}` : c.includes("dhl") ? `https://www.dhl.com/us-en/home/tracking/tracking-express.html?submit=1&tracking-id=${e}`
      : `https://t.17track.net/en#nums=${e}`;
  }
  function track17(num) { return `https://t.17track.net/en#nums=${encodeURIComponent(cleanNum(num))}`; }
  function track17All(list) {
    const nums = (list || []).map(t => cleanNum(t && (t.n || t.number || t) || t)).filter(Boolean);
    return nums.length ? `https://t.17track.net/en#nums=${nums.map(encodeURIComponent).join(",")}` : "";
  }

  function parseLine(line, fallbackCarrier) {
    const t = String(line || "").trim(); if (!t) return null;
    const m = t.match(LINE_RE); if (m) return { c: normCarrier(m[1]), n: m[2] };
    const n = cleanNum(t); return n ? { c: fallbackCarrier || "", n } : null;
  }
  function parse(number, carrier) {
    const raw = String(number || "").trim(); if (!raw) return [];
    if (raw[0] === "[") {
      try {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr.map(x => ({ c: normCarrier(x && (x.c || x.carrier) || ""), n: cleanNum(x && (x.n || x.number || x.tracking_number) || "") })).filter(x => x.n);
      } catch {}
    }
    const parts = raw.split(/\n+|,\s*/).map(s => s.trim()).filter(Boolean);
    if (parts.length > 1 || LINE_RE.test(parts[0] || "")) return parts.map(p => parseLine(p, "")).filter(Boolean);
    const one = parseLine(raw, carrier || ""); return one ? [one] : [];
  }
  function pack(list) {
    const clean = (list || []).map(x => ({ c: normCarrier(x && (x.c || x.carrier) || ""), n: cleanNum(x && (x.n || x.number) || "") })).filter(x => x.n);
    if (!clean.length) return { number: null, carrier: null, packed: null, list: [] };
    if (clean.length === 1) return { number: clean[0].n, carrier: clean[0].c || null, packed: clean[0].n, list: clean };
    const packed = clean.map(x => x.c ? `${x.c}:${x.n}` : x.n).join("\n");
    return { number: packed, carrier: clean[0].c || null, packed, list: clean };
  }
  function labelOne(t) { return [t.c && t.c !== "Other" ? t.c : "", t.n].filter(Boolean).join(" "); }
  function label(list) { return (list || []).map(labelOne).join(", "); }
  function display(number, carrier) { return label(parse(number, carrier)); }
  function fromGroup(g) { return parse(g && g.tracking_number, g && g.tracking_carrier); }
  function fromPO(po) { return parse(po && (po.tracking || po.tracking_number), po && (po.carrier || po.tracking_carrier)); }
  function store(list) { const packed = pack(list); return { tracking: packed.packed, carrier: packed.carrier, number: packed.number, packed }; }
  function same(a, b) { const pa = pack(Array.isArray(a) ? a : parse(a)), pb = pack(Array.isArray(b) ? b : parse(b)); return String(pa.packed || "") === String(pb.packed || ""); }
  function linkedCount(groupPos, storePos) { return (groupPos || []).length + (storePos || []).length; }
  // One linked PO keeps the old two-way sync. Two or more stay independent so one PO never overwrites another.
  function syncsTogether(groupPos, storePos) { return linkedCount(groupPos, storePos) === 1; }
  function displayOrRaw(number, carrier) { const text = display(number, carrier); return text || String(number || ""); }

  function rowHtml(t, extra) {
    t = t || {};
    return `<div class="gbtrow" data-trkrow><select data-trkc aria-label="Carrier">${CARRIERS.map(([v, l]) => `<option value="${v}"${(t.c || "") === v ? " selected" : ""}>${l}</option>`).join("")}</select>
<input data-trkn value="${esc(t.n || "")}" placeholder="Tracking number" autocomplete="off" spellcheck="false" aria-label="Tracking number">${extra ? `<button type="button" class="gbtx" data-trkrm aria-label="Remove this tracking number">×</button>` : ""}</div>`;
  }
  function editorHtml(list) {
    const rows = (list && list.length) ? list : [{ c: "", n: "" }];
    return `<div class="gbtracks" data-trkedit>${rows.map((t, i) => rowHtml(t, i > 0)).join("")}<button type="button" class="btn ghost sm gbtadd" data-trkadd aria-label="Add another tracking number">+</button></div>`;
  }
  function read(root) {
    const box = root && (root.matches?.("[data-trkedit]") ? root : root.querySelector("[data-trkedit]")); if (!box) return [];
    return [...box.querySelectorAll("[data-trkrow]")].map(row => ({ c: row.querySelector("[data-trkc]")?.value || "", n: cleanNum(row.querySelector("[data-trkn]")?.value || "") })).filter(x => x.n);
  }
  function bind(root) {
    if (!root || root.dataset.trkbound) return; root.dataset.trkbound = "1";
    root.addEventListener("click", e => {
      const add = e.target.closest("[data-trkadd]");
      if (add) { const box = add.closest("[data-trkedit]"); if (!box) return; add.insertAdjacentHTML("beforebegin", rowHtml({ c: "", n: "" }, true)); box.querySelector("[data-trkrow]:last-of-type [data-trkn]")?.focus(); return; }
      const rm = e.target.closest("[data-trkrm]");
      if (rm) { const row = rm.closest("[data-trkrow]"), box = rm.closest("[data-trkedit]"); row?.remove(); if (box && !box.querySelector("[data-trkrm]")) { /* first row stays without × */ } }
    });
  }
  function linksHtml(list, opt = {}) {
    const rows = list || []; if (!rows.length) return "";
    const many = rows.length > 1, oneLabel = opt.label || "Tracking", via17 = opt.via === "17track";
    const href = t => via17 ? track17(t.n) : trackLink(t.n, t.c);
    const all = via17 && many ? `<a class="gtrk" href="${esc(track17All(rows))}" target="_blank" rel="noopener"><span>All boxes</span><b>Track all on 17Track</b><i aria-hidden="true">›</i></a>` : "";
    return `<div class="gtrks">${rows.map((t, i) => {
      const lab = many ? (opt.box ? `Box ${i + 1}` : `${oneLabel} ${i + 1}`) : oneLabel;
      return `<a class="gtrk" href="${esc(href(t))}" target="_blank" rel="noopener"><span>${esc(lab)}</span><b>${esc(t.c || "Track")} · ${esc(t.n)}</b><i aria-hidden="true">›</i></a>`;
    }).join("")}${all}</div>`;
  }
  function shareLines(list, track) {
    const fn = track || trackLink, rows = list || [];
    if (rows.length === 1) { const t = rows[0]; return `${t.c && t.c !== "Other" ? t.c + " " : ""}tracking: ${t.n}\n${fn(t.n, t.c)}`; }
    return rows.map((t, i) => `Box ${i + 1} · ${t.c && t.c !== "Other" ? t.c + " " : ""}tracking: ${t.n}\n${fn(t.n, t.c)}`).join("\n");
  }

  root.PPUTracks = { CARRIERS, parse, pack, label, display, displayOrRaw, fromGroup, fromPO, store, same, linkedCount, syncsTogether, valid, cleanNum, trackLink, track17, track17All, editorHtml, rowHtml, read, bind, linksHtml, shareLines };
})(typeof window !== "undefined" ? window : globalThis);
