import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { listProblems, folderProblems } from "../publish-outside.mjs";

const catalog = { books: [{ slug: "ours", price: 99 }, { slug: "theirs", price: 499, preview: ["ch-001.html"], outside: { publisher: "Jane Doe" } }] };
const book = { slug: "theirs", preview: ["ch-001.html"] };
const list = (books, takenDown) => listProblems({ books, takenDown }, catalog, (s) => s === "folder-here").join("\n");

test("publish.json: a good list passes, and an empty one", () => {
  assert.equal(list([book, { slug: "new-one", preview: ["ch-001.html"] }]), "");
  assert.equal(list([], ["gone"]), "");
});

test("publish.json: it can't touch our own books, or anything outside a book's folder", () => {
  for (const slug of ["ours", "folder-here"]) {
    assert.match(list([{ ...book, slug }]), /our own books/);
    assert.match(list([], [slug]), /our own books/);
  }
  for (const slug of ["", "../ours", "a/b", "*", "Theirs", "a b", undefined]) assert.match(list([{ ...book, slug }]), /not a book's folder name/);
  assert.match(list([book, book]), /twice/);
  assert.match(list([], ["theirs"]), /off sale/);
  assert.match(list(undefined), /must be a list/);
});

test("publish.json: free chapters are named and match the catalog", () => {
  assert.match(list([{ ...book, preview: [] }]), /free chapters/);
  assert.match(list([{ ...book, preview: ["ch-001.html", "ch-002.html"] }]), /differ from catalog/);
});

const long = "Nobody in the town could say who had wound the clock that winter, only that it kept good time and that the stairs were swept, and so the council let the matter rest until the thaw came and the river took the bridge away again.";
function check(files = {}, change = {}) {
  const dir = mkdtempSync(join(tmpdir(), "outside-"));
  const all = { "book.json": JSON.stringify({ chapters: [{ file: "ch-001.html" }, { file: "ch-002.html" }] }), "ch-001.html": "<p>Free.</p>", "ch-002.html": `<p id="a">${long}</p>`, "liber.js": "", "images/cover.jpg": "", ...files };
  for (const [f, text] of Object.entries(all)) if (text !== null) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
  if (change.link) symlinkSync("/etc/hostname", join(dir, "images/x.jpg"));
  try { return folderProblems(dir, { ...book, ...change }).join("\n"); } finally { rmSync(dir, { recursive: true }); }
}

test("a book's folder: a good one passes", () => {
  assert.equal(check(), "");
  assert.equal(check({ "try.js": "" }, { scripts: ["try.js"] }), "");
  assert.equal(check({ "notes.html": "<p>In chapter 2 the council “let the matter rest”.</p>" }), "");
});

test("a book's folder: nothing a stranger could read for free", () => {
  for (const f of ["book.docx", "practice/one.txt", "source.md", "old.epub", "ch-002.html.bak"]) assert.match(check({ [f]: "x" }), /open to anyone/);
  assert.match(check({ ".notes/x.json": "{}" }), /hidden/);
  assert.match(check({ "more/ch-003.html": "x" }), /top of the book/);
  assert.match(check({}, { link: true }), /link to another file/);
  assert.match(check({ "notes.html": `<p><i>${long.replace(",", ",</i>")}</p>` }), /notes\.html is open to anyone/);
  assert.match(check({ "layers/x.json": JSON.stringify({ t: long.replace(" and so", "\nand so") }) }), /layers\/x\.json is open to anyone/);
  assert.match(check({ "book.json": JSON.stringify({ chapters: [{ file: "ch-001.html" }, { file: "epilogue.html" }] }) }), /only locks pages/);
  assert.match(check({ "ch-002.html": null }), /nothing to sell/);
});

test("a book's folder: no script we haven't read", () => {
  assert.match(check({ "try.js": "" }), /own script/);
  assert.match(check({ "notes.html": '<p onclick="x()">Hi</p>' }), /script inside/);
  assert.match(check({ "notes.html": '<a href="javascript:x()">Hi</a>' }), /script inside/);
  assert.match(check({ "images/a.svg": "<svg><script>x()</script></svg>" }), /script inside/);
});
