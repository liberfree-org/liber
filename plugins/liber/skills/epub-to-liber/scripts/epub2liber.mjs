#!/usr/bin/env node
// EPUB (or .docx / Markdown) -> Liber book, for the "epub-to-liber" Claude skill. Same engine as
// Liber Studio (liberfree.org/write); engine/ holds checked copies of the repo files (tools/plugin/sync.mjs).
// Node 18+, no packages, no network. Licence: MIT, The Liber contributors.
//
//   node epub2liber.mjs book.epub --inspect            what's inside: details, chapters (numbered), pictures, cover
//   node epub2liber.mjs book.epub -o out/ [options]    write out/<slug>/ (web folder) and out/<slug>.liber, run libercheck
//
// Options: --title --subtitle --author (repeat) --language --rights --published --description --publisher
//          --slug <name>      folder and file name (default: from the title)
//          --drop 1,2,40      leave out chapters by their --inspect number (copyright page, ads, "Also by")
//          --cover <img>      cover picture (JPEG/PNG, 2:3, at least 600 x 900); default: the EPUB's own cover
//          --no-cover         type-only cover instead of the EPUB's picture
//          --previous <old.liber>  an earlier edition: unchanged paragraphs keep their IDs, so shared links still work
//          --alt <alts.json>  picture descriptions: { "images/fig-042.jpg": "Elizabeth reading a letter", ... }
//          --json             print the result as JSON (for Claude), not text
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { join, basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { importManuscript, readPrevious, makeBook, packLiber, RIGHTS } from "./engine/write/lib/studio.mjs";
import { formatText } from "./engine/check/libercheck.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = { authors: [] };
let input = null;
for (let i = 0; i < args.length; i++) {
  const a = args[i], v = () => args[++i];
  if (a === "-o" || a === "--out") opt.out = v();
  else if (a === "--author") opt.authors.push(v());
  else if (["--inspect", "--json", "--no-cover"].includes(a)) opt[a.slice(2)] = true;
  else if (a.startsWith("--")) opt[a.slice(2)] = v();
  else input = a;
}
const fail = (msg, code = 2) => {
  if (opt.json) console.log(JSON.stringify({ ok: false, error: msg }, null, 2)); else console.error(msg);
  process.exit(code);
};
if (!input) fail("Usage: node epub2liber.mjs <book.epub> [--inspect] [-o out/] [--drop 1,2] [--title ...] [--rights ...] [--json]");
if (!existsSync(input)) fail(`No such file: ${input}`);
if (opt.rights && !RIGHTS[opt.rights]) fail(`--rights must be one of: ${Object.keys(RIGHTS).join(", ")}`);

let model;
try { model = await importManuscript(basename(input), new Uint8Array(readFileSync(input))); }
catch (e) { fail(e.message, /DRM/.test(e.message) ? 3 : 2); }

for (const k of ["title", "subtitle", "language", "rights", "published", "description", "publisher"]) if (opt[k]) model.meta[k] = opt[k];
if (opt.authors.length) model.meta.authors = opt.authors;

const words = (s) => (String(s || "").match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
const chapterList = model.chapters.map((c, i) => {
  const text = c.blocks.map((b) => b.text || "").join(" ");
  return { n: i + 1, title: c.title || "", paragraphs: c.blocks.filter((b) => (b.text || "").trim() || b.k === "fig").length, words: words(text), pictures: c.blocks.filter((b) => b.k === "fig").length, opening: text.replace(/\s+/g, " ").trim().slice(0, 140) };
});

if (opt.inspect) {
  const out = { ok: true, kind: model.kind, details: model.meta, cover: !!model.cover, pictures: model.images ? model.images.size : 0, chapters: chapterList, warnings: model.warnings || [], how: model.how || "" };
  if (opt.json) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(`${model.meta.title || "(no title)"} by ${(model.meta.authors || []).join(", ") || "(no author)"}; language ${model.meta.language || "?"}; ${out.pictures} pictures; cover ${out.cover ? "yes" : "no"}.`);
    for (const c of chapterList) console.log(`${String(c.n).padStart(3)}. ${c.title || "(untitled)"}  [${c.words} words${c.pictures ? `, ${c.pictures} pictures` : ""}]  ${c.opening.slice(0, 70)}`);
    for (const w of out.warnings) console.log("Note: " + w);
  }
  process.exit(0);
}

if (opt.drop) {
  const drop = new Set(String(opt.drop).split(",").map((s) => parseInt(s, 10)).filter((n) => n > 0));
  model.chapters = model.chapters.filter((_, i) => !drop.has(i + 1));
  if (!model.chapters.length) fail("--drop left no chapters.");
}

if (opt.alt) {
  const alts = JSON.parse(readFileSync(opt.alt, "utf8"));
  for (const c of model.chapters) for (const b of c.blocks) if (b.k === "fig" && alts[b.src]) { b.alt = String(alts[b.src]).trim(); if (!b.text) b.text = b.alt; }
}
const noAlt = [];
model.chapters.forEach((c, i) => c.blocks.forEach((b) => { if (b.k === "fig" && !(b.alt || "").trim()) noAlt.push({ chapter: i + 1, src: b.src, caption: (b.caption || "").replace(/<[^>]+>/g, "") }); }));

const prev = opt.previous ? await readPrevious(new Uint8Array(readFileSync(opt.previous))) : null;
const cover = opt.cover ? { bytes: new Uint8Array(readFileSync(opt.cover)), type: /png$/i.test(opt.cover) ? "image/png" : "image/jpeg" } : opt["no-cover"] ? null : model.cover || null;
const book = await makeBook(model, {
  styleCss: readFileSync(join(HERE, "engine/write/book/style.css"), "utf8"),
  readerJs: readFileSync(join(HERE, "engine/read/liber.js"), "utf8"),
  cover, prev, slug: opt.slug,
});

const outDir = resolve(opt.out || ".");
const folder = join(outDir, book.slug);
if (existsSync(folder)) rmSync(folder, { recursive: true });
for (const [p, data] of book.files) { mkdirSync(dirname(join(folder, p)), { recursive: true }); writeFileSync(join(folder, p), data); }
const liberPath = join(outDir, book.slug + ".liber");
writeFileSync(liberPath, await packLiber(book.files));

const r = book.report, c = book.check;
const problems = c.results.filter((x) => x.level === "fail" || x.level === "warn").map((x) => ({ level: x.level, rule: x.rule, file: x.file, message: x.message, fix: x.fix }));
if (opt.json) {
  console.log(JSON.stringify({
    ok: c.status === "pass", slug: book.slug, title: book.manifest.title, authors: book.manifest.authors, rights: book.manifest.rights,
    folder, liber: liberPath, report: { chapters: r.chapters, paragraphs: r.paragraphs, words: r.words, notes: r.notes, pictures: r.pictures, keptIds: r.keptIds, newIds: r.newIds, removedIds: r.removedIds },
    warnings: r.warnings, picturesWithoutDescription: noAlt.map((p) => ({ ...p, path: join(folder, p.src) })), libercheck: { status: c.status, counts: c.counts, problems },
  }, null, 2));
} else {
  console.log(`${book.manifest.title}: ${r.chapters} chapters, ${r.paragraphs} paragraphs, ${r.words} words, ${r.notes} notes, ${r.pictures} pictures.`);
  if (prev) console.log(`Kept ${r.keptIds} paragraph IDs from the earlier edition; ${r.newIds} new; ${r.removedIds} removed.`);
  for (const w of r.warnings) console.log("Note: " + w);
  if (noAlt.length) console.log(`${noAlt.length} pictures have no description: ${noAlt.map((p) => p.src).join(", ")} (add them with --alt).`);
  console.log(formatText(c));
  console.log(`Wrote ${folder}/ and ${liberPath}`);
}
process.exit(c.status === "pass" ? 0 : 1);
