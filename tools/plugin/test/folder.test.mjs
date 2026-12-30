// Tests for the enhanced-book skill's folder way of working: an author's messy folder becomes a book, the folder is
// never written to, every file is accounted for, what isn't clear is asked, and a second round keeps the author's work.
// Parts that need ffmpeg, LibreOffice, ImageMagick, or a browser say so and are passed over where those are missing.
// Run: node --test tools/plugin/test/*.test.mjs   Licence: MIT, The Liber contributors.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, crc32 } from "node:zlib";
import { has, readText, typeOf } from "../../../plugins/liber/skills/enhanced-book/scripts/files.mjs";
import { timesOf } from "../../../plugins/liber/skills/enhanced-book/scripts/timing.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../.."), SCRIPTS = join(REPO, "plugins/liber/skills/enhanced-book/scripts");
const home = mkdtempSync(join(tmpdir(), "liber-home-"));
const run = (...args) => { const r = spawnSync(process.execPath, [join(SCRIPTS, "folder.mjs"), ...args], { encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home } }); return { code: r.status, out: r.stdout + r.stderr }; };
const tool = (cmd, ...args) => { const r = spawnSync(cmd, args, { encoding: "utf8" }); assert.equal(r.status, 0, `${cmd}: ${r.stderr}`); };
const project = (work) => JSON.parse(readFileSync(join(work, "liber-project.json"), "utf8"));
const bookOf = (work) => join(work, "book", readdirSync(join(work, "book"))[0]);
/** Everything about a folder that a careless tool could change. */
const snapshot = (dir) => readdirSync(dir, { recursive: true }).map(String).sort().map((f) => { const s = statSync(join(dir, f)); return `${f} ${s.isFile() ? `${s.size} ${s.mtimeMs} ${createHash("sha1").update(readFileSync(join(dir, f))).digest("hex")}` : "folder"}`; }).join("\n");
function png(w, h) {
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length); b.write(t, 4, "latin1"); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8;
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.alloc((w + 1) * h, 120))), chunk("IEND", Buffer.alloc(0))]);
}
const long = (s) => Array.from({ length: 12 }, (_, i) => `${s} went on through hour ${i + 1}, and the tide at mark ${i * 7 + 3} said nothing new.`).join("\n\n");

const TMP = mkdtempSync(join(tmpdir(), "liber-folder-")), SRC = join(TMP, "Gull Rock"), WORK = join(TMP, "Gull Rock (Liber book)");
mkdirSync(join(SRC, "pictures"), { recursive: true });
const put = (f, d) => writeFileSync(join(SRC, f), d);
put("Chapter 1.md", `# Chapter 1\n\nMara climbed to the lantern room.\n\n${long("The keeper")}\n`);
put("chapter 2.html", `<html><head><title>Export</title><script>alert(1)</script></head><body><h1>Chapter 2</h1><p>The storm broke the <em>window</em>.</p><img src="pictures/window.png" alt="A broken window"><p>${long("The storm").replace(/\n\n/g, "</p><p>")}</p></body></html>`);
put("Chapter 3 old.txt", `Chapter 3\n\n${long("The boat")}`); utimesSync(join(SRC, "Chapter 3 old.txt"), 1.6e9, 1.6e9);
put("Chapter 3.txt", `Chapter 3\n\nA harbour seal watched them land.\n\n${long("The boat")}`);
put("dedication.txt", "For everyone who keeps a light burning.");
put("acknowledgements.txt", "Thanks to the crew of the supply boat, who read every page.");
put("synopsis.txt", "A keeper keeps a light. Then a boat comes, and she does not.");
put("pictures/window.png", png(60, 40)); put("pictures/front cover.png", png(800, 1200)); put("pictures/harbour seal.png", png(90, 60)); put("pictures/DSC_0042.png", png(90, 60));
put(".DS_Store", "x"); put("~$Chapter 1.docx", "x"); put("odd.qqq", Buffer.from([0, 1, 2, 3])); put("Chapter 4.gdoc", "{}"); put("tides.csv", "a,b\n1,2\n");

test("start remembers the folder, builds beside it, and refuses to work inside it", () => {
  const before = snapshot(SRC);
  assert.equal(run("start", SRC, "--work", join(SRC, "book")).code, 2);
  const r = run("start", SRC, "--link", "https://drive.example/abc"); assert.equal(r.code, 0, r.out);
  assert.equal(project(WORK).source, SRC); assert.equal(project(WORK).link, "https://drive.example/abc");
  assert.match(run("find").out, /Gull Rock/);
  rmSync(join(home, ".liber"), { recursive: true }); assert.match(run("find", TMP).out, /Gull Rock/, "found again by its project file alone");
  assert.equal(snapshot(SRC), before);
});

