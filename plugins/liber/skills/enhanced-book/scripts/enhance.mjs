#!/usr/bin/env node
// The "enhanced-book" Claude skill's tool: adds layers (notes, people, a map ...) to a Liber book, checks them, and
// packs the book for wherever it is going. Node 18+, no packages, no network. Nothing is uploaded.
// Licence: MIT, The Liber contributors.
//
//   node enhance.mjs open  <book.liber> -o <folder>     unpack a .liber so it can be enhanced
//   node enhance.mjs text  <book> [chapter]             the book's chapters, or one chapter's paragraphs with their IDs
//   node enhance.mjs plan  <book> <sources>             each enhancement: made, left out (and why), or undecided
//   node enhance.mjs build <book> <sources>             write the layers and pages from <sources>/*.json (references/layers.md)
//   node enhance.mjs check <book> [--no-browser]        libercheck, then every layer tried in a real browser if there is one
//   node enhance.mjs pack  <book> --to <folder> --as liber,website,offline,epub [--web <address>] [--replace]
//
// <book> is a Liber book's folder (it has book.json). The chapter files are only ever read, never written.
// Exit codes: 0 fine, 1 something to fix, 2 wrong use, 3 (check) nothing broke, but the browser part could not run.
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { check as libercheck, formatText, memorySource } from "./engine/check/libercheck.mjs";
import { readZip } from "./engine/check/zip.mjs";
import { packFolder, packLiber, writeZip } from "./engine/write/lib/zipwrite.mjs";
import { buildEpubEntries } from "./engine/write/lib/epub-core.mjs";
import { Stop, json, openBook, placer } from "./book.mjs";
import { lengthOf, pausesOf, timesOf } from "./timing.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const save = (f, data) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, typeof data === "string" ? data : JSON.stringify(data, null, 1) + "\n"); };
const MARK = "enhanced-book";   // on every entry this tool puts in book.json, so a rebuild replaces its own work and nothing else

/* ---------- the book ---------- */

const wordsOf = (names) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")).join("|")})(?![\\p{L}\\p{N}])`, "u");
const slugOf = (s) => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "x";
function firstUse(b, names) {
  const re = wordsOf(names);
  for (const c of b.chapters) for (const x of c.blocks) if (re.test(x.text)) return { n: c.n, file: c.file, at: x.id };
  return null;
}

/* ---------- what can be made ---------- */

const KINDS = [
  ["notes", "What would a reader stumble on?"], ["analysis", "Which moments repay a closer look?"],
  ["people", "Who is who?"], ["timeline", "What happens when?"], ["glossary", "Which words need a meaning?"],
  ["pictures", "Which pictures belong beside which passages?"], ["places", "Does it name five or more real places?"],
  ["clips", "Is there music, a sound, or a voice to play at one moment?"], ["narration", "Is there a recording of someone reading it?"],
  ["translation", "Is another language worth adding?"],
];
const ROWS = { pictures: "pictures", clips: "clips", narration: "chapters" };
const sourcesOf = (dir) => {
  if (!dir || !existsSync(dir)) throw new Stop(`${dir || "(nothing)"}: no such sources folder.`, 2);
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  /* from-folder.json is written by folder.mjs: the author's own pictures, films, and recordings. */
  const theirs = files.includes("from-folder.json") ? json(join(dir, "from-folder.json")) : {};
  return { dir, has: (id) => (id === "translation" ? files.some((f) => /^translation-[\w-]+\.json$/.test(f)) : files.includes(`${id}.json`) || !!theirs[id]),
    get: (id) => { const own = files.includes(`${id}.json`) ? json(join(dir, `${id}.json`)) : null, k = ROWS[id];
      return own && theirs[id] ? { ...theirs[id], ...own, [k]: [...theirs[id][k], ...(own[k] || [])] } : own || theirs[id] || null; }, translations: files.filter((f) => /^translation-[\w-]+\.json$/.test(f)).sort() };
};

function plan(dir, srcDir) {
  const b = openBook(dir), s = sourcesOf(srcDir), skip = (s.get("settings") || {}).skip || {};
  let open = 0;
  for (const [id, ask] of KINDS) {
    const why = String(skip[id] || "").trim(), made = s.has(id), only = ["clips", "narration"].includes(id);   // these two need a recording: without one there is nothing to decide
    if (!made && !why && !only) open++;
    console.log(`  ${made ? "made" : why ? "skip" : only ? "-   " : "TODO"}  ${id.padEnd(12)} ${made ? "" : why || ask}`);
  }
  console.log(`${b.book.title}: ${open ? `${open} undecided` : "every enhancement is made or left out for a reason"}.`);
  return open ? 1 : 0;
}

/* ---------- build ---------- */

const COAST = " Coastline: Natural Earth, public domain.";
const ABOUT = {   // the line readers see in Settings when the source gives none
  notes: "Short notes on the text. Tap an underlined phrase to read one.", people: "Who everyone is. Tap a name to see.",
  timeline: "What happens when, in order.", places: "Where the story goes, on a map that moves as you read.",
  wiki: "What the unusual words mean. Tap a dotted word to see.",
  music: "Music and sounds at their moment. Tap a ♪ to play one; nothing plays by itself.",
  audio: "Listen while you read. The page keeps up with the voice; its timing is an estimate.", translation: "The same text in another language, beside the original.",
};
const AI = "Written by Claude (AI). Not yet reviewed by a person.";
function pictureSize(buf, name) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  if (buf[0] === 0xff && buf[1] === 0xd8) for (let i = 2; i < buf.length - 9;) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd9)) { i += 2; continue; }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  throw new Stop(`${name}: not a JPEG or PNG picture.`);
}

