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
