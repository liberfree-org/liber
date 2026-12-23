// Gifts: a reader buys a book for someone else, by card (Stripe) or Lightning (Strike), and gets a gift link to send.
//   POST /api/checkout  book=<slug>&gift=1[&to_name=&from_name=&note=]   (api.js) -> Stripe, then the gift page
//   POST /api/lightning book=<slug>&gift=1[&to_name=...]                  (lightning.js) -> invoice; paid -> the same page
//   POST /api/give      book=<slug>&access_token=[&to_name=...]           a Sponsor's gift: free, no limit -> { code }
//   GET  /gift/?c=<code>         the gift page. The giftee sees the book, who it's from and the note, and an
//                                "Open my gift" button. The giver sees the link to copy, email or share instead. Both have
//                                this one address, so copying it from the address bar always sends the gift (Charlie,
//                                12-23). The bs_gave cookie says which gifts this device gave; &sent=1 (old links, and
//                                the wait for a payment) only redirects here and proves nothing.
//   POST /api/gift  c=<code>[&access_token=]   claims the gift (once): the book goes on this device's pass, and on the
//                                reader's account if they are signed in; then the book page opens.
// The gift and its sale live in Supabase (edge function bookstream-purchases, /gift route; table gifts). A gift purchase
// never counts as the buyer's own book. US-ONLY books (rights.json) can't be given (Charlie, 12-23); a gift of one made
// before that opens only for a giftee in the US.
import { passCookies, heldSlugs, isSponsor, sponsored, giftable, book, paid, canSellHere, deployed, allowedIn, framed } from "./pass.js";

export const GIFT_CODE = /^[A-Za-z0-9]{16}$/;

