// Bookstream store build: assembles dist/ from catalog.json (finished books), upcoming.json (planned
// titles), paths.json (reading paths), the store pages, and the open Liber book sources in ../books.
// Node only, no packages. Run: node build.mjs   (SHOW_SOON=0 hides planned titles; production does by default)
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { gate } from "./gate.mjs";
import { buildOpds } from "./opds.mjs";
import { buildEpub } from "../tools/epub/liber2epub.mjs";
import { pull, mediaFolders } from "../tools/media.mjs";
import { terms, privacy } from "./legal.mjs";
import { isOutside, problems } from "./outside.mjs";
import { isPrivate, isOurs, otherPrice, passBooks, passOnSale, problems as priceProblems } from "./prices.mjs";
import { COUNT, MAP_CODE, mapTemplate, streamBook } from "./stream.mjs";
import { AWARD, WINNERS, monthName } from "../tools/site/award.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const booksDir = join(here, "..", "books");
const dist = join(here, "dist");
const read = (f) => JSON.parse(readFileSync(join(here, f), "utf8"));
const cat = read("catalog.json");
// Territorial rights (rights.json): the middleware and the purchase endpoints enforce them; the build checks every
// `rights` value is one they know, so a typo can't quietly sell a book worldwide, and tells readers on the book page.
const RIGHTS = read("rights.json").rights;
{
  const bad = cat.books.filter((b) => b.rights !== undefined && !RIGHTS[b.rights]);
  if (bad.length) throw new Error(`catalog.json: unknown rights value on ${bad.map((b) => `${b.slug} (${JSON.stringify(b.rights)})`).join(", ")}. Known: ${Object.keys(RIGHTS).join(", ")} (store/rights.json).`);
  const n = cat.books.filter((b) => b.rights).length;
  if (n) console.log(`Rights: ${n} books limited by territory (${Object.keys(RIGHTS).map((k) => `${k}: ${cat.books.filter((b) => b.rights === k).length}`).join(", ")})`);
}
// Sponsors read every $0.99 book free. A book at another price must say whether they do ("sponsor": true or false), so a new
// title at a higher price is never given away by accident.
{
  const bad = cat.books.filter((b) => b.price > 0 && b.price !== 99 && typeof b.sponsor !== "boolean");
  if (bad.length) throw new Error(`catalog.json: ${bad.map((b) => b.slug).join(", ")}: not $0.99, so set "sponsor" to true (free for Sponsors) or false.`);
}
// Books by other authors (outside.mjs). They are under copyright, so their files are published from a private repository;
// here is only store/outside/<slug>.json, a copy of the book's book.json. While one is on sale, the approved wording
// about these books shows (authorsOn). A book held as "Coming soon" (ready.mjs) doesn't count.
const launch = read("outside.json");
{
  const bad = problems(cat.books, launch, { has: (slug) => existsSync(join(here, "outside", slug + ".json")), isPublic: (slug) => existsSync(join(booksDir, slug)) });
  if (bad.length) throw new Error(`Books by other authors: not publishing.\n  ${bad.join("\n  ")}`);
}
const authorsOn = cat.books.some(isOutside);
// Our own books at other prices, and passes (prices.mjs, prices.json).
const prices = read("prices.json");
{
  const bad = priceProblems(cat.books, prices, { paths: read("paths.json").paths.map((p) => p.slug), has: (slug) => existsSync(join(here, "outside", slug + ".json")), isPublic: (slug) => existsSync(join(booksDir, slug)) });
  if (bad.length) throw new Error(`Prices and passes: not publishing.\n  ${bad.join("\n  ")}`);
}
const pricesVary = cat.books.some(otherPrice);
const privateOn = cat.books.some(isPrivate);
const passSold = (slug) => passOnSale(cat.books, prices, slug);
const anyPass = prices.passes.some((p) => passSold(p.slug));
const publicBooks = cat.books.filter((b) => !isPrivate(b));
const bookJson = (slug) => JSON.parse(readFileSync(cat.books.some((b) => b.slug === slug && isPrivate(b)) ? join(here, "outside", slug + ".json") : join(booksDir, slug, "book.json"), "utf8"));
// "$0.99 a book" on a list page, or what is true when the list has books at other prices.
const each = (list, ours = "$0.99 a book") => !list.some(otherPrice) ? ours : list.every(otherPrice) ? "the price is on each book's page" : "most books $0.99";
const usOnly = (b) => b.rights === "US-ONLY";
const upcoming = read("upcoming.json");
const pathsData = read("paths.json");
const descs = read("descriptions.json").books; // long descriptions: Standard Ebooks (CC0) or written for 7reads
const notes = read("notes.json").books; // "Why it matters" notes from 7reads Book of the Day (AI-assisted, labelled)
// Planned titles show on previews so the store can be tested at scale; production shows finished books only.
const SHOW_SOON = process.env.SHOW_SOON ? process.env.SHOW_SOON === "1" : process.env.VERCEL_ENV !== "production";

// BOOKS_ON_R2=1: the book files (folders, .liber, .epub, map tiles) are published to Cloudflare R2 by the
// "Publish books" GitHub Action, and bookstream.global rewrites those paths there. The Vercel build then
// makes only the store pages. Without the flag (the Action, local runs) it builds everything.
const BOOKS_ON_R2 = process.env.BOOKS_ON_R2 === "1";
// Pictures, covers and map tiles are not in git: fetch them from R2 by fingerprint (tools/media.mjs).
// Store covers always; every book's pictures only when this build makes the books.
await pull(BOOKS_ON_R2 ? [join(here, "site", "covers")] : mediaFolders().map((f) => join(here, "..", f)));
// Framed (the Bookstream connector in Claude, whose sandbox blocks new tabs and Stripe refuses frames): same-site
// "new tab" links open in place; other sites and checkout go to the parent (store/worker/mcp.js), which asks
// Claude to open them in the browser (ui/open-link). Unframed pages are unchanged.
const FRAMED = `<script>(function(){if(top===self)return;function out(u){parent.postMessage({bookstream:"open-link",url:u},"*")}` +
  `addEventListener("click",function(e){var a=e.target.closest&&e.target.closest('a[target="_blank"]');if(!a)return;` +
  `if(a.origin===location.origin){a.target="_self";return}e.preventDefault();out(a.href)},true);` +
  `addEventListener("submit",function(e){var f=e.target;if(!f.matches||!f.matches("form.buy"))return;e.preventDefault();` +
  `var k=f.elements.pass?"pass":"book";out(location.origin+"/api/checkout?"+k+"="+encodeURIComponent(f.elements[k].value))},true)})()</script>`;
const ANALYTICS = '<script defer src="/_vercel/insights/script.js"></script>';
// The same for a reading path's page: adds one to the path's daily total. Which path, nothing about the reader.
const pathCount = (slug) => `<script>if(!navigator.webdriver)try{navigator.sendBeacon("/api/count",'${JSON.stringify({ slug, kind: "path" })}')}catch(e){}</script>`;
const FEATURES = { map: "Story map", pictures: "Illustrated", audio: "Read to me", "original-language": "Original language" };
const ERAS = [[500, "Ancient world"], [1499, "Middle Ages"], [1699, "1500s and 1600s"], [1799, "1700s"], [1849, "1800 to 1849"], [1899, "1850 to 1899"], [1930, "1900 to 1930"], [9999, "New books"]];
const era = (y) => ERAS.find(([max]) => y <= max)[1];
// `year` is the edition's year (for a translation, the translation's); `written`, when set, is when the work itself
// first appeared. Era, sorting and the year shown go by the work, so Meditations is ancient, not 1862.
const workYear = (b) => b.written ?? b.year;
const yearLine = (b) => yearLabel(workYear(b)) + (b.written != null && b.written !== b.year ? ` · this translation ${b.year}` : "");
const yearLabel = (y) => (y < 0 ? `c. ${-y} BC` : y < 1000 ? `c. ${y}` : String(y));
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (cents) => (cents ? new Intl.NumberFormat("en-US", { style: "currency", currency: cat.currency }).format(cents / 100) : "Free");
const qs = (o) => "?" + new URLSearchParams(o).toString();