function build(dir, srcDir) {
  const b = openBook(dir), s = sourcesOf(srcDir), bad = [], say = [], set = s.get("settings") || {}, place = placer(b, bad);
  const lang = b.book.language || "en", title = b.book.title, story = (set.fiction ?? b.book.fiction) !== false;
  const layers = [], pages = [], out = new Map(), copies = [];
  const label = (n) => b.chapter(n)?.title || `Chapter ${n}`;
  const late = (n) => (story ? ` data-ch="${n}"` : "");   // hidden until the reader gets there
  /* A paragraph keeps its ID when a new edition moves it, so its chapter is looked up, not read from the ID. */
  const home = new Map(b.chapters.flatMap((c) => c.blocks.map((x) => [x.id, c.n]))), chapterOf = (at) => home.get(at) || +at.slice(1, 4), link = (at) => `ch-${String(chapterOf(at)).padStart(3, "0")}.html#${at}`;
  const byLine = (src, id) => { const ai = src.ai !== false, by = src.by || (ai ? AI : "");
    if (!by) bad.push(`${id}: say who made it ("by")`);
    if (ai && !/\b(AI|Claude)\b/.test(by)) bad.push(`${id}: "by" has to say that AI wrote it, or set "ai": false if a person did`);
    return { by, ai, licence: src.licence || (ai ? "CC-BY-4.0" : "") }; };
  const add = (id, kind, name, src, data, on = false, more = {}) => {
    const credit = byLine(src, id), about = src.about || ABOUT[kind] || name;
    if (!credit.licence) bad.push(`${id}: give a "licence", such as "public-domain", "CC-BY-4.0", or "all-rights-reserved"`);
    out.set(`layers/${id}.json`, { "liber-layer": "0.1", kind, id, title: src.title || name, description: about, ...credit, ...data });
    layers.push({ id, file: `layers/${id}.json`, title: src.title || name, kind, about, ai: credit.ai, on, ...more, madeWith: MARK });
  };
  const page = (file, name, lede, body, credit) => {
    pages.push({ file, title: name, madeWith: MARK });
    out.set(file, `<!doctype html>\n<html lang="${esc(lang)}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(name)} · ${esc(title)}</title>\n<link rel="stylesheet" href="style.css">\n<script src="liber.js" defer></script>\n</head>\n<body>\n<nav class="chapter-nav top" aria-label="Pages"><a href="index.html">‹ Contents</a><span>${esc(name)}</span><span></span></nav>\n<main>\n<div class="flow extra">\n<h1 class="extra-title">${esc(name)}</h1>\n${lede ? `<p class="lede">${lede}</p>\n` : ""}${body}\n${credit ? `<p class="credit">${esc(credit)}</p>\n` : ""}</div>\n</main>\n</body>\n</html>\n`);
  };
  const row = (what, r, min) => { if (Array.isArray(r) && r.length >= min) return true; bad.push(`${what}: ${JSON.stringify(r)?.slice(0, 80)} should be a list of at least ${min} things`); return false; };

  /* Footnotes the author wrote are already a layer called "notes": ours sits beside it, never over it. */
  const theirs = new Set((b.book.layers || []).filter((l) => l.madeWith !== MARK).map((l) => l.id));
  const notes = (id, name, src) => {
    const items = [];
    for (const r of src.notes || []) { if (!row(id, r, 3)) continue;
      const hit = place(id, r[0], r[1], true);
      if (hit && !hit.quote) bad.push(`${id}, chapter ${r[0]}: a note needs a phrase from the text, not ${JSON.stringify(r[1])}`);
      else if (hit) items.push({ ...hit, text: r[2] }); }
    items.sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0));
    add(id, "notes", name, src, { items }); say.push(`${items.length} ${id === "analysis" ? "closer looks" : "notes"}`);
  };
  let src;
  if ((src = s.get("pictures"))) {
    const items = [], used = new Set();
    for (const r of src.pictures || []) { if (!row("pictures", r, 5)) continue;
      const [n, phrase, file, caption, credit] = r, hit = place("pictures", n, phrase), from = resolve(srcDir, file);
      if (!existsSync(from)) { bad.push(`pictures: ${file} is not in ${srcDir}`); continue; }
      if (!caption?.trim() || !credit?.trim()) { bad.push(`pictures: ${file} needs a caption and a credit (who made it, when, and why it may be used)`); continue; }
      /* A film is shown by its still, a picture of the same name beside it, and plays when tapped. */
      const film = /\.mp4$/i.test(file) ? from : null, still = film ? from.replace(/\.mp4$/i, ".jpg") : from;
      if (!existsSync(still)) { bad.push(`pictures: ${file} needs a still picture beside it called ${basename(still)}`); continue; }
      const bytes = readFileSync(still), [w, h] = pictureSize(bytes, file);
      let name = slugOf(basename(file, extname(file))); while (used.has(name)) name += "-b"; used.add(name);
      const to = `images/plates/${name}${bytes[0] === 0xff ? ".jpg" : ".png"}`;
      if (bytes.length > 1.5e6) say.push(`(${file} is ${(bytes.length / 1e6).toFixed(1)} MB: shrink it to about 1600 pixels)`);
      copies.push([still, to]);
      if (film) copies.push([film, `media/${name}.mp4`]);
      if (hit) items.push({ at: hit.at, ch: n, full: to, thumb: to, w, h, caption, credit, ...(film ? { video: `media/${name}.mp4` } : {}) });
    }
    const order = new Map(b.chapters.flatMap((c) => [`c${String(c.n).padStart(3, "0")}-h`, ...c.blocks.map((x) => x.id)]).map((id, i) => [id, i]));
    items.sort((x, y) => x.ch - y.ch || (order.get(x.at) ?? 0) - (order.get(y.at) ?? 0));   // the reader shows them in this order
    add("plates", "plates", "Pictures", { ai: false, ...src }, { items }, true);
    page("illustrations.html", "Pictures", `Every picture in <cite>${esc(title)}</cite>. Tap one to see it full size, or tap its chapter to read that moment.${story ? " Pictures from chapters you have not reached stay hidden." : ""}`,
      `<div class="gallery">\n${items.map((it, i) => `<figure class="pic"${late(it.ch)}><a href="${it.video || it.full}" data-plate="${i}"><img src="${it.thumb}" alt="${esc(it.caption)}" loading="lazy" width="${it.w}" height="${it.h}"></a><figcaption>${esc(it.caption)} <a class="ch" href="${link(it.at)}">${esc(label(it.ch))} ›</a></figcaption></figure>`).join("\n")}\n</div>`, src.by);
    const films = items.filter((i) => i.video).length;
    say.push(`${items.length - films} pictures${films ? `, ${films} films` : ""}`);
  }
  if ((src = s.get("clips"))) {
    const items = [], tracks = {}, seen = new Set();
    for (const r of src.clips || []) { if (!row("clips", r, 4)) continue;
      const [n, phrase, file, name, about = ""] = r, from = resolve(srcDir, file);
      if (!existsSync(from) || !/\.(mp3|m4a)$/i.test(file)) { bad.push(`clips: ${file} is not an MP3 or M4A file in ${srcDir}`); continue; }
      const c = b.chapter(n), hit = phrase == null && c?.blocks.find((x) => x.tag === "p") ? { at: c.blocks.find((x) => x.tag === "p").id } : place("clips", n, phrase); if (!hit) continue;
      if (seen.has(hit.at)) { bad.push(`clips, chapter ${n}: only one clip can sit beside a paragraph, and ${file} is the second`); continue; }
      let id = slugOf(name); while (tracks[id]) id += "-b"; seen.add(hit.at);
      const to = `media/${id}${extname(file).toLowerCase()}`;
      copies.push([from, to]); tracks[id] = { title: name, about, duration: Math.round(lengthOf(from) || 0), src: to }; items.push({ at: hit.at, ...(hit.quote ? { quote: hit.quote } : {}), track: id }); }
    items.sort((x, y) => (x.at < y.at ? -1 : 1));
    add("music", "music", "Music and sounds", { ai: false, ...src }, { tracks, items }, true); say.push(`${items.length} clips to play`);
  }
  if ((src = s.get("narration"))) {
    if (!src.reader) bad.push('narration: say who reads ("reader")');
    if (!src.licence) bad.push('narration: give a "licence" for the recording');
    const chapters = {}; let guessed = 0, at = 0;
    for (const r of src.chapters || []) { if (!row("narration", r, 2)) continue;
      const list = (Array.isArray(r[0]) ? r[0] : [r[0]]).map((n) => b.chapter(n) || (bad.push(`narration: there is no chapter ${n}`), null)).filter(Boolean), from = resolve(srcDir, r[1]);
      if (!existsSync(from) || !/\.(mp3|m4a)$/i.test(from)) { bad.push(`narration: ${r[1]} is not an MP3 or M4A file in ${srcDir}`); continue; }
      const long = lengthOf(from); if (!long) { bad.push(`narration: ${r[1]} can't be measured. That needs ffmpeg, or the file is damaged`); continue; }
      if (!list.length) continue;
      const said = list.flatMap((c) => [{ c, id: `c${String(c.n).padStart(3, "0")}-h`, text: c.title }, ...c.blocks.filter((x) => x.text.trim() && x.tag !== "figure").map((x) => ({ c, id: x.id, text: x.text }))]);
      const pauses = pausesOf(from), when = timesOf(said.map((x) => x.text), long, pauses), to = `media/reading-${String(++at).padStart(2, "0")}${extname(from).toLowerCase()}`;
      if (!pauses) guessed++;
      copies.push([from, to]);
      list.forEach((c, i) => {
        const mine = said.map((x, k) => [x, when[k]]).filter(([x]) => x.c === c), start = i ? mine[0][1] : 0, next = list[i + 1], end = next ? when[said.findIndex((x) => x.c === next)] : long;
        if (chapters[c.file]) bad.push(`narration: chapter ${c.n} has two recordings`);
        chapters[c.file] = { src: to, segments: [{ src: to, from: +start.toFixed(2), to: +end.toFixed(2) }], duration: Math.round(end - start), file: `layers/audio/${c.file.replace(".html", ".json")}` };
        out.set(chapters[c.file].file, { items: mine.map(([x, t]) => ({ at: x.id, t: +(t - start).toFixed(2) })), end: +(end - start).toFixed(2) });
      }); }
    const name = src.title || "Read to me", about = src.about || ABOUT.audio, by = src.by || `Read by ${src.reader}.`;
    out.set("layers/audio.json", { "liber-layer": "0.1", kind: "recording", id: "audio", title: name, description: about, by, ai: !!src.ai, reader: src.reader, licence: src.licence, source: src.source || "", aligned: "estimated", chapters });
    layers.push({ id: "audio", file: "layers/audio.json", title: name, kind: "audio", about, ai: !!src.ai, madeWith: MARK });
    say.push(`a recording of ${Object.keys(chapters).length} of ${b.chapters.length} chapters${guessed ? " (timed by length alone: ffmpeg is needed to hear the pauses)" : ""}`);
  }
  if ((src = s.get("notes"))) notes(theirs.has("notes") ? "explained" : "notes", theirs.has("notes") ? "Explanations" : "Notes", src);
  if ((src = s.get("analysis"))) notes("analysis", "A closer look", src);
  if ((src = s.get("people"))) {
    const people = src.people || [], ids = new Map(people.map((p) => [p.id, p])), first = new Map();
    for (const p of people) {
      if (!p.id || !/^[a-z0-9-]+$/.test(p.id) || !p.name || !p.about) { bad.push(`people: ${JSON.stringify(p.name || p.id)} needs an id (a-z, 0-9, -), a name, and an about`); continue; }
      p.names = p.names?.length ? p.names : [p.name];
      const f = firstUse(b, p.names);
      if (f) first.set(p.id, f); else bad.push(`people: the book never says ${p.names.map((x) => `“${x}”`).join(" or ")}`);
    }
    if (ids.size !== people.length) bad.push("people: two people share an id");
    const groups = (src.groups?.length ? src.groups : [{ id: "all", title: story ? "Characters" : "People", people: people.map((p) => p.id) }]).map((g) => ({ ...g, id: g.id || slugOf(g.title), people: g.people || [] }));
    for (const g of groups) for (const id of g.people) if (!ids.has(id)) bad.push(`people: the group “${g.title}” names ${id}, who is not in the list`);
    const alone = people.filter((p) => !groups.some((g) => g.people.includes(p.id)));
    if (alone.length) bad.push(`people: in no group: ${alone.map((p) => p.name).join(", ")}`);
    if (!bad.length) {
      add("people", "people", "Who’s who", src, { items: people.map((p) => ({ id: p.id, name: p.name, family: groups.find((g) => g.people.includes(p.id)).id, names: p.names, about: p.about, first: first.get(p.id).at })),
        families: groups.map((g) => ({ id: g.id, title: g.title, parents: [], children: g.people, also: [] })), marriages: [] });
      page("people.html", story ? "Characters" : "People", "Tap a name to read the paragraph where that person first appears.",
        groups.map((g) => `<section class="family" id="fam-${esc(g.id)}"><h2>${esc(g.title)}</h2><ul class="tree flat">${g.people.map((id) => ids.get(id)).map((p) => `<li><span class="person" id="${p.id}"><a href="${link(first.get(p.id).at)}">${esc(p.name)}</a><small>${esc(p.about)}</small></span></li>`).join("")}</ul></section>`).join("\n"), byLine(src, "people").by);
      say.push(`${people.length} people`);
    }
  }
  if ((src = s.get("timeline"))) {
    const items = [];
    for (const r of src.events || []) if (row("timeline", r, 4)) { const hit = place("timeline", r[1], r[2]); if (hit) items.push({ when: r[0], ch: r[1], at: hit.at, text: r[3] }); }
    add("timeline", "timeline", "Timeline", src, { items });
    page("timeline.html", "Timeline", `What happens when. Tap an event to read it.${story ? " Events from chapters you have not reached stay hidden." : ""}`,
      `<ol class="timeline">\n${items.map((e) => `<li${late(e.ch)}><time>${esc(e.when)}</time><a href="${link(e.at)}">${esc(e.text)}</a><span class="ch">${esc(label(e.ch))}</span></li>`).join("\n")}\n</ol>`, byLine(src, "timeline").by);
    say.push(`${items.length} events`);
  }
  if ((src = s.get("places"))) {
    const places = src.places || [], ids = new Map(places.map((p) => [p.id, p])), items = [];
    for (const p of places) if (!p.id || !p.name || !p.about || !(Math.abs(p.lat) <= 85) || !(Math.abs(p.lon) <= 180)) bad.push(`places: ${p.name || p.id} needs an id, a name, an about, a lat, and a lon`);
    const known = (what, id) => { if (ids.has(id)) return true; bad.push(`places: ${what} goes to ${id}, which is not in the list`); return false; };
    const put = (kind, n, phrase, more) => { const hit = place(`places, ${kind}`, n, phrase); if (hit) items.push({ at: hit.at, kind, ...more }); };
    for (const r of src.scenes || []) if (row("places, scenes", r, 3) && known("a scene", r[2])) put("scene", r[0], r[1], { place: r[2] });
    for (const r of src.routes || []) if (row("places, routes", r, 3) && r[2].every((id) => known("a route", id))) put("route", r[0], r[1], { route: r[2], label: r[3] || "" });
    for (const r of src.mentions || []) if (row("places, mentions", r, 3) && known("a mention", r[2])) put("mention", r[0], r[1], { place: r[2] });
    items.sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0));
    if (places.length && !bad.length) {
      const seen = (id) => items.find((i) => i.place === id || i.route?.includes(id))?.at || firstUse(b, ids.get(id).names || [ids.get(id).name])?.at;
      const lats = places.map((p) => p.lat), lons = places.map((p) => p.lon), wide = Math.max(Math.max(...lons) - Math.min(...lons), 1.5 * (Math.max(...lats) - Math.min(...lats)), 0.5);
      const far = Math.max(0.5, Math.min(7, Math.log2(360 / wide)));
      const view = { center: [(Math.max(...lons) + Math.min(...lons)) / 2, (Math.max(...lats) + Math.min(...lats)) / 2], zoom: far, minZoom: 0, maxBounds: null, placeZoom: Math.min(5, far + 1), overviewZoom: Math.min(4, far),   // close enough to see where, far enough to see the coast
        ...src.view };
      const list = places.map(({ names, ...p }) => ({ region: "Places", ...p, ...(seen(p.id) ? { first: seen(p.id) } : {}) }));
      add("places", "places", "Map", src, { start: src.start || null, ...(src.trail === false ? { trail: false } : {}), author: (b.book.authors?.[0]?.name || "the author").split(" ").at(-1), view, places: list, items }, true);
      copies.push([join(HERE, "engine/map"), "map"]);
      page("places.html", "Places", `The places in <cite>${esc(title)}</cite>. Tap one to read where it comes into the book.`,
        `<div class="lx-map-slot" id="story-map" aria-label="Map"></div>\n<section class="places"><ul class="gazetteer">${list.map((p) => `<li id="place-${esc(p.id)}" data-place="${esc(p.id)}"${p.first ? late(chapterOf(p.first)) : ""}><strong>${p.first ? `<a href="${link(p.first)}">${esc(p.name)}</a>` : esc(p.name)}</strong>${p.fictional ? ' <span class="tag">invented, placed roughly</span>' : p.approx ? ' <span class="tag">position uncertain</span>' : ""}<small>${esc(p.about)}</small></li>`).join("")}</ul></section>`,
        `${byLine(src, "places").by}${COAST}`);
      say.push(`${places.length} places, ${items.length} moments on the map`);
    }
  }
  if ((src = s.get("glossary"))) {
    const items = [], first = new Map(), text = b.chapters.map((c) => c.blocks.map((x) => x.text).join("\n")).join("\n");
    for (const r of src.words || []) { if (!row("glossary", r, 3)) continue;
      const names = [...new Set(r[1].flatMap((w) => [w, w[0].toUpperCase() + w.slice(1)]))].filter((w) => wordsOf([w]).test(text));
      if (!names.length) { bad.push(`glossary: the book never says “${r[0]}”`); continue; }
      if (!String(r[2]).trim()) { bad.push(`glossary: “${r[0]}” has no meaning`); continue; }
      const it = { id: slugOf(r[0]), name: r[0], names, about: r[2] };
      items.push(it); first.set(it, firstUse(b, names)); }
    add("glossary", "wiki", "Glossary", src, { items });
    page("glossary.html", "Glossary", "Tap a word to read where it first appears.",
      `<dl class="glossary">\n${[...items].sort((x, y) => x.name.localeCompare(y.name)).map((it) => `<dt id="g-${it.id}"><a href="${link(first.get(it).at)}">${esc(it.name)}</a></dt><dd>${esc(it.about)}</dd>`).join("\n")}\n</dl>`, byLine(src, "glossary").by);
    say.push(`${items.length} glossary words`);
  }
  for (const f of s.translations) {
    src = json(join(srcDir, f));
    const id = f.replace(/\.json$/, ""), text = src.text || {}, items = [], covered = new Set(Object.keys(text).map((k) => k.slice(0, 4)));
    if (!src.lang || !src.title || !src.badge) bad.push(`${f}: needs "lang" ("es"), "title" ("En español"), and "badge" ("Español")`);
    const all = new Map(b.chapters.flatMap((c) => [[`c${String(c.n).padStart(3, "0")}-h`, "h1"], ...c.blocks.map((x) => [x.id, x.tag])]));
    for (const [at, t] of Object.entries(text)) {
      if (!all.has(at)) bad.push(`${f}: the book has no paragraph ${at}`);
      else if (!String(t).trim()) bad.push(`${f}: ${at} is empty`);
      else if (!/^(p|h[123]|table)$/.test(all.get(at))) say.push(`(${f}: ${at} is a ${all.get(at) === "li" ? "list item" : all.get(at)}, which the reader leaves in the original language)`);
      else items.push({ at, text: t });
    }
    /* The reader hides a paragraph that has no counterpart, so a chapter is either whole or not there at all. */
    const gaps = b.chapters.filter((c) => covered.has(`c${String(c.n).padStart(3, "0")}`)).flatMap((c) => c.blocks.filter((x) => x.tag === "p" && x.text.trim() && !text[x.id]).map((x) => x.id));
    if (gaps.length) bad.push(`${f}: ${gaps.length} paragraphs are missing from chapters it has started: ${gaps.slice(0, 6).join(", ")}`);
    add(id, "translation", src.title, src, { lang: src.lang, badge: src.badge, items }, false, { lang: src.lang, badge: src.badge });
    say.push(`${src.title}: ${covered.size} of ${b.chapters.length} chapters`);
  }
  for (const l of layers) if (theirs.has(l.id)) bad.push(`the book already has a layer called ${l.id} that this tool did not make; it stays as it is, so leave out ${l.id}`);
  for (const p of pages) if (!(b.book.extras || []).some((e) => e.file === p.file && e.madeWith === MARK) && existsSync(join(dir, p.file))) bad.push(`the book already has a ${p.file} that this tool did not make`);
  if (!layers.length && !bad.length) bad.push(`${srcDir} has nothing to build`);
  if (bad.length) throw new Stop(`Nothing was written. ${bad.length} to fix:\n${bad.map((x) => `  ${x}`).join("\n")}`);

  /* The page of rights: who made each part, and what may be done with it. */
  page("credits.html", "Rights", "", `<dl class="glossary">\n<dt>${esc(title)}</dt><dd>${esc((b.book.authors || []).map((a) => a.name).join(", "))}. ${esc(b.book.rights === "public-domain" ? "Public domain." : b.book.rights === "all-rights-reserved" ? "All rights reserved." : b.book.rights)}</dd>\n${layers.map((l) => { const d = out.get(l.file); return `<dt>${esc(l.title)}</dt><dd>${esc(d.by)} ${esc(d.licence === "public-domain" ? "Public domain." : d.licence === "all-rights-reserved" ? "All rights reserved." : `Licence: ${d.licence}.`)}</dd>`; }).join("\n")}\n</dl>`);

  for (const [from, to] of copies) { mkdirSync(dirname(join(dir, to)), { recursive: true }); cpSync(from, join(dir, to), { recursive: true }); }
  for (const [f, data] of out) save(join(dir, f), data);
  const m = b.book;
  m.layers = [...(m.layers || []).filter((l) => l.madeWith !== MARK), ...layers];
  m.extras = [...(m.extras || []).filter((e) => e.madeWith !== MARK), ...pages];
  m.edition = new Date().toISOString().slice(0, 10);
  if (set.fiction === false) m.fiction = false;
  if (layers.some((l) => ["plates", "places"].includes(l.kind))) m.layout = "facing"; else if (m.layoutBy === MARK) delete m.layout;
  if (m.layout === "facing") m.layoutBy = MARK;
  writeFileSync(join(dir, "book.json"), JSON.stringify(m, null, 2) + "\n");
  /* Plain links on the title page, so the pages can be found without the reader script too. */
  const index = join(dir, "index.html"), list = `<!-- extras -->\n<nav class="toc" aria-label="More in this book"><h2>More in this book</h2><ol class="toc-list">\n${pages.map((p) => `<li><a href="${p.file}"><span class="toc-title">${esc(p.title)}</span></a></li>`).join("\n")}\n</ol></nav>\n<!-- /extras -->`;
  let html = readFileSync(index, "utf8").replace(/<!-- extras -->[\s\S]*?<!-- \/extras -->\n?/, "");
  const spot = html.indexOf('<section class="about">') >= 0 ? html.indexOf('<section class="about">') : html.lastIndexOf("</main>");
  if (spot >= 0) writeFileSync(index, `${html.slice(0, spot)}${list}\n${html.slice(spot)}`);
  console.log(`${title}: ${say.join("; ")}.`);
  return 0;
}

