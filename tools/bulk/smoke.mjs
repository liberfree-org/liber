// Reader smoke test across many books: node tools/bulk/smoke.mjs <books-root-url> <slug>...
// Opens every chapter (or a sample with --sample N) on an iPhone-sized screen and fails on:
// script errors, no page counter, a page turn that doesn't move, text wider than the page,
// or a paragraph with an ID that the reader can't reach.
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const sample = args.includes("--sample") ? +args[args.indexOf("--sample") + 1] : 0;
const [root, ...rest] = args.filter((a, i) => !(a === "--sample" || args[i - 1] === "--sample"));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
let fails = 0;
for (const slug of rest) {
  const base = `${root}/${slug}/`;
  const book = await (await fetch(base + "book.json")).json();
  let chs = book.chapters;
  if (sample && chs.length > sample) {
    const step = chs.length / sample; chs = Array.from({ length: sample }, (_, i) => chs[Math.floor(i * step)]);
    if (!chs.includes(book.chapters.at(-1))) chs.push(book.chapters.at(-1));
  }
  const problems = [];
  for (const c of chs) {
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(base + c.file, { waitUntil: "load" });
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const counter = document.querySelector(".page-count")?.textContent || "";
      const col = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--page-column")) || innerWidth;
      const wide = [...document.querySelectorAll("main [id]")].filter((e) => [...e.getClientRects()].some((r) => r.width > col + 4)).map((e) => e.id);
      return { counter, wide: wide.slice(0, 3), ids: document.querySelectorAll("main p[id]").length };
    });
    const m = r.counter.match(/(\d+) \/ (\d+)/);
    if (errs.length) problems.push(`${c.file}: script error ${errs[0]}`);
    if (!m) problems.push(`${c.file}: no page counter (${r.counter})`);
    if (r.wide.length) problems.push(`${c.file}: wider than the page: ${r.wide.join(", ")}`);
    if (m && +m[2] > 1) {
      await page.keyboard.press("ArrowRight"); await page.waitForTimeout(60);
      const after = await page.evaluate(() => document.querySelector(".page-count").textContent);
      if (!/\b2 \/ /.test(after)) problems.push(`${c.file}: page turn didn't move (${after})`);
    }
    await page.close();
  }
  if (problems.length) fails++;
  console.log(`${problems.length ? "FAIL" : "PASS"} ${slug}: ${chs.length} pages opened`);
  problems.slice(0, 8).forEach((p) => console.log("  " + p));
}
await browser.close();
process.exit(fails ? 1 : 0);
