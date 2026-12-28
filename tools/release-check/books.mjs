#!/usr/bin/env node
// Which books a change touches. One copy of the rule for the epubcheck workflow and for check.mjs.
//   node tools/release-check/books.mjs [--epub] [--base <commit>] [--all] [<slug>…]
// Prints one book folder per line (books/<slug>). --epub leaves out changes that never reach the EPUB edition, and
// lists every book when the EPUB code itself changed. A base that is missing or unknown means every book.
// Node 18+, no packages. Licence: MIT, The Liber contributors.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// Files in a book folder that never reach its EPUB.
const READER_ONLY = /(^|\/)(liber\.js|style\.css|sw\.js|[^/]*\.liber)$/;
// A change to one of these can break any book's EPUB.
const EPUB_CODE = /^(tools\/epub\/|tools\/media\.mjs$|tools\/release-check\/(books|epubcheck)\.mjs$|\.github\/workflows\/epubcheck\.yml$)/;

/** Changed file paths -> the slugs they touch, or null for "every book". */
export function touched(files, { epub = false } = {}) {
  if (epub && files.some((f) => EPUB_CODE.test(f))) return null;
  const slugs = new Set();
  for (const f of files) {
    const book = f.match(/^books\/([^/]+)\/./), lock = f.match(/^catalog\/ids\/([^/]+)\.ids\.json$/);
    if (book && !(epub && READER_ONLY.test(f))) slugs.add(book[1]);
    else if (lock && !epub) slugs.add(lock[1]);
  }
  return [...slugs].sort();
}

export const isBook = (slug) => existsSync(join(REPO, "books", slug, "book.json"));
export const allBooks = () => readdirSync(join(REPO, "books")).filter(isBook).sort();

/** The files that differ between a commit and HEAD, or null when the commit isn't here. */
export function changedFiles(base) {
  if (!base || /^0+$/.test(base)) return null;
  const git = (...a) => execFileSync("git", ["-c", "core.quotepath=off", ...a], { cwd: REPO, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  try { git("cat-file", "-e", `${base}^{commit}`); } catch { return null; }
  return git("diff", "--name-only", base, "HEAD").split("\n").filter(Boolean);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--base"), base = i < 0 ? undefined : args.splice(i, 2)[1];
  const epub = args.includes("--epub"), all = args.includes("--all"), slugs = args.filter((a) => !a.startsWith("--"));
  const files = slugs.length || all ? null : changedFiles(base);
  const list = slugs.length ? slugs : files ? touched(files, { epub }) : null;
  for (const s of (list || allBooks()).filter(isBook)) console.log(`books/${s}`);
}
