#!/usr/bin/env node
// Facing pictures (tools/queue/RUNBOOK.md, section 5): in an illustrated book, each picture shows on the page
// facing the passage it belongs to.
//
//   node tools/facing-check.mjs --list                               illustrated books without facing pages
//   python3 -m http.server -d books 8765 &
//   node tools/facing-check.mjs http://localhost:8765 <slug>…        turn every page and see which picture faces it
//
// A page always faces a picture of its own when it has one: anything else is a FAIL. When several share a page, the
// others wait for the next pages with no picture of their own, so in a crowded chapter some come up late. If the
// passage a late picture shows is further on, place it there.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const read = (f) => JSON.parse(readFileSync(f, "utf8"));
const plates = (slug) => {
  const l = (read(join("books", slug, "book.json")).layers || []).find((x) => x.id === "plates");
  return l ? read(join("books", slug, l.file)).items : [];
};
const [first, ...slugs] = process.argv.slice(2);

if (first === "--list") {
  let n = 0;
  for (const slug of readdirSync("books").sort()) {
    const f = join("books", slug, "book.json");
    if (!existsSync(f)) continue;
    const count = plates(slug).length;
    if (count && read(f).layout !== "facing") { n++; console.log(`${String(count).padStart(4)}  ${slug}`); }
  }
  console.log(`${n} illustrated books without facing pages`);
  process.exit(0);
}
if (!first || !slugs.length) { console.error("usage: node tools/facing-check.mjs --list | <base-url> <slug>…"); process.exit(2); }

const { chromium } = await import("playwright").catch(async () => (await import("node:module")).createRequire(import.meta.url)("playwright"));
const browser = await chromium.launch();
let bad = 0;

async function chapter(slug, no, items) {
  const name = `ch-${String(no).padStart(3, "0")}`;
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  // The map opens first in a book that has one; this check is about the pictures.
  await page.addInitScript((k) => localStorage.setItem(`liber:/${k}/facing-pick`, '"pictures"'), slug);
  await page.goto(`${first}/${slug}/${name}.html`);
  try { await page.waitForSelector(".lx-fp-fig", { timeout: 8000 }); }
  catch { await page.close(); return { name, missing: true }; }
  await page.waitForTimeout(500);
  const at = await page.evaluate((ids) => {
    const m = document.querySelector("main").getBoundingClientRect();
    return ids.map((id) => Math.max(0, Math.floor((document.getElementById(id).getBoundingClientRect().left - m.left + 2) / m.width)));
  }, items.map((i) => i.at));
  const pages = Number((await page.textContent(".page-count")).split("/").pop());
  const shown = new Map(), others = [];   // others: pages with a picture of their own that face another one
  for (let p = 0; p < pages; p++) {
    await page.waitForTimeout(160);   // the facing page follows the text 90 ms later
    const src = await page.evaluate(() => document.querySelector(".lx-fp-fig img, .lx-fp-fig video")?.getAttribute("src"));
    const k = items.findIndex((i) => src === (i.video || i.full || i.thumb));
    if (k >= 0 && p >= at[k] && !shown.has(k)) shown.set(k, p);
    if (at.includes(p) && !items.some((i, n) => at[n] === p && src === (i.video || i.full || i.thumb))) others.push(p + 1);
    if (p < pages - 1) await page.keyboard.press("ArrowRight");
  }
  await page.close();
  const late = items.map((i, k) => (shown.has(k) ? shown.get(k) - at[k] : null));
  return { name, late, items, others, own: new Set(at).size };
}

for (const slug of slugs) {
  const by = new Map();
  for (const i of plates(slug)) { const n = Number(i.at.slice(1, 4)); by.set(n, [...(by.get(n) || []), i]); }
  const todo = [...by], out = [];
  await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length) { const [n, items] = todo.shift(); out.push(await chapter(slug, n, items)); } }));
  const missing = out.filter((c) => c.missing).map((c) => c.name).sort();
  const late = out.filter((c) => !c.missing).flatMap((c) => c.late);
  const count = (f) => late.filter(f).length;
  const others = out.filter((c) => c.others?.length).sort((a, b) => a.name.localeCompare(b.name));
  const own = out.reduce((n, c) => n + (c.own || 0), 0), wrong = others.reduce((n, c) => n + c.others.length, 0);
  console.log(`${missing.length || wrong ? "FAIL" : "ok  "} ${slug}: ${late.length} pictures, ${count((d) => d === 0)} facing their passage, ` +
    `${count((d) => d === 1)} one page later, ${count((d) => d > 1)} more, ${count((d) => d === null)} only in the strip`);
  console.log(`     ${own - wrong} of ${own} pages with a picture of their own show it`);
  if (missing.length || wrong) bad++;
  for (const c of others) console.log(`     another picture in ${c.name}, page ${c.others.join(", ")}`);
  if (missing.length) { console.log(`     no facing picture in ${missing.join(", ")}`); }
  for (const c of out) if (c.late) c.late.forEach((d, k) => { if (d > 1) console.log(`     ${d} pages late: ${c.items[k].at} ${c.items[k].caption || ""}`); });
}
await browser.close();
process.exit(bad ? 1 : 0);
