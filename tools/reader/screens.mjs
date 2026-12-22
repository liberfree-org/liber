#!/usr/bin/env node
// Photographs the same pages with two copies of the reader, so a refactor can be checked by eye.
//   node tools/reader/screens.mjs <old liber.js> [new liber.js] [folder]
// The new reader is books/read/liber.js and the folder is /tmp/reader-screens unless you say otherwise. Pages that
// look different are saved there as <page>.old.png and <page>.new.png; pages that match to the pixel are only counted.
// Maps are left blank: they are still drawing when the picture is taken.
// Needs Playwright (npm install --no-save playwright && npx playwright install chromium). Licence: MIT, The Liber contributors.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ALL, BOOKS, SIZES, chromium, file, serve, settled, stayHome } from "./lib.mjs";

const [oldReader, newReader = join(BOOKS, "read/liber.js"), out = "/tmp/reader-screens"] = process.argv.slice(2);
if (!oldReader) { console.log("Which reader is the old one? node tools/reader/screens.mjs <old liber.js>"); process.exit(1); }

/* The Share window shows the address, and the two sites differ in theirs. */
const hidePort = () => { const n = document.querySelector(".lx-url"); n.value = n.value.replace(/:\d+\//, "/"); };
/* Each view: what to open, and what to do before the picture. */
const VIEWS = {
  page: (book) => [file(book)],
  end: (book) => [`${file(book)}#end`],
  settings: (book) => [file(book), (p) => p.locator(".lx-aa:visible").first().click().then(() => p.waitForTimeout(300))],
  share: (book) => [file(book), (p) => p.locator(".lx-share-btn").click().then(() => p.waitForTimeout(300)).then(() => p.evaluate(hidePort))],
  notes: (book) => [`${file(book)}?tab=notes`],
  title: () => ["index.html", null, true],
  contents: () => ["contents.html", null, true],
};
async function shot(browser, site, size, book, view) {
  const context = await browser.newContext({ ...SIZES[size], serviceWorkers: "block", reducedMotion: "reduce" });
  try {
    const page = await context.newPage(), [path, act, still] = VIEWS[view](book);
    await stayHome(context, site);
    await page.goto(`${site.base}/${book.slug}/${path}`);
    if (still) await page.waitForTimeout(700); else await settled(page);
    if (act) await act(page);
    return await page.screenshot({ animations: "disabled", caret: "hide", style: ".lx-map > * { visibility: hidden !important }" });
  } finally { await context.close(); }
}

const browser = await chromium.launch();
const sites = await Promise.all([oldReader, newReader].map((f) => serve(readFileSync(f, "utf8"))));
const queue = ALL.flatMap((book) => Object.keys(SIZES).flatMap((size) => Object.keys(VIEWS).map((view) => ({ book, size, view }))));
const total = queue.length, differ = [];
mkdirSync(out, { recursive: true });
await Promise.all([1, 2].map(async () => {
  while (queue.length) {
    const { book, size, view } = queue.shift(), name = `${book.slug}-${view}-${size}`;
    const [a, b] = await Promise.all(sites.map((site) => shot(browser, site, size, book, view)));
    if (a.equals(b)) continue;
    differ.push(name);
    writeFileSync(join(out, `${name}.old.png`), a); writeFileSync(join(out, `${name}.new.png`), b);
  }
}));
await browser.close();
sites.forEach((s) => s.close());
console.log(`${total - differ.length} of ${total} pages look the same.${differ.length ? ` Different, saved in ${out}:\n  ${differ.sort().join("\n  ")}` : ""}`);