/* ---------- files ---------- */

/** The book's files, as they go into a package. Links are refused: they could point outside the book. */
function filesOf(dir) {
  const files = new Map(), walk = (at) => {
    for (const n of readdirSync(join(dir, at)).sort()) {
      if (n.startsWith(".") || n === "mimetype" || /\.(liber|epub)$/i.test(n)) continue;
      const f = at ? `${at}/${n}` : n, st = lstatSync(join(dir, f));
      if (st.isSymbolicLink()) throw new Stop(`${f} is a link to somewhere else: replace it with the file itself.`);
      if (st.isDirectory()) walk(f); else files.set(f, new Uint8Array(readFileSync(join(dir, f))));
    }
  };
  walk("");
  return files;
}

async function open(liber, to) {
  if (!to || !existsSync(liber)) throw new Stop("usage: enhance.mjs open <book.liber> -o <folder>", 2);
  if (existsSync(to) && readdirSync(to).length) throw new Stop(`${to} is not empty. Name a new folder.`, 2);
  let z;
  try { z = readZip(new Uint8Array(readFileSync(liber))); } catch (e) { throw new Stop(`${liber}: ${e.message}`, 2); }
  if (!z.entries.some((e) => e.name === "book.json")) throw new Stop(`${liber} is not a Liber book.`, 2);
  const root = resolve(to);
  for (const e of z.entries) if (!e.name.endsWith("/") && (!resolve(root, e.name).startsWith(root + sep) || e.name.includes("\\"))) throw new Stop(`${liber} has a file that would land outside its folder: ${e.name}`);
  for (const e of z.entries) if (!e.name.endsWith("/") && e.name !== "mimetype") { const f = join(root, e.name); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, await z.read(e.name)); }
  console.log(`Opened in ${to}`);
  return 0;
}

