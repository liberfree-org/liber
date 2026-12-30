#!/usr/bin/env node
// Reads six books in a real browser, on a phone, a tablet and a laptop, and checks that the reader still works:
// page turns, saved place, share links, layers, settings, search and reading offline, plus what each book is here
// for (notes on a chapter's title, lines of poetry, the story map, read to me and a choice of narrator, page turns that follow the voice, facing pages, page color, tap-to-play sounds, pictures beside
// their passage, a translation beside the text, what a store keeps for its members).
//   node tools/reader/reader-tests.mjs                     every check, with books/read/liber.js
//   node tools/reader/reader-tests.mjs search phone        only the checks whose name has all of these words
//   node tools/reader/reader-tests.mjs --reader <liber.js> the same checks with another copy of the reader
//   node tools/reader/reader-tests.mjs --prove             breaks the reader on purpose, one way at a time, and
//                                                          fails unless the checks notice every break
// Nothing is fetched from the internet: pictures and map tiles answer 404, and the recording is a silent stand-in.
// Needs Playwright (npm install --no-save playwright && npx playwright install chromium). Exits 1 on a failure.
// Licence: MIT, The Liber contributors.
import { readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { ALL, BOOKS, COLORED, EDITIONS, FACING, HEARD, MAPPED, PLAIN, PLATES, POEMS, SIZES, TITLED, TUNED, chromium, file, look, must, serve, settled, stayHome } from "./lib.mjs";

const args = process.argv.slice(2);
const prove = args.includes("--prove");
const readerAt = args.indexOf("--reader");
const words = args.filter((a, i) => !a.startsWith("--") && !(readerAt >= 0 && i === readerAt + 1));
const READER = readFileSync(readerAt >= 0 ? args[readerAt + 1] : join(BOOKS, "read/liber.js"), "utf8");

/* ---------- what a reader sees ---------- */

async function open(t, path) {
  await t.page.goto(`${t.site.base}/${t.book.slug}/${path}`);
  await settled(t.page);
  return t.page.evaluate(look);
}
/** The next page, the way this device does it: a tap at the page's right edge, or the arrow key. */
async function turn(t, dir = 1) {
  if (t.size === "laptop") return t.page.keyboard.press(dir > 0 ? "ArrowRight" : "ArrowLeft");
  const b = await t.page.locator("main").boundingBox();
  await t.page.touchscreen.tap(b.x + b.width * (dir > 0 ? 0.96 : 0.04), b.y + b.height / 2);
}
const press = (t, target) => (t.size === "laptop" ? target.click() : target.tap());
async function settings(t) {
  await press(t, t.page.locator(".lx-aa:visible").first());
  await t.page.waitForSelector(".lx-settings");
}
const shut = async (t) => { await t.page.keyboard.press("Escape"); await t.page.waitForSelector(".lx-sheet", { state: "detached" }); };

/* ---------- the checks ---------- */

async function pageTurns(t) {
  let now = await open(t, file(t.book));
  must(now.page === 1 && now.pages > 1, `opened on page ${now.page} of ${now.pages}`);
  const read = new Set(now.seen), pages = now.pages;
  for (let n = 1; n <= pages; n++) {
    must(now.page === n && now.pages === pages, `page ${n} of ${pages} says ${now.page} of ${now.pages}`);
    must(!now.cut.length, `text cut off on page ${n}: ${now.cut[0]}`);
    now.seen.forEach((id) => read.add(id));
    if (n === pages) break;
    await turn(t);
    now = await t.page.evaluate(look);
  }
  const missed = now.all.filter((id) => !read.has(id));
  must(!missed.length, `never on screen: ${missed.slice(0, 3)}`);
  await turn(t);
  await t.page.waitForURL(`**/${file(t.book, 1)}*`, { timeout: 10000 }).catch(() => { throw new Error("the last page does not lead to the next chapter"); });
  await settled(t.page);
  await turn(t, -1);
  await t.page.waitForURL(`**/${file(t.book)}*`, { timeout: 10000 }).catch(() => { throw new Error("the first page does not lead back a chapter"); });
  await settled(t.page);
  now = await t.page.evaluate(look);
  must(now.page === now.pages, `going back a chapter landed on page ${now.page} of ${now.pages}`);
}

async function savedPlace(t) {
  await open(t, file(t.book));
  await turn(t);
  const left = await t.page.evaluate(look);
  must(left.page === 2, `turned to page ${left.page}, not 2`);
  const back = await open(t, file(t.book));
  must(back.page === 2 && back.seen.join() === left.seen.join(), `came back to page ${back.page}, not 2`);
}

async function shareLink(t) {
  await open(t, file(t.book));
  await turn(t);
  const here = await t.page.evaluate(look);
  await press(t, t.page.locator(".lx-share-btn"));
  const url = await t.page.locator(".lx-share .lx-url").inputValue();
  const id = decodeURIComponent(new URL(url).hash.slice(1));
  must(here.seen.some((x) => id === x || id.startsWith(x + "-")), `shares ${id}, which is not on this page`);
  /* A friend opens it, on a device that has never seen the book. */
  const c = await t.browser.newContext({ ...SIZES[t.size], serviceWorkers: "block" });
  try {
    const p = await c.newPage();
    await stayHome(c, t.site);
    await p.goto(url);
    await settled(p);
    const shown = await p.evaluate(look);
    must(shown.seen.some((x) => id === x || id.startsWith(x + "-")), `the link opens on page ${shown.page}, without ${id}`);
    must(await p.locator(".lx-shared-p").count(), "the shared passage is not marked");
  } finally { await c.close(); }
}

async function layers(t) {
  await open(t, file(t.book));
  const text = () => t.page.evaluate(() => [...document.querySelectorAll("main p[id]")].map((n) => n.textContent).join("\n"));
  const before = await text();
  for (const on of [true, false]) {
    await settings(t);
    await press(t, t.page.locator('.lx-settings [data-layer="notes"]'));
    await t.page.waitForFunction((want) => !!document.querySelector("main .lx-note") === want, on, { timeout: 8000 })
      .catch(() => { throw new Error(`notes ${on ? "never showed" : "stayed"} after turning them ${on ? "on" : "off"}`); });
    await shut(t);
    must(await text() === before, `turning notes ${on ? "on" : "off"} changed the author's words`);
    if (!on) continue;
    await open(t, file(t.book));
    must(await t.page.locator("main .lx-note").count(), "notes were off again after a reload");
    /* A note opens from the page it is on. */
    const at = await t.page.evaluate(() => document.querySelector("main .lx-note").closest("[id]").id);
    await open(t, `${file(t.book)}?at#${at}`);
    await t.page.locator("main .lx-note").first().dispatchEvent("click");
    must((await t.page.locator(".lx-sheet").innerText()).trim().length > 20, "the note is empty");
    await shut(t);
  }
}

/** A chapter title is a way in to the chapter list, except on words that carry a note: those open the note. */
async function titleNotes(t) {
  const note = t.page.locator("main .chapter > h1 .lx-note").first(), rest = t.page.locator("main .chapter > h1 .label");
  /* The sheet that opens: the chapter list is fetched first, so it can take a moment. */
  const opened = async () => {
    await t.page.waitForSelector(".lx-sheet", { timeout: 5000 }).catch(() => { throw new Error("tapping the title opens nothing"); });
    return await t.page.locator(".lx-chapters").count() ? "chapter list" : t.page.locator(".lx-sheet").innerText();
  };
  await open(t, file(t.book));
  await press(t, rest);
  must(await opened() === "chapter list", "the title does not open the chapter list");
  await shut(t);
  await settings(t);
  await press(t, t.page.locator('.lx-settings [data-layer="notes"]'));
  await note.waitFor();
  await shut(t);
  await press(t, note);
  const got = await opened();
  must(/Zoological Society/.test(got), `a tap on the title's note opens ${got === "chapter list" ? "the chapter list" : "something else"}`);
  await shut(t);
  await note.focus();
  await t.page.keyboard.press("Enter");
  must(/Zoological Society/.test(await opened()), "Enter does not open the title's note");
  await shut(t);
  await press(t, rest);
  must(await opened() === "chapter list", "with notes on, the rest of the title does not open the chapter list");
}

async function settingsKept(t) {
  const plain = await open(t, file(t.book));
  await settings(t);
  const size = () => t.page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("main p[id]")).fontSize));
  const small = await size();
  await press(t, t.page.locator('[data-size="1"]'));
  await press(t, t.page.locator('.lx-theme [data-theme="dark"]'));
  await shut(t);
  const check = async (when) => {
    must(await size() > small, `text is not larger ${when}`);
    must(await t.page.evaluate(() => document.documentElement.dataset.theme) === "dark", `the page is not dark ${when}`);
  };
  await check("after changing it");
  const bigger = await open(t, file(t.book));
  await check("after a reload");
  must(bigger.pages >= plain.pages, "larger text takes fewer pages");
  await settings(t);
  await press(t, t.page.locator("[data-scroll]"));
  await shut(t);
  await open(t, file(t.book));
  const room = await t.page.evaluate(() => { const m = document.querySelector("main"); m.scrollTop = 1e6; return m.scrollTop; });
  must(room > 100, "Scroll does not scroll");
}

