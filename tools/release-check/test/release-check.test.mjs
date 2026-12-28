// node --test tools/release-check/test/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { allBooks, changedFiles, touched } from "../books.mjs";
import { CannotRun, TESTS, attribute, bookIn, exitCode, runTests, smokeResults } from "../check.mjs";
import { liveState, wanted } from "../live.mjs";

test("books: a changed file belongs to its book; other files to none", () => {
  assert.deepEqual(touched(["books/emma/ch-001.html", "books/emma/book.json", "books/index.html", "store/catalog.json", "catalog/ids/walking.ids.json"]), ["emma", "walking"]);
});

test("books: for the EPUB, reader-only files don't count and EPUB code means every book", () => {
  assert.deepEqual(touched(["books/emma/style.css", "books/emma/liber.js", "books/emma.liber", "catalog/ids/emma.ids.json", "books/walking/ch-001.html"], { epub: true }), ["walking"]);
  for (const f of ["tools/epub/html.mjs", "tools/media.mjs", ".github/workflows/epubcheck.yml", "tools/release-check/epubcheck.mjs"]) assert.equal(touched([f], { epub: true }), null, f);
  assert.deepEqual(touched(["tools/epub/html.mjs"]), []);
});

test("books: an unknown base means every book, never none", () => {
  for (const base of [undefined, "", "0000000000000000000000000000000000000000", "not-a-commit"]) assert.equal(changedFiles(base), null);
  assert.ok(allBooks().length > 1000);
});

test("a line names a book only by its whole slug", () => {
  assert.equal(bookIn("books/the-iliad-pope/book.json: bad", ["the-iliad", "the-iliad-pope"]), "the-iliad-pope");
  assert.equal(bookIn("books/the-iliad-pope/book.json: bad", ["the-iliad"]), undefined);
});

test("a failure that names no book here still fails", () => {
  const found = new Map();
  attribute(found, ["emma"], ["books/other/style.css differs"], "x");
  assert.equal(found.get("*")[0].level, "fail");
});

test("phone results: passes, failures with their reasons, and books it never reached", () => {
  const { passed, failed } = smokeResults("PASS emma: 8 pages opened\nFAIL walking: 1 pages opened\n  ch-001.html: no page counter ()\n");
  assert.ok(passed.has("emma"));
  assert.deepEqual(failed.get("walking"), ["ch-001.html: no page counter ()"]);
  assert.ok(!passed.has("ulysses") && !failed.has("ulysses"));
});

const fake = (id, run, more = {}) => ({ id, about: id, run, ...more });
const status = async (...tests) => (await runTests(tests, ["a", "b"], {})).map((r) => r.status);

test("statuses and exit codes: a test that can't run is never a pass", async () => {
  const cannot = fake("x", async () => { throw new CannotRun("no browser"); });
  const pass = fake("p", async () => new Map());
  const fail = fake("f", async () => new Map([["a", [{ level: "fail", text: "bad" }]]]));
  const warn = fake("w", async () => new Map([["a", [{ level: "warn", text: "hm" }]]]));
  const na = fake("n", async () => new Map(["a", "b"].map((s) => [s, [{ level: "n/a", text: "" }]])));
  assert.deepEqual(await status(pass, fail, warn, na, cannot), ["pass", "fail", "warn", "n/a", "not run"]);
  assert.equal(exitCode(await runTests([pass, warn, na], ["a", "b"], {})), 0);
  assert.equal(exitCode(await runTests([pass, cannot], ["a", "b"], {})), 3);
  assert.equal(exitCode(await runTests([fail, cannot], ["a", "b"], {})), 1);
});

test("a test that breaks is a failure, and one without its pictures is not run", async () => {
  assert.deepEqual(await status(fake("b", async () => { throw new Error("oops"); })), ["fail"]);
  const pictures = fake("pictures", async () => { throw new CannotRun("offline"); }, { first: true });
  assert.deepEqual(await status(pictures, fake("p", async () => new Map(), { pictures: true })), ["not run", "not run"]);
});

test("every test has its own name and says what it does", () => {
  assert.equal(new Set(TESTS.map((t) => t.id)).size, TESTS.length);
  for (const t of TESTS) assert.ok(t.about && t.run, t.id);
});

const paid = { slug: "emma", price: 99, preview: ["ch-001.html"] }, chapters = ["ch-001.html", "ch-002.html"];
const site = (changes = {}) => async (url) => {
  const [, status, text = ""] = wanted(paid, chapters, true).find(([u]) => u === url);
  return { status, body: text, ...changes[url] };
};
const live = (get, published = ["emma"]) => liveState(paid, chapters, { published: new Set(published), opens: true, get });

test("live: on sale, waiting, or a problem", async () => {
  assert.equal((await live(site())).state, "on sale");
  assert.equal((await live(site(), [])).state, "waiting");
  assert.equal((await live(site({ "https://bookstream.global/books/emma/": { body: "Coming soon" } }))).state, "problem");
  assert.equal((await live(site({ "https://bookstream.global/emma/ch-002.html": { status: 200 } }))).state, "problem", "a paid chapter that opens free");
  assert.equal((await live(site({ "https://files.bookstream.cloud/emma.epub": { status: 200 } }))).state, "problem", "a paid EPUB anyone can download");
});

test("live: outside its country a book answers 451", () => {
  const codes = wanted(paid, chapters, false).filter(([u]) => u.startsWith("https://bookstream.global/emma/")).map(([, s]) => s);
  assert.deepEqual(codes, [451, 451, 451]);
});
