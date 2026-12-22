// The reader's pass: a signed cookie naming the books they own (bs_pass), plus the call to the
// bookstream-purchases edge function that knows who bought what. Ported from api/_pass.js to Web Crypto.
// Env: PASS_SECRET (signs the cookie), PASS_KEY and PURCHASES_URL (edge function), STORE_ENV (unset = local run).
import catalog from "../catalog.json";
import renamed from "../renamed.json";
import rightsData from "../rights.json";

const YEAR = 365 * 24 * 3600;
const enc = new TextEncoder();
const PASS = /(?:^|;\s*)bs_pass=([A-Za-z0-9_-]+)\.([0-9a-f]{64})/;

export const b64url = (s) => btoa(String.fromCharCode(...enc.encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const key = (secret, use) => crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [use]);

export async function sign(body, secret) {
  return hex(await crypto.subtle.sign("HMAC", await key(secret || "", "sign"), enc.encode(body)));
}

// Books on this device's pass, only if its signature checks out (constant-time, via subtle.verify).
export async function heldSlugs(request, env) {
  const m = (request.headers.get("cookie") || "").match(PASS);
  if (!m || !env.PASS_SECRET) return [];
  const sig = new Uint8Array(m[2].match(/../g).map((h) => parseInt(h, 16)));
  if (!(await crypto.subtle.verify("HMAC", await key(env.PASS_SECRET, "verify"), sig, enc.encode(m[1])))) return [];
  try { const s = JSON.parse(unb64url(m[1])).s; return Array.isArray(s) ? s.filter((x) => typeof x === "string") : []; }
  catch (e) { return []; }
}

// A new pass adds to the books already on this device's pass, never replaces them.
// Framed store pages (the Bookstream connector in Claude) say so with x-bs-framed: 1, or framed=1 on a link. A Lax cookie
// can't be set or sent in a cross-site frame, so there the pass is a partitioned cookie (CHIPS): SameSite=None and
// Partitioned, kept only for bookstream.global inside that top-level site. Unframed, nothing changes.
export const framed = (request) => request.headers.get("x-bs-framed") === "1" || new URL(request.url).searchParams.get("framed") === "1";

export async function passCookies(slugs, request, env) {
  slugs = [...new Set([...(await heldSlugs(request, env)), ...slugs])];
  const body = b64url(JSON.stringify({ s: slugs, t: Math.floor(Date.now() / 1000) }));
  const site = framed(request) ? "SameSite=None; Partitioned" : "SameSite=Lax";
  return [
    `bs_pass=${body}.${await sign(body, env.PASS_SECRET)}; Path=/; Max-Age=${YEAR}; HttpOnly; Secure; ${site}`,
    // Readable by the store pages, only to show "Purchased" instead of "Buy". It unlocks nothing.
    `bs_owned=${encodeURIComponent(slugs.join(","))}; Path=/; Max-Age=${YEAR}; Secure; ${site}`,
  ];
}

export async function lookup(body, env) {
  const r = await fetch(env.PURCHASES_URL + "/pass", {
    method: "POST",
    headers: { "content-type": "application/json", "x-pass-key": env.PASS_KEY || "" },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

// ---------- territorial rights (see rights.json and gate.js) ----------
// The request's country is Cloudflare's IP lookup (request.cf.country, which replaces Vercel's x-vercel-ip-country).
// Cloudflare says "XX" when it doesn't know: treated as unknown, which refuses on a deployed store (fail closed).
export const ipCountry = (request) => {
  const c = String((request.cf && request.cf.country) || "").toUpperCase();
  return c === "XX" ? "" : c;
};
export const deployed = (env) => !!env.STORE_ENV;

export const book = (slug) => catalog.books.find((b) => b.slug === slug) || (renamed.books[slug] && catalog.books.find((b) => b.slug === renamed.books[slug].to)) || null;
export function allowedIn(slug, country, missingOk) {
  const b = book(slug);
  if (!b || !b.rights) return true;
  if (!country) return !!missingOk;
  return (rightsData.rights[b.rights] || []).includes(country.toUpperCase());
}
// Can this request buy the book? Local runs (no STORE_ENV) can.
export const canSellHere = (request, env, slug) => allowedIn(slug, ipCountry(request), !deployed(env));
// Of what the edge function says the reader owns, which may go on this device's pass?
// data.purchases: [{ slug, country }] (billing country per purchase); older replies have slugs only.
export function deliverable(request, env, data) {
  const billing = new Map();
  for (const p of data.purchases || []) if (p && typeof p.slug === "string") billing.set(p.slug, [...(billing.get(p.slug) || []), p.country || ""]);
  const ok = [], held = [];
  for (const slug of data.slugs || []) {
    const billed = (billing.get(slug) || [""]).some((c) => allowedIn(slug, c, false));
    (canSellHere(request, env, slug) && billed ? ok : held).push(slug);
  }
  return { ok, held };
}

export const paid = (slug) => catalog.books.find((b) => b.slug === slug && b.price > 0) || null;
