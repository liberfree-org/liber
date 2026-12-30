#!/usr/bin/env node
// Makes a Liber book out of a folder of an author's files: reads the folder, never writes to it, and builds the book in
// a new folder beside it. Run it again whenever files are added or changed. Node 18+, no packages, no network.
// Licence: MIT, The Liber contributors.
//
//   node folder.mjs start  <source folder> [--work <new folder>] [--link <address>]   remember the folder and list what is in it
//   node folder.mjs find   [folder …]                    the books started before, here or in these folders
//   node folder.mjs status <work>                        what was added, changed, or removed since the last build, and what to ask
//   node folder.mjs set    <work> "<file>" '<json>'      where a file goes: {"use":"picture","chapter":3,"at":"a phrase","caption":"…","credit":"…"}
//   node folder.mjs set    <work> details '<json>'       {"title":"…","authors":["…"],"rights":"all-rights-reserved", …}
//   node folder.mjs confirm <work> ["<file>" …]          the author agrees with where these files (or all of them) were put
//   node folder.mjs build  <work>                        build the book, its extras, and preview.html
//   node folder.mjs released <work>                      this edition has gone out: from now on paragraphs keep their IDs
//
// "use" is one of: text, cover, picture, video, clip, narration, material, skip. See references/folder.md.
// Exit codes: 0 fine, 1 something to fix, 2 wrong use.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { makeBook, readPrevious, packLiber, RIGHTS, slugify } from "./engine/write/lib/studio.mjs";
import { norm } from "./engine/write/lib/build.mjs";
import { Stop, json, openBook } from "./book.mjs";
import { extOf, facts, film, isJunk, keepIn, Missing, picture, readText, sound, typeOf } from "./files.mjs";
import { preview } from "./preview.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), PROJECT = "liber-project.json", INDEX = join(homedir(), ".liber", "books.json");
const USES = ["text", "cover", "picture", "video", "clip", "narration", "material", "skip"];
const words = (s) => (String(s || "").match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
const save = (f, d) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, typeof d === "string" ? d : JSON.stringify(d, null, 2) + "\n"); };
const real = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };
const inside = (a, b) => real(a) === real(b) || real(a).startsWith(real(b) + sep);
const clean = (f) => basename(f, extname(f)).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
const natural = new Intl.Collator("en", { numeric: true, sensitivity: "base" }).compare;
const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(", ")}${a.length > 2 ? "," : ""} and ${a.at(-1)}` : a[0] || "");
const mins = (s) => (s < 90 ? `${s} seconds` : `${Math.round(s / 60)} minutes`);

/* ---------- the source folder ---------- */

/** Every file, with what tells one version from another. Links and system files are passed over. */
function listing(src) {
  const out = new Map(), walk = (at) => {
    for (const e of readdirSync(join(src, at), { withFileTypes: true }).sort((a, b) => natural(a.name, b.name))) {
      if (isJunk(e.name) || e.isSymbolicLink()) continue;
      const f = at ? `${at}/${e.name}` : e.name;
      if (e.isDirectory() && !/\.(rtfd|pages|scriv)$/i.test(e.name)) walk(f);
      else { const s = statSync(join(src, f)); out.set(f, `${s.size}-${Math.round(s.mtimeMs)}`); }
    }
  };
  walk("");
  return out;
}
const print = (path) => (statSync(path).isDirectory() ? "" : createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 16));

function openProject(work) {
  if (!work || !existsSync(join(work, PROJECT))) throw new Stop(`${work || "(nothing)"} has no ${PROJECT}. Start a book with: folder.mjs start <source folder>`, 2);
  const p = json(join(work, PROJECT));
  if (!existsSync(p.source)) throw new Stop(`The source folder isn't there: ${p.source}${p.link ? ` (it came from ${p.link})` : ""}. If it moved, ask the author where it is, then change "source" in ${join(work, PROJECT)}.`);
  if (inside(work, p.source)) throw new Stop("The work folder is inside the source folder. Move it out: the source is only ever read.");
  return p;
}
const keep = (work, p) => save(join(work, PROJECT), p);

/* ---------- which file is what ---------- */

const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
const roman = (s) => { const v = { i: 1, v: 5, x: 10, l: 50, c: 100 }; let n = 0; for (let i = 0; i < s.length; i++) n += v[s[i]] < (v[s[i + 1]] || 0) ? -v[s[i]] : v[s[i]]; return n; };
/** The chapter number a name or a title gives: "Chapter 3", "ch03", "03 - The Storm", "Chapter Three", "IV.". */
function numberIn(s) {
  s = String(s).toLowerCase().replace(/_/g, " ");
  const m = s.match(/\b(?:chapter|chap|ch|part|section|track|episode)[\s.#-]*(\d{1,3}|[ivxlc]+|[a-z]+)\b/);
  if (m) { if (/^\d+$/.test(m[1])) return +m[1]; if (NUM[m[1]]) return NUM[m[1]]; if (/^[ivxlc]+$/.test(m[1])) return roman(m[1]); }
  const lead = s.match(/^\s*(\d{1,3})(?=[\s.)_-]|$)/); if (lead) return +lead[1];
  const alone = s.match(/^\s*([ivxlc]+)\s*[.:)]/); if (alone) return roman(alone[1]);
  return NUM[s.trim()] ?? null;
}
const chapterNumber = (f) => numberIn(clean(f)) ?? (f.split("/").slice(0, -1).reverse().map((d) => (/\bch(ap(ter)?)?[\s._-]*\d/i.test(d) ? numberIn(d) : null)).find((x) => x != null) ?? null);
const FRONT = [/\bcopyright\b|\brights\b/i, /\bdedicat/i, /\bepigraph/i, /\bforeword/i, /\bpreface/i, /\bintroduction|\bintro\b/i, /\bprolog/i], BACK = [/\bepilog/i, /\bafterword/i, /\backnowledg/i, /\bappendix/i, /\b(end)?notes?\b(?=.*end)|\bendnotes/i, /\bbibliograph|\bfurther reading|\breferences\b/i, /\babout the author|\bauthor bio|\bbio\b/i];
const APART = /\b(query|synops[ie]s|outline|to.?do|read.?me|proposal|contract|agreement|invoice|cover letter|blurb|marketing|submission|research|scratch|ideas|cut scenes?|deleted|character (notes|sheet)|captions?|credits?|instructions|feedback|comments?)\b/i;
const rank = (f) => { const n = clean(f), a = FRONT.findIndex((r) => r.test(n)), z = BACK.findIndex((r) => r.test(n)); return a >= 0 ? a : z >= 0 ? 100 + z : 50; };
const shingles = (t) => { const w = norm(t).split(" "), s = new Set(); for (let i = 0; i + 5 <= w.length; i += 1) s.add(w.slice(i, i + 5).join(" ")); return s; };
const alike = (a, b) => { if (!a.size || !b.size) return 0; const [s, l] = a.size < b.size ? [a, b] : [b, a]; let n = 0; for (const x of s) if (l.has(x)) n++; return n / s.size; };
const textOf = (m) => m.chapters.flatMap((c) => c.blocks.map((b) => b.text || "")).join("\n");

