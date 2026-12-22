#!/usr/bin/env node
// Keeps every book's copy of the reader in step with one source, so a fix reaches all books at once.
//   node tools/reader-sync.mjs           write: every book's copy of the files below, from their sources; a script a
//                                        book uses but does not have yet is added
//   node tools/reader-sync.mjs --check   list the books whose copies differ and exit 1 (CI: a stale copy can't merge)
//
// Sources:
//   liber.js   books/read/liber.js (the reader; the Claude plugin copies it too, see tools/plugin/sync.mjs)
//   map/liber-map.js  books/read/map/liber-map.js (only in books that have a map)
//   reader-lists.js, end-live.js  tools/end-pages/ (the scripts of a book's bookmark, note and ending pages)
//   style.css  books/pride-and-prejudice/style.css (the base), then tools/bulk/shapes.css for books made by the
//              queue (poems, plays, notes), then tools/imagebook/figures.css for image-first books, then the
//              book's own rules, kept below the line
//              "/* ---- This book only ---- */" in its style.css. Anything else in a book's style.css is
//              replaced by the base: put rules for one book under that line, or they will be lost.
// Also books/write/book/style.css, the template for new books made from an EPUB (base + shapes); after a write,
// run node tools/plugin/sync.mjs so the Claude plugin carries the same files.
// A book can opt out for an experiment with "readerPinned": true in its book.json (its copies are left alone
// and reported). Node 18+, no packages. Licence: MIT, The Liber contributors.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BOOKS = join(REPO, "books");
const check = process.argv.includes("--check");
const READER = readFileSync(join(BOOKS, "read/liber.js"), "utf8");
const MAP = readFileSync(join(BOOKS, "read/map/liber-map.js"), "utf8");
const LISTS = readFileSync(join(REPO, "tools/end-pages/reader-lists.js"), "utf8");
const LIVE = readFileSync(join(REPO, "tools/end-pages/end-live.js"), "utf8");
const BASE = readFileSync(join(BOOKS, "pride-and-prejudice/style.css"), "utf8");
const SHAPES = readFileSync(join(REPO, "tools/bulk/shapes.css"), "utf8");
const FIGURES = readFileSync(join(REPO, "tools/imagebook/figures.css"), "utf8");
const SHAPES_MARK = "/* ---- Shapes from the bulk pipeline";
const FIGURES_MARK = FIGURES.trim().split("\n")[0];
export const OWN_MARK = "/* ---- This book only ---- */";

/** The stylesheet a book should have, given what it has now. */
export function wantedStyle(current) {
  const i = current.indexOf(OWN_MARK);
  const own = i >= 0 ? current.slice(i) : "";
  const head = i >= 0 ? current.slice(0, i) : current;
  return BASE + (head.includes(SHAPES_MARK) ? SHAPES : "") + (head.includes(FIGURES_MARK) ? "\n" + FIGURES : "") +
    (own ? "\n" + own : "");
}

/** The scripts a book's pages ask for: the map code goes with a map/ folder, the others are named in the HTML. */
function usedBy(dir) {
  const html = readdirSync(dir).filter((f) => f.endsWith(".html")).map((f) => readFileSync(join(dir, f), "utf8"));
  return (name) => (name === "map/liber-map.js" ? existsSync(join(dir, "map")) : html.some((h) => h.includes(`src="${name}"`)));
}

const drift = [], pinned = [];
let wrote = 0;
for (const slug of readdirSync(BOOKS).sort()) {
  const dir = join(BOOKS, slug), bj = join(dir, "book.json");
  if (!existsSync(bj)) continue;
  let pin = false;
  try { pin = JSON.parse(readFileSync(bj, "utf8")).readerPinned === true; } catch { /* libercheck reports bad JSON */ }
  let uses = null;   /* read the pages only for a book that lacks something */
  for (const [name, want] of [["liber.js", () => READER], ["map/liber-map.js", () => MAP], ["reader-lists.js", () => LISTS],
    ["end-live.js", () => LIVE], ["style.css", (cur) => wantedStyle(cur)]]) {
    const f = join(dir, name);
    if (!existsSync(f)) {
      if (check || name === "style.css") continue;   /* a stylesheet holds a book's own rules: it can't be made from nothing */
      uses = uses || usedBy(dir);
      if (uses(name)) { writeFileSync(f, want()); wrote++; }
      continue;
    }
    if (name === "style.css" && slug === "pride-and-prejudice") continue; // the base itself
    const cur = readFileSync(f, "utf8"), w = want(cur);
    if (cur === w) continue;
    if (pin) { pinned.push(`books/${slug}/${name}`); continue; }
    if (check) drift.push(`books/${slug}/${name}`);
    else { writeFileSync(f, w); wrote++; }
  }
}
// The plugin's book template (new books made from an EPUB) is the base with the shapes.
const TEMPLATE = join(BOOKS, "write/book/style.css");
if (readFileSync(TEMPLATE, "utf8") !== BASE + SHAPES) {
  if (check) drift.push("books/write/book/style.css");
  else { writeFileSync(TEMPLATE, BASE + SHAPES); wrote++; }
}
if (pinned.length) console.log(`Pinned (readerPinned in book.json), left alone: ${pinned.join(", ")}`);
if (check) {
  for (const d of drift) console.log(`::error file=${d}::${d} differs from its source. Run: node tools/reader-sync.mjs`);
  console.log(drift.length ? `${drift.length} book files out of step with the reader sources.` : "Every book's reader and stylesheet are in step.");
  process.exitCode = drift.length ? 1 : 0;
} else console.log(`Wrote ${wrote} files.`);
