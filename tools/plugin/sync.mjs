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
const OUT = join(REPO, "books/plugin/liber.plugin");
const ZIP = join(REPO, "books/plugin/enhanced-book.zip");   // the enhanced-book skill on its own, for Claude on the web
const check = process.argv.includes("--check");

// repo file -> path inside engine/ (keeps the relative imports working: write/lib -> ../../check)
const engine = [];
for (const f of readdirSync(join(REPO, "books/write/lib")).filter((f) => f.endsWith(".mjs")).sort()) engine.push([`books/write/lib/${f}`, `write/lib/${f}`]);
engine.push(["books/write/book/style.css", "write/book/style.css"], ["books/read/liber.js", "read/liber.js"],
  ["books/check/libercheck.mjs", "check/libercheck.mjs"], ["books/check/zip.mjs", "check/zip.mjs"]);
// The map a book carries: the plain coastline (public domain) and the code that draws it. No map tiles.
const MAP = "books/around-the-world-in-eighty-days/map";
const map = [["books/read/map/liber-map.js", "map/liber-map.js"], ["books/read/map/basemap.json", "map/basemap.json"], [`${MAP}/coast.geojson`, "map/coast.geojson"],
  ...["license-maplibre-gl.txt", "maplibre-gl-worker.mjs", "maplibre-gl.css", "maplibre-gl.mjs", "pmtiles.js", "readme.md"].map((f) => [`${MAP}/lib/${f}`, `map/lib/${f}`])];
// Each skill works on its own, so each has its own copy. enhanced-book also carries epub-to-liber's converter.
const SKILLS = { "epub-to-liber": engine, "enhanced-book": [...engine, ...map] };
const EPUB2LIBER = "plugins/liber/skills/epub-to-liber/scripts/epub2liber.mjs";
const copies = Object.entries(SKILLS).flatMap(([skill, list]) => list.map(([from, to]) => [from, `skills/${skill}/scripts/engine/${to}`]));
copies.push([EPUB2LIBER, "skills/enhanced-book/scripts/epub2liber.mjs"]);

// The reader script and book stylesheet change often; an older copy still makes a valid book, so drift there only warns.
const SOFT = /\/engine\/(read\/liber\.js|write\/book\/style\.css|map\/.*)$/;
let stale = [], soft = [];
for (const [from, to] of copies) {
  const src = readFileSync(join(REPO, from)), dest = join(PLUGIN, to);
  if (existsSync(dest) && Buffer.compare(src, readFileSync(dest)) === 0) continue;
  if (check) (SOFT.test(to) ? soft : stale).push(`plugins/liber/${to} differs from ${from}`);
  else { mkdirSync(dirname(dest), { recursive: true }); writeFileSync(dest, src); }
}
// No stray engine files (a file removed from the repo must leave the plugin too).
const want = new Set(copies.map(([, to]) => to));
const walk = (d) => readdirSync(d).flatMap((f) => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]);
const inPlugin = (f) => relative(PLUGIN, f).split("\\").join("/");
for (const skill of Object.keys(SKILLS)) for (const f of walk(join(PLUGIN, `skills/${skill}/scripts/engine`))) if (!want.has(inPlugin(f))) stale.push(`stray file ${relative(REPO, f)} (delete it)`);

// Pack: every file under plugins/liber, sorted, fixed timestamps, so the same plugin always makes the same bytes.
const names = walk(PLUGIN).map(inPlugin).filter((n) => !/(^|\/)\.DS_Store$/.test(n)).sort();
const pack = (list) => writeZip(list.map(([name, from]) => ({ name, data: readFileSync(join(PLUGIN, from)) })));
const zip = await pack(names.map((n) => [n, n]));
// A skill's zip has the skill's folder at its root.
const skillZip = await pack(names.filter((n) => n.startsWith("skills/enhanced-book/")).map((n) => [n.replace(/^skills\//, ""), n]));
if (check) {
  for (const [file, bytes] of [[OUT, zip], [ZIP, skillZip]]) if (!existsSync(file) || Buffer.compare(Buffer.from(bytes), readFileSync(file)) !== 0) stale.push(`${relative(REPO, file)} is out of date`);
  for (const s of soft) console.log(`::warning::${s} (run node tools/plugin/sync.mjs when convenient)`);
  if (stale.length) { for (const s of stale) console.error("::error::" + s); console.error("Fix: node tools/plugin/sync.mjs"); process.exit(1); }
  console.log(`Plugin in step: ${copies.length} engine files, ${names.length} files packed.`);
} else {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, zip);
  writeFileSync(ZIP, skillZip);
  console.log(`Copied ${copies.length} engine files; wrote ${relative(REPO, OUT)} (${(zip.length / 1024).toFixed(0)} KB, ${names.length} files) and enhanced-book.zip (${(skillZip.length / 1024).toFixed(0)} KB).`);
}
