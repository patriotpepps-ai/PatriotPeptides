// market-scrape: pulls live peptide prices, sale prices, stock, COA flags and promos
// from each vendor in public.market_vendors and writes public.market_products.
// Adapters: woo (WooCommerce Store API), shopify (products.json), html (Next.js catalogs / schema.org), pst (Patriot catalog).
// Triggered by pg_cron every 6 hours, or manually: POST /functions/v1/market-scrape {"vendor":"core"}
import { hookOk, serviceKey } from "../_shared/keys.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_SERVICE = serviceKey();
const db = createClient(SB_URL, SB_SERVICE);

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";

const SKIP = /capsule|caps\b|spray|cream|serum|nasal|oral|tablet|gummy|bacteriostatic|bac[- ]?w|\bwater\b|syringe|needle|swab|merch|shirt|hat\b|gift card|pen\b|misc|supplies|kit\b(?!.*mg)|sample|test kit|topical|liposomal|acetic acid|saline|buffered saline|vial caps?|vial case|\bcover\b|lemon bottle|reconstitution|sterile|alcohol|insulin|\bcase\b/i;
const CANON: [string, RegExp][] = [
  ["KLOW (BPC/TB/GHK/KPV)", /\bklow\b|pp-klw|\bklw\b|^(?=.*bpc)(?=.*tb)(?=.*ghk)(?=.*kpv)/i],
  ["GLOW (BPC/TB/GHK)", /\bglow\b|pp-glw|\bglw\b|^(?=.*bpc)(?=.*tb)(?=.*ghk)/i],
  ["BPC-157 + TB-500", /wolverine|pp-wlv|\bwlv\b|bpc-?157\s*(&|\+|\/|and)\s*tb|tb-?500\s*(&|\+|\/|and)\s*bpc/i],
  ["CJC-1295 + Ipamorelin", /ipam\w*\s*(\+|&|\/)\s*cjc|cjc[^a-z]*(\(.*\))?\s*(&|\+|\/|and|-)\s*ipa|mod grf.*(&|\+)\s*ipamorelin|cjc-ipa/i],
  ["Retatrutide + Cagrilintide", /glp-?3r?-?cag|reta\w*\s*(\+|&|\/)\s*cag/i],
  ["Retatrutide", /ezp-?3p|retatrut|pst-rrr|pp-3-rt|glp-?3\b|\bglp3\b|\b3-?rt\b|ion-?3r\b|mhc-?3 ?rt|\b3-?r\b|\br-\d{1,3}\b/i],
  ["Tirzepatide", /ezp-?2p|tirzepat|pst-tt|pp-2-tz|glp-?2\b|\bglp2\b|\b2-?tz\b|ion-?2t\b|mhc-?2 ?trz|\btrz\b|\b2-?t\b/i],
  ["Semaglutide", /ezp-?1p|glp-?1s|semaglut|\bglp-?1\b(?!.*(tirz|reta))|\b1-?sm\b|ion-?1s\b|mhc-?1 ?sm|\b1-?s\b/i],
  ["Cagrilintide", /cagrilint|pst-cag|pur-?cag|\bcagri\b|^cag\b/i],
  ["Survodutide", /survodut|pst-sur/i],
  ["Mazdutide", /mazdut/i],
  ["BPC-157", /bpc-?157|\bbpc\b/i],
  ["TB-500", /tb-?500|thymosin beta|thymosin b4|\btb-?4\b/i],
  ["GHK-Cu", /(?<!pal-)ghk-?cu|copper peptide/i],
  ["AHK-Cu", /ahk-?cu/i],
  ["Tesamorelin", /tesamorelin|pp-tesa\b|^tesa?\b/i],
  ["CJC-1295 (no DAC)", /cjc[- ]?1295.*(no|w\/o|without)[ -]?dac|mod ?grf ?1-29|cjc-no dac/i],
  ["CJC-1295 (DAC)", /cjc[- ]?1295.*dac/i],
  ["Ipamorelin", /ipamorelin|pp-ipa\b|^ipamo\b/i],
  ["Sermorelin", /sermorelin|pp-serm\b|^sermo\b/i],
  ["MOTS-c", /mots-?c|mts-c/i],
  ["NAD+", /\bnad\+?|nad-plus/i],
  ["SS-31", /ss-?31|elamipretide|§-?31/i],
  ["PT-141", /pt-?141|bremelanotide/i],
  ["Selank", /selank|pp-slnk/i],
  ["Semax", /semax|pp-smx/i],
  ["Epitalon", /epitalon|epithalon|pp-eptln/i],
  ["KPV", /\bkpv\b/i],
  ["Kisspeptin-10", /kisspeptin|pp-kiss|ksptn/i],
  ["5-Amino-1MQ", /amino-?1mq|5am-1mq/i],
  ["AOD-9604", /aod[- ]?9604|pp-aod\b/i],
  ["DSIP", /\bdsip\b/i],
  ["Thymosin Alpha-1", /thymosin alpha|\bta-?1\b|thymalfasin/i],
  ["IGF-1 LR3", /igf-?1?[ -]?lr-?3/i],
  ["IGF-1 DES", /igf-?1?[ -]?des/i],
  ["PEG-MGF", /peg[- ]?mgf/i],
  ["MGF", /\bmgf\b/i],
  ["Melanotan II", /melanotan[ -]?(2|ii)\b|mltn-2|\bmt-?2\b|\bmlt ?ii\b/i],
  ["Oxytocin", /oxytocin|oxtcn/i],
  ["SLU-PP-332", /slu-?(pp)?-?3[23]2/i],
  ["Follistatin", /follistatin|fst-?344|pp-fstn/i],
  ["Glutathione", /glutathione|pp-gluta/i],
  ["MK-677", /mk-?677|ibutamoren/i],
  ["VIP", /\bvip\b|vasoactive/i],
  ["LL-37", /ll-?37/i],
  ["Cerebrolysin", /cerebrolysin/i],
  ["HCG", /\bhcg\b/i],
  ["Pinealon", /pinealon/i],
  ["Cartalax", /cartalax/i],
  ["Thymalin", /thymalin/i],
  ["Thymagen", /thymagen/i],
  ["Cardiogen", /cardiogen/i],
  ["Crystagen", /crystagen/i],
  ["Testagen", /testagen/i],
  ["Prostamax", /prostamax/i],
  ["Vesugen", /vesugen/i],
  ["Vesilut", /vesilut/i],
  ["Pancragen", /pancragen/i],
  ["Bronchogen", /bronchogen/i],
  ["Ovagen", /ovagen/i],
  ["Cortagen", /cortagen/i],
  ["Livagen", /livagen/i],
  ["Chonluten", /chonluten/i],
  ["FOXO4-DRI", /fox[o0]4/i],
  ["Humanin", /humanin/i],
  ["PE-22-28", /pe-?22-?28/i],
  ["ARA-290", /ara-?290/i],
  ["Hexarelin", /hexarelin/i],
  ["GHRP-2", /ghrp-?2\b/i],
  ["GHRP-6", /ghrp-?6\b/i],
  ["Fragment 176-191", /frag(ment)?[ -]?176|hgh frag/i],
  ["Gonadorelin", /gonadorelin|\bgnrh\b/i],
  ["Dihexa", /dihexa/i],
  ["P21", /\bp-?21\b/i],
  ["Adamax", /adamax/i],
  ["Snap-8", /snap-?8/i],
  ["Matrixyl", /matrixyl|palmitoyl pentapeptide/i],
  ["Pal-GHK", /pal-?ghk/i],
  ["Melanotan I", /melanotan[ -]?(1|i)\b|\bmt-?1\b|\bmlt ?i\b|mltn-?i\b/i],
  ["AICAR", /aicar/i],
  ["Tesofensine", /tesofensine/i],
  ["B12", /\bb-?12\b/i],
  ["L-Carnitine", /carnitine/i],
  ["Lipo-C", /lipo-?c\b/i],
  ["HGH 191AA", /\bhgh\b|somatropin|191 ?aa|pst-g\d+k/i],
  ["Kisspeptin-10", /kisspeptin/i],
];
const BLENDS = new Set(["Retatrutide + Cagrilintide", "KLOW (BPC/TB/GHK/KPV)", "GLOW (BPC/TB/GHK)", "BPC-157 + TB-500", "CJC-1295 + Ipamorelin"]);
const IS_BLEND = /(&|\+| and |blend|stack|\/ ?[a-z])/i;
const EXTRA_IN_BLEND = /fragment|hexarelin|ghrp|tesamorelin.*(&|\+)|(&|\+).*tesamorelin|sermorelin.*(&|\+)|(&|\+).*sermorelin|kpv.*ghk(?!.*klow)/i;
const SMALL = new Set(["and","with","of","w"]);
function titleWord(w: string): string {
  return (/\d/.test(w) && w.length <= 8) || (w.length <= 4 && w === w.toUpperCase()) ? w.toUpperCase() : SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase();
}
function tidy(name: string): string | null {
  let n = decode(name);
  const par = n.match(/\(([^)]*[\/&+][^)]*)\)/); if (par) n = par[1];
  n = n.replace(/\(raw\)|\([^)]*\)|lyophili[sz]ed|research|\bpeptides?\b|\bvials?\b|\bpowder\b|\bblend\b|\bstack\b/gi, " ")
    .replace(/(\d+(?:\.\d+)?)\s*(mg|mcg|µg|iu|ml|g)\b/gi, " ").replace(/[–—|]+/g, " ").replace(/\s+/g, " ").trim().replace(/^[-–\s]+|[-–\s,]+$/g, "");
  if (!n || n.length < 2 || /^(sample|test|gift|bundle|kit)/i.test(n)) return null;
  n = n.replace(/nad\+/gi, "NAD⁺");
  const parts = n.split(/\s*(?:\/|&|\+|\bw\/|\band\b)\s*/i).map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1) {
    const out = parts.map((p) => { const c = canonSingle(p.replace(/NAD⁺/g, "NAD+")); return c ?? p.split(" ").filter(Boolean).map(titleWord).join(" ").replace(/NAD⁺/g, "NAD+"); }).filter((p) => p.length > 1 && !/^(buffered)$/i.test(p));
    if (out.length === 1) return out[0];
    if (out.length === 0) return null;
    return [...new Set(out)].join(" + ");
  }
  return n.split(" ").filter(Boolean).map(titleWord).join(" ").replace(/NAD⁺/g, "NAD+");
}
function canonSingle(part: string): string | null {
  for (const [c, re] of CANON) if (!BLENDS.has(c) && re.test(part)) return c;
  const ab: Record<string, string> = { tes: "Tesamorelin", ipam: "Ipamorelin", reta: "Retatrutide", tirz: "Tirzepatide", sema: "Semaglutide", tesa: "Tesamorelin", ipamo: "Ipamorelin", ipa: "Ipamorelin", sermo: "Sermorelin", cjc: "CJC-1295", tb: "TB-500", bpc: "BPC-157" };
  return ab[part.toLowerCase()] ?? null;
}
const NONPEP = /\b(rad-?1[45]0|lgd|mk-?2866|mk-?777|s-?23|\bs4\b|yk-?11|ac-?262|sr-?90(09|11)|gw-?0742|cardarine|ostarine|andarine|phenibut|noopept|aniracetam|nefiracetam|phenylpiracetam|piracetam|prl-?8-?53|idra-?21|nsi-?189|fladrafinil|modafinil|bromantane|5-?htp|alpha gpc|kanna|methylene blue|evodiamine|agomelatine|galantamine|magnesium|turkesterone|enclomiphene|arimistane|tadalafil|msm|ornithine|arginine|leucine|cleanse|her desire|dmaa|\bpea\b|uridine|c60|fullerene|tropisetron|emoxypine|6-?oxo|laxogenin|cdp|choline|9-?me-?bc|isrib|seltorexant|tak-?653|bpap|gs-?441524|itpp|ptd-?dbm|thyroidget|dada|amp citrate|adenosine|tabs?\b|liquid|\boil\b|solution|\+ ?ml\b|recombinant)/i;
function canonOrTidy(name: string): string | null {
  if (SKIP.test(name)) return null;
  const c = canon(name); if (c) return c;
  if (NONPEP.test(name)) return null;
  const t = tidy(name);
  if (!t || t.length < 3 || /^[^a-z0-9]+$/i.test(t) || /^pp-|^pur-|^ezp-|^ion-|^mhc-/i.test(t)) return null;
  return t;
}
function canon(name: string): string | null {
  const n = name.replace(/&#8211;|&#038;|&amp;/g, " ").trim();
  if (SKIP.test(n)) return null;
  for (const [c, re] of CANON) if (re.test(n)) {
    if (BLENDS.has(c)) { if (c === "CJC-1295 + Ipamorelin" && EXTRA_IN_BLEND.test(n)) return null; return c; }
    if (IS_BLEND.test(n.replace(/w\/o|n\/a/gi, "").replace(/nad\+/gi, "nad")) && !/no dac/i.test(n)) return null;
    return c;
  }
  return null;
}
const PACK = /(\b[2-9]|\b1\d)\s*(x|vials?|pack|pk|count|ct)\b|\bpack of\b|\bbundle\b|\bkit\b|10-vial|box of/i;
function okRow(r: Row, extra = ""): boolean {
  if (r.price == null || r.price <= 0) return false;
  if (PACK.test(r.raw_name + " " + extra)) return false;
  if (SKIP.test(extra)) return false;
  if (!r.size_unit) return false;
  if (r.size_unit === "ml") return false;
  if (r.size_unit === "mcg" && r.peptide !== "IGF-1 LR3") return false;
  return true;
}
function parseSize(s: string) {
  const m = (s || "").replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(mg|mcg|µg|iu|ml)\b/i);
  if (!m) return { size_label: null as string | null, size_value: null as number | null, size_unit: null as string | null };
  const unit = m[2].toLowerCase().replace("µg", "mcg");
  return { size_label: `${m[1]}${unit}`, size_value: Number(m[1]), size_unit: unit };
}
const decode = (s: string) => (s || "").replace(/&#8211;/g, "–").replace(/&#038;|&amp;/g, "&").replace(/&#8217;/g, "'").replace(/<[^>]+>/g, "").trim();
const slug = (s: string) => s.toLowerCase().replace(/\+/g, "-plus").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

type Row = {
  peptide: string; raw_name: string; size_label: string | null; size_value: number | null; size_unit: string | null;
  price: number | null; regular_price: number | null; on_sale: boolean; in_stock: boolean;
  coa_available: boolean | null; coa_url: string | null; url: string | null; image_url?: string | null;
};

async function getJSON(url: string, headers: Record<string, string> = {}) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json, text/plain, */*", "Accept-Language": "en-US,en;q=0.9", ...headers } });
  if (!r.ok) throw new Error(`${r.status} ${url.split("?")[0]}`);
  const ct = r.headers.get("content-type") || "";
  if (!ct.includes("json")) throw new Error(`non-json ${url.split("?")[0]}`);
  return r.json();
}

async function scrapeWoo(base: string): Promise<Row[]> {
  const rows: Row[] = [];
  const parents = new Map<number, any>();
  for (let page = 1; page <= 6; page++) {
    const list = await getJSON(`${base}/wp-json/wc/store/v1/products?per_page=100&page=${page}`);
    if (!Array.isArray(list) || !list.length) break;
    for (const p of list) {
      const name = decode(p.name);
      const pep = canonOrTidy(name);
      if (!pep) continue;
      if (p.type === "variable" && p.variations?.length) { parents.set(p.id, p); continue; }
      let sz = parseSize(name);
      if (!sz.size_label) {
        const extra = [(p.attributes || []).map((x: any) => (x.terms || []).map((t: any) => t.name).join(" ")).join(" "), p.sku, decode(p.short_description || ""), decode(p.description || "").slice(0, 400)].join(" ");
        sz = parseSize(extra);
      }
      const price = p.prices?.price ? Number(p.prices.price) / 10 ** (p.prices.currency_minor_unit ?? 2) : null;
      const reg = p.prices?.regular_price ? Number(p.prices.regular_price) / 10 ** (p.prices.currency_minor_unit ?? 2) : null;
      const r: Row = { peptide: pep, raw_name: name, ...sz, price, regular_price: reg, on_sale: !!p.on_sale || (reg != null && price != null && price < reg),
        in_stock: !!p.is_in_stock, coa_available: null, coa_url: null, url: p.permalink };
      if (okRow(r)) rows.push(r);
    }
    if (list.length < 100) break;
  }
  if (parents.size) {
    for (let page = 1; page <= 8; page++) {
      let list: any[] = [];
      try { list = await getJSON(`${base}/wp-json/wc/store/v1/products?type=variation&per_page=100&page=${page}`); } catch { break; }
      if (!Array.isArray(list) || !list.length) break;
      for (const v of list) {
        const parent = parents.get(v.parent);
        if (!parent) continue;
        const pname = decode(parent.name);
        const vname = decode(v.name) + " " + (v.variation || "") + " " + (v.attributes || []).map((a: any) => a.value).join(" ");
        const sz = parseSize(vname).size_label ? parseSize(vname) : parseSize(pname);
        const mu = v.prices?.currency_minor_unit ?? 2;
        const price = v.prices?.price ? Number(v.prices.price) / 10 ** mu : null;
        const reg = v.prices?.regular_price ? Number(v.prices.regular_price) / 10 ** mu : null;
        const r: Row = { peptide: canonOrTidy(pname)!, raw_name: pname, ...sz, price, regular_price: reg, on_sale: reg != null && price != null && price < reg,
          in_stock: v.is_in_stock !== false, coa_available: null, coa_url: null, url: v.permalink || parent.permalink };
        parent.__done = true;
        if (okRow(r, vname)) rows.push(r);
      }
      if (list.length < 100) break;
    }
    for (const p of parents.values()) {
      if (p.__done) continue;
      const name = decode(p.name); const mu = p.prices?.currency_minor_unit ?? 2;
      const min = p.prices?.price_range?.min_amount ?? p.prices?.price;
      const r: Row = { peptide: canonOrTidy(name)!, raw_name: name, ...parseSize(name), price: min ? Number(min) / 10 ** mu : null, regular_price: null,
        on_sale: !!p.on_sale, in_stock: !!p.is_in_stock, coa_available: null, coa_url: null, url: p.permalink };
      if (okRow(r)) rows.push(r);
    }
  }
  return rows;
}

async function scrapeShopify(base: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let page = 1; page <= 4; page++) {
    const j = await getJSON(`${base}/products.json?limit=250&page=${page}`);
    const list = j.products || [];
    if (!list.length) break;
    for (const p of list) {
      const name = decode(p.title);
      const pep = canonOrTidy(name);
      if (!pep) continue;
      for (const v of p.variants || []) {
        const sz = parseSize(v.title).size_label ? parseSize(v.title) : parseSize(name);
        const price = v.price != null ? Number(v.price) : null;
        const reg = v.compare_at_price ? Number(v.compare_at_price) : null;
        const r: Row = { peptide: pep, raw_name: name, ...sz, price, regular_price: reg, on_sale: reg != null && price != null && price < reg,
          in_stock: v.available !== false, coa_available: null, coa_url: null, url: `${base}/products/${p.handle}` };
        if (okRow(r, v.title)) rows.push(r);
      }
    }
    if (list.length < 250) break;
  }
  return rows;
}

async function getText(url: string): Promise<string> {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "en-US,en;q=0.9" } });
  if (!r.ok) throw new Error(`${r.status} ${url.split("?")[0]}`);
  return await r.text();
}
function balancedArray(s: string, start: number): string | null {
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === "[") depth++;
    else if (ch === "]") { depth--; if (depth === 0) return s.slice(start, i + 1); }
  }
  return null;
}
function ldBlocks(t: string): any[] {
  const out: any[] = [];
  for (const m of t.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { const j = JSON.parse(m[1]); (Array.isArray(j) ? j : (j["@graph"] || [j])).forEach((x: any) => out.push(x)); } catch { /* ignore */ }
  }
  return out;
}
async function scrapeHtml(base: string): Promise<Row[]> {
  const rows: Row[] = [];
  let shop = "";
  for (const path of ["/shop", "/products", "/collections/all", "/"]) { try { shop = await getText(base + path); if (shop.length > 5000) break; } catch { /* next */ } }
  if (!shop) throw new Error("no shop page");
  const u = shop.replace(/\\"/g, '"');
  const pi = u.indexOf('"products":[{');
  if (pi >= 0) {
    const arr = balancedArray(u, pi + 11);
    try {
      const list = arr ? JSON.parse(arr) : [];
      const pref = /href="\/p\//.test(shop) ? "/p/" : /href="\/product\//.test(shop) ? "/product/" : "/products/";
      for (const p of list) {
        const name = decode(p.name || ""); const pep = canonOrTidy(name); if (!pep) continue;
        for (const v of (p.variants || [])) {
          const sz = parseSize(v.strength || v.name || name);
          const price = Number(v.salePrice ?? v.price ?? v.basePrice);
          const reg = v.compareAtPrice ? Number(v.compareAtPrice) : (v.salePrice && v.basePrice ? Number(v.basePrice) : null);
          const r: Row = { peptide: pep, raw_name: name, ...sz, price, regular_price: reg, on_sale: reg != null && price < reg,
            in_stock: !v.forcedOutOfStock && (p.inStock !== false) && (v.inventoryCount == null || v.inventoryCount > 0 || v.allowBackorders),
            coa_available: v.currentLotNumber ? true : null, coa_url: null, url: base + pref + (p.slug || "") };
          if (okRow(r, v.strength || "")) rows.push(r);
        }
      }
      if (rows.length) return rows;
    } catch { /* fall through */ }
  }
  const urls = new Set<string>();
  ldBlocks(shop).forEach((b) => (b.itemListElement || []).forEach((it: any) => { const x = it.url || it.item?.url || (typeof it.item === "string" ? it.item : null); if (x && /\/(p|product|products)\//.test(x)) urls.add(x); }));
  for (const m of shop.matchAll(/href="(\/(?:p|product|products)\/[a-z0-9\-_%]+)"/gi)) urls.add(base + m[1]);
  const list = [...urls].slice(0, 140);
  for (let i = 0; i < list.length; i += 8) {
    await Promise.all(list.slice(i, i + 8).map(async (url) => {
      try {
        const t = await getText(url);
        for (const b of ldBlocks(t)) {
          if (!/Product/.test(String(b["@type"]))) continue;
          const pname = decode(b.name || "");
          const offers = Array.isArray(b.offers) ? b.offers : b.offers?.offers || (b.offers ? [b.offers] : []);
          for (const o of offers) {
            const oname = decode(o.name || pname);
            const pep = canonOrTidy(pname) || canonOrTidy(oname); if (!pep) continue;
            const sz = parseSize(oname).size_label ? parseSize(oname) : parseSize(`${o.sku || ""} ${pname}`);
            const price = Number(o.price ?? o.lowPrice);
            const r: Row = { peptide: pep, raw_name: pname, ...sz, price, regular_price: null, on_sale: false,
              in_stock: !/OutOfStock|SoldOut|Discontinued/i.test(String(o.availability || "")), coa_available: null, coa_url: null, url: o.url || b.url || url };
            if (okRow(r, oname)) rows.push(r);
          }
        }
      } catch { /* skip page */ }
    }));
  }
  if (!rows.length) throw new Error("no product data found on pages");
  return rows;
}

async function scrapePst(v: any): Promise<{ rows: Row[]; promos: { title: string; body: string }[] }> {
  const cfg = v.config || {};
  const self = cfg.supabase === "self";
  const url = self ? SB_URL : cfg.supabase;
  const key = self ? SB_SERVICE : cfg.key;
  const h: Record<string, string> = { apikey: key };
  if (String(key).startsWith("eyJ")) h.Authorization = `Bearer ${key}`;
  const read = async (table: string) => {
    if (self) { const { data, error } = await db.from(table).select("*"); if (error) throw new Error(error.message); return data || []; }
    return await getJSON(`${url}/rest/v1/${table}?select=*`, h);
  };
  const list: any[] = await read(cfg.table);
  let coas: any[] = [];
  try { coas = await read("coa_records"); } catch { /* optional */ }
  const pub = coas.filter((c) => c.is_published !== false);
  const coaKeys = new Set(pub.map((c) => String(c.product_key || "").toUpperCase()).filter(Boolean));
  const coaNames = new Set(pub.map((c) => `${canon(c.peptide_name || "")}|${parseSize(c.strength || "").size_label}`));
  const rows: Row[] = [];
  for (const p of list) {
    if (p.is_active === false || p.admin_only === "true" || p.admin_only === true || p.merch_color || p.merch_size) continue;
    const name = decode(p.display_name || p.name || "");
    const pep = canon(name) || canon(`${p.series || ""} ${p.label_line_1 || ""}`) || canonOrTidy(name);
    if (!pep) continue;
    const sz = parseSize(p.strength || name);
    const sale = p.sale_enabled && p.sale_price != null && Number(p.sale_price) > 0;
    const price = sale ? Number(p.sale_price) : (p.price != null ? Number(p.price) : null);
    const inv = p.current_inventory;
    const hasCoa = !!p.coa_url || !!p.coa_file || coaKeys.has(String(p.product_key || "").toUpperCase()) || coaNames.has(`${pep}|${sz.size_label}`);
    rows.push({ peptide: pep, raw_name: name, ...sz, price, regular_price: sale ? Number(p.price) : null, on_sale: !!sale,
      in_stock: inv == null ? !p.coming_soon : inv > 0, coa_available: hasCoa, coa_url: p.coa_url || null,
      url: `${v.url}/${cfg.slugPrefix || ""}${slug(name)}.html`, image_url: p.bottle_url || p.photo_url || null });
  }
  let promos: { title: string; body: string }[] = [];
  try {
    const pr: any[] = await read("site_promotions");
    const now = Date.now();
    promos = pr.filter((x) => x.is_active !== false && (!x.ends_at || Date.parse(x.ends_at) > now) && (!x.starts_at || Date.parse(x.starts_at) <= now))
      .map((x) => ({ title: decode(x.title || ""), body: decode(x.body || "") }));
  } catch { /* optional */ }
  return { rows, promos };
}

async function scrapeVendor(v: any) {
  let rows: Row[] = []; let promos: { title: string; body: string }[] = []; let platform = v.platform;
  if (platform === "pst") ({ rows, promos } = await scrapePst(v));
  else if (platform === "woo") rows = await scrapeWoo(v.url);
  else if (platform === "shopify") rows = await scrapeShopify(v.url);
  else if (platform === "html") rows = await scrapeHtml(v.url);
  else {
    const errs: string[] = [];
    for (const [name, fn] of [["woo", scrapeWoo], ["shopify", scrapeShopify], ["html", scrapeHtml]] as const) {
      try { rows = await fn(v.url); platform = name; if (rows.length) break; } catch (e) { errs.push(`${name}: ${(e as Error).message}`); }
    }
    if (!rows.length) throw new Error(errs.join(" | ") || "no products found");
  }
  const map = new Map<string, Row>();
  for (const r of rows) {
    if (r.price == null || r.price <= 0 || !r.size_label) continue;
    const k = `${r.raw_name}|${r.size_label}`;
    const prev = map.get(k);
    if (!prev || (r.price ?? 1e9) < (prev.price ?? 1e9)) map.set(k, r);
  }
  const clean = [...map.values()];
  const now = new Date().toISOString();
  const { data: prev } = await db.from("market_products").select("peptide,size_label,price,on_sale,in_stock").eq("vendor_id", v.id);
  if (prev && prev.length) {
    const pm = new Map(prev.map((p: any) => [`${p.peptide}|${p.size_label}`, p]));
    const alerts: any[] = [];
    for (const r of clean) {
      const p: any = pm.get(`${r.peptide}|${r.size_label}`);
      const base = { vendor_id: v.id, peptide: r.peptide, size_label: r.size_label, new_price: r.price, url: r.url };
      if (!p) { alerts.push({ ...base, kind: "new", old_price: null }); continue; }
      if (r.on_sale && !p.on_sale) alerts.push({ ...base, kind: "sale", old_price: r.regular_price ?? p.price });
      else if (p.price && r.price && r.price <= Number(p.price) * 0.95) alerts.push({ ...base, kind: "drop", old_price: p.price });
      if (r.in_stock && p.in_stock === false) alerts.push({ ...base, kind: "restock", old_price: p.price });
    }
    if (alerts.length && alerts.length < 400) await db.from("market_alerts").insert(alerts);
  }
  await db.from("market_products").delete().eq("vendor_id", v.id);
  if (clean.length) {
    const ins = await db.from("market_products").insert(clean.map((r) => ({ ...r, vendor_id: v.id, scraped_at: now })));
    if (ins.error) throw new Error(ins.error.message);
    await db.from("market_price_history").upsert(
      clean.map((r) => ({ vendor_id: v.id, peptide: r.peptide, size_label: r.size_label, price: r.price })),
      { onConflict: "vendor_id,peptide,size_label,captured_on", ignoreDuplicates: true });
  }
  await db.from("market_promos").delete().eq("vendor_id", v.id);
  if (promos.length) await db.from("market_promos").insert(promos.map((p) => ({ ...p, vendor_id: v.id })));
  await db.from("market_vendors").update({ last_scraped_at: now, last_status: `ok (${platform})`, last_count: clean.length,
    platform: v.platform === "auto" ? platform : v.platform }).eq("id", v.id);
  return { id: v.id, ok: true, platform, count: clean.length };
}

Deno.serve(async (req) => {
  if (!(await hookOk(req))) return new Response("Not allowed.", { status: 401 }); // x-hook-key, sent by the database
  let only: string | null = null;
  try { const b = await req.json(); only = b?.vendor ?? null; } catch { /* no body */ }
  let q = db.from("market_vendors").select("*").eq("active", true);
  if (only) q = q.eq("id", only);
  const { data: vendors, error } = await q;
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  const results = await Promise.all((vendors || []).map(async (v) => {
    try { return await scrapeVendor(v); }
    catch (e) {
      const msg = String((e as Error).message || e).slice(0, 200);
      await db.from("market_vendors").update({ last_status: `error: ${msg}`, last_scraped_at: new Date().toISOString() }).eq("id", v.id);
      return { id: v.id, ok: false, error: msg };
    }
  }));
  return new Response(JSON.stringify({ ran_at: new Date().toISOString(), results }), { headers: { "Content-Type": "application/json" } });
});