test("the first build makes a book of every file, in order, and asks about what isn't clear", () => {
  const before = snapshot(SRC), r = run("build", WORK); assert.equal(r.code, 0, r.out);
  assert.equal(snapshot(SRC), before, "the source folder is exactly as it was");
  const dir = bookOf(WORK), m = JSON.parse(readFileSync(join(dir, "book.json"), "utf8"));
  assert.deepEqual(m.chapters.map((c) => c.title), ["Dedication", "Chapter 1", "Chapter 2", "Chapter 3", "Acknowledgements"]);
  assert.match(readFileSync(join(dir, "ch-003.html"), "utf8"), /<img[^>]+alt="A broken window"/);
  assert.doesNotMatch(readFileSync(join(dir, "ch-003.html"), "utf8"), /alert\(1\)/);
  assert.match(readFileSync(join(dir, "ch-004.html"), "utf8"), /harbour seal watched/, "the newer draft is the one used");
  assert.ok(m.cover);
  const plates = JSON.parse(readFileSync(join(dir, "layers/plates.json"), "utf8")).items; assert.equal(plates.length, 1); assert.equal(plates[0].ch, 4);
  for (const f of readdirSync(SRC, { recursive: true }).map(String).filter((f) => statSync(join(SRC, f)).isFile() && !/DS_Store|~\$/.test(f))) assert.ok(r.out.includes(f.split("\\").join("/")), `${f} is accounted for`);
  const ask = project(WORK).questions.join("\n");
  for (const q of [/Who holds the rights/, /What is the book called/, /author’s name/, /DSC_0042/, /Chapter 3 old\.txt.*same text/, /synopsis\.txt.*part of the book/, /odd\.qqq/, /Chapter 4\.gdoc.*Google Docs/, /harbour seal/]) assert.match(ask, q);
});

test("the author's answers are kept, and wrong ones are refused", () => {
  assert.equal(run("set", WORK, "details", '{"title":"Gull Rock","authors":["Ann Lee"],"rights":"all-rights-reserved","pictureCredit":"Ann Lee, 2026."}').code, 0);
  assert.equal(run("set", WORK, "details", '{"rights":"mine"}').code, 2);
  assert.equal(run("set", WORK, "pictures/DSC_0042.png", '{"use":"picture"}').code, 2, "a picture needs a chapter");
  assert.equal(run("set", WORK, "nope.png", '{"use":"skip"}').code, 2);
  assert.equal(run("set", WORK, "pictures/DSC_0042.png", '{"use":"picture","chapter":3,"at":"the STORM broke the","caption":"The gale"}').code, 0);
  for (const f of ["odd.qqq", "Chapter 4.gdoc", "Chapter 3 old.txt", "synopsis.txt"]) assert.equal(run("set", WORK, f, '{"use":"skip"}').code, 0);
  assert.equal(run("confirm", WORK, "odd.png").code, 2); assert.equal(run("confirm", WORK).code, 0); assert.equal(project(WORK).files["pictures/harbour seal.png"].chapter, 4);
  const r = run("build", WORK); assert.equal(r.code, 0, r.out); assert.match(r.out, /No open questions/);
});

test("a second round takes in new files and moves the extras along with the text", () => {
  writeFileSync(join(WORK, "extras/notes.json"), JSON.stringify({ notes: [[2, "the lantern room", "The top of a lighthouse."]] }));
  const ids = [...readFileSync(join(bookOf(WORK), "ch-004.html"), "utf8").matchAll(/id="(c004-(?:h|p\d+))"/g)].map((m) => m[1]);
  writeFileSync(join(WORK, "extras/translation-es.json"), JSON.stringify({ lang: "es", title: "En español", badge: "Español", text: Object.fromEntries(ids.map((i, k) => [i, `Texto ${k}.`])) }));
  writeFileSync(join(WORK, "look.css"), ".chapter h1 { color: teal; }");
  put("prologue.md", "# Prologue\n\nBefore the light there was only the rock."); 
  const r = run("build", WORK); assert.equal(r.code, 0, r.out); assert.match(r.out, /new: prologue\.md/);
  const dir = bookOf(WORK), m = JSON.parse(readFileSync(join(dir, "book.json"), "utf8")), layer = (id) => JSON.parse(readFileSync(join(dir, `layers/${id}.json`), "utf8")).items;
  assert.deepEqual(m.chapters.map((c) => c.title), ["Dedication", "Prologue", "Chapter 1", "Chapter 2", "Chapter 3", "Acknowledgements"]);
  assert.match(layer("notes")[0].at, /^c003-/); assert.deepEqual(layer("plates").map((i) => i.ch), [4, 5]);
  assert.equal(layer("translation-es").length, ids.length); assert.ok(layer("translation-es").every((i) => i.at.startsWith("c005-")));
  assert.match(readFileSync(join(dir, "style.css"), "utf8"), /color: teal/);
  assert.match(run("status", WORK).out, /Nothing has changed/);
});

