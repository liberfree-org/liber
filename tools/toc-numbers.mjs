#!/usr/bin/env node
// Puts each page's number in a book's contents, the same number the reader's toolbar shows ("Ch. 5").
// Only books whose chapters have names and no numbers of their own ("The Sisters", "Silver Blaze", "16–31 May 1804"):
// the reader numbers those Ch. 1, Ch. 2, … in its toolbar, so the contents must show the same numbers.
// Books whose titles carry their number ("Chapter IV") already match and are left alone.
//   node tools/toc-numbers.mjs           write: index.html and contents.html of every book
//   node tools/toc-numbers.mjs <slug>…   write: only these books
//   node tools/toc-numbers.mjs --check   report books whose contents numbers are missing or wrong (CI warns)
// The numbering comes from the reader itself (buildStructure in books/read/liber.js), so the two cannot drift.
// Node 18+, no packages. Licence: MIT, The Liber contributors.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BOOKS = join(REPO, "books");
const args = process.argv.slice(2), check = args.includes("--check"), only = args.filter((a) => !a.startsWith("--"));

const reader = readFileSync(join(BOOKS, "read/liber.js"), "utf8");
const from = reader.indexOf("  var ROMAN = {"), to = reader.indexOf("  function tocPartsOf(");
if (from < 0 || to < from) { console.error("toc-numbers: can't find buildStructure in books/read/liber.js"); process.exit(1); }
const { buildStructure } = new Function(reader.slice(from, to) + "\nreturn { buildStructure };")();

/** Page number (1-based file index) -> the number the toolbar shows, for pages the toolbar calls "Ch. N". */
export function numbersFor(manifest) {
  const st = buildStructure(manifest, null), out = new Map();
  for (const e of st.entries) {
    if (e.label || e.parsed || !e.num || !/^Ch\. \d+$/.test(e.short || "")) continue;
    out.set(e.n, e.num);
  }
  return out;
}

/** The contents with the numbers put in (and any stale ones taken out). */
export function numbered(html, nums) {
  return html.replace(/<nav class="toc"[\s\S]*?<\/nav>/g, (toc) =>
    toc.replace(/(<a href="ch-(\d+)\.html"[^>]*>)(?:<span class="toc-num">\d+<\/span>)?([\s\S]*?<\/a>)(\s*<ol)?/g,
      (all, open, n, rest, sub) => {
        const k = nums.get(parseInt(n, 10));
        /* A heading row that opens a list of its own pages (Lewis and Clark's "IV. The Start") gets no number. */
        return open + (k && !sub ? `<span class="toc-num">${k}</span>` : "") + rest + (sub || "");
      }));
}

const off = [];
let wrote = 0;
for (const slug of only.length ? only : readdirSync(BOOKS).sort()) {
  const dir = join(BOOKS, slug), bj = join(dir, "book.json");
  if (!existsSync(bj)) continue;
  let m;
  try { m = JSON.parse(readFileSync(bj, "utf8")); } catch { continue; /* libercheck reports bad JSON */ }
  const nums = numbersFor(m);
  for (const name of ["index.html", "contents.html"]) {
    const f = join(dir, name);
    if (!existsSync(f)) continue;
    const cur = readFileSync(f, "utf8"), want = numbered(cur, nums);
    if (cur === want) continue;
    if (check) off.push(`books/${slug}/${name}`);
    else { writeFileSync(f, want); wrote++; }
  }
}
if (check) {
  for (const d of off) console.log(`::warning file=${d}::${d}: contents numbers don't match the toolbar. Run: node tools/toc-numbers.mjs`);
  console.log(off.length ? `${off.length} contents out of step with the toolbar numbers.` : "Every book's contents numbers match the toolbar.");
} else console.log(`Wrote ${wrote} files.`);