async function search(t) {
  await open(t, file(t.book));
  await press(t, t.page.locator(".lx-find-btn"));
  await t.page.locator(".lx-find input").fill(t.book.word);
  await t.page.keyboard.press("Enter");
  const hit = async () => {
    await t.page.waitForSelector("mark.lx-hit-now", { timeout: 15000 }).catch(() => { throw new Error(`"${t.book.word}" was not found`); });
    await t.page.waitForTimeout(1400);   /* the reader checks the match's place again for this long */
    const m = await t.page.evaluate(() => {
      const r = document.querySelector("mark.lx-hit-now").getClientRects()[0], b = document.querySelector("main").getBoundingClientRect();
      return { text: document.querySelector("mark.lx-hit-now").textContent, shown: r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1,
        count: document.querySelector(".lx-find-n").textContent, file: location.pathname };
    });
    must(m.text.toLowerCase() === t.book.word.toLowerCase(), `marked "${m.text}"`);
    must(m.shown, `the match ${m.count} is off the page`);
    return m;
  };
  const first = await hit();
  must(/^\d+\/\d+/.test(first.count), `the count says "${first.count}"`);
  /* On to a later chapter: the search goes with the reader. */
  const here = await t.page.locator("mark.lx-hit").count();
  must(here < 60, "pick a rarer word for this book");
  for (let i = 0; i <= here && new URL(t.page.url()).pathname === first.file; i++) {
    await press(t, t.page.locator(".lx-find-next"));
    await t.page.waitForTimeout(150);
  }
  await t.page.waitForURL((u) => u.pathname !== first.file, { timeout: 5000 }).catch(() => { throw new Error("search never leaves this chapter"); });
  await settled(t.page);
  await hit();
}

/** Saved on the shelf, then opened with no signal, with the newest reader rather than the one it was saved with. */
async function readOffline(t) {
  const p = t.page, base = `${t.site.base}/read/`;
  await p.goto(base);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(async () => (await (await caches.open((await caches.keys()).find((k) => /^liber-shell-/.test(k)))).match("/read/liber.js")), null, { timeout: 15000 });
  await p.goto("about:blank");
  await p.goto(`${base}#add=${encodeURIComponent(`${t.site.base}/${t.book.slug}.liber`)}`);
  await p.waitForSelector("a.open", { timeout: 30000 }).catch(() => { throw new Error("the book never reached the shelf"); });
  await t.context.setOffline(true);
  const url = `${base}books/${t.book.slug}/${file(t.book)}`;
  await p.goto(url).catch(() => { throw new Error("the saved book does not open offline"); });
  await settled(p);
  await turn(t);
  const now = await p.evaluate(look);
  must(now.page === 2, "pages do not turn offline");
  await p.goto(url);
  await settled(p);
  must((await p.evaluate(look)).page === 2, "the place is lost offline");
  /* A film in the book, asked for the way Safari does: in parts, and not played unless the type is right. */
  const film = await p.evaluate(async (at) => {
    const ask = async (range) => { const r = await fetch(at, { headers: range ? { Range: range } : {} }), b = new Uint8Array(await r.arrayBuffer()); return [r.status, r.headers.get("Content-Type"), r.headers.get("Content-Range"), b.length, b[0]].join(" "); };
    const got = [await ask("bytes=0-1"), await ask("bytes=300-"), await ask("bytes=-10"), await ask("bytes=5000-"), await ask("")];
    const c = await caches.open("liber-books-v1"), old = await (await c.match(at)).blob();   /* as an older app kept it */
    await c.put(at, new Response(old, { headers: { "Content-Type": "application/octet-stream" } }));
    return [...got, await ask("bytes=0-1")];
  }, `${base}books/${t.book.slug}/media/film.mp4`);
  const want = ["206 video/mp4 bytes 0-1/1000 2 0", "206 video/mp4 bytes 300-999/1000 700 49", "206 video/mp4 bytes 990-999/1000 10 237", "416  bytes */1000 0 ", "200 video/mp4  1000 0", "206 video/mp4 bytes 0-1/1000 2 0"];
  film.forEach((x, i) => must(x.startsWith(want[i].trim()) || (i === 3 && x.startsWith("416")), `a film in a saved book answers "${x}", not "${want[i]}"`));
}

