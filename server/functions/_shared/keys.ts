// Keys the server functions use (Dec 2026).
// serviceKey(): the secret key named "site_key" (Supabase > API Keys) once it exists, otherwise the project's default one,
//               so the default can be replaced without downtime. New name later: change SITE_KEY_NAME.
// linkKey():    signs unsubscribe and skip links. It is its own secret (pst_app_secrets.link_key), so changing the
//               service key never breaks links in emails that were already sent.
const SITE_KEY_NAME = "site_key";

export function pickServiceKey(named: string | undefined, fallback: string | undefined): string {
  try {
    const k = JSON.parse(named || "{}")?.[SITE_KEY_NAME];
    if (typeof k === "string" && k) return k;
  } catch { /* not JSON: use the fallback */ }
  return fallback || "";
}
export const serviceKey = () => pickServiceKey(Deno.env.get("SUPABASE_SECRET_KEYS"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));

let cached = "";
export async function linkKey(): Promise<string> {
  if (cached) return cached;
  const k = serviceKey();
  const r = await fetch(`${Deno.env.get("SUPABASE_URL") || ""}/rest/v1/pst_app_secrets?select=value&key=eq.link_key`, { headers: { apikey: k, Authorization: `Bearer ${k}` } });
  const rows = await r.json().catch(() => null);
  const v = r.ok && Array.isArray(rows) ? String(rows[0]?.value || "") : "";
  if (!v) throw new Error("Email link key is missing.");
  return cached = v;
}

// True when the request carries the database's own key (pst_app_secrets.hook_key) in x-hook-key.
export async function hookOk(req: Request): Promise<boolean> {
  const sent = req.headers.get("x-hook-key") || "";
  if (!sent) return false;
  const k = serviceKey();
  const r = await fetch(`${Deno.env.get("SUPABASE_URL") || ""}/rest/v1/pst_app_secrets?select=value&key=eq.hook_key`, { headers: { apikey: k, Authorization: `Bearer ${k}` } });
  const rows = await r.json().catch(() => null);
  const want = r.ok && Array.isArray(rows) ? String(rows[0]?.value || "") : "";
  return !!want && sent === want;
}