/** A copy that works by double-clicking. Browsers let a page on disk run a script but not read a data file, so the data
    goes into a script. The map needs a website, so this copy leaves it out and keeps the list of places. */
function offline(files) {
  const dec = new TextDecoder(), copy = new Map(), data = {}, script = '<script src="offline-data.js" defer></script>\n';
  for (const [f, bytes] of files) {
    if (f.startsWith("map/") || f === "layers/places.json") continue;
    let t = /\.(html|json)$/.test(f) ? dec.decode(bytes) : null;
    if (f === "book.json") { const m = JSON.parse(t); m.layers = (m.layers || []).filter((l) => l.id !== "places"); if (!m.layers.some((l) => l.id === "plates" || l.kind === "translation")) delete m.layout; t = JSON.stringify(m); }
    if (/\.json$/.test(f)) data[f] = JSON.parse(t);
    if (/\.html$/.test(f)) t = t.replace('<div class="lx-map-slot" id="story-map" aria-label="Map"></div>\n', "").replace(COAST, "").replace(/<script src="liber\.js"/, `${script}$&`);
    copy.set(f, t ?? bytes);
  }
  copy.set("offline-data.js", `/* This book's data, for a copy opened from a disk. */\n(function () {\n  if (location.protocol !== "file:") return;\n  var data = ${JSON.stringify(data).replace(/<\//g, "<\\/").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029")};\n  var base = location.href.split(/[?#]/)[0].replace(/[^\\/]*$/, ""), real = window.fetch;\n  window.fetch = function (url) {\n    var at = new URL(url && url.url || url, location.href).href.split(/[?#]/)[0], f = at.indexOf(base) === 0 ? at.slice(base.length) : "";\n    if (Object.prototype.hasOwnProperty.call(data, f)) return Promise.resolve(new Response(JSON.stringify(data[f]), { headers: { "Content-Type": "application/json" } }));\n    return real.apply(this, arguments);\n  };\n})();\n`);
  return copy;
}