/** A book on map tiles of its own is drawn in the style it names, not the shared one, which knows nothing of its tiles. */
async function ownMapStyle(t) {
  const places = JSON.parse(readFileSync(join(BOOKS, t.book.slug, "layers/places.json"), "utf8")), asked = [];
  t.page.on("request", (r) => asked.push(new URL(r.url()).pathname.split("/").pop()));
  await t.page.route("**/layers/places.json", (r) => r.fulfill({ json: { ...places, basemap: { ...places.basemap, style: "map/own-style.json" } } }));
  await t.page.route("**/map/own-style.json", (r) => r.fulfill({ json: [] }));
  await open(t, file(t.book));
  await settings(t);
  const keep = t.page.locator("[data-follow]");
  if (!await keep.isChecked()) await press(t, keep);
  await t.page.waitForSelector(".lx-map .lx-pin", { timeout: 20000 }).catch(() => { throw new Error("no pins on the map"); });
  must(asked.includes("own-style.json") && !asked.includes("basemap.json"), "the map ignores the style its book names");
}

/** The rough backup coastline shows only when the map's tiles do not come: not after one failed request, but always with
    no signal. The tiles are made up here (empty ones: all sea), so any land on the map is the backup's. */
async function backupCoast(t) {
  if (t.size !== "laptop") return;
  for (const [what, fails, online, wanted] of [["one tile fails", 1, true, false], ["every tile fails", 1e9, true, true], ["one tile fails with no signal", 1, false, true]]) {
    const page = await t.context.newPage();
    await page.addInitScript(({ fails, online }) => {
      if (!online) Object.defineProperty(navigator, "onLine", { get: () => false });
      let left = fails;
      window.pmtiles = { Protocol: class { constructor() { this.tile = async (r) => {
        if (r.type === "json") return { data: { tiles: [r.url + "/{z}/{x}/{y}"], minzoom: 0, maxzoom: 6 } };
        if (left-- > 0) throw new Error("Failed to fetch");
        await new Promise((ok) => setTimeout(ok, 300));
        return { data: new ArrayBuffer(0) };
      }; } } };
    }, { fails, online });
    await page.goto(`${t.site.base}/${t.book.slug}/${file(t.book)}`);
    await settled(page);
    await page.locator('.lx-fp [data-fp="map"]').click();
    await page.waitForSelector(".lx-fp .lx-pin", { timeout: 20000 });
    let land = false;
    for (let n = 0; n < (wanted ? 60 : 12) && !(land && wanted); n++) {   /* the coastline is a 1 MB file, slow to draw on a busy computer: up to 15 seconds for it to come, 3 to see that it does not stay */
      await page.waitForTimeout(250);
      const shot = (await page.locator(".lx-fp .lx-map").first().screenshot()).toString("base64");
      land = await page.evaluate(async (src) => {
        const img = new Image(); img.src = "data:image/png;base64," + src; await img.decode();
        const c = new OffscreenCanvas(img.width, img.height).getContext("2d"); c.drawImage(img, 0, 0);
        const d = c.getImageData(0, 0, img.width, img.height).data; let n = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 0xf3) + Math.abs(d[i + 1] - 0xec) + Math.abs(d[i + 2] - 0xdc) < 9) n++;
        return n > d.length / 4 / 20;
      }, shot);
    }
    must(land === wanted, `the backup coastline ${wanted ? "is missing" : "stays"} when ${what}`);
    await page.close();
  }
}

