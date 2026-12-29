#!/usr/bin/env node
// Does every enhancement in this book work for a reader? Opens the book in a real browser with everything switched on.
//   node tools/enhance/check.mjs <slug> [part…] [--all]
// Parts (all of them unless you name some):
//   taps         every note, name, and glossary word opens and says what its layer says; the author's words never change
//   glossary     meanings are short, plain, and not on words everyone knows
//   pictures     each picture faces its passage (tools/facing-check.mjs)
//   tables       no row has lost a cell, and columns line up on a Boox-size e-ink screen
//   map          each move of the story puts the map's marker on the right place; old map and today's map switch on
//   positions    each real place is where Wikidata has it (needs the internet)
//   voice        read to me plays, keeps to the paragraph it is reading, and turns the page
//   timings      the recording's times run forward at a speed a person can read
//   listen       the recording, played at those times, says what the page says (tools/enhance/listen.py; needs the internet)
//   translation  every passage of each other language shows, and the original comes back
//   sounds       every tune, sound, and film is there and plays from its button
//   pages        every extra page opens and has something on it
// Long books are sampled at 40 chapters for taps; --all opens every one. It repeats nothing that
// tools/release-check does for every book: run that too before a release.
// Exits 0 when all passed, 1 when something is broken, 3 when nothing broke but a part could not run here.
// Run tools/reader-sync.mjs and `node tools/media.mjs pull <slug>` first. Licence: MIT, The Liber contributors.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { BOOKS, SIZES, chromium, look, serve, settled, stayHome } from "../reader/lib.mjs";

const args = process.argv.slice(2), every = args.includes("--all"), [slug, ...only] = args.filter((a) => a !== "--all");
if (!slug || !existsSync(join(BOOKS, slug, "book.json"))) { console.error("usage: node tools/enhance/check.mjs <slug> [part…] [--all]"); process.exit(2); }
const dir = join(BOOKS, slug), read = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
const book = read("book.json"), layers = (book.layers || []).map((l) => ({ ...l, data: read(l.file) }));
const kind = (l) => l.kind || l.id, layer = (id) => layers.find((l) => l.id === id)?.data;
const chapters = book.chapters.map((c) => c.file).filter((f) => /^ch-\d+\.html$/.test(f));
const pre = (file) => file.replace(/^ch-(\d+).*/, "c$1-"), fileOf = (at) => `ch-${at.slice(1, 4)}.html`;
const spread = (list, n) => (list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor((i + 0.5) * list.length / n)]));
class NotHere extends Error {}
const plain = (s) => String(s).replace(/\s+/g, " ").trim(), solid = (s) => String(s).replace(/\s+/g, "");

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const site = await serve(readFileSync(join(BOOKS, "read/liber.js"), "utf8"));