/** First guess at every file: what it is and, for words, whether it belongs in the book. ask = a question for the author. */
async function sort(p, files, work) {
  const src = p.source, out = new Map(), texts = [], pics = new Map(), used = new Set();
  for (const f of files.keys()) {
    const path = join(src, f), own = p.files[f], t = typeOf(path), e = { ...t, path, f, set: !!own, entry: own ? { ...own } : { use: "?" } };
    out.set(f, e);
    if (t.type === "picture") { pics.set(f, { path: f, full: path }); pics.set(basename(f), { path: f, full: path }); }
  }
  for (const e of out.values()) {
    if (e.entry.use === "skip" || e.entry.use === "material") continue;
    const made = join(work, "converted", `${e.f.replace(/[\\/]/g, "__")}.md`);
    if (e.type === "text" || e.entry.use === "text" || existsSync(made)) {
      try { e.model = existsSync(made) ? await readText(made, "md", { root: src, used, pictures: pics }) : await readText(e.path, e.ext, { root: src, used, pictures: pics }); e.mine = existsSync(made); }
      catch (err) { e.problem = /DRM/.test(err.message) ? "it is locked (DRM). Ask for the unlocked file from the author or publisher" : err.message.split("\n")[0]; continue; }
      e.words = words(textOf(e.model)); texts.push(e);
    } else if (e.type === "pointer") e.problem = e.ext === "icloud" ? "it hasn't been downloaded from iCloud yet" : "it is only a link to Google Docs. Download the document as Word (File › Download)";
    else if (e.type === "empty") e.problem = "it is empty";
    else if (e.type === "archive") e.problem = "it is a compressed file. Open it and put what is inside in the folder";
    else if (e.type === "unknown") { e.problem = /^liber$/.test(e.ext) ? "it is a finished Liber book" : `nothing here can tell what a .${e.ext || "(no ending)"} file is`; }
    else if (e.type === "material" && !e.set) e.entry = { use: "material" };
  }
  /* Two versions of the same words: take the newest for now, and ask. */
  for (const e of texts) { e.shingles = shingles(textOf(e.model)); e.when = statSync(e.path).mtimeMs; }
  for (const e of texts.filter((x) => !x.set)) {
    const name = `${clean(e.f)} ${dirname(e.f)}`, twin = texts.find((o) => o !== e && o.entry.use !== "skip" && !(o.dropped) && alike(e.shingles, o.shingles) >= (chapterNumber(e.f) != null && chapterNumber(o.f) != null && chapterNumber(e.f) !== chapterNumber(o.f) ? 0.95 : 0.6) && (o.set ? o.entry.use === "text" : o.when > e.when || (o.when === e.when && natural(o.f, e.f) > 0)));
    if (twin) { e.dropped = true; e.entry = { use: "skip", why: `another version of ${twin.f}`, ask: `“${e.f}” and “${twin.f}” hold much of the same text. I used “${twin.f}”, the newer one. Is that the right version?` }; }
    else if (APART.test(name) && rank(e.f) === 50) e.entry = { use: "material", why: "its name says it is about the book, not part of it", ask: `Is “${e.f}” part of the book? I left it out, because its name sounds like working notes.` };
    else if (e.words < 3) e.entry = { use: "skip", why: "it has no words", ask: `“${e.f}” has almost no words in it. Should it be in the book?` };
    else e.entry = { use: "text", ...(e.model.rough && !e.mine ? { why: "a PDF, turned back into paragraphs by guesswork: read it and fix it" } : {}) };
  }
  for (const f of used) if (out.has(f) && !out.get(f).set) out.get(f).entry = { use: "text", why: "shown inside the text", inline: true };
  /* The file's name says where it goes. If it doesn't, its own title may: "final2.doc" that starts "Chapter 7". */
  const head = (e) => { const c = e.model.chapters, t = c[0]?.title; return c.length > 1 && t !== "Opening" ? "" : t && t !== "Opening" ? t : e.model.meta.title || c[0]?.blocks[0]?.text.slice(0, 60) || ""; };
  const number = (e) => chapterNumber(e.f) ?? numberIn(head(e)), place = (e) => (rank(e.f) !== 50 || chapterNumber(e.f) != null ? rank(e.f) : rank(`${head(e).replace(/[/.]/g, " ")}.x`));
  const kept = texts.filter((e) => e.entry.use === "text").sort((a, b) => (a.entry.order ?? 1e6) - (b.entry.order ?? 1e6) || place(a) - place(b) || (number(a) ?? 999) - (number(b) ?? 999) || natural(a.f, b.f));
  return { all: out, texts: kept };
}

