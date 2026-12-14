// Photograph art/out/*.html to art/png/*.png (diagrams 1600 x 1000, cover 1800 x 2700). Dev only: needs Playwright. MIT.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { readdirSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "out"), png = join(here, "png");
mkdirSync(png, { recursive: true });
const browser = await chromium.launch();
for (const f of readdirSync(out).filter((f) => f.endsWith(".html"))) {
  const cover = f === "cover.html";
  const page = await browser.newPage({ viewport: cover ? { width: 1800, height: 2700 } : { width: 1600, height: 1000 } });
  await page.goto(pathToFileURL(join(out, f)).href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(png, f.replace(".html", ".png")) });
  await page.close();
}
await browser.close();