// The gifts given from this device: codes joined by ".", newest first. It only picks which page to show; the gift's
// address already shows the same book, names and note to anyone who has it. The gift page's script also sets it for a
// signed-in giver on another device.
const GAVE_MAX = 30, GAVE_AGE = 365 * 24 * 3600;
const gaveCodes = (request) => (((request.headers.get("cookie") || "").match(/(?:^|;\s*)bs_gave=([A-Za-z0-9.]+)/) || [])[1] || "").split(".").filter((c) => GIFT_CODE.test(c));
export function gaveCookie(code, request) {
  const codes = [...new Set([code, ...gaveCodes(request)])].slice(0, GAVE_MAX);
  return `bs_gave=${codes.join(".")}; Path=/; Max-Age=${GAVE_AGE}; Secure; ${framed(request) ? "SameSite=None; Partitioned" : "SameSite=Lax"}`;
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// A value inside an inline <script>: JSON, with "<" escaped so a name or note can never close the script.
const js = (v) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
const clean = (v, n) => String(v || "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim().slice(0, n);

export async function edgeGift(env, body) {
  const r = await fetch(env.PURCHASES_URL + "/gift", {
    method: "POST",
    headers: { "content-type": "application/json", "x-pass-key": env.PASS_KEY || "" },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}

const newGift = (env, slug, form, extra = {}) => edgeGift(env, {
  create: true, slug, ...extra,
  to_name: clean(form.get("to_name"), 80).replace(/\n/g, " ") || null,
  from_name: clean(form.get("from_name"), 80).replace(/\n/g, " ") || null,
  note: clean(form.get("note"), 500) || null,
}).catch((e) => ({ status: 0, data: String(e) }));

// Makes an unpaid gift for the book from the buyer's form fields; answers its code, or "" if Supabase refused.
export async function makeGift(env, slug, form) {
  const { status, data } = await newGift(env, slug, form);
  if (status !== 200 || !GIFT_CODE.test(data.code || "")) { console.log("make gift failed", status, JSON.stringify(data).slice(0, 200)); return ""; }
  return data.code;
}

// POST /api/give: a Sponsor gives a book, free and as often as they like. Supabase checks the account is a Sponsor.
export async function give(request, env) {
  const json = (status, body, more = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...more } });
  if (request.method !== "POST") return new Response("Method not allowed.\n", { status: 405, headers: { allow: "POST" } });
  const form = new URLSearchParams(await request.text());
  const b = paid(form.get("book"));
  if (!giftable(b) || !sponsored(b)) return json(404, { error: "This book can't be given as a gift." });
  const token = (form.get("access_token") || "").slice(0, 4096);
  if (!token) return json(401, { error: "Sign in first." });
  const { status, data } = await newGift(env, b.slug, form, { sponsor: true, access_token: token });
  if (status === 200 && GIFT_CODE.test(data.code || "")) return json(200, { code: data.code }, { "set-cookie": gaveCookie(data.code, request) });
  if (status === 401) return json(401, { error: "Sign in first." });
  if (status === 403) return json(403, { error: "Free gifts are for Sponsors." });
  console.log("sponsor gift failed", status, JSON.stringify(data).slice(0, 200));
  return json(502, { error: "Gifts are not available right now. Please try again in a minute." });
}

// Under a gift: how the reader can give books too. account.js shows it while the coupon is open, to readers who
// aren't Sponsors already.
const JOIN = `<aside class="join-sponsor" data-offer hidden><p><strong>Give books like this yourself.</strong> Your gift comes with a coupon for a year as a Bookstream Sponsor: every $0.99 book free, and as many gifts as you like. It's a $50 membership, free with this gift. No credit card.</p>
<p><a class="btn" href="/account/?via=gift&amp;card=1">Use my coupon</a></p></aside>`;

const shell = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · Bookstream</title>
<meta name="robots" content="noindex"><link rel="stylesheet" href="/store.css"><link rel="icon" href="/favicon.svg" type="image/svg+xml"></head>
<body><header class="top"><a class="brand" href="/">Bookstream</a></header><main id="main" class="narrow gift-page">${body}</main>
<script defer src="/account.js"></script></body></html>`;

const html = (status, body, headers = new Headers()) => {
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(body, { status, headers });
};

// Can this gift open for the reader making this request? Same rule as a purchase: US-ONLY books need a US reader
// (by IP) and a US billing address on the gift's sale.
const opensHere = (request, env, view) => canSellHere(request, env, view.slug) && allowedIn(view.slug, view.country || "", !deployed(env));

function bookLine(b) {
  return `<p class="gift-book"><a href="/books/${esc(b.slug)}/"><img class="cv" src="/covers/${esc(b.slug)}.jpg" alt="${esc(b.title)} cover" width="120" height="180"></a>
  <span><strong>${esc(b.title)}</strong><br>${esc(b.author)}</span></p>`;
}

function buyerView(url, b, view, code) {
  const link = new URL(`/gift/?c=${code}`, url).toString();
  const to = view.to ? esc(view.to) : "your friend";
  const subject = `A book for you: ${b.title}`;
  const body = `${view.from ? view.from + " sent" : "I'm sending"} you a book: ${b.title} by ${b.author}.\n\n${view.note ? view.note + "\n\n" : ""}Open your gift here: ${link}\n`;
  const listed = `<p class="small">Signed in, or bought with your account's email? Your gifts and their links are on <a href="/account/">your account page</a>.</p>`;
  if (view.claimed) return `<h1>Your gift was opened</h1>
${bookLine(b)}
<p>${view.to ? to : "Your friend"} has the book now. There's nothing more to send: this link opened once and won't open for anyone else.</p>
${listed}`;
  return `<h1>Your gift is ready to send</h1>
${bookLine(b)}
<section class="gift-send"><p><strong>Send this link to ${to}.</strong> It opens their gift.</p>
<p class="gift-link"><input readonly value="${esc(link)}" aria-label="Gift link" onclick="this.select()"></p>
<p class="actions"><button class="btn primary" type="button" data-copy="${esc(link)}">Copy the link</button>
<a class="btn" href="mailto:?subject=${encodeURIComponent(subject)}&amp;body=${encodeURIComponent(body)}">Email it</a>
<button class="btn" type="button" data-share hidden>Share…</button></p>
<p class="gift-copied" role="status"></p></section>
<p class="small">The gift opens once, for the first person who presses "Open my gift".</p>
<details class="gift-remind"><summary>Send it later</summary>
<p class="small">Put a reminder in your calendar for the day you want to send it. The gift link is in the reminder. Bookstream keeps no date and sends nothing.</p>
<p><label>Remind me on <input type="date" name="when" required></label></p>
<p class="actions"><button class="btn" type="button" data-ics>Add to calendar</button>
<a class="btn" data-gcal href="https://calendar.google.com/calendar/render" target="_blank" rel="noopener">Google Calendar</a></p></details>
${listed}
<p class="small"><a href="/gift/?c=${code}&amp;open=1">This gift is for me: open it here</a></p>
<script type="application/json" id="gift-data">${js({ code, link, subject, body, to: view.to || "", title: b.title })}</script>
<script defer src="/gift-page.js"></script>`;
}

function gifteeView(b, view, code, error) {
  const from = view.from ? esc(view.from) : "Someone";
  return `<h1>${view.to ? "A gift for " + esc(view.to) : "A gift for you"}</h1>
<p>${from} sent you a book from Bookstream.</p>
${bookLine(b)}
${view.note ? `<blockquote class="gift-note">${esc(view.note).replace(/\n/g, "<br>")}</blockquote>` : ""}
${error ? `<p class="gift-error" role="alert">${error}</p>` : ""}
<form method="post" action="/api/gift" class="gift-claim"><input type="hidden" name="c" value="${code}"><input type="hidden" name="access_token" value="">
<button class="btn primary">Open my gift</button></form>
<p class="small gift-acct">Have a Bookstream account? <a href="/account/?then=${encodeURIComponent(`/gift/?c=${code}`)}">Sign in first</a> and the book opens on every device where you sign in. Without one, it opens on this device.</p>
${JOIN}
${giverHere(code)}
<script>
(function () {
  var f = document.querySelector(".gift-claim");
  function signedIn() { var A = window.LiberAccount; if (A && A.signedIn()) { var p = document.querySelector(".gift-acct"); if (p) p.textContent = "Signed in as " + (A.email() || "you") + ": the book will open on every device where you sign in."; } }
  window.addEventListener("liber-account", signedIn); signedIn();
  f.addEventListener("submit", function (e) {
    var A = window.LiberAccount;
    if (!A || !A.signedIn() || !A.token || f.dataset.go) return;
    e.preventDefault();
    A.token().then(function (t) { if (t) f.access_token.value = t; }).catch(function () {}).then(function () { f.dataset.go = 1; f.submit(); });
  });
})();
</script>`;
}

// A signed-in giver on a device that didn't make the gift: their account lists it (account.js, bookstream:owned), so mark
// this device and load the page again as theirs. Not after "This gift is for me", and never twice (no cookies, no reload).
const giverHere = (code) => `<script>
(function () {
  if (/[?&](open|e)=1/.test(location.search)) return;
  try {
    var o = JSON.parse(localStorage.getItem("bookstream:owned") || "null");
    if (!o || !(o.given || []).some(function (g) { return g.code === ${js(code)}; })) return;
    var had = (document.cookie.match(/(?:^|; )bs_gave=([A-Za-z0-9.]+)/) || [])[1];
    document.cookie = "bs_gave=${code}" + (had ? "." + had.split(".").slice(0, ${GAVE_MAX - 1}).join(".") : "") + "; path=/; max-age=${GAVE_AGE}; secure; " + (top !== self ? "samesite=none; partitioned" : "samesite=lax");
    if (document.cookie.indexOf("bs_gave=${code}") >= 0) location.reload();
  } catch (e) {}
})();
</script>`;

const GONE = "This gift link isn't right. Check that you copied all of it, or ask the person who sent it.";

// GET /gift/?c=<code>
export async function giftPage(request, env, url) {
  const code = url.searchParams.get("c") || "";
  if (!GIFT_CODE.test(code)) return html(404, shell("Gift not found", `<h1>Gift not found</h1><p>${GONE}</p>`));
  const { status, data: view } = await edgeGift(env, { code }).catch(() => ({ status: 0, data: {} }));
  if (status === 404) return html(404, shell("Gift not found", `<h1>Gift not found</h1><p>${GONE}</p>`));
  const b = status === 200 && book(view.slug);
  if (!b) return html(502, shell("Something went wrong", `<h1>Something went wrong</h1><p>We couldn't look up this gift just now. Please try again in a minute.</p>`));
  if (view.refunded) return html(410, shell("Gift refunded", `<h1>This gift was refunded</h1>${bookLine(b)}<p>The purchase was refunded, so the gift can't be opened.</p>`));
  const sent = url.searchParams.get("sent") === "1";
  if (!view.paid) {
    // Stripe's webhook or the Lightning check can be a moment behind the buyer's redirect.
    const tries = +url.searchParams.get("try") || 0;
    const headers = new Headers();
    if (sent && tries < 10) headers.set("refresh", `2; url=/gift/?c=${code}&sent=1&try=${tries + 1}`);
    return html(sent ? 202 : 409, shell("Gift not ready", sent
      ? `<h1>Thank you!</h1>${bookLine(b)}<p>Your payment went through. Making your gift link…</p>`
      : `<h1>This gift isn't ready</h1>${bookLine(b)}<p>It hasn't been paid for yet. If you bought it, open the link from the end of checkout again in a minute.</p>`), headers);
  }
  // The page's address is the link people copy, so it is always the plain one.
  if (sent) return new Response(null, { status: 303, headers: { location: `/gift/?c=${code}`, "cache-control": "no-store" } });
  const asFriend = url.searchParams.get("open") === "1" || url.searchParams.get("e") === "1";
  if (!asFriend && gaveCodes(request).includes(code)) return html(200, shell(view.claimed ? "Your gift was opened" : "Your gift is ready to send", buyerView(url, b, view, code)));
  if (view.claimed) {
    const mine = (await heldSlugs(request, env)).includes(b.slug) || (sponsored(b) && (await isSponsor(request, env)));
    return html(200, shell("Gift opened", `<h1>This gift has been opened</h1>${bookLine(b)}
${mine ? `<p>It's on this device: <a class="btn primary" href="/${esc(b.slug)}/">Read it</a></p>`
  : `<p>Someone has already opened it. If that was you, open it on the device you used, or <a href="/account/?then=${encodeURIComponent(`/gift/?c=${code}`)}">sign in</a> with the account you used and press Open my gift again.</p>
<form method="post" action="/api/gift" class="gift-claim"><input type="hidden" name="c" value="${code}"><input type="hidden" name="access_token" value=""><button class="btn">Open my gift</button></form>
<script>(function(){var f=document.querySelector(".gift-claim");f.addEventListener("submit",function(e){var A=window.LiberAccount;if(!A||!A.signedIn()||!A.token||f.dataset.go)return;e.preventDefault();A.token().then(function(t){if(t)f.access_token.value=t;}).catch(function(){}).then(function(){f.dataset.go=1;f.submit();});});})();</script>`}
${giverHere(code)}`));
  }
  if (!opensHere(request, env, view)) {
    return html(451, shell("Available in the United States only", `<h1>Available in the United States only</h1>${bookLine(b)}<p>${esc(b.title)} is in the public domain in the United States, but still under copyright in many other countries, so Bookstream can open it only for readers in the US. The gift stays unopened.</p>`));
  }
  return html(200, shell(view.to ? `A gift for ${view.to}` : "A gift for you", gifteeView(b, view, code, url.searchParams.get("e") === "1" ? "That didn't work. Please try again." : "")));
}

// POST /api/gift  c=<code>[&access_token=]
export async function giftClaim(request, env, url) {
  if (request.method !== "POST") return new Response("Method not allowed.\n", { status: 405, headers: { allow: "POST" } });
  const f = new URLSearchParams(await request.text());
  const code = f.get("c") || "";
  if (!GIFT_CODE.test(code)) return html(404, shell("Gift not found", `<h1>Gift not found</h1><p>${GONE}</p>`));
  const back = (q = "") => new Response(null, { status: 303, headers: { location: `/gift/?c=${code}${q}`, "cache-control": "no-store" } });
  const { status, data: view } = await edgeGift(env, { code }).catch(() => ({ status: 0, data: {} }));
  if (status !== 200 || !paid(view.slug)) return back(status === 404 ? "" : "&e=1");
  if (!opensHere(request, env, view)) return back();
  const token = (f.get("access_token") || "").slice(0, 4096);
  const r = await edgeGift(env, { code, claim: true, ...(token ? { access_token: token } : {}) }).catch(() => ({ status: 0, data: {} }));
  if (r.status !== 200 || !r.data.ok) return back(r.status === 409 ? "" : "&e=1");
  const headers = new Headers({ location: `/books/${view.slug}/?gift=1`, "cache-control": "no-store" });
  for (const c of await passCookies([view.slug], request, env)) headers.append("set-cookie", c);
  return new Response(null, { status: 303, headers });
}