test("once an edition is out, paragraphs keep their IDs", () => {
  const id = () => readFileSync(join(bookOf(WORK), "ch-005.html"), "utf8").match(/id="([^"]+)"[^>]*>A harbour seal/)[1], was = id();
  assert.equal(run("released", WORK).code, 0);
  put("Chapter 3.txt", `Chapter 3\n\nThis line is new.\n\nA harbour seal watched them land.\n\n${long("The boat")}`);
  /* The new line has no translation yet: that is named, and the author's pictures stay in meanwhile. */
  let r = run("build", WORK); assert.equal(r.code, 1); assert.match(r.out, /changed: Chapter 3\.txt/); assert.equal(id(), was);
  const gap = r.out.match(/1 paragraphs are missing .*: (c\d+-p\d+)/)[1], f = join(WORK, "extras/translation-es.json"), es = JSON.parse(readFileSync(f, "utf8"));
  assert.equal(JSON.parse(readFileSync(join(bookOf(WORK), "layers/plates.json"), "utf8")).items.length, 2);
  es.text[gap] = "Una línea nueva."; writeFileSync(f, JSON.stringify(es));
  r = run("build", WORK); assert.equal(r.code, 0, r.out); assert.equal(id(), was); assert.ok(existsSync(join(bookOf(WORK), "layers/notes.json")));
});

test("one manuscript and a picture is a book too", () => {
  const src = join(TMP, "One"); mkdirSync(src); cpSync(join(REPO, "books/write/samples/the-lamp-room.docx"), join(src, "manuscript.docx"));
  assert.equal(run("start", src).code, 0); const r = run("build", `${src} (Liber book)`); assert.equal(r.code, 0, r.out);
  assert.match(r.out, /3 chapters/); assert.match(r.out, /The Lamp Room/);
});

test("a file whose name says nothing goes where its own title says", () => {
  const src = join(TMP, "Vague"), work = `${src} (Liber book)`; mkdirSync(src);
  for (const [f, t] of [["a.md", "Epilogue"], ["b.md", "Chapter II"], ["scan.html", "Chapter One"], ["z.txt", "Dedication"]]) writeFileSync(join(src, f), f.endsWith("html") ? `<h1>${t}</h1><p>Words of ${t} here.</p>` : f.endsWith("txt") ? `${t}\n\nFor the crew who read it.` : `# ${t}\n\nWords of ${t} here.`);
  run("start", src); const r = run("build", work); assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(readFileSync(join(bookOf(work), "book.json"), "utf8")).chapters.map((c) => c.title), ["Dedication", "Chapter One", "Chapter II", "Epilogue"]);
});

test("types are told by what is in a file, not only by its name", () => {
  const f = (n, d) => { writeFileSync(join(TMP, n), d); return typeOf(join(TMP, n)); };
  assert.deepEqual(f("a.dat", png(2, 2)), { type: "picture", ext: "png" }); assert.equal(f("b", "%PDF-1.4").ext, "pdf"); assert.equal(f("c.txt", "{\\rtf1 x}").ext, "rtf");
  assert.equal(f("d.doc", "<html><body>x</body></html>").type, "text"); assert.equal(f("e.zip", "PK\x03\x04").type, "archive");
});

test("without pauses, a recording is timed by length alone", () => assert.deepEqual(timesOf(["a".repeat(100), "b".repeat(300)], 40, null), [0, 10]));

