// Pay with Lightning (Stage 1 of the Lightning plan): money comes in through the Strike API, priced in sats (lightningSats).
//   POST /api/lightning            book=<slug>[&email=][&ref=]  -> { token, invoice, qr, sats, usd (current value, or null), expires }
//   GET  /api/lightning?t=<token>                               -> { state: "waiting" | "paid" | "error", slug }
//        Once paid, the purchase is recorded in Supabase (same purchases table as Stripe) and this device gets its pass.
//   GET  /api/lightning?t=<token>&go=1                           -> the claim link: same check, then 303 to the book page.
//   GET  /api/lightning?on=1                                     -> { on } so the store shows the button only when it works.
// The token holds the receive request id, the book, the email and the share code, sealed with PASS_SECRET, so nothing
// is stored until payment and nobody can swap the book. It is also the buyer's receipt: whoever holds it can open that one book.
// Env: STRIKE_API_KEY (secret; scopes partner.receive-request.create and partner.receive-request.read),
//      PASS_SECRET, PASS_KEY, PURCHASES_URL. Without STRIKE_API_KEY the button stays hidden.
import qrcode from "./qrcode.js";
import { passCookies, paid } from "./pass.js";

const STRIKE = "https://api.strike.me/v1";
const EXPIRY = 600; // seconds the sats price holds (the plan's 10-minute lock)
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const json = (body, status = 200, headers = new Headers()) => {
  headers.set("content-type", "application/json");
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(body), { status, headers });
};

async function strike(env, method, path, body) {
  const r = await fetch(STRIKE + path, {
    method,
    headers: { authorization: "Bearer " + env.STRIKE_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

// Lightning is priced in sats (Charlie, 12-20): 2,000 sats for a $0.99 book, a discount while that's under $0.99,
// capped at the dollar price (create() charges the lower of the two).
export const lightningSats = (b) => Math.max(100, Math.round(b.price / 99 * 20) * 100);

// Dollars per bitcoin right now: Strike's ticker, else Coinbase's public spot price; 0 if neither answers.
async function btcUsd(env) {
  let rate = 0;
  try {
    const t = await strike(env, "GET", "/rates/ticker");
    const row = Array.isArray(t.data) && t.data.find((x) => x.sourceCurrency === "BTC" && x.targetCurrency === "USD");
    rate = row ? Number(row.amount) : 0;
  } catch (e) {}
  if (!rate) {
    try { const c = await fetch("https://api.coinbase.com/v2/prices/BTC-USD/spot").then((r) => r.json()); rate = Number(c.data && c.data.amount) || 0; } catch (e) {}
  }
  return rate;
}

export const lightningOn = (env) => !!(env.STRIKE_API_KEY && env.PASS_SECRET && env.PASS_KEY && env.PURCHASES_URL);

// Lightning has no billing address, so books with a rights limit (US-ONLY) are not sold this way (the plan, step 6).
export const lightningBook = (slug) => { const b = paid(slug); return b && !b.rights ? b : null; };

// AES-GCM with a key derived from PASS_SECRET: the token is sealed (the email inside stays private if the link is
// shared) and tamper-proof (nobody can swap the book or the receive request).
const tokenKey = async (env) => crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", new TextEncoder().encode("bookstream-lightning:" + env.PASS_SECRET)), "AES-GCM", false, ["encrypt", "decrypt"]);
const toB64url = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function makeToken(o, env) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await tokenKey(env), new TextEncoder().encode(JSON.stringify(o))));
  const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
  return toB64url(all);
}
async function readToken(t, env) {
  if (!/^[A-Za-z0-9_-]{40,600}$/.test(t || "")) return null;
  try {
    const all = fromB64url(t);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, await tokenKey(env), all.slice(12));
    const o = JSON.parse(new TextDecoder().decode(pt));
    return typeof o.r === "string" && typeof o.s === "string" ? o : null;
  } catch (e) { return null; }
}

function svg(text) {
  const q = qrcode(0, "M");
  q.addData(text.toUpperCase(), "Alphanumeric"); // BOLT11 is case-insensitive; upper case makes a smaller code
  q.make();
  return q.createSvgTag({ cellSize: 6, margin: 4, scalable: true });
}

