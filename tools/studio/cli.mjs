#!/usr/bin/env node
// Liber Studio on the command line: the same code as liberfree.org/write.
// Usage: node tools/studio/cli.mjs <manuscript.docx|.md|.epub> [options]
//   -o, --out <dir>          where to write (default: ./<slug>/ and ./<slug>.liber)
//   --title, --subtitle, --author (repeat for several), --language, --rights, --published, --description
//   --cover <image.jpg|png>  cover picture (2:3, at least 600 x 900)
//   --previous <old.liber>   a published edition: unchanged paragraphs keep their IDs, so shared links still work
//   --pictures <dir>         folder of pictures a Markdown manuscript refers to
//   --epub                   also write <slug>.epub (classic edition, via tools/epub)
// Licence: MIT, The Liber contributors. Node 18+, no packages.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, rmSync } from "node:fs";
import { join, basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { importManuscript, readPrevious, makeBook, packLiber } from "../../books/write/lib/studio.mjs";
import { formatText } from "../../books/check/libercheck.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const opt = { authors: [] };
let input = null;
for (let i = 0; i < args.length; i++) {
  const a = args[i], v = () => args[++i];
  if (a === "-o" || a === "--out") opt.out = v();
  else if (a === "--author") opt.authors.push(v());
  else if (a === "--epub") opt.epub = true;
  else if (a.startsWith("--")) opt[a.slice(2)] = v();
  else input = a;
}
if (!input) { console.error("Usage: node tools/studio/cli.mjs <manuscript.docx|.md|.epub> [-o dir] [--cover img] [--previous old.liber] [--epub]"); process.exit(2); }

const extra = new Map();
if (opt.pictures) for (const f of readdirSync(opt.pictures)) extra.set(f, { bytes: new Uint8Array(readFileSync(join(opt.pictures, f))), type: /png$/i.test(f) ? "image/png" : "image/jpeg" });
else for (const f of readdirSync(dirname(resolve(input)))) if (/\.(jpe?g|png|gif|webp)$/i.test(f)) extra.set(f, { bytes: new Uint8Array(readFileSync(join(dirname(resolve(input)), f))), type: /png$/i.test(f) ? "image/png" : "image/jpeg" });

const model = await importManuscript(basename(input), new Uint8Array(readFileSync(input)), extra);
for (const k of ["title", "subtitle", "language", "rights", "published", "description"]) if (opt[k]) model.meta[k] = opt[k];
if (opt.authors.length) model.meta.authors = opt.authors;
const prev = opt.previous ? await readPrevious(new Uint8Array(readFileSync(opt.previous))) : null;
const cover = opt.cover ? { bytes: new Uint8Array(readFileSync(opt.cover)), type: /png$/i.test(opt.cover) ? "image/png" : "image/jpeg" } : model.cover || null;
const book = await makeBook(model, {
  styleCss: readFileSync(join(REPO, "books/write/book/style.css"), "utf8"),
  readerJs: readFileSync(join(REPO, "books/read/liber.js"), "utf8"),
  cover, prev,
});
const outDir = opt.out || ".";
const folder = join(outDir, book.slug);
if (existsSync(folder)) rmSync(folder, { recursive: true });
for (const [p, data] of book.files) { mkdirSync(dirname(join(folder, p)), { recursive: true }); writeFileSync(join(folder, p), data); }
writeFileSync(join(outDir, book.slug + ".liber"), await packLiber(book.files));
const r = book.report;
console.log(`${model.how || ""}\n${book.manifest.title}: ${r.chapters} chapters, ${r.paragraphs} paragraphs, ${r.words} words, ${r.notes} notes, ${r.pictures} pictures.`);
if (prev) console.log(`Kept ${r.keptIds} paragraph IDs from the earlier edition; ${r.newIds} new; ${r.removedIds} removed.`);
for (const w of r.warnings) console.log("Note: " + w);
console.log(formatText(book.check));
if (opt.epub) {
  const { buildEpub } = await import("../epub/liber2epub.mjs");
  const e = buildEpub(folder, { web: opt.web || `https://example.org/${book.slug}/`, store: opt.store || "the author's site", publisher: opt.publisher || book.manifest.authors[0].name });
  writeFileSync(join(outDir, book.slug + ".epub"), e.bytes);
  console.log(`EPUB written${e.warnings.length ? " (" + e.warnings.join("; ") + ")" : ""}.`);
}
console.log(`Wrote ${folder}/ and ${join(outDir, book.slug + ".liber")}`);
process.exit(book.check.status === "pass" ? 0 : 1);