test("other word processors' files, scans, pictures, films, and recordings", { skip: ["soffice", "ffmpeg", "convert", "pandoc"].filter((c) => !has(c)).map((c) => `no ${c} here`)[0] }, async () => {
  const src = join(TMP, "Mixed"), work = `${src} (Liber book)`; mkdirSync(src);
  const say = (n) => `# Chapter ${n}\n\nThe ${["", "copper kettle", "paper lantern", "iron gate", "glass bell"][n]} stood where it always had.\n\n${long(`Number ${n}`)}\n`;
  for (const n of [1, 2, 3, 4]) writeFileSync(join(TMP, `m${n}.md`), say(n));
  tool("pandoc", join(TMP, "m1.md"), "-o", join(src, "Chapter 1.odt")); tool("pandoc", join(TMP, "m2.md"), "-s", "-o", join(src, "Chapter 2.rtf")); tool("pandoc", join(TMP, "m3.md"), "-o", join(src, "Chapter 3.epub"), "--metadata", "title=Mixed"); tool("pandoc", join(TMP, "m4.md"), "-o", join(TMP, "m4.docx"));
  tool("soffice", `-env:UserInstallation=file://${TMP}/lo`, "--headless", "--convert-to", "pdf", "--outdir", TMP, join(TMP, "m4.docx")); cpSync(join(TMP, "m4.pdf"), join(src, "Chapter 4.pdf"));
  for (const f of ["kettle.tif", "lantern.bmp", "gate.psd", "bell.webp"]) tool("convert", "-size", "300x200", "xc:tan", join(src, f));
  const seconds = Math.round(say(1).split(/\s+/).length / 150 * 60);
  tool("ffmpeg", "-v", "error", "-f", "lavfi", "-i", `sine=300:d=${seconds}`, join(src, "Chapter 1.wav")); tool("ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=600:d=3", join(src, "glass bell.flac"));
  tool("ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=d=2:s=320x180", "-c:v", "mpeg4", join(src, "iron gate.avi"));
  const before = snapshot(src); run("start", src); const r = run("build", work); assert.equal(r.code, 0, r.out); assert.equal(snapshot(src), before);
  const dir = bookOf(work), layer = (f) => JSON.parse(readFileSync(join(dir, "layers", f), "utf8"));
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "book.json"), "utf8")).chapters.map((c) => c.title), [1, 2, 3, 4].map((n) => `Chapter ${n}`));
  assert.deepEqual(layer("plates.json").items.map((i) => [i.ch, !!i.video]), [[1, false], [2, false], [3, false], [3, true], [4, false]]);
  assert.deepEqual(Object.keys(layer("audio.json").chapters), ["ch-001.html"]); assert.equal(layer("music.json").items.length, 1); assert.match(layer("music.json").items[0].at, /^c004-/);
  assert.match(r.out, /PDF, turned back into paragraphs/);
  const c = spawnSync(process.execPath, [join(SCRIPTS, "enhance.mjs"), "check", dir], { encoding: "utf8" }); assert.ok([0, 3].includes(c.status), c.stdout + c.stderr);
});

test("a picture on a page may not reach outside the folder", async () => {
  mkdirSync(join(TMP, "p")); writeFileSync(join(TMP, "secret.png"), png(2, 2)); writeFileSync(join(TMP, "p/a.html"), '<h1>A</h1><p>Some words here to read.</p><img src="../secret.png">');
  const m = await readText(join(TMP, "p/a.html"), "html", { root: join(TMP, "p") }); assert.equal(m.images.size, 0); assert.match(m.warnings.join(), /secret/);
});

let chromium; for (const at of [import.meta.url, "/opt/node22/lib/node_modules/x.js"]) try { chromium ||= createRequire(at)("playwright").chromium; } catch { /* none here */ }
test("the preview shows the book with the network shut and nothing allowed from outside", { skip: chromium ? false : "no browser here" }, async () => {
  const page = readFileSync(join(WORK, "preview.html")), server = createServer((q, r) => { r.setHeader("Content-Type", "text/html"); if (q.url === "/") return r.end('<iframe src="/p" sandbox="allow-scripts" style="width:100%;height:95vh"></iframe>');
    r.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:"); r.end(page); });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const b = await chromium.launch();
  try {
    for (const path of ["p", ""]) {   // on its own, and shut in a sandbox as an artifact is
      const tab = await b.newPage({ viewport: { width: 1280, height: 900 } }), errors = []; tab.on("pageerror", (e) => errors.push(e.message)); tab.setDefaultTimeout(8000);
      await tab.goto(`http://127.0.0.1:${server.address().port}/${path}`);
      const outer = path ? tab.mainFrame() : tab.frames().find((f) => f.url().endsWith("/p")), inner = () => outer.childFrames()[0];
      await inner().waitForSelector("a.start"); await inner().click("a.start"); await tab.waitForTimeout(300); await inner().waitForSelector(".lx-bar");
      await outer.selectOption("#page", "ch-003.html"); await tab.waitForTimeout(300); await inner().waitForSelector(".lx-note"); await inner().click(".lx-note"); await inner().waitForSelector("text=The top of a lighthouse.");
      await outer.selectOption("#page", "ch-005.html"); await tab.waitForTimeout(300); await inner().waitForFunction(() => [...document.images].some((i) => i.naturalWidth === 90));
      assert.deepEqual(errors, []); await tab.close();
    }
  } finally { await b.close(); server.close(); }
});
