#!/usr/bin/env node
// Make the classic-edition EPUB of a Liber book.
//   node tools/epub/cli.mjs books/emma                 -> ./emma.epub
//   node tools/epub/cli.mjs books/emma -o /tmp/emma.epub
//   node tools/epub/cli.mjs --all books --out /tmp/epubs   (every book folder)
// Options: --web <url of the enhanced edition folder>  --store <name>
import { writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { join, basename } from "node:path";
import { buildEpub } from "./liber2epub.mjs";

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const out = opt("-o"), outDir = opt("--out"), all = opt("--all"), web = opt("--web"), store = opt("--store");
const dirs = all ? readdirSync(all).map((d) => join(all, d)).filter((d) => existsSync(join(d, "book.json"))) : args;
if (!dirs.length) { console.error("usage: node tools/epub/cli.mjs <book-folder> [-o out.epub] | --all <books-dir> --out <dir>"); process.exit(2); }
if (outDir) mkdirSync(outDir, { recursive: true });
for (const d of dirs) {
  const slug = basename(d.replace(/\/$/, ""));
  const r = buildEpub(d, { web: web && dirs.length === 1 ? web : web ? web.replace(/\/?$/, "/") + slug + "/" : undefined, store });
  const file = out && dirs.length === 1 ? out : join(outDir || ".", slug + ".epub");
  writeFileSync(file, r.bytes);
  console.log(`${file}: ${(r.stats.bytes / 1e6).toFixed(1)} MB, ${r.stats.chapters} chapters, ${r.stats.footnotes} notes, ${r.stats.plates} pictures inline`);
  for (const w of r.warnings) console.log("  warn: " + w);
}
