// Screenshot the map page: node tools/the-canterbury-tales/map-render.mjs map.html map.png
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 3984, height: 2204 } });
await p.goto("file://" + resolve(process.argv[2]));
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: process.argv[3] });
await b.close();