async function create(request, env) {
  const f = new URLSearchParams(await request.text());
  const b = lightningBook(f.get("book"));
  if (!b) return json({ error: "This book can't be bought with Lightning." }, 404);
  const email = (f.get("email") || "").trim().toLowerCase();
  const ref = (f.get("ref") || "").trim();
  // Charlie, 12-20: never more than the dollar price. If 2,000 sats is worth more than $0.99, charge $0.99 in sats.
  const rate = await btcUsd(env);
  const sats = rate ? Math.min(lightningSats(b), Math.floor(b.price / 100 / rate * 1e8)) : lightningSats(b);
  const usd = rate ? (sats / 1e8 * rate).toFixed(2) : null;
  const r = await strike(env, "POST", "/receive-requests", {
    bolt11: { amount: { amount: (sats / 1e8).toFixed(8), currency: "BTC" }, description: `Bookstream: ${b.title}`.slice(0, 250), expiryInSeconds: EXPIRY },
  });
  const inv = r.data && r.data.bolt11;
  if (r.status < 200 || r.status >= 300 || !r.data.receiveRequestId || !inv || !inv.invoice) {
    console.log("strike receive-request refused", r.status, JSON.stringify(r.data).slice(0, 300));
    return json({ error: "Lightning payments are not available right now. Please try again, or pay by card." }, 502);
  }
  const token = await makeToken({
    r: r.data.receiveRequestId, s: b.slug,
    e: EMAIL.test(email) && email.length <= 254 ? email : "",
    f: /^[A-Za-z0-9_-]{1,40}$/.test(ref) ? ref : "",
  }, env);
  return json({
    token, invoice: inv.invoice, qr: svg(inv.invoice), sats, usd,
    expires: inv.expires || new Date(Date.now() + EXPIRY * 1000).toISOString(),
  });
}

// The edge function's /lightning route: records a paid receive request (idempotent) or says whether it already is.
async function record(env, body) {
  const r = await fetch(env.PURCHASES_URL + "/lightning", {
    method: "POST",
    headers: { "content-type": "application/json", "x-pass-key": env.PASS_KEY },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

// Paid? Ask Supabase first (already recorded), else Strike; a completed Lightning receive is recorded now.
async function check(env, o) {
  const known = await record(env, { receive_request_id: o.r });
  if (known.status === 200 && known.data.slug) return { state: "paid", slug: known.data.slug };
  const r = await strike(env, "GET", `/receive-requests/${encodeURIComponent(o.r)}/receives`);
  if (r.status !== 200) return { state: "error" };
  const done = (r.data.items || []).find((x) => x.state === "COMPLETED" && x.receiveRequestId === o.r);
  if (!done) return { state: "waiting" };
  const sats = Math.round(Number(done.amountReceived && done.amountReceived.amount) * 1e8) || null;
  const credited = done.amountCredited && done.amountCredited.currency === "USD" ? Math.round(Number(done.amountCredited.amount) * 100) : null;
  const saved = await record(env, {
    receive_request_id: o.r, receive_id: done.receiveId, slug: o.s, email: o.e || null, referrer: o.f || null,
    amount_sats: sats, amount_usd_cents: credited,
  });
  if (saved.status !== 200 || !saved.data.slug) { console.log("record lightning purchase failed", saved.status, JSON.stringify(saved.data)); return { state: "error" }; }
  return { state: "paid", slug: saved.data.slug };
}

async function status(request, env, url) {
  const o = await readToken(url.searchParams.get("t"), env);
  const go = url.searchParams.get("go") === "1";
  if (!o) return go ? Response.redirect(new URL("/account/", url).toString(), 303) : json({ error: "bad token" }, 400);
  const res = await check(env, o).catch((e) => { console.log("lightning check", String(e)); return { state: "error" }; });
  const headers = new Headers();
  if (res.state === "paid") for (const c of await passCookies([res.slug], request, env)) headers.append("set-cookie", c);
  if (go) {
    headers.set("location", res.state === "paid" ? `/books/${res.slug}/?bought=1` : `/books/${o.s}/?ln=${encodeURIComponent(url.searchParams.get("t"))}`);
    headers.set("cache-control", "no-store");
    return new Response(null, { status: 303, headers });
  }
  return json({ state: res.state, slug: res.slug || o.s }, 200, headers);
}

export async function lightning(request, env, url) {
  if (url.searchParams.get("on")) return json({ on: lightningOn(env) });
  if (!lightningOn(env)) return json({ error: "Lightning payments are not switched on." }, 503);
  if (request.method === "POST") return create(request, env);
  if (url.searchParams.get("t")) return status(request, env, url);
  return json({ error: "bad request" }, 400);
}
