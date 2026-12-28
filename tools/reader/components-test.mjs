#!/usr/bin/env node
// Checks the component package on a plain web page that is not a Liber book: all four components, from one script tag,
// with the script served from another site, on a phone and a laptop.
//   node tools/reader/components-test.mjs [folder for screenshots]
// Needs Playwright (npm install --no-save playwright && npx playwright install chromium). Exits 1 on a failure.
// Licence: MIT, The Liber contributors.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, serve, must, BOOKS, SIZES } from "./lib.mjs";

const shots = process.argv[2], PATH = "/components/1/";
/* The site the script comes from: only this server allows other sites to load from it, as liberfree.org does. */
const missing = [];
const cdn = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://x").pathname;
    if (!path.startsWith(PATH)) throw 0;
    const body = await readFile(join(BOOKS, path)), type = /js$/.test(path) ? "text/javascript" : /css$/.test(path) ? "text/css" : "application/json";
    res.writeHead(200, { "Content-Type": type, "Access-Control-Allow-Origin": "*" }).end(body);
  } catch { missing.push(req.url); res.writeHead(404).end(); }
});
await new Promise((done) => cdn.listen(0, "127.0.0.1", done));
const TAG = `<script src="http://127.0.0.1:${cdn.address().port}${PATH}liber-components.js"></script>`;
const story = [1, 2, 3, 4, 5, 6].map((n) => `<p id="p${n}" style="margin:0 0 70vh">${{ 1: "Johannes Gutenberg used movable type in Mainz. ", 4: "Franklin sold almanacs. Franklin was a printer. " }[n] || ""}This is paragraph ${n}, with a few more words to read.</p>`).join("\n");
const TIMINGS = { items: [1, 2, 3, 4, 5, 6].map((n) => ({ at: `p${n}`, t: (n - 1) * 20 })), end: 120 };
const PAGE = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>A plain page</title>${TAG}
<liber-listen id="rec" audio="/recording.mp3" timings="/timings.json" credit="A. Reader"></liber-listen>
<liber-listen id="lost" audio="/missing.mp3" timings="/timings.json"></liber-listen>
<liber-listen id="voice"></liber-listen>
<liber-layer id="notes" src="/components/demo/notes.json"></liber-layer>
<liber-layer id="people" src="/components/demo/people.json" on></liber-layer>
<liber-share title="A plain page" author="Someone"></liber-share>
<liber-map src="/components/demo/places.json" follow style="position:sticky;top:0;height:30vh"></liber-map>
<article>${story}</article></html>`;

const CHECKS = {
  async layers(p) {
    await p.locator("#people button").waitFor();   /* the layer works once its file has loaded */
    const before = await p.locator("article").evaluate((a) => (document.querySelector("#people").toggle(false), a.innerHTML));
    await p.locator("#people button").click();
    must(await p.locator(".lx-name").count() === 3, "every name should be marked");
    await p.locator("#notes button").click();
    await p.locator(".lx-note").first().click();
    must(/Printers in China/.test(await p.locator("dialog.lc-sheet").innerText()), "the note did not open");
    must(/AI-written/i.test(await p.locator("dialog.lc-sheet").innerText()), "an AI note must say so");
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "detached" }).catch(() => { throw new Error("Escape did not close the note"); });
    await p.locator(".lx-name").last().focus();
    await p.keyboard.press("Enter");
    must(/statesman/.test(await p.locator("dialog.lc-sheet").innerText()), "the name did not open from the keyboard");
    await p.keyboard.press("Escape");
    for (const id of ["#notes", "#people"]) await p.locator(id + " button").click();
    must(await p.locator("article").evaluate((a) => a.innerHTML) === before, "turning the layers off did not restore the text");
  },
  async map(p) {
    await p.locator(".lx-pin-now").waitFor({ timeout: 12000 });
    must(/Mainz/.test(await p.locator(".lx-pin-now").innerText()), "the map should start in Mainz");
    must(await p.locator(".lx-pin").count() === 1, "the map gave away places the story has not reached");
    must(await p.locator("liber-map canvas").count() === 1, "no map was drawn");
    await p.locator("#p3").evaluate((x) => x.scrollIntoView({ block: "start" }));
    await p.waitForFunction(() => /Venice/.test((document.querySelector(".lx-pin-now") || {}).innerText), null, { timeout: 10000 });
  },
  async recording(p) {
    await p.locator("#rec .lc-start:enabled").click();
    await p.waitForFunction(() => document.querySelector("#p1.lc-reading"));
    must(/A. Reader/.test(await p.locator("#rec .lc-credit").innerText()), "no credit");
    await p.locator('#rec [data-do="forward"]').click();
    await p.locator('#rec [data-do="forward"]').click();
    await p.waitForTimeout(1200);
    must(await p.locator("#p3.lc-reading").count() === 1, "Next did not move the recording to paragraph 3");
    must(await p.locator('#rec [data-do="play"]').getAttribute("aria-label") === "Pause", "it is not playing");
    /* The page glides there, slower on a busy computer: wait for it to arrive. */
    await p.waitForFunction(() => { const r = document.querySelector("#p3").getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }, null, { timeout: 8000 }).catch(() => { throw new Error("the paragraph being read is off the screen"); });
    must(await p.locator("#rec .lc-player").evaluate((x) => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; }), "the controls are off the screen");
    if (shots) await p.screenshot({ path: join(shots, "player.png") });
    await p.locator('#rec [data-do="stop"]').click();
    must(await p.locator(".lc-reading").count() === 0, "Stop left a paragraph marked");
  },
  async "device voice"(p) {
    await p.locator("#voice .lc-start").click();
    await p.locator("#voice .lc-player").waitFor({ state: "hidden" });   /* gone once the whole page has been read */
    const said = await p.evaluate(() => window.spoken.join(" "));
    must(/^Johannes Gutenberg/.test(said) && /paragraph 6/.test(said), "it did not read the page in order: " + said.slice(0, 80));
    await p.evaluate(() => { window.spoken = []; });
    await p.locator("#lost .lc-start:enabled").click();
    await p.waitForFunction(() => /paragraph 6/.test(window.spoken.join(" ")));
  },
  async share(p) {
    await p.locator("#p1 .lx-name").waitFor();   /* the names layer splits this paragraph's text when its file loads, so wait, then find the words */
    await p.evaluate(() => {
      const words = "movable type", t = [...document.querySelector("#p1").childNodes].find((n) => n.nodeType === 3 && n.data.includes(words)), r = document.createRange(), at = t.data.indexOf(words);
      r.setStart(t, at); r.setEnd(t, at + words.length); getSelection().removeAllRanges(); getSelection().addRange(r);
    });
    await p.locator(".lc-pill").click();
    must((await p.locator(".lc-card blockquote").innerText()).trim() === "movable type", "the card has the wrong words");
    must((await p.locator(".lc-url").inputValue()).endsWith("#p1:~:text=movable%20type"), "wrong link: " + await p.locator(".lc-url").inputValue());
    const [file] = await Promise.all([p.waitForEvent("download"), p.locator('[data-do="picture"]').click()]);
    must(file.suggestedFilename() === "quote.png", "no picture");
    await p.keyboard.press("Escape");
    await p.locator("liber-share .lc-btn").click();
    must(/paragraph 1/.test(await p.locator(".lc-card").innerText()), "the button did not share the paragraph on screen");
  },
};

/* The last switch: Chrome won't let a page made up on the spot load from this computer. Both test sites live here. */
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--disable-features=LocalNetworkAccessChecks"] });
const site = await serve("");
let bad = 0;
await Promise.all(["phone", "laptop"].flatMap((size) => [...Object.entries(CHECKS), ["the demo page", null]].map(async ([name, check]) => {
  const context = await browser.newContext({ ...SIZES[size], acceptDownloads: true }), p = await context.newPage(), errors = [];
  let why = "";
  p.setDefaultTimeout(12000);
  p.on("pageerror", (e) => errors.push(e.message));
  if (process.env.DEBUG) p.on("console", (m) => console.log(size, name, m.text()));
  await p.addInitScript(() => {
    /* A voice that finishes at once, so the test can see what is read. */
    window.spoken = [];
    Object.defineProperty(window, "speechSynthesis", { value: { getVoices: () => [], cancel() {}, speak(u) { window.spoken.push(u.text.trim()); setTimeout(() => u.onend && u.onend({}), 20); } } });
    delete Navigator.prototype.share;
  });
  await p.route("**/plain.html", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: PAGE }));
  await p.route("**/timings.json", (r) => r.fulfill({ json: TIMINGS }));
  await p.route("**/_vercel/**", (r) => r.fulfill({ contentType: "text/javascript", body: "" }));
  try {
    if (check) { await p.goto(site.base + "/plain.html"); await check(p); }
    else {
      await p.goto(site.base + "/components/");
      await p.locator(".lx-pin-now").waitFor();
      must(await p.locator(".lx-note").count() === 3, "the demo's notes are not all marked");
      must(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page is wider than the screen");
      if (shots) { await p.locator(".demo").scrollIntoViewIfNeeded(); await p.waitForTimeout(2500); await p.screenshot({ path: join(shots, `components-${size}.png`), fullPage: true }); }
    }
    must(!errors.length, errors.join("; "));
  } catch (e) { why = e.message.split("\n")[0]; bad++; }
  console.log(`${why ? "FAIL" : "ok  "} ${name}, ${size}${why ? ": " + why : ""}`);
  await context.close();
})));
if (missing.length) { bad++; console.log("FAIL the package asked for files it does not have: " + [...new Set(missing)].join(", ")); }
await browser.close(); site.close(); cdn.close();
process.exit(bad ? 1 : 0);
