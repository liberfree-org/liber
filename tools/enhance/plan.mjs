#!/usr/bin/env node
// What can this book still be given? Lists every enhancement a Liber book can have, and says for each one whether the
// book has it, whether someone decided against it (and why), or whether nobody has decided yet.
//   node tools/enhance/plan.mjs <slug>…
// A decision against one goes in tools/<slug>/enhance.json: {"skip": {"map": "all of it happens in one house"}}.
// Exits 1 while anything is undecided, so nothing is left out by accident. RECIPES.md says how to make each one.
// Licence: MIT, The Liber contributors.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f, or) => (existsSync(join(ROOT, f)) ? JSON.parse(readFileSync(join(ROOT, f), "utf8")) : or);
/* Pages every book gets, or that come with a layer: not an enhancement of their own. */
const STANDARD = /^(rights|contents|dedication|notes|people|timeline|places|glossary|illustrations|end-.*|media-.*)\.html$/;

/** Each enhancement: its name, what to ask, and how much of it the book has. */
const ALL = [
  ["notes", "What would a modern reader stumble on?", (b) => b.count("notes")],
  ["people", "Who is who, and who is family?", (b) => b.count("people")],
  ["timeline", "What happens when?", (b) => b.count("timeline") || b.page("timeline.html")],
  ["glossary", "Which old, foreign, or technical words need a meaning?", (b) => b.count("glossary") || b.kind("wiki")],
  ["pictures", "Which public-domain pictures belong beside which passages?", (b) => b.count("plates")],
  ["facing", "Do the pictures or the map show on the page beside the text?", (b) => (b.book.layout === "facing" ? 1 : 0)],
  ["films", "Is there a public-domain film of it?", (b) => (b.data("plates").items || []).filter((i) => i.video).length],
  ["map", "Does it name five or more real places?", (b) => (b.data("places").places || []).length],
  ["today", "Can the reader switch the map to today's streets and satellite?", (b) => (b.data("places").today ? 1 : 0)],
  ["old-map", "Is there a period map to lay under the story?", (b) => (b.data("places").period ? 1 : 0)],
  ["audio", "Is there a complete solo LibriVox reading of this text?", (b) => { const n = Object.keys(b.data("audio").chapters || {}).length; return n && `${n} of ${b.book.chapters.filter((c) => c.kind !== "notes").length} chapters`; }],
  ["narrators", "Is there a second reader worth offering?", (b) => (b.data("audio").voices || []).length],
  ["music", "Does it name a tune that can be played?", (b) => b.kind("music")],
  ["sounds", "Is there a natural sound the page turns on?", (b) => b.kind("sound")],
  ["translation", "Was it written in another language, or is one worth adding?", (b) => b.kind("translation")],
  ["analysis", "Which moments repay a closer look?", (b) => b.count("analysis")],
  ["comparison", "Did the author revise it, or build it on another book?", (b) => b.layers.filter((l) => l.kind === "notes" && !["notes", "analysis", "money"].includes(l.id)).length],
  ["money", "Do sums of money matter to the story?", (b) => b.count("money")],
  ["page-color", "Does the story move between places with a color of their own?", (b) => b.kind("regions")],
  ["reference", "Would a page of its own help: family trees, a diagram, a cast by house?", (b) => (b.book.extras || []).filter((e) => !STANDARD.test(e.file)).length],
];

function look(slug) {
  const book = read(`books/${slug}/book.json`);
  if (!book) { console.log(`${slug}: no books/${slug}/book.json`); return 1; }
  const layers = book.layers || [];
  const data = (id) => { const l = layers.find((x) => x.id === id); return (l && read(`books/${slug}/${l.file}`)) || {}; };
  const b = { book, layers, data, count: (id) => (data(id).items || []).length,
    kind: (k) => layers.filter((l) => l.kind === k).length, page: (f) => ((book.extras || []).some((e) => e.file === f) ? 1 : 0) };
  const skip = read(`tools/${slug}/enhance.json`, {}).skip || {}, wrong = Object.keys(skip).filter((k) => !ALL.some(([id]) => id === k));
  const rows = ALL.map(([id, ask, has]) => {
    const n = has(b);
    if (n) return ["have", id, String(n)];
    return String(skip[id] || "").trim() ? ["skip", id, skip[id]] : ["TODO", id, ask];
  });
  const todo = rows.filter((r) => r[0] === "TODO").length;
  console.log(`${slug}: ${rows.filter((r) => r[0] === "have").length} made, ${rows.filter((r) => r[0] === "skip").length} left out with a reason, ${todo} undecided`);
  for (const [state, id, text] of rows) console.log(`  ${state}  ${id.padEnd(12)} ${text}`);
  if (wrong.length) console.log(`  enhance.json names something that is not on the list: ${wrong.join(", ")}`);
  return todo || wrong.length ? 1 : 0;
}

const slugs = process.argv.slice(2);
if (!slugs.length) { console.error("usage: node tools/enhance/plan.mjs <slug>…"); process.exit(2); }
process.exitCode = slugs.map(look).some(Boolean) ? 1 : 0;
