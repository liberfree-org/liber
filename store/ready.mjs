// Before the production store is built (.github/workflows/store-cloudflare.yml): a new book stays "Coming soon"
// until its files are on R2, so nobody can buy a book that doesn't open yet.
//
// "Publish books" ends by writing published.json (the books its smoke test passed with) to R2, then the store
// deploys again. This script reads that list and moves every catalog book missing from it into upcoming.json, in
// the workflow's own checkout only: the pages, the checkout and the paywall all read those two files, so they agree.
//   node ready.mjs [url or file] [url or file of the other authors' list]
// If the list can't be read, or would hold back an unlikely number of books, it fails and the live store stays as it is.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isPrivate } from "./prices.mjs";

const LIST = "https://files.bookstream.cloud/published.json";
// Books under copyright (prices.mjs, isPrivate) are uploaded from the private repository, which keeps its own list, same shape.
const OUTSIDE_LIST = "https://files.bookstream.cloud/published-outside.json";
const MAX_HELD = 0.25; // more than this share of the catalog missing means a bad list, not a big release

export function hold(catalog, upcoming, published) {
  if (!Array.isArray(published?.books)) throw new Error("published.json has no list of books");
  const up = new Set(published.books);
  const held = catalog.books.filter((b) => !up.has(b.slug));
  if (held.length > catalog.books.length * MAX_HELD) throw new Error(`published.json is missing ${held.length} of ${catalog.books.length} books`);
  const slugs = new Set(held.map((b) => b.slug));
  // What a "Coming soon" page shows: no price, no checkout link, no edition details.
  const soon = held.map(({ slug, title, author, year, written, genres, lang, blurb }) => ({ slug, title, author, year, written, genres, lang, blurb, features: [] }));
  return {
    held: [...slugs],
    catalog: { ...catalog, books: catalog.books.filter((b) => !slugs.has(b.slug)) },
    upcoming: { ...upcoming, books: [...upcoming.books.filter((b) => !slugs.has(b.slug)), ...soon] },
  };
}

async function load(from) {
  if (!/^https?:/.test(from)) return JSON.parse(readFileSync(from, "utf8"));
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`${from}?v=${Date.now()}`, { signal: AbortSignal.timeout(15000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`${from} returned ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((ok) => setTimeout(ok, i * 3000));
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = (f) => fileURLToPath(new URL(f, import.meta.url));
  const read = (f) => JSON.parse(readFileSync(file(f), "utf8"));
  const catalog = read("catalog.json"), published = await load(process.argv[2] || LIST);
  if (published && catalog.books.some(isPrivate)) published.books = [...published.books.filter((s) => !catalog.books.some((b) => isPrivate(b) && b.slug === s)), ...((await load(process.argv[3] || OUTSIDE_LIST))?.books || [])];
  if (!published) {
    // Only before "Publish books" has written its first list.
    console.log("::warning::No published.json on R2 yet, so no book is held back.");
  } else {
    const r = hold(catalog, read("upcoming.json"), published);
    if (r.held.length) {
      writeFileSync(file("catalog.json"), JSON.stringify(r.catalog, null, 2) + "\n");
      writeFileSync(file("upcoming.json"), JSON.stringify(r.upcoming, null, 2) + "\n");
    }
    console.log(`${r.catalog.books.length} books on sale. ${r.held.length} coming soon until their files are uploaded${r.held.length ? ": " + r.held.join(", ") : "."}`);
  }
}
