self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET") return;
  if (u.hostname.endsWith("supabase.co")) return;                       // live data, never cached
  if (uorigin === locationorigin && ADMIN.test(u.p...