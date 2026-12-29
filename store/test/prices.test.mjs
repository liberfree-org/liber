import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { problems, passOnSale } from "../prices.mjs";
import { terms, privacy } from "../legal.mjs";
import { hold } from "../ready.mjs";
import { listProblems } from "../publish-outside.mjs";

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
const books = read("../catalog.json").books, prices = read("../prices.json"), paths = read("../paths.json").paths.map((p) => p.slug);
const L299 = "https://buy.stripe.com/two99", LPASS = "https://buy.stripe.com/pass1";
const open = { ...prices, links: { ...prices.links, 299: L299 }, passes: [{ ...prices.passes[0], checkoutUrl: LPASS }], termsEffective: "January 8, 2027" };
const book = { slug: "claude-x", title: "X", price: 299, sponsor: false, copyright: "Charles Stack", pass: "mastering-claude", checkoutUrl: L299, preview: ["ch-001.html"] };
const check = (change = {}, p = open, opts = {}) => problems([...books, { ...book, ...change }], p, { paths, ...opts }).join("\n");

test("today's store has no problems, and a complete minibook passes", () => {
  assert.deepEqual(problems(books, prices, { paths }), []);
  assert.equal(check(), "");
});

test("a book can't sell on another price's link", () => {
  assert.match(check({ checkoutUrl: prices.links[99] }), /299-cent link/);
  assert.match(check({ price: 99 }), /99-cent link/);
  assert.match(check({ price: 399 }), /no Payment Link for 399/);
  assert.match(check({}, prices), /no Payment Link for 299/);
  assert.match(check({}, { ...open, links: { 99: L299, 299: L299 } }), /same Payment Link/);
});

test("a book at another price names its copyright, and stays out of the public repository", () => {
  assert.match(check({ copyright: undefined }), /copyright/);
  assert.match(check({}, open, { isPublic: (s) => s === "claude-x" }), /public repository/);
  assert.match(check({}, open, { has: (s) => s !== "claude-x" }), /missing/);
  assert.match(check({ preview: [] }), /preview/);
  assert.match(check({}, { ...open, termsEffective: null }), /termsEffective/);
});

test("a pass tag must name a pass, on one of our own priced books", () => {
  assert.match(check({ pass: "mastering-cloud" }), /isn't in prices\.json/);
  assert.match(check({ price: 0 }), /free book/);
  assert.match(check({ rights: "US-ONLY" }), /sold everywhere/);
  assert.match(check({ outside: { publisher: "J" } }), /our own books/);
});

test("a pass is on sale once it has a checkout and a book is out", () => {
  assert.equal(passOnSale(books, open, "mastering-claude"), null);
  assert.equal(passOnSale([...books, book], prices, "mastering-claude"), null);
  assert.equal(passOnSale([...books, book], open, "mastering-claude").price, open.passes[0].price);
});

test("our private books wait for their files, and the private repository may publish them", () => {
  const cat = { books: [...books, book] };
  assert.deepEqual(hold(cat, { books: [] }, { books: books.map((b) => b.slug) }).held, ["claude-x"]);
  const list = { books: [{ slug: "claude-x", preview: ["ch-001.html"] }] };
  assert.deepEqual(listProblems(list, cat), []);
  assert.match(listProblems(list, { books: [{ ...book, copyright: undefined }] }).join(), /overwrite/);
});

test("terms and privacy change only when a pass or another price is on sale, alone or with author books", () => {
  assert.equal(terms(null, { on: null }), terms(null));
  const own = { on: "January 8, 2027", prices: true, pass: true };
  const t = terms(null, own), both = terms("February 1, 2027", own), p = privacy(null, own), pBoth = privacy("February 1, 2027", own);
  for (const x of [t, both]) { assert.match(x, /id="passes"/); assert.match(x, /Our books at other prices aren't included/); assert.doesNotMatch(x, /gifts for \$0\.99 each/); }
  assert.match(t, /Effective: January 8, 2027/);
  assert.match(both, /Effective: February 1, 2027/);
  assert.match(both, /Books by other authors/);
  for (const x of [p, pBoth]) assert.match(x, /book, pass or plan/);
  assert.doesNotMatch(terms(null, { ...own, pass: false }), /id="passes"/);
});

test("the pass page can show the series line and the notice, word for word", () => {
  const pass = prices.passes.find((p) => p.slug === "mastering-claude");
  assert.equal(pass.series, "Mastering Claude: independent guides by Charles Stack");
  assert.equal(read("../paths.json").paths.find((p) => p.slug === pass.path).note, "Mastering Claude is an independent series by Charles Stack, published by Sideways. It is not affiliated with, authorized, sponsored or approved by Anthropic. Claude is a trademark of Anthropic, PBC. Other trademarks belong to their owners.");
});