/* ---------- one book out of many files ---------- */

const CHAPTERISH = /^(chapter|part|book|dedication|epigraph|prologue|epilogue|foreword|preface|introduction|afterword|acknowledg|appendix|about the author|\d+\b|[ivxlc]+\.)/i;
function merge(p, texts) {
  const meta = {}, chapters = [], images = new Map(), warnings = [], many = texts.length > 1, titles = new Map(); let cover = null;
  for (const e of texts) if (e.model.meta.title) titles.set(e.model.meta.title, (titles.get(e.model.meta.title) || 0) + 1);
  for (const [i, e] of texts.entries()) {
    const m = e.model, names = new Map(), leave = new Set(e.entry.leave || []);
    for (const [n, im] of m.images || []) { const to = many ? n.replace(/^images\//, `images/f${i + 1}-`) : n; names.set(n, to); images.set(to, im); }
    let mine = m.chapters.map((c, k) => ({ ...c, n: k + 1, blocks: c.blocks.map((b) => (b.k === "fig" ? { ...b, src: names.get(b.src) || b.src } : b)) })).filter((c) => !leave.has(c.n));
    const real = mine.filter((c) => c.title && c.title !== "Opening"), as = e.entry.as || (many && (mine.length === 1 || (e.words < 15000 && real.filter((c) => CHAPTERISH.test(c.title)).length < 2)) ? "chapter" : "book");
    const shared = titles.get(m.meta.title) > 1;
    if (as === "chapter" && mine.length) {
      let title = mine.length === 1 && real.length ? real[0].title : !shared && m.meta.title && (mine.length > 1 || !real.length) ? m.meta.title : "";
      const blocks = mine.flatMap((c, k) => [...(mine.length > 1 && c.title && c.title !== "Opening" ? [{ k: "h2", html: c.title.replace(/&/g, "&amp;").replace(/</g, "&lt;"), text: c.title }] : []), ...c.blocks]);
      const first = blocks[0];
      if (first && (first.k === "p" || first.k === "h2") && first.text && first.text.length < 70 && (!title || norm(first.text) === norm(title)) && (CHAPTERISH.test(first.text) || norm(first.text) === norm(title))) { title = first.text; blocks.shift(); }
      if (!title || /^(untitled|document\d*|microsoft word)/i.test(title)) title = clean(e.f).replace(/^\d+\s*[.)]?\s*(?=\D)/, "").replace(/^./, (c) => c.toUpperCase()) || `Chapter ${chapters.length + 1}`;
      mine = [{ title, blocks }];
    }
    e.as = as; e.from = chapters.length + 1; chapters.push(...mine.map((c) => ({ title: c.title === "Opening" && m.meta.title && !shared ? m.meta.title : c.title, blocks: c.blocks, file: e.f }))); e.to = chapters.length;
    for (const w of m.warnings || []) warnings.push(many ? `${e.f}: ${w}` : w);
    cover ||= m.cover || null;
    for (const k of ["subtitle", "authors", "language", "description", "publisher", "published"]) if (m.meta[k]?.length && !meta[k]) meta[k] = m.meta[k];
    if (m.meta.title && (as === "book" || shared) && !meta.title) meta.title = m.meta.title;
  }
  return { model: { meta: { ...meta, ...p.details }, chapters, images, warnings }, cover, found: meta };
}

/* ---------- where a picture, a film, or a recording goes ---------- */

const PLAIN = new Set("the and for with from img image photo picture pic final copy version edit edited scan draft new old audio video film clip sound music recording track chapter chap part untitled dsc dscn screenshot screen shot memo voice jpeg".split(" "));
const wordsIn = (f) => [...new Set(norm(clean(f)).replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 3 && !PLAIN.has(w)))];
const stem = (w) => w.replace(/(ies|es|s|ing|ed)$/, "");
/** The paragraph a file's name points to: every word of the name in one paragraph, or its one rare word. */
function moment(b, f, only) {
  /* Best of all, the name quotes the text: "caught toto by the ear". */
  const said = norm(clean(f)).replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean);
  for (let n = said.length; n >= 3; n--) for (let i = 0; i + n <= said.length; i++) {
    const part = said.slice(i, i + n); if (!part.some((w) => w.length > 3 && !PLAIN.has(w))) continue;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${part.join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}])`, "iu"), hits = b.chapters.filter((c) => !only || c.n === only).flatMap((c) => c.blocks.filter((x) => x.tag === "p" && re.test(x.text)).map((x) => [c, x]));
    if (hits.length === 1) { const [c, x] = hits[0], q = x.text.match(re)[0]; return { chapter: c.n, at: c.blocks.reduce((k, y) => k + y.text.split(q).length - 1, 0) === 1 ? q : x.id }; }
  }
  const want = wordsIn(f).map(stem).filter((w) => w.length > 2); if (!want.length) return null;
  const re = want.map((w) => new RegExp(`(?<![\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu")), all = b.chapters.filter((c) => !only || c.n === only).flatMap((c) => c.blocks.filter((x) => x.tag === "p").map((x) => ({ c, x, hit: re.map((r) => r.test(x.text)) })));
  const often = re.map((_, i) => all.filter((a) => a.hit[i]).length), scored = all.map((a) => ({ ...a, score: a.hit.reduce((s, h, i) => s + (h ? 1 / often[i] : 0), 0), n: a.hit.filter(Boolean).length })).filter((a) => a.n).sort((p, q) => q.n - p.n || q.score - p.score);
  const top = scored[0]; if (!top || (top.n < want.length && (top.n < want.length / 2 || top.score < 0.3)) || (want.length === 1 && often[0] > 6 && !only)) return null;
  const at = phrase(top.c, top.x, re[top.hit.reduce((best, h, i) => (h && (best < 0 || often[i] < often[best]) ? i : best), -1)]); return at ? { chapter: top.c.n, at } : null;
}
/** A few words of a paragraph that its chapter holds only once, so a later edit of the text elsewhere can't move them. */
function phrase(c, x, re) {
  const run = x.text.split(/\s+/).filter(Boolean), at = Math.max(0, run.findIndex((w) => re.test(w)) - 2);
  for (let n = 5; n <= 14; n++) { const from = Math.max(0, Math.min(at, run.length - n)), s = run.slice(from, from + n).join(" ").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""); if (s && c.blocks.reduce((k, y) => k + y.text.split(s).length - 1, 0) === 1) return s; }
  return x.id;
}
/** The chapter a number in a file's name means: the text file with that number, a title that says it, or the count. */
function byNumber(b, n, texts) {
  if (n == null) return null;
  const t = texts.find((e) => chapterNumber(e.f) === n && e.from === e.to) || null; if (t) return t.from;
  const c = b.chapters.find((x) => numberIn(x.title) === n); if (c) return c.n;
  return b.chapters.some((x) => numberIn(x.title) != null) ? null : b.chapter(n) ? n : null;
}
const speech = (c) => words(c.blocks.map((x) => x.text).join(" "));
const PACE = [85, 235];   // words a minute, from a slow reading to a fast one

