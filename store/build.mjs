// Bookstream store build: assembles dist/ from catalog.json, the store pages, and the open
// Liber book sources in ../books (the books themselves stay in the open repo, unchanged).
// Node only, no packages. Run: node build.mjs
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const SITE = "https://bookstream.global";
const books = join(here, "..", "books");
const dist = join(here, "dist");
const cat = JSON.parse(readFileSync(join(here, "catalog.json"), "utf8"));

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (cents) => cents ? new Intl.NumberFormat("en-US", { style: "currency", currency: cat.currency }).format(cents / 100) : "Free";

// 1. The books: each streamed folder at the same path it had on liberfree.org, so redirected
//    paragraph links (#c001-p0001) and share links (?q=) land on the same line.
for (const b of cat.books) {
  cpSync(join(books, b.slug), join(dist, b.slug), { recursive: true });
  cpSync(join(books, b.slug + ".liber"), join(dist, b.slug + ".liber"));
  // Cookie-free visit counts (Vercel Web Analytics) on the streamed pages only; the book sources and
  // the downloadable .liber stay free of any script that phones home.
  for (const f of readdirSync(join(dist, b.slug))) {
    if (!f.endsWith(".html")) continue;
    const p = join(dist, b.slug, f);
    writeFileSync(p, readFileSync(p, "utf8").replace("</head>", '<script defer src="/_vercel/insights/script.js"></script>\n</head>'));
  }
}
// Map tiles the books' places layers point at (/tiles/...).
cpSync(join(books, "tiles"), join(dist, "tiles"), { recursive: true, filter: (p) => !p.endsWith(".md") });
// The extensions library data, mirrored so the reader's same-site lookup (/extensions/index.json) works.
// The library page itself stays on liberfree.org (vercel.json redirects /extensions/ there).
cpSync(join(books, "extensions"), join(dist, "extensions"), { recursive: true, filter: (p) => !p.endsWith("index.html") });

// The Liber reader app (shelf + offline), the same code liberfree.org serves at /read/, kept here at /shelf/.
// Browsers keep each site's storage apart, so this is a second shelf; each offers the other.
cpSync(join(books, "read"), join(dist, "shelf"), { recursive: true });
writeFileSync(join(dist, "shelf", "catalog.json"), JSON.stringify({
  about: "Free books from Bookstream.",
  books: cat.books.filter((b) => !b.price).map((b) => {
    const m = JSON.parse(readFileSync(join(books, b.slug, "book.json"), "utf8"));
    return { id: m.id, title: b.title, author: b.author, store: "Bookstream", liber: "/" + b.slug + ".liber" };
  }),
}, null, 2));

// 2. Store pages.
cpSync(join(here, "site"), dist, { recursive: true });

const page = (title, body, desc, depth) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<link rel="stylesheet" href="${depth}store.css">
<link rel="icon" href="${depth}favicon.svg" type="image/svg+xml">
<script defer src="/_vercel/insights/script.js"></script>
</head>
<body>
<header class="top"><a class="brand" href="${depth}">Bookstream</a><span class="tag">Books that are yours to keep</span></header>
${body}
<footer class="foot">
  <p><strong>Yours to keep.</strong> Every Bookstream book is a DRM-free <code>.liber</code> file: no account, no app, no lock. It opens in any web browser, and any Liber reader.</p>
  <p>Bookstream publishes and sells books in <a href="https://liberfree.org">Liber</a>, the open book format. Liber is an independent, open standard: any store can sell Liber books.</p>
  <p>We count visits without cookies or personal data.</p>
</footer>
</body>
</html>
`;

// Checkout slot: free books link straight to the file. A priced book renders a Buy button
// that posts to /api/checkout (a Stripe Checkout session, not built yet) with its Stripe price.
const buy = (b, depth) => b.price > 0
  ? `<form class="buy" method="post" action="/api/checkout"><input type="hidden" name="book" value="${esc(b.slug)}"><button class="btn primary">Buy · ${money(b.price)}</button></form>`
  : `<a class="btn" href="${depth}${b.slug}.liber" download>Download .liber</a>`;

const shelf = cat.books.map((b) => `
  <a class="card" href="books/${b.slug}/">
    <img src="${b.slug}/images/cover.svg" alt="${esc(b.title)} cover" width="600" height="900">
    <span class="t">${esc(b.title)}</span>
    <span class="a">${esc(b.author)}</span>
    <span class="p">${money(b.price)}</span>
  </a>`).join("");

writeFileSync(join(dist, "index.html"), page("Bookstream · Books that are yours to keep", `
<main class="shelf-wrap">
  <h1>Enhanced editions</h1>
  <p class="lede">Classic books with maps, pictures, audio and notes built in, one tap away from a clean page. Free to read, free to keep.</p>
  <div class="shelf">${shelf}
  </div>
</main>`, "Classic books with maps, pictures, audio and notes built in. DRM-free, yours to keep.", ""));

for (const b of cat.books) {
  const dir = join(dist, "books", b.slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), page(`${b.title} · ${b.author} · Bookstream`, `
<main class="book">
  <img class="cover" src="../../${b.slug}/images/cover.svg" alt="${esc(b.title)} cover" width="600" height="900">
  <div class="info">
    <h1>${esc(b.title)}</h1>
    <p class="by">${esc(b.author)}, ${esc(b.year)} · ${esc(b.edition)}</p>
    <p class="price" data-price="${b.price}" data-currency="${cat.currency}" data-stripe-price="${esc(b.stripePriceId || "")}">${money(b.price)}</p>
    <div class="actions">
      <a class="btn primary" href="../../${b.slug}/">Read now</a>
      ${buy(b, "../../")}
    </div>
    ${b.price ? "" : `<p class="keep"><a class="btn" href="https://liberfree.org/read/#add=${encodeURIComponent(SITE + "/" + b.slug + ".liber")}">Keep on this device</a>
      <span class="small">Saves the whole book in the free Liber reader, so it opens with no signal. Or keep it on <a href="../../shelf/#add=${encodeURIComponent("/" + b.slug + ".liber")}">Bookstream’s shelf</a>.</span></p>`}
    <p class="blurb">${esc(b.blurb)}</p>
    <h2>In this edition</h2>
    <ul class="features">${b.features.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
    <p class="small">Public-domain text. Enhancements are open source under CC BY 4.0; AI-written notes are labelled in the book.</p>
  </div>
</main>`, b.blurb, "../../"));
}

const n = readdirSync(dist).length;
console.log(`Bookstream: built ${cat.books.length} book pages into dist/ (${n} top-level entries)`);
