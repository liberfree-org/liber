// Renders each Bookstream catalog book's cover.svg to a PNG for the OPDS catalog feed.
// OPDS 2.0 asks for at least one raster cover (JPEG, PNG, ...), and most reading apps can't show SVG.
// The PNGs live in store/site/covers/ (store assets, not part of the books, so .liber files are untouched).
// Run after adding a book or changing a cover:  node tools/store-covers.mjs   (needs Playwright; dev only)
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "store", "site", "covers");
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)("playwright");
const cat = JSON.parse(readFileSync(join(root, "store", "catalog.json"), "utf8"));
const force = process.argv.includes("--force");

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 400, height: 600 }, deviceScaleFactor: 1 });
for (const b of cat.books) {
  const m = JSON.parse(readFileSync(join(root, "books", b.slug, "book.json"), "utf8"));
  const src = join(root, "books", b.slug, m.cover || "images/cover.svg");
  const dest = join(out, b.slug + ".png");
  if (existsSync(dest) && !force) { console.log("kept   ", dest); continue; }
  // Inline the SVG (a file:// <img> is blocked from about:blank) and scale it to 400 x 600.
  const svg = readFileSync(src, "utf8").replace(/<svg\b/, '<svg width="400" height="600" style="display:block"');
  await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
  await page.screenshot({ path: dest, clip: { x: 0, y: 0, width: 400, height: 600 } });
  console.log("wrote  ", dest);
}
await browser.close();