function placeAll(p, b, all, texts) {
  const wide = (e) => { e.facts ||= facts(e.path, e.type); return e.facts; }, free = [...all.values()].filter((e) => !e.set && !e.problem && e.entry.use === "?"), title = (n) => b.chapter(n)?.title || `chapter ${n}`;
  const covers = free.filter((e) => e.type === "picture" && /\b(front )?cover\b/i.test(clean(e.f)));
  if (![...all.values()].some((e) => e.entry.use === "cover")) for (const [i, e] of covers.sort((x, y) => (wide(y).height || 0) - (wide(x).height || 0)).entries()) {
    e.entry = i ? { use: "skip", why: "a second cover", ask: `There are two covers. I used “${covers[0].f}”. Should it be “${e.f}”?` } : { use: "cover" };
  }
  for (const e of free.filter((x) => x.entry.use === "?" && (x.type === "picture" || x.type === "video"))) {
    const n = byNumber(b, chapterNumber(e.f), texts), m = moment(b, e.f, n) || (n ? null : moment(b, e.f)), use = e.type;
    if (m) e.entry = { use, ...m, check: true };
    else if (n) e.entry = { use, chapter: n, ask: `Which moment in “${title(n)}” does “${e.f}” show? It is at the start of the chapter for now.` };
    else e.entry = { use: "?", lost: true };
  }
  /* Recordings: someone reading a chapter, or something to play at one moment. The length tells them apart. */
  const taken = new Set([...all.values()].filter((e) => e.set && e.entry.use === "narration").flatMap((e) => [e.entry.chapter].flat())), paced = (e, n) => { const w = speech(b.chapter(n)), s = wide(e).seconds; return s && w / (s / 60) >= PACE[0] && w / (s / 60) <= PACE[1]; };
  const sounds = free.filter((x) => x.entry.use === "?" && x.type === "audio");
  for (const e of sounds) {
    const said = norm(clean(e.f)), n = byNumber(b, chapterNumber(e.f), texts) ?? b.chapters.find((c) => norm(c.title).length > 3 && said.includes(norm(c.title)))?.n, s = wide(e).seconds;
    if (n && !taken.has(n) && (s == null || paced(e, n))) { e.entry = { use: "narration", chapter: n }; taken.add(n); continue; }
    if (n && s && speech(b.chapter(n)) / (s / 60) > PACE[1]) { const m = moment(b, e.f, n); e.entry = m ? { use: "clip", ...m, check: true } : { use: "?", ask: `“${e.f}” (${mins(s)}) is too short to be all of “${title(n)}” read aloud. What is it, and where should it play?` }; continue; }
    if (n) { e.entry = { use: "?", ask: taken.has(n) ? `There is more than one recording of “${title(n)}”. Which one should readers hear: “${e.f}”?` : `“${e.f}” (${mins(s)}) is much longer than “${title(n)}” would take to read. What is it?` }; continue; }
    const whole = b.chapters.reduce((k, c) => k + speech(c), 0) / ((s || 1e9) / 60);
    if (s > 60 && !taken.size && b.chapters.length > 1 && whole >= PACE[0] && whole <= PACE[1]) { e.entry = { use: "narration", chapter: b.chapters.map((c) => c.n), ask: `“${e.f}” is about as long as the whole book read aloud, so I used it as the narration. Is that right?` }; b.chapters.forEach((c) => taken.add(c.n)); continue; }
    const m = moment(b, e.f);
    e.entry = m ? { use: "clip", ...m, check: true } : { use: "?", ask: `What is “${e.f}”${s ? ` (${mins(s)})` : ""}: someone reading a chapter, or a sound or music for one moment? Which one?` };
  }
}

/* ---------- when the text changes ---------- */

