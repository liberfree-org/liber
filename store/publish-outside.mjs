// Books by other authors: makes the files to upload. The private repository runs this (its "Publish author books" workflow),
// because these books are under copyright and this repository is public. README.md, "Books by other authors", has the steps.
//   node publish-outside.mjs <private repository> <out folder> [--check-block]
// Reads <private repository>/publish.json:
//   { "books": [{ "slug": "x", "preview": ["ch-001.html"], "scripts": [] }], "takenDown": ["y"] }
//   books: only what is named here is published, never a whole folder. preview: the chapters anyone can read, the same list
//   as in catalog.json. scripts: a book's own script files, once one of us has read them; leave it out if there are none.
//   takenDown: books to delete from the store's files (a rights problem). Buyers lose them too, so not for a book that is
//   only off sale: take that one out of catalog.json and leave it in "books".
// Writes to <out folder>: <slug>/, <slug>.liber, books.txt, taken-down.txt and published-outside.json. Uploads nothing.
// Run it in a throwaway checkout: it copies the books into books/ here, takes them out again, and stops if one is already there.
import { readFileSync, writeFileSync, cpSync, rmSync, mkdirSync, existsSync, readdirSync, lstatSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkBook } from "../tools/libercheck/node.mjs";
import { formatText } from "../tools/libercheck/libercheck.mjs";
import { packTo } from "../tools/liber-pack.mjs";
import { streamBook } from "./stream.mjs";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const CHAPTER = /^ch-\d+\.html$/; // the pages the paywall locks (worker/gate.js, lockedSlug)
const KINDS = /\.(html|css|js|json|geojson|jpe?g|png|webp|gif|svg|avif|mp3|m4a|mp4|ogg|woff2?)$/i;
const TEXT = /\.(html|css|js|json|geojson|svg)$/i;
const READER = new Set(["liber.js", "reader-lists.js", "end-live.js", "map/liber-map.js"]); // reader-sync.mjs writes these
const LONG = 40; // words: a paragraph this long from a locked chapter must not be in a file anyone can open

// What is wrong with publish.json, as a list of sentences. taken(slug): is the name used by one of our own books?
export function listProblems(list, catalog, taken = () => false) {
  const out = [];
  if (!Array.isArray(list?.books)) return ['publish.json: "books" must be a list.'];
  const down = list.takenDown || [];
  if (!Array.isArray(down)) return ['publish.json: "takenDown" must be a list.'];
  const seen = new Set();
  for (const slug of [...list.books.map((b) => b?.slug), ...down]) {
    if (typeof slug !== "string" || !SLUG.test(slug)) { out.push(`publish.json: ${JSON.stringify(slug)} is not a book's folder name.`); continue; }
    if (seen.has(slug)) out.push(`${slug}: named twice in publish.json.`);
    seen.add(slug);
    const entry = catalog.books.find((b) => b.slug === slug);
    if ((entry && !entry.outside) || taken(slug)) out.push(`${slug}: one of our own books has this name, and publishing would overwrite it.`);
    if (entry && down.includes(slug)) out.push(`${slug}: still in catalog.json. Take it off sale before its files are deleted.`);
  }
  for (const b of list.books) {
    if (!Array.isArray(b?.preview) || !b.preview.length || !b.preview.every((f) => CHAPTER.test(f))) { out.push(`${b?.slug}: "preview" must list the free chapters, like ["ch-001.html"].`); continue; }
    const entry = catalog.books.find((x) => x.slug === b.slug);
    if (entry && JSON.stringify([...(entry.preview || [])].sort()) !== JSON.stringify([...b.preview].sort())) out.push(`${b.slug}: the free chapters differ from catalog.json.`);
  }
  return out;
}

