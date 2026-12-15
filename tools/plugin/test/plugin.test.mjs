// Tests for the Claude plugin's converter (plugins/liber/skills/epub-to-liber/scripts/epub2liber.mjs).
// Run: node --test tools/plugin/test/*.test.mjs   Licence: MIT, The Liber contributors.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readZip } from "../../libercheck/zip.mjs";
import { writeZip } from "../../epub/zipwrite.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const SCRIPT = join(REPO, "plugins/liber/skills/epub-to-liber/scripts/epub2liber.mjs");
const tmp = mkdtempSync(join(tmpdir(), "liber-plugin-"));
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
const json = (...args) => { const r = run(...args, "--json"); return { code: r.status, out: JSON.parse(r.stdout) }; };

// An author's EPUB: the Studio sample, made by Liber Studio's own EPUB export.
execFileSync(process.execPath, [join(REPO, "tools/studio/cli.mjs"), join(REPO, "books/write/samples/the-lamp-room.md"), "-o", join(tmp, "v1"), "--epub"], { stdio: "pipe" });
const EPUB = join(tmp, "v1/the-lamp-room.epub");

test("plugin manifest and skill are well formed", () => {
  const p = JSON.parse(readFileSync(join(REPO, "plugins/liber/.claude-plugin/plugin.json"), "utf8"));
  assert.match(p.name, /^[a-z0-9-]+$/);
  assert.match(p.version, /^\d+\.\d+\.\d+$/);
  const skill = readFileSync(join(REPO, "plugins/liber/skills/epub-to-liber/SKILL.md"), "utf8");
  const fm = skill.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(fm, "SKILL.md has front matter");
  assert.match(fm[1], /^name: epub-to-liber$/m);
  assert.match(fm[1], /^description: .{40,1024}$/m);
  const m = JSON.parse(readFileSync(join(REPO, ".claude-plugin/marketplace.json"), "utf8"));
  const entry = m.plugins.find((x) => x.name === p.name);
  assert.ok(entry && existsSync(join(REPO, entry.source, ".claude-plugin/plugin.json")));
  assert.equal(entry.version, p.version);
});

test("--inspect lists details and numbered chapters", () => {
  const { code, out } = json(EPUB, "--inspect");
  assert.equal(code, 0);
  assert.equal(out.kind, "epub");
  assert.equal(out.details.title, "The Lamp Room");
  assert.deepEqual(out.chapters.map((c) => c.n), [1, 2, 3]);
  assert.equal(out.chapters[0].title, "The Keeper");
});

test("builds a valid book, keeps IDs from the earlier edition, carries footnotes", () => {
  const { code, out } = json(EPUB, "-o", join(tmp, "v2"), "--previous", join(tmp, "v1/the-lamp-room.liber"));
  assert.equal(code, 0, JSON.stringify(out.libercheck));
  assert.equal(out.libercheck.status, "pass");
  assert.equal(out.report.removedIds, 0);
  assert.ok(out.report.keptIds > 0);
  assert.ok(out.report.notes >= 1);
  const ids = (dir) => readdirSync(dir).filter((f) => /^ch-\d+\.html$/.test(f)).sort().flatMap((f) => [...readFileSync(join(dir, f), "utf8").matchAll(/ id="(c\d+-p\d+)"/g)].map((m) => m[1]));
  assert.deepEqual(ids(join(tmp, "v2/the-lamp-room")), ids(join(tmp, "v1/the-lamp-room")));
  const z = readZip(new Uint8Array(readFileSync(out.liber)));
  assert.equal(z.entries[0].name, "mimetype");
  assert.ok(z.entries.some((e) => e.name === "book.json"));
});

test("--drop, details and rights are applied", () => {
  const { code, out } = json(EPUB, "-o", join(tmp, "v3"), "--drop", "3", "--title", "The Lamp Room (short)", "--slug", "lamp-short", "--rights", "CC-BY-4.0", "--language", "en-GB");
  assert.equal(code, 0);
  assert.equal(out.report.chapters, 2);
  assert.equal(out.slug, "lamp-short");
  const book = JSON.parse(readFileSync(join(tmp, "v3/lamp-short/book.json"), "utf8"));
  assert.equal(book.title, "The Lamp Room (short)");
  assert.equal(book.language, "en-GB");
  assert.match(JSON.stringify(book.rights), /CC-BY-4\.0|CC BY 4\.0/);
});

test("pictures: missing descriptions are listed, and --alt fills them", async () => {
  // Add a picture without alt text to the sample EPUB.
  const z = readZip(new Uint8Array(readFileSync(EPUB)));
  const files = new Map();
  for (const e of z.entries) files.set(e.name, await z.read(e.name));
  const opfName = [...files.keys()].find((n) => n.endsWith(".opf"));
  const td = new TextDecoder();
  let opf = td.decode(files.get(opfName));
  const chap = [...files.keys()].find((n) => /ch-002\.x?html$/.test(n));
  const rel = (from, to) => { const a = from.split("/").slice(0, -1), b = to.split("/"); let i = 0; while (i < a.length && a[i] === b[i]) i++; return [...a.slice(i).map(() => ".."), ...b.slice(i)].join("/"); };
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const picName = opfName.split("/").slice(0, -1).concat("pic.png").join("/");
  files.set(picName, new Uint8Array(png));
  opf = opf.replace("</manifest>", `<item id="pic" href="pic.png" media-type="image/png"/></manifest>`);
  files.set(opfName, new TextEncoder().encode(opf));
  const html = td.decode(files.get(chap)).replace(/(<p[^>]*>)/, `<figure><img src="${rel(chap, picName)}" alt=""/></figure>$1`);
  files.set(chap, new TextEncoder().encode(html));
  const names = [...files.keys()].filter((n) => n !== "mimetype").sort();
  const pic = join(tmp, "pic.epub");
  writeFileSync(pic, await writeZip([{ name: "mimetype", data: "application/epub+zip", store: true }, ...names.map((name) => ({ name, data: files.get(name) }))]));

  const a = json(pic, "-o", join(tmp, "v4"));
  assert.equal(a.out.picturesWithoutDescription.length, 1);
  const missing = a.out.picturesWithoutDescription[0];
  assert.ok(existsSync(missing.path));
  writeFileSync(join(tmp, "alts.json"), JSON.stringify({ [missing.src]: "A lighthouse at night" }));
  const b = json(pic, "-o", join(tmp, "v5"), "--alt", join(tmp, "alts.json"));
  assert.equal(b.out.picturesWithoutDescription.length, 0);
  assert.equal(b.code, 0, JSON.stringify(b.out.libercheck));
  assert.match(readFileSync(join(b.out.folder, "ch-002.html"), "utf8"), /alt="A lighthouse at night"/);
});

test("refuses DRM (exit 3) and junk (exit 2)", async () => {
  const z = readZip(new Uint8Array(readFileSync(EPUB)));
  const entries = [];
  for (const e of z.entries) entries.push({ name: e.name, data: await z.read(e.name), store: e.name === "mimetype" });
  entries.push({ name: "META-INF/encryption.xml", data: '<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></EncryptedData></encryption>' });
  writeFileSync(join(tmp, "drm.epub"), await writeZip(entries));
  const d = json(join(tmp, "drm.epub"), "--inspect");
  assert.equal(d.code, 3);
  assert.match(d.out.error, /DRM/);
  writeFileSync(join(tmp, "junk.epub"), "PK not really");
  assert.equal(run(join(tmp, "junk.epub"), "--inspect").status, 2);
  assert.equal(json(EPUB, "--rights", "mine").code, 2);
});
