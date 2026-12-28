// The store's endpoints under /api/, ported from the Vercel functions in store/api/.
import { passCookies, sponsorCookies, yearlyCookies, passInfo, passForSale, giftable, lookup, deliverable, book, paid, canSellHere, heldBack } from "./pass.js";
// The store build writes this index (gitignored), so the build must run before the Worker is bundled.
import { lightning } from "./lightning.js";
import { makeGift, giftClaim, give, gaveCookie } from "./gift.js";
import { sponsor } from "./sponsor.js";
import { count } from "./count.js";
import opdsIndex from "../api/_opds-index.json";

const withCookies = (headers, cookies) => { for (const c of cookies) headers.append("set-cookie", c); return headers; };

// The store's Buy button posts here (book=<slug>); this sends the reader to the book's Stripe Checkout page.
// The gift form posts gift=1 (and to_name, from_name, note): the sale is then a gift (gift.js), and the buyer ends on
// the gift page with the link to send.
async function checkout(request, env, url) {
  let slug = url.searchParams.get("book");
  let email = "", form = null;
  if (request.method === "POST") { form = new URLSearchParams(await request.text()); slug = slug || form.get("book"); email = (form.get("email") || "").trim(); }
  const set = url.searchParams.get("pass") || (form && form.get("pass"));
  if (set) return passCheckout(set, email);
  const b = paid(slug);
  if (!b || !b.checkoutUrl) return new Response("That book is not for sale.", { status: 404 });
  // US-ONLY books are sold to readers in the US only (rights.json): no Stripe page for anyone else.
  if (!canSellHere(request, env, slug)) {
    return new Response(`${b.title} is in the public domain in the United States only, so Bookstream sells it to readers in the US only.`, {
      status: 451, headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" },
    });
  }
  if (heldBack(request, env, b)) {
    return new Response(`${b.title} isn't sold where you are. ${b.outside.places}`, {
      status: 451, headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" },
    });
  }
  // A signed-in reader's email goes on the Stripe page, so the purchase is tied to their account.
  const to = new URL(b.checkoutUrl);
  // Every book at the same price shares one Payment Link (prices.json): the book rides along as client_reference_id, and the webhook reads it.
  to.searchParams.set("client_reference_id", b.slug);
  if (form && form.get("gift") === "1") {
    if (!giftable(b)) return new Response("This book can't be given as a gift.", { status: 404, headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" } });
    const code = await makeGift(env, b.slug, form);
    if (!code) return new Response("Gifts are not available right now. Please try again in a minute.", { status: 502, headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" } });
    to.searchParams.set("client_reference_id", `g_${code}_${b.slug}`);
  }
  return toStripe(to, email);
}
function toStripe(to, email) {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254) to.searchParams.set("prefilled_email", email);
  return new Response(null, { status: 303, headers: { location: to.toString(), "cache-control": "no-store" } });
}
// A pass (pass=<slug>; prices.json) has its own Payment Link, which is how the webhook knows it. The id only helps people
// reading Stripe; p_ in front, so no other webhook on the account takes it for one of theirs.
function passCheckout(slug, email) {
  const p = passForSale(slug);
  if (!p) return new Response("That pass is not for sale.", { status: 404, headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" } });
  const to = new URL(p.checkoutUrl);
  to.searchParams.set("client_reference_id", `p_${p.slug}`);
  return toStripe(to, email);
}

// Stripe Checkout sends the buyer here: /api/unlock?session_id=cs_...
// Once the webhook has recorded the purchase, the reader gets their pass and lands on the book's page.
// If the webhook is a moment behind, a small page waits and tries again.
const page = (title, msg, refresh) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">${refresh ? `<meta http-equiv="refresh" content="2">` : ""}
<title>${title} · Bookstream</title><meta name="robots" content="noindex"><link rel="stylesheet" href="/store.css"></head>
<body><main id="main" class="narrow"><h1>${title}</h1><p>${msg}</p></main></body></html>`;

async function unlock(request, env, url) {
  const id = url.searchParams.get("session_id") || "";
  const tries = +url.searchParams.get("try") || 0;
  const headers = new Headers({ "cache-control": "no-store", "content-type": "text/html; charset=utf-8" });
  const html = (status, body) => new Response(body, { status, headers });
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(id)) return html(400, page("Something went wrong", "That link is missing its order number. If you paid, sign in on <a href=\"/account/\">your account page</a> with the email you used, and your books will open."));
  const { status, data } = await lookup({ session_id: id }, env).catch(() => ({ status: 0, data: {} }));
  // A gift: the buyer gets the gift link to send, not the book.
  if (status === 200 && typeof data.gift === "string" && /^[A-Za-z0-9]{16}$/.test(data.gift)) {
    headers.set("location", `/gift/?c=${data.gift}&sent=1`);
    headers.append("set-cookie", gaveCookie(data.gift, request));
    return html(303, null);
  }
  // A pass: every book in the set opens, and the reader lands on the set's page.
  const set = status === 200 && passInfo(data.pass);
  if (set) {
    withCookies(headers, await yearlyCookies(data.passes, request, env));
    headers.set("location", `/paths/${set.path}/?pass=thanks`);
    return html(303, null);
  }
  if (status === 200 && data.slugs && data.slugs.length) {
    // US-ONLY books are delivered only in the US, to a US billing address (rights.json).
    const { ok, held } = deliverable(request, env, data);
    if (!ok.length) {
      const b = book(held[held.length - 1]);
      return html(451, page("Available in the United States only", `${b ? b.title.replace(/[&<>"]/g, "") : "This book"} is in the public domain in the United States, but still under copyright in many other countries, so Bookstream can deliver it only to readers in the US who pay with a US billing address. Reply to your Stripe receipt and we'll sort it out.`));
    }
    withCookies(headers, await passCookies(ok, request, env));
    const slug = ok.includes(url.searchParams.get("book")) ? url.searchParams.get("book") : ok[ok.length - 1];
    headers.set("location", `/books/${slug}/?bought=1`);
    return html(303, null);
  }
  if (tries < 10) {
    headers.set("refresh", `2; url=/api/unlock?session_id=${id}&try=${tries + 1}`);
    return html(200, page("Thank you!", "Your payment went through. Opening your book…", false));
  }
  return html(202, page("Thank you!", "Your payment went through, and your receipt is on its way by email. Your book is taking longer than usual to open: <a href=\"/api/unlock?session_id=" + id + "\">try again</a> in a minute, or sign in on <a href=\"/account/\">your account page</a> with the email you used."));
}

// Restore purchases on a new device: a signed-in reader posts their Bookstream sign-in token here,
// and gets a pass for every book bought with that email. A Sponsor also gets the Sponsor cookie (pass.js), a former one
// loses it. Posting { sign_out: true } takes it off this device.
async function restore(request, env) {
  const headers = new Headers({ "cache-control": "no-store", "content-type": "application/json" });
  if (request.method !== "POST") return new Response("{}", { status: 405, headers });
  let body = {};
  try { body = JSON.parse(await request.text()) || {}; } catch (e) {}
  if (body.sign_out === true) return new Response("{}", { headers: withCookies(headers, await sponsorCookies(null, request, env)) });
  const token = body.access_token || "";
  const { status, data } = await lookup({ access_token: token }, env).catch(() => ({ status: 0, data: {} }));
  if (status !== 200) return new Response(JSON.stringify({ slugs: [] }), { status: status === 401 ? 401 : 502, headers });
  // US-ONLY books go on the pass only for a US reader who paid with a US billing address.
  const { ok, held } = deliverable(request, env, data);
  if (ok.length) withCookies(headers, await passCookies(ok, request, env));
  withCookies(headers, await sponsorCookies(data.sponsor_until, request, env));
  if ((data.passes || []).length) withCookies(headers, await yearlyCookies(data.passes, request, env));
  // passes: the reader's running passes, for the account page.
  const passes = (data.passes || []).filter((p) => p.until && passInfo(p.slug)).map((p) => ({ slug: p.slug, title: passInfo(p.slug).title, path: passInfo(p.slug).path, until: p.until }));
  // given: gifts this reader gave ({ code, slug, to, claimed }), for the account page.
  const given = (data.given || []).filter((g) => g && /^[A-Za-z0-9]{16}$/.test(g.code)).map((g) => ({ code: g.code, slug: g.slug, to: g.to || "", claimed: !!g.claimed }));
  return new Response(JSON.stringify({ slugs: ok, unavailable: held, email: data.email, given, passes, sponsor: !!data.sponsor_until }), { headers });
}

// OPDS search: /api/opds-search?query=austen (OPDS 2.0 JSON) and /api/opds-search?format=atom&query=austen (OPDS 1.2 Atom).
const OPDS2 = "application/opds+json";
const ACQ1 = "application/atom+xml;profile=opds-catalog;kind=acquisition";
const x = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function opdsSearch(request, env, url) {
  const origin = url.origin;
  const params = url.searchParams;
  const query = (params.get("query") || params.get("q") || "").trim();
  const atom = params.get("format") === "atom";
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? opdsIndex.index.filter((b) => words.every((w) => b.q.includes(w))) : [];
  const self = `${origin}/api/opds-search?${atom ? "format=atom&" : ""}query=${encodeURIComponent(query)}`;
  const title = query ? `Search: ${query}` : "Search";
  const headers = { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" };
  if (atom) {
    return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/terms/" xmlns:opds="http://opds-spec.org/2010/catalog">
  <id>${x(self)}</id>
  <title>${x(title)}</title>
  <updated>${new Date().toISOString().replace(/\.\d+Z$/, "Z")}</updated>
  <author><name>Bookstream</name><uri>${x(origin)}</uri></author>
  <link rel="self" href="${x(self)}" type="${ACQ1}"/>
  <link rel="start" href="${x(origin)}/opds/v1/catalog.xml" type="application/atom+xml;profile=opds-catalog;kind=navigation"/>
${hits.map((b) => opdsIndex.entries[b.s]).join("")}</feed>
`, { headers: { ...headers, "content-type": ACQ1 + "; charset=utf-8" } });
  }
  const feed = {
    metadata: { title, numberOfItems: hits.length },
    links: [
      { rel: "self", href: self, type: OPDS2 },
      { rel: "start", href: origin + "/opds/catalog.json", type: OPDS2 },
      { rel: "search", href: origin + "/api/opds-search{?query}", type: OPDS2, templated: true },
    ],
  };
  // OPDS 2.0 feeds can't hold an empty list, so no results is a single link back to every book.
  if (hits.length) feed.publications = hits.map((b) => b.pub);
  else feed.navigation = [{ href: origin + "/opds/all.json", type: OPDS2, title: `No books match "${query}". See all books` }];
  return new Response(JSON.stringify(feed), { headers: { ...headers, "content-type": OPDS2 + "; charset=utf-8" } });
}

const ROUTES = { checkout, unlock, restore, lightning, gift: giftClaim, give, sponsor, count, "opds-search": opdsSearch };

export function api(request, env, url, ctx) {
  const name = url.pathname.replace(/^\/api\/|\/$/g, "");
  const route = Object.hasOwn(ROUTES, name) && ROUTES[name];
  if (!route) return new Response("Not found.\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return route(request, env, url, ctx);
}
