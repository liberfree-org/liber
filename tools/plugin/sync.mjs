#!/usr/bin/env node
// Keeps the Claude plugin (plugins/liber/) in step with the repo, and packs it.
//   node tools/plugin/sync.mjs           copy the engine files into the plugin, then write books/plugin/liber.plugin
//   node tools/plugin/sync.mjs --check   fail if the plugin's copies or liber.plugin are out of date (CI)
// The plugin carries copies (not links) so it works on its own once installed in Claude.
// Node 18+, no packages. Licence: MIT, The Liber contributors.
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeZip } from "../epub/zipwrite.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const PLUGIN = join(REPO, "plugins/liber");
const ENGINE = join(PLUGIN, "skills/epub-to-liber/scripts/engine");
const OUT = join(REPO, "books/plugin/liber.plugin");
const check = process.argv.includes("--check");

// repo file -> path inside engine/ (keeps the relative imports working: write/lib -> ../../check)
const copies = [];
for (const f of readdirSync(join(REPO, "books/write/lib")).filter((f) => f.endsWith(".mjs")).sort()) copies.push([`books/write/lib/${f}`, `write/lib/${f}`]);
copies.push(["books/write/book/style.css", "write/book/style.css"], ["books/read/liber.js", "read/liber.js"],
  ["books/check/libercheck.mjs", "check/libercheck.mjs"], ["books/check/zip.mjs", "check/zip.mjs"]);

// The reader script and book stylesheet change often; an older copy still makes a valid book, so drift there only warns.
const SOFT = new Set(["read/liber.js", "write/book/style.css"]);
let stale = [], soft = [];
for (const [from, to] of copies) {
  const src = readFileSync(join(REPO, from)), dest = join(ENGINE, to);
  if (existsSync(dest) && Buffer.compare(src, readFileSync(dest)) === 0) continue;
  if (check) (SOFT.has(to) ? soft : stale).push(`plugins/liber/skills/epub-to-liber/scripts/engine/${to} differs from ${from}`);
  else { mkdirSync(dirname(dest), { recursive: true }); writeFileSync(dest, src); }
}
// No stray engine files (a file removed from the repo must leave the plugin too).
const want = new Set(copies.map(([, to]) => to));
const walk = (d) => readdirSync(d).flatMap((f) => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]);
for (const f of walk(ENGINE)) if (!want.has(relative(ENGINE, f).split("\\").join("/"))) stale.push(`stray file ${relative(REPO, f)} (delete it)`);

// Pack: every file under plugins/liber, sorted, fixed timestamps, so the same plugin always makes the same bytes.
const names = walk(PLUGIN).map((f) => relative(PLUGIN, f).split("\\").join("/")).filter((n) => !/(^|\/)\.DS_Store$/.test(n)).sort();
const zip = await writeZip(names.map((name) => ({ name, data: readFileSync(join(PLUGIN, name)) })));
if (check) {
  if (!existsSync(OUT) || Buffer.compare(Buffer.from(zip), readFileSync(OUT)) !== 0) stale.push("books/plugin/liber.plugin is out of date");
  for (const s of soft) console.log(`::warning::${s} (run node tools/plugin/sync.mjs when convenient)`);
  if (stale.length) { for (const s of stale) console.error("::error::" + s); console.error("Fix: node tools/plugin/sync.mjs"); process.exit(1); }
  console.log(`Plugin in step: ${copies.length} engine files, ${names.length} files packed.`);
} else {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, zip);
  console.log(`Copied ${copies.length} engine files; wrote ${relative(REPO, OUT)} (${(zip.length / 1024).toFixed(0)} KB, ${names.length} files).`);
}
