// Pay with Lightning (Stage 1 of the Lightning plan): money comes in through the Strike API, priced in sats (lightningSats).
//   POST /api/lightning            book=<slug>[&email=][&ref=]  -> { token, invoice, qr, sats, usd (current value, or null), expires }
//   GET  /api/lightning?t=<token>                               -> { state: "waiting" | "paid" | "error", slug }
//        Once paid, the purchase is recorded in Supabase (same purchases table as Stripe) and this device gets its pass.
//   GET  /api/lightning?t=<token>&go=1                           -> the claim link: same check, then 303 to the book page.
//   GET  /api/lightning?on=1                                     -> { on } so the store shows the button only when it works.
//   POST /api/lightning?hook=1                                   -> Strike webhook (receive-request.receive-completed): records
//        the sale even if the buyer closed the page before it confirmed. Signed with a secret derived from PASS_SECRET.
//   POST /api/lightning?hook=setup  (x-pass-key: PASS_KEY)       -> registers that webhook with Strike (production only;
//        the key needs scope partner.webhooks.manage). Answers Strike's reply.
// Gifts (worker/gift.js): POST with gift=1 (and to_name, from_name, note) makes the sale a gift. Once paid, the check
// answers { state: "paid", slug, gift: <code> } and sets no pass (the book is the giftee's), and the claim link opens
// the buyer's gift page (/gift/?c=<code>&sent=1) instead of the book.
// A Sponsor year (worker/sponsor.js): $40 in sats at the current rate. Its token names the reader's account instead of a
// book; once paid, the check answers { state: "paid", sponsor: true } and the claim link opens the account page.
// The token holds the receive request id, the book, the email and the share code, sealed with PASS_SECRET, so
// nobody can swap the book. It is also the buyer's receipt: whoever holds it can open that one book. The order is
// also saved in Supabase (lightning_orders), so the Strike webhook can record the sale if the buyer leaves early.
// Env: STRIKE_API_KEY (secret; scopes partner.receive-request.create, partner.receive-request.read, and
//      partner.webhooks.manage for ?hook=setup), STORE_ENV,
//      PASS_SECRET, PASS_KEY, PURCHASES_URL. Without STRIKE_API_KEY the button stays hidden.
import qrcode from "./qrcode.js";
import { passCookies, paid } from "./pass.js";
import { makeGift, gaveCookie } from "./gift.js";
import { isOutside } from "../outside.mjs";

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
export const lightningBook = (slug) => { const b = paid(slug); return b && !b.rights && !isOutside(b) ? b : null; }; // books by other authors: card only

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

// The webhook signing secret (10-50 chars for Strike), derived from PASS_SECRET so there is no extra secret to keep.
async function hookSecret(env) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("bookstream-strike-webhook:" + env.PASS_SECRET)));
  return [...h.slice(0, 20)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function hmacHex(secret, msg) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg)))].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function create(request, env) {
  const f = new URLSearchParams(await request.text());
  const b = lightningBook(f.get("book"));
  if (!b) return json({ error: "This book can't be bought with Lightning." }, 404);
  const email = (f.get("email") || "").trim().toLowerCase();
  const ref = (f.get("ref") || "").trim();
  // A gift is made before the invoice, so a failure costs the buyer nothing.
  const gift = f.get("gift") === "1" ? await makeGift(env, b.slug, f) : "";
  if (f.get("gift") === "1" && !gift) return json({ error: "Gifts are not available right now. Please try again in a minute." }, 502);
  // Charlie, 12-20: never more than the dollar price. If 2,000 sats is worth more than $0.99, charge $0.99 in sats.
  const rate = await btcUsd(env);
  const sats = rate ? Math.min(lightningSats(b), Math.floor(b.price / 100 / rate * 1e8)) : lightningSats(b);
  const usd = rate ? (sats / 1e8 * rate).toFixed(2) : null;
  const inv = await invoice(env, sats, b.title);
  if (!inv) return json({ error: OFF }, 502);
  const order = {
    r: inv.id, s: b.slug,
    e: EMAIL.test(email) && email.length <= 254 ? email : "",
    f: /^[A-Za-z0-9_-]{1,40}$/.test(ref) ? ref : "",
  };
  if (gift) order.g = gift;
  // Saved for the webhook; if this fails the page's own check still records the sale while it stays open.
  const saved = await record(env, { order: true, receive_request_id: order.r, slug: order.s, email: order.e || null, referrer: order.f || null, gift_code: order.g || null }).catch((e) => ({ status: 0, data: String(e) }));
  if (saved.status !== 200) console.log("save lightning order failed", saved.status, JSON.stringify(saved.data).slice(0, 200));
  return invoiceJson(env, order, inv, sats, usd);
}