const names = (dir, at = "") => readdirSync(join(dir, at)).flatMap((n) => {
  const f = at ? `${at}/${n}` : n, s = lstatSync(join(dir, f));
  return s.isDirectory() ? names(dir, f) : [{ f, link: s.isSymbolicLink() }];
});
const ENTITY = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const plain = (html) => html.replace(/<[^>]+>/g, " ")
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&(\w+);/g, (m, n) => ENTITY[n] ?? m).replace(/\\u([0-9a-f]{4})/gi, (_, n) => String.fromCharCode(parseInt(n, 16))).replace(/\\[nrt]/g, " ")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// What is wrong with a book's folder: files a stranger could open without paying, and scripts nobody has read.
export function folderProblems(dir, b) {
  const out = [], bad = (t) => out.push(`${b.slug}: ${t}`), own = new Set(b.scripts || []);
  const files = names(dir);
  for (const { f, link } of files) {
    if (link) bad(`${f} is a link to another file. Put the file itself in the book.`);
    else if (f.split("/").some((p) => p.startsWith("."))) bad(`${f} is a hidden file. Remove it.`);
    else if (!KINDS.test(f) && f !== "mimetype") bad(`${f} would be open to anyone. A book holds pages, styles, scripts, data, pictures, sound and fonts only.`);
    else if (/\.js$/i.test(f) && !READER.has(f) && !own.has(f)) bad(`${f} is the book's own script. Read it, then name it in "scripts".`);
    else if (/\.html$/i.test(f) && f.includes("/")) bad(`${f}: pages must be at the top of the book's folder, where the paywall covers them.`);
  }
  if (out.length) return out;
  const text = new Map(files.filter(({ f }) => TEXT.test(f)).map(({ f }) => [f, readFileSync(join(dir, f), "utf8")]));
  for (const [f, t] of text) if (/\.(html|svg)$/i.test(f) && (/<[^>]+\son[a-z]+\s*=/i.test(t) || /(?:href|src)\s*=\s*["']?\s*javascript:/i.test(t) || (f.endsWith(".svg") && /<script/i.test(t)))) bad(`${f} has script inside the page. Remove it.`);
  for (const p of b.preview) if (!text.has(p)) bad(`the free chapter ${p} is not in the book.`);
  const locked = [...text.keys()].filter((f) => CHAPTER.test(f) && !b.preview.includes(f));
  if (!locked.length) bad("every chapter is free, so there is nothing to sell.");
  let chapters = [];
  try { chapters = JSON.parse(text.get("book.json")).chapters.map((c) => c.file); } catch { bad("book.json is missing or has no chapters."); }
  for (const f of chapters) if (!CHAPTER.test(f)) bad(`${f} is a chapter, but the paywall only locks pages named like ch-001.html.`);
  const open = [...text].filter(([f]) => !locked.includes(f)).map(([f, t]) => [f, plain(t)]);
  for (const c of locked) {
    const paragraphs = [...text.get(c).matchAll(/<(p|li|blockquote|dd|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => plain(m[2])).filter((t) => t.split(" ").length >= LONG);
    for (const [f, t] of open) if (paragraphs.some((p) => t.includes(p))) bad(`${f} is open to anyone and has a whole paragraph of ${c}, which is paid for.`);
  }
  return out;
}

const PUBLIC = "https://files.bookstream.cloud";
// The Cloudflare rule on files.bookstream.cloud must refuse this book's pages before they are there to be read.
async function blocked(slug) {
  const open = [];
  for (const p of [`${slug}/ch-001.html`, `${slug}.liber`, `${slug}.epub`]) {
    const r = await fetch(`${PUBLIC}/${p}?v=${Date.now()}`, { method: "HEAD", signal: AbortSignal.timeout(15000) });
    if (r.status !== 403) open.push(`${slug}: ${PUBLIC}/${p} answered ${r.status}, not 403. The block on paid files is off, so nothing was uploaded.`);
  }
  return open;
}

async function main(from, out, flag) {
  const here = dirname(fileURLToPath(import.meta.url)), booksDir = join(here, "..", "books");
  const read = (f) => JSON.parse(readFileSync(f, "utf8"));
  const stop = (list) => { if (list.length) throw new Error(`Books by other authors: not publishing.\n  ${list.join("\n  ")}`); };
  const list = read(join(from, "publish.json")), catalog = read(join(here, "catalog.json")), renamed = read(join(here, "renamed.json")).books;
  stop(listProblems(list, catalog, (slug) => existsSync(join(booksDir, slug)) || slug in renamed));
  stop(list.books.filter((b) => !existsSync(join(from, "books", b.slug, "book.json"))).map((b) => `${b.slug}: no books/${b.slug}/book.json in the private repository.`));
  stop(list.books.flatMap((b) => folderProblems(join(from, "books", b.slug), b)));
  if (flag === "--check-block") for (const b of list.books) stop(await blocked(b.slug));

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  try {
    for (const b of list.books) cpSync(join(from, "books", b.slug), join(booksDir, b.slug), { recursive: true });
    if (list.books.length) execFileSync(process.execPath, [join(here, "..", "tools", "reader-sync.mjs")], { stdio: "inherit" });
    const failed = [];
    for (const { slug } of list.books) {
      const dir = join(booksDir, slug), liber = join(out, slug + ".liber"), book = read(join(dir, "book.json"));
      packTo(dir, liber);
      const { reports } = await checkBook(dir, { liber, lock: join(from, "catalog", "ids", slug + ".ids.json") });
      for (const r of reports) if (r.status === "fail") failed.push(formatText(r));
      const copy = join(here, "outside", slug + ".json");
      if (existsSync(copy) && JSON.stringify(read(copy)) !== JSON.stringify(book)) console.log(`::warning::${slug}: store/outside/${slug}.json in the public repository is out of date. Copy book.json there.`);
      streamBook({ slug, title: catalog.books.find((b) => b.slug === slug)?.title || book.title }, booksDir, out);
    }
    stop(failed);
  } finally {
    for (const b of list.books) rmSync(join(booksDir, b.slug), { recursive: true, force: true });
  }
  const slugs = list.books.map((b) => b.slug), lines = (l) => l.map((s) => s + "\n").join("");
  writeFileSync(join(out, "books.txt"), lines(slugs));
  writeFileSync(join(out, "taken-down.txt"), lines(list.takenDown || []));
  writeFileSync(join(out, "published-outside.json"), JSON.stringify({ books: slugs }) + "\n");
  console.log(`${slugs.length} books ready to upload${slugs.length ? ": " + slugs.join(", ") : ""}. ${(list.takenDown || []).length} to take down.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [from, out, flag] = process.argv.slice(2);
  if (!from || !out) { console.error("Usage: node publish-outside.mjs <private repository> <out folder> [--check-block]"); process.exit(2); }
  try { await main(resolve(from), resolve(out), flag); } catch (e) { console.error(e.message); process.exit(1); }
}
