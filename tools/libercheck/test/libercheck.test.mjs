// Tests for libercheck: a tiny valid book, then one break per rule. Run: node --test tools/libercheck/test
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { check, memorySource, zipSource, compareSources, checkExtension } from "../libercheck.mjs";

const page = (title, body, extra = "") => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="style.css">${extra}
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;

function good() {
  const book = {
    liber: "0.1", id: "urn:liber:tiny:test", title: "Tiny", authors: [{ name: "A. Writer", role: "author" }],
    language: "en", edition: "2026-12-11", rights: "public-domain", published: "1900", cover: "images/cover.jpg", coverArt: null,
    chapters: [{ file: "ch-001.html", title: "Chapter 1", words: 22 }, { file: "ch-002.html", title: "Chapter 2", words: 21 }],
    layers: [
      { id: "notes", file: "layers/notes.json", title: "Notes", ai: true },
      { id: "plates", file: "layers/plates.json", title: "Pictures", ai: false },
    ],
  };
  return {
    "mimetype": "application/vnd.liber+zip",
    "book.json": JSON.stringify(book),
    "style.css": "body{font-family:serif}",
    "images/cover.jpg": "x",
    "images/one.jpg": "x",
    "index.html": page("Tiny", `<h1>Tiny</h1><img src="images/cover.jpg" alt="Cover"><p><a href="ch-001.html">Start reading</a></p>`),
    "ch-001.html": page("Chapter 1 · Tiny", `<section id="c001"><h1 id="c001-h">Chapter 1</h1>
<p id="c001-p0001">It was a bright cold day in spring, and the clocks were striking ten as she left.</p>
<p id="c001-p0002">See <a href="ch-002.html#c002-p0001">the next part</a> for what came after that.</p></section>`),
    "ch-002.html": page("Chapter 2 · Tiny", `<section id="c002"><h1 id="c002-h">Chapter 2</h1>
<p id="c002-p0001">The road ran down to the river, where a boat waited in the reeds for them.</p>
<p id="c002-p0002">They rowed across without a word, and the far bank was quiet.</p></section>`),
    "layers/notes.json": JSON.stringify({ "liber-layer": "0.1", kind: "notes", id: "notes", by: "Written by Claude (AI).", ai: true, licence: "CC-BY-4.0",
      items: [{ at: "c001-p0001", quote: "bright cold day", text: "A note." }] }),
    "layers/plates.json": JSON.stringify({ "liber-layer": "0.1", kind: "plates", id: "plates", ai: false, licence: "public-domain",
      items: [{ at: "c002-p0001", full: "images/one.jpg", caption: "The river", credit: "J. Artist, 1901. Public domain." }] }),
  };
}

const run = async (mutate, opts) => { const m = good(); mutate && mutate(m); return check(memorySource("tiny", m), opts); };
const rules = (rep) => rep.results.filter((r) => r.level !== "info").map((r) => r.rule);
const editBook = (fn) => (m) => { const b = JSON.parse(m["book.json"]); fn(b); m["book.json"] = JSON.stringify(b); };
const editJson = (f, fn) => (m) => { const b = JSON.parse(m[f]); fn(b); m[f] = JSON.stringify(b); };

test("a good book passes with no warnings", async () => {
  const rep = await run();
  assert.equal(rep.status, "pass", JSON.stringify(rep.results, null, 1));
  assert.deepEqual(rules(rep), []);
  assert.equal(rep.stats.ids > 4, true);
});

