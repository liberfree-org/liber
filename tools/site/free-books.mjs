#!/usr/bin/env node
// Keeps the reader's "Free books from Liber stores" list (books/read/catalog.json) in step with Bookstream's prices.
// Bookstream's entries are written from store/catalog.json: only books that cost nothing and are sold everywhere,
// because the reader can't download a paid book. Other stores' entries are left as they are.
//   node tools/site/free-books.mjs           write the list
//   node tools/site/free-books.mjs --check   fail if the list is out of date (GitHub runs this)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url)), LIST = root + "books/read/catalog.json";
const read = (f) => JSON.parse(readFileSync(f, "utf8"));
const now = readFileSync(LIST, "utf8"), list = JSON.parse(now);

const free = read(root + "store/catalog.json").books.filter((b) => b.price === 0 && !b.rights).map((b) => ({
  id: read(`${root}books/${b.slug}/book.json`).id, title: b.title, author: b.author, store: "Bookstream",
  liber: `https://bookstream.global/${b.slug}.liber`,
}));
const next = JSON.stringify({ ...list, books: [...free, ...list.books.filter((b) => b.store !== "Bookstream")] }, null, 1) + "\n";

if (next === now) console.log(`The reader's free list is in step: ${free.length} free on Bookstream.`);
else if (process.argv.includes("--check")) {
  console.error("::error file=books/read/catalog.json::The reader's free list doesn't match Bookstream's prices. Run: node tools/site/free-books.mjs");
  process.exit(1);
} else {
  writeFileSync(LIST, next);
  console.log(`Wrote books/read/catalog.json: ${free.length} free on Bookstream.`);
}
