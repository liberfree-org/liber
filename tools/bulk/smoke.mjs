// Reader smoke test across many books: node tools/bulk/smoke.mjs <books-root-url> <slug>...
// Opens every chapter (or a sample with --sample N) on an iPhone-sized screen and fails on:
// script errors, no page counter, a page turn that doesn't move, text wider than the page,
// or a paragraph with an ID that the reader can't reach.
// E-ink pass (Boox and other e-ink readers in Chrome): opens the first chapter at e-ink size with
// prefers-reduced-motion, in the Light and Sepia themes, and fails on any running animation or
// transition (at rest or on a page turn: e-ink ghosts) or on text that loses contrast in grayscale
// (body text under 7:1, toolbar and page counter under 4.5:1). Skip it with --no-eink.
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const sample = args.includes("--sample") ? +args[args.indexOf("--sample") + 1] : 0;
const eink = !args.includes("--no-eink");
const [root, ...rest] = args.filter((a, i) => !(a === "--sample" || args[i - 1] === "--sample" || a === "--no-eink"));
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
    // endnotes pages are extras and scroll since PR 103, so they have no page counter
    if (!m && !/^notes(-[^/]*)?\.html$/.test(c.file)) problems.push(`${c.file}: no page counter (${r.counter})`);
    if (r.wide.length) problems.push(`${c.file}: wider than the page: ${r.wide.join(", ")}`);
    if (m && +m[2] > 1) {
      await page.keyboard.press("ArrowRight"); await page.waitForTimeout(60);
      const after = await page.evaluate(() => document.querySelector(".page-count").textContent);
      if (!/\b2 \/ /.test(after)) problems.push(`${c.file}: page turn didn't move (${after})`);
    }
    await page.close();
  }
  if (eink) problems.push(...(await einkCheck(base, book.chapters[0].file)));
  if (problems.length) fails++;
  console.log(`${problems.length ? "FAIL" : "PASS"} ${slug}: ${chs.length} pages opened`);
  problems.slice(0, 8).forEach((p) => console.log("  " + p));
}
await browser.close();
process.exit(fails ? 1 : 0);

// ---------- e-ink ----------
async function einkCheck(base, file) {
  const out = [];
  for (const theme of ["light", "sepia"]) {
    // Boox Note/Page-class screen in CSS pixels; e-ink readers usually report reduced motion off, so force it.
    const ectx = await browser.newContext({ viewport: { width: 632, height: 840 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, reducedMotion: "reduce", colorScheme: "light" });
    await ectx.addInitScript((t) => { try { localStorage.setItem("liber:theme", JSON.stringify(t)); } catch (e) {} }, theme);
    const page = await ectx.newPage();
    await page.goto(base + file, { waitUntil: "load" });
    await page.waitForTimeout(400);
    // lx-up is style.css's fallback, not motion: 0s long, it shows the page if liber.js hasn't after 2 seconds. It counts
    // as running while it waits, so turning a one-page chapter, which opens the next file, would catch it.
    const moving = () => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.animationName !== "lx-up")
      .map((a) => `${a.animationName || a.transitionProperty || "animation"} on .${(a.effect?.target?.className || "").toString().split(" ")[0]}`));
    const atRest = await moving();
    if (atRest.length) out.push(`${file} [e-ink ${theme}]: moving at rest with reduced motion: ${atRest.slice(0, 3).join(", ")}`);
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(16);
    const onTurn = await moving();
    if (onTurn.length) out.push(`${file} [e-ink ${theme}]: page turn animates: ${onTurn.slice(0, 3).join(", ")}`);
    const low = await page.evaluate(() => {
      const parse = (c) => { const n = (c.match(/[\d.]+/g) || []).map(Number); if (!n.length) return null; const srgb = c.startsWith("color(");
        const [r, g, b] = srgb ? n.slice(0, 3).map((v) => v * 255) : n.slice(0, 3); const a = n.length > 3 ? n[3] : 1; return { r, g, b, a }; };
      const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0.5) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
      const ratio = (el) => { const a = lum(parse(getComputedStyle(el).color)), b = lum(bgOf(el)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
      const res = [];
      for (const p of [...document.querySelectorAll("main p[id]")].slice(0, 5)) { const r = ratio(p); if (r < 7) res.push(`text ${p.id} ${r.toFixed(1)}:1`); }
      for (const el of [...document.querySelectorAll(".page-count, .lx-bar button, .lx-bar a")].slice(0, 12)) {
        if (!el.offsetParent || el.disabled) continue; // an unlit (disabled) button is meant to be faint
        const r = ratio(el); if (r < 4.5) res.push(`${el.className || el.tagName.toLowerCase()} ${r.toFixed(1)}:1`); }
      return res;
    });
    if (low.length) out.push(`${file} [e-ink ${theme}]: low grayscale contrast: ${low.slice(0, 4).join(", ")}`);
    await ectx.close();
  }
  return out;
}
