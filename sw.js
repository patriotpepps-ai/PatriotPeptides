/* Patriot Peptides USA service worker (v5: cache-first for own JS/CSS/images so repeat visits are instant; v4: pages always revalidate; v3: push alerts).
   Admin pages and every Supabase call always go straight to the network. */
const V = "ppu-v205";
const CORE = ["offline.html", "css/pst-bl.css?v=513", "css/patriot.css?v=101", "js/pst-core.js?v=574", "img/pst-emblem-96.webp", "img/pst-emblem-192.webp", "icons/icon-192.png", "icons/badge-96.png"];
const ADMIN = /\/(admin|admin-coa|inventory|products|promotions|reports|customers|discounts|manual-order|availability-requests|bulk-requests)\.html$/;
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("message", e => { if (e.data && e.data.type === "skip") self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET") return;
  if (u.hostname.endsWith("supabase.co")) return;                       // live data, never cached
  if (uorigin === locationorigin && ADMIN.test(u.p...