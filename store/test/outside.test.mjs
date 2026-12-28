import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { problems, soldIn, reword } from "../outside.mjs";
import { terms, privacy, termsSwaps, privacySwaps } from "../legal.mjs";

const books = JSON.parse(readFileSync(new URL("../catalog.json", import.meta.url), "utf8")).books;
const open = { taxReady: "2027-01-10", termsEffective: "February 1, 2027" };
const good = { slug: "x", title: "X", price: 499, sponsor: false, checkoutUrl: "https://buy.stripe.com/test1", preview: ["ch-001.html"], outside: { publisher: "Jane Doe" } };
const check = (change = {}, launch = open, opts) => problems([...books, { ...good, ...change }], launch, opts);

test("a complete author book passes, and a store without one needs nothing", () => {
  assert.deepEqual(check(), []);
  assert.deepEqual(problems(books.filter((b) => !b.outside), {}), []);
});

test("no author book goes on sale before sales tax is ready and the terms have a date", () => {
  assert.match(check({}, { ...open, taxReady: null }).join(), /taxReady/);
  assert.match(check({}, { ...open, termsEffective: null }).join(), /termsEffective/);
});

test("price, Sponsor choice, own payment link and page details are required", () => {
  const shared = books.find((b) => b.checkoutUrl).checkoutUrl;
  for (const [change, says] of [
    [{ price: 298 }, /\$2\.99/], [{ price: 0 }, /\$2\.99/], [{ sponsor: undefined }, /sponsor/],
    [{ checkoutUrl: shared }, /another book/], [{ checkoutUrl: undefined }, /own Stripe/], [{ preview: [] }, /preview/],
    [{ rights: "US-ONLY" }, /outside\.only/], [{ outside: {} }, /publisher/], [{ outside: { publisher: "J", ai: true } }, /made with AI/],
    [{ outside: { publisher: "J", hold: ["Washington"], places: "Not in Washington." } }, /places like/], [{ outside: { publisher: "J", hold: ["US-WA"] } }, /tell readers/],
  ]) assert.match(check(change).join("\n"), says);
  assert.match(check({}, open, { isPublic: () => true }).join(), /private/);
  assert.match(check({}, open, { has: () => false }).join(), /missing/);
});

test("a book is held back by state or country", () => {
  const b = (o) => ({ outside: { publisher: "J", places: "…", ...o } });
  const notWa = b({ hold: ["US-WA"] }), usOnly = b({ only: ["US"] }), both = b({ only: ["US"], hold: ["US-WA"] });
  assert.equal(soldIn(notWa, "US", "WA"), false);
  assert.equal(soldIn(notWa, "US", "PA"), true);
  assert.equal(soldIn(notWa, "US", ""), false); // can't tell which state
  assert.equal(soldIn(notWa, "CA", ""), true);
  assert.equal(soldIn(notWa, "", ""), false);
  assert.equal(soldIn(notWa, "", "", false), true); // local run
  assert.equal(soldIn(usOnly, "US", ""), true);
  assert.equal(soldIn(usOnly, "CA", "ON"), false);
  assert.equal(soldIn(both, "US", "WA"), false);
  assert.equal(soldIn(b({}), "FR", ""), true);
  assert.equal(soldIn({}, "", ""), true); // our own books
});

test("the approved wording fits today's pages, and stays off until there is a date", () => {
  assert.doesNotMatch(terms(null), /Books by other authors/);
  assert.equal(terms(false), terms(null));
  const t = terms("February 1, 2027"), p = privacy("February 1, 2027");
  assert.match(t, /Effective: February 1, 2027/);
  assert.match(p, /Effective: February 1, 2027/);
  for (const [, to] of termsSwaps) assert.ok(t.includes(to));
  for (const [, to] of privacySwaps) assert.ok(p.includes(to));
  assert.throws(() => reword("abc", [["x", "y"]]));
});
