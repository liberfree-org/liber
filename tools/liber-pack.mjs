#!/usr/bin/env node
// Pack a Liber book folder into a .liber file (a zip). The Bookstream build and CI use this, so .liber
// files are build outputs and never need committing. Same layout as tools/liber-pack.py: `mimetype` first
// and stored, every other file in sorted order, fixed timestamps so the same folder always makes the same bytes.
// Usage: node tools/liber-pack.mjs <book-folder> [out.liber]
//        node tools/liber-pack.mjs --all books [--out dir]   every book folder (has book.json) under books/
// Licence: MIT. Node 18+, no packages.
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, basename, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { writeZip } from "./epub/zipwrite.mjs";

export const LIBER_MIMETYPE = "application/vnd.liber+zip";

function files(dir, root = dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (n.startsWith(".") || /\.(mp3|m4a|mp4)$/i.test(n)) continue;   /* narration and film clips stream from the media host; never packed */
    const p = join(dir, n);
    if (statSync(p).isDirectory()) files(p, root, out);
    else if (!(dir === root && n === "mimetype")) out.push(relative(root, p).split(sep).join("/"));
  }
  return out;
}

/** Zip a book folder; returns the .liber bytes. */
export function packBook(folder) {
  if (!existsSync(join(folder, "book.json"))) throw new Error(`${folder}: no book.json, not a Liber book`);
  const names = files(folder).sort();
  /* The reader is added to each book at build time (git keeps no copies): never pack or publish a book without it. */
  const need = new Set(names.includes("map/basemap.json") ? ["map/liber-map.js"] : []);
  for (const n of names) if (/^[^/]+\.html$/.test(n)) for (const m of readFileSync(join(folder, n), "utf8").matchAll(/<script src="((?:liber|reader-lists|end-live)\.js)"/g)) need.add(m[1]);
  const lacks = [...need].filter((n) => !names.includes(n));
  if (lacks.length) throw new Error(`${folder}: ${lacks.join(", ")} missing. Run: node tools/reader-sync.mjs`);
  return writeZip([{ name: "mimetype", data: LIBER_MIMETYPE, store: true }, ...names.map((name) => ({ name, data: readFileSync(join(folder, name)) }))], new Date(Date.UTC(2026, 0, 1)));
}

/** Pack one folder to a file; returns the size in bytes. */
export function packTo(folder, out) {
  const bytes = packBook(folder);
  writeFileSync(out, bytes);
  return bytes.length;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const a = process.argv.slice(2);
  if (a[0] === "--all" && a[1]) {
    const outDir = a[2] === "--out" && a[3] ? a[3] : a[1];
    mkdirSync(outDir, { recursive: true });
    const books = readdirSync(a[1]).map((n) => join(a[1], n)).filter((p) => statSync(p).isDirectory() && existsSync(join(p, "book.json")));
    let total = 0;
    for (const b of books) total += packTo(b, join(outDir, basename(b) + ".liber"));
    console.log(`Packed ${books.length} books (${(total / 1048576).toFixed(1)} MB) into ${outDir}`);
  } else if (a[0] && !a[0].startsWith("-")) {
    const folder = a[0].replace(/[\\/]+$/, "");
    const out = a[1] || folder + ".liber";
    console.log(`${out} (${Math.round(packTo(folder, out) / 1024)} KB)`);
  } else {
    console.error("Usage: node tools/liber-pack.mjs <book-folder> [out.liber]\n       node tools/liber-pack.mjs --all books [--out dir]");
    process.exit(2);
  }
}