const cases = [
  ["package/book-json", (m) => { delete m["book.json"]; }],
  ["package/book-json", (m) => { m["book.json"] = "{nope"; }],
  ["package/index-html", (m) => { delete m["index.html"]; }],
  ["package/names", (m) => { m["images/My Picture.JPG"] = "x"; }],
  ["package/junk", (m) => { m[".DS_Store"] = "x"; }],
  ["manifest/required", editBook((b) => { delete b.rights; })],
  ["manifest/version", editBook((b) => { b.liber = "2.0"; })],
  ["manifest/id", editBook((b) => { b.id = "Tiny Book"; })],
  ["manifest/authors", editBook((b) => { b.authors = "A. Writer"; })],
  ["manifest/language", editBook((b) => { b.language = "English"; })],
  ["manifest/edition", editBook((b) => { b.edition = "Dec 2026"; })],
  ["manifest/byline", editBook((b) => { b.chapters[0].author = 42; })],
  ["manifest/byline", editBook((b) => { b.byline = ""; })],
  ["manifest/chapters", editBook((b) => { b.chapters.push({ file: "ch-003.html", title: "Chapter 3" }); })],
  ["manifest/words", editBook((b) => { b.chapters[0].words = 900; })],
  ["manifest/files", editBook((b) => { b.cover = "images/nope.jpg"; })],
  ["manifest/cover", editBook((b) => { delete b.cover; delete b.coverArt; })],
  ["manifest/cover", (m) => { editBook((b) => { b.cover = "images/cover.svg"; })(m); m["images/cover.svg"] = "<svg/>"; }],
  ["rights/cover-credit", editBook((b) => { delete b.coverArt; })],
  ["rights/cover-credit", editBook((b) => { b.coverArt = { title: "A painting" }; })],
  ["rights/picture-date", editBook((b) => { b.coverArt = { artist: "B. Painter", year: "1950", licence: "public-domain" }; })],
  ["manifest/layer-ids", editBook((b) => { b.layers[1].id = "notes"; })],
  ["package/chapter-names", (m) => { editBook((b) => { b.chapters[1].file = "two.html"; })(m); m["two.html"] = m["ch-002.html"]; }],
  ["content/banned", (m) => { m["ch-001.html"] = m["ch-001.html"].replace("</section>", "<iframe src='x.html'></iframe></section>"); }],
  ["content/script", (m) => { m["ch-001.html"] = m["ch-001.html"].replace("</head>", "<script>alert(1)</script></head>"); }],
  ["content/script", (m) => { m["ch-001.html"] = m["ch-001.html"].replace("</head>", '<script src="https://evil.example/x.js"></script></head>'); }],
  ["content/remote", (m) => { m["ch-001.html"] = m["ch-001.html"].replace("</head>", '<link rel="stylesheet" href="https://fonts.example/f.css"></head>'); }],
  ["content/remote", (m) => { m["ch-001.html"] = m["ch-001.html"].replace("</section>", '<img src="https://img.example/a.jpg" alt="a"></section>'); }],
  ["content/links", (m) => { m["ch-001.html"] = m["ch-001.html"].replace("ch-002.html#c002-p0001", "ch-002.html#c002-p0999"); }],
  ["content/links", (m) => { m["ch-001.html"] = m["ch-001.html"].replace("ch-002.html#c002-p0001", "chapter2.xhtml"); }],
  ["content/root-links", (m) => { m["ch-001.html"] = m["ch-001.html"].replace("ch-002.html#c002-p0001", "/ch-002.html"); }],
  ["content/source-branding", (m) => { m["ch-002.html"] = m["ch-002.html"].replace("far bank", "Project Gutenberg bank"); }],
  ["ids/missing", (m) => { m["ch-001.html"] = m["ch-001.html"].replace('<p id="c001-p0002">', "<p>"); }],
  ["ids/heading", (m) => { m["ch-002.html"] = m["ch-002.html"].replace("<p id=\"c002-p0002\">", "<h2>Part two</h2><p id=\"c002-p0002\">"); }],
  ["ids/duplicate", (m) => { m["ch-002.html"] = m["ch-002.html"].replace('id="c002-p0002"', 'id="c001-p0001"'); }],
  ["ids/duplicate", (m) => { m["ch-001.html"] = m["ch-001.html"].replace('id="c001-p0002"', 'id="c001-p0001"'); }],
  ["ids/pattern", (m) => { m["ch-002.html"] = m["ch-002.html"].replace('id="c002-p0002"', 'id="para-2"'); }],
  ["ids/poem-lines", (m) => { m["ch-002.html"] = m["ch-002.html"].replace("They rowed", '<span class="line">They rowed</span>'); }],
  ["layers/json", (m) => { m["layers/notes.json"] = "{"; }],
  ["layers/anchors", editJson("layers/notes.json", (l) => { l.items[0].at = "c009-p0001"; })],
  ["layers/quote", editJson("layers/notes.json", (l) => { l.items[0].quote = "a dark and stormy night"; })],
  ["layers/ai-label", editJson("layers/plates.json", (l) => { delete l.ai; })],
  ["layers/ai-wording", editJson("layers/notes.json", (l) => { l.by = "The editors"; })],
  ["layers/ai-mismatch", editBook((b) => { b.layers[0].ai = false; })],
  ["layers/ai-mismatch", editBook((b) => { delete b.layers[0].ai; })],
  ["layers/licence", editJson("layers/notes.json", (l) => { delete l.licence; })],
  ["layers/media", editJson("layers/plates.json", (l) => { l.items[0].full = "images/missing.jpg"; })],
  ["rights/picture-credit", editJson("layers/plates.json", (l) => { delete l.items[0].credit; })],
  ["rights/picture-date", editJson("layers/plates.json", (l) => { l.items[0].credit = "Photo by B. Snapper, 1955."; })],
  ["rights/public-domain", editBook((b) => { b.published = "1952"; })],
  ["rights/uncredited-image", (m) => { m["images/stray.jpg"] = "x"; }],
  ["a11y/lang", (m) => { m["ch-001.html"] = m["ch-001.html"].replace('<html lang="en">', "<html>"); }],
  ["a11y/lang-match", (m) => { m["ch-001.html"] = m["ch-001.html"].replace('<html lang="en">', '<html lang="fr">'); }],
  ["a11y/title", (m) => { m["ch-001.html"] = m["ch-001.html"].replace(/<title>.*<\/title>/, ""); }],
  ["a11y/alt", (m) => { m["index.html"] = m["index.html"].replace(' alt="Cover"', ""); }],
  ["a11y/viewport", (m) => { m["ch-001.html"] = m["ch-001.html"].replace("initial-scale=1", "initial-scale=1, user-scalable=no"); }],
  ["a11y/heading", (m) => { m["ch-002.html"] = m["ch-002.html"].replace(/<h1[^>]*>.*<\/h1>/, ""); }],
  ["certified/no-drm", (m) => { m["meta-inf/encryption.xml"] = "<encryption/>"; }],
  ["certified/no-drm", editBook((b) => { b.drm = "adobe"; })],
  ["ids/figure", (m) => { m["ch-002.html"] = m["ch-002.html"].replace("</section>", '<figure><img src="images/one.jpg" alt="A plate"><figcaption>Plate</figcaption></figure></section>'); }],
  ["a11y/figure-alt", (m) => { m["ch-002.html"] = m["ch-002.html"].replace("</section>", '<figure id="c002-p0090"><img src="images/one.jpg" alt=""><figcaption>Plate</figcaption></figure></section>'); }],
  ["a11y/figure-caption", (m) => { m["ch-002.html"] = m["ch-002.html"].replace("</section>", '<figure id="c002-p0090"><img src="images/one.jpg" alt="A plate"></figure></section>'); }],
  ["certified/plain-start", (m) => { m["index.html"] = m["index.html"].replace('<a href="ch-001.html">Start reading</a>', "Start"); }],
];
for (const [rule, mutate] of cases) {
  test(`catches ${rule}`, async () => {
    const rep = await run(mutate);
    assert.ok(rules(rep).includes(rule), `${rule} not reported; got ${JSON.stringify(rules(rep))}`);
    if (rep.results.find((r) => r.rule === rule).level === "fail") assert.equal(rep.status, "fail");
  });
}