async function lines(t) {
  await open(t, file(t.book));
  await press(t, t.page.locator(".lx-share-btn"));
  await press(t, t.page.locator('.lx-share [data-more="1"]'));
  const url = await t.page.locator(".lx-share .lx-url").inputValue();
  must(/#c003-p0001-l01~c003-p0001-l02$/.test(decodeURIComponent(url)), `two lines share as ${url.split("#")[1]}`);
  await t.page.goto("about:blank");
  await t.page.goto(url);
  await settled(t.page);
  must(await t.page.locator(".lx-shared-p").count() === 2, "the two lines are not marked");
}

async function storyMap(t) {
  await open(t, file(t.book));
  await settings(t);
  /* On a wide screen the facing page holds the map, and the text keeps its own half. */
  if (t.size !== "phone") {
    const keep = t.page.locator("[data-follow]");
    await t.page.waitForSelector(".lx-fp");
    const half = async (when) => { const w = (await t.page.locator("main").boundingBox()).width; must(Math.abs(w - innerHalf(t)) < 40, `the text is ${Math.round(w)} wide ${when}`); };
    const tab = (id) => t.page.locator(`.lx-fp [data-fp="${id}"]`).getAttribute("aria-selected");
    if (await keep.isChecked()) await press(t, keep);
    must(await tab("map") === "false", "the map stays on the facing page after it is switched off");
    await press(t, keep);
    must(await tab("map") === "true" && !await t.page.locator(".lx-dock").count(), "the map kept open is not on the facing page");
    await half("beside the map");
    await open(t, file(t.book, 1));
    await t.page.waitForSelector(".lx-fp .lx-pin", { timeout: 20000 }).catch(() => { throw new Error("the map does not stay for the next chapter"); });
    must(!await t.page.locator(".lx-dock").count(), "a second map opens beside the facing page");
    await half("in the next chapter");
    /* Without facing pages, the same choice puts the map beside the text. */
    await settings(t);
    await press(t, t.page.locator("[data-facing]"));
    must(await keep.isChecked(), "the map kept open is lost with the facing page");
    await shut(t);
  } else await press(t, t.page.locator("[data-follow]"));
  await t.page.waitForSelector(".lx-dock .lx-pin", { timeout: 20000 }).catch(() => { throw new Error("no pins on the map"); });
  await t.page.waitForFunction(() => document.querySelector(".lx-dock-now")?.textContent.trim(), null, { timeout: 5000 }).catch(() => { throw new Error("the map does not say where the story is"); });
  const box = await t.page.locator(".lx-dock-map").boundingBox(), text = await t.page.locator("main").boundingBox();
  must(box.width > 150 && box.height > 100, "the map has no room");
  must(box.x >= text.x + text.width - 1 || box.y >= text.y + text.height - 1 || box.y + box.height <= text.y + 1, "the map covers the text");
  await press(t, t.page.locator(".lx-dock-close"));
  must(!await t.page.locator(".lx-dock").count(), "the map does not close");
}

async function readToMe(t) {
  await open(t, file(t.book));
  await t.page.waitForTimeout(500);   /* the timings load after the page */
  await press(t, t.page.locator(".lx-listen"));
  await t.page.waitForSelector('.lx-pp[aria-label="Pause"]', { timeout: 10000 }).catch(() => { throw new Error("the recording does not play"); });
  const reading = () => t.page.evaluate(() => document.querySelector("main .lx-reading")?.id || "");
  const from = +(await reading()).slice(-4) || 0;
  for (let i = 0; i < 12; i++) await press(t, t.page.locator('.lx-player [data-p="1"]'));
  await t.page.waitForTimeout(1200);
  const at = await reading(), now = await t.page.evaluate(look);
  must(+at.slice(-4) >= from + 10, `twelve paragraphs on from ${from}, it reads ${at || "nothing"}`);
  must(now.seen.includes(at), `it reads ${at}, which is not on screen`);
  must(now.page > 1, "the page does not follow the voice");
  await press(t, t.page.locator(".lx-pclose"));
  must(!await t.page.locator(".lx-player, .lx-reading").count(), "it does not stop");
}

/** A paragraph that runs over two pages: the page turns when the voice gets to the words on the next one, not at half its time. */
async function voiceTurns(t) {
  const LONG = 20;   /* seconds given to every paragraph, so a share of its time is easy to jump to */
  const layer = JSON.parse(readFileSync(join(BOOKS, t.book.slug, "layers/audio.json"), "utf8")), here = layer.chapters[file(t.book)];
  const times = JSON.parse(readFileSync(join(BOOKS, t.book.slug, here.file), "utf8")), end = times.items.length * LONG;
  layer.chapters = { [file(t.book)]: { file: here.file, segments: [{ src: "/recording.mp3", from: 0, to: end }] } };
  await t.page.route("**/layers/audio.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(layer) }));
  await t.page.route("**/" + here.file, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ items: times.items.map((x, i) => ({ ...x, t: i * LONG })), end }) }));
  await t.page.addInitScript(() => { const A = window.Audio; window.Audio = function (...a) { return (window.tape = new A(...a)); }; });
  await open(t, file(t.book));
  await t.page.waitForTimeout(500);
  await press(t, t.page.locator(".lx-listen"));
  await t.page.waitForSelector('.lx-pp[aria-label="Pause"]', { timeout: 10000 }).catch(() => { throw new Error("the recording does not play"); });
  await press(t, t.page.locator(".lx-player .lx-pp"));
  /* Where each paragraph's letters move to another page, as a share of its text; the lopsided ones tell most. */
  const splits = await t.page.evaluate((ids) => ids.map((id, i) => {
    const p = document.getElementById(id), wide = document.querySelector("main").clientWidth, left = document.querySelector("main .chapter, main .flow").getBoundingClientRect().left;
    const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), r = document.createRange(), on = [];
    for (let n; (n = walk.nextNode());) for (let k = 0; k < n.length; k++) {
      r.setStart(n, k); r.setEnd(n, k + 1);
      const b = r.getClientRects()[0];
      on.push(b && b.width ? Math.floor((b.left - left + 2) / wide) : on[on.length - 1]);
    }
    const cut = on.findIndex((x) => x !== on[0] && x != null);
    return { id, i, cut: cut < 0 ? 0 : cut / on.length };
  }).filter((x) => x.cut > 0.06 && x.cut < 0.94 && Math.abs(x.cut - 0.5) > 0.1).slice(0, 4), times.items.map((x) => x.at));
  must(splits.length, "no paragraph runs unevenly over two pages, so this checks nothing");
  const pageAt = async (s, share) => {
    await t.page.evaluate((at) => { window.tape.currentTime = at; }, (s.i + share) * LONG - 0.15);
    await t.page.waitForTimeout(700);
    const now = await t.page.evaluate(look);
    must(now.seen.includes(s.id), `it reads ${s.id}, which is not on screen`);
    return now.page;
  };
  for (const s of splits) {
    const first = await pageAt(s, 0.01), before = await pageAt(s, s.cut - 0.04), after = await pageAt(s, s.cut + 0.04), where = `${s.id} goes over the page ${Math.round(s.cut * 100)}% of the way through`;
    must(before === first, `${where}, but the page turns before that`);
    must(after > first, `${where}, but the page has not turned`);
  }
}

