/**
 * Login cookie and password hashing. The cookie is "<user id>.<HMAC of the id>", keyed by
 * AUTH_SECRET, so it can be checked without the database (also in proxy.ts).
 */
export const COOKIE = "td_session";

async function hmac(text: string): Promise<string> {
  const secret = process.env.AUTH_SECRET || "dev-secret";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sessionToken(userId: number): Promise<string> {
  return `${userId}.${await hmac(`v2:user:${userId}`)}`;
}

/** The user id in a valid cookie, else null. */
export async function readSessionToken(token: string): Promise<number | null> {
  const m = /^(\d{1,9})\.([0-9a-f]{64})$/.exec(token);
  if (!m) return null;
  const id = Number(m[1]);
  return safeEqual(m[2], await hmac(`v2:user:${id}`)) ? id : null;
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