test("a picture as content (figure with ID, alt, caption) passes and is locked like a paragraph", async () => {
  const rep = await run((m) => { m["ch-002.html"] = m["ch-002.html"].replace("</section>", '<figure class="plate" id="c002-p0090"><img src="images/one.jpg" alt="A plate of ovals"><figcaption>Plate 1</figcaption></figure></section>'); }, { hashIds: true });
  assert.deepEqual(rules(rep).filter((r) => /figure/.test(r)), []);
});

test("a post-1930 book passes when it is flagged US-only for non-renewal", async () => {
  const rep = await run(editBook((b) => { b.published = "1936"; b.rightsRegion = "US"; b.rightsNote = "US public domain: copyright not renewed."; }));
  assert.ok(!rules(rep).includes("rights/public-domain"));
  const bare = await run(editBook((b) => { b.published = "1936"; b.rightsRegion = "US"; }));
  assert.ok(rules(bare).includes("rights/public-domain"));
});

test("US public domain moves each 1 January: a book 96 years old passes, one 95 years old fails", async () => {
  const y = new Date().getUTCFullYear();
  const old = await run(editBook((b) => { b.published = String(y - 96); }));
  assert.ok(!rules(old).includes("rights/public-domain"));
  const young = await run(editBook((b) => { b.published = String(y - 95); }));
  assert.ok(rules(young).includes("rights/public-domain"));
});