/** A book with two human readers: the pick in Settings plays from the same paragraph and is kept for the book. */
async function narrators(t) {
  const read = (f) => JSON.parse(readFileSync(join(BOOKS, t.book.slug, f), "utf8")), quiet = (o) => JSON.stringify(o).replace(/https:[^"]+\.mp3/g, "/recording.mp3");
  const first = read("layers/audio.json"), here = first.chapters[file(t.book)], times = read(here.file);
  /* The second reader takes twice as long, gives no time for every third paragraph, and stops after this chapter. */
  const second = { ...first, reader: "Jane Doe", page: "https://example.org/jane", archive: "", licence: "CC BY 4.0", source: "",
    chapters: { [file(t.book)]: { ...here, file: "layers/second/times.json" } } };
  const slow = { items: times.items.filter((x, i) => i % 3 !== 2).map((x) => ({ ...x, t: x.t * 2 })), end: times.end * 2 };
  await t.page.route("**/layers/audio.json", (r) => r.fulfill({ contentType: "application/json", body: quiet({ ...first, voices: [{ id: "jane", label: "Jane Doe, slowly", lang: "en", file: "layers/second.json" }] }) }));
  await t.page.route("**/layers/second.json", (r) => r.fulfill({ contentType: "application/json", body: quiet(second) }));
  await t.page.route("**/layers/second/times.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(slow) }));
  const reading = () => t.page.evaluate(() => document.querySelector("main .lx-reading")?.id || "");
  const credit = () => t.page.locator(".lx-player .lx-credit").textContent();
  const pick = async (label) => {
    await settings(t);
    await t.page.waitForFunction(() => /CC BY 4\.0/.test(document.querySelector(".lx-voice").textContent), null, { timeout: 5000 }).catch(() => { throw new Error("the second reader's licence does not show"); });
    await press(t, t.page.locator(".lx-voice label", { hasText: label }));
  };
  await open(t, file(t.book));
  await t.page.waitForTimeout(500);
  await press(t, t.page.locator(".lx-listen"));
  await t.page.waitForSelector('.lx-pp[aria-label="Pause"]', { timeout: 10000 }).catch(() => { throw new Error("the first reader does not play"); });
  for (let i = 0; i < 5; i++) await press(t, t.page.locator('.lx-player [data-p="1"]'));
  await t.page.waitForTimeout(400);
  const at = await reading();
  await pick("Jane Doe, slowly");
  await t.page.waitForSelector('.lx-pp[aria-label="Pause"]', { timeout: 10000 }).catch(() => { throw new Error("the second reader does not play"); });
  await t.page.waitForTimeout(400);
  must(/Read by Jane Doe/.test(await credit()), `the player credits ${await credit()}`);
  /* It starts a breath early, so the paragraph before may show for a moment. */
  const near = async () => { const gap = +at.slice(-4) - +(await reading()).slice(-4); return gap >= 0 && gap <= 1; };
  for (let i = 0; i < 20 && !await near(); i++) await t.page.waitForTimeout(100);
  must(at && await near(), `picked at ${at}, the second reader starts at ${await reading()}`);
  await open(t, file(t.book));
  await t.page.waitForTimeout(500);
  await settings(t);
  must(await t.page.locator('.lx-voice input[value="voice:jane"]').isChecked(), "the pick is not kept");
  await shut(t);
  /* The next chapter has only the first reader. */
  await open(t, file(t.book, 1));
  await t.page.waitForTimeout(500);
  await settings(t);
  await t.page.locator(".lx-voice", { hasText: `Not in this chapter, so ${first.reader} reads it.` }).waitFor({ timeout: 5000 }).catch(() => { throw new Error("it does not say who reads this chapter"); });
  await shut(t);
  await press(t, t.page.locator(".lx-listen"));
  await t.page.waitForSelector(".lx-player");
  must((await credit()).includes(first.reader), `chapter without the second reader credits ${await credit()}`);
}

async function facing(t) {
  await open(t, file(t.book));
  const wide = t.size !== "phone";
  if (wide) await t.page.waitForSelector(".lx-fp", { timeout: 8000 }).catch(() => { throw new Error("no facing page"); });
  const at = await t.page.evaluate(() => { const r = (s) => { const n = document.querySelector(s); return n && n.getClientRects().length ? n.getBoundingClientRect().toJSON() : null; }; return { text: r("main"), pane: r(".lx-fp") }; });
  must(!!at.pane === wide, wide ? "no facing page" : "a facing page on a phone");
  if (!wide) return;
  must(Math.abs(at.pane.width - innerHalf(t)) < 40 && Math.abs(at.text.width - innerHalf(t)) < 40, `text ${Math.round(at.text.width)} wide, facing page ${Math.round(at.pane.width)}`);
  must(at.pane.left >= at.text.right - 1 || at.pane.right <= at.text.left + 1, "the facing page covers the text");
}
/** A second edition beside the text: the same passages, its picture above them, the two changing places, and the book's own
    paragraphs all back afterwards. The map of a book with an old map and today's has one row of buttons. The picture and
    the old map are made up here and laid over the book. */
async function beside(t) {
  const read = (f) => JSON.parse(readFileSync(join(BOOKS, t.book.slug, f), "utf8")), json = (f, body) => t.page.route(`**/${f}`, (r) => r.fulfill({ json: body }));
  const book = read("book.json"), french = read("layers/translation.json"), plates = read("layers/plates.json"), places = read("layers/places.json");
  const pre = file(t.book).replace(/^ch-(\d+).*/, "c$1-"), joined = french.items.find((it) => it.span && it.at.startsWith(pre));
  const first = french.items.find((it) => it.at.startsWith(pre) && /-p/.test(it.at) && it !== joined);
  await open(t, file(t.book));
  if (t.size === "phone") return must(!await t.page.locator(".lx-fp").count(), "a facing page on a phone");
  const tab = (id) => t.page.locator(`.lx-fp [data-fp="${id}"]`), shown = () => t.page.locator(".lx-fp-beside").innerText();
  must(await tab("map").getAttribute("aria-selected") === "true", "a book that does not ask for it opens on its translation");
  book.layers.find((l) => l.id === "translation").first = true;
  await json("book.json", book);
  await json("layers/plates.json", { ...plates, items: [{ ...plates.items[0], at: first.at }] });
  await json("layers/places.json", { ...places, period: { id: "test", label: "Old map", title: "An old map", image: "old.webp", bounds: [-1, 51, 1, 52], source: "x.html", credit: "a test", short: "a test", first: true }, today: { bookLabel: "Then", basemaps: {}, sites: [] } });
  await t.page.evaluate(() => localStorage.clear());
  /* The passages on every page are the ones across from them. */
  let now = await open(t, file(t.book));
  const has = (all, it) => all.replace(/\s+/g, " ").includes(it.text.replace(/\s+/g, " ").slice(0, 40));
  await t.page.waitForSelector(".lx-fp-pass", { timeout: 8000 }).catch(() => { throw new Error("the translation is not beside the text"); });
  must(await t.page.locator(".lx-fp-here img").count() === 1, "the picture is not above its passage");
  for (let n = 1; n <= now.pages; n++) {
    await t.page.waitForTimeout(200);   /* the facing page follows the text 90 ms later */
    now = await t.page.evaluate(look);
    const all = await shown(), want = french.items.filter((it) => (it.span || [it.at]).some((id) => now.seen.includes(id)));
    const lost = want.find((it) => !has(all, it));
    must(!lost, `page ${n} is without its passage ${lost?.at}`);
    must(await t.page.locator(".lx-fp-pass").count() === want.length, `page ${n} has passages from another page`);
    if (n < now.pages) await turn(t);
  }
  /* The French in the text, the book's own words across from it, then back. */
  await open(t, `${file(t.book)}?at#${joined.at}`);
  const own = await t.page.evaluate((ids) => ids.map((id) => document.getElementById(id).textContent.trim().slice(0, 40)), joined.span);
  const edition = (id) => press(t, t.page.locator(`.lx-tabs:not(.lx-fp-tabs) [data-tab="${id}"]`));
  await edition("text2");
  await t.page.waitForFunction(() => document.querySelector('.lx-fp [data-fp="beside"]').textContent === "Original", null, { timeout: 5000 }).catch(() => { throw new Error("the book’s own words do not take the French’s place"); });
  for (let i = 0; i < 9 && !(await t.page.evaluate(look)).seen.includes(joined.at); i++) await turn(t);   /* the French runs shorter */
  await t.page.waitForTimeout(200);
  const words = (await shown()).replace(/\s+/g, " ");
  must(own.every((w) => words.includes(w.replace(/\s+/g, " "))), "a paragraph the French folds into another is missing across from it");
  await edition("text");
  await t.page.waitForFunction(() => !document.documentElement.classList.contains("lx-translated"));
  must(await t.page.evaluate((ids) => ids.every((id) => document.getElementById(id).getClientRects().length), joined.span), "a paragraph is lost from the text after a visit to the French");
  /* The map. */
  const row = () => t.page.evaluate(() => [...document.querySelectorAll(".lx-fp .lx-period-ctrl")].map((c) => [...c.children].map((b) => b.textContent + (b.getAttribute("aria-pressed") === "true" ? "*" : "")).join(" ")).join(" + "));
  const says = async (want, when) => { await t.page.waitForFunction(() => document.querySelector(".lx-fp .lx-period-ctrl"), null, { timeout: 20000 }); await t.page.waitForTimeout(500); const at = await row(); must(at === want, `the map’s buttons are “${at}” ${when}`); };
  await t.page.evaluate(() => { localStorage.setItem("liber:map-today", "satellite"); localStorage.setItem("liber:map-period", "0"); });   /* picked in other books */
  await press(t, tab("map"));
  await says("Old map* Then Today", "at first");
  await press(t, t.page.locator('.lx-fp [data-mode="book"]'));
  await says("Old map Then* Today", "after Then");
  must(await t.page.evaluate(() => localStorage.getItem("liber:map-period") === "0" && localStorage.getItem("liber:map-today") === "satellite"), "the pick changes other books’ maps");
}
/** Turns a whole chapter: a page with a picture's passage on it never faces a picture from somewhere else. */
async function ownPicture(t) {
  if (t.size === "phone") return;
  const { items } = JSON.parse(readFileSync(join(BOOKS, t.book.slug, "layers/plates.json"), "utf8"));
  const mine = items.filter((it) => it.at.startsWith(file(t.book).replace(/^ch-(\d+).*/, "c$1-")));
  await t.page.addInitScript((k) => localStorage.setItem(`liber:/${k}/facing-pick`, '"pictures"'), t.book.slug);
  let now = await open(t, file(t.book)), checked = 0;
  await t.page.waitForSelector(".lx-fp-fig", { timeout: 8000 }).catch(() => { throw new Error("no picture on the facing page"); });
  for (let n = 1; n <= now.pages; n++) {
    await t.page.waitForTimeout(200);   /* the facing page follows the text 90 ms later */
    now = await t.page.evaluate(look);
    const here = mine.filter((it) => now.seen.includes(it.at)).map((it) => it.video || it.full || it.thumb);
    const at = await t.page.evaluate(() => ({ src: document.querySelector(".lx-fp-fig img, .lx-fp-fig video").getAttribute("src"), says: document.querySelector(".lx-fp-kicker").textContent }));
    if (here.length) { checked++; must(here.includes(at.src), `page ${n} faces ${at.src}, not its own ${here[0]}`); }
    must(at.says !== "From this day", `page ${n} of a novel says "From this day"`);
    if (n < now.pages) await turn(t);
  }
  must(checked > 2, "too few pages with pictures to check anything");
}
const innerHalf = (t) => SIZES[t.size].viewport.width / 2;

/** The paper follows the story from region to region, in each theme, until the reader turns it off. */
async function pageColor(t) {
  const { regions, items } = JSON.parse(readFileSync(join(BOOKS, t.book.slug, "layers/regions.json"), "utf8"));
  const start = items.find((it) => it.at.startsWith(file(t.book).replace(/^ch-(\d+).*/, "c$1-"))), before = items[items.indexOf(start) - 1];
  const paper = () => t.page.evaluate(() => { const n = document.createElement("i"); n.style.color = "var(--paper)"; document.body.append(n); const c = getComputedStyle(n).color; n.remove(); return "#" + c.match(/\d+/g).slice(0, 3).map((v) => (+v).toString(16).padStart(2, "0")).join(""); });
  const is = async (want, when) => { const now = await paper(); must(now === want, `the paper is ${now}, not ${want}, ${when}`); };
  const theme = async (name) => { await settings(t); await press(t, t.page.locator(`.lx-theme [data-theme="${name}"]`)); await shut(t); };
  await open(t, file(t.book));
  for (const name of ["light", "sepia", "dark"]) { await theme(name); await is(regions[before.region].paper[name], `at the start in ${name}`); }
  for (let i = 0; i < 30 && !(await t.page.evaluate(look)).seen.includes(start.at); i++) await turn(t);
  await turn(t);   /* a page can begin with the paragraph before */
  await is(regions[start.region].paper.dark, "after the story moves on");
  await theme("eink");
  await is("#ffffff", "in E-ink");
  await theme("light");
  /* The next page opens in its color, before the layer has come. */
  await t.page.route("**/regions.json", (r) => r.abort());
  await open(t, file(t.book, 1));
  await is(regions[start.region].paper.light, "in the next chapter");
  await t.page.unroute("**/regions.json");
  await settings(t);
  await press(t, t.page.locator('.lx-settings [data-layer="regions"]'));
  await t.page.waitForFunction(() => !document.documentElement.dataset.region, null, { timeout: 5000 }).catch(() => { throw new Error("turning it off leaves the color"); });
  await shut(t);
  await open(t, file(t.book));
  await is("#fbf8f2", "with page color off");
}

/** A paragraph with a tune and a sound: each has its own button, one plays at a time, and the narration wins. The sound
    and the other-language layers are made up here and laid over the book, so the check needs no book that has them. */
async function sounds(t) {
  const read = (f) => JSON.parse(readFileSync(join(BOOKS, t.book.slug, f), "utf8"));
  const pre = file(t.book).replace(/^ch-(\d+).*/, "c$1-"), music = read("layers/music.json"), book = read("book.json");
  const at = music.items.find((it) => it.at.startsWith(pre)).at, other = at.slice(0, -4) + "0001";
  for (const tr of Object.values(music.tracks)) tr.src = "/recording.mp3";
  const wolves = { title: "Wolves", about: "a test", src: "/recording.mp3" };
  const made = { music, sound: { items: [{ at, track: "wolves" }, { at: other, track: "wolves" }], tracks: { wolves } }, translation: { lang: "fr", items: [{ at, text: "Bonjour." }] } };
  book.layers.push(...["sound", "translation"].map((id) => ({ id, kind: id, file: `layers/${id}.json`, title: id, ai: false, on: id === "sound" })));
  await t.page.route("**/book.json", (r) => r.fulfill({ json: book }));
  for (const id of Object.keys(made)) await t.page.route(`**/layers/${id}.json`, (r) => r.fulfill({ json: made[id] }));
  const tune = t.page.locator(`[id="${at}"] .lx-music`), sound = t.page.locator(`[id="${at}"] .lx-sound`);
  const lit = async (n, want, why) => { await t.page.waitForTimeout(300); must(await n.evaluate((b) => b.classList.contains("lx-lit")) === want, why); };
  const tap = (n) => n.dispatchEvent("click");
  const toggle = async (id) => { await settings(t); await press(t, t.page.locator(`.lx-settings [data-layer="${id}"]`)); await shut(t); };
  await open(t, file(t.book));
  await sound.waitFor({ state: "attached" }); await tune.waitFor({ state: "attached" });
  must(await t.page.locator(`[id="${at}"] .lx-music + .lx-sound svg`).count() === 1, "the speaker does not follow the ♪");
  must(!(await sound.textContent()) && await sound.getAttribute("aria-label") === "Play Wolves", "the speaker is read as part of the text, or has no name");
  await tap(sound); await lit(sound, true, "the sound does not play");
  must(!/♪/.test(await t.page.locator(".lx-toast").last().textContent()), "a sound is announced as a tune");
  await tap(tune); await lit(tune, true, "the tune does not play"); await lit(sound, false, "the sound plays on under the tune");
  await tap(sound); await tap(sound); await lit(sound, false, "a second tap does not stop the sound");
  await tap(sound); await lit(sound, true, "the sound does not play again");
  await press(t, t.page.locator(".lx-listen"));
  await t.page.waitForSelector('.lx-pp[aria-label="Pause"]');
  await lit(sound, false, "the sound plays on under the narration");
  await press(t, t.page.locator(".lx-pclose"));
  await toggle("sound");
  must(!await t.page.locator(".lx-sound").count() && await tune.count(), "turning sounds off takes the tunes too, or leaves the sounds");
  await toggle("sound");
  await t.page.waitForFunction(() => /2 sounds/.test([...document.querySelectorAll(".lx-toast")].map((n) => n.textContent).join()), null, { timeout: 5000 }).catch(() => { throw new Error("two sounds are not counted as sounds"); });
  await toggle("translation");
  await t.page.waitForFunction((id) => document.getElementById(id).textContent.trim() === "Bonjour.", at);
  await toggle("translation");
  await sound.waitFor({ state: "attached" });
  await tap(sound); await lit(sound, true, "the speaker is dead after a visit to another language");
}

/** A store that keeps notes, bookmarks, quotes, the shelf and the bookplate for its members (LiberAccount.membersOnly):
    signed out, the reader shows none of them and touches nothing saved; signed in, and with no store account at all, it
    shows them. The store's page is this test site under bookstream.global's name, which is where the reader has a shelf. */
async function membersOnly(t) {
  const store = "https://bookstream.global", c = file(t.book), key = `liber:/${t.book.slug}/`;
  await t.page.goto(`${t.site.base}/${t.book.slug}/${c}`);
  const at = await t.page.evaluate(() => [...document.querySelectorAll("main p[id]")].find((p) => p.textContent.length > 60).id);
  const saved = { [key + "mynotes"]: JSON.stringify([{ at, text: "Mine" }]), [key + "bookmarks"]: JSON.stringify([{ at, file: c, label: "Here", text: "x" }]), "liber:bookplate": '{"name":"Ada"}' };
  await t.context.route(store + "/**", async (r) => r.fulfill({ response: await r.fetch({ url: r.request().url().replace(store, t.site.base) }) }));
  await t.page.addInitScript((s) => { if (!sessionStorage.seeded) { sessionStorage.seeded = 1; for (const k in s) localStorage.setItem(k, s[k]); } }, saved);
  /* The account script comes after the reader has drawn the page, as it can on the store. */
  await t.page.addInitScript(() => { if (location.hostname === "bookstream.global") document.addEventListener("DOMContentLoaded", () => {
    const none = () => Promise.resolve(false);
    window.LiberAccount = { name: "Bookstream", accountUrl: "/account/", quotesUrl: "/quotes/", tiers: [{ name: "Member", price: "Free", items: ["Notes"] }],
      membersOnly: ["notes", "bookmarks", "quotes", "shelf", "bookplate"], signedIn: () => !!localStorage.who, email: () => localStorage.who, syncNotes: none, pushNotes: none,
      signOut: () => { localStorage.removeItem("who"); return Promise.resolve(); } };
    window.dispatchEvent(new Event("liber-account"));
  }); });
  const count = (q) => t.page.locator(q + ":visible").count();
  /* What is on screen: the five, by name. */
  async function shown() {
    const on = {};
    on.ribbon = await t.page.locator(".lx-bm").count(); on.mark = await t.page.locator(".lx-mynote").count();
    on["notes tab"] = await count('[data-tab="mynotes"]'); on.shelf = await count("a.lx-shelf");
    await press(t, t.page.locator(".lx-share-btn"));
    await t.page.waitForSelector(".lx-share");
    for (const act of ["mynote", "bookmark", "keep"]) on[act] = await count(`.lx-share [data-act="${act}"]`);
    on.join = await count(".lx-share .lx-join a");
    must(await count('.lx-share [data-act="copy"]') && await count('.lx-share [data-act="feedback"]'), "sharing or feedback is gone");
    await shut(t);
    await press(t, t.page.locator(".lx-where"));
    await t.page.waitForSelector(".lx-chapters");
    on["bookmark list"] = await count(".lx-bmlist"); await shut(t);
    await settings(t);
    on["notes settings"] = await count("[data-mynotes-import]"); on["plate settings"] = await count("[data-plate-on]");
    must(await count(".lx-size") && await count(".lx-theme"), "text size or theme is gone");
    await shut(t);
    return on;
  }
  const only = async (want, when) => { const on = await shown(); for (const k in on) must(!!on[k] === want.includes(k), `${when}: ${k} is ${on[k] ? "" : "not "}there`); };
  const five = ["ribbon", "mark", "notes tab", "shelf", "mynote", "bookmark", "keep", "bookmark list", "notes settings", "plate settings"];
  const go = async (base, path) => { await t.page.goto(`${base}/${t.book.slug}/${path}`); if (path !== "index.html") await settled(t.page); await t.page.waitForTimeout(300); };
  const title = async (want, when) => { await go(store, "index.html"); must(!!await count(".lx-bookplate") === want && !!await count("a.lx-to-shelf") === want, `${when}: the title page's plate or shelf`); };

  await go(store, c); await only(["join"], "signed out");
  await press(t, t.page.locator(".lx-share-btn"));
  must(await t.page.locator(".lx-join a").getAttribute("href") === `/account/?then=${encodeURIComponent(`/${t.book.slug}/${c}`)}`, "the join link does not lead back here");
  await title(false, "signed out");
  const kept = await t.page.evaluate((ks) => ks.map((k) => localStorage.getItem(k)), Object.keys(saved));
  must(kept.join() === Object.values(saved).join(), "something saved on the device was changed");
  await t.page.evaluate(() => { localStorage.who = "ada@example.com"; });
  await title(true, "signed in");
  await go(store, c); await only(five, "signed in");
  await settings(t); await press(t, t.page.locator("[data-signout]"));
  await t.page.waitForFunction(() => !document.querySelector("[data-signout]")); await shut(t);
  await only(["join"], "just signed out");
  await go(t.site.base, c); await only(["ribbon", "mark", "notes tab", "mynote", "bookmark", "bookmark list", "notes settings"], "no store account");
}

const CHECKS = [
  ["page turns", ALL, pageTurns], ["saved place", ALL, savedPlace], ["share link", ALL, shareLink], ["layers", ALL, layers], ["title notes", [TITLED], titleNotes],
  ["settings", ALL, settingsKept], ["search", ALL, search], ["offline", [PLAIN], readOffline],
  ["lines", [POEMS], lines], ["story map", [MAPPED], storyMap], ["own map style", [MAPPED], ownMapStyle], ["backup coast", [MAPPED], backupCoast], ["read to me", [HEARD], readToMe], ["voice turns", [HEARD], voiceTurns], ["narrators", [HEARD], narrators], ["facing pages", [FACING], facing],
  ["page color", [COLORED], pageColor],
  ["sounds", [TUNED], sounds],
  ["beside", [EDITIONS], beside],
  ["own picture", [PLATES], ownPicture],
  ["members only", [PLAIN], membersOnly],
];

/* ---------- running them ---------- */

const LIMIT = 90000;
async function runOne(browser, site, { check, book, size, run }) {
  const context = await browser.newContext({ ...SIZES[size], serviceWorkers: run === readOffline ? "allow" : "block" });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(10000);
  try {
    await stayHome(context, site);
    /* Asking a stuck page anything waits forever, so a check gets 90 seconds (the slowest takes about 25) and says where it stood. */
    let timer;
    const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`still running after ${LIMIT / 1000} s, at ${page.url()}`)), LIMIT); });
    await Promise.race([run({ browser, context, page, site, book, size }), late]).finally(() => clearTimeout(timer));
    return errors.length ? `script error: ${errors[0]}` : "";
  } catch (e) { return (errors.length ? `script error: ${errors[0]}; ` : "") + e.message.split("\n")[0]; }
  finally { await context.close(); }
}
/** Runs jobs a few at a time and hands each result over as it comes. */
async function pool(jobs, work) {
  const queue = jobs.slice();
  await Promise.all(Array.from({ length: Math.max(2, availableParallelism()) }, async () => { while (queue.length) await work(queue.shift()); }));
}
const jobs = CHECKS.flatMap(([check, books, run]) => books.flatMap((book) => Object.keys(SIZES).map((size) => ({ check, book, size, run, name: `${check}, ${book.name === check ? "" : book.name + ", "}${size}` }))));

