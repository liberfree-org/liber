// Node helpers for libercheck: folder and .liber sources, ID locks. Licence: MIT.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, basename, relative, sep } from "node:path";
import { check, zipSource, compareSources, checkExtension } from "./libercheck.mjs";

export function folderSource(dir) {
  const files = [];
  let bytes = 0;
  (function walk(d) {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      const st = statSync(p);
      if (st.isDirectory()) { if (n !== ".git" && n !== "node_modules") walk(p); }
      else { files.push(relative(dir, p).split(sep).join("/")); bytes += st.size; }
    }
  })(dir);
  files.sort();
  return { kind: "folder", name: dir, files, bytes, read: async (p) => new Uint8Array(readFileSync(join(dir, p))) };
}

export function liberSource(file) {
  return zipSource(file, new Uint8Array(readFileSync(file)));
}

export const sourceFor = (path) => (statSync(path).isDirectory() ? folderSource(path) : liberSource(path));

/**
 * Check a book folder and, if present (or given), its packed .liber. Returns one report per target.
 * opts: { liber: path|false, lock: path, writeLock: bool, strict: bool }
 */
export async function checkBook(path, opts = {}) {
  const src = sourceFor(path);
  let lock = null;
  if (opts.lock && existsSync(opts.lock)) lock = JSON.parse(readFileSync(opts.lock, "utf8"));
  const rep = await check(src, { lock, hashIds: !!opts.lock, strict: opts.strict });
  const reports = [rep];
  if (src.kind === "folder" && opts.liber !== false) {
    const lib = typeof opts.liber === "string" ? opts.liber : path.replace(/\/+$/, "") + ".liber";
    if (existsSync(lib)) {
      const zsrc = liberSource(lib);
      const zrep = await check(zsrc, { strict: opts.strict });
      const cmp = await compareSources(src, zsrc);
      if (!cmp.same) {
        const ex = [...cmp.differ.map((f) => `${f} differs`), ...cmp.onlyFolder.map((f) => `${f} not packed`), ...cmp.onlyZip.map((f) => `${f} only in the zip`)];
        zrep.results.unshift({ rule: "zip/stale", level: "fail", file: null, message: `${ex.length} difference${ex.length > 1 ? "s" : ""}, e.g. ${ex.slice(0, 3).join("; ")}.`, fix: "The folder changed after packing: repack with tools/liber-pack.py <folder>." });
        zrep.counts.fail++; zrep.status = "fail";
      }
      reports.push(zrep);
    }
  }
  return { reports, ids: rep.ids, lockExisted: !!lock };
}

/** Every book folder (has book.json) directly under a directory, e.g. books/. */
export function bookFolders(dir) {
  return readdirSync(dir).map((n) => join(dir, n)).filter((p) => statSync(p).isDirectory() && existsSync(join(p, "book.json"))).sort();
}

export function extensionFolders(dir) {
  const ext = join(dir, "extensions");
  if (!existsSync(ext)) return [];
  return readdirSync(ext).map((n) => join(ext, n)).filter((p) => statSync(p).isDirectory() && existsSync(join(p, "extension.json"))).sort();
}

export async function checkExtensionFolder(dir, booksDir) {
  const e = JSON.parse(readFileSync(join(dir, "extension.json"), "utf8"));
  const bookDir = join(booksDir, e.bookFolder || "");
  const bookSrc = e.bookFolder && existsSync(join(bookDir, "book.json")) ? folderSource(bookDir) : null;
  return checkExtension(folderSource(dir), bookSrc);
}

export { basename };