test("--strict turns warnings into a fail", async () => {
  const rep = await run(editBook((b) => { b.edition = "Dec 2026"; }), { strict: true });
  assert.equal(rep.status, "fail");
});

test("ID lock: vanished IDs fail, changed text is noted", async () => {
  const base = await run(null, { hashIds: true });
  const lock = base.ids;
  assert.ok(lock["c001-p0001"]);
  const gone = await run((m) => { m["ch-002.html"] = m["ch-002.html"].replace(/<p id="c002-p0002">.*<\/p>/, ""); }, { lock, hashIds: true });
  assert.ok(rules(gone).includes("ids/frozen"));
  const typo = await run((m) => { m["ch-002.html"] = m["ch-002.html"].replace("reeds", "reads"); }, { lock, hashIds: true });
  assert.equal(typo.status, "pass");
  assert.ok(typo.results.some((r) => r.rule === "ids/changed"));
});

// ---------- .liber zips ----------
function zip(entries) { // [{name, data, store}] -> Uint8Array
  const enc = new TextEncoder(); const parts = []; const central = []; let off = 0;
  const u16 = (n) => [n & 255, (n >> 8) & 255], u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  for (const e of entries) {
    const name = enc.encode(e.name); const raw = typeof e.data === "string" ? enc.encode(e.data) : e.data;
    const data = e.store ? raw : new Uint8Array(deflateRawSync(raw)); const method = e.store ? 0 : 8; const flags = e.flags || 0;
    const local = [...u32(0x04034b50), ...u16(20), ...u16(flags), ...u16(method), 0, 0, 0, 0, ...u32(0), ...u32(data.length), ...u32(raw.length), ...u16(name.length), ...u16(0)];
    parts.push(Uint8Array.from(local), name, data);
    central.push(Uint8Array.from([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(flags), ...u16(method), 0, 0, 0, 0, ...u32(0), ...u32(data.length), ...u32(raw.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), name);
    off += local.length + name.length + data.length;
  }
  const cdSize = central.reduce((n, p) => n + p.length, 0);
  const end = Uint8Array.from([...u32(0x06054b50), 0, 0, 0, 0, ...u16(entries.length), ...u16(entries.length), ...u32(cdSize), ...u32(off), 0, 0]);
  const all = [...parts, ...central, end]; const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0)); let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}
const goodZip = (fn) => { const m = good(); const list = Object.keys(m).filter((k) => k !== "mimetype").map((name) => ({ name, data: m[name] })); let entries = [{ name: "mimetype", data: m.mimetype, store: true }, ...list]; if (fn) entries = fn(entries); return zip(entries); };

test("a good .liber passes", async () => {
  const rep = await check(zipSource("tiny.liber", goodZip()));
  assert.equal(rep.status, "pass", JSON.stringify(rep.results, null, 1));
});
test("catches zip/mimetype (not first)", async () => {
  const rep = await check(zipSource("t.liber", goodZip((e) => [...e.slice(1), e[0]])));
  assert.ok(rules(rep).includes("zip/mimetype"));
});
test("catches zip/mimetype (compressed)", async () => {
  const rep = await check(zipSource("t.liber", goodZip((e) => [{ ...e[0], store: false }, ...e.slice(1)])));
  assert.ok(rules(rep).includes("zip/mimetype"));
});
test("catches zip/wrapped", async () => {
  const rep = await check(zipSource("t.liber", goodZip((e) => [e[0], ...e.slice(1).map((x) => ({ ...x, name: "tiny/" + x.name }))])));
  assert.ok(rules(rep).includes("zip/wrapped"));
});
test("catches zip/paths", async () => {
  const rep = await check(zipSource("t.liber", goodZip((e) => [...e, { name: "../evil.html", data: "x" }])));
  assert.ok(rules(rep).includes("zip/paths"));
});
test("catches encrypted entries (certified/no-drm)", async () => {
  const rep = await check(zipSource("t.liber", goodZip((e) => [...e, { name: "secret.html", data: "x", flags: 1 }])));
  assert.ok(rules(rep).includes("certified/no-drm"));
});
test("compareSources finds a stale .liber", async () => {
  const m = good(); m["ch-001.html"] = m["ch-001.html"].replace("spring", "autumn");
  const cmp = await compareSources(memorySource("tiny", m), zipSource("t.liber", goodZip()));
  assert.deepEqual(cmp.differ, ["ch-001.html"]);
});