// ---------- one list of every book the store knows ----------
const all = new Map();
for (const b of upcoming.books) all.set(b.slug, { ...b, status: "soon" });
for (const b of pathsData.books) if (!all.has(b.slug)) all.set(b.slug, { ...b, status: "soon" });
for (const b of cat.books) all.set(b.slug, { ...(all.get(b.slug) || {}), ...b, status: "live" });
const short = (t, n = 280) => { t = String(t || ""); if (t.length <= n) return t; const cut = t.slice(0, n); const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! ")); return end > 80 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(" ")) + "…"; };
for (const b of all.values()) { const d = descs[b.slug]; if (d && !b.blurb) { b.description = d.text; b.descSource = d.source; b.summary ||= d.text; } }
for (const b of all.values()) if (b.summary) b.summary = short(b.summary, 420);
const books = [...all.values()].map((b) => ({ ...b, era: era(workYear(b)), genres: b.genres || [], features: b.features || [] }));
const live = books.filter((b) => b.status === "live");
const shown = books.filter((b) => b.status === "live" || SHOW_SOON);
const bySlug = new Map(books.map((b) => [b.slug, b]));
// For path progress (site/progress.js): a path's books in order, each with the retired editions it replaced ("new|old").
const wasOf = (slug) => Object.entries(read("renamed.json").books).filter(([, r]) => r.to === slug).map(([old]) => old);
const pathBooks = (p) => p.steps.map((s) => [s.book, ...wasOf(s.book)].join("|")).join(" ");
const finishButton = (slug, cls = "") => `<button class="btn ${cls}pg-finish" type="button" data-finish="${esc(slug)}"${wasOf(slug).length ? ` data-was="${esc(wasOf(slug).join(" "))}"` : ""} hidden>Mark as finished</button>`;
const pathsFor = (slug) => pathsData.paths.filter((p) => p.steps.some((s) => s.book === slug));
// Series in reading order (series.json): only live books show, and a series shows once two of its books are live.
const series = read("series.json").series.map((x) => ({ ...x, items: x.books.filter(([slug]) => bySlug.get(slug)?.status === "live").map(([slug, n]) => ({ b: bySlug.get(slug), n })) }))
  .filter((x) => x.items.length >= 2);
const seriesOf = new Map(series.flatMap((x) => x.items.map((it, i) => [it.b.slug, { x, it, i }])));
// "Book 2 of 6 in The Chronicles of Barsetshire" (or "Book 8 in Tarzan" for open series, "In …" when unnumbered).
const seriesLabel = ({ x, it }) => (it.n ? `Book ${it.n}${x.total ? ` of ${x.total}` : ""} in ` : "In ") + x.title;

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

if (!BOOKS_ON_R2) {
// ---------- 0. pack every .liber here (they're build outputs, not committed), then the libercheck gate:
// Bookstream never publishes a book that fails the Liber spec, checked as a folder and as the packed file. ----------
{
  const t = Date.now();
  const failed = await gate(publicBooks.map((b) => b.slug), { booksDir, idsDir: join(here, "..", "catalog", "ids"), dist });
  if (failed.length) {
    console.error("libercheck: not publishing. These books fail the Liber spec:\n\n" + failed.join("\n\n"));
    process.exit(1);
  }
  console.log(`libercheck: ${publicBooks.length} books pass (${((Date.now() - t) / 1000).toFixed(0)} s).`);
}
}
// Every live book needs a cover: images/cover.jpg in the book and a 600 x 900 store copy.
{
  const noCover = cat.books.filter((b) => !existsSync(join(here, "site", "covers", b.slug + ".jpg")) || !bookJson(b.slug).cover).map((b) => b.slug);
  if (noCover.length) { console.error(`covers: not publishing. No cover for ${noCover.join(", ")}. Run: node tools/covers/make-covers.mjs <slug>`); process.exit(1); }
}

// ---------- 1. the books, at the same paths they had on liberfree.org ----------
for (const b of BOOKS_ON_R2 ? [] : publicBooks) streamBook(b, booksDir, dist);
// Books still in review (preview-books.json) are copied into preview builds only, so a pull request's
// preview link can show a book before it is in the catalog. Production never serves them from here.
if (process.env.VERCEL_ENV === "preview") {
  const review = read("preview-books.json").books;
  await pull(review.map((slug) => join(booksDir, slug))); // their pictures, from R2 by fingerprint
  for (const slug of review) {
    cpSync(join(booksDir, slug), join(dist, slug), { recursive: true });
    console.log(`preview: copied ${slug}`);
  }
}
// The classic edition: an EPUB of every free book, for reading apps that can't open Liber books yet
// (Apple Books, Kobo, KOReader, Thorium). It points readers back to the enhanced edition here.
const SITE = "https://bookstream.global";
const epubs = new Set();
{
  const t = Date.now();
  for (const b of cat.books) {
    if (b.price) continue;
    epubs.add(b.slug); // the OPDS feed links every free book's EPUB, wherever it's hosted
    if (BOOKS_ON_R2) continue;
    const r = buildEpub(join(booksDir, b.slug), { web: `${SITE}/${b.slug}/`, store: "Bookstream" });
    writeFileSync(join(dist, b.slug + ".epub"), r.bytes);
  }
  console.log(`EPUB classic editions: ${epubs.size} books in ${((Date.now() - t) / 1000).toFixed(1)} s`);
}
if (!BOOKS_ON_R2) cpSync(join(booksDir, "tiles"), join(dist, "tiles"), { recursive: true, filter: (p) => !p.endsWith(".md") });
cpSync(join(booksDir, "extensions"), join(dist, "extensions"), { recursive: true, filter: (p) => !p.endsWith("index.html") });

// The Liber reader app (shelf + offline), the same code liberfree.org serves at /read/, kept here at /shelf/.
// Browsers keep each site's storage apart, so this is a second shelf; each offers the other.
// (Restored: PR 43 dropped it by accident.)
cpSync(join(booksDir, "read"), join(dist, "shelf"), { recursive: true });
for (const f of MAP_CODE) cpSync(join(mapTemplate(booksDir), f), join(dist, "shelf", "map", f)); // kept books get the newest map code (see shelf sw.js)
{ // Same app as liberfree.org/read; here it is Bookstream's shelf, so the tab says so.
  const f = join(dist, "shelf", "index.html");
  writeFileSync(f, readFileSync(f, "utf8").replace(/<title>[^<]*<\/title>/, "<title>Your shelf · Bookstream</title>").replace("<h1>LIBER</h1>", "<h1>BOOKSTREAM</h1>")
    .replace("Your books, kept on this device. They open with no signal.", "Your books, kept on this device. They open with no signal. Runs on the free, open <a href=\"https://liberfree.org\">Liber</a> reader.")
    // The shelf is for Members (Charlie, 12-23): signed out, it leads to the Account page and back. Checked on the device,
    // so a Member's shelf opens with no signal.
    .replace("</head>", `<script>try { if (!localStorage.getItem("bookstream:session")) location.replace("/account/?then=" + encodeURIComponent("/shelf/" + location.hash) + "&why=shelf"); } catch (e) {}</script>\n</head>`));
}
writeFileSync(join(dist, "shelf", "catalog.json"), JSON.stringify({
  about: "Free books from Bookstream.",
  books: cat.books.filter((b) => !b.price).map((b) => {
    const m = JSON.parse(readFileSync(join(booksDir, b.slug, "book.json"), "utf8"));
    return { id: m.id, title: b.title, author: b.author, store: "Bookstream", liber: "/" + b.slug + ".liber" };
  }),
}, null, 2));
cpSync(join(here, "site"), dist, { recursive: true });

// ---------- public catalog feed (OPDS 2.0, plus 1.2 for older apps) ----------
// Feed links are absolute: production uses bookstream.global; previews use their own URL so they can be tested.
const BASE = process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production" && process.env.VERCEL_URL ? "https://" + process.env.VERCEL_URL : SITE;
const opdsStats = buildOpds({
  dist, base: BASE, store: cat.store, currency: cat.currency, paths: pathsData.paths, features: FEATURES,
  books: live, epubs, covers: join(here, "site", "covers"), searchIndex: join(here, "api", "_opds-index.json"),
  manifest: new Map(cat.books.map((b) => [b.slug, bookJson(b.slug)])),
});
console.log(`OPDS: ${opdsStats.books} books, ${opdsStats.paths} paths, ${opdsStats.v2} OPDS 2.0 feeds, ${opdsStats.v1} OPDS 1.2 feeds`);

// Search and browse data: small enough to ship whole (about 25 KB at 130 titles).
writeFileSync(join(dist, "catalog.json"), JSON.stringify({
  store: cat.store,
  books: shown.map((b) => ({ s: b.slug, t: b.title, a: b.author, y: workYear(b), e: b.era, r: seriesOf.get(b.slug)?.x.title, g: b.genres, f: b.features, live: b.status === "live", d: short(b.blurb || b.summary || "", 200) })),
  // Reading paths, for the Account and My reading journey pages. x: titles of books on the path that aren't in the list above.
  paths: pathsData.paths.map((p) => ({ s: p.slug, t: p.title, b: p.steps.map((x) => x.book), x: Object.fromEntries(p.steps.filter((x) => !shown.includes(bySlug.get(x.book))).map((x) => [x.book, bySlug.get(x.book).title])) })),
  // Retired editions (renamed.json): the Account page shows them as the book that replaced them.
  renamed: Object.fromEntries(Object.entries(read("renamed.json").books).map(([old, r]) => [old, { to: r.to, pages: r.pages || {} }])),
}));

// ---------- page parts ----------
// Link previews and search engines: canonical address, Open Graph (LinkedIn, iMessage, Slack, X) and schema.org data.
const page = ({ title, desc, body, depth, noindex, path, image, type = "website", ld }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:site_name" content="Bookstream">
<meta property="og:type" content="${type}">
${path != null ? `<link rel="canonical" href="${SITE}/${path}">\n<meta property="og:url" content="${SITE}/${path}">\n` : ""}${image ? `<meta property="og:image" content="${image.url}">\n<meta property="og:image:width" content="${image.w}">\n<meta property="og:image:height" content="${image.h}">\n<meta property="og:image:alt" content="${esc(image.alt)}">\n` : ""}<meta name="twitter:card" content="summary">\n${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>\n` : ""}${noindex ? '<meta name="robots" content="noindex">\n' : ""}<link rel="stylesheet" href="${depth}store.css">
${FRAMED}
<link rel="icon" href="${depth}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${depth}apple-touch-icon.png">
<link rel="alternate" type="application/opds+json" href="${SITE}/opds/catalog.json" title="Bookstream catalog (OPDS)">
${ANALYTICS}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top">
  <a class="brand" href="${depth}">Bookstream</a>
  <nav class="nav" aria-label="Main"><a href="${depth}browse/">Browse</a><a href="${depth}paths/">Paths</a><a href="${depth}about/">About</a><a href="${depth}help/">Help</a><a class="me-link" href="${depth}account/" aria-label="Me: my books, notes and account">Me</a></nav>
  <form class="search" action="${depth}search/" role="search"><input type="search" name="q" placeholder="Search titles, authors, genres" aria-label="Search books"><button aria-label="Search">Search</button></form>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
  <p><strong>Yours to keep.</strong> Every Bookstream book is a DRM-free <code>.liber</code> file: no account, no app, no lock. It opens in any web browser, and any Liber reader.</p>
  <p>Bookstream publishes books in <a href="https://liberfree.org">Liber</a>, the open book format: classics in enhanced editions at $0.99 each, with the first chapters free to read, and more coming. Liber is an independent, open standard: any store can sell Liber books.</p>
  <p><a href="${depth}about/">About Bookstream</a> · <a href="${depth}membership/">Membership</a> · <a href="${depth}help/">Help: how to read, keep and sync books</a> · <a href="${depth}terms/">Terms</a> · <a href="${depth}privacy/">Privacy</a></p>
</footer>
</body>
</html>
`;

// A cover: the book's own for finished books, a typeset placeholder for planned ones.
const hue = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
// Covers come in 400/600/900 px widths, WebP with JPEG fallback, so phones (3x) and laptops (2x)
// get a sharp picture without downloading more than they show. <slug>.jpg (600) is also the OPDS image.
const coverSizes = (cls) => cls === "cover" ? "15rem" : "(max-width: 40rem) 45vw, 11rem";
const coverSet = (depth, slug, ext) => [400, 600, 900].map((w) => `${depth}covers/${slug}${w === 600 ? "" : "-" + w}.${ext} ${w}w`).join(", ");
// Covers below the first screen load lazily; the first ones (eager) load at once, so they never show blank.
const lazy = (eager) => (eager ? 'fetchpriority="high"' : 'loading="lazy"');
const coverImg = (b, depth, cls, eager) => existsSync(join(here, "site", "covers", `${b.slug}-900.webp`))
  ? `<picture><source type="image/webp" srcset="${coverSet(depth, b.slug, "webp")}" sizes="${coverSizes(cls)}"><img class="cv ${cls}" src="${depth}covers/${b.slug}.jpg" srcset="${coverSet(depth, b.slug, "jpg")}" sizes="${coverSizes(cls)}" alt="${esc(b.title)} cover" width="600" height="900" ${lazy(eager)}></picture>`
  : `<img class="cv ${cls}" src="${depth}covers/${b.slug}.jpg" alt="${esc(b.title)} cover" width="600" height="900" ${lazy(eager)}>`;
const cover = (b, depth, cls = "", eager = false) => b.status === "live"
  ? coverImg(b, depth, cls, eager)
  : `<span class="cv ph ${cls}" style="--h:${hue(b.slug)}" aria-hidden="true"><b>${esc(b.title)}</b><i>${esc(b.author)}</i></span>`;

// A single-chapter book has no free chapters, only its front pages and contents (worker/gate.js), so it can't promise a preview.
const freeChapters = (b) => (b.preview || []).length;
const openLabel = (b, preview) => (!b.price ? "Read now" : freeChapters(b) ? preview : "Look inside");
const previewLine = (b) => b.previewNote || ["This book is a single chapter, so it has no free preview.", "The first chapter is free to read."][freeChapters(b)] || "The first chapters are free to read.";
const card = (b, depth) => `<a class="card${b.status === "live" ? "" : " soon"}" href="${depth}books/${b.slug}/" data-s="${b.slug}">
    ${cover(b, depth)}
    <span class="t">${esc(b.title)}</span>
    <span class="a">${esc(b.author)}</span>
    <span class="p">${b.status === "live" ? money(b.price) : "Coming soon"}</span>
  </a>`;

// The 600 x 900 store cover as a link-preview picture (live books only; planned ones have no cover yet).
const coverMeta = (b) => b && b.status === "live" ? { url: `${SITE}/covers/${b.slug}.jpg`, w: 600, h: 900, alt: `${b.title} cover` } : null;
// schema.org Book: lets search engines show the author, year and "free" with the result.
const bookLd = (b) => ({
  "@context": "https://schema.org", "@type": "Book",
  name: b.title, url: `${SITE}/books/${b.slug}/`, image: `${SITE}/covers/${b.slug}.jpg`,
  // A plain name (or names joined with "; ") becomes a Person; a credit line ("Dickens, Gaskell … and others") stays text.
  ...(isCredit(b.author) ? { creditText: b.author } : { author: b.author.split("; ").map((name) => ({ "@type": "Person", name })) }),
  datePublished: workYear(b) > 0 ? String(workYear(b)).padStart(4, "0") : undefined,
  // Every edition here is in English; the catalog's `lang` is the original language.
  inLanguage: "en", description: b.blurb || b.summary || undefined, genre: b.genres,
  bookFormat: "https://schema.org/EBook", isAccessibleForFree: !b.price,
  offers: { "@type": "Offer", price: (b.price / 100).toFixed(2), priceCurrency: cat.currency, availability: "https://schema.org/InStock", url: `${SITE}/books/${b.slug}/`,
    ...(b.rights ? { eligibleRegion: RIGHTS[b.rights].map((name) => ({ "@type": "Country", name })) } : {}) },
  publisher: isOutside(b) ? { "@type": "Person", name: b.outside.publisher } : { "@type": "Organization", name: "Bookstream" },
});
const isCredit = (a) => /\band others\b|\bwritten by\b/.test(a);
const surname = (a) => a.replace(/\(.*?\)/g, "").replace(/,? (Jr|Sr)\.?$/, "").trim().split(" ").pop();
// A filter with one or two books is clutter at this size: genres and features show from three books up.
const MIN_FACET = 3;
const genreSize = shown.flatMap((b) => b.genres).reduce((m, g) => m.set(g, (m.get(g) || 0) + 1), new Map());
// Author and genre pages: plain addresses that search engines index (/authors/jane-austen/, /genres/adventure/).
const slugify = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const personName = (a) => a.replace(/\s*\(.*?\)/g, "").trim(); // "Andrew Lang (editor)" -> "Andrew Lang"
const people = (b) => isCredit(b.author) ? [] : b.author.split("; ").map(personName);
const authorHref = (name, depth) => `${depth}authors/${slugify(name)}/`;
const genreHref = (g, depth) => `${depth}genres/${slugify(g)}/`;
const genreChips = (gs, depth) => gs.filter((g) => genreSize.get(g) >= MIN_FACET).map((g) => `<a class="chip" href="${genreHref(g, depth)}">${esc(g)}</a>`).join("");
// The byline with each person linked to their page; a credit line stays plain text.
const byline = (b, depth) => isCredit(b.author) ? esc(b.author)
  : b.author.split("; ").map((a) => `<a href="${authorHref(personName(a), depth)}">${esc(a)}</a>`).join(", ");
const chips = (items, depth) => items.map(([label, q]) => `<a class="chip" href="${depth}browse/${qs(q)}">${esc(label)}</a>`).join("");
const genreCounts = () => { const m = new Map(); for (const b of shown) for (const g of b.genres) m.set(g, (m.get(g) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };

// Cover art credit, from book.json coverArt (type-only covers have none).
const coverCredit = (slug) => {
  const c = bookJson(slug).coverArt;
  if (!c) return "";
  const what = `<i>${esc(c.title)}</i>, ${esc(c.artist)}${c.year ? `, ${esc(c.year)}` : ""}`;
  return `<p class="small credit">Cover: ${c.source ? `<a href="${esc(c.source)}" rel="noopener">${what}</a>` : what}.${isPrivate(bySlug.get(slug)) ? "" : " Public domain."}</p>`;
};

// ---------- home ----------
const dayIndex = (d, n) => Math.floor(d / 86400000) % n;
const botdCard = (b, depth, label, eager = false) => `<div class="botd-card">
    <a href="${depth}books/${b.slug}/">${cover(b, depth, "", eager)}</a>
    <div>
      <p class="kicker">${esc(label)}</p>
      <h2><a href="${depth}books/${b.slug}/">${esc(b.title)}</a></h2>
      <p class="by">${esc(b.author)}, ${yearLine(b)}</p>
      <p>${esc(b.blurb || b.summary || "")}</p>
      <div class="actions"><a class="btn primary" href="${depth}${b.slug}/" target="_blank" rel="noopener">${openLabel(b, "Read the free preview")}</a><a class="btn" href="${depth}books/${b.slug}/">About this edition</a></div>
    </div>
  </div>`;
const botdToday = live[dayIndex(Date.now(), live.length)];
const readyCount = (p) => p.steps.filter((s) => bySlug.get(s.book)?.status === "live").length;
// Home shows finished paths first, then the ones with the largest share of books ready, so a long path that is
// mostly "Coming soon" never beats a short one you can read right through. Ties go to the path with more books ready.
// paths.json "lead" names one path to put first, whatever its share, and moves the row to the top of the home page.
const readyShare = (p) => readyCount(p) / p.steps.length;
const leadPath = pathsData.lead ? pathsData.paths.find((p) => p.slug === pathsData.lead) : null;
if (pathsData.lead && !leadPath) throw new Error(`paths.json: "lead" is "${pathsData.lead}", which isn't the slug of a path.`);
const homePaths = pathsData.paths.map((p, i) => [p, i]).sort((a, b) => (b[0] === leadPath) - (a[0] === leadPath) || readyShare(b[0]) - readyShare(a[0]) || readyCount(b[0]) - readyCount(a[0]) || a[1] - b[1]).map(([p]) => p).slice(0, 3);
const pathCard = (p, depth) => {
  const bs = p.steps.map((s) => bySlug.get(s.book)).filter(Boolean);
  const ready = bs.filter((b) => b.status === "live").length;
  return `<a class="path-card" href="${depth}paths/${p.slug}/">
    <span class="kicker">${p.steps.length} ${p.steps.length === 1 ? "book" : "books"}${p.filling ? " · filling in" : ""}${ready ? ` · ${ready} ready` : ""}</span>
    <span class="pt">${esc(p.title)}</span>
    <span class="pg-count" data-pg-count data-books="${esc(pathBooks(p))}" hidden></span>
    ${p.goal ? `<span class="pg">${esc(p.goal)}</span>` : ""}
    <span class="pl">${bs.slice(0, 3).map((b) => esc(b.title)).join(" · ")}${bs.length > 3 ? " …" : ""}</span>
  </a>`;
};

// Winners of The Liber Award that Bookstream sells, newest first (books/award/winners.json). The newest leads the home page;
// from the second winner on, they also get a shelf.
const awarded = WINNERS.map((w) => ({ ...w, book: bySlug.get(w.bookstream) })).filter((w) => w.book?.status === "live");
const awardLabel = (w) => `${AWARD}, ${monthName(w.month)} · ${w.kind}`;

// The home page shows shelves, not the whole catalog (534 covers made it 18,000 px tall): the newest books
// (catalog.json is in the order books arrived), then a row per big genre in featured order, each book once.
const SHELF = 12;
const homeShelves = (() => {
  const used = new Set(), rows = [];
  const take = (list) => { const out = []; for (const b of list) { if (out.length === SHELF) break; if (!used.has(b.slug)) { out.push(b); used.add(b.slug); } } return out; };
  rows.push(["Recently added", null, take([...live].reverse())]);
  for (const [g, n] of genreCounts().filter(([, n]) => n >= SHELF * 2).slice(0, 8)) rows.push([g, [`browse/${qs({ genre: g })}`, `All ${n}`], take(live.filter((b) => b.genres.includes(g)))]);
  return rows;
})();

const homePathsRow = `<section>
  <div class="sec-h"><h2>Reading paths</h2><a href="paths/">All paths ›</a></div>
  <div class="paths-row">${homePaths.map((p) => pathCard(p, "")).join("")}</div>
</section>`;

// The seasonal card shows through January 8, Eastern. The page takes it down by itself, so no deploy is needed that day.
const NEW_YEAR_UNTIL = "2027-01-09T05:00:00Z";

writeFileSync(join(dist, "index.html"), page({
  title: "Bookstream · Books that are yours to keep",
  desc: "Classic books with maps, pictures, audio and notes built in. DRM-free, yours to keep.",
  depth: "",
  path: "",
  ld: [
    { "@context": "https://schema.org", "@type": "WebSite", name: "Bookstream", url: SITE + "/",
      potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: SITE + "/search/?q={search_term_string}" }, "query-input": "required name=search_term_string" } },
    { "@context": "https://schema.org", "@type": "Organization", name: "Bookstream", url: SITE + "/", logo: SITE + "/apple-touch-icon.png" },
  ],
  body: `
<a class="keep-reading" id="keep-reading" hidden>
  <img alt="" width="600" height="900">
  <span class="kr-b"><span class="kicker">Keep reading</span> <strong class="kr-t"></strong> <span class="kr-p"></span></span>
  <span class="kr-go" aria-hidden="true">›</span>
</a>
<script>${["open-book.js", "keep-reading.js"].map((f) => readFileSync(join(here, "site", f), "utf8")).join("")}</script>
<section class="hero">
  <h1>Classic books, with everything a reader wishes the margins held.</h1>
  <p class="lede">Maps that follow the story, the original pictures, a voice to read to you, notes one tap away. First chapters free, ${pricesVary ? "most books $0.99" : "$0.99 a book"}, and yours to keep.</p>
</section>
${leadPath ? homePathsRow : ""}
${bySlug.get("begin-again")?.status === "live" && Date.now() < Date.parse(NEW_YEAR_UNTIL) ? `<section class="botd start-here seasonal" aria-label="For the New Year" data-until="${NEW_YEAR_UNTIL}">
  ${botdCard(bySlug.get("begin-again"), "", "For the New Year · A fresh start, one day at a time", true)}
  <script>(function(s){if(Date.now()>=Date.parse(s.dataset.until))s.remove();})(document.currentScript.parentNode)</script>
</section>` : ""}
${awarded.length ? `<section class="botd start-here" aria-label="${AWARD}">
  ${botdCard(awarded[0].book, "", awardLabel(awarded[0]), true)}
  <p class="small">${awarded[0].disclosure ? `${esc(awarded[0].disclosure)} ` : ""}<a href="https://liberfree.org/award/" rel="noopener">About ${AWARD}</a></p>
</section>` : ""}
${awarded.length > 1 ? `<section>
  <div class="sec-h"><h2>Winners of ${AWARD}</h2><a href="https://liberfree.org/award/winners/" rel="noopener">All winners ›</a></div>
  <div class="shelf row">${awarded.map((w) => card(w.book, "")).join("")}</div>
</section>` : ""}
${bySlug.get("lewis-and-clark")?.status === "live" ? `<section class="botd start-here" aria-label="New">
  ${botdCard(bySlug.get("lewis-and-clark"), "", "New · Lewis and Clark, with every day of their journals", true)}
</section>` : ""}
<section class="botd" id="botd" aria-label="Book of the Day">
  ${botdCard(botdToday, "", "Book of the Day")}
  <script type="application/json" id="botd-data">${JSON.stringify(live.map((b) => b.slug))}</script>
</section>
${leadPath ? "" : homePathsRow}
<section>
  <div class="sec-h"><h2>Browse</h2><a href="browse/">Everything ›</a></div>
  <div class="chips">${genreChips(genreCounts().map(([g]) => g), "")}<a class="chip" href="authors/">Authors A–Z</a><a class="chip" href="series/">Series</a></div>
  <div class="chips">${chips(Object.entries(FEATURES).filter(([k]) => live.filter((b) => b.features.includes(k)).length >= MIN_FACET).map(([k, v]) => [v, { feature: k }]), "")}</div>
</section>
${homeShelves.map(([h, more, bs]) => `<section>
  <div class="sec-h"><h2>${esc(h)}</h2>${more ? `<a href="${more[0]}">${esc(more[1])} ›</a>` : ""}</div>
  <div class="shelf row">${bs.map((b) => card(b, "")).join("")}</div>
</section>`).join("\n")}
<section class="all-books">
  <a class="btn primary" href="browse/">Browse all ${live.length} books ›</a>
</section>
${SHOW_SOON ? `<section>
  <div class="sec-h"><h2>Coming soon</h2><a href="browse/?status=soon">All ${shown.length - live.length} ›</a></div>
  <div class="shelf">${shown.filter((b) => b.status !== "live").slice(0, 10).map((b) => card(b, "")).join("")}</div>
</section>` : ""}
<script src="store.js" defer></script>
<script defer src="account.js"></script>
<script defer src="progress.js"></script>`,
}));

// ---------- browse ----------
// One entry per person: "Pohl; Kornbluth" lists under both, sorted by surname ("Andrew Lang (editor)" under L,
// "William Strunk Jr." under S). Credit lines for anthologies and Re-bound stay off the list; search finds them.
const authors = [...new Set(shown.flatMap((b) => b.author.split("; ")))].filter((a) => !isCredit(a))
  .sort((a, b) => surname(a).localeCompare(surname(b)) || a.localeCompare(b));
const opt = (name, items) => items.map(([v, l, n]) => `<label class="opt"><input type="checkbox" name="${name}" value="${esc(v)}"> ${esc(l)}${n != null ? ` <small>${n}</small>` : ""}</label>`).join("");
const count = (fn) => shown.filter(fn).length;
mkdirSync(join(dist, "browse"), { recursive: true });
writeFileSync(join(dist, "browse", "index.html"), page({
  title: "Browse · Bookstream",
  desc: "Browse Bookstream by genre, author, era and features: story maps, pictures, read-to-me audio, original languages.",
  depth: "../", path: "browse/",
  body: `
<h1>Browse</h1>
<div class="browse">
  <form class="filters" id="filters" aria-label="Filters"><details class="fwrap" id="fwrap" open><summary class="fsum">Filters and sort</summary>
    <details open><summary>Genre</summary>${opt("genre", genreCounts().filter(([, n]) => n >= MIN_FACET).map(([g, n]) => [g, g, n]))}</details>
    <details open><summary>Features</summary>${opt("feature", Object.entries(FEATURES).map(([k, v]) => [k, v, count((b) => b.features.includes(k))]).filter(([, , n]) => n >= MIN_FACET))}</details>
    <details><summary>Era</summary>${opt("era", ERAS.map(([, l]) => [l, l, count((b) => b.era === l)]).filter(([, , n]) => n))}</details>
    <details><summary>Author</summary><select name="author" aria-label="Author"><option value="">All authors</option>${authors.map((a) => `<option>${esc(a)}</option>`).join("")}</select><p class="small"><a href="../authors/">Authors A–Z ›</a></p></details>
    ${SHOW_SOON ? `<details open><summary>Availability</summary><label class="opt"><input type="radio" name="status" value="" checked> All</label><label class="opt"><input type="radio" name="status" value="live"> Available now</label><label class="opt"><input type="radio" name="status" value="soon"> Coming soon</label></details>` : ""}
    <label class="sort">Sort <select name="sort"><option value="">Featured</option><option value="title">Title</option><option value="author">Author</option><option value="year">Oldest first</option></select></label>
    <button type="reset" class="btn small">Clear</button>
  </details></form>
  <div>
    <p class="count" id="count" aria-live="polite">${shown.length} books</p>
    <div class="shelf" id="results">${shown.map((b) => card(b, "../")).join("")}</div>
  </div>
</div>
<script src="../store.js" defer></script>`,
}));

// ---------- authors and genres ----------
let authorPages = [], genrePages = [];
{
  const byPerson = new Map();
  for (const b of live) for (const n of people(b)) { if (!byPerson.has(n)) byPerson.set(n, []); byPerson.get(n).push(b); }
  const names = [...byPerson.keys()].sort((a, b) => surname(a).localeCompare(surname(b)) || a.localeCompare(b));
  const slugs = new Map();
  for (const n of names) { const s = slugify(n); if (slugs.has(s)) throw new Error(`authors: "${n}" and "${slugs.get(s)}" share the address /authors/${s}/`); slugs.set(s, n); }
  const byYear = (list) => [...list].sort((x, y) => workYear(x) - workYear(y) || x.title.localeCompare(y.title));
  const letters = [...new Set(names.map((n) => surname(n)[0].toUpperCase()))];
  mkdirSync(join(dist, "authors"), { recursive: true });
  writeFileSync(join(dist, "authors", "index.html"), page({
    title: "Authors A–Z · Bookstream",
    desc: `${names.length} authors, from ${names[0]} to ${names[names.length - 1]}: ${pricesVary ? "most books $0.99" : "their books $0.99 each"}, first chapters free in the browser, DRM-free to keep.`,
    depth: "../", path: "authors/",
    body: `
<h1>Authors A–Z</h1>
<p class="lede">${names.length} authors, ${live.length} books. Start any of them free, then ${pricesVary ? "buy it once (most are $0.99) and it's" : "$0.99 makes it"} yours to keep.</p>
<p class="az">${letters.map((l) => `<a href="#${l}">${l}</a>`).join(" ")}</p>
${letters.map((l) => `<h2 id="${l}">${l}</h2>
<ul class="authors">${names.filter((n) => surname(n)[0].toUpperCase() === l).map((n) => `<li><a href="${slugify(n)}/">${esc(n)}</a> <small>${byPerson.get(n).length}</small></li>`).join("")}</ul>`).join("\n")}`,
  }));
  for (const n of names) {
    const bs = byYear(byPerson.get(n)), dir = join(dist, "authors", slugify(n));
    mkdirSync(dir, { recursive: true });
    const titles = bs.slice(0, 3).map((b) => b.title).join(", ") + (bs.length > 3 ? " and more" : "");
    writeFileSync(join(dir, "index.html"), page({
      title: `${n}: ebooks · Bookstream`,
      desc: `${bs.length === 1 ? "One book" : bs.length + " books"} by ${n} (${titles}), with free first chapters in the browser and DRM-free to keep, with maps, pictures, audio and notes built in.`,
      depth: "../../", path: `authors/${slugify(n)}/`, image: coverMeta(bs[0]),
      ld: { "@context": "https://schema.org", "@type": "CollectionPage", name: `Books by ${n}`, url: `${SITE}/authors/${slugify(n)}/`,
        about: { "@type": "Person", name: n }, hasPart: bs.map((b) => ({ "@type": "Book", name: b.title, url: `${SITE}/books/${b.slug}/` })) },
      body: `
<p class="crumbs"><a href="../">Authors A–Z</a></p>
<h1>${esc(n)}</h1>
<p class="lede">${bs.length === 1 ? "One book" : bs.length + " books"}, oldest first. First chapters free, ${each(bs)}, yours to keep.</p>
${series.some((x) => personName(x.author) === n) ? `<p class="series-line">Series in reading order: ${series.filter((x) => personName(x.author) === n).map((x) => `<a href="../../series/${x.slug}/">${esc(x.title)}</a>`).join(" · ")}</p>` : ""}
<div class="shelf">${bs.map((b) => card(b, "../../")).join("")}</div>`,
    }));
  }
  const genres = genreCounts().filter(([, n]) => n >= MIN_FACET).map(([g]) => g);
  for (const g of genres) {
    const bs = live.filter((b) => b.genres.includes(g)), dir = join(dist, "genres", slugify(g));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "index.html"), page({
      title: `${g}: classic ebooks · Bookstream`,
      desc: `${bs.length} ${g.toLowerCase()} classics, from ${bs.slice(0, 3).map((b) => b.title).join(", ")} on: first chapters free in the browser, ${each(bs)}, DRM-free to keep.`,
      depth: "../../", path: `genres/${slugify(g)}/`, image: coverMeta(bs[0]),
      ld: { "@context": "https://schema.org", "@type": "CollectionPage", name: g, url: `${SITE}/genres/${slugify(g)}/`, numberOfItems: bs.length },
      body: `
<p class="crumbs"><a href="../../browse/">Browse</a></p>
<h1>${esc(g)}</h1>
<p class="lede">${bs.length} books, featured first. <a href="../../browse/${qs({ genre: g })}">Filter and sort these</a> by era, author or features.</p>
<div class="chips">${genres.filter((x) => x !== g).map((x) => `<a class="chip" href="../${slugify(x)}/">${esc(x)}</a>`).join("")}</div>
<div class="shelf">${bs.map((b) => card(b, "../../")).join("")}</div>`,
    }));
  }
  authorPages = names.map((n) => `authors/${slugify(n)}/`);
  genrePages = genres.map((g) => `genres/${slugify(g)}/`);
}

// ---------- series ----------
const seriesRow = ({ x, i }) => {
  const next = x.items[i + 1];
  return `<div class="sec-h"><h2>${esc(x.title)}, in order</h2><a href="../../series/${x.slug}/">The series ›</a></div>
    ${next ? `<p class="next-in">Next: <a href="../../books/${next.b.slug}/">${esc(next.b.title)}</a>${next.n ? ` (book ${next.n})` : ""}</p>` : ""}
    <div class="shelf mini">${x.items.map((it, j) => `<div class="in-series${j === i ? " here" : ""}">${it.n ? `<span class="sn">${it.n}</span>` : ""}${card(it.b, "../../")}</div>`).join("")}</div>`;
};
const seriesPages = series.map((x) => `series/${x.slug}/`);
mkdirSync(join(dist, "series"), { recursive: true });
writeFileSync(join(dist, "series", "index.html"), page({
  title: "Series in reading order · Bookstream",
  desc: `${series.length} series in the order to read them: ${series.slice(0, 4).map((x) => x.title).join(", ")} and more.`,
  depth: "../", path: "series/",
  body: `
<h1>Series</h1>
<p class="lede">Books that belong together, in the order to read them.</p>
<ul class="authors">${[...series].sort((a, b) => a.title.replace(/^The /, "").localeCompare(b.title.replace(/^The /, ""))).map((x) => `<li><a href="${x.slug}/">${esc(x.title)}</a> <small>${esc(x.author)} · ${x.items.length}</small></li>`).join("")}</ul>`,
}));
for (const x of series) {
  const dir = join(dist, "series", x.slug);
  mkdirSync(dir, { recursive: true });
  const gaps = x.total ? x.total - x.items.length : 0;
  writeFileSync(join(dir, "index.html"), page({
    title: `${x.title} in order · ${x.author} · Bookstream`,
    desc: `${x.title} by ${x.author}, in reading order: ${x.items.map((it) => it.b.title).join(", ")}. First chapters free in the browser, ${each(x.items.map((it) => it.b))}, DRM-free to keep.`,
    depth: "../../", path: `series/${x.slug}/`, image: coverMeta(x.items[0].b),
    ld: { "@context": "https://schema.org", "@type": "BookSeries", name: x.title, url: `${SITE}/series/${x.slug}/`, author: { "@type": "Person", name: x.author },
      hasPart: x.items.map((it) => ({ "@type": "Book", name: it.b.title, url: `${SITE}/books/${it.b.slug}/`, ...(it.n ? { position: it.n } : {}) })) },
    body: `
<p class="crumbs"><a href="../">Series</a></p>
<h1>${esc(x.title)}</h1>
<p class="lede">By <a href="${authorHref(personName(x.author), "../../")}">${esc(x.author)}</a>, in the order to read them.${gaps > 0 ? ` ${x.items.length} of the ${x.total} books are here so far.` : ""}</p>
<ol class="steps">${x.items.map((it) => `<li class="step">
      <a href="../../books/${it.b.slug}/">${cover(it.b, "../../", "sm")}</a>
      <div>${it.n ? `<span class="n">${it.n}</span> ` : ""}<a class="st" href="../../books/${it.b.slug}/">${esc(it.b.title)}</a> <span class="a">${yearLabel(workYear(it.b))}</span>
      <p>${esc(short(it.b.blurb || it.b.summary || "", 220))}</p>
      <a class="btn small primary" href="../../${it.b.slug}/" target="_blank" rel="noopener">${openLabel(it.b, "Free preview")}</a></div>
    </li>`).join("")}</ol>`,
  }));
}

// ---------- search ----------
mkdirSync(join(dist, "search"), { recursive: true });
writeFileSync(join(dist, "search", "index.html"), page({
  title: "Search · Bookstream",
  desc: "Search Bookstream by title, author or genre.",
  depth: "../",
  noindex: true,
  body: `
<h1>Search</h1>
<form class="search big" action="./" role="search"><input type="search" name="q" id="q" placeholder="Title, author, genre" aria-label="Search books" autofocus><button class="btn primary">Search</button></form>
<p class="count" id="count" aria-live="polite"></p>
<div class="shelf" id="results"></div>
<noscript><p>Search needs JavaScript. You can <a href="../browse/">browse every book</a> instead.</p></noscript>
<script src="../store.js" defer></script>`,
}));

// ---------- paths ----------
mkdirSync(join(dist, "paths"), { recursive: true });
writeFileSync(join(dist, "paths", "index.html"), page({
  title: "Reading paths · Bookstream",
  desc: "Short lists of books, in the order to read them, with a line on why each one is there.",
  depth: "../", path: "paths/",
  body: `
<h1>Reading paths</h1>
<p class="lede">Pick a goal. Each path is a short list of books in the order to read them, with a line on why each one comes next.</p>
<div class="paths-grid">${pathsData.paths.map((p) => pathCard(p, "../")).join("")}</div>
<script defer src="../account.js"></script>
<script defer src="../progress.js"></script>`,
}));
// Plain text with [title](https://...) links, as in a step's sources.
const linked = (t) => esc(t).replace(/\[([^\]]+)\]\((https:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener"><cite>$1</cite></a>');
// The time a pass on this device runs out, in seconds, or 0: script text for the pages (cookie bs_yearly_on, worker/pass.js).
const passUntil = (slug) => `(function () { var m = document.cookie.match(/(?:^|;\\s*)bs_yearly_on=(?:[^;]*,)?${slug}\\.(\\d+)/); return m && +m[1] > Date.now() / 1000 ? +m[1] : 0; })()`;
// notice: the path's note, such as who the series is by and that it isn't the product maker's. It shows beside the Buy
// button and stays when the pass is on.
const passBox = (x, notice) => {
  const n = passBooks(cat.books, x.slug).length;
  return `<section class="pass-box" id="pass">
<h2>${esc(x.title)}</h2>
${x.series ? `<p class="series-line">${esc(x.series)}</p>` : ""}
<div data-pass-buy><p><strong>All of them for ${x.months} months: ${money(x.price)}</strong></p>
<p>The ${esc(x.title)} opens every ${esc(x.books)} book: ${n === 1 ? "the one that's out now" : `the ${n} that are out now`}, and each new one as it comes out. Download them while your pass is on, and the files are yours to keep.</p>
<form class="buy" method="post" action="/api/checkout"><input type="hidden" name="pass" value="${esc(x.slug)}"><button class="btn primary">Buy the pass · ${money(x.price)}</button></form>
<p class="small">One payment by card, plus tax where the law requires it. It doesn't renew. Full refund within 14 days: see the <a href="../../terms/#passes">terms</a>. Already have one? <a href="../../account/?then=${encodeURIComponent(`/paths/${x.path}/`)}">Sign in</a> with the email you paid with.</p></div>
<div data-pass-on hidden><p><strong>Your pass is on</strong></p><p><span data-pass-thanks hidden>Thank you! Your receipt is on its way by email. </span>Every ${esc(x.books)} book opens on this device until <span data-until></span>. On another device, sign in with the email you paid with.</p></div>
${notice ? `<p class="small pass-notice">${esc(notice)}</p>` : ""}
<script>(function () {
  var until = ${passUntil(x.slug)}, box = document.getElementById("pass");
  if (!until) return;
  box.querySelector("[data-pass-buy]").hidden = true; box.querySelector("[data-pass-on]").hidden = false;
  box.querySelector("[data-until]").textContent = new Date(until * 1000).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  if (/[?&]pass=thanks/.test(location.search)) box.querySelector("[data-pass-thanks]").hidden = false;
})();</script></section>`;
};
for (const p of pathsData.paths) {
  const passes = prices.passes.filter((x) => x.path === p.slug && passSold(x.slug));
  const dir = join(dist, "paths", p.slug);
  mkdirSync(dir, { recursive: true });
  const steps = p.steps.map((s, i) => {
    const b = bySlug.get(s.book);
    return `<li class="step${b.status === "live" ? "" : " soon"}">
      <a href="../../books/${b.slug}/">${cover(b, "../../", "sm")}</a>
      <div><span class="n" data-n="${i + 1}">${i + 1}</span> <a class="st" href="../../books/${b.slug}/">${esc(b.title)}</a> <span class="a">${esc(b.author)}</span>
      <p>${esc(s.why)}</p>${s.praise ? `<p class="praise">${esc(s.praise)}</p><p class="praise-src">${s.sources.split("](").length > 2 ? "Sources" : "Source"}: ${linked(s.sources)}</p>` : ""}
      <div class="pg-row">${b.status === "live" ? `<a class="btn small primary" href="../../${b.slug}/" target="_blank" rel="noopener">${openLabel(b, "Free preview")}</a>` : '<span class="tag-soon">Coming soon</span>'}${finishButton(b.slug, "small ")}</div></div>
    </li>`;
  }).join("");
  writeFileSync(join(dir, "index.html"), page({
    title: `${p.title} · Reading paths · Bookstream`,
    desc: p.goal || `${p.steps.length} books, in order: ${p.steps.map((s) => bySlug.get(s.book).title).join(", ")}.`,
    depth: "../../", path: `paths/${p.slug}/`, image: coverMeta(bySlug.get(p.steps[0].book)),
    body: `
${pathCount(p.slug)}
<p class="crumbs"><a href="../">Reading paths</a></p>
<h1>${esc(p.title)}</h1>
${p.goal ? `<p class="lede goal">${esc(p.goal)}</p>` : ""}
${passes.map((x) => passBox(x, p.note)).join("")}
<p class="small">${p.steps.length} books, in the order to read them${p.filling ? ". This path is still filling in: a new book joins it every day." : "."}</p>
<div class="pg-top" data-pg-top data-books="${esc(pathBooks(p))}" hidden><p role="status"></p><div class="me-bar" aria-hidden="true"><i></i></div><a class="small" href="../../journey/">My reading journey ›</a></div>
<p class="small" data-pg-out hidden><a href="../../account/?then=${encodeURIComponent(`/paths/${p.slug}/`)}">Join free or sign in</a> to tick off the books you finish.</p>
<ol class="steps">${steps}</ol>
${p.from === "7reads" ? '<p class="small">This path first appeared on 7reads.</p>' : ""}${p.note && !passes.length ? `<p class="small path-note">${esc(p.note)}</p>` : ""}
<script defer src="../../account.js"></script>
<script defer src="../../progress.js"></script>`,
  }));
}

// ---------- membership: the three levels, their benefits and cost ----------
// Edit the levels here: the table is on /membership/, About, Help and the Account page. In a narrow column each row becomes
// its own block, with the column names repeated (data-label). "more" lines go under the cost, and "button" is the level's
// one button on /membership/. The public pages show the real price: the free first year is only offered with a coupon, a gift
// or a Christmas card (Charlie, 12-23).
const LEVELS = [
  { name: "Anon", benefits: ["Read the free preview of every book", pricesVary ? "Buy books and gifts, most at $0.99, yours to keep" : "Buy books and gifts for $0.99 each, yours to keep"],
    cost: "Free", more: ["No account needed"], button: ["Start browsing", "../browse/"] },
  { name: "Member", plus: "Everything in Anon, plus:",
    benefits: ["A personal library of your books and reading lists", "Notes, bookmarks and saved quotes", "Your place and notes, synced on every device", "Your own bookplate"],
    cost: "Free", more: ["A verified email and a password"], button: ["Join free", "../account/?level=member"] },
  { name: "Sponsor", plus: "Everything in Member, plus:",
    benefits: ["Every $0.99 book free, to read and download", "Unlimited gifts: give those books to anyone, free"],
    cost: "$50 a year or $5 a month", more: ["By card, or $40 a year in bitcoin"], button: ["Become a Sponsor", "../account/?level=sponsor"] },
];
const levelRows = (levels, cost) => `<div class="levels-box"><table class="levels">
<thead><tr><th scope="col">Level</th><th scope="col">Benefits</th><th scope="col">Cost</th></tr></thead>
<tbody>${levels.map((l) => `<tr>
<th scope="row">${esc(l.name)}</th>
<td data-label="Benefits">${l.plus ? `<p>${esc(l.plus)}</p>` : ""}<ul>${l.benefits.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></td>
<td data-label="Cost">${cost(l)}</td>
</tr>`).join("\n")}</tbody>
</table></div>`;
const levelCost = (l) => `<strong>${esc(l.cost)}</strong>${l.more.map((x) => `<p>${esc(x)}</p>`).join("")}`;
const usOnlyNote = `<p class="small">Some books are in the public domain in the United States only. They open only for readers in the US and can't be given as gifts.</p>`;
const levelTable = `${levelRows(LEVELS, levelCost)}
<p><a href="/membership/">Choose or change your level ›</a></p>
${usOnlyNote}`;

// ---------- about ----------
mkdirSync(join(dist, "about"), { recursive: true });
writeFileSync(join(dist, "about", "index.html"), page({
  title: "About · Bookstream",
  desc: "Bookstream publishes books you own outright: DRM-free Liber files that open in any browser. Classics at $0.99, first chapters free, more coming.",
  depth: "../", path: "about/",
  body: `
<article class="about">
<h1>About Bookstream</h1>
<p class="lede">Bookstream publishes books that are yours to keep. ${authorsOn ? "Classics at $0.99 each, books by today's authors, first chapters free." : "Classics at $0.99 each, first chapters free, more coming."}</p>
<h2>Our promise</h2>
<ul class="promise">
  <li><strong>You own it.</strong> Take a book and you get the file. Not a licence, not a rental, not a stream that stops.</li>
  <li><strong>No DRM, ever.</strong> No locks, no account needed to read, no device limits.</li>
  <li><strong>Any reader opens it.</strong> Our books are <a href="https://liberfree.org">Liber</a> books: plain web pages in a folder. Any web browser reads them, on any device, today and in fifty years.</li>
  <li><strong>The page stays clean.</strong> Maps, pictures, audio and notes sit one tap away, never in the way of the text.</li>
  <li><strong>Every link is permanent.</strong> Share a single paragraph, and it opens at that paragraph for whoever you send it to.</li>
</ul>
<h2>What we do</h2>
<p><strong>A store.</strong> Books in the open Liber format. ${authorsOn ? "Public-domain classics in enhanced editions, and books sold for their authors: the first chapters are free to read, and most books cost $0.99, yours to keep." : pricesVary ? "Public-domain classics in enhanced editions, and new books of our own: the first chapters are free to read, and most books cost $0.99, yours to keep." : "For now that means public-domain classics in enhanced editions: the first chapters are free to read, and $0.99 makes a book yours to keep."} More are coming.</p>
<p><strong>A publisher.</strong> We make enhanced editions: story maps, period illustrations, read-to-me audio, notes, translations. Authors and publishers can hire us to do the same for their books.</p>
<h2>Bookstream and Liber</h2>
<p>Liber is an open, nonprofit book format. Bookstream is a company that uses it. Liber does not favour us: any store can sell Liber books, on the same terms, and the Liber reader treats every store alike. Learn more about the format, read its spec, or help build it at <a href="https://liberfree.org">liberfree.org</a>.</p>
<h2>Where the books come from</h2>
<p>Public-domain texts come from <a href="https://standardebooks.org">Standard Ebooks</a> and <a href="https://www.gutenberg.org">Project Gutenberg</a>, audio from <a href="https://librivox.org">LibriVox</a> volunteers, and maps from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors. None of them is affiliated with Bookstream. Notes written with AI are always labelled.</p>
<h2>Use Bookstream in your reading app</h2>
<p>Our whole catalog is a public <a href="../opds/">OPDS feed</a>, the open standard reading apps use to browse a bookstore. Add <code>${SITE}/opds/catalog.json</code> to any app that supports OPDS.</p>
<h2 id="membership">Membership</h2>
${levelTable}
<h2>Your privacy</h2>
<p>No account is needed to read previews or buy books. We don't use tracking or advertising cookies. A cookie on your device remembers the books you own. A free <a href="../account/">account</a> keeps your library, notes and quotes, private to you, and you can download or delete them any time. <a href="../privacy/">Read the full privacy page</a>.</p>
<h2>Contact</h2>
<p>Questions, corrections, or a book you'd like us to publish: <a href="mailto:cs@coworkers.global">cs@coworkers.global</a>.</p>
</article>
<script defer src="../account.js"></script>`,
}));

// ---------- help: the store's own page (reading, keeping, accounts, contact); device steps live on liberfree.org ----------
mkdirSync(join(dist, "help"), { recursive: true });
writeFileSync(join(dist, "help", "index.html"), page({
  title: "Help · Bookstream",
  desc: "How to read, keep and download Bookstream books, what an account does, and how to reach us.",
  depth: "../", path: "help/",
  body: `
<article class="about">
<h1>Help</h1>
<p class="lede">Bookstream books open in your web browser. No app to install, and no account needed to read.</p>
<h2>Read a book</h2>
<p>Pick a book and tap <strong>Read now</strong>. Tap the right side of the page, swipe, or press the arrow keys to turn pages. The toolbar at the top has your shelf, read to me, settings (text size, theme, scrolling) and share.</p>
<p>Some books have <strong>layers</strong>: a translation, a story map, pictures, notes, people and a timeline. They sit in a tab bar along the bottom; on a phone, swipe the bar sideways to see them all.</p>
<h2>Keep a book</h2>
<ul class="features">
<li><strong>On this device, for reading with no signal:</strong> on the book's page tap <em>Keep on this device</em>. It goes to <a href="../shelf/">your shelf</a>, for Members.</li>
<li><strong>The file itself:</strong> every book page has a <code>.liber</code> download (opens in any browser) and an EPUB for Kindle, Kobo, Apple Books and other e-readers. No DRM: copy it ${privateOn ? "to any device you own" : "anywhere"}.</li>
</ul>
<h2 id="account">Your account</h2>
<p>You can read previews and buy books without an account. To keep a library, notes and quotes, and find your place on every device, <a href="../account/">join free</a>: type your email and a password, then press the button in the email we send you. Forgot your password? Press <em>Forgot password?</em> where you sign in. You can download or delete your library, notes and quotes from <a href="../account/">Me</a> at any time. Records of purchases and gifts stay: see <a href="../privacy/#your-data">what we keep</a>.</p>
${levelTable}
<h3>Sponsors</h3>
<p>Have a coupon? Join or sign in, then type its code under <strong>Have a coupon?</strong> on <a href="../account/">your account page</a>. When a coupon year ends you go back to Member, and nothing is charged. The coupon closes when we reach 500 accounts.</p>
<p>Every $0.99 book opens as soon as you're a Sponsor and signed in. To give one away, open its page and tap <strong>Give as a gift</strong>: you get a link to send, and there's no limit. When your Sponsor time ends, books you downloaded and gifts you gave keep working. Other $0.99 books lock again.</p>
<p>You can also pair devices with a short code: open <a href="../shelf/#sync">Sync</a> on your shelf.</p>
<h2>Step-by-step guides</h2>
<p>Bookstream runs on the free, open Liber reader, so its guides fit our books too: <a href="https://liberfree.org/help/">iPhone and iPad, Android, computer, and Kindle</a>.</p>
<h2 id="contact">Still stuck?</h2>
<p>Email <a href="mailto:cs@coworkers.global">cs@coworkers.global</a>, or in any book tap <strong>Share</strong>, then <strong>Feedback</strong>. We read every message.</p>
</article>
<script defer src="../account.js"></script>`,
}));

// ---------- terms and privacy (legal.mjs) ----------
for (const [slug, title, desc, body] of [
  ["terms", "Terms", "The terms for reading, buying and giving books on Bookstream, and for the Member and Sponsor levels.", terms(authorsOn && launch.termsEffective, { on: (pricesVary || anyPass) && prices.termsEffective, prices: cat.books.some((b) => isOurs(b)), pass: anyPass })],
  ["privacy", "Privacy", "What Bookstream keeps about you, why, and how to download or delete it.", privacy(authorsOn && launch.termsEffective, { on: anyPass && prices.termsEffective, pass: anyPass })],
]) {
  mkdirSync(join(dist, slug), { recursive: true });
  writeFileSync(join(dist, slug, "index.html"), page({ title: `${title} · Bookstream`, desc, depth: "../", path: `${slug}/`, body }));
}

// ---------- membership page ----------
// Three pages in one: each visitor sees only what fits them (site/membership.js). Signed out: one button per level, and the
// level is chosen here, so joining doesn't ask again. A Member: the upgrade. A Sponsor: what they have, nothing to buy.
const sponsorLevel = LEVELS.find((l) => l.name === "Sponsor");
const PLAN_BUTTONS = [["year", "$50 a year"], ["month", "$5 a month"], ["bitcoin", "$40 a year in bitcoin"]];
const planButtons = `<div class="plan-buttons" data-paid>${PLAN_BUTTONS.map(([k, label]) => `<button class="btn${k === "year" ? " primary" : ""}" type="button" data-plan="${k}"${k === "bitcoin" ? " hidden" : ""}>${esc(label)}</button>`).join("")}</div>`;
const planNote = `<p class="small" data-paid>Card plans renew by themselves, plus any sales tax, until you cancel. Cancel any time on your account page, and you stay a Sponsor to the end of the time you paid for. Bitcoin is one payment for one year. Full refund within 14 days: see the <a href="../terms/#plans">terms</a>.</p>
<p class="small" data-paid-over hidden>Card and bitcoin payments are closed just now. You can still become a Sponsor with a coupon.</p>`;
mkdirSync(join(dist, "membership"), { recursive: true });
writeFileSync(join(dist, "membership", "index.html"), page({
  title: "Membership · Bookstream",
  desc: "Anon, Member or Sponsor: the benefits and cost of each level of Bookstream.",
  depth: "../", path: "membership/",
  body: `
<article class="membership" id="membership">
<div data-view="out">
<h1>Membership</h1>
<p class="lede">Already have an account? <a href="../account/?mode=signin&amp;then=/membership/">Sign in</a></p>
${levelRows(LEVELS, (l) => `${levelCost(l)}<p class="level-go"><a class="btn${l === sponsorLevel ? " primary" : ""}" href="${l.button[1]}">${esc(l.button[0])}</a></p>`)}
${usOnlyNote}
</div>
<div data-view="wait" hidden><h1>Membership</h1><p role="status">Checking your membership…</p></div>
<div data-view="member" hidden>
<h1>You’re a Member</h1>
<p class="lede" data-ended hidden></p>
<h2>Upgrade to Sponsor</h2>
${levelRows([{ ...sponsorLevel, plus: "Everything you have now, plus:" }], () => planButtons)}
<p class="err" role="alert" data-err></p>
${planNote}
<details class="coupon"><summary>Have a coupon?</summary><form class="coupon-form" action="../account/" method="get"><label>Coupon <input name="coupon" required maxlength="24" autocapitalize="characters" autocomplete="off" spellcheck="false"></label><button class="btn">Use it</button></form></details>
${usOnlyNote}
</div>
<div data-view="sponsor" hidden>
<h1 data-title>You’re a Sponsor</h1>
<p class="lede" data-status></p>
<p class="actions"><a class="btn primary" href="../browse/">Give a book</a> <a class="btn" href="../account/">Manage my plan</a></p>
<p class="small" data-give>To give a book, open its page and press <strong>Give as a gift</strong>. It’s free, as often as you like.</p>
<div data-stay hidden><h2>Stay a Sponsor</h2><p>New time is added to what you have left.</p>${planButtons}<p class="err" role="alert" data-err></p>${planNote}</div>
</div>
</article>
<script>try{if(localStorage.getItem("bookstream:session")){document.querySelector("[data-view=out]").hidden=true;document.querySelector("[data-view=wait]").hidden=false}}catch(e){}</script>
<script defer src="../account.js"></script>
<script defer src="../lightning.js"></script>
<script defer src="../membership.js"></script>`,
}));

// ---------- Christmas card: send someone the free first Sponsor year (site/christmas.js) ----------
// The picture is a Christmas tree made of books lying in a stack, each with its title on the spine and its
// pages showing at one end. Each book: title, width, color. textLength keeps a title inside its spine in any font.
const xmasTree = (() => {
  const rows = [["Emma", 62, "#c8452f"], ["Walden", 80, "#2f7d5b"], ["Moby-Dick", 98, "#a8741a"], ["Little Women", 118, "#8f2d24"],
    ["Treasure Island", 138, "#2f7d5b"], ["A Christmas Carol", 160, "#a8741a"], ["Pride and Prejudice", 182, "#c8452f"]];
  const h = 23, ends = 15;
  const books = rows.map(([title, w, color], i) => {
    const y = 42 + i * (h + 1), x = 110 - w / 2 + (i % 2 ? 2 : -2);
    const spine = w - ends, long = Math.min(spine - 22, title.length * 5.6 + 8);
    // Drawn with the pages at the right; every other book is turned around, title kept the right way.
    const lines = [7, 10, 13, 16].map((d) => `M${spine} ${d}h${ends - 2.5}`).join("");
    const mid = i % 2 ? w - spine / 2 : spine / 2;
    return `<g transform="translate(${x} ${y})"><g${i % 2 ? ` transform="matrix(-1 0 0 1 ${w} 0)"` : ""}>` +
      `<rect width="${w}" height="${h}" rx="2" fill="${color}"/><rect width="${w}" height="${h}" rx="2" fill="#000" fill-opacity=".28"/>` +
      `<rect x="${spine - 2}" y="3" width="${ends - 0.5}" height="${h - 6}" fill="#f6ecd2"/><path d="${lines}" stroke="#a8936a" stroke-width=".8"/>` +
      `<path d="M4 0H${spine}V${h}H4Q0 ${h} 0 ${h - 4}V4Q0 0 4 0z" fill="${color}"/>` +
      `<path d="M5.5 0v${h}M8 0v${h}M${spine - 5.5} 0v${h}M${spine - 8} 0v${h}" stroke="#f2d58a" stroke-width="1.1"/></g>` +
      `<text x="${mid}" y="15.5" text-anchor="middle" textLength="${long}" lengthAdjust="spacingAndGlyphs" font-family="Georgia, 'Times New Roman', serif" font-size="12" font-weight="700" fill="#fff6dc">${title}</text></g>`;
  }).join("");
  return `<svg class="xmas-tree" viewBox="0 0 220 230" aria-hidden="true" focusable="false"><path transform="translate(10 2)" d="M100 6l5.3 10.8 11.900 1.700-8.600 8.400 2 11.900L100 33.200l-10.600 5.600 2-11.900-8.600-8.400 11.900-1.700z" fill="#f2c14e"/>${books}<rect x="98" y="210" width="24" height="19" rx="2" fill="#6d4a2c"/></svg>`;
})();
// Only the books every reader can open: not the ones limited to one country.
const sponsorBooks = Math.floor(live.filter((b) => b.price > 0 && b.sponsor !== false && !b.rights).length / 50) * 50;
mkdirSync(join(dist, "christmas"), { recursive: true });
writeFileSync(join(dist, "christmas", "index.html"), page({
  title: "A Christmas gift of books · Bookstream",
  desc: `A year of books: more than ${sponsorBooks} classics, free to read, keep and give away.`,
  depth: "../", path: "christmas/", noindex: true,
  image: { url: `${SITE}/christmas-card.png`, w: 1200, h: 630, alt: "Merry Christmas from Bookstream: a Christmas tree made of books" },
  body: `
<div class="xmas">
<div data-make>
<h1>Give a year of books for Christmas</h1>
<p class="lede">Make a card and send it. Whoever opens it gets a year as a Bookstream Sponsor, a $50 membership, free.</p>
<p data-offer-over hidden><strong>All the free years have been taken,</strong> so new cards can't be opened. You can still <a href="../browse/">give a single book</a>.</p>
</div>
<div class="xmas-cols">
<form id="xmas-form" class="acct-form" data-make autocomplete="off">
  <label>To <input name="to" maxlength="40" placeholder="Their name"></label>
  <label>From <input name="from" maxlength="40" placeholder="Your name"></label>
  <label>Note <textarea name="note" maxlength="240" rows="4" placeholder="Optional"></textarea></label>
  <p class="actions"><button class="btn primary" type="button" data-copy>Copy link</button>
  <a class="btn" data-mail href="mailto:">Email it</a>
  <button class="btn" type="button" data-share hidden>Share…</button></p>
  <input data-link readonly hidden aria-label="Card link">
  <p class="note">Send it to one person, or leave "To" empty and send it to everyone you know. The names and note are kept in the link, not by Bookstream.</p>
</form>
<section id="xmas-card" class="xmas-card" aria-label="Christmas card">
  ${xmasTree}
  <h2 data-hello>Merry Christmas</h2>
  <p class="xmas-lead" data-lead>A friend is giving you a year of books.</p>
  <blockquote data-note hidden></blockquote>
  <p class="xmas-worth">A one-year Bookstream Sponsor membership<br><s>$50</s> <strong>Free with this gift</strong></p>
  <p>More than ${sponsorBooks} classics to read and keep, and to give to anyone you like.</p>
  <div data-get hidden><div data-offer data-offer-all>
  <form class="xmas-start" data-start>
    <label>Email <input type="email" name="email" required autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254"></label>
    <label>Password <input type="password" name="password" required minlength="8" maxlength="72" autocomplete="new-password" placeholder="At least 8 characters"></label>
    <button class="xmas-open" type="submit">Start my free year</button>
    <p class="xmas-err" role="alert"></p>
    <p class="xmas-fine">No credit card needed. By joining you agree to the <a href="../terms/" target="_blank" rel="noopener">terms</a> and <a href="../privacy/" target="_blank" rel="noopener">privacy page</a>.</p>
    <p class="xmas-have">Already have a Bookstream account?<br><a href="../account/?via=gift&amp;card=1&amp;mode=signin">Sign in to add this gift</a></p>
  </form>
  <div class="xmas-start" data-member hidden>
    <p>You're signed in as <strong data-email></strong>.</p>
    <p data-has hidden></p>
    <a class="xmas-open" data-add href="../account/?via=gift&amp;card=1&amp;add=1">Add this gift to my account</a>
    <p class="xmas-have"><button type="button" data-other>Use a different email</button></p>
  </div>
  </div></div>
  <p data-get hidden><span data-offer-over hidden>All the free years have been taken, so this card can't be opened any more. We're sorry. <a href="../browse/">Read the first chapters of any book free</a>.</span></p>
</section>
</div>
<p class="small" data-get hidden>When the year ends you go back to a free membership, and nothing is charged. The free years are for Bookstream's first 500 accounts. <a href="../membership/">What a Sponsor gets</a></p>
<p class="small" data-make>Cards work until Bookstream has 500 accounts, so tell people to open theirs soon. <a href="../membership/">What a Sponsor gets</a></p>
</div>
<script defer src="../account.js"></script>
<script defer src="../christmas.js"></script>`,
}));

// ---------- free account and My quotes (Bookstream only; the open reader never needs them) ----------
for (const [dir, title, desc, body] of [
  ["account", "My reading · Bookstream", "Your books, notes, quotes and shares, your membership, devices and sync: all in one place, and yours to export.",
    `<article class="about acct me"><h1 class="sr">My reading</h1><div id="account"><p>Loading…</p></div>
<section class="me-sec" aria-labelledby="h-levels"><h2 id="h-levels">Membership levels</h2>${levelTable}</section></article>`],
  ["quotes", "My quotes · Bookstream", "Every passage you saved while reading, searchable and yours to export.",
    `<article class="about acct"><h1>My quotes</h1><div id="quotes"><p>Loading…</p></div></article>`],
]) {
  mkdirSync(join(dist, dir), { recursive: true });
  writeFileSync(join(dist, dir, "index.html"), page({ title, desc, depth: "../", noindex: true,
    body: body + (dir === "account" ? `\n<script src="../shelf/sync.js" data-app></script>` : "") +
      `\n<script src="../account.js"></script>${dir === "account" ? `\n<script src="../lightning.js"></script>` : ""}\n<script src="../account-page.js"></script>` }));
}

// ---------- My reading journey (site/journey.js): private to the reader, so search engines stay out ----------
mkdirSync(join(dist, "journey"), { recursive: true });
writeFileSync(join(dist, "journey", "index.html"), page({
  title: "My reading journey · Bookstream", desc: "The book you have open, the reading paths you're on, and everything you've finished.",
  depth: "../", noindex: true,
  body: `<article class="about acct me"><h1>My reading journey</h1><div id="journey"><p>Loading…</p></div></article>
<script src="../open-book.js"></script>
<script src="../account.js"></script>
<script src="../journey.js"></script>`,
}));

// ---------- the feed's own page: what it is and how to add it ----------
mkdirSync(join(dist, "opds"), { recursive: true });
writeFileSync(join(dist, "opds", "index.html"), page({
  title: "Catalog feed (OPDS) · Bookstream",
  desc: "Browse and download Bookstream books from your reading app with our public OPDS catalog feed.",
  depth: "../", path: "opds/",
  body: `
<article class="about">
<h1>Catalog feed</h1>
<p class="lede">Browse Bookstream from inside your reading app.</p>
<p>Bookstream publishes its whole catalog as an open <a href="https://opds.io">OPDS</a> feed, the standard reading apps use to browse bookstores and libraries. Anyone may read it, copy it, or build on it; no account or key is needed.</p>
<h2>Feed addresses</h2>
<ul class="promise">
  <li><strong>OPDS 2.0</strong> (current apps): <code>${SITE}/opds/catalog.json</code></li>
  <li><strong>OPDS 1.2</strong> (older apps): <code>${SITE}/opds/v1/catalog.xml</code></li>
</ul>
<p>In your app, look for "Add catalog", "OPDS" or "Online library", and paste an address. The feed has every book, the reading paths, genres, authors and search.</p>
<h2>What you get</h2>
<p>Each book downloads as a DRM-free <code>.liber</code> file (<code>application/vnd.liber+zip</code>), the open <a href="https://liberfree.org">Liber</a> format, with a link to read it in your browser. Free books also come as a classic edition in EPUB (<code>application/epub+zip</code>), for apps that don't open Liber books yet; it keeps the text, pictures and notes, and links back to the enhanced edition here.</p>
</article>`,
}));

// ---------- book pages ----------
const whyItMatters = (n) => `<section class="why">
  <h2>Why it matters</h2>
  <p class="tagline">${esc(n.tagline)}</p>
  ${n.why.split(/\n\n+/).map((x) => `<p>${esc(x)}</p>`).join("")}
  ${n.facts.length ? `<h3>Did you know</h3><ul>${n.facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
  ${n.sources.length ? `<p class="small">Further reading: ${n.sources.map((x) => `<a href="${esc(x.url)}" rel="noopener">${esc(x.title)}</a>`).join(" · ")}</p>` : ""}
  <p class="small ai-label">AI-assisted note, researched and edited for 7reads Book of the Day.</p>
</section>`;
const buy = (b) => b.price > 0
  ? `<form class="buy" method="post" action="/api/checkout"><input type="hidden" name="book" value="${esc(b.slug)}"><button class="btn primary">Buy · ${money(b.price)}</button></form>`
    // Lightning (site/lightning.js) has no billing address, so books with a rights limit sell by card only.
    // Books by other authors do too (outside.mjs): bitcoin takes no address, and their sales need the tax worked out.
    // Labelled like Buy. Lightning is priced in sats, fixed: 2,000 sats for a $0.99 book (same rule as worker/lightning.js).
    + (b.rights || isOutside(b) ? "" : `<button class="btn primary ln" type="button" data-ln="${esc(b.slug)}" hidden>Buy · ⚡${Math.round(Math.max(100, Math.round(b.price / 99 * 20) * 100) / 100) / 10}k sats</button>`)
  : `<a class="btn" href="../../${b.slug}.liber" download>Download .liber</a>`;
// Give as a gift (site/gift.js, worker/gift.js): the buyer pays and gets a link to send; it opens the book once.
const lnLabel = (b) => `⚡${Math.round(Math.max(100, Math.round(b.price / 99 * 20) * 100) / 100) / 10}k sats`;
// Not the books that are limited to one country (Charlie, 12-23); worker/pass.js giftable() refuses them too.
const canGive = (b) => b.price > 0 && !b.rights;
const giftBox = (b) => `<p class="gift-line"><button class="btn small" type="button" data-gift="${esc(b.slug)}" aria-haspopup="dialog">🎁 Give as a gift</button></p>
    <dialog class="gift-dlg" aria-labelledby="gift-h"><form class="buy gift-form" method="post" action="/api/checkout">
      <h2 id="gift-h">Give ${esc(b.title)}</h2>
      <input type="hidden" name="book" value="${esc(b.slug)}"><input type="hidden" name="gift" value="1">
      <label>To <input name="to_name" maxlength="80" autocomplete="off" placeholder="Their name (optional)"></label>
      <label>From <input name="from_name" maxlength="80" autocomplete="name" placeholder="Your name (optional)"></label>
      <label>A note <textarea name="note" maxlength="500" rows="3" placeholder="A few words for them (optional)"></textarea></label>
      <p class="small gift-buy">After you pay, you get a gift link to send them by email or message. It opens the book once, theirs to keep.</p>
      <p class="gift-pay gift-buy"><button class="btn primary">Pay by card · ${money(b.price)}</button>${isOutside(b) ? "" : `<button class="btn primary gift-ln" type="button" hidden>Pay · ${lnLabel(b)}</button>`}</p>
      ${b.sponsor === false ? "" : `<p class="small gift-buy" data-not-sponsor hidden>Sponsors give books free, as many as they like. <a href="../../membership/">See membership ›</a></p>
      <p class="small gift-sponsor" hidden>Free, because you're a Sponsor. You get a gift link to send them by email or message.</p>
      <p><button class="btn primary gift-free" hidden>Make my gift link</button></p>`}
      <p class="gift-error gift-err" role="alert"></p>
      <p><button class="btn small gift-x" type="button">Cancel</button></p>
    </form></dialog>`;

// A pass (prices.json): sold on its reading path's page, and named on the page of each book it opens.
const passOf = (b) => prices.passes.find((p) => p.slug === b.pass);
const passLine = (b) => b.pass && passSold(b.pass) ? `
    <p class="small pass-line">Want them all? The ${esc(passOf(b).title)} opens every ${esc(passOf(b).books)} book for ${passOf(b).months} months: ${money(passOf(b).price)}. <a href="../../paths/${passOf(b).path}/#pass">See the pass ›</a></p>` : "";

// On the page of a book by another author: who publishes it, how to pay, where it's sold and what was made with AI.
const outsideLines = (b) => `
    <p class="small outside">Published by ${esc(b.outside.publisher)}. Card only. Tax is added where the law requires it.${b.outside.places ? ` ${esc(b.outside.places)}` : ""}</p>${b.outside.ai ? `
    <p class="small ai-label">${esc(b.outside.ai)}</p>` : ""}`;

for (const b of books) {
  const dir = join(dist, "books", b.slug);
  mkdirSync(dir, { recursive: true });
  const inPaths = pathsFor(b.slug);
  // Books from the same series are in the series row, so "More by" shows the author's other books.
  const byAuthor = live.filter((x) => x.author === b.author).length;
  const more = shown.filter((x) => x.author === b.author && x.slug !== b.slug && (!seriesOf.has(b.slug) || seriesOf.get(x.slug)?.x !== seriesOf.get(b.slug).x));
  const isLive = b.status === "live";
  writeFileSync(join(dir, "index.html"), page({
    title: `${b.title} · ${b.author} · Bookstream`,
    desc: b.blurb || b.summary || `${b.title} by ${b.author}.`,
    depth: "../../", path: `books/${b.slug}/`, image: coverMeta(b), type: isLive ? "book" : "website", ld: isLive ? bookLd(b) : null,
    noindex: !isLive,
    body: `${isLive ? COUNT : ""}
<div class="book">
  ${cover(b, "../../", "cover", true)}
  <div class="info">
    <h1>${esc(b.title)}</h1>
    <p class="by">${byline(b, "../../")}, ${yearLine(b)}${b.edition ? " · " + esc(b.edition) : ""}</p>
    ${seriesOf.has(b.slug) ? `<p class="series-line"><a href="../../series/${seriesOf.get(b.slug).x.slug}/">${esc(seriesLabel(seriesOf.get(b.slug)))}</a></p>` : ""}
    ${isLive && usOnly(b) ? `<p class="rights small" data-rights="${esc(b.rights)}"><strong>United States only.</strong> This book is in the public domain in the US but still under copyright in many other countries, so reading, downloads and sales work only for readers in the US.</p>` : ""}
    ${isLive ? `<p class="price" data-price="${b.price}" data-currency="${cat.currency}" data-stripe-price="${esc(b.stripePriceId || "")}">${money(b.price)}</p>${isOutside(b) ? outsideLines(b) : ""}
    <div class="actions"><a class="btn primary" href="../../${b.slug}/" target="_blank" rel="noopener">${openLabel(b, "Read the free preview")}</a>${buy(b)}<button class="btn want" type="button" data-want="${esc(b.slug)}" hidden>Want to read</button></div>
    <div class="pg-line">${finishButton(b.slug, "small ")}</div>
    ${canGive(b) ? giftBox(b) : ""}
    ${b.price ? `<p class="small preview-note">${esc(previewLine(b))} One payment, yours to keep: read it here on any device or download the .liber file. No subscription, no DRM.</p>
    <div class="owned" data-owned="${esc(b.slug)}" hidden><p class="thanks" hidden><strong>Thank you!</strong> The full edition is yours. Your receipt is on its way by email.</p>
      <div class="actions"><a class="btn primary" href="../../${b.slug}/" target="_blank" rel="noopener">Read the full edition</a><a class="btn" href="../../${b.slug}.liber" download>Download .liber</a></div>
      <p class="small by-buying">On another device? <a href="../../account/?then=${encodeURIComponent("/books/" + b.slug + "/")}">Sign in</a> with the email you used to buy it.</p>
      <p class="small by-sponsor" hidden>Free with your Sponsor membership.</p>${b.pass ? `
      <p class="small by-pass" hidden>Open with your ${esc(passOf(b).title)} until <span data-until></span>. Files you download are yours to keep.</p>` : ""}</div>
    ${b.sponsor === false ? "" : `<p class="small" data-not-sponsor hidden>${otherPrice(b) ? "Included for Sponsors." : "Sponsors read every $0.99 book free."} <a href="../../membership/">See membership ›</a></p>`}${passLine(b)}
    <script>/* Once bought (the bs_owned cookie, set with the reader's pass), or for a Sponsor (bs_level) or the holder of a pass with this book (bs_yearly_on), swap Buy for Read and Download. */
    (function () {
      var m = document.cookie.match(/(?:^|;\\s*)bs_owned=([^;]*)/), owned = m ? decodeURIComponent(m[1]).split(",") : [];
      var box = document.querySelector("[data-owned]");
      var bought = box && owned.indexOf(box.getAttribute("data-owned")) >= 0, sponsor = ${b.sponsor === false ? "false" : "/(?:^|;\\s*)bs_level=sponsor(?:;|$)/.test(document.cookie)"};
      var yearly = ${b.pass ? passUntil(b.pass) : "0"};
      if (!bought && !sponsor && !yearly) return;
      box.hidden = false;
      if (!bought) { box.querySelector(".by-buying").hidden = true; box.querySelector(sponsor ? ".by-sponsor" : ".by-pass").hidden = false; }
      if (!bought && !sponsor) box.querySelector("[data-until]").textContent = new Date(yearly * 1000).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
      [].forEach.call(box.parentNode.querySelectorAll(":scope > .actions, :scope > .preview-note, :scope > .pass-line"), function (el) { el.style.display = "none"; });
      if (/[?&]bought=1/.test(location.search)) box.querySelector(".thanks").hidden = false;
      if (/[?&]gift=1/.test(location.search)) { var t = box.querySelector(".thanks"); t.innerHTML = "<strong>Enjoy your gift!</strong> The full edition is yours to read and download."; t.hidden = false; }
    })();</script>` : ""}
    ${b.price ? "" : `<p class="keep"><a class="btn" href="../../shelf/#add=${encodeURIComponent("/" + b.slug + ".liber")}">Keep on this device</a>
      <span class="small">Saves the whole book on your Bookstream shelf, so it opens with no signal. Using the free <a href="https://liberfree.org/read/#add=${encodeURIComponent(SITE + "/" + b.slug + ".liber")}">Liber reader</a> for books from other stores too? Keep it there instead.</span></p>`}
    ${epubs.has(b.slug) ? `<p class="keep small epub">Using another reading app? <a href="../../${b.slug}.epub" download>Download the classic edition (EPUB)</a> for Apple Books, Kobo, KOReader or Thorium. It has the text, pictures and notes; the enhanced edition stays free here.</p>` : ""}` : `<p class="price">Coming soon</p>`}
    ${b.blurb ? `<p class="blurb">${esc(b.blurb)}</p>` : b.description ? `<div class="blurb">${b.description.split(/(?<=[.!?”"])\s+(?=[A-Z“"])/).reduce((ps, x) => { const l = ps[ps.length - 1]; if (l && l.length < 420) ps[ps.length - 1] = l + " " + x; else ps.push(x); return ps; }, []).map((x) => `<p>${esc(x)}</p>`).join("")}</div>
    <p class="small credit">${b.descSource === "Standard Ebooks" ? 'Description from the <a href="https://standardebooks.org">Standard Ebooks</a> edition (public domain, CC0).' : "Description first written for 7reads."}</p>` : b.summary ? `<p class="blurb">${esc(b.summary)}</p>` : ""}
    ${notes[b.slug] ? whyItMatters(notes[b.slug]) : ""}
    <div class="chips">${genreChips(b.genres, "../../")}${chips([[b.era, { era: b.era }]], "../../")}</div>
    ${isLive ? `<h2>In this edition</h2><ul class="features">${(b.highlights || []).map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`
      : b.features.length ? `<h2>Planned for this edition</h2><ul class="features">${b.features.map((f) => `<li>${FEATURES[f]}</li>`).join("")}</ul>` : ""}
    ${seriesOf.has(b.slug) ? seriesRow(seriesOf.get(b.slug)) : ""}
    ${inPaths.length ? `<h2>On these reading paths</h2><ul class="plinks">${inPaths.map((p) => `<li><a href="../../paths/${p.slug}/">${esc(p.title)}</a> · book ${p.steps.findIndex((s) => s.book === b.slug) + 1} of ${p.steps.length}<span class="pg-count" data-pg-count data-books="${esc(pathBooks(p))}" hidden></span></li>`).join("")}</ul>` : ""}
    ${more.length ? `<div class="sec-h"><h2>More by ${esc(b.author)}</h2>${byAuthor > 7 && people(b).length === 1 ? `<a href="${authorHref(people(b)[0], "../../")}">All ${byAuthor} ›</a>` : ""}</div><div class="shelf mini">${more.slice(0, 6).map((x) => card(x, "../../")).join("")}</div>` : ""}
    ${isLive && isOurs(b) ? `<p class="small">© ${esc(b.copyright)}. All rights reserved.</p>` : ""}
    ${isLive && !isPrivate(b) ? '<p class="small">Public-domain text. Enhancements are open source under CC BY 4.0; AI-written notes are labelled in the book.</p>' : ""}
    ${isLive ? coverCredit(b.slug) : ""}
  </div>
</div>
<script defer src="../../account.js"></script>
<script defer src="../../want.js"></script>
<script defer src="../../progress.js"></script>${isLive && b.price > 0 && !b.rights && !isOutside(b) ? '\n<script defer src="../../lightning.js"></script>' : ""}${isLive && canGive(b) ? '\n<script defer src="../../gift.js"></script>' : ""}`,
  }));
}

// ---------- sitemap and robots: store pages, live book pages, and each book's title page ----------
{
  const urls = ["", "browse/", "authors/", "paths/", "about/", "help/", "membership/", "terms/", "privacy/", "opds/", ...pathsData.paths.map((p) => `paths/${p.slug}/`), "series/", ...seriesPages, ...authorPages, ...genrePages,
    ...live.flatMap((b) => [`books/${b.slug}/`, `${b.slug}/`])];
  writeFileSync(join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE}/${u}</loc></url>`).join("\n")}\n</urlset>\n`);
  writeFileSync(join(dist, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  console.log(`sitemap: ${urls.length} URLs`);
}

console.log(`Bookstream: ${live.length} live, ${shown.length - live.length} coming soon shown (SHOW_SOON=${SHOW_SOON}), ${pathsData.paths.length} paths, ${books.length} book pages`);