async function pack(dir, to, as, web, replace) {
  const kinds = (as || "").split(",").map((x) => x.trim()).filter(Boolean), NAMES = { liber: ".liber", website: "-website.zip", offline: "-open-on-a-computer.zip", epub: ".epub" };
  if (!to || !kinds.length || kinds.some((k) => !NAMES[k])) throw new Stop(`usage: enhance.mjs pack <book> --to <folder> --as ${Object.keys(NAMES).join(",")}`, 2);
  const b = openBook(dir), slug = slugOf(basename(resolve(dir))), files = filesOf(dir);
  const report = await libercheck(memorySource(slug, Object.fromEntries(files)));
  if (report.status !== "pass") throw new Stop(`Not packed: the book does not pass libercheck.\n${formatText(report)}`);
  const goes = kinds.map((k) => [k, join(to, slug + NAMES[k])]), there = goes.filter(([, f]) => existsSync(f));
  if (there.length && !replace) throw new Stop(`Already there: ${there.map(([, f]) => f).join(", ")}. Ask first, then add --replace, or pick another folder.`);
  mkdirSync(to, { recursive: true });
  for (const [k, f] of goes) {
    let bytes;
    if (k === "liber") bytes = await packLiber(files);
    else if (k === "website") bytes = await packFolder(files, slug);
    else if (k === "offline") bytes = await packFolder(offline(files), slug);
    else {
      const dec = new TextDecoder(), who = b.book.publisher || b.book.authors?.[0]?.name;
      const { entries, date, warnings } = buildEpubEntries({ slug, has: (x) => files.has(x), text: (x) => dec.decode(files.get(x)), bytes: (x) => files.get(x) }, { web: web || null, store: who, publisher: who, authorEdition: true });
      for (const w of warnings) console.log(`  EPUB: ${w}`);
      bytes = await writeZip(entries, date);
    }
    writeFileSync(f, bytes);
    console.log(`${f} (${bytes.length > 1e6 ? `${(bytes.length / 1e6).toFixed(1)} MB` : `${Math.ceil(bytes.length / 1e3)} KB`})`);
  }
  return 0;
}

