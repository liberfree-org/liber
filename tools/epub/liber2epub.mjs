// liber2epub: turn a Liber book folder into an EPUB 3 "classic edition" (Node). The work is done by
// epub-core.mjs, which also runs in browsers (Liber Studio); this file reads the folder and zips the result.
// Node only, no packages. CLI: node tools/epub/cli.mjs <book-folder> [-o out.epub]
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { writeZip } from "./zipwrite.mjs";
import { buildEpubEntries, EPUB_TYPE } from "./epub-core.mjs";

export { EPUB_TYPE, buildEpubEntries };

/**
 * Build the classic-edition EPUB for one book folder. Options as buildEpubEntries (web, store, publisher).
 * @returns {{ bytes: Buffer, files: string[], warnings: string[], stats: object }}
 */
export function buildEpub(dir, o = {}) {
  const slug = posix.basename(dir.replace(/\\/g, "/").replace(/\/$/, ""));
  const src = {
    slug,
    has: (f) => existsSync(join(dir, f)) && statSync(join(dir, f)).isFile(),
    text: (f) => readFileSync(join(dir, f), "utf8"),
    bytes: (f) => readFileSync(join(dir, f)),
  };
  const { entries, date, warnings, stats } = buildEpubEntries(src, o);
  const bytes = writeZip(entries, date);
  return { bytes, files: entries.map((e) => e.name), warnings, stats: { ...stats, bytes: bytes.length } };
}
