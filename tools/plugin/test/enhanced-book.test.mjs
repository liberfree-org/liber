// Tests for the enhanced-book skill (plugins/liber/skills/enhanced-book): extras never change the text, a wrong
// phrase stops the build, a broken book is caught, and every way of publishing makes a file that opens.
// Run: node --test tools/plugin/test/*.test.mjs   Licence: MIT, The Liber contributors.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readZip } from "../../libercheck/zip.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const SKILL = join(REPO, "plugins/liber/skills/enhanced-book");
const tmp = mkdtempSync(join(tmpdir(), "liber-enhanced-"));
const run = (...args) => { const r = spawnSync(process.execPath, [join(SKILL, "scripts/enhance.mjs"), ...args], { encoding: "utf8" }); return { code: r.status, out: r.stdout + r.stderr }; };
const chapters = (dir) => readdirSync(dir).filter((f) => /^ch-\d+\.html$/.test(f)).sort().map((f) => readFileSync(join(dir, f), "utf8"));
const manifest = (dir) => JSON.parse(readFileSync(join(dir, "book.json"), "utf8"));

// The Studio sample has the author's own footnotes, so ours must not replace them.
execFileSync(process.execPath, [join(SKILL, "scripts/epub2liber.mjs"), join(REPO, "books/write/samples/the-lamp-room.md"), "-o", join(tmp, "work"), "--json"], { stdio: "pipe" });
const BOOK = join(tmp, "work/the-lamp-room"), BEFORE = chapters(BOOK), SRC = join(tmp, "src");
mkdirSync(SRC);
const source = (name, data, dir = SRC) => writeFileSync(join(dir, name), JSON.stringify(data));
const lines = Object.fromEntries([...BEFORE[2].matchAll(/ id="(c003-[a-z0-9]+)"/g)].map((m) => [m[1], "Texto de prueba."]));
source("settings.json", { fiction: true, skip: { analysis: "Too short for closer looks.", pictures: "The sample has none." } });
source("notes.json", { notes: [[1, "climbed the hundred and four steps", "Lighthouses are tall so that the light carries over the curve of the sea."]] });
source("people.json", { people: [{ id: "mara", name: "Mara", about: "The keeper of the light on Gull Rock." }] });
source("timeline.json", { events: [["Night", 1, "At midnight she climbed", "Mara finds a letter."], ["Spring", 3, null, "A boat comes."]] });
source("glossary.json", { words: [["wick", ["wicks"], "The cord that burns in an oil lamp."]] });
source("places.json", { places: [{ id: "rock", name: "Gull Rock", lat: 54.5, lon: -5.4, about: "An island with a lighthouse.", fictional: true }], scenes: [[1, null, "rock"]] });
source("translation-es.json", { lang: "es", title: "En español", badge: "Español", text: lines });

test("SKILL.md is well formed and names only files that exist", () => {
  const skill = readFileSync(join(SKILL, "SKILL.md"), "utf8"), fm = skill.match(/^---\n([\s\S]*?)\n---\n/);
  assert.match(fm[1], /^name: enhanced-book$/m);
  assert.match(fm[1], /^description: [^<>]{40,1024}$/m);
  for (const [, f] of skill.matchAll(/\]\((references\/[^)]+)\)/g)) assert.ok(existsSync(join(SKILL, f)), f);
  for (const [, f] of skill.matchAll(/<skill>\/(scripts\/[a-z0-9.]+\.mjs)/g)) assert.ok(existsSync(join(SKILL, f)), f);
});

test("a phrase that isn't in the book stops the build and nothing is written", () => {
  const bad = join(tmp, "bad"); cpSync(SRC, bad, { recursive: true });
  source("notes.json", { notes: [[1, "words that are not there", "Never shown."]] }, bad);
  const was = readFileSync(join(BOOK, "book.json"), "utf8"), r = run("build", BOOK, bad);
  assert.equal(r.code, 1);
  assert.match(r.out, /words that are not there/);
  assert.equal(readFileSync(join(BOOK, "book.json"), "utf8"), was);
});

test("a half-translated chapter is refused", () => {
  const half = join(tmp, "half"); cpSync(SRC, half, { recursive: true });
  source("translation-es.json", { lang: "es", title: "En español", badge: "Español", text: { "c003-p0001": "Solo una." } }, half);
  assert.equal(run("build", BOOK, half).code, 1);
});

test("plan is settled, and build adds every extra without touching the text", () => {
  assert.equal(run("plan", BOOK, SRC).code, 0);
  const r = run("build", BOOK, SRC);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(chapters(BOOK), BEFORE);
  const ids = manifest(BOOK).layers.map((l) => l.id);
  for (const id of ["notes", "explained", "people", "glossary", "es"]) assert.ok(ids.some((x) => x.includes(id)), `${id} in ${ids}`);
  assert.match(readFileSync(join(BOOK, "credits.html"), "utf8"), /Claude \(AI\)/);
});

test("building again changes nothing", () => {
  const was = readFileSync(join(BOOK, "book.json"), "utf8");
  assert.equal(run("build", BOOK, SRC).code, 0);
  assert.equal(readFileSync(join(BOOK, "book.json"), "utf8"), was);
});

test("check passes the finished book (or says that no browser was there)", () => {
  const r = run("check", BOOK);
  assert.ok([0, 3].includes(r.code), r.out);
  assert.equal(run("check", BOOK, "--no-browser").code, 3);
});

test("check catches a damaged extra", () => {
  const broken = join(tmp, "broken"); cpSync(BOOK, broken, { recursive: true });
  const b = manifest(broken), l = b.layers.find((x) => x.madeWith === "enhanced-book");
  writeFileSync(join(broken, l.file), "{");
  assert.equal(run("check", broken, "--no-browser").code, 1);
});

test("pack makes all four kinds, won't overwrite, and the .liber opens again", () => {
  const to = join(tmp, "out"), all = "liber,website,offline,epub";
  const r = run("pack", BOOK, "--to", to, "--as", all);
  assert.equal(r.code, 0, r.out);
  const files = readdirSync(to);
  assert.equal(files.length, 4, files.join(" "));
  for (const f of files) assert.ok(readZip(new Uint8Array(readFileSync(join(to, f)))).entries.length > 5, f);
  assert.equal(run("pack", BOOK, "--to", to, "--as", all).code, 1);
  assert.equal(run("pack", BOOK, "--to", to, "--as", all, "--replace").code, 0);
  assert.equal(run("open", join(to, "the-lamp-room.liber"), "-o", join(tmp, "again")).code, 0);
  assert.deepEqual(chapters(existsSync(join(tmp, "again/book.json")) ? join(tmp, "again") : join(tmp, "again/the-lamp-room")), BEFORE);
});
