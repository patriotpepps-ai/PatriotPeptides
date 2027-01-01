// Patriot Peptides USA · search data for the hand-made pages (Jan 1 2027, Jeff: "update my SEO, including all the new web pages and the partner program").
// Puts one schema.org block (what the page is, plus its breadcrumb) in each page's head, between markers. The FAQ block is read from the questions
// on the page itself, so it always matches what people see. build.mjs runs it on every publish; run alone: node tools/seo/main-data.mjs
// Files that are already right aren't touched, so the sitemap's "last changed" dates stay honest.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const SITE = "https://www.patriotpeptides-usa.com", BRAND = "Patriot Peptides USA";
// page -> [schema type, breadcrumb name]. The home page has its own block.
const PAGES = { "catalog.html": ["CollectionPage", "Collection"], "wholesale.html": ["CollectionPage", "Wholesale"], "partner-program.html": ["FAQPage", "Partner Program"], "kit.html": ["WebPage", "Build a Kit"], "testing.html": ["WebPage", "Testing"],
  "coa.html": ["WebPage", "COA Lookup"], "research-library.html": ["CollectionPage", "Research Notes"], "about.html": ["AboutPage", "About"], "faq.html": ["FAQPage", "FAQ"], "contact.html": ["ContactPage", "Contact"], "shipping.html": ["WebPage", "Shipping"],
  "returns.html": ["WebPage", "Returns"], "rewards.html": ["WebPage", "Researcher Rewards"], "bulk-request.html": ["WebPage", "Bulk Requests"], "install.html": ["WebPage", "Get the App"] };
const text = s => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").replace(/ ([.,;:?!])/g, "$1").trim();
export function mainData(root) {
  let n = 0;
  for (const [f, [type, name]] of Object.entries(PAGES)) {
    if (!existsSync(root + f)) continue;
    const src = readFileSync(root + f, "utf8"), url = `${SITE}/${f}`, pick = rx => text((src.match(rx) || [])[1]);
    const page = { "@type": type, "@id": url, url, name: pick(/<title>([^<]*)<\/title>/), description: pick(/<meta name="description" content="([^"]*)"/), inLanguage: "en-US", isPartOf: { "@type": "WebSite", "@id": `${SITE}/#site`, name: BRAND, url: `${SITE}/` }, publisher: { "@type": "Organization", "@id": `${SITE}/#org`, name: BRAND, url: `${SITE}/` } };
    if (type === "FAQPage") {
      page.mainEntity = [...src.matchAll(/<details[^>]*>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)].map(m => ({ "@type": "Question", name: text(m[1]), acceptedAnswer: { "@type": "Answer", text: text(m[2]) } })).filter(q => q.name && q.acceptedAnswer.text);
      if (!page.mainEntity.length) { page["@type"] = "WebPage"; delete page.mainEntity; }
    }
    const ld = { "@context": "https://schema.org", "@graph": [page, { "@type": "BreadcrumbList", itemListElement: [["Home", `${SITE}/`], [name, url]].map(([a, b], i) => ({ "@type": "ListItem", position: i + 1, name: a, item: b })) }] };
    const out = src.replace(/<!-- ppu-main -->[\s\S]*?<!-- \/ppu-main -->\n?/, "").replace(/<\/head>/, () => `<!-- ppu-main --><script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script><!-- /ppu-main -->\n</head>`);
    if (out !== src) { writeFileSync(root + f, out); n++; }
  }
  return n;
}
if (process.argv[1]?.endsWith("main-data.mjs")) console.log("pages updated:", mainData(new URL("../../", import.meta.url).pathname));
