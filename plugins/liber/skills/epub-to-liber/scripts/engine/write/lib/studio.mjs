// Liber Studio core: manuscript in, Liber book out. The web page (liberfree.org/write) and the command
// line (tools/studio/cli.mjs) both use this file. Licence: MIT, The Liber contributors.
import { fromMarkdown } from "./markdown.mjs";
import { fromDocx } from "./docx.mjs";
import { fromEpub } from "./epub.mjs";
import { buildBook, readEdition, slugify, STUDIO_VERSION, RIGHTS } from "./build.mjs";
import { packLiber, packFolder } from "./zipwrite.mjs";
import { readZip } from "../../check/zip.mjs";
import { check, memorySource } from "../../check/libercheck.mjs";

export { buildBook, slugify, packLiber, packFolder, STUDIO_VERSION, RIGHTS };
const td = new TextDecoder();

/** What kind of manuscript is this? "docx" | "epub" | "markdown" | "liber" | null */
export function kindOf(name, bytes) {
  const n = String(name || "").toLowerCase();
  if (n.endsWith(".liber")) return "liber";
  if (n.endsWith(".epub")) return "epub";
  if (n.endsWith(".docx") || n.endsWith(".dotx")) return "docx";
  if (/\.(md|markdown|txt|text|mdown|mkd)$/.test(n)) return "markdown";
  if (n.endsWith(".doc")) throw new Error("Old Word files (.doc) can’t be read. Open it in Word (or Google Docs, Pages, LibreOffice) and save it as .docx.");
  if (n.endsWith(".pdf")) throw new Error("PDF isn’t supported: a PDF has lost the book’s structure. Use the Word, Google Docs (saved as .docx), Markdown or EPUB version.");
  if (n.endsWith(".pages")) throw new Error("Pages files can’t be read directly. In Pages choose File › Export To › Word, then use the .docx.");
  if (bytes && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const names = readZip(bytes).entries.map((e) => e.name);
    if (names.includes("word/document.xml")) return "docx";
    if (names.includes("META-INF/container.xml")) return "epub";
    if (names.includes("book.json")) return "liber";
  }
  return bytes && !bytes.slice(0, 2000).includes(0) ? "markdown" : null;
}

/** Read a manuscript. extra: Map of other dropped files (pictures for Markdown). */
export async function importManuscript(name, bytes, extra = new Map()) {
  const kind = kindOf(name, bytes);
  if (kind === "docx") return { kind, ...(await fromDocx(bytes)) };
  if (kind === "epub") return { kind, ...(await fromEpub(bytes)) };
  if (kind === "markdown") return { kind, ...fromMarkdown(td.decode(bytes), extra) };
  if (kind === "liber") throw new Error("That’s already a Liber book. To revise it, add your new manuscript first, then add this .liber under “Revising a published book”.");
  throw new Error("Liber Studio reads Word (.docx), Markdown (.md or .txt) and EPUB files.");
}

/** An earlier edition (.liber bytes), so a revision keeps its paragraph IDs. */
export async function readPrevious(bytes) {
  const z = readZip(bytes);
  const texts = new Map();
  for (const e of z.entries) if (/\.(html|json)$/.test(e.name)) texts.set(e.name, td.decode(await z.read(e.name)));
  if (!texts.has("book.json")) throw new Error("That file isn’t a Liber book (no book.json).");
  return readEdition((f) => texts.get(f));
}

/** Build, then check with libercheck (the same checks as liberfree.org/check and GitHub). */
export async function makeBook(model, opts = {}) {
  const built = buildBook(model, opts);
  const report = await check(memorySource(built.slug, Object.fromEntries(built.files)));
  return { ...built, check: report };
}
