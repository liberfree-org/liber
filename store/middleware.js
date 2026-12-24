// Vercel Routing Middleware: a branded "Page not found" for addresses that don't exist.
// Book files are rewritten to Cloudflare R2 (vercel.json), and R2 answers a miss with its own bare
// "Object not found" page. So before the rewrite, any address whose first segment is neither a store page
// nor a book we publish gets Bookstream's 404 page, with HTTP status 404.
// Known books come from the same JSON files the store build reads, so a new book is known the moment it merges.
import catalog from "./catalog.json";
import upcoming from "./upcoming.json";
import pathsData from "./paths.json";
import previewBooks from "./preview-books.json";
import renamed from "./renamed.json";
import rightsData from "./rights.json";

const live = new Set(catalog.books.map((b) => b.slug));
// Books in review are known on preview deployments only (see preview-books.json).
if (process.env.VERCEL_ENV === "preview") for (const s of previewBooks.books) live.add(s);
const bookPages = new Set([...live, ...upcoming.books.map((b) => b.slug), ...pathsData.books.map((b) => b.slug)]);
const paths = new Set(pathsData.paths.map((p) => p.slug));
// Top-level store folders and files (store/site, store/build.mjs, Vercel's own).
const STORE = new Set(["browse", "authors", "genres", "series", "search", "about", "help", "account", "membership", "terms", "privacy", "quotes", "opds", "shelf", "covers", "extensions", "tiles", "api", "_vercel",
  "store.css", "store.js", "lightning.js", "favicon.svg", "favicon.ico", "apple-touch-icon.png", "catalog.json", "sitemap.xml", "robots.txt", "404.html", "index.html"]);

export const config = {
  // Pages and downloads, plus each book's data, pictures and audio, so territorial rights hold for every file of a book.
  // Store folders and top-level pictures, and every style, script, font and map tile, go straight through.
  matcher: ["/((?!_vercel/|api/|covers/|tiles/|shelf/)(?![^/]*\\.(?:jpg|jpeg|png|webp|gif|svg|avif|ico)$)(?!.*\\.(?:css|js|mjs|xml|txt|pmtiles|woff2?)$).*)"],
};
// Requests the matcher lets in only for the rights check: after it, they go straight on.
const ASSET = /\.(?:json|geojson|mp3|m4a|mp4|ogg|jpg|jpeg|png|webp|gif|svg|avif)$/i;

function known(pathname) {
  const parts = decodeURIComponent(pathname).split("/").filter(Boolean);
  if (!parts.length) return true;
  const [top, sub] = parts;
  if (top === "books") return !sub || bookPages.has(sub);
  if (top === "paths") return !sub || paths.has(sub);
  if (STORE.has(top)) return true;
  const file = top.match(/^(.+)\.(liber|epub)$/);
  if (file) return live.has(file[1]);
  return live.has(top);
}

// ---------- retired editions ----------
// A book replaced by another edition (renamed.json): its old addresses go to the new book, page by page.
function movedTo(pathname) {
  const p = decodeURIComponent(pathname);
  let m = p.match(/^\/books\/([^/]+)\/?$/);
  if (m && renamed.books[m[1]]) return `/books/${renamed.books[m[1]].to}/`;
  m = p.match(/^\/([^/]+?)(\.liber|\.epub)$/);
  if (m && renamed.books[m[1]]) return `/${renamed.books[m[1]].to}${m[2]}`;
  m = p.match(/^\/([^/]+)(?:\/(.*))?$/);
  if (!m || !renamed.books[m[1]]) return null;
  const r = renamed.books[m[1]];
  const page = (m[2] || "").split("#")[0];
  return `/${r.to}/${r.pages[page] || (page.startsWith("journey/") ? page : "")}`;
}
// A pass bought under an old slug opens the new edition.
const aliases = new Map();
for (const [old, r] of Object.entries(renamed.books)) aliases.set(r.to, [...(aliases.get(r.to) || []), old]);

// ---------- territorial rights ----------
// A book with `rights` in catalog.json (e.g. "US-ONLY": public domain in the US but not elsewhere) is sold and
// delivered only in the countries rights.json lists: its pages, chapters, .liber, .epub, data and audio answer
// 451 to anyone else. The country is Vercel's IP lookup (x-vercel-ip-country). On Vercel, an unknown country is
// refused (fail closed); local runs, which have no lookup, are let through. The store page (/books/<slug>/)
// stays open everywhere, with a note, so readers abroad learn why.
const territory = new Map(catalog.books.filter((b) => b.rights).map((b) => [b.slug, b]));
for (const [old, r] of Object.entries(renamed.books)) if (territory.has(r.to)) territory.set(old, territory.get(r.to));

function rightsSlug(pathname) {
  const p = decodeURIComponent(pathname);
  const file = p.match(/^\/([^/]+)\.(?:liber|epub)$/);
  if (file) return territory.has(file[1]) ? file[1] : null;
  const top = p.split("/").filter(Boolean)[0];
  return top && territory.has(top) ? top : null;
}