/** Moves the extras along with the words: chapter numbers, and the paragraph IDs of translations. */
function follow(work, p, old, now) {
  const say = [], ids = new Map(), moved = new Map(), pool = new Map();
  for (const c of now.chapters) for (const x of c.blocks) { const k = norm(x.text); if (k) (pool.get(k) || pool.set(k, []).get(k)).push({ id: x.id, n: c.n }); }
  for (const c of old.chapters) {
    const votes = new Map();
    for (const x of c.blocks) { const hit = pool.get(norm(x.text))?.shift(); if (hit) { ids.set(x.id, hit.id); votes.set(hit.n, (votes.get(hit.n) || 0) + 1); } }
    const best = [...votes].sort((a, z) => z[1] - a[1])[0]?.[0] ?? now.chapters.find((x) => norm(x.title) === norm(c.title))?.n;
    if (best) { moved.set(c.n, best); ids.set(`c${String(c.n).padStart(3, "0")}-h`, `c${String(best).padStart(3, "0")}-h`); } else say.push(`Chapter ${c.n}, “${c.title}”, is gone from the text`);
  }
  const holds = (n, s) => now.chapter(n)?.blocks.some((x) => x.text.includes(s) || x.text.includes(String(s).replace(/'/g, "’")));
  const spot = (n, at) => { if (/^c\d{3}-(p\d+|h)$/.test(at || "")) { const id = ids.get(at) || at; return [moved.get(n) ?? n, id]; }
    const to = moved.get(n) ?? n; if (at == null || holds(to, at)) return [to, at]; const else_ = now.chapters.filter((c) => holds(c.n, at)); return [else_.length === 1 ? else_[0].n : to, at]; };
  for (const e of Object.values(p.files)) if (e.chapter != null) { if (Array.isArray(e.chapter)) e.chapter = e.chapter.map((n) => moved.get(n) ?? n); else { const [n, at] = spot(e.chapter, e.at); e.chapter = n; if (at != null) e.at = at; } }
  const dir = join(work, "extras"), AT = { notes: ["notes", 0], analysis: ["notes", 0], pictures: ["pictures", 0], clips: ["clips", 0], timeline: ["events", 1] };
  for (const f of existsSync(dir) ? readdirSync(dir).filter((x) => x.endsWith(".json") && x !== "from-folder.json") : []) {
    const id = f.replace(/\.json$/, ""), d = json(join(dir, f)), before = JSON.stringify(d), fix = (rows, i) => { for (const r of rows || []) if (Array.isArray(r)) [r[i], r[i + 1]] = spot(r[i], r[i + 1]); };
    if (AT[id]) fix(d[AT[id][0]], AT[id][1]);
    if (id === "places") for (const k of ["scenes", "routes", "mentions"]) fix(d[k], 0);
    if (id === "narration") for (const r of d.chapters || []) r[0] = Array.isArray(r[0]) ? r[0].map((n) => moved.get(n) ?? n) : moved.get(r[0]) ?? r[0];
    if (id.startsWith("translation-")) { const t = {}, lost = []; for (const [k, v] of Object.entries(d.text || {})) if (ids.has(k)) t[ids.get(k)] = v; else lost.push(v); d.text = t; if (lost.length) { (d.unplaced ||= []).push(...lost); say.push(`${d.title}: ${lost.length} paragraphs changed and need translating again (the old ones are under "unplaced")`); } }
    if (JSON.stringify(d) !== before) save(join(dir, f), d);
  }
  return say;
}

/* ---------- commands ---------- */

function start(source, work, link) {
  if (!source || !existsSync(source) || !statSync(source).isDirectory()) throw new Stop(`${source || "(nothing)"} is not a folder.`, 2);
  source = resolve(source);
  work = resolve(work || join(dirname(source), `${basename(source)} (Liber book)`));
  if (inside(work, source)) throw new Stop("The new folder can't be inside the source folder: the source is only ever read. Name one beside it with --work.", 2);
  if (inside(source, work)) throw new Stop("The source folder is inside the work folder. Name another folder with --work.", 2);
  if (existsSync(join(work, PROJECT))) { const p = json(join(work, PROJECT)); if (resolve(p.source) !== source) throw new Stop(`${work} already belongs to another source: ${p.source}. Name another folder with --work.`, 2); console.log(`Already started. Work folder: ${work}`); return status(work); }
  if (existsSync(work) && readdirSync(work).length) throw new Stop(`${work} is not empty. Name another folder with --work.`, 2);
  mkdirSync(join(work, "extras"), { recursive: true });
  keep(work, { "liber-project": "0.1", about: "Made by the enhanced-book skill. It remembers which folder the book comes from, and where each file goes.", source, ...(link ? { link } : {}), details: {}, files: {}, released: false, seen: {} });
  remember(work, source);
  console.log(`Source (read only): ${source}\nWork folder: ${work}`);
  return status(work);
}
/** A list in the home folder, for the next conversation. It is only a convenience: find also looks for the project files. */
function remember(work, source, title) {
  try { const all = existsSync(INDEX) ? JSON.parse(readFileSync(INDEX, "utf8")) : { books: [] }; all.books = [{ work: resolve(work), source, title: title || basename(source), used: new Date().toISOString().slice(0, 10) }, ...all.books.filter((b) => b.work !== resolve(work))]; save(INDEX, all); } catch { /* no home folder to write in */ }
}
function find(places) {
  const got = new Map();
  try { for (const b of JSON.parse(readFileSync(INDEX, "utf8")).books) if (existsSync(join(b.work, PROJECT))) got.set(b.work, b); } catch { /* none yet */ }
  const walk = (d, deep) => { let all; try { all = readdirSync(d, { withFileTypes: true }); } catch { return; }
    if (all.some((e) => e.name === PROJECT)) { const p = json(join(d, PROJECT)); got.set(resolve(d), { work: resolve(d), source: p.source, title: p.details.title || p.title || basename(p.source), used: p.built || "" }); return; }
    if (deep) for (const e of all) if (e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules") walk(join(d, e.name), deep - 1); };
  for (const p of places) walk(p, 4);
  if (!got.size) console.log("No book has been started here."); else for (const b of got.values()) console.log(`${b.title}\n  source: ${b.source}${existsSync(b.source) ? "" : "  (not there now)"}\n  work:   ${b.work}${b.used ? `\n  last:   ${b.used}` : ""}`);
  return 0;
}

function changes(p, files) {
  const news = [], changed = [], gone = Object.keys(p.seen).filter((f) => !files.has(f));
  for (const [f, stamp] of files) { const was = p.seen[f]; if (!was) news.push(f); else if (was.stamp !== stamp && was.print !== print(join(p.source, f))) changed.push(f); }
  return { news, changed, gone };
}
function status(work) {
  const p = openProject(work), files = listing(p.source), c = changes(p, files), kinds = {};
  for (const f of files.keys()) { const t = typeOf(join(p.source, f)).type; (kinds[t] ||= []).push(f); }
  if (!files.size) console.log("The folder is empty.");
  for (const [t, fs] of Object.entries(kinds)) console.log(`${t}: ${fs.length}\n${fs.slice(0, 60).map((f) => `  ${f}`).join("\n")}${fs.length > 60 ? `\n  … and ${fs.length - 60} more` : ""}`);
  if (Object.keys(p.seen).length) console.log(c.news.length + c.changed.length + c.gone.length ? `Since the last build: ${[c.news.length && `new: ${c.news.join(", ")}`, c.changed.length && `changed: ${c.changed.join(", ")}`, c.gone.length && `removed: ${c.gone.join(", ")}`].filter(Boolean).join("; ")}` : "Nothing has changed since the last build.");
  if (p.questions?.length) console.log(`Still to ask:\n${p.questions.map((q, i) => `  ${i + 1}. ${q}`).join("\n")}`);
  return 0;
}

function set(work, what, given) {
  const p = openProject(work); let d;
  try { d = JSON.parse(given); } catch { throw new Stop("set needs JSON, such as '{\"use\":\"skip\"}'", 2); }
  if (what === "details") {
    if (d.rights && !RIGHTS[d.rights]) throw new Stop(`rights is one of: ${Object.keys(RIGHTS).join(", ")}`, 2);
    if (d.authors && !Array.isArray(d.authors)) d.authors = [d.authors];
    p.details = Object.fromEntries(Object.entries({ ...p.details, ...d }).filter(([, v]) => v !== null));
  } else {
    if (!listing(p.source).has(what)) throw new Stop(`“${what}” is not in the source folder. Use the name exactly as status shows it.`, 2);
    if (d.use && !USES.includes(d.use)) throw new Stop(`use is one of: ${USES.join(", ")}`, 2);
    const e = Object.fromEntries(Object.entries({ ...p.files[what], ...d }).filter(([, v]) => v !== null));
    if (!e.use) throw new Stop(`say what “${what}” is for: "use" is one of ${USES.join(", ")}`, 2);
    if (["picture", "video", "clip", "narration"].includes(e.use) && e.chapter == null) throw new Stop(`say which chapter “${what}” goes in: {"use":"${e.use}","chapter":3}`, 2);
    p.files[what] = e;
  }
  keep(work, p); console.log(`Saved. Build again to see it.`); return 0;
}

/** The author said yes to where the tool put things. */
function confirm(work, only) {
  const p = openProject(work), all = Object.entries(p.guesses || {}).filter(([f]) => !only.length || only.includes(f)), wrong = only.filter((f) => !p.guesses?.[f]);
  if (wrong.length) throw new Stop(`There is no guess to confirm for ${wrong.map((f) => `“${f}”`).join(", ")}.`, 2);
  for (const [f, e] of all) { p.files[f] = e; delete p.guesses[f]; }
  keep(work, p); console.log(`Settled: ${all.map(([f]) => f).join(", ") || "nothing to settle"}.`); return 0;
}

async function build(work) {
  work = resolve(work || ""); const p = openProject(work), before = listing(p.source), delta = changes(p, before), first = !Object.keys(p.seen).length, ask = [], tell = [], bad = [];
  keepIn(join(work, "media", "converted"));
  for (const f of Object.keys(p.files)) if (!before.has(f)) delete p.files[f];
  const { all, texts } = await sort(p, before, work);
  const problems = [...all.values()].filter((e) => e.problem);
  if (!texts.length) { console.log(problems.map((e) => `Couldn't use “${e.f}”: ${e.problem}.`).join("\n")); throw new Stop("There is no text to make a book from yet. Ask the author for the manuscript: Word, EPUB, HTML, Markdown, or nearly any other text file."); }
  const { model, cover: inner, found } = merge(p, texts), D = p.details;

  /* What the book needs to know. */
  if (!D.rights) ask.push("Who holds the rights to the words, the pictures, and the recordings: are they all yours, licensed to you for this, or in the public domain?");
  if (!D.title) ask.push(found.title ? `Is the title “${found.title}”?` : "What is the book called?");
  if (!D.authors) ask.push(found.authors?.length ? `Is the author’s name “${list(found.authors)}”, as readers should see it?` : "What author’s name should be on it?");
  const before3 = ask.length;   // files that could not be read are asked about right after these
  model.meta.title ||= clean(p.source);

  /* The words. */
  const at = join(work, "book"), old = existsSync(at) ? readdirSync(at).map((d) => join(at, d)).find((d) => existsSync(join(d, "book.json"))) : null, slug = p.released && p.slug ? p.slug : slugify(model.meta.title), was = old ? openBook(old) : null;
  let prev = null;
  if (p.released && old) { const files = new Map(); for (const f of ["book.json", ...was.book.chapters.map((c) => c.file)]) files.set(f, readFileSync(join(old, f))); prev = await readPrevious(await packLiber(files)); }
  /* The cover: the author's file, or the one inside an EPUB. */
  const coverFile = [...all.values()].find((e) => e.entry.use === "cover") || [...all.values()].find((e) => !e.set && !e.problem && e.type === "picture" && e.entry.use === "?" && /\bcover\b/i.test(clean(e.f)));
  let cover = inner;
  if (coverFile) { try { const q = picture(coverFile.path), z = facts(coverFile.path, "picture"); cover = { bytes: q.bytes, type: q.ext === "png" ? "image/png" : "image/jpeg" }; if (z.width && (z.width < 600 || z.height < 900 || z.width >= z.height)) ask.push(`The cover “${coverFile.f}” is ${z.width} by ${z.height} pixels. Stores want it upright, at least 600 by 900. Is there a bigger one?`); } catch (e) { coverFile.problem = e.message; problems.push(coverFile); } }
  const made = await makeBook(model, { styleCss: readFileSync(join(HERE, "engine/write/book/style.css"), "utf8"), readerJs: readFileSync(join(HERE, "engine/read/liber.js"), "utf8"), cover, prev, slug });
  const look = join(work, "look.css"); if (existsSync(look)) made.files.set("style.css", `${made.files.get("style.css")}\n/* This book's own look */\n${readFileSync(look, "utf8")}`);
  const fresh = join(work, ".building"); rmSync(fresh, { recursive: true, force: true });
  for (const [f, d] of made.files) { mkdirSync(dirname(join(fresh, f)), { recursive: true }); writeFileSync(join(fresh, f), d); }
  if (was) { tell.push(...follow(work, p, was, openBook(fresh))); for (const e of all.values()) if (e.set) e.entry = { ...p.files[e.f] }; }
  const dir = join(at, slug); if (old) rmSync(old, { recursive: true, force: true }); mkdirSync(at, { recursive: true }); renameSync(fresh, dir);
  const b = openBook(dir); p.slug = slug;

  /* Pictures, films, and recordings. */
  placeAll(p, b, all, texts);
  const media = join(work, "media"), rows = { pictures: [], clips: [], chapters: [] }, D2 = { name: D.authors ? list(D.authors) : found.authors?.length ? list(found.authors) : "the author" }, names = new Set(), noCredit = [], noCaption = [], checkThese = [];
  const put = (e, ext, bytes) => { let n = slugify(clean(e.f)); while (names.has(n)) n += "-b"; names.add(n); mkdirSync(media, { recursive: true }); writeFileSync(join(media, `${n}.${ext}`), bytes); return [`../media/${n}.${ext}`, n]; };
  const fits = (e) => { const c = b.chapter(e.entry.chapter); if (!c) { ask.push(`“${e.f}” was for chapter ${e.entry.chapter}, which isn't there. Where does it go?`); return false; }
    if (e.entry.at && !c.blocks.some((x) => x.id === e.entry.at || x.text.includes(e.entry.at))) {   // capitals and curly quotes don't matter
      const re = new RegExp(e.entry.at.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]").replace(/["“”]/g, "[\"“”]")).join("\\s+"), "i"), m = c.blocks.map((x) => x.text.match(re)?.[0]).filter(Boolean); if (m.length === 1) e.entry.at = m[0]; }
    if (e.entry.at && !c.blocks.some((x) => x.id === e.entry.at)) { const k = c.blocks.reduce((n, x) => n + x.text.split(e.entry.at).length - 1 || n, 0); const k2 = c.blocks.reduce((n, x) => n + x.text.split(e.entry.at.replace(/'/g, "’")).length - 1, 0); if (k !== 1 && k2 !== 1) { ask.push(`“${e.f}” sat beside “${e.entry.at}” in “${c.title}”, and ${k ? "those words are there more than once" : "those words are gone"}. Where should it go?`); e.entry.at = null; } } return true; };
  for (const e of all.values()) {
    const x = e.entry; if (e.problem || x.inline || !["picture", "video", "clip", "narration"].includes(x.use)) continue;
    try {
      const name = clean(e.f).replace(/^\d+\s*[.)]?\s*(?=\D)/, "").replace(/\bch(ap(ter)?)?\s*\d+\s*/i, "").replace(/^./, (c) => c.toUpperCase()) || clean(e.f);
      if (x.use === "narration") { const q = sound(e.path, true); if ([x.chapter].flat().every((n) => b.chapter(n))) rows.chapters.push([x.chapter, put(e, q.ext, q.bytes)[0]]); else ask.push(`“${e.f}” reads a chapter that isn't there. Which one is it?`); continue; }
      if (!fits(e)) continue;
      if (x.check) checkThese.push(`“${e.f}” beside “${x.at}” in “${b.chapter(x.chapter).title}”`);
      if (x.use === "clip") { const q = sound(e.path); rows.clips.push([x.chapter, x.at ?? null, put(e, q.ext, q.bytes)[0], x.caption || name, x.credit || ""]); continue; }
      const caption = x.caption || name, credit = x.credit || D.pictureCredit || `Supplied by ${D2.name}.`;
      if (!x.caption) noCaption.push(e.f); if (!x.credit && !D.pictureCredit) noCredit.push(e.f);
      if (x.use === "video") { const q = film(e.path), [to, n] = put(e, q.ext, q.bytes); writeFileSync(join(media, `${n}.jpg`), q.still); rows.pictures.push([x.chapter, x.at ?? null, to, caption, credit]); }
      else { const q = picture(e.path); rows.pictures.push([x.chapter, x.at ?? null, put(e, q.ext, q.bytes)[0], caption, credit]); }
    } catch (err) { if (!(err instanceof Missing)) throw err; e.problem = err.message; problems.push(e); }
  }
  if (checkThese.length) ask.push(`I placed these by their names. Are they in the right spots? ${checkThese.join("; ")}`);
  if (noCredit.length) ask.push(`Who made ${noCredit.length > 1 ? "these pictures and films" : "this"}, and when: ${list(noCredit.slice(0, 8).map((f) => `“${f}”`))}${noCredit.length > 8 ? ` and ${noCredit.length - 8} more` : ""}?`);
  if (rows.chapters.length && !D.reader) ask.push("Who is reading in the recordings?");
  if (rows.chapters.length && rows.chapters.flatMap((r) => r[0]).length < b.chapters.length) tell.push(`The recordings cover ${rows.chapters.flatMap((r) => r[0]).length} of ${b.chapters.length} chapters. The reader's device reads the rest`);
  p.guesses = Object.fromEntries([...all.values()].filter((e) => !e.set && e.entry.check).map((e) => { const { check, ...x } = e.entry; return [e.f, x]; }));
  const lost = [...all.values()].filter((e) => e.entry.lost && !e.problem);
  if (lost.length) ask.push(`Where ${lost.length > 1 ? "do these go" : "does this go"}: which chapter, beside which moment? ${lost.map((e) => `“${e.f}”`).join(", ")}`);
  for (const e of all.values()) if (e.entry.ask) ask.push(e.entry.ask);
  const unread = [...new Set(problems)]; for (const e of unread.reverse()) ask.splice(before3, 0, `I couldn't use “${e.f}”: ${e.problem}. Is there another version, or can I leave it out?`);
  const licence = D.rights || "all-rights-reserved", extras = join(work, "extras"), ours = {};
  if (rows.pictures.length) ours.pictures = { by: D.pictureCredit || `Supplied by ${D2.name}.`, ai: false, licence, pictures: rows.pictures };
  if (rows.clips.length) ours.clips = { by: `Supplied by ${D2.name}.`, ai: false, licence, clips: rows.clips };
  if (rows.chapters.length) ours.narration = { reader: D.reader || D2.name, licence, source: "", chapters: rows.chapters };
  save(join(extras, "from-folder.json"), ours);
  if (Object.keys(ours).length || readdirSync(extras).some((f) => f.endsWith(".json") && !["from-folder.json", "settings.json"].includes(f))) {
    const add = (from) => spawnSync(process.execPath, [join(HERE, "enhance.mjs"), "build", dir, from], { encoding: "utf8", maxBuffer: 1 << 26 }), r = add(extras);
    if (!r.status) tell.push(`Extras: ${r.stdout.trim()}`);
    else {
      /* Something Claude wrote doesn't fit the text any more. The author's own pictures and recordings still go in. */
      const own = join(work, ".extras"); save(join(own, "from-folder.json"), ours); const again = Object.keys(ours).length ? add(own) : r; rmSync(own, { recursive: true, force: true });
      bad.push(`${again.status ? "No extras were added" : "Only the author's own pictures, films, and recordings were added"}. ${r.stderr.trim()}`);
    }
  }

  /* The promise: the source is as it was. */
  const after = listing(p.source); for (const [f, s] of before) if (after.get(f) !== s) bad.push(`“${f}” changed in the source folder while the book was being built. If that was the author, build again`);

  p.seen = Object.fromEntries([...before].map(([f, stamp]) => [f, { stamp, print: p.seen[f]?.stamp === stamp ? p.seen[f].print : print(join(p.source, f)) }]));
  p.built = new Date().toISOString().slice(0, 10); p.title = made.manifest.title; p.questions = ask;
  keep(work, p); remember(work, p.source, p.title);
  const show = preview(dir, join(work, "preview.html"));

  /* The report. */
  console.log(`${made.manifest.title}, by ${list(made.manifest.authors.map((a) => a.name))}: ${made.report.chapters} chapters, ${made.report.words} words.\nBook: ${dir}\nPreview: ${show.file} (${(show.size / 1e6).toFixed(1)} MB)`);
  if (show.left.length) console.log(`  In the book but too big for the preview: ${list(show.left)}`);
  if (!first) console.log(`Since last time: ${[delta.news.length && `new: ${delta.news.join(", ")}`, delta.changed.length && `changed: ${delta.changed.join(", ")}`, delta.gone.length && `removed: ${delta.gone.join(", ")}`].filter(Boolean).join("; ") || "no files changed"}`);
  console.log("Chapters:"); for (const c of b.chapters) console.log(`  ${c.n}. ${c.title}  (${speech(c)} words, from ${model.chapters.filter((x) => x.blocks.length || x.title)[c.n - 1].file})`);
  console.log("Files:"); for (const e of all.values()) { const x = e.entry, where = x.chapter ? ` → chapter ${[x.chapter].flat().join(", ")}${x.at ? `, beside “${x.at}”` : ""}` : e.from ? ` → chapter${e.to > e.from ? `s ${e.from} to ${e.to}` : ` ${e.from}`}` : ""; console.log(`  ${(e.problem ? "NOT READ" : x.use === "?" ? "ASK" : x.inline ? "in text" : x.use).padEnd(9)} ${e.f}${where}${e.problem ? `: ${e.problem}` : x.why ? ` (${x.why})` : ""}`); }
  for (const t of tell) console.log(t.endsWith(".") ? t : `${t}.`);
  for (const w of made.report.warnings.slice(0, 12)) console.log(`Note: ${w}`);
  const fails = made.check.results.filter((r) => r.level === "fail"); for (const r of fails) bad.push(`libercheck: ${r.message} ${r.fix || ""}`);
  if (ask.length) console.log(`Questions for the author:\n${ask.map((q, i) => `  ${i + 1}. ${q}`).join("\n")}`); else console.log("No open questions.");
  for (const x of bad) console.log(`FIX  ${x}`);
  return bad.length ? 1 : 0;
}

/* ---------- start ---------- */
const args = process.argv.slice(2), take = (k) => { const i = args.indexOf(k); return i < 0 ? undefined : args.splice(i, 2)[1]; }, work = take("--work"), link = take("--link"), [cmd, a, c, d] = args;
const JOBS = { start: () => start(a, work, link), find: () => find(args.slice(1)), status: () => status(a), set: () => set(a, c, d), confirm: () => confirm(a, args.slice(2)), released: () => { const p = openProject(a); p.released = true; keep(a, p); console.log("Noted. Later builds keep this edition's paragraph IDs, so links people share still work."); return 0; }, build: () => build(a) };
try { if (!JOBS[cmd]) throw new Stop("usage: node folder.mjs start | find | status | set | confirm | build | released … (see the top of this file)", 2); process.exitCode = await JOBS[cmd](); }
catch (e) { if (!(e instanceof Stop)) throw e; console.error(e.message); process.exitCode = e.code; }
