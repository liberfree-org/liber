// What the Vercel middleware did (store/middleware.js), run before anything is served:
// retired editions redirect (308), territorial rights (451), paid chapters (402 or a redirect) and the branded 404.
// Returns a Response to send, or null to go on and serve the file (static assets, then R2).
import catalog from "../catalog.json";
import upcoming from "../upcoming.json";
import pathsData from "../paths.json";
import previewBooks from "../preview-books.json";
import renamed from "../renamed.json";
import rightsData from "../rights.json";
import { unavailable, paywall, notFound } from "./pages.js";
import { heldSlugs, heldPasses, passForSale, isSponsor, sponsored, ipCountry, deployed } from "./pass.js";

const live = new Set(catalog.books.map((b) => b.slug));
// Books in review are known on preview deployments only (see preview-books.json).
const liveOnPreview = new Set([...live, ...previewBooks.books]);
const others = [...upcoming.books.map((b) => b.slug), ...pathsData.books.map((b) => b.slug)];
const bookPages = new Set([...live, ...others]);
const bookPagesOnPreview = new Set([...liveOnPreview, ...others]);
const paths = new Set(pathsData.paths.map((p) => p.slug));
// Top-level store folders and files (store/site, store/build.mjs).
const STORE = new Set(["browse", "authors", "genres", "series", "search", "about", "help", "account", "journey", "membership", "terms", "privacy", "christmas", "quotes", "opds", "shelf", "covers", "extensions", "tiles", "api", "_vercel",
  "store.css", "store.js", "lightning.js", "gift.js", "gift-page.js", "christmas.js", "christmas-card.png", "favicon.svg", "favicon.ico", "apple-touch-icon.png", "catalog.json", "sitemap.xml", "robots.txt", "404.html", "index.html"]);

// The middleware's matcher: pages and downloads, plus each book's data, pictures and audio, so territorial rights
// hold for every file of a book. Store folders and top-level pictures, and every style, script, font and map tile, go straight through.
const GATED = /^\/(?!_vercel\/|api\/|covers\/|tiles\/|shelf\/)(?![^/]*\.(?:jpg|jpeg|png|webp|gif|svg|avif|ico)$)(?!.*\.(?:css|js|mjs|xml|txt|pmtiles|woff2?)$).*$/;
// Requests the gate lets in only for the rights check: after it, they go straight on.
const ASSET = /\.(?:json|geojson|mp3|m4a|mp4|ogg|jpg|jpeg|png|webp|gif|svg|avif)$/i;

const decode = (p) => { try { return decodeURIComponent(p); } catch (e) { return p; } };

function known(pathname, preview) {
  const parts = decode(pathname).split("/").filter(Boolean);
  if (!parts.length) return true;
  const [top, sub] = parts;
  const books = preview ? liveOnPreview : live;
  if (top === "books") return !sub || (preview ? bookPagesOnPreview : bookPages).has(sub);
  if (top === "paths") return !sub || paths.has(sub);
  if (STORE.has(top)) return true;
  const file = top.match(/^(.+)\.(liber|epub)$/);
  if (file) return books.has(file[1]);
  return books.has(top);
}

// ---------- retired editions ----------
// A book replaced by another edition (renamed.json): its old addresses go to the new book, page by page.
export function movedTo(pathname) {
  const p = decode(pathname);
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
// A book with `rights` in catalog.json (e.g. "US-ONLY") is sold and delivered only in the countries rights.json lists:
// its pages, chapters, .liber, .epub, data and audio answer 451 to anyone else. On a deployed store an unknown
// country is refused (fail closed); local runs are let through. The store page (/books/<slug>/) stays open everywhere.
const territory = new Map(catalog.books.filter((b) => b.rights).map((b) => [b.slug, b]));
for (const [old, r] of Object.entries(renamed.books)) if (territory.has(r.to)) territory.set(old, territory.get(r.to));

function rightsSlug(pathname) {
  const p = decode(pathname);
  const file = p.match(/^\/([^/]+)\.(?:liber|epub)$/);
  if (file) return territory.has(file[1]) ? file[1] : null;
  const top = p.split("/").filter(Boolean)[0];
  return top && territory.has(top) ? top : null;
}

function allowedHere(request, env, b) {
  const country = ipCountry(request);
  if (!country) return !deployed(env);
  return (rightsData.rights[b.rights] || []).includes(country);
}

// ---------- paid books ----------
// A priced book's store page, contents page and free preview chapters stay open to everyone; its other
// chapters, its .liber file and its .epub need the book on the reader's pass, a Sponsor, or a pass that includes it (pass.js). No DRM: once bought, the .liber file is the reader's to keep.
const paid = new Map(catalog.books.filter((b) => b.price > 0).map((b) => [b.slug, b]));

function lockedSlug(pathname) {
  const p = decode(pathname);
  const file = p.match(/^\/([^/]+)\.(?:liber|epub)$/);
  if (file) return paid.has(file[1]) ? file[1] : null;
  const ch = p.match(/^\/([^/]+)\/(ch-\d+\.html)$/);
  if (!ch || !paid.has(ch[1])) return null;
  return (paid.get(ch[1]).preview || []).includes(ch[2]) ? null : ch[1];
}

const mine = (slug) => [slug, ...(aliases.get(slug) || [])];
async function owns(request, env, slug) {
  const held = await heldSlugs(request, env);
  if (mine(slug).some((x) => held.includes(x)) || (sponsored(paid.get(slug)) && (await isSponsor(request, env)))) return true;
  const set = paid.get(slug).pass;
  return !!set && Object.hasOwn(await heldPasses(request, env), set);
}

export async function gate(request, env, url) {
  if (!GATED.test(url.pathname)) return null;
  const moved = movedTo(url.pathname);
  if (moved) return Response.redirect(new URL(moved + url.search, url).toString(), 308);
  const r = rightsSlug(url.pathname);
  if (r && !allowedHere(request, env, territory.get(r))) {
    const html = !/\.[a-z0-9]+$/i.test(url.pathname) || url.pathname.endsWith(".html");
    return new Response(html ? unavailable(territory.get(r)) : "Not available in your country.\n", {
      status: 451,
      headers: { "content-type": html ? "text/html; charset=utf-8" : "text/plain; charset=utf-8", "cache-control": "private, no-store" },
    });
  }
  if (ASSET.test(url.pathname)) return null; // data and audio: the rights check was all they needed
  const lock = lockedSlug(url.pathname);
  if (lock && !(await owns(request, env, lock))) {
    if (/\.(liber|epub)$/.test(url.pathname)) return Response.redirect(new URL(`/books/${lock}/`, url).toString(), 303);
    return new Response(paywall(paid.get(lock), url.pathname, mine(lock), passForSale(paid.get(lock).pass)), {
      status: 402,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store" },
    });
  }
  if (known(url.pathname, env.STORE_ENV === "preview")) return null; // carry on: store page, or a book file on R2
  return notFound();
}