/* ---------- check ---------- */

const TYPES = { ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".mp4": "video/mp4", ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".geojson": "application/geo+json", ".jpg": "image/jpeg", ".png": "image/png" };
async function browser() {
  for (const from of [import.meta.url, join(process.cwd(), "x.js")]) {
    try { const { chromium } = createRequire(from)("playwright"); return await chromium.launch(); } catch { /* try the next place */ }
  }
  return null;
}

async function check(dir, wantBrowser) {
  const b = openBook(dir), files = filesOf(dir), bad = [], look = [];
  const report = await libercheck(memorySource(slugOf(basename(resolve(dir))), Object.fromEntries(files)));
  console.log(formatText(report));
  if (report.status !== "pass") bad.push("libercheck did not pass");
  const layers = (b.book.layers || []).map((l) => ({ ...l, data: json(join(dir, l.file)) })), kind = (l) => l.kind || l.data.kind || l.id;
  for (const l of layers.filter((x) => kind(x) === "wiki")) for (const it of l.data.items) if (it.about.split(/\s+/).length > 45) look.push(`${l.title}: “${it.name}” takes more than 45 words to explain`);
  const br = wantBrowser ? await browser() : null;
  if (br) {
    const root = resolve(dir), server = createServer((req, res) => {
      const f = resolve(root, `.${decodeURIComponent(new URL(req.url, "http://x").pathname)}`);
      if (!f.startsWith(root + sep) || !existsSync(f) || lstatSync(f).isDirectory()) return res.writeHead(404).end();
      res.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream" }).end(readFileSync(f));
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    const base = `http://127.0.0.1:${server.address().port}`;
    /** Opens a page with these layers on, and hands it to work(). Nothing but the book itself can load. */
    const visit = async (file, on, size, work) => {
      const context = await br.newContext({ viewport: size, serviceWorkers: "block", reducedMotion: "reduce" });
      await context.route((u) => u.origin !== base, (r) => r.abort());
      const page = await context.newPage(), errors = [];
      page.setDefaultTimeout(15000); page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript((s) => localStorage.setItem("liber:/layers", s), JSON.stringify(on));
      try { await page.goto(`${base}/${file}`); await work(page); } catch (e) { bad.push(`${file}: ${e.message.split("\n")[0]}`); } finally { await context.close(); }
      if (errors.length) bad.push(`${file}: script error: ${errors[0]}`);
    };
    const LAPTOP = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };
    const tap = layers.filter((l) => ["notes", "people", "wiki"].includes(kind(l))), marks = "main :is(.lx-note,.lx-name,.lx-wiki)";
    const on = Object.fromEntries(layers.filter((l) => kind(l) !== "translation").map((l) => [l.id, true]));
    const every = b.chapters, some = every.length <= 40 ? every : every.filter((_, i) => i % Math.ceil(every.length / 40) === 0), jobs = [], tapped = new Map(tap.map((l) => [l.id, new Set()]));
    let opened = 0;
    for (const c of some) jobs.push(() => visit(c.file, on, LAPTOP, async (page) => {
      const due = tap.flatMap((l) => (kind(l) === "notes" ? l.data.items.filter((i) => +i.at.slice(1, 4) === c.n) : []));
      await page.waitForSelector(".lx-bar"); if (due.length) await page.waitForSelector(marks, { state: "attached" }).catch(() => {});
      await page.waitForTimeout(500);
      const got = await page.evaluate(async (sel) => {
        const out = [...document.querySelectorAll(sel)].map((n) => { n.click(); const sh = document.querySelector(".lx-sheet"), says = sh ? sh.textContent : ""; sh?.querySelector(".lx-close")?.click(); const d = n.dataset;
          return { layer: d.layer || (d.person ? "people" : ""), key: d.person || d.wiki || d.note, word: n.textContent, says }; });
        const clean = new DOMParser().parseFromString(await (await fetch(location.pathname)).text(), "text/html");
        return { out, changed: [...document.querySelectorAll("main p[id]")].filter((p) => clean.getElementById(p.id)?.textContent !== p.textContent).map((p) => p.id) };
      }, marks);
      if (got.changed.length) bad.push(`${c.file}: the layers change the book's words in ${got.changed.slice(0, 3).join(", ")}`);
      const flat = (s) => String(s).replace(/\s+/g, " ").trim();
      for (const m of got.out) {
        const l = tap.find((x) => x.id === m.layer), it = l && (kind(l) === "people" ? l.data.items.find((i) => i.id === m.key) : l.data.items[+m.key]);
        if (!it) { bad.push(`${c.file}: “${m.word}” leads to nothing`); continue; }
        opened++; tapped.get(l.id).add(it);
        if (!flat(m.says).includes(flat(it.text || it.about))) bad.push(`${c.file}: “${m.word}” (${l.title}) does not open its text`);
      }
      for (const it of due) if (!tap.some((l) => tapped.get(l.id).has(it))) bad.push(`${c.file}: a reader can't tap “${it.quote || it.at}”`);
    }));
    for (const e of b.book.extras || []) jobs.push(() => visit(e.file, {}, PHONE, async (page) => {
      await page.waitForTimeout(400);
      if (await page.evaluate(() => document.querySelector("main").textContent.trim().length) < 20) bad.push(`${e.file} is empty`);
      if (e.file === "places.html") await page.waitForSelector("#story-map .lx-pin", { state: "attached" }).catch(() => bad.push("places.html: the map does not draw (or this browser can't draw maps)"));
    }));
    const plates = layers.find((l) => l.id === "plates")?.data.items || [];
    for (const f of new Set(plates.map((p) => p.full))) jobs.push(() => visit("index.html", {}, PHONE, async (page) => { if (!await page.evaluate((s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth > 0); i.onerror = () => ok(false); i.src = s; }), f)) bad.push(`${f} does not open`); }));
    /* Films, clips, and recordings: the browser has to be able to open each file. (Chromium without MP4 support says so.) */
    const media = [...plates.filter((p) => p.video).map((p) => p.video), ...layers.filter((l) => l.data.tracks).flatMap((l) => Object.values(l.data.tracks).map((t) => t.src)), ...layers.filter((l) => l.data.kind === "recording").flatMap((l) => Object.values(l.data.chapters).map((c) => c.src))];
    let deaf = 0;
    for (const f of new Set(media)) jobs.push(() => visit("index.html", {}, PHONE, async (page) => {
      const r = await page.evaluate((s) => new Promise((ok) => { const m = document.createElement(/mp4$/.test(s) ? "video" : "audio"); if (/m4a|mp4$/.test(s) && !m.canPlayType('video/mp4; codecs="avc1.42E01E"')) return ok("deaf"); m.onloadedmetadata = () => ok(m.duration > 0 ? "" : "no length"); m.onerror = () => ok("does not open"); m.src = s; }), f);
      if (r === "deaf") deaf++; else if (r) bad.push(`${f} ${r}`); }));
    for (const l of layers.filter((x) => kind(x) === "music")) for (const file of [...new Set(l.data.items.map((i) => `ch-${i.at.slice(1, 4)}.html`))].slice(0, 5)) jobs.push(() => visit(file, { [l.id]: true }, PHONE, async (page) => { await page.waitForSelector(".lx-music").catch(() => { throw new Error("the ♪ never shows"); }); }));
    for (const l of layers.filter((x) => kind(x) === "translation")) for (const file of [...new Set(l.data.items.map((i) => `ch-${i.at.slice(1, 4)}.html`))].slice(0, 3)) jobs.push(() => visit(file, { [l.id]: true }, PHONE, async (page) => {
      await page.waitForFunction(() => document.documentElement.classList.contains("lx-translated")).catch(() => { throw new Error(`${l.title} never shows`); });
      const it = l.data.items.find((i) => i.at.startsWith(`c${file.slice(3, 6)}-p`));
      if (it && !(await page.locator(`[id="${it.at}"]`).textContent()).includes(it.text.split(/[*[\n]/)[0].slice(0, 40))) bad.push(`${file}: ${l.title} does not show ${it.at}`);
    }));
    await Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) await jobs.shift()(); }));
    if (some.length === every.length) for (const l of tap.filter((x) => kind(x) !== "notes")) { const never = l.data.items.filter((i) => !tapped.get(l.id).has(i)); if (never.length) look.push(`${l.title}: only on its page, not tappable in the text (used only in a list, or inside something else to tap): ${never.map((i) => i.name).join(", ")}`); }
    await br.close(); server.close();
    console.log(`Tried in a browser: ${opened} words tapped in ${some.length} of ${every.length} chapters, ${(b.book.extras || []).length} pages, ${plates.length} pictures and films, ${new Set(media).size - deaf} recordings and films opened.`);
    if (deaf) look.push(`${deaf} MP4 or M4A files could not be tried: the browser here can't play that format. Play one yourself.`);
  }
  for (const x of look) console.log(`look  ${x}`);
  for (const x of bad.slice(0, 40)) console.log(`FAIL  ${x}`);
  if (bad.length) return 1;
  if (!br) { console.log("NOT TRIED in a browser: there is none here. A person should open the book and tap a note, a name, a word, and the map."); return 3; }
  console.log("Everything works.");
  return 0;
}