/* Ways to break the reader, each with the check that must notice. The text on the left has to be in liber.js:
   when a refactor moves it, update the line here. */
const BREAKS = [
  ["page turns", "show(page + dir);", "show(page + dir * 2);"],
  ["saved place", 'el = document.getElementById(place.id);', "el = null;"],
  ["share link", 'location.origin + location.pathname) + "#" + id;', 'location.origin + location.pathname) + "#" + id.slice(0, -1);'],
  ["layers", 'save(bookKey + "layers", layerOn);\n    return', "return"],
  ["title notes", "var t = e.target;\n    var plate", 'var t = e.target;\n    if (isChapter && t.closest(".chapter > h1")) { chapterPicker(); return; }\n    var plate'],
  ["settings", 'save("liber:text-scale", SIZES[size]);', ""],
  ["search", "if (want !== page) show(want);", ""],
  ["offline", '  "use strict";', '  "use strict"; if (!navigator.onLine) return;'],
  ["lines", 'id = run[0].id + (n > 1 ? "~" + run[n - 1].id : "")', "id = run[0].id"],
  ["story map", "dockMap.sceneAt(here.at)", "null"],
  ["story map", 'if (facing) facingShow("map"); else openDock();', "openDock();"],
  ["read to me", "if (target !== page) { listen.turning", "if (false) { listen.turning"],
  ["voice turns", "Math.floor(frac * total)", "Math.floor(0.5 * total)"],
  ["narrators", "useVoice(voiceFor(file));\n      if (goOn)", "if (goOn)"],
  ["facing pages", '"html.lx-facing body{padding-right:50%}', '"html.lx-facing body{padding-right:0}'],
  ["own picture", "return x.from === pg; })[0]", "return x.from <= pg; })[0]"],
  ["page color", "if (it.at <= b.id) at = it.region;", "at = it.region;"],
  ["sounds", "if (on) stopMusic(1200);", ""],
  ["members only", "withExtensions(manifest); reapplyKind(\"mynotes\").then(relayout); }\n  }", "}\n  }"],
  ["members only", 'if (hides("bookmarks")) return;', ""],
  ["beside", "swapped.some(function (x) { return x.el === target; })", "false"],
];

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const started = Date.now();
let bad = 0, ran = 0;
if (prove) {
  await pool(BREAKS, async ([check, from, to]) => {
    ran++;
    if (READER.split(from).length !== 2) { bad++; console.log(`FAIL ${check}: "${from}" is not in the reader exactly once; update BREAKS`); return; }
    const site = await serve(READER.replace(from, () => to));
    let why = "";
    for (const job of jobs.filter((j) => j.check === check && (["facing pages", "own picture", "beside"].includes(check) ? j.size === "tablet" : true)).slice(0, 3)) if (!why) why = await runOne(browser, site, job);
    site.close();
    if (!why) bad++;
    console.log(`${why ? "ok  " : "FAIL"} broken ${check}: ${why ? "noticed (" + why + ")" : "nobody noticed"}`);
  });
} else {
  const site = await serve(READER), chosen = jobs.filter((j) => words.every((w) => j.name.includes(w)));
  if (!chosen.length) { console.log(`No check has all of these words: ${words.join(" ")}`); process.exit(1); }
  await pool(chosen, async (job) => {
    const t0 = Date.now(), why = await runOne(browser, site, job);
    ran++; if (why) bad++;
    console.log(`${why ? "FAIL" : "ok  "} ${job.name} (${((Date.now() - t0) / 1000).toFixed(1)} s)${why ? ": " + why : ""}`);
  });
  site.close();
}
await browser.close();
console.log(`${ran - bad} of ${ran} passed in ${Math.round((Date.now() - started) / 1000)} s.`);
process.exit(bad ? 1 : 0);
