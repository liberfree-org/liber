// Liber Studio tests: every sample manuscript becomes a valid Liber book, the three formats agree,
// footnotes become a Notes layer, and a revision keeps its paragraph IDs. Run: node --test tools/studio/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { importManuscript, makeBook, readPrevious, packLiber } from "../../../books/write/lib/studio.mjs";
import { buildEpub } from "../../epub/liber2epub.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const SAMPLES = join(REPO, "books/write/samples");
const assets = { styleCss: readFileSync(join(REPO, "books/write/book/style.css"), "utf8"), readerJs: "/* reader */" };
const load = (f) => new Uint8Array(readFileSync(join(SAMPLES, f)));
const texts = (book) => [...book.files].filter(([p]) => /^ch-\d+\.html$/.test(p)).map(([, h]) =>
  [...h.matchAll(/<(p|li|blockquote|h2)\s[^>]*id="[^"]+"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2].replace(/<[^>]+>/g, "").replace(/[‘’]/g, "'"))).flat();

for (const f of ["the-lamp-room.md", "the-lamp-room.docx"]) {
  test(`${f} becomes a valid Liber book`, async () => {
    const model = await importManuscript(f, load(f));
    const book = await makeBook(model, { ...assets, today: "2026-12-14" });
    assert.equal(book.check.status, "pass", JSON.stringify(book.check.results.filter((r) => r.level === "fail")));
    assert.equal(book.manifest.title, "The Lamp Room");
    assert.equal(book.manifest.chapters.length, 3);
    assert.deepEqual(book.manifest.chapters.map((c) => c.title), ["The Keeper", "The Letter", "The Key"]);
    const notes = JSON.parse(book.files.get("layers/notes.json"));
    assert.equal(notes.items.length, 2);
    assert.equal(notes.ai, false);
    for (const n of notes.items) {
      const html = book.files.get(`ch-${n.at.slice(1, 4)}.html`);
      const para = html.match(new RegExp(`id="${n.at}">([\\s\\S]*?)</p>`))[1].replace(/<[^>]+>/g, "");
      assert.ok(para.includes(n.quote), `quote "${n.quote}" is in ${n.at}`);
    }
    assert.match(book.files.get("ch-002.html"), /<ul>\s*<li id="c002-p\d{4}">the letter,<\/li>/);
    assert.match(book.files.get("ch-001.html"), /<hr class="break">/);
  });
}

test("Markdown, Word and EPUB give the same text", async () => {
  const md = await makeBook(await importManuscript("a.md", load("the-lamp-room.md")), assets);
  const docx = await makeBook(await importManuscript("a.docx", load("the-lamp-room.docx")), assets);
  assert.deepEqual(texts(md), texts(docx));
  // Round trip: Liber -> EPUB classic edition -> Liber Studio.
  const dir = mkdtempSync(join(tmpdir(), "studio-"));
  for (const [p, d] of md.files) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), d); }
  const epub = buildEpub(dir, { web: "https://example.org/x/" });
  const back = await makeBook(await importManuscript("a.epub", new Uint8Array(epub.bytes)), assets);
  assert.equal(back.check.status, "pass");
  assert.deepEqual(texts(back), texts(md));
  assert.equal(back.report.notes, 2);
});

test("a revised draft keeps the IDs of paragraphs that stayed", async () => {
  const first = await makeBook(await importManuscript("a.md", load("the-lamp-room.md")), assets);
  const prev = await readPrevious(await packLiber(first.files));
  let src = readFileSync(join(SAMPLES, "the-lamp-room.md"), "utf8")
    .replace("for eleven winters", "for twelve long winters")
    .replace("At midnight she climbed", "A brand new paragraph.\n\nAt midnight she climbed")
    .replace(/The envelope was dry[^\n]*\n\n/, "");
  const second = await makeBook(await importManuscript("a.md", new TextEncoder().encode(src)), { ...assets, prev });
  const ch1 = second.files.get("ch-001.html"), ch2 = second.files.get("ch-002.html");
  assert.match(ch1, /id="c001-p0001">Mara had kept the light on Gull Rock for twelve long winters/);
  assert.match(ch1, /id="c001-p0005">A brand new paragraph/);
  assert.match(ch1, /id="c001-p0004">At midnight/);
  assert.ok(!ch2.includes('id="c002-p0001"'), "a removed paragraph's ID is never reused");
  assert.equal(second.manifest.id, first.manifest.id);
  assert.equal(second.report.removedIds, 1);
});

test("unsupported files get a plain-English answer", async () => {
  await assert.rejects(importManuscript("book.pdf", new Uint8Array([37, 80])), /PDF isn’t supported/);
  await assert.rejects(importManuscript("book.doc", new Uint8Array([1])), /save it as \.docx/);
});