function text(dir, n) {
  const b = openBook(dir);
  if (n === undefined) for (const c of b.chapters) console.log(`${String(c.n).padStart(3)}  ${c.title}  (${c.blocks.length} paragraphs)`);
  else { const c = b.chapter(+n); if (!c) throw new Stop(`There is no chapter ${n}.`, 2); for (const x of c.blocks) console.log(`${x.id}  ${x.text.replace(/\s+/g, " ").trim()}`); }
  return 0;
}

/* ---------- start ---------- */
const args = process.argv.slice(2), take = (k) => { const i = args.indexOf(k); return i < 0 ? undefined : args.splice(i, 2)[1]; }, flag = (k) => { const i = args.indexOf(k); if (i < 0) return false; args.splice(i, 1); return true; };
const to = take("--to"), as = take("--as"), web = take("--web"), out = take("-o"), replace = flag("--replace"), noBrowser = flag("--no-browser"), [cmd, a, c] = args;
const JOBS = { open: () => open(a, out), text: () => text(a, c), plan: () => plan(a, c), build: () => build(a, c), check: () => check(a, !noBrowser), pack: () => pack(a, to, as, web, replace) };
try {
  if (!JOBS[cmd] || !a) throw new Stop("usage: node enhance.mjs open | text | plan | build | check | pack <book> … (see the top of this file)", 2);
  process.exitCode = await JOBS[cmd]();
} catch (e) { if (!(e instanceof Stop)) throw e; console.error(e.message); process.exitCode = e.code; }
