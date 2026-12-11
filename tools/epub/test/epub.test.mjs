// node --test tools/epub/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readZip } from "../../libercheck/zip.mjs";
import { buildEpub } from "../liber2epub.mjs";
import { parse, xhtml } from "../html.mjs";

const books = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "books");
const ids = (html) => [...html.matchAll(/\sid="(c\d{3}-[^"]+)"/g)].map((m) => m[1]);
const utf8 = new TextDecoder();

test("html: void elements close, entities become XML-safe", () => {
  assert.equal(xhtml(parse('<p id="a">Tom &amp; Jerry<br>next&nbsp;line</p>')), '<p id="a">Tom &amp; Jerry<br/>next line</p>');
});

for (const slug of ["pride-and-prejudice", "the-divine-comedy"]) {
  test(`${slug}: mimetype first and stored, every paragraph ID kept, link back to the enhanced edition`, async () => {
    const book = JSON.parse(readFileSync(join(books, slug, "book.json"), "utf8"));
    const { bytes, warnings } = buildEpub(join(books, slug), { web: `https://bookstream.global/${slug}/` });
    assert.deepEqual(warnings, []);
    const z = readZip(bytes);
    assert.deepEqual(z.first, { name: "mimetype", method: 0, extra: 0 });
    assert.equal(utf8.decode(await z.read("mimetype")), "application/epub+zip");
    for (const c of book.chapters) {
      const src = readFileSync(join(books, slug, c.file), "utf8");
      const out = utf8.decode(await z.read("EPUB/" + c.file.replace(/\.html$/, ".xhtml")));
      assert.deepEqual(ids(out), ids(src), `${c.file}: paragraph IDs changed`);
      assert.ok(out.includes(`href="https://bookstream.global/${slug}/${c.file}"`), `${c.file}: no link to the enhanced edition`);
    }
    const colophon = utf8.decode(await z.read("EPUB/colophon.xhtml"));
    assert.ok(colophon.includes("Read the enhanced edition free at Bookstream"));
    assert.ok(!/full edition/i.test(colophon));
  });
}
