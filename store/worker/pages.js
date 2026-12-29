// The HTML pages the Worker writes itself: the branded 404, the "not in your country" page (451) and the paywall (402).
// Ported unchanged from the Vercel middleware (store/middleware.js).

import { otherPrice } from "../prices.mjs";

export const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const money = (c) => "$" + (c / 100).toFixed(2);

export function unavailable(b) {
  const t = escHtml(b.title);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t} isn't available in your country · Bookstream</title>
<meta name="robots" content="noindex">
<link rel="stylesheet" href="/store.css">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
</head>
<body>
<main id="main">
<article class="about">
<p><a href="/books/${b.slug}/">${t}</a></p>
<h1>Available in the United States only</h1>
<p class="lede">${t} is in the public domain in the United States, but it is still under copyright in many other countries. So Bookstream can only offer it to readers in the US.</p>
<div class="actions"><a class="btn primary" href="/browse/">Browse other books</a><a class="btn" href="/books/${b.slug}/">About this edition</a></div>
</article>
</main>
</body>
</html>
`;
}

// mine: the book's slug and its retired slugs, any of which on the account opens the book.
// set: the pass on sale that opens the book too, or null.
export function paywall(b, path, mine, set) {
  const t = escHtml(b.title);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Keep reading ${t} · Bookstream</title>
<meta name="robots" content="noindex">
<link rel="stylesheet" href="/store.css">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
</head>
<body>
<main id="main">
<article class="about">
<p><a href="/${b.slug}/">${t}</a></p>
<h1>${(b.preview || []).length ? "You've finished the free preview" : "Read the full edition"}</h1>
<p class="lede">${escHtml(b.previewNote || ((b.preview || []).length ? "The rest of the book comes with the full edition." : "This book is a single chapter, so it has no free preview."))} Buy the full edition once and it's yours: read it here on any device, or download the .liber file to keep. No subscription, no DRM.</p>
<p class="restore"><strong>Already bought it?</strong> <a class="btn" id="restore" href="/account/?then=${encodeURIComponent(path)}">Sign in to open it</a></p>
<div class="actions">
<form class="buy" method="post" action="/api/checkout"><input type="hidden" name="book" value="${b.slug}"><button class="btn primary">Buy · ${money(b.price)}</button></form>
<a class="btn" href="/books/${b.slug}/">About this edition</a>
</div>
${b.sponsor === false ? "" : `<p class="small" data-not-sponsor hidden>${otherPrice(b) ? "Included for Sponsors." : "Sponsors read every $0.99 book free."} <a href="/membership/">See membership ›</a></p>`}${set ? `
<p class="small">The ${escHtml(set.title)} opens every ${escHtml(set.books)} book for ${set.months} months: ${money(set.price)}. <a href="/paths/${set.path}/#pass">See the pass ›</a></p>` : ""}
</article>
</main>
<script src="/account.js"></script>
<script>
(function () {
  var A = window.LiberAccount, a = document.getElementById("restore");
  if (!A || !A.signedIn() || !A.restorePurchases) return;
  /* Signed in: check the account straight away, and open the book if this account bought it or is a Sponsor. */
  var mine = ${JSON.stringify(mine)};
  function check() {
    a.textContent = "Checking your purchases…";
    A.restorePurchases().then(function (s) {
      var tried = false; try { tried = sessionStorage.getItem("bs-reopened") === location.pathname; sessionStorage.setItem("bs-reopened", location.pathname); } catch (e) {}
      if ((mine.some(function (x) { return s.indexOf(x) >= 0; }) || ${b.sponsor === false ? "false" : "A.sponsorHere()"}${b.pass ? ` || A.passHere(${JSON.stringify(b.pass)})` : ""}) && !tried) { location.reload(); return; }
      a.textContent = "No purchase of this book under " + A.email() + ". Check again";
    });
  }
  a.addEventListener("click", function (e) { e.preventDefault(); check(); });
  check();
})();
</script>
</body>
</html>
`;
}

export const NOT_FOUND = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found · Bookstream</title>
<meta name="robots" content="noindex">
<link rel="stylesheet" href="/store.css">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <a class="brand" href="/">Bookstream</a>
  <nav class="nav" aria-label="Main"><a href="/browse/">Browse</a><a href="/paths/">Paths</a><a href="/about/">About</a><a href="/help/">Help</a><a class="me-link" href="/account/" aria-label="Me: my books, notes and account">Me</a></nav>
  <form class="search" action="/search/" role="search"><input type="search" name="q" placeholder="Search titles, authors, genres" aria-label="Search books"><button aria-label="Search">Search</button></form>
</header>
<main id="main">
<article class="about">
<h1>Page not found</h1>
<p class="lede">There's no page at this address. It may have moved, or the link may be mistyped.</p>
<div class="actions"><a class="btn primary" href="/browse/">Browse books</a><a class="btn" href="/paths/">Reading paths</a><a class="btn" href="/">Home</a></div>
<p class="small">Looking for a particular book? Try the search above.</p>
</article>
</main>
</body>
</html>
`;

export const notFound = () => new Response(NOT_FOUND, {
  status: 404,
  headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" },
});
