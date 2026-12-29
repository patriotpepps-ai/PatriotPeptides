// pf-push: sends PepFinder web-push notifications for sales, price drops, restocks and store-wide promos
// (e.g. Buy 2 Get 1 Free) that touch items in each subscriber's protocol. Runs after every scrape (pg_cron).
import { hookOk, serviceKey } from "../_shared/keys.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey());
const slugOf = (s: string) => s.toLowerCase().replace(/\+/g, "plus").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const money = (n: number) => "$" + (Math.round(n * 100) / 100).toFixed(n % 1 ? 2 : 0);

Deno.serve(async (req) => {
  if (!(await hookOk(req))) return new Response("Not allowed.", { status: 401 }); // x-hook-key, sent by the database
  const { data: sec } = await db.from("pf_secrets").select("k,v");
  const S: Record<string, string> = Object.fromEntries((sec || []).map((r: any) => [r.k, r.v]));
  webpush.setVapidDetails("mailto:alerts@pepfinder.app", S.vapid_public, S.vapid_private);

  const { data: st } = await db.from("pf_push_state").select("last_alert_id").eq("id", 1).single();
  const last = Number(st?.last_alert_id || 0);
  const { data: alerts } = await db.from("market_alerts").select("id,vendor_id,peptide,size_label,kind,old_price,new_price,note")
    .gt("id", last).in("kind", ["sale", "drop", "restock", "promo"]).order("id").limit(2000);
  if (!alerts || !alerts.length) return new Response(JSON.stringify({ sent: 0, alerts: 0 }));
  const maxId = Math.max(...alerts.map((a: any) => Number(a.id)));
  const { data: vendors } = await db.from("market_vendors").select("id,name,active");
  const V: Record<string, any> = Object.fromEntries((vendors || []).map((v: any) => [v.id, v]));
  const live = alerts.filter((a: any) => V[a.vendor_id]?.active);

  // For store-wide promos, find which peptides each promo seller carries.
  const promoVendors = [...new Set(live.filter((a: any) => a.kind === "promo").map((a: any) => a.vendor_id))];
  const carries: Record<string, Set<string>> = {};
  if (promoVendors.length) {
    const { data: prods } = await db.from("market_products").select("vendor_id,peptide").in("vendor_id", promoVendors);
    for (const p of prods || []) (carries[p.vendor_id] ??= new Set()).add(p.peptide);
  }

  const { data: subs } = await db.from("pf_subscriptions").select("endpoint,p256dh,auth,protocol");
  let sent = 0, removed = 0;
  for (const s of subs || []) {
    const prot = new Set((s.protocol || []) as string[]);
    const promos = live.filter((a: any) => a.kind === "promo" && [...prot].some(p => carries[a.vendor_id]?.has(p)));
    const mine = live.filter((a: any) => a.kind !== "promo" && prot.has(a.peptide));
    if (!mine.length && !promos.length) continue;
    let payload: string;
    if (promos.length) {
      const p = promos[0];
      const onProto = [...prot].filter(x => carries[p.vendor_id]?.has(x));
      payload = JSON.stringify({
        title: `${V[p.vendor_id]?.name || p.vendor_id}: ${p.note}`,
        body: `Applies to ${onProto.slice(0, 3).join(", ")}${onProto.length > 3 ? ` and ${onProto.length - 3} more` : ""} on your protocol.` + (mine.length + promos.length > 1 ? ` (+${mine.length + promos.length - 1} more deals)` : ""),
        url: `/#s-${p.vendor_id}`, tag: "pf-deals",
      });
    } else {
      mine.sort((a: any, b: any) => (Number(b.old_price || b.new_price) - Number(b.new_price)) - (Number(a.old_price || a.new_price) - Number(a.new_price)));
      const top = mine[0];
      const verb = top.kind === "restock" ? "back in stock" : top.kind === "sale" ? "on sale" : "price drop";
      const priceTxt = top.old_price && Number(top.old_price) > Number(top.new_price) ? `${money(Number(top.old_price))} → ${money(Number(top.new_price))}` : money(Number(top.new_price));
      payload = JSON.stringify({
        title: mine.length > 1 ? `${mine.length} deals on your protocol` : `${top.peptide} ${top.size_label} ${verb}`,
        body: `${top.peptide} ${top.size_label}: ${priceTxt} at ${V[top.vendor_id]?.name || top.vendor_id}` + (mine.length > 1 ? ` (+${mine.length - 1} more)` : ""),
        url: mine.length > 1 ? "/#alerts" : `/#p-${slugOf(top.peptide)}`, tag: "pf-deals",
      });
    }
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400 });
      sent++;
      await db.from("pf_subscriptions").update({ last_ok: new Date().toISOString() }).eq("endpoint", s.endpoint);
    } catch (e: any) {
      if (e?.statusCode === 404 || e?.statusCode === 410) { await db.from("pf_subscriptions").delete().eq("endpoint", s.endpoint); removed++; }
    }
  }
  await db.from("pf_push_state").update({ last_alert_id: maxId }).eq("id", 1);
  return new Response(JSON.stringify({ alerts: live.length, sent, removed }), { headers: { "Content-Type": "application/json" } });
});