const OFF = "Lightning payments are not available right now. Please try again, or pay by card.";
// Asks Strike for an invoice good for EXPIRY seconds; null if it refused.
async function invoice(env, sats, what) {
  const r = await strike(env, "POST", "/receive-requests", {
    bolt11: { amount: { amount: (sats / 1e8).toFixed(8), currency: "BTC" }, description: `Bookstream: ${what}`.slice(0, 250), expiryInSeconds: EXPIRY },
  });
  const inv = r.data && r.data.bolt11;
  if (r.status >= 200 && r.status < 300 && r.data.receiveRequestId && inv && inv.invoice) return { ...inv, id: r.data.receiveRequestId };
  console.log("strike receive-request refused", r.status, JSON.stringify(r.data).slice(0, 300));
  return null;
}
const invoiceJson = async (env, order, inv, sats, usd) => json({
  token: await makeToken(order, env), invoice: inv.invoice, qr: svg(inv.invoice), sats, usd,
  expires: inv.expires || new Date(Date.now() + EXPIRY * 1000).toISOString(),
});

// A Sponsor year in bitcoin, for a reader the edge function has checked: { user, email }.
export const SPONSOR_YEAR_USD = 40;
export async function sponsorInvoice(env, reader) {
  const rate = lightningOn(env) ? await btcUsd(env) : 0;   // no rate, no price: nothing to sell
  const sats = rate ? Math.round(SPONSOR_YEAR_USD / rate * 1e8) : 0;
  const inv = sats && await invoice(env, sats, "one year as a Sponsor");
  if (!inv) return json({ error: OFF }, 502);
  const order = { r: inv.id, s: "", e: reader.email || "", u: reader.user };
  // Must be saved: the webhook has to know whose year this is if the reader closes the page.
  const saved = await record(env, { order: true, receive_request_id: order.r, sponsor_user: order.u, email: order.e }).catch((e) => ({ status: 0, data: String(e) }));
  if (saved.status !== 200) { console.log("save sponsor order failed", saved.status, JSON.stringify(saved.data).slice(0, 200)); return json({ error: OFF }, 502); }
  return invoiceJson(env, order, inv, sats, SPONSOR_YEAR_USD.toFixed(2));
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
  if (known.status === 200 && known.data.slug) return { state: "paid", slug: known.data.slug, gift: known.data.gift || "" };
  if (known.status === 200 && known.data.sponsor) return { state: "paid", sponsor: true };
  const r = await strike(env, "GET", `/receive-requests/${encodeURIComponent(o.r)}/receives`);
  if (r.status !== 200) return { state: "error" };
  const done = (r.data.items || []).find((x) => x.state === "COMPLETED" && x.receiveRequestId === o.r);
  if (!done) return { state: "waiting" };
  const sats = Math.round(Number(done.amountReceived && done.amountReceived.amount) * 1e8) || null;
  if (o.u) {
    const year = await record(env, { receive_request_id: o.r, sponsor_user: o.u, email: o.e || null, amount_sats: sats });
    if (year.status === 200 && year.data.sponsor) return { state: "paid", sponsor: true };
    console.log("record sponsor year failed", year.status, JSON.stringify(year.data));
    return { state: "error" };
  }
  const credited = done.amountCredited && done.amountCredited.currency === "USD" ? Math.round(Number(done.amountCredited.amount) * 100) : null;
  const saved = await record(env, {
    receive_request_id: o.r, receive_id: done.receiveId, slug: o.s, email: o.e || null, referrer: o.f || null,
    amount_sats: sats, amount_usd_cents: credited, gift_code: o.g || null,
  });
  if (saved.status !== 200 || !saved.data.slug) { console.log("record lightning purchase failed", saved.status, JSON.stringify(saved.data)); return { state: "error" }; }
  return { state: "paid", slug: saved.data.slug, gift: saved.data.gift || "" };
}

