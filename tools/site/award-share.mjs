#!/usr/bin/env node
// Draws the 1200 x 630 share picture for a winner of The Liber Award: books/award/<month>.png
//   NODE_PATH=$(npm root -g) node tools/site/award-share.mjs [month, such as 2027-03; the newest winner if left out]
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "../reader/lib.mjs";
import { AWARD, WINNERS, monthName } from "./award.mjs";

const w = process.argv[2] ? WINNERS.find((x) => x.month === process.argv[2]) : WINNERS[0];
if (!w) throw new Error(`no winner for ${process.argv[2]} in books/award/winners.json`);
const font = (f) => `data:font/ttf;base64,${readFileSync(new URL(`../covers/fonts/${f}`, import.meta.url)).toString("base64")}`;
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<style>
@font-face { font-family: EBG; src: url(${font("ebg-regular.ttf")}); }
@font-face { font-family: EBG; font-style: italic; src: url(${font("ebg-italic.ttf")}); }
body { margin: 0; width: 1200px; height: 630px; box-sizing: border-box; padding: 70px 90px; background: #7a2e2a; color: #fbf8f2; font-family: EBG;
  display: flex; flex-direction: column; justify-content: space-between; outline: 2px solid #e8c98f; outline-offset: -26px; }
p, h1 { margin: 0; } .k { font-size: 40px; color: #e8c98f; } h1 { font-weight: 400; font-size: ${w.title.length > 40 ? 76 : 108}px; line-height: 1.05; }
.a { font-size: 36px; margin-top: 22px; color: #f3e6dc; font-style: italic; } .f { font-size: 34px; color: #f3e6dc; }
</style><p class="k">${AWARD} · ${monthName(w.month)}</p><div><h1>${esc(w.title)}</h1><p class="a">${esc(w.author)}</p></div><p class="f">${esc(w.kind)} · liberfree.org/award</p>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: fileURLToPath(new URL(`../../books/award/${w.month}.png`, import.meta.url)) });
await browser.close();
console.log(`books/award/${w.month}.png`);
