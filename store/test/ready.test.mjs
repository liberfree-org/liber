import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hold } from "../ready.mjs";

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
const catalog = read("../catalog.json"), upcoming = read("../upcoming.json");
const slugs = catalog.books.map((b) => b.slug);

test("books whose files are up all stay on sale, unchanged", () => {
  const r = hold(catalog, upcoming, { books: slugs });
  assert.deepEqual(r.held, []);
  assert.deepEqual(r.catalog, catalog);
  assert.deepEqual(r.upcoming, upcoming);
});

test("a new book is coming soon, with no price or checkout link, and the rest stay on sale", () => {
  const last = slugs.at(-1);
  const r = hold(catalog, upcoming, { books: slugs.slice(0, -1) });
  assert.deepEqual(r.held, [last]);
  assert.deepEqual(r.catalog.books, catalog.books.slice(0, -1));
  const soon = r.upcoming.books.filter((b) => b.slug === last);
  assert.equal(soon.length, 1);
  assert.equal(soon[0].price, undefined);
  assert.equal(soon[0].checkoutUrl, undefined);
});

test("a broken or nearly empty list stops the deploy", () => {
  assert.throws(() => hold(catalog, upcoming, {}));
  assert.throws(() => hold(catalog, upcoming, { books: [] }));
  assert.throws(() => hold(catalog, upcoming, { books: slugs.slice(0, 10) }));
});