// Strike calls this when a receive completes. The event only names the receive request; check() asks Strike itself,
// so a forged event can't record anything. 5xx makes Strike retry (up to 12 times over ~9 days).
async function hook(request, env) {
  const raw = await request.text();
  const sig = (request.headers.get("x-webhook-signature") || "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sig) || !same(sig, await hmacHex(await hookSecret(env), raw))) return json({ error: "bad signature" }, 401);
  let ev; try { ev = JSON.parse(raw); } catch (e) { return json({ error: "bad body" }, 400); }
  const id = ev && ev.data && ev.data.entityId;
  if (ev.eventType !== "receive-request.receive-completed" || typeof id !== "string") return json({ ok: true, ignored: ev.eventType });
  const known = await record(env, { receive_request_id: id });
  if (known.status === 200 && known.data.slug) return json({ ok: true, recorded: known.data.slug });
  if (known.status === 200 && known.data.sponsor) return json({ ok: true, recorded: "sponsor" });
  const o = known.data && known.data.order;
  if (known.status !== 404) return json({ error: "lookup failed" }, 502);
  if (!o) return json({ ok: true, skipped: "not a Bookstream order" });
  const res = await check(env, { r: id, s: o.slug || "", e: o.email || "", f: o.referrer || "", g: o.gift_code || "", u: o.sponsor_user || "" });
  if (res.state === "paid") return json({ ok: true, recorded: res.sponsor ? "sponsor" : res.slug });
  return json({ error: "not recorded yet", state: res.state }, 503);
}

async function setupHook(request, env, url) {
  if (!same(request.headers.get("x-pass-key") || "", env.PASS_KEY)) return json({ error: "forbidden" }, 403);
  if (env.STORE_ENV !== "production") return json({ error: "production only" }, 400);
  const r = await strike(env, "POST", "/subscriptions", {
    webhookUrl: new URL("/api/lightning?hook=1", url).toString(), webhookVersion: "v1",
    secret: await hookSecret(env), enabled: true, eventTypes: ["receive-request.receive-completed"],
  });
  return json({ strike_status: r.status, strike: r.data }, r.status >= 200 && r.status < 300 ? 200 : 502);
}

async function status(request, env, url) {
  const o = await readToken(url.searchParams.get("t"), env);
  const go = url.searchParams.get("go") === "1";
  if (!o) return go ? Response.redirect(new URL("/account/", url).toString(), 303) : json({ error: "bad token" }, 400);
  const res = await check(env, o).catch((e) => { console.log("lightning check", String(e)); return { state: "error" }; });
  const headers = new Headers();
  // A Sponsor year has no book: the account page picks up the new level (/api/restore sets this device's cookie).
  if (o.u) return go ? Response.redirect(new URL("/account/?sponsor=thanks", url).toString(), 303) : json({ state: res.state, ...(res.sponsor ? { sponsor: true } : {}) });
  // A gift's book goes to whoever claims the gift, not to this device.
  if (res.state === "paid" && !res.gift) for (const c of await passCookies([res.slug], request, env)) headers.append("set-cookie", c);
  if (res.state === "paid" && res.gift) headers.append("set-cookie", gaveCookie(res.gift, request));
  if (go) {
    headers.set("location", res.state === "paid" ? (res.gift ? `/gift/?c=${res.gift}&sent=1` : `/books/${res.slug}/?bought=1`)
      : o.g ? `/books/${o.s}/?lngift=${encodeURIComponent(url.searchParams.get("t"))}` : `/books/${o.s}/?ln=${encodeURIComponent(url.searchParams.get("t"))}`);
    headers.set("cache-control", "no-store");
    return new Response(null, { status: 303, headers });
  }
  return json({ state: res.state, slug: res.slug || o.s, ...(res.gift ? { gift: res.gift } : {}) }, 200, headers);
}

export async function lightning(request, env, url) {
  if (url.searchParams.get("on")) return json({ on: lightningOn(env) });
  if (!lightningOn(env)) return json({ error: "Lightning payments are not switched on." }, 503);
  const h = url.searchParams.get("hook");
  if (request.method === "POST" && h === "1") return hook(request, env);
  if (request.method === "POST" && h === "setup") return setupHook(request, env, url);
  if (request.method === "POST") return create(request, env);
  if (url.searchParams.get("t")) return status(request, env, url);
  return json({ error: "bad request" }, 400);
}
