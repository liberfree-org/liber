#!/usr/bin/env node
// Builds the reader, books/read/liber.js, from its source files in reader/src/. Edit those, never liber.js.
//   node tools/reader/build.mjs           write liber.js and the Claude plugin's copy
//   node tools/reader/build.mjs --check   exit 1 if liber.js is not what the sources make (CI)
// The numbered .js files are joined in order into one script (they share one scope, so order matters). A line
// with STYLES("name") gets reader/src/styles/name.css written into it: a saved book can meet a newer reader with
// its own old style.css, so the reader's styles always travel inside the script.
// In a .css file, keep each rule or comment on its own line; comments and line breaks are left out of the build.
// Node 18+, no packages. Licence: MIT, The Liber contributors.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = join(REPO, "reader/src"), OUT = join(REPO, "books/read/liber.js");
const NOTE = "/* Built from reader/src by tools/reader/build.mjs: edit the files there, not this one. */\n";

function styles(name) {
  const rules = readFileSync(join(SRC, "styles", name + ".css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  return "\n" + rules.map((r) => "      " + JSON.stringify(r)).join(" +\n");
}

export function build() {
  const files = readdirSync(SRC).filter((f) => /^\d\d-.*\.js$/.test(f)).sort();
  return NOTE + files.map((f) => readFileSync(join(SRC, f), "utf8")).join("").replace(/ STYLES\("([\w-]+)"\)/g, (_, name) => styles(name));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const want = build(), same = readFileSync(OUT, "utf8") === want;
  if (process.argv.includes("--check")) {
    console.log(same ? "liber.js is what reader/src makes." : "::error file=books/read/liber.js::Not what reader/src makes. Edit reader/src, then run: node tools/reader/build.mjs");
    process.exitCode = same ? 0 : 1;
  } else {
    if (!same) writeFileSync(OUT, want);
    execFileSync(process.execPath, [join(REPO, "tools/plugin/sync.mjs")], { stdio: "inherit" });
    console.log(same ? "liber.js was already up to date." : "Wrote books/read/liber.js.");
  }
}
