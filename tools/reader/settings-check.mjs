#!/usr/bin/env node
// Opens the reader's Settings in a real browser and checks that the Tabs switch and the Facing pages option work.
//   node tools/reader/settings-check.mjs                            this repo's books, with books/read/liber.js
//   node tools/reader/settings-check.mjs https://bookstream.global  a live site
//   node tools/reader/settings-check.mjs <site> <path to liber.js>  a live site with your copy of the reader
// 1. Tabs turned off stays off, and on stays on, with and without a #place in the address, on both pages of a
//    facing-pages book.
// 2. Facing pages shows in Settings even when book.json is slow, or fails the first time.
// Needs Playwright (npm install --no-save playwright && npx playwright install chromium). Exits 1 on a failure.
// Licence: MIT, The Liber contributors.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const BOOKS = resolve(dirname(fileURLToPath(import.meta.url)), "../../books");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };

let base = process.argv[2], server = null;
const patched = process.argv[3] && readFileSync(process.argv[3], "utf8");
if (!base) {
  /* Pictures live in R2, not in git: they answer 404 here, which these checks don't mind. */
  server = createServer(async (req, res) => {
    let file = resolve(join(BOOKS, decodeURIComponent(new URL(req.url, "http://x").pathname)));
    if (file.endsWith(sep + "liber.js")) file = join(BOOKS, "read/liber.js");   /* the source, even before reader-sync */
    try {
      if (!file.startsWith(BOOKS + sep)) throw new Error("outside books/");
      const body = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
}

const LC = "lewis-and-clark/ch-004.html", FIRE = [1280, 800], FIRE_TALL = [800, 1280], PHONE = [390, 844];
const visibleBars = () => [...document.querySelectorAll(".lx-tabs")].filter((n) => n.getClientRects().length).length;

async function openSettings(p) {
  await p.locator(".lx-aa:visible").first().click();
  await p.waitForSelector(".lx-settings [data-tabs]");
}

/** Turn Tabs off, then on again; each time the bars and the switch must agree with the choice. */
async function tabsStick(p, url, facing) {
  await p.goto(`${base}/${url}`);
  await p.waitForFunction(() => document.querySelector(".lx-tabs"), null, { timeout: 15000 });
  for (const want of [false, true]) {
    const say = `Tabs ${want ? "on" : "off"}: `;
    await openSettings(p);
    if (facing) await p.waitForSelector("[data-facing]", { timeout: 5000 }).catch(() => { throw new Error("no Facing pages option"); });
    const reloaded = p.waitForEvent("load", { timeout: 10000 }).catch(() => { throw new Error(say + "the page did not reload"); });
    await Promise.all([reloaded, p.locator("[data-tabs]").tap()]);
    if (want) await p.waitForFunction(() => document.querySelector(".lx-tabs"), null, { timeout: 15000 });
    await p.waitForTimeout(2500);   /* nothing marks "no bar is coming", so give a late one time to show */
    const bars = await p.evaluate(visibleBars);
    if ((bars > 0) !== want) throw new Error(`${say}${bars} tab bars showing`);
    await openSettings(p);
    if (await p.locator("[data-tabs]").isChecked() !== want) throw new Error(say + "the switch went back");
    await p.keyboard.press("Escape");
  }
}

/** Settings opened before book.json arrives gains the Facing pages option, switched on, without being reopened. */
async function facingAppears(p, url, onBookJson) {
  let n = 0;
  await p.route("**/book.json", (r) => onBookJson(r, ++n));
  await p.goto(`${base}/${url}`);
  await openSettings(p);
  if (await p.locator("[data-facing]").count()) throw new Error("book.json was not held back, so this checked nothing");
  await p.waitForSelector("[data-facing]", { timeout: 15000 }).catch(() => { throw new Error("the Facing pages option never appeared"); });
  for (const box of ["[data-two-pages]", "[data-facing]"]) {
    if (!await p.locator(box).isChecked() || !await p.locator(box).isEnabled()) throw new Error(`${box} should be on and usable`);
  }
}
const slow = (r) => setTimeout(() => r.continue().catch(() => {}), 3000);
const failsOnce = (r, n) => (n === 1 ? r.abort() : r.continue());

const CASES = [
  ["Tabs switch, facing pages", FIRE, LC, (p, u) => tabsStick(p, u, true)],
  ["Tabs switch, facing pages, #place", FIRE, LC + "#d1804-05-15", (p, u) => tabsStick(p, u, true)],
  ["Tabs switch, portrait, #place", FIRE_TALL, LC + "#d1804-05-15", (p, u) => tabsStick(p, u, true)],
  ["Tabs switch, phone, #place", PHONE, "pride-and-prejudice/ch-001.html#c001-p0010", (p, u) => tabsStick(p, u, false)],
  ["Facing pages option, slow book.json", FIRE, LC, (p, u) => facingAppears(p, u, slow)],
  ["Facing pages option, book.json fails once", FIRE, LC, (p, u) => facingAppears(p, u, failsOnce)],
];

const browser = await chromium.launch();
let bad = 0;
await Promise.all(CASES.map(async ([name, [width, height], url, run]) => {
  const c = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, serviceWorkers: "block" });
  const p = await c.newPage();
  if (patched) await p.route("**/liber.js", (r) => r.fulfill({ contentType: "text/javascript", body: patched }));
  let fail = "";
  try { await run(p, url); } catch (e) { fail = e.message.split("\n")[0]; bad++; }
  console.log(`${fail ? "FAIL" : "ok  "} ${name} (${width}x${height}, ${url})${fail ? ": " + fail : ""}`);
  await c.close();
}));
await browser.close();
server?.close();
process.exit(bad ? 1 : 0);