function allowedHere(request, b) {
  const country = (request.headers.get("x-vercel-ip-country") || "").toUpperCase();
  if (!country) return !process.env.VERCEL_ENV;
  return (rightsData.rights[b.rights] || []).includes(country);
}

function unavailable(b) {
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

// ---------- paid books ----------
// A priced book's store page, contents page and free preview chapters stay open to everyone; its other
// chapters and its .liber file need a pass: a cookie the purchase endpoints sign (api/_pass.js).
// No DRM: once bought, the .liber file is the reader's to keep, and it opens anywhere without an account.
const paid = new Map(catalog.books.filter((b) => b.price > 0).map((b) => [b.slug, b]));

function lockedSlug(pathname) {
  const p = decodeURIComponent(pathname);
  const file = p.match(/^\/([^/]+)\.liber$/);
  if (file) return paid.has(file[1]) ? file[1] : null;
  const ch = p.match(/^\/([^/]+)\/(ch-\d+\.html)$/);
  if (!ch || !paid.has(ch[1])) return null;
  return (paid.get(ch[1]).preview || []).includes(ch[2]) ? null : ch[1];
}

const enc = new TextEncoder();
async function owns(request, slug) {
  const m = (request.headers.get("cookie") || "").match(/(?:^|;\s*)bs_pass=([A-Za-z0-9_-]+)\.([0-9a-f]{64})/);
  const secret = process.env.PASS_SECRET;
  if (!m || !secret) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const sig = new Uint8Array(m[2].match(/../g).map((h) => parseInt(h, 16)));
  if (!(await crypto.subtle.verify("HMAC", key, sig, enc.encode(m[1])))) return false;
  try {
    const body = JSON.parse(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")));
    return Array.isArray(body.s) && [slug, ...(aliases.get(slug) || [])].some((x) => body.s.includes(x));
  } catch (e) { return false; }
}

const money = (c) => "$" + (c / 100).toFixed(2);
const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function paywall(b, path) {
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
<h1>You've finished the free preview</h1>
<p class="lede">${escHtml(b.previewNote || "The rest of the book comes with the full edition.")} Buy the full edition once and it's yours: read it here on any device, or download the .liber file to keep. No subscription, no DRM.</p>
<p class="restore"><strong>Already bought it?</strong> <a class="btn" id="restore" href="/account/?then=${encodeURIComponent(path)}">Sign in to open it</a></p>
<div class="actions">
<form class="buy" method="post" action="/api/checkout"><input type="hidden" name="book" value="${b.slug}"><button class="btn primary">Buy · ${money(b.price)}</button></form>
<a class="btn" href="/books/${b.slug}/">About this edition</a>
</div>
</article>
</main>
<script src="/account.js"></script>
<script>
(function () {
  var A = window.LiberAccount, a = document.getElementById("restore");
  if (!A || !A.signedIn() || !A.restorePurchases) return;
  /* Signed in: check the account's purchases straight away, and open the book if this account bought it. */
  var mine = ${JSON.stringify([b.slug, ...(aliases.get(b.slug) || [])])};
  function check() {
    a.textContent = "Checking your purchases…";
    A.restorePurchases().then(function (s) {
      var tried = false; try { tried = sessionStorage.getItem("bs-reopened") === location.pathname; sessionStorage.setItem("bs-reopened", location.pathname); } catch (e) {}
      if (mine.some(function (x) { return s.indexOf(x) >= 0; }) && !tried) { location.reload(); return; }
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

export default async function middleware(request) {
  const url = new URL(request.url);
  const moved = movedTo(url.pathname);
  if (moved) return Response.redirect(new URL(moved + url.search, url), 308);
  const r = rightsSlug(url.pathname);
  if (r && !allowedHere(request, territory.get(r))) {
    const html = !/\.[a-z0-9]+$/i.test(url.pathname) || url.pathname.endsWith(".html");
    return new Response(html ? unavailable(territory.get(r)) : "Not available in your country.\n", {
      status: 451,
      headers: { "content-type": html ? "text/html; charset=utf-8" : "text/plain; charset=utf-8", "cache-control": "private, no-store", vary: "x-vercel-ip-country" },
    });
  }
  if (ASSET.test(url.pathname)) return; // data and audio: the rights check was all they needed
  const lock = lockedSlug(url.pathname);
  if (lock && !(await owns(request, lock))) {
    const b = paid.get(lock);
    if (url.pathname.endsWith(".liber")) return Response.redirect(new URL(`/books/${lock}/`, url), 303);
    return new Response(paywall(b, url.pathname), {
      status: 402,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
    });
  }
  if (known(url.pathname)) return; // carry on: store page, or a book file on R2
  return new Response(PAGE, {
    status: 404,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" },
  });
}

const PAGE = `<!doctype html>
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
