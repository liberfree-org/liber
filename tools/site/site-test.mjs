#!/usr/bin/env node
// Opens every liberfree.org page in Chromium, on a phone and a laptop, light and dark, and fails if one
// scrolls sideways, throws an error, misses a file, has a dead link, or lacks its header, footer or share preview.
//   NODE_PATH=$(npm root -g) node tools/site/site-test.mjs [folder for screenshots]
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, SIZES } from "../reader/lib.mjs";

const books = fileURLToPath(new URL("../../books/", import.meta.url)), shots = process.argv[2];
const PAGES = ["", "authors/", "award/", "award/rules/", "award/enter/", "award/winners/", "award/judges/", "badge/", "check/", "components/", "extensions/", "plugin/", "spec/", "stores/", "write/", "write/guide/", "read/",
  "help/", "help/basics/", "help/iphone/", "help/android/", "help/computer/", "help/e-readers/"];
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
const MOVED = JSON.parse(readFileSync(join(books, "vercel.json"), "utf8")).redirects.map((r) => r.source.replace(/\/?(:.*)?$/, "/"));

const fileAt = (path) => { let f = join(books, decodeURIComponent(path)); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html"); return existsSync(f) ? f : null; };
const server = createServer((q, r) => {
  const path = new URL(q.url, "http://x").pathname, f = fileAt(path);
  if (path.startsWith("/_vercel/")) return r.writeHead(200, { "content-type": "text/javascript" }).end();
  if (!f) return r.writeHead(404).end();
  r.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream" }).end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const site = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch(), bad = [], ids = new Map(), links = [];
if (shots) mkdirSync(shots, { recursive: true });

for (const size of ["phone", "laptop"]) for (const theme of ["light", "dark"]) {
  const context = await browser.newContext({ ...SIZES[size], colorScheme: theme, serviceWorkers: "block" });
  for (const path of PAGES) {
    const page = await context.newPage(), say = (what) => bad.push(`/${path} (${size}, ${theme}): ${what}`);
    page.on("pageerror", (e) => say(e.message));
    page.on("response", (r) => { if (r.url().startsWith(site) && r.status() >= 400) say(`missing ${r.url().slice(site.length)}`); });
    await page.goto(`${site}/${path}`, { waitUntil: "load" });
    const seen = await page.evaluate(() => ({
      wide: document.documentElement.scrollWidth - innerWidth, h1: document.querySelectorAll("h1").length,
      head: !!document.querySelector(".site-head nav"), foot: !!document.querySelector(".site-foot nav"),
      share: ["og:title", "og:description", "og:image"].every((p) => document.querySelector(`meta[property="${p}"]`)?.content), icon: !!document.querySelector("link[rel=icon]"),
      ids: [...document.querySelectorAll("[id]")].map((x) => x.id), links: [...document.querySelectorAll("a[href]")].map((a) => a.href),
    }));
    if (seen.wide > 0) say(`${seen.wide}px too wide`);
    if (seen.h1 !== 1) say(`${seen.h1} main headings`);
    if (path !== "read/" && !(seen.head && seen.foot)) say("no shared header or footer");
    if (!seen.share || !seen.icon) say("no share preview or icon");
    if (size === "phone" && theme === "light") { ids.set("/" + path, seen.ids); links.push(...seen.links.map((href) => ({ from: path, href }))); }
    if (shots) await page.screenshot({ path: join(shots, `${path.replace(/\/$/, "").replace(/\//g, "-") || "home"}-${size}-${theme}.png`), fullPage: size === "laptop" });
    await page.close();
  }
  await context.close();
}
for (const { from, href } of links) {
  const u = new URL(href);
  if (u.origin !== site || MOVED.some((m) => u.pathname.startsWith(m))) continue;
  if (!fileAt(u.pathname)) bad.push(`/${from}: dead link to ${u.pathname}`);
  else if (u.hash && ids.has(u.pathname) && !ids.get(u.pathname).includes(decodeURIComponent(u.hash.slice(1))) && u.hash !== "#feedback") bad.push(`/${from}: no ${u.hash} on ${u.pathname}`);
}
if (!fileAt("site/share.png")) bad.push("the share picture, site/share.png, is missing");
await browser.close(); server.close();
for (const b of new Set(bad)) console.error("FAIL " + b);
console.log(bad.length ? `${new Set(bad).size} problems` : `ok: ${PAGES.length} pages, phone and laptop, light and dark; ${links.length} links`);
process.exit(bad.length ? 1 : 0);