test("extensions: anchors must exist in the book", async () => {
  const ext = memorySource("ext", {
    "extension.json": JSON.stringify({ "liber-extension": "0.1", id: "x", title: "X", description: "d", by: "Claude (AI)", ai: true, licence: "CC-BY-4.0", book: "urn:liber:tiny:test", bookFolder: "tiny", kind: "notes", notes: [] }),
    "layer.json": JSON.stringify({ items: [{ at: "c001-p0001" }, { at: "c007-p0001" }] }),
  });
  const rep = await checkExtension(ext, memorySource("tiny", good()));
  assert.equal(rep.status, "fail");
  assert.ok(rules(rep).includes("layers/anchors"));
});

test("audio: a recording not from LibriVox has a licence", async () => {
  const withAudio = (layer) => (m) => {
    editBook((b) => b.layers.push({ id: "audio", file: "layers/audio.json", title: "Read to me" }))(m);
    m["layers/audio.json"] = JSON.stringify({ "liber-layer": "0.1", id: "audio", kind: "recording", rights: "all-rights-reserved",
      chapters: { "ch-001.html": { src: "https://example.org/ch1.mp3" } }, ...layer });
  };
  const credit = async (layer) => rules(await run(withAudio(layer))).filter((r) => r === "layers/audio-credit");
  assert.deepEqual(await credit({ reader: "Karen Savage", page: "https://librivox.org/x/", archive: "https://archive.org/details/x_librivox" }), []);
  assert.deepEqual(await credit({ reader: "Charles Stack", source: "Bookstream", licence: "© 2026 Charles Stack" }), []);
  assert.deepEqual(await credit({ reader: "Charles Stack", source: "", licence: "CC BY 4.0" }), []);
  assert.deepEqual(await credit({ reader: "Charles Stack", page: "https://example.org/me" }), ["layers/audio-credit"]);
  assert.deepEqual(await credit({ reader: "Charles Stack", source: "Bookstream" }), ["layers/audio-credit"]);
  assert.deepEqual(await credit({ reader: "Charles Stack", licence: "© 2026 Charles Stack" }), []);
  assert.deepEqual(await credit({ reader: "Charles Stack", source: 3, licence: "x" }), ["layers/audio-credit"]);
});

test("other readers of a book (voices) are checked like the first", async () => {
  const main = { "liber-layer": "0.1", id: "audio", kind: "recording", rights: "public-domain", reader: "Karen Savage", page: "https://librivox.org/x/",
    chapters: { "ch-001.html": { src: "https://example.org/1.mp3" } } };
  const other = { ...main, id: "audio-x", reader: "Jane Doe", page: "https://example.org", licence: "CC BY 4.0" };
  const audio = async (voices, file) => (await rules(await run((m) => {
    const b = JSON.parse(m["book.json"]);
    b.layers = [...(b.layers || []), { id: "audio", kind: "audio", file: "layers/audio.json", title: "Read to me" }];
    m["book.json"] = JSON.stringify(b);
    m["layers/audio.json"] = JSON.stringify({ ...main, voices });
    if (file) m["layers/audio-x.json"] = JSON.stringify(file);
  }))).filter((r) => /chapters|audio-credit|media/.test(r));
  const x = { id: "x", label: "Jane Doe", file: "layers/audio-x.json" };
  assert.deepEqual(await audio([x], other), []);
  assert.deepEqual(await audio([x], { ...other, licence: undefined }), ["layers/audio-credit"]);
  assert.deepEqual(await audio([x], { ...other, chapters: { "ch-999.html": {} } }), ["layers/chapters"]);
  assert.deepEqual(await audio([{ id: "x", file: x.file }], other), ["layers/chapters"]);
  assert.ok((await audio([x])).includes("layers/media"));
});
