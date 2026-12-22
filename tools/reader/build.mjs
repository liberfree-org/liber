#!/usr/bin/env node
// Builds the two things made from reader/: edit the files there, never these.
//   books/read/liber.js             the reader: reader/src with reader/shared
//   books/components/1/             the component package: reader/components with reader/shared, and the map's files
//   node tools/reader/build.mjs           write both, and the Claude plugin's copy of the reader
//   node tools/reader/build.mjs --check   exit 1 if either is not what the sources make (CI)
// The numbered .js files are joined in order into one script (they share one scope, so order matters). A line
// with STYLES("name") gets styles/name.css written into it: a saved book can meet a newer reader with its own old
// style.css, so the reader's styles always travel inside the script.
// In a .css file, keep each rule or comment on its own line; comments and line breaks are left out of the build.
// Node 18+, no packages. Licence: MIT, The Liber contributors.
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const at = (path) => join(REPO, path), read = (path) => readFileSync(at(path), "utf8");
/* The package's version. A change that breaks a page using it needs a new first number, and that number's own folder. */
const VERSION = "1.0.0", PACKAGE = `books/components/${VERSION.split(".")[0]}`;
const NOTE = "/* Built from reader/src by tools/reader/build.mjs: edit the files there, not this one. */\n";

const rules = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.trim()).filter(Boolean);
const quoted = (list) => "\n" + list.map((r) => "      " + JSON.stringify(r)).join(" +\n");
/** The map's own rules, from the books' stylesheet, so a map looks the same in a book and on any page. */
const mapRules = () => rules(read("books/pride-and-prejudice/style.css")).filter((r) => /^(@keyframes lx-pulse|@media \(prefers-reduced-motion: reduce\) \{ \.lx-pin|\.lx-pin|\.lx-z-low|\.lx-period|\.lx-map( |-wait|-pop))/.test(r));
const parts = (dir) => readdirSync(at(dir)).filter((f) => /^\d+-.*\.js$/.test(f)).sort().map((f) => read(join(dir, f)));

export function build() {
  const [first, ...rest] = parts("reader/src");
  return NOTE + [first, ...parts("reader/shared"), ...rest].join("").replace(/ STYLES\("([\w-]+)"\)/g, (_, name) => quoted(rules(read(`reader/src/styles/${name}.css`))));
}
export function buildComponents() {
  const [first, ...rest] = parts("reader/components");
  return [first, ...parts("reader/shared"), ...rest].join("").replace("VERSION", VERSION)
    .replace(/ STYLES\("map"\)/, () => quoted(mapRules())).replace(/ STYLES\("components"\)/, () => quoted(rules(read("reader/components/components.css"))));
}
/** Every built file: its path and what it should hold. */
function outputs() {
  const files = [["books/read/liber.js", Buffer.from(build())], [`${PACKAGE}/liber-components.js`, Buffer.from(buildComponents())]];
  const from = "books/around-the-world-in-eighty-days/map";
  for (const f of ["liber-map.js", "basemap.json"]) files.push([`${PACKAGE}/map/${f}`, readFileSync(at(`books/read/map/${f}`))]);
  for (const f of ["coast.geojson", ...readdirSync(at(from + "/lib")).map((n) => "lib/" + n)]) files.push([`${PACKAGE}/map/${f}`, readFileSync(at(`${from}/${f}`))]);
  return files;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stale = outputs().filter(([path, want]) => !existsSync(at(path)) || !readFileSync(at(path)).equals(want));
  if (process.argv.includes("--check")) {
    for (const [path] of stale) console.log(`::error file=${path}::Not what reader/ makes. Edit the files in reader/, then run: node tools/reader/build.mjs`);
    if (!stale.length) console.log("The reader and the components are what reader/ makes.");
    process.exitCode = stale.length ? 1 : 0;
  } else {
    for (const [path, want] of stale) { mkdirSync(dirname(at(path)), { recursive: true }); writeFileSync(at(path), want); console.log(`Wrote ${path}.`); }
    if (!stale.length) console.log("Already up to date.");
    execFileSync(process.execPath, [at("tools/plugin/sync.mjs")], { stdio: "inherit" });
  }
}
