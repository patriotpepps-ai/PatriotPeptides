// Small pure helpers for ppu-order-intake, kept apart so they can be tested with node.
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

// Resend signs webhooks the Svix way: HMAC-SHA256 of "id.timestamp.body" with the base64 part of whsec_...
export async function signedOk(secret, headers, body, now = Date.now()) {
  const id = headers.get("svix-id") || "", ts = headers.get("svix-timestamp") || "", sig = headers.get("svix-signature") || "";
  if (!secret || !id || !/^\d+$/.test(ts) || !sig || Math.abs(now / 1000 - Number(ts)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", b64(secret.replace(/^whsec_/, "")), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const data = new TextEncoder().encode(`${id}.${ts}.${body}`);
  for (const part of sig.split(" ")) {
    const [v, s] = part.split(",");
    if (v !== "v1" || !s) continue;
    try { if (await crypto.subtle.verify("HMAC", key, b64(s), data)) return true; } catch { /* not base64: try the next one */ }
  }
  return false;
}

export function htmlToText(h) {
  return String(h || "").replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "").replace(/\r?\n/g, " ").replace(/<\/t[dh]>/gi, "  ").replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&times;/g, "×").replace(/&middot;/g, "·").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
export const addressOf = s => { const m = String(s || "").match(/<([^<>]+)>\s*$/); return (m ? m[1] : String(s || "")).trim().toLowerCase(); };

/* ---- reading the order ----
   Each line that names a product on the sender's price list becomes an item. Anything unsure is flagged instead of guessed:
   note = what the owner should check. Lines with a size or a count that match nothing go to unread. */
const rx = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const nameRx = name => {
  const parts = name.toLowerCase().replace(/([a-z])(\d)|(\d)([a-z])/g, (_, a, b, c, d) => a ? `${a} ${b}` : `${c} ${d}`).split(/[^a-z0-9]+/).filter(Boolean);
  return parts.length ? new RegExp(`(?<![a-z0-9])${parts.map(rx).join("[\\s\\-–+&/.()]*")}(?![a-z0-9])`, "i") : null;
};
const EXTRA = { "PP-BAC-W": ["bac w", "bac", "bacteriostatic"], "Retatrutide": ["reta"], "Tirzepatide": ["tirz"], "Thymosin Alpha-1": ["ta1", "thymosin alpha"], "MOTS-c": ["motsc"], "HCG": ["hcg"] };
const amt = s => { const m = String(s || "").toLowerCase().replace(/,(?=\d{3})/g, "").match(/^\s*(\d+(?:\.\d+)?)\s*(mg|mcg|ml|iu)?\s*$/); return m ? { n: Number(m[1]), u: m[2] || "" } : null; };
const SIZE = /(\d[\d,]*(?:\.\d+)?)\s*(mg|mcg|ml|iu)\b/i;

export function readOrder(text, prices) {
  const list = prices.map(p => {
    const short = p.name.replace(/\s*\([^)]*\)\s*$/, ""), ways = [...new Set([p.name, short, ...(EXTRA[p.name] || [])])].map(nameRx).filter(Boolean);
    return { p, ways, sku: /[a-z]/i.test(p.sku || "") && p.sku.length > 2 ? new RegExp(`(?<![a-z0-9-])${rx(p.sku)}(?![a-z0-9-])`, "i") : null };
  });
  const rows = [];
  for (const l of String(text || "").replace(/\r/g, "").split("\n")) {
    if (/^\s*(on .+wrote:|-{2,}\s*(original|forwarded) message)/i.test(l)) break; // older messages below a reply
    if (/^\s*>/.test(l) || !l.trim()) continue;
    rows.push(l.trim().replace(/\s+/g, " "));
  }
  const best = l => { // the longest product name on the line wins, so blends beat their parts
    const bySku = list.find(x => x.sku && x.sku.test(l)); let hit = null;
    for (const x of list) for (const w of x.ways) { const m = l.match(w); if (m && (!hit || m[0].length > hit.text.length)) hit = { name: x.p.name, text: m[0] }; }
    return bySku && (!hit || !hit.name.toLowerCase().includes(bySku.p.sku.toLowerCase())) ? { sku: bySku, name: bySku.p.name, text: l.match(bySku.sku)[0], also: hit?.text } : hit;
  };
  const items = [], unread = [];
  for (let i = 0; i < rows.length; i++) {
    let l = rows[i]; const hit = best(l);
    if (!hit) { if (SIZE.test(l) || /(^|\s)(x\s*\d+|\d+\s*x)(\s|$)|\bkits?\b/i.test(l)) unread.push(l.slice(0, 200)); continue; }
    // tables that arrive with one cell per line: Humanin / 10mg / 2
    for (let k = 0; k < 3 && rows[i + 1] && /^[$x×\d\s.,]+(mg|mcg|ml|iu|kits?)?$/i.test(rows[i + 1]); k++) l += "  " + rows[++i];
    const src = l.slice(0, 200);
    let rest = l.replace(hit.text, " ~ "); if (hit.also) rest = rest.replace(hit.also, " ");
    const second = !hit.sku && best(rest);
    const said = [...rest.matchAll(/\$\s*(\d[\d,]*(?:\.\d+)?)/g)].map(m => Number(m[1].replace(/,/g, "")));
    rest = rest.replace(/\$\s*\d[\d,]*(?:\.\d+)?/g, " ").replace(/\b(kit|box|pack)s?\s*of\s*\d+\b|\b10\s*(vials?|pk|pack)\b(\s*(\/|per)\s*(kit|box))?/gi, " ");
    const s = rest.match(SIZE), size = s && { n: Number(s[1].replace(/,/g, "")), u: s[2].toLowerCase() };
    if (s) rest = rest.replace(s[0], " ");
    let fit = hit.sku ? [hit.sku.p] : prices.filter(p => p.name === hit.name);
    if (size) fit = fit.filter(p => { const a = amt(p.amount); return a && a.n === size.n && (!a.u || a.u === size.u); });
    if (second && second.name !== hit.name || fit.length !== 1) { unread.push(src); continue; }
    const p = fit[0], notes = [];
    const vials = rest.match(/(\d+)\s*vials?\b/i);
    const q = rest.match(/(?:^|[^\w.])[x×]\s*(\d{1,4})(?![\w.])/i) || rest.match(/(?:^|[^\w.])(\d{1,4})\s*[x×](?!\w)/i) || rest.match(/\b(?:qty|quantity|count)\b\W*(\d{1,4})\b/i) || rest.match(/(\d{1,4})\s*(?:kits?|boxe?s?|ea|each)\b/i) || rest.match(/\bkits?\b\W*(\d{1,4})\b/i);
    const loose = rest.replace(/~/g, " ").match(/(?<![\w.#-])\d{1,4}(?![\w.%-])/g) || [];
    let qty = q ? Number(q[1]) : loose.length === 1 ? Number(loose[0]) : 0;
    if (vials) { qty = 0; notes.push(`He wrote ${vials[1]} vials`); }
    if (qty < 1) { qty = 1; if (!notes.length) notes.push("No quantity found"); }
    const price = Number(p.price);
    if (said.length && !said.some(v => v === price || Math.abs(v - price * qty) < 0.01)) notes.push(`He wrote $${said[0]}`);
    const pack = Number(p.pack || 1);
    items.push({ name: p.name, strength: [p.amount, pack > 1 ? `kit of ${pack}` : ""].filter(Boolean).join(" · "), sku: p.sku || null, qty, price, note: notes.join(". ") || null });
  }
  return { items: items.slice(0, 100), unread: unread.slice(0, 30) };
}