const BOOX = { viewport: { width: 632, height: 840 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };   // a Boox Note's page
/** Opens a page of the book on a fresh device, with these things already chosen. */
async function open(size, path, saved = {}, before) {
  const context = await browser.newContext({ ...(SIZES[size] || BOOX), serviceWorkers: "block", reducedMotion: "reduce" });
  await stayHome(context, site);
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(([k, s]) => { for (const n in s) localStorage.setItem(k + n, JSON.stringify(s[n])); }, [`liber:/${slug}/`, saved]);
  if (before) await before(page);
  await page.goto(`${site.base}/${slug}/${path}`);
  return { page, errors, close: () => context.close() };
}
/** Runs work on each thing, a few at a time. Returns what came back, in order. */
async function pool(list, work, wide = 4) {
  const out = [], left = list.map((x, i) => [x, i]);
  await Promise.all(Array.from({ length: wide }, async () => { while (left.length) { const [x, i] = left.shift(); out[i] = await work(x, i); } }));
  return out;
}
/** Another of our tools: its words and its exit code. */
const tool = (cmd, a) => new Promise((done) => {
  const p = spawn(cmd, a, { cwd: join(BOOKS, "..") });
  let said = "";
  p.stdout.on("data", (d) => { said += d; }); p.stderr.on("data", (d) => { said += d; });
  p.on("error", (e) => done({ code: 3, said: e.message })); p.on("close", (code) => done({ code, said: said.trim() }));
});
/** Is it on the web? True or false; null when there is no way to tell from here. */
async function answers(url) {
  try { const r = await fetch(url, { headers: { Range: "bytes=0-99" }, signal: AbortSignal.timeout(30000) }); await r.body?.cancel(); return r.ok; } catch { return null; }
}

/* ---------- the parts: each returns { bad: [...], look: [...], says } ---------- */

async function taps() {
  const mine = layers.filter((l) => ["notes", "money", "people", "wiki"].includes(kind(l)));
  if (!mine.length) return null;
  const on = Object.fromEntries(layers.filter((l) => kind(l) !== "translation").map((l) => [l.id, true]));
  const some = every ? chapters : spread(chapters, 40), bad = [], seen = new Map(mine.map((l) => [l.id, new Set()]));
  let opened = 0;
  await pool(some, async (file) => {
    const due = mine.filter((l) => l.data.items.some((i) => (i.at || i.first || "").startsWith(pre(file))));
    const { page, errors, close } = await open("laptop", file, { layers: on });
    try {
      await settled(page);
      if (due.length) await page.waitForSelector("main :is(.lx-note,.lx-money,.lx-name,.lx-wiki)", { state: "attached", timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(400);
      const got = await page.evaluate(async () => {
        /* Marks and what each opens. A word can be marked twice (a note inside a note): each mark gets its own tap. */
        const marks = [...document.querySelectorAll("main :is(.lx-note,.lx-money,.lx-name,.lx-wiki)")].map((n) => {
          n.click();
          const s = document.querySelector(".lx-sheet"), says = s ? s.textContent : "";
          s?.querySelector(".lx-close").click();
          const d = n.dataset;
          return { layer: d.layer || (d.person ? "people" : d.money ? "money" : "notes"), key: d.person || d.wiki || d.money || d.note, word: n.textContent, says };
        });
        const clean = new DOMParser().parseFromString(await (await fetch(location.pathname)).text(), "text/html");
        const changed = [...document.querySelectorAll("main p[id]")].filter((p) => clean.getElementById(p.id) && clean.getElementById(p.id).textContent !== p.textContent).map((p) => p.id);
        return { marks, changed };
      });
      if (got.changed.length) bad.push(`${file}: the layers change the author's words in ${got.changed.slice(0, 3).join(", ")}`);
      for (const m of got.marks) {
        const l = mine.find((x) => x.id === m.layer) || mine.find((x) => kind(x) === m.layer), it = l && (kind(l) === "people" ? l.data.items.find((i) => i.id === m.key) : l.data.items[+m.key]);
        if (!it) { bad.push(`${file}: "${m.word}" leads to nothing in ${m.layer}`); continue; }
        opened++; seen.get(l.id).add(kind(l) === "people" ? it.id : +m.key);
        const want = plain(it.text || it.about || it.quote);
        if (!plain(m.says).includes(want)) bad.push(`${file}: "${m.word}" (${l.title}) opens ${m.says ? "something else" : "nothing"}`);
      }
      for (const l of due.filter((x) => ["notes", "money"].includes(kind(x)))) l.data.items.forEach((it, i) => {
        if (it.at.startsWith(pre(file)) && it.quote && !seen.get(l.id).has(i)) bad.push(`${it.at}: the reader cannot tap "${it.quote}" (${l.title})`);
      });
      if (errors.length) bad.push(`${file}: script error: ${errors[0]}`);
    } catch (e) { bad.push(`${file}: ${e.message.split("\n")[0]}`); } finally { await close(); }
  });
  const ask = [];
  if (some.length === chapters.length) for (const l of mine.filter((x) => ["people", "wiki"].includes(kind(x)))) {
    const never = l.data.items.filter((it, i) => !seen.get(l.id).has(kind(l) === "people" ? it.id : i));
    if (never.length) ask.push(`${l.title}: ${never.length} of ${l.data.items.length} can never be tapped in the text: ${never.slice(0, 8).map((n) => n.name).join(", ")}`);
  }
  return { bad, look: ask, says: `${opened} notes, names, and words opened in ${some.length} of ${chapters.length} chapters` };
}

async function glossary() {
  const mine = layers.filter((l) => kind(l) === "wiki");
  if (!mine.length) return null;
  const text = chapters.map((f) => readFileSync(join(dir, f), "utf8").replace(/<[^>]+>/g, " ")).join(" ");
  const bad = [], ask = [], names = new Set((layer("people")?.items || []).map((p) => p.name));
  let n = 0;
  for (const l of mine) for (const it of l.data.items) {
    n++;
    const long = plain(it.about || "").split(" ").filter(Boolean).length, said = (it.names || [it.name]).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    const often = (text.match(new RegExp(`\\b(?:${said})\\b`, "g")) || []).length;
    if (!long) bad.push(`"${it.name}" has no meaning`);
    if (plain(it.about || "").toLowerCase().replace(/\W+$/, "") === it.name.toLowerCase()) bad.push(`"${it.name}" is explained by itself`);
    if (long > 45) ask.push(`"${it.name}" takes ${long} words to explain`);
    if (often > 60) ask.push(`"${it.name}" comes ${often} times: does a reader need it explained?`);
    if (names.has(it.name)) ask.push(`"${it.name}" is in Who's who too`);
  }
  return { bad, look: ask, says: `${n} entries` };
}

async function pictures() {
  if (!layer("plates")?.items.length) return null;
  if (book.layout !== "facing") return { bad: ['an illustrated book without facing pages: "layout": "facing" is missing in book.json'], look: [], says: "" };
  const { code, said } = await tool("node", ["tools/facing-check.mjs", site.base, slug]);
  const lines = said.split("\n");
  return { bad: code ? lines.slice(0, 12) : [], look: code ? [] : lines.filter((l) => /pages late/.test(l)).map((l) => l.trim()), says: lines[0].replace(/^\S+\s+\S+: /, "") };
}

/* Runs in the page. A lost cell is found from the table's shape: what a row's cells, with their colspans and the rowspans
   above, add up to. A lone cell of words may stand short (a heading or a remark); a lone sum lower down, or two cells and more, may not:
   something in that row stands under the wrong heading. */
const inTables = (reviewed) => [...document.querySelectorAll("main table")].filter((t) => t.rows.length > 1 && !t.closest(".lx-pop, [hidden]")).map((t) => {
  const rows = [...t.rows], down = [], starts = [], clean = (e) => e.textContent.replace(/\s+/g, " ").trim(), short = [], cut = [];
  const widths = rows.map((r, y) => {
    let x = 0;
    for (const c of r.cells) {
      while (down[x] > y) x++;
      if (r.getClientRects().length === 1) (starts[x] ||= []).push(c.getBoundingClientRect().left - r.getBoundingClientRect().left);
      for (let n = 0; n < c.colSpan; n++, x++) down[x] = y + (c.rowSpan || rows.length);
    }
    while (down[x] > y) x++;
    return x;
  }), wide = Math.max(...widths);
  const sum = /^[£$]?\s*\d[\d,.½¼¾]*$/;
  rows.forEach((r, y) => { if (widths[y] < wide && r.cells.length && (r.cells.length > 1 || (y && sum.test(clean(r))))) short.push(`row ${y + 1} fills ${widths[y]} of ${wide} columns: ${[...r.cells].map(clean).join(" | ").slice(0, 60)}`); });
  const page = t.parentElement.clientWidth, real = getComputedStyle(rows[0]).display === "table-row";
  let wrapped = false;
  for (const r of rows) {
    const box = r.getBoundingClientRect();
    if (!box.width || r.getClientRects().length > 1) continue;   // a row that runs over the page has no one edge to measure
    for (const c of r.cells) {
      const b = c.getBoundingClientRect();
      if (c.scrollWidth > c.clientWidth + 2 || b.right > box.left + page + 2) cut.push(clean(c).slice(0, 40));
      if (!real && b.top >= r.cells[0].getBoundingClientRect().bottom - 1 && c !== r.cells[0] && b.height) wrapped = true;
    }
  }
  const crooked = starts.some((s) => s && Math.max(...s) - Math.min(...s) > 4);
  return { id: t.id, short: reviewed.includes(t.id) ? [] : short, cut, real, crooked: crooked || wrapped };
});

async function tables() {
  const files = [...new Set([...chapters, ...readdirSync(dir).filter((f) => f.endsWith(".html"))])].filter((f) => readFileSync(join(dir, f), "utf8").includes("<table"));
  if (!files.length) return null;
  /* Tables a person has read and found right as they are: { slug: { table id: why } }. */
  const reviewed = Object.keys(JSON.parse(readFileSync(join(BOOKS, "../tools/enhance/tables-read.json"), "utf8"))[slug] || {});
  const bad = [], waits = [];
  let count = 0;
  await pool(files, async (file) => {
    const { page, close } = await open("boox", file);
    await settled(page);
    for (const t of await page.evaluate(inTables, reviewed)) {
      const at = `${file} ${t.id ? `#${t.id}` : "(a table with no id)"}`;
      count++;
      if (t.short.length) bad.push(`${at}: ${t.short[0]}${t.short.length > 1 ? ` (and ${t.short.length - 1} more rows)` : ""}`);
      if (t.real && t.cut.length) bad.push(`${at}: does not fit its place: ${t.cut[0]}`);
      if (t.real && t.crooked) bad.push(`${at}: its columns don't line up`);
      if (!t.real && (t.cut.length || t.crooked)) waits.push(at);
    }
    await close();
  });
  if (!count) return null;
  /* Until the reader lays tables out as real tables, every row spaces its own cells, and no book can fix that. From that
     day on (each row a table-row) crooked and squeezed columns fail here with no change to this file. */
  return { bad, look: waits.length ? [`${waits.length} of them have squeezed columns or columns that don't line up: that waits for the reader's own table layout, not for the book`] : [], says: `${count} tables on a Boox-size screen` };
}

async function map() {
  const d = layer("places");
  if (!d) return null;
  const bad = [], byId = new Map(d.places.map((p) => [p.id, p])), scenes = d.items.filter((i) => i.kind === "scene" && /-p/.test(i.at));
  const missing = d.items.flatMap((i) => [i.place, ...(i.route || [])]).filter((id) => id && !byId.has(id));
  if (missing.length) bad.push(`the story goes to places the map does not have: ${[...new Set(missing)].join(", ")}`);
  for (const p of d.places) if (!(Math.abs(p.lat) <= 85 && Math.abs(p.lon) <= 180) || (!p.lat && !p.lon)) bad.push(`${p.name} is off the map (${p.lat}, ${p.lon})`);
  const pin = (page, name) => page.waitForFunction((n) => [...document.querySelectorAll(".lx-fp .lx-pin-now, .lx-dock .lx-pin-now")].some((e) => e.textContent.trim() === n), name, { timeout: 15000 });
  const saved = { layers: { places: true }, follow: true, "facing-pick": "map" };
  const visit = spread(scenes.length ? scenes : d.items.filter((i) => /-p/.test(i.at)), 6);
  await pool(visit, async (it) => {
    const { page, errors, close } = await open("laptop", `${fileOf(it.at)}?at#${it.at}`, saved);
    try {
      await settled(page);
      await page.waitForSelector(":is(.lx-fp, .lx-dock) .lx-pin", { state: "attached", timeout: 20000 }).catch(() => { throw new Error("no places on the map"); });
      if (it.kind === "scene") {
        /* Another scene can begin on the same page: the marker then goes to the last one that has begun. */
        const here = await page.evaluate(look), then = d.items.filter((s) => s.kind === "scene" && here.seen.includes(s.at)).map((s) => byId.get(s.place).name);
        const ok = await Promise.any((then.length ? then : [byId.get(it.place).name]).map((n) => pin(page, n))).then(() => true, () => false);
        if (!ok) bad.push(`${it.at}: the story is at ${byId.get(it.place).name}, but the map marks ${await page.evaluate(() => document.querySelector(".lx-pin-now")?.textContent.trim() || "nothing")}`);
      }
      if (it === visit[0] && (d.today || d.period)) for (const b of await page.locator(":is(.lx-fp, .lx-dock) .lx-period-ctrl button").all()) {
        const name = await b.textContent();
        await b.click(); await page.waitForTimeout(300);
        if (await b.getAttribute("aria-pressed") !== "true") bad.push(`the map's ${name} button does nothing`);
      }
      if (it === visit[0] && (d.today || d.period) && !await page.locator(":is(.lx-fp, .lx-dock) .lx-period-ctrl button").count()) bad.push("the map has another view, but no button for it");
      if (errors.length) bad.push(`${it.at}: script error: ${errors[0]}`);
    } catch (e) { bad.push(`${it.at}: ${e.message.split("\n")[0]}`); } finally { await close(); }
  }, 3);
  return { bad, look: visit.length ? [] : ["no place is tied to a paragraph, so the map never moves"], says: `${d.places.length} places, ${visit.length} moments of the story visited` };
}

/** Wikidata's own coordinates for each name (CC0). A name fits many places, so only the nearest counts. */
async function positions() {
  const d = layer("places");
  if (!d) return null;
  const real = d.places.filter((p) => !p.fictional && !p.approx), far = [], unknown = [];
  const ask = async (q) => {
    for (let n = 0; n < 5; n++) {
      const r = await fetch(`https://www.wikidata.org/w/api.php?format=json&${new URLSearchParams(q)}`, { headers: { "User-Agent": "liber-enhance-check/1.0" }, signal: AbortSignal.timeout(20000) }).catch(() => null);
      if (r?.ok) return r.json();
      await new Promise((t) => setTimeout(t, 2500 * 2 ** n));
    }
    throw new NotHere("Wikidata does not answer from here");
  };
  const km = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  await pool(real, async (p) => {
    const found = await ask({ action: "wbsearchentities", search: p.name.replace(/\s*\(.*\)$/, "").split(",")[0], language: "en", limit: "15" });
    const ids = (found.search || []).map((x) => x.id);
    if (!ids.length) return unknown.push(p.name);
    const { entities } = await ask({ action: "wbgetentities", ids: ids.join("|"), props: "claims" });
    const all = Object.values(entities || {}).map((e) => e.claims?.P625?.[0]?.mainsnak?.datavalue?.value).filter(Boolean).map((v) => ({ lat: v.latitude, lon: v.longitude }));
    if (!all.length) return unknown.push(p.name);
    const near = Math.min(...all.map((x) => km(p, x)));
    if (near > 60) far.push([near, `${p.name} (${p.lat}, ${p.lon}): the nearest place Wikidata gives that name is ${Math.round(near)} km away`]);
  }, 2);
  const ask2 = far.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  if (unknown.length) ask2.push(`not found by name, so not checked: ${unknown.join(", ")}`);
  return { bad: [], look: ask2, says: `${real.length - far.length - unknown.length} of ${real.length} real places are where Wikidata has them` };
}

const timesOf = (d, file) => read(d.chapters[file].file);
const VOICES = () => { const d = layer("audio"); return d ? [["", d], ...(d.voices || []).map((v) => [v.label, read(v.file)])] : []; };

async function voice() {
  const d = layer("audio");
  if (!d) return null;
  const bad = [], fits = Object.keys(d.chapters).map((f) => [f, timesOf(d, f)]).filter(([, t]) => t.items.length > 2).sort((a, b) => Math.abs(a[1].items.length - 25) - Math.abs(b[1].items.length - 25));
  if (!fits.length) return { bad: ["no chapter has times for its paragraphs"], look: [], says: "" };
  const [file, times] = fits[0];
  /* The site plays 40 minutes of silence for every recording. A chapter that starts later in its file starts at 0 here. */
  const squeeze = Math.min(1, 2300 / times.end), chapter = { ...d.chapters[file], src: "/recording.mp3", segments: [{ src: "/recording.mp3", from: 0, to: times.end * squeeze }] };
  const quiet = async (page) => {
    await page.route("**/layers/audio.json", (r) => r.fulfill({ json: { ...d, chapters: { ...d.chapters, [file]: chapter } } }));
    await page.route(`**/${chapter.file}`, (r) => r.fulfill({ json: { ...times, items: times.items.map((i) => ({ ...i, t: i.t * squeeze })), end: times.end * squeeze } }));
  };
  const steps = Math.min(12, times.items.length > 4 ? times.items.length - 2 : times.items.length - 1);   // a canto can be one long paragraph
  await pool(["phone", "laptop"], async (size) => {
    const { page, errors, close } = await open(size, file, {}, quiet);
    try {
      await settled(page); await page.waitForTimeout(500);
      await page.locator(".lx-listen").click();
      await page.waitForSelector('.lx-pp[aria-label="Pause"]', { timeout: 10000 }).catch(() => { throw new Error("the recording does not play"); });
      const credit = await page.locator(".lx-player .lx-credit").textContent();
      /* Several recordings in one book: the player names whoever reads this chapter. */
      const reader = d.recordings?.[d.chapters[file].rec || 0]?.reader || d.reader;
      if (reader && !credit.includes(reader)) bad.push(`${size}: the player credits "${credit}", not ${reader}`);
      const now = () => page.evaluate(() => document.querySelector("main .lx-reading")?.id || "");
      const from = times.items.findIndex((i) => i.at === times.items[0].at);
      for (let i = 0; i < steps; i++) await page.locator('.lx-player [data-p="1"]').click();
      await page.waitForTimeout(1200);
      const at = await now(), n = times.items.findIndex((i) => i.at === at), here = await page.evaluate(look);
      if (n < from + steps - Math.min(2, steps - 1)) bad.push(`${size}: ${steps} paragraphs on, it reads ${at || "nothing"}`);
      else if (!here.seen.includes(at) && !/-h/.test(at)) bad.push(`${size}: it reads ${at}, which is not on screen`);
      if (errors.length) bad.push(`${size}: script error: ${errors[0]}`);
    } catch (e) { bad.push(`${size}: ${e.message.split("\n")[0]}`); } finally { await close(); }
  }, 2);
  return { bad, look: [], says: `${steps} paragraphs followed in ${file}, on a phone and a laptop` };
}

async function timings() {
  if (!layer("audio")) return null;
  const bad = [], ask = [];
  let timed = 0, all = 0, recorded = 0;
  for (const [label, d] of VOICES()) for (const file of Object.keys(d.chapters)) {
    const { items, end } = timesOf(d, file), html = readFileSync(join(dir, file), "utf8"), who = label ? `${label}, ` : "";
    const words = new Map([...html.matchAll(/<(p|h\d|li|td|blockquote)\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => [m[2], m[3].replace(/<[^>]+>/g, " ").split(/\s+/).filter((w) => /\w/.test(w)).length]));
    if (!label) { recorded++; timed += items.filter((i) => /^c\d+-p\d+$/.test(i.at) && words.has(i.at)).length; all += [...words.keys()].filter((id) => /^c\d+-p\d+$/.test(id)).length; }
    const back = items.findIndex((x, i) => i && x.t < items[i - 1].t);
    if (back > 0) bad.push(`${who}${file}: ${items[back].at} starts before the paragraph it follows`);
    if (items.length && end < items.at(-1).t) bad.push(`${who}${file}: the recording ends before its last paragraph`);
    /* Speech runs at about 2 to 3.5 words a second. A long paragraph far outside that has the wrong time. */
    const odd = items.map((x, i) => [x.at, (words.get(x.at) || 0) / ((items[i + 1]?.t ?? end) - x.t), words.get(x.at) || 0, i]).filter(([, rate, n, i]) => n >= 25 && (rate > 6 || rate < 0.7) && i < items.length - 1);
    if (odd.length) (odd.length > items.length / 10 && odd.length > 2 ? bad : ask).push(`${who}${file}: ${odd.length} paragraphs at a speed nobody reads: ${odd.slice(0, 3).map(([at, r]) => `${at} (${r.toFixed(1)} words a second)`).join(", ")}`);
  }
  const silent = chapters.length - recorded;
  if (silent) ask.push(`${silent} of ${chapters.length} chapters have no recording and use the device's voice`);
  return { bad, look: ask, says: `${timed} of ${all} paragraphs timed in ${recorded} recorded chapters` };
}

async function listen() {
  if (!layer("audio")) return null;
  if ((book.language || "en").slice(0, 2) !== "en") throw new NotHere("it only understands English recordings");
  const { code, said } = await tool("python3", ["tools/enhance/listen.py", slug]);
  const lines = said.split("\n"), last = lines.at(-1);
  if (code === 3) throw new NotHere(last);
  return { bad: code ? lines.filter((l) => /^(FAIL| {7})/.test(l)).concat(code === 1 ? [] : [last]) : [], look: [], says: last };
}

async function translation() {
  const mine = layers.filter((l) => kind(l) === "translation");
  if (!mine.length) return null;
  const bad = [], ask = [];
  for (const l of mine) {
    const by = new Map();
    for (const it of l.data.items) by.set(fileOf(it.at), [...(by.get(fileOf(it.at)) || []), it]);
    const without = chapters.filter((f) => !by.has(f));
    if (without.length) ask.push(`${l.title}: nothing for ${without.length} of ${chapters.length} chapters (${without.slice(0, 5).join(", ")})`);
    await pool(spread([...by.keys()], 4), async (file) => {
      const { page, errors, close } = await open("phone", file, { layers: { [l.id]: true } });
      try {
        await page.waitForFunction(() => document.documentElement.classList.contains("lx-translated"), null, { timeout: 15000 }).catch(() => { throw new Error("it never shows"); });
        const bare = (s) => solid(s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1"));
        const shown = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("main [id]")].map((n) => [n.id, n.textContent])));
        const lost = by.get(file).filter((it) => /-p/.test(it.at) && !solid(shown[it.at] || "").includes(bare(it.text).slice(0, 60)));
        if (lost.length) bad.push(`${l.title}, ${file}: ${lost.length} passages do not show (${lost[0].at})`);
        if (errors.length) bad.push(`${l.title}, ${file}: script error: ${errors[0]}`);
      } catch (e) { bad.push(`${l.title}, ${file}: ${e.message.split("\n")[0]}`); } finally { await close(); }
    });
  }
  return { bad, look: ask, says: mine.map((l) => `${l.title}: ${l.data.items.length} passages`).join("; ") };
}

async function sounds() {
  const mine = layers.filter((l) => ["music", "sound"].includes(kind(l))), films = (layer("plates")?.items || []).filter((i) => i.video);
  if (!mine.length && !films.length) return null;
  const bad = [], urls = new Map(films.map((f) => [f.video, f.caption]));
  for (const l of mine) for (const t of Object.values(l.data.tracks)) urls.set(t.src, t.title);
  const lost = [];
  await pool([...urls], async ([src, name]) => {
    const ok = /^https?:/.test(src) ? await answers(src) : existsSync(join(dir, src));
    if (ok === null) lost.push(src); else if (!ok) bad.push(`"${name}" is not at ${src}`);
  });
  const cues = mine.flatMap((l) => l.data.items.map((it) => ({ it, l })));
  await pool(spread(cues, 6), async ({ it, l }) => {
    const made = { ...l.data, tracks: Object.fromEntries(Object.entries(l.data.tracks).map(([k, t]) => [k, { ...t, src: "/recording.mp3" }])) };
    const { page, errors, close } = await open("phone", `${fileOf(it.at)}?at#${it.at}`, { layers: { [l.id]: true } }, (p) => p.route(`**/${l.file}`, (r) => r.fulfill({ json: made })));
    try {
      const button = page.locator(`[id="${it.at}"] .lx-${kind(l)}`);
      await button.waitFor({ state: "attached", timeout: 10000 }).catch(() => { throw new Error("no button in its paragraph"); });
      await button.dispatchEvent("click"); await page.waitForTimeout(400);
      if (!await button.evaluate((b) => b.classList.contains("lx-lit"))) bad.push(`${it.at}: the button does not play ${l.data.tracks[it.track]?.title}`);
      if (errors.length) bad.push(`${it.at}: script error: ${errors[0]}`);
    } catch (e) { bad.push(`${it.at}: ${e.message.split("\n")[0]}`); } finally { await close(); }
  });
  if (lost.length && !bad.length) throw new NotHere(`${lost.length} of ${urls.size} files could not be reached`);
  return { bad, look: ["nobody has listened to these: ask a person to, once"].filter(() => mine.some((l) => l.data.ai)), says: `${urls.size} files, ${cues.length} moments in the text` };
}

async function pages() {
  const bad = [], list = (book.extras || []).map((e) => e.file);
  await pool(list, async (file) => {
    const { page, errors, close } = await open("phone", file);
    try {
      await page.waitForTimeout(400);
      const size = await page.evaluate(() => ({ words: document.querySelector("main")?.innerText.trim().length || 0, wide: document.documentElement.scrollWidth > innerWidth + 2, drawn: document.querySelectorAll("main :is(svg, canvas, img, .lx-map)").length }));
      if (size.words < 20 && !size.drawn) bad.push(`${file} is empty`);
      if (size.wide) bad.push(`${file} is wider than a phone's screen`);
      if (errors.length) bad.push(`${file}: script error: ${errors[0]}`);
    } catch (e) { bad.push(`${file}: ${e.message.split("\n")[0]}`); } finally { await close(); }
  });
  /* The Rights Page names every extra notes layer made by AI. */
  const said = existsSync(join(dir, "rights.html")) ? readFileSync(join(dir, "rights.html"), "utf8").replace(/&amp;/g, "&") : "";
  for (const l of book.layers || []) if (l.ai && ["analysis", "comparison", "money"].includes(l.id) && said && !said.includes(l.title)) bad.push(`rights.html doesn't name the layer "${l.title}", made with AI`);
  return { bad, look: [], says: `${list.length} pages` };
}

/* ---------- running them ---------- */

const PARTS = { taps, glossary, pictures, tables, map, positions, voice, timings, listen, translation, sounds, pages };
const unknown = only.filter((p) => !PARTS[p]);
if (unknown.length) { console.error(`no such part: ${unknown.join(", ")}. There are: ${Object.keys(PARTS).join(", ")}`); process.exit(2); }
const started = Date.now(), end = { ok: 0, bad: 0, not: 0 };
const say = (state, name, text, more = []) => { console.log(`${state} ${name.padEnd(12)}${text}`); more.slice(0, 15).forEach((m) => console.log(`       ${m}`)); if (more.length > 15) console.log(`       and ${more.length - 15} more`); };
async function run(name) {
  try {
    const r = await PARTS[name]();
    if (!r) return say("  - ", name, "the book has none");
    end[r.bad.length ? "bad" : "ok"]++;
    say(r.bad.length ? "FAIL" : "ok  ", name, r.says, [...r.bad, ...r.look.map((l) => `look: ${l}`)]);
  } catch (e) {
    if (e instanceof NotHere) { end.not++; say("??  ", name, `could not run: ${e.message}`); } else { end.bad++; say("FAIL", name, `stopped: ${e.message.split("\n")[0]}`); }
  }
}
/* The browser parts one after another (each opens several pages); the ones that wait for the internet beside them. */
const chosen = Object.keys(PARTS).filter((p) => !only.length || only.includes(p)), online = ["positions", "listen"];
await Promise.all([(async () => { for (const p of chosen.filter((x) => !online.includes(x))) await run(p); })(), ...chosen.filter((p) => online.includes(p)).map(run)]);
await browser.close(); site.close();
console.log(`${slug}: ${end.ok} parts work, ${end.bad} broken, ${end.not} could not run (${Math.round((Date.now() - started) / 1000)} s)`);
process.exit(end.bad ? 1 : end.not ? 3 : 0);
