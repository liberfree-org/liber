// libercheck: validates a Liber book against Liber spec v0.1.
// The core runs anywhere (Node 18+, browsers): give it a "source" that lists files and reads them.
// Node folder and .liber sources live in node.mjs; the command line is cli.mjs.
// Licence: MIT. No packages.

import { readZip } from "./zip.mjs";

export const VERSION = "0.1.0";
export const SPEC = "0.1";
export const MIMETYPE = "application/vnd.liber+zip";

// Every rule libercheck applies. level: fail (the book is not valid), warn (should fix), info (worth knowing).
export const RULES = {
  // Package
  "package/book-json":      ["fail", "book.json exists and is valid JSON", "Add a book.json manifest at the top of the folder (see Spec: book.json manifest)."],
  "package/index-html":     ["fail", "index.html exists", "Add index.html: the title page that opens in any browser, with relative links only."],
  "package/names":          ["fail", "File and folder names are lowercase ASCII (a-z, 0-9, . _ - /)", "Rename the file: lowercase, no spaces or accents (my Cover.JPG -> cover.jpg)."],
  "package/chapter-names":  ["warn", "Chapter files are numbered with three digits", "Name chapters ch-001.html, ch-002.html ... so they sort in reading order."],
  "package/junk":           ["warn", "No system or hidden files", "Delete .DS_Store, Thumbs.db, __MACOSX and other hidden files before packing."],
  "package/size":           ["warn", "Package under 150 MB", "Shrink images (WebP or JPEG, about 1600 px) and stream long audio from a URL instead of packing it."],
  // .liber zip
  "zip/readable":           ["fail", "The .liber file is a readable zip", "Repack with tools/liber-pack.py."],
  "zip/mimetype":           ["fail", `mimetype is the first entry, stored uncompressed, and says ${MIMETYPE}`, "Repack with tools/liber-pack.py, which writes mimetype first and uncompressed."],
  "zip/paths":              ["fail", "No absolute paths, .. or backslashes in the zip", "Zip the folder's contents with relative paths (tools/liber-pack.py)."],
  "zip/wrapped":            ["fail", "Files sit at the top of the zip, not inside one extra folder", "Zip the contents of the book folder, not the folder itself."],
  "zip/stale":              ["fail", "The .liber file matches its source folder", "The folder changed after packing: repack with tools/liber-pack.py <folder>."],
  // Manifest
  "manifest/required":      ["fail", "book.json has liber, id, title, authors, language, edition, rights, chapters", "Add the missing field (see Spec: book.json manifest)."],
  "manifest/version":       ["fail", "liber is a supported spec version (0.x)", 'Set "liber": "0.1".'],
  "manifest/id":            ["warn", "id is a permanent URN", 'Use "urn:liber:<slug>:<edition-line>", e.g. urn:liber:pride-and-prejudice:standard-ebooks. Never change it.'],
  "manifest/authors":       ["fail", "authors is a list of {name, role}", 'Write "authors": [{"name": "Jane Austen", "role": "author"}].'],
  "manifest/language":      ["fail", "language is a BCP 47 tag", 'Use a tag such as "en", "en-GB" or "fr".'],
  "manifest/edition":       ["warn", "edition is the build date, YYYY-MM-DD", 'Set "edition" to the date of this build, e.g. "2026-12-11".'],
  "manifest/rights":        ["warn", "rights is public-domain, all-rights-reserved or a licence name", 'Use "public-domain", "all-rights-reserved" or an SPDX name such as "CC-BY-4.0".'],
  "manifest/chapters":      ["fail", "chapters is a non-empty reading order of existing files, each with a title", "List every chapter once, in order, as {\"file\": \"ch-001.html\", \"title\": \"Chapter 1\"}."],
  "manifest/words":         ["warn", "Chapter word counts are present and roughly right", "Rebuild book.json so each chapter's words matches its text (the converter does this)."],
  "manifest/files":         ["fail", "Files named in book.json exist (cover, extras, layers)", "Add the file or fix the path in book.json."],
  "manifest/layer-ids":     ["fail", "Layer ids in book.json are unique", "Give each layer its own id."],
  "manifest/cover":         ["warn", "The book has a raster cover (JPEG or PNG) named in book.json", 'Make one with tools/covers/make-covers.mjs <slug>, or add images/cover.jpg (2:3, at least 600 x 900) and set "cover" in book.json. Reading apps cannot show SVG covers.'],
  "rights/cover-credit":    ["warn", "Cover art is credited in book.json coverArt", 'Add "coverArt": {"title", "artist", "year", "source", "licence"}. Type-only covers need no credit: set "coverArt": null.'],
  "manifest/byline":        ["warn", "A chapter's author and the book's byline, when present, are text", 'Give a story its own author as "author": "Charles Dickens" (or a list of names); a short book-wide credit as "byline": "Dickens, Gaskell and others".'],
  "manifest/label":         ["warn", "A chapter label, when present, is short text", 'Use a label such as "Act 2" (plays only, at the publisher\'s choice).'],
  // Content
  "content/banned":         ["fail", "No forms, iframes, objects or embeds", "Remove the element: books must read the same offline and cannot collect data."],
  "content/script":         ["fail", "No inline or remote scripts", "Remove the script. Only an optional script file from inside the package is allowed, and the book must read without it."],
  "content/optional-script":["info", "Uses an optional script from the package", "Fine, as long as the book still reads with scripts off."],
  "content/remote":         ["fail", "No remote resources (fonts, images, styles from another site)", "Copy the file into the package and link it relatively."],
  "content/links":          ["fail", "Internal links resolve to a real file and paragraph", "Fix the link or the ID it points to."],
  "content/root-links":     ["warn", "Links are relative, not site-absolute (/...)", "Use a relative link (images/x.jpg, not /images/x.jpg) so the book works from disk and any host."],
  "content/doctype":        ["warn", "Chapters are HTML5 with <!doctype html> and UTF-8", 'Start the file with <!doctype html> and <meta charset="utf-8">.'],
  "content/source-branding":["fail", "No source branding in the text (Project Gutenberg, Standard Ebooks)", "Remove the source's name from the chapter text; credit the source in book.json \"source\" instead."],
  "content/chapter-size":   ["warn", "Chapters are a sensible size for phones", "Split very long chapters (over 40,000 words) or merge near-empty ones."],
  // Paragraph IDs
  "ids/missing":            ["fail", "Every paragraph and quote with text has an ID", "Give it the next free ID, e.g. c012-p0046. Never renumber existing IDs."],
  "ids/heading":            ["warn", "Headings inside a chapter have IDs", "Give the heading an ID (c012-h2, or the next block number) so it can be linked and shared."],
  "ids/duplicate":          ["fail", "IDs are unique across the book", "Give the second one a new ID (e.g. add a suffix: c012-p0045b)."],
  "ids/pattern":            ["warn", "Paragraph IDs follow c###-p#### (suffix a-z allowed)", "Use the pattern c012-p0045; split paragraphs get c012-p0045b."],
  "ids/figure":             ["fail", "Every picture that is content has an ID", 'A <figure> with a picture in a chapter is a block like a paragraph: give it the next paragraph ID, e.g. <figure id="c004-p0012">.'],
  "ids/poem-lines":         ["fail", "Every poem line (span.line) has its own ID", "Give each line an ID inside its stanza's: c012-p0003-l02."],
  "ids/frozen":             ["fail", "Published IDs never vanish", "Put the paragraph back under its old ID. IDs are permanent: shared links point at them."],
  "ids/changed":            ["info", "Some paragraphs changed text under the same ID", "Fine for typo fixes. If a paragraph was replaced, give the new text a new ID."],
  // Layers
  "layers/json":            ["fail", "Layer files are valid JSON", "Fix the JSON syntax."],
  "layers/anchors":         ["fail", "Layer items point at real paragraph IDs", "Fix the \"at\" value, or rebuild the layer from phrases (tools/liber-extensions.py does this for extensions)."],
  "layers/quote":           ["warn", "A note's quoted phrase is in its paragraph", "Copy the phrase exactly from the paragraph, or move the note to the right paragraph."],
  "layers/ai-label":        ["fail", "Every layer says whether AI made it", 'Add "ai": true or false to the layer (and to its entry in book.json). AI content is always labelled.'],
  "layers/ai-wording":      ["warn", "AI layers say so in words", 'Say who made it in "by", e.g. "Written by Claude (AI). Not yet reviewed by a person."'],
  "layers/ai-mismatch":     ["warn", "book.json and the layer file agree on ai", "Make \"ai\" the same in book.json and the layer file."],
  "layers/licence":         ["warn", "Layers state a licence", 'Add "licence": "CC-BY-4.0", "CC0-1.0" or "public-domain".'],
  "layers/media":           ["fail", "Files a layer names exist in the package", "Add the file or fix the path."],
  "layers/outside-package": ["info", "Some layer files are served by the host, not packed", "Fine for streaming; offline readers won't have them."],
  "layers/chapters":        ["fail", "Per-chapter layer entries name real chapters", "Use chapter file names from book.json."],
  "layers/audio-credit":    ["warn", "A recording not from LibriVox has a licence", 'Give a recording not from LibriVox a "licence" (e.g. "CC BY 4.0" or "© 2026 Jane Doe") and, if wanted, a "source" to credit after the reader’s name (e.g. "Bookstream").'],
  // Pictures and rights
  "rights/picture-credit":  ["fail", "Every picture has a credit", 'Add "credit" to the item (artist, edition, year, "Public domain") or "by" to the layer.'],
  "rights/picture-date":    ["warn", "Pictures are from before 1929", "Only pre-1929 illustrations are allowed. Check the date and remove the picture if it is later."],
  "rights/public-domain":   ["fail", "Public-domain books were published 96 or more years ago", "US public domain covers works published 96 or more years ago (by 1931 in 2027). Fix \"published\" or \"rights\", or, for a later US book whose copyright was never renewed, add \"rightsRegion\": \"US\" and a \"rightsNote\" saying so."],
  "rights/uncredited-image":["warn", "Images in the package are used and credited", "Credit the image in a layer or a figure caption, or delete it if unused."],
  // Accessibility
  "a11y/lang":              ["warn", "Every page declares its language", '<html lang="en-GB">, matching book.json language.'],
  "a11y/lang-match":        ["warn", "Page language matches book.json", "Make <html lang> and book.json language the same (translations may differ)."],
  "a11y/title":             ["warn", "Every page has a <title>", "Add <title>Chapter 1 · Book title</title>."],
  "a11y/alt":               ["fail", "Every image has alt text", 'Add alt="what the picture shows" (alt="" only for decoration).'],
  "a11y/figure-alt":        ["fail", "Pictures that are content describe themselves", 'A figure with an ID is content, not decoration: its <img> needs alt text that says what the picture shows (and transcribes any words in it).'],
  "a11y/figure-caption":    ["warn", "Pictures that are content have a caption", "Add a <figcaption> (shown under the picture, and used on share cards)."],
  "a11y/viewport":          ["warn", "Pages set a phone viewport and allow zoom", 'Use <meta name="viewport" content="width=device-width, initial-scale=1"> without user-scalable=no.'],
  "a11y/heading":           ["warn", "Each chapter starts with a heading", "Begin the chapter with <h1> or <h2>."],
  // Liber-certified
  "certified/no-drm":       ["fail", "No DRM: nothing encrypted, nothing locked to an account", "Remove the encryption. Liber books always open anywhere; use ownership marks instead (Spec: Ownership marks)."],
  "certified/plain-start":  ["warn", "index.html links to the first chapter", "Add a plain link to the first chapter so any browser can start reading without the reader app."],
  // Extensions
  "extension/manifest":     ["fail", "extension.json has the required fields and an open licence", "See EXTENSIONS.md for the fields."],
  "extension/book":         ["fail", "The extension names a real book and points at its paragraphs", "Fix \"book\"/\"bookFolder\", then rebuild with tools/liber-extensions.py."],
};

const TEXT_EXT = /\.(html?|css|js|mjs|json|svg|txt|md|xml|geojson)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif|svg)$/i;
const MEDIA_EXT = /\.(jpe?g|png|webp|gif|avif|svg|mp3|m4a|ogg|opus|wav|mp4|webm|json|geojson|pmtiles|html)$/i;
const BLOCK_ID = /^c\d{3}-p\d{4}[a-z]?$/;
const dec = new TextDecoder();

const decodeEntities = (s) => s
  .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, "&");
// Same normalisation as the bulk pipeline's ID lock (tools/bulk/check_book.py): tags -> space, collapse whitespace.
const TEXT = (h) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const words = (h) => TEXT(h).replace(/↩/g, "").split(" ").filter(Boolean).length;
const attr = (attrs, name) => { const m = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")); return m ? (m[1] ?? m[2] ?? m[3]) : null; };
const stripComments = (h) => h.replace(/<!--[\s\S]*?-->/g, "");
const isUrl = (s) => /^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith("//");
const dirOf = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "");
function resolve(base, rel) {
  const parts = (dirOf(base) + rel).split("/");
  const out = [];
  for (const x of parts) { if (x === "..") out.pop(); else if (x !== "." && x !== "") out.push(x); }
  return out.join("/");
}
async function sha1(text) {
  const buf = await globalThis.crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- sources ----------

/** A source from a zip (.liber) held in memory. */
export function zipSource(name, bytes) {
  const z = readZip(bytes);
  const files = z.entries.filter((e) => !e.name.endsWith("/")).map((e) => e.name);
  return { kind: "liber", name, files, read: z.read, zip: z, bytes: bytes.length };
}

/** A source from an in-memory map {path: Uint8Array|string} (tests, browser folder drops). */
export function memorySource(name, map) {
  const enc = new TextEncoder();
  const files = Object.keys(map).sort();
  return { kind: "folder", name, files, read: async (p) => (typeof map[p] === "string" ? enc.encode(map[p]) : map[p]) };
}

// ---------- the check ----------

export async function check(src, opts = {}) {
  const results = [];
  let book;
  const add = (rule, file, message, level) => {
    const r = RULES[rule] || ["fail", rule, ""];
    results.push({ rule, level: level || r[0], file: file || null, message, fix: r[2] });
  };
  const files = new Set(src.files.filter((f) => !f.endsWith("/")));
  const text = async (p) => dec.decode(await src.read(p));
  const stats = { files: files.size, chapters: 0, ids: 0, words: 0, layers: 0, images: 0 };

  // Zip structure
  let root = "";
  if (src.kind === "liber") {
    checkZip(src, add, files);
    if (files.has("mimetype")) {
      const mt = (await text("mimetype")).trim();
      if (mt !== MIMETYPE) add("zip/mimetype", "mimetype", `mimetype says "${mt}".`);
    }
  }
  if (src.kind === "liber" && !files.has("book.json")) {
    const tops = new Set([...files].map((f) => f.split("/")[0]));
    const only = [...tops].filter((t) => t !== "mimetype");
    if (only.length === 1 && files.has(`${only[0]}/book.json`)) {
      add("zip/wrapped", null, `Everything is inside "${only[0]}/".`);
      root = only[0] + "/";
    }
  }
  const rel = (f) => (root && f.startsWith(root) ? f.slice(root.length) : f);
  const pkg = new Set([...files].filter((f) => !root || f.startsWith(root)).map(rel));
  const readRel = (p) => text(root + p);

  // Names, junk, size
  let size = 0;
  for (const f of pkg) {
    const base = f.split("/").pop();
    if (f === ".media.json") continue; // the media manifest (tools/media.mjs): kept in git, never packed
    if (/(^|\/)(\.|__MACOSX\/)/.test(f) || /^(thumbs\.db|desktop\.ini)$/i.test(base)) { add("package/junk", f, "System or hidden file."); continue; }
    if (f !== f.toLowerCase() || !/^[a-z0-9._/-]+$/.test(f)) add("package/names", f, "Name is not lowercase ASCII.");
    if (/(^|\/)(encryption\.xml|rights\.xml)$/i.test(f) || /\.(drm|lcpl)$/i.test(f)) add("certified/no-drm", f, "Looks like a DRM or encryption file.");
  }
  if (src.bytes && src.bytes > 150 * 1024 * 1024) add("package/size", null, `${Math.round(src.bytes / 1048576)} MB.`);

  // Manifest
  if (!pkg.has("book.json")) { add("package/book-json", null, "book.json is missing."); return finish(); }
  try { book = JSON.parse(await readRel("book.json")); } catch (e) { add("package/book-json", "book.json", `Not valid JSON: ${e.message}`); return finish(); }
  if (!pkg.has("index.html")) add("package/index-html", null, "index.html is missing.");
  checkManifest(book, pkg, add);

  const chapters = Array.isArray(book.chapters) ? book.chapters.filter((c) => c && typeof c.file === "string") : [];
  const chapterFiles = chapters.map((c) => c.file).filter((f) => pkg.has(f));
  stats.chapters = chapterFiles.length;

  // Read every HTML page once
  const html = new Map();
  for (const f of pkg) {
    if (!/\.html?$/i.test(f)) continue;
    try { html.set(f, stripComments(await readRel(f))); } catch (e) { add("zip/readable", f, e.message); }
  }
  const idsIn = new Map(); // file -> Set(ids)
  for (const [f, h] of html) idsIn.set(f, new Set([...h.matchAll(/\sid\s*=\s*["']([^"']+)["']/g)].map((m) => m[1])));

  // Content rules on every page; ID rules on chapters
  const seen = new Map();
  const blockText = new Map(); // id -> plain text (for quote checks)
  const lockHashes = {};
  const lang = (book.language || "").toLowerCase();
  const scriptsSeen = new Set();
  for (const [f, h] of html) {
    const isChapter = chapterFiles.includes(f);
    checkPage(f, h, isChapter, pkg, idsIn, add, lang, scriptsSeen);
    if (!isChapter) continue;
    const main = (h.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) || h.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i) || [, h])[1];
    let missing = 0, headings = 0, badPattern = [];
    for (const m of main.matchAll(/<(p|h[1-6]|blockquote)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi)) {
      const id = attr(m[2] || "", "id");
      const inner = m[3];
      if (!id) {
        if (m[1].toLowerCase() === "blockquote" && /\sid=/.test(inner)) continue;
        if (/^h/i.test(m[1])) { if (TEXT(inner)) headings++; continue; }
        if (TEXT(inner)) { if (!missing) add("ids/missing", f, `<${m[1]}> without ID: "${decodeEntities(TEXT(inner)).slice(0, 60)}"`); missing++; }
        continue;
      }
      if (m[1].toLowerCase() === "p" && !BLOCK_ID.test(id)) badPattern.push(id);
    }
    if (missing > 1) add("ids/missing", f, `${missing - 1} more without ID in this chapter.`);
    if (headings) add("ids/heading", f, `${headings} heading${headings > 1 ? "s" : ""} without an ID.`);
    if (badPattern.length) add("ids/pattern", f, `${badPattern.length} paragraph IDs off the pattern, e.g. ${badPattern.slice(0, 3).join(", ")}.`);
    // Pictures as content: a figure with a picture is a block with an ID, alt text and a caption.
    let figNoId = 0;
    for (const m of main.matchAll(/<figure(\s[^>]*)?>([\s\S]*?)<\/figure>/gi)) {
      const img = m[2].match(/<img\b([^>]*)>/i);
      if (!img) continue;
      const id = attr(m[1] || "", "id");
      if (!id) { figNoId++; continue; }
      if (!BLOCK_ID.test(id)) badPattern.push(id);
      if (!(attr(img[1], "alt") || "").trim()) add("a11y/figure-alt", f, `${id}: picture without a description.`);
      if (!/<figcaption\b/i.test(m[2])) add("a11y/figure-caption", f, `${id}: no caption.`);
    }
    if (figNoId) add("ids/figure", f, `${figNoId} picture${figNoId > 1 ? "s" : ""} in <figure> without an ID.`);
    for (const m of main.matchAll(/<span(\s[^>]*)>/gi)) {
      if (/class\s*=\s*["'][^"']*\bline\b/.test(m[1]) && !attr(m[1], "id")) { add("ids/poem-lines", f, "A poem line has no ID."); break; }
    }
    for (const m of h.matchAll(/\sid\s*=\s*["']([^"']+)["']/g)) {
      const id = m[1];
      if (seen.has(id)) add("ids/duplicate", f, seen.get(id) === f ? `${id} is used twice in this file.` : `${id} is also in ${seen.get(id)}.`);
      else seen.set(id, f);
    }
    // Text of every block with an ID (for layer quote checks)
    for (const re of [/<(p|h[1-6]|li|span|td|figcaption)(\s[^>]*\bid\s*=\s*["']([^"']+)["'][^>]*)>([\s\S]*?)<\/\1>/gi, /<(blockquote)(\s[^>]*\bid\s*=\s*["']([^"']+)["'][^>]*)>([\s\S]*?)<\/\1>/gi])
      for (const m of h.matchAll(re)) if (!blockText.has(m[3])) blockText.set(m[3], decodeEntities(TEXT(m[4])));
    // Words, as the pipeline counts them
    let w = 0;
    for (const m of main.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)) w += words(m[1]);
    stats.words += w;
    const ch = chapters.find((c) => c.file === f);
    if (ch.words == null) add("manifest/words", f, "No word count in book.json.");
    else if (Math.abs(ch.words - w) > 20 && Math.abs(ch.words - w) / Math.max(w, 1) > 0.15) add("manifest/words", f, `book.json says ${ch.words} words; the text has about ${w}.`);
    if (w > 40000) add("content/chapter-size", f, `${w} words in one chapter (slow paging on phones).`);
    if (w < 15 && ch.kind !== "notes" && !/<(img|svg|table)\b/i.test(main)) add("content/chapter-size", f, `Only ${w} words.`);
    if (/Standard Ebooks|Project Gutenberg/i.test(TEXT(main))) add("content/source-branding", f, "Names Project Gutenberg or Standard Ebooks in the text.");
    if (!/<h[12]\b/i.test(main)) add("a11y/heading", f, "No <h1> or <h2>.");
    // ID lock hashes: same regexes as tools/bulk/check_book.py, so existing locks stay valid.
    if (opts.hashIds) {
      for (const m of h.matchAll(/<p id="(c\d{3}-p\d+)"[^>]*>([\s\S]*?)<\/p>/g)) lockHashes[m[1]] = (await sha1(TEXT(m[2]))).slice(0, 10);
      for (const m of h.matchAll(/<span id="(c\d{3}-p\d+-l\d+)"[^>]*>([\s\S]*?)<\/span>/g)) lockHashes[m[1]] = (await sha1(TEXT(m[2]))).slice(0, 10);
      // A picture's identity is its image file: a new caption is a fix, a new picture is a new block.
      for (const m of h.matchAll(/<figure\b[^>]*\bid="(c\d{3}-p\d+)"[^>]*>[\s\S]*?<img\b([^>]*)>/g)) lockHashes[m[1]] = (await sha1("img:" + (attr(m[2], "src") || ""))).slice(0, 10);
    }
  }
  stats.ids = seen.size;
  if (scriptsSeen.size) add("content/optional-script", null, `Chapters load ${[...scriptsSeen].join(", ")}.`);

  // Published IDs never vanish
  if (opts.lock) {
    const now = opts.hashIds ? lockHashes : null;
    const gone = Object.keys(opts.lock).filter((i) => !seen.has(i));
    if (gone.length) add("ids/frozen", null, `${gone.length} published IDs vanished, e.g. ${gone.slice(0, 3).join(", ")}.`);
    if (now) {
      const moved = Object.keys(opts.lock).filter((i) => now[i] && now[i] !== opts.lock[i]);
      if (moved.length) add("ids/changed", null, `${moved.length} paragraphs changed text under the same ID.`);
    }
  }

  // index.html should start the reading
  if (html.has("index.html") && chapterFiles[0] && !new RegExp(`href=["']${chapterFiles[0].replace(/[.]/g, "\\.")}(#[^"']*)?["']`).test(html.get("index.html")))
    add("certified/plain-start", "index.html", `No link to ${chapterFiles[0]}.`);

  // Layers
  const anchorIds = new Set(); for (const f of chapterFiles) for (const i of idsIn.get(f)) anchorIds.add(i);
  const credited = new Set();
  const layerEntries = Array.isArray(book.layers) ? book.layers : [];
  stats.layers = layerEntries.length;
  for (const L of layerEntries) {
    if (!L || typeof L.file !== "string" || !pkg.has(L.file)) continue;
    let data;
    try { data = JSON.parse(await readRel(L.file)); } catch (e) { add("layers/json", L.file, e.message); continue; }
    await checkLayer(L, data, { pkg, readRel, add, anchorIds, blockText, chapterFiles, credited });
  }

  // Pictures: cover, <img> in pages and layer credits count as use
  if (book.cover) credited.add(book.cover);
  for (const [f, h] of html) for (const m of h.matchAll(/<img\b([^>]*)>/gi)) { const s = attr(m[1], "src"); if (s && !isUrl(s)) credited.add(resolve(f, s.split("#")[0])); }
  const images = [...pkg].filter((f) => IMAGE_EXT.test(f) && !/(^|\/)(lib|icons?)\//.test(f) && !/^map\//.test(f));
  stats.images = images.length;
  const unused = images.filter((f) => !credited.has(f));
  if (unused.length) add("rights/uncredited-image", null, `${unused.length} images are not used by any page or layer, e.g. ${unused.slice(0, 3).join(", ")}.`);

  // Rights
  const year = parseInt(String(book.published ?? "").match(/\d{3,4}/)?.[0] ?? "", 10);
  // US public domain runs 95 years from publication and opens each 1 January (1931 books on 1 Jan 2027).
  const lastPD = new Date().getUTCFullYear() - 96;
  // A book published after that is US public domain only if its copyright was never renewed; it must say so
  // ("rightsRegion": "US" plus a "rightsNote" naming the non-renewal) and is sold flagged US-only.
  const usNonRenewal = book.rightsRegion === "US" && /renew/i.test(String(book.rightsNote ?? ""));
  if (book.rights === "public-domain" && year > lastPD && !usNonRenewal) add("rights/public-domain", "book.json", `Published ${year} but marked public-domain.`);
  for (const k of ["drm", "encryption", "license-key", "licenseKey"]) if (k in book) add("certified/no-drm", "book.json", `book.json has "${k}".`);

  return finish();

  function finish() {
    const order = { fail: 0, warn: 1, info: 2 };
    results.sort((a, b) => order[a.level] - order[b.level] || (a.file || "").localeCompare(b.file || ""));
    const counts = { fail: 0, warn: 0, info: 0 };
    for (const r of results) counts[r.level]++;
    const status = counts.fail ? "fail" : opts.strict && counts.warn ? "fail" : "pass";
    return {
      libercheck: VERSION, spec: SPEC, target: src.name, kind: src.kind, status, counts,
      book: book ? { id: book.id, title: book.title, edition: book.edition } : null,
      stats, results, ...(opts.hashIds ? { ids: lockHashes } : {}),
    };
  }
}

function checkZip(src, add, files) {
  const z = src.zip;
  const first = z.entries[0];
  if (!first || first.name !== "mimetype") add("zip/mimetype", null, `First entry is ${first ? first.name : "nothing"}, not mimetype.`);
  else if (first.method !== 0 || (z.first && z.first.extra)) add("zip/mimetype", "mimetype", first.method !== 0 ? "mimetype is compressed." : "mimetype has an extra field.");
  for (const e of z.entries) {
    if (e.name.startsWith("/") || e.name.includes("\\") || e.name.split("/").includes("..")) add("zip/paths", e.name, "Unsafe path.");
    if (e.flags & 1) add("certified/no-drm", e.name, "Entry is encrypted.");
  }
}

function checkManifest(b, pkg, add) {
  const req = ["liber", "id", "title", "authors", "language", "edition", "rights", "chapters"];
  for (const k of req) if (!(k in b)) add("manifest/required", "book.json", `Missing "${k}".`);
  if ("liber" in b && !/^0\.\d+$/.test(String(b.liber))) add("manifest/version", "book.json", `liber is "${b.liber}".`);
  if (typeof b.id === "string" && !/^urn:liber:[a-z0-9-]+(:[a-z0-9-]+)*$/.test(b.id)) add("manifest/id", "book.json", `id is "${b.id}".`);
  if ("authors" in b && (!Array.isArray(b.authors) || !b.authors.length || b.authors.some((a) => !a || typeof a.name !== "string" || !a.name.trim())))
    add("manifest/authors", "book.json", "authors must be a non-empty list of {name, role}.");
  for (const k of ["byline", "coverAuthor"]) if (k in b && !(typeof b[k] === "string" && b[k].trim() && b[k].length <= 80)) add("manifest/byline", "book.json", `${k} should be short text (80 characters at most).`);
  if ("language" in b && !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(String(b.language))) add("manifest/language", "book.json", `language is "${b.language}".`);
  if ("edition" in b && !/^\d{4}-\d{2}-\d{2}$/.test(String(b.edition))) add("manifest/edition", "book.json", `edition is "${b.edition}".`);
  if ("rights" in b && !/^(public-domain|all-rights-reserved|CC0-1\.0|CC-BY(-SA|-NC|-ND|-NC-SA|-NC-ND)?-\d\.\d|[A-Za-z0-9.+-]+)$/.test(String(b.rights))) add("manifest/rights", "book.json", `rights is "${b.rights}".`);
  if ("chapters" in b) {
    if (!Array.isArray(b.chapters) || !b.chapters.length) add("manifest/chapters", "book.json", "chapters is empty.");
    else {
      const seen = new Set();
      b.chapters.forEach((c, i) => {
        if (!c || typeof c.file !== "string") { add("manifest/chapters", "book.json", `Chapter ${i + 1} has no file.`); return; }
        if (!pkg.has(c.file)) add("manifest/chapters", "book.json", `Chapter file missing: ${c.file}.`);
        if (seen.has(c.file)) add("manifest/chapters", "book.json", `${c.file} is listed twice.`);
        seen.add(c.file);
        if (!c.title || typeof c.title !== "string") add("manifest/chapters", "book.json", `${c.file} has no title.`);
        if ("author" in c && !(typeof c.author === "string" && c.author.trim()) && !(Array.isArray(c.author) && c.author.length && c.author.every((a) => typeof a === "string" && a.trim())))
          add("manifest/byline", "book.json", `${c.file}: author should be a name or a list of names.`);
        if ("label" in c && (typeof c.label !== "string" || c.label.length > 40)) add("manifest/label", "book.json", `${c.file}: label should be short text.`);
        if (!/^ch-\d{3}\.html$/.test(c.file) && c.kind !== "notes") add("package/chapter-names", c.file, "Not named ch-###.html.");
      });
    }
  }
  if (b.cover && !pkg.has(b.cover)) add("manifest/files", "book.json", `cover not found: ${b.cover}.`);
  if (!b.cover) add("manifest/cover", "book.json", "No cover.");
  else if (!/\.(jpe?g|png)$/i.test(b.cover)) add("manifest/cover", "book.json", `${b.cover} is not JPEG or PNG.`);
  if (b.cover && !("coverArt" in b)) add("rights/cover-credit", "book.json", "No coverArt credit.");
  else if (b.coverArt && (!b.coverArt.artist || !b.coverArt.licence)) add("rights/cover-credit", "book.json", "coverArt needs at least artist and licence.");
  else if (b.coverArt && /^\d{4}/.test(String(b.coverArt.year)) && parseInt(b.coverArt.year, 10) >= 1929) add("rights/picture-date", "book.json", `Cover art dated ${b.coverArt.year}.`);
  for (const x of b.extras || []) if (x && x.file && !pkg.has(x.file)) add("manifest/files", "book.json", `extra not found: ${x.file}.`);
  const lids = new Set();
  for (const L of b.layers || []) {
    if (!L || !L.file) { add("manifest/files", "book.json", "A layer has no file."); continue; }
    if (!pkg.has(L.file)) add("manifest/files", "book.json", `layer file not found: ${L.file}.`);
    if (lids.has(L.id)) add("manifest/layer-ids", "book.json", `Layer id "${L.id}" is used twice.`);
    lids.add(L.id);
  }
}

function checkPage(f, h, isChapter, pkg, idsIn, add, lang, scriptsSeen) {
  if (/<(form|iframe|object|embed)\b/i.test(h)) add("content/banned", f, "Has a form, iframe, object or embed.");
  for (const m of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const s = attr(m[1], "src");
    if (!s) { if (m[2].trim() && !/type\s*=\s*["']application\/(ld\+)?json/i.test(m[1])) add("content/script", f, "Inline script."); }
    else if (isUrl(s)) add("content/script", f, `Remote script: ${s}`);
    else if (!pkg.has(resolve(f, s))) add("content/script", f, `Script file not in the package: ${s}`);
    else if (isChapter) scriptsSeen.add(s);
  }
  for (const m of h.matchAll(/<(link|img|source|audio|video|image|use|track)\b([^>]*)>/gi)) {
    const a = m[2];
    const ref = attr(a, "src") || attr(a, "href") || attr(a, "xlink:href");
    if (!ref) continue;
    if (/^(https?:)?\/\//i.test(ref)) {
      if (m[1].toLowerCase() === "link" && !/stylesheet|icon|preload|manifest/i.test(attr(a, "rel") || "")) continue;
      add("content/remote", f, `Loads ${ref}`);
    }
  }
  if (/(@import|url\()\s*["']?(https?:)?\/\//i.test((h.match(/<style\b[^>]*>([\s\S]*?)<\/style>/gi) || []).join("") + (h.match(/style\s*=\s*"[^"]*"/gi) || []).join(""))) add("content/remote", f, "CSS loads a remote file.");
  // Links
  for (const m of h.matchAll(/<(a|link|img|source|audio|video|script)\b([^>]*)>/gi)) {
    const ref = attr(m[2], "href") || attr(m[2], "src");
    if (!ref || isUrl(ref) || ref.startsWith("data:")) continue;
    if (ref.startsWith("/")) { add("content/root-links", f, `Links to ${ref}.`); continue; }
    const [path, frag] = ref.split("#");
    const target = path ? resolve(f, decodeURI(path.split("?")[0])) : f;
    if (path && !pkg.has(target)) { if (!/\/$/.test(path)) add("content/links", f, `Link to missing file ${ref}.`); continue; }
    if (frag && idsIn.has(target) && !idsIn.get(target).has(decodeURIComponent(frag)) && !/^(end|top|main|content)$/.test(frag))
      add("content/links", f, `Link to missing ID ${ref}.`);
  }
  // Basics
  if (!/^\s*<!doctype html>/i.test(h) || !/<meta\s+charset\s*=\s*["']?utf-8/i.test(h)) add("content/doctype", f, "Missing <!doctype html> or UTF-8 charset.");
  const htmlTag = h.match(/<html\b([^>]*)>/i);
  const pageLang = htmlTag ? attr(htmlTag[1], "lang") : null;
  if (!pageLang) add("a11y/lang", f, "<html> has no lang.");
  else if (lang && pageLang.toLowerCase().split("-")[0] !== lang.split("-")[0]) add("a11y/lang-match", f, `lang="${pageLang}", book.json says "${lang}".`);
  if (!/<title>[^<]+<\/title>/i.test(h)) add("a11y/title", f, "No <title>.");
  const vp = h.match(/<meta\s+name\s*=\s*["']viewport["'][^>]*>/i);
  if (!vp) add("a11y/viewport", f, "No viewport meta.");
  else if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/i.test(vp[0])) add("a11y/viewport", f, "Blocks zooming.");
  for (const m of h.matchAll(/<img\b([^>]*)>/gi)) if (attr(m[1], "alt") === null) { add("a11y/alt", f, `Image without alt: ${attr(m[1], "src")}`); }
}

async function checkLayer(L, data, ctx) {
  const { pkg, readRel, add, anchorIds, blockText, chapterFiles, credited } = ctx;
  const f = L.file;
  if (typeof data !== "object" || !data) { add("layers/json", f, "Not a JSON object."); return; }
  // AI label: "ai" boolean, or generated-by (spec), or a human recording ("reader"/voice.kind)
  const human = data.kind === "recording" && (data.reader || data.voice);
  const gen = data["generated-by"] || (data.voice && data.voice.kind);
  const aiFlag = typeof data.ai === "boolean" ? data.ai : gen ? gen !== "human" : human ? false : null;
  if (aiFlag === null) add("layers/ai-label", f, 'No "ai" (or "generated-by").');
  if (aiFlag && !/\b(AI|Claude|machine|generated|automatic)/i.test(`${data.by || ""} ${data.description || ""} ${data.note || ""}`)) add("layers/ai-wording", f, '"by" does not say an AI made it.');
  if (aiFlag !== null && typeof L.ai === "boolean" && L.ai !== aiFlag) add("layers/ai-mismatch", f, `book.json says ai: ${L.ai}, the layer says ${aiFlag}.`);
  if (aiFlag && L.ai === undefined) add("layers/ai-mismatch", "book.json", `Layer "${L.id}" is AI-made but its book.json entry has no "ai": true, so readers can't label it.`);
  if (!data.licence && !data.license && !data.rights) add("layers/licence", f, "No licence.");

  const badAnchors = [], badQuotes = [], missingFiles = new Set(), outside = new Set();
  const pictureNoCredit = [], lateYears = new Set();
  const layerBy = String(data.by || "");
  for (const y of layerBy.matchAll(/\b(1[89]\d\d|20\d\d)\b/g)) if (+y[1] >= 1929 && /illustrat|drawing|engrav|plate|photo|picture|painting|map/i.test(layerBy) && data.kind === "plates") lateYears.add(y[1]);
  const walked = new Set([f]);

  async function walk(v, file, key, item) {
    if (Array.isArray(v)) { for (const x of v) await walk(x, file, null, x && typeof x === "object" && !Array.isArray(x) ? x : item); return; }
    if (v && typeof v === "object") {
      const isPicture = ["full", "thumb", "image", "src"].some((k) => typeof v[k] === "string" && IMAGE_EXT.test(v[k]) && !isUrl(v[k]));
      if (isPicture) {
        if (!v.credit && !layerBy) pictureNoCredit.push(v.full || v.image || v.src || v.thumb);
        for (const y of String(v.credit || "").matchAll(/\b(1[89]\d\d|20\d\d)\b/g)) if (+y[1] >= 1929) lateYears.add(y[1]);
        for (const k of ["full", "thumb", "image", "src"]) if (typeof v[k] === "string" && !isUrl(v[k])) credited.add(v[k].replace(/^\.\//, ""));
      }
      if (typeof v.at === "string" && typeof v.quote === "string" && blockText.has(v.at)) {
        const norm = (s) => s.replace(/\s+/g, " ").trim();
        if (!norm(blockText.get(v.at)).includes(norm(v.quote))) badQuotes.push(`${v.at}: "${v.quote.slice(0, 40)}"`);
      }
      for (const [k, x] of Object.entries(v)) await walk(x, file, k, v);
      return;
    }
    if (typeof v !== "string") return;
    if ((key === "at" || key === "first") && /^c\d{3}/.test(v) && !anchorIds.has(v)) badAnchors.push(v);
    if ((key === "from" || key === "to") && /^c\d{3}-/.test(v) && !anchorIds.has(v)) badAnchors.push(v);
    if (!isUrl(v) && MEDIA_EXT.test(v) && !/\s/.test(v) && v.length < 200 && key !== "title" && key !== "text" && key !== "about") {
      if (v.startsWith("/")) { outside.add(v); return; }
      const p = v.replace(/^\.\//, "");
      if (!pkg.has(p)) { missingFiles.add(p); return; }
      if (/\.json$/i.test(p) && p.startsWith("layers/") && !walked.has(p)) {
        walked.add(p);
        try { await walk(JSON.parse(await readRel(p)), p, null, null); } catch (e) { add("layers/json", p, e.message); }
      }
    }
  }
  // People (and families) limited to some chapters, as in an anthology: "in" lists chapter files
  const scoped = [...(Array.isArray(data.items) ? data.items : []), ...(Array.isArray(data.families) ? data.families : [])].filter((x) => x && "in" in x);
  const badIn = scoped.filter((x) => !Array.isArray(x.in) || x.in.some((c) => !chapterFiles.includes(c))).map((x) => x.id || "?");
  if (badIn.length) add("layers/chapters", f, `"in" must list chapter files: ${badIn.slice(0, 3).join(", ")}.`);
  // Per-chapter maps (audio): keys must be chapter files
  const checkChapters = (data, f) => {
    if (data.chapters && typeof data.chapters === "object" && !Array.isArray(data.chapters)) {
      const bad = Object.keys(data.chapters).filter((k) => /\.html$/.test(k) && !chapterFiles.includes(k));
      if (bad.length) add("layers/chapters", f, `Unknown chapters: ${bad.slice(0, 3).join(", ")}.`);
      // Several recordings (an anthology): each chapter's "rec" points into "recordings", which credit a reader.
      const recs = Array.isArray(data.recordings) ? data.recordings : null;
      if (recs && recs.some((r) => !r || typeof r.reader !== "string" || !r.reader.trim())) add("layers/chapters", f, "Every entry in recordings needs a reader.");
      // A recording names its source ("" for none; left out, it is LibriVox when its page or archive is, else none)
      // and, when not LibriVox, a licence.
      if (data.kind === "recording") {
        for (const r of [data, ...(recs || [])].filter(Boolean)) {
          if ("source" in r && typeof r.source !== "string") { add("layers/audio-credit", f, '"source" must be text ("" for none).'); continue; }
          const lv = /librivox/i.test(`${r.page || data.page || ""} ${r.archive || data.archive || ""}`);
          const source = "source" in r ? r.source : "source" in data ? data.source : lv ? "LibriVox" : "";
          if (!/^librivox$/i.test(source) && !r.licence && !r.license && !data.licence && !data.license) add("layers/audio-credit", f, `${r.reader || "A recording"} is not from LibriVox, so it needs a "licence" (e.g. "CC BY 4.0" or "© 2026 Jane Doe").`);
        }
      }
      const badRec = Object.entries(data.chapters).filter(([, c]) => c && "rec" in c && !(recs && Number.isInteger(c.rec) && recs[c.rec])).map(([k]) => k);
      if (badRec.length) add("layers/chapters", f, `"rec" points to no recording: ${badRec.slice(0, 3).join(", ")}.`);
    }
  };
  checkChapters(data, f);
  // Other readers of the same book: "voices" [{id, label, lang, file}], each file in the shape of this layer
  if (data.kind === "recording" && "voices" in data) {
    const voices = Array.isArray(data.voices) ? data.voices : [], ids = new Set();
    if (!voices.length) add("layers/chapters", f, '"voices" must list the other readers.');
    for (const v of voices) {
      if (!v || !["id", "label", "file"].every((k) => typeof v[k] === "string" && v[k].trim())) { add("layers/chapters", f, "Every entry in voices needs an id, a label and a file."); continue; }
      if (ids.has(v.id)) add("layers/chapters", f, `Two voices have the id "${v.id}".`);
      ids.add(v.id);
      if (!pkg.has(v.file)) continue;   // reported with the missing files below
      let d;
      try { d = JSON.parse(await readRel(v.file)); } catch { continue; }   // reported by the walk below
      if (!d || d.kind !== "recording" || typeof d.reader !== "string" || !d.reader.trim() || !d.chapters) add("layers/chapters", v.file, 'A voice needs "kind": "recording", a reader and chapters.');
      else checkChapters(d, v.file);
    }
  }
  await walk(data, f, null, null);
  if (badAnchors.length) add("layers/anchors", f, `${badAnchors.length} ${badAnchors.length > 1 ? "items point" : "item points"} at IDs that don't exist, e.g. ${[...new Set(badAnchors)].slice(0, 3).join(", ")}.`);
  if (badQuotes.length) add("layers/quote", f, `${badQuotes.length} quoted phrases are not in their paragraph, e.g. ${badQuotes[0]}.`);
  if (missingFiles.size) add("layers/media", f, `${missingFiles.size} files not in the package, e.g. ${[...missingFiles].slice(0, 3).join(", ")}.`);
  if (outside.size) add("layers/outside-package", f, `Served by the host: ${[...outside].slice(0, 3).join(", ")}.`);
  if (pictureNoCredit.length) add("rights/picture-credit", f, `${pictureNoCredit.length} pictures without a credit, e.g. ${pictureNoCredit[0]}.`);
  if (lateYears.size) add("rights/picture-date", f, `Credits mention ${[...lateYears].join(", ")}.`);
}

// ---------- extensions ----------

/** Check books/extensions/<id>/ (extension.json + built layer.json) against its book's IDs. */
export async function checkExtension(ext, bookSrc) {
  const results = [];
  const add = (rule, file, message, level) => { const r = RULES[rule]; results.push({ rule, level: level || r[0], file, message, fix: r[2] }); };
  let e, layer, book;
  try { e = JSON.parse(dec.decode(await ext.read("extension.json"))); } catch (err) { add("extension/manifest", "extension.json", `Missing or invalid: ${err.message}`); }
  if (e) {
    for (const k of ["liber-extension", "id", "title", "description", "by", "ai", "licence", "book", "bookFolder", "kind"]) if (!(k in e)) add("extension/manifest", "extension.json", `Missing "${k}".`);
    if (e.licence && !["CC-BY-4.0", "CC0-1.0", "public-domain"].includes(e.licence)) add("extension/manifest", "extension.json", `licence "${e.licence}" is not allowed.`);
    if ("ai" in e && typeof e.ai !== "boolean") add("layers/ai-label", "extension.json", '"ai" must be true or false.');
    if (e.ai && !/\b(AI|Claude|machine)/i.test(`${e.by} ${e.description}`)) add("layers/ai-wording", "extension.json", '"by" does not say an AI made it.');
    if (/https?:\/\//i.test(JSON.stringify(e.notes || e.translation || []))) add("extension/manifest", "extension.json", "Contains links; extensions may not link to stores or trackers.", "warn");
  }
  try { layer = JSON.parse(dec.decode(await ext.read("layer.json"))); } catch { add("extension/book", "layer.json", "layer.json missing: run python3 tools/liber-extensions.py."); }
  if (bookSrc) {
    try { book = JSON.parse(dec.decode(await bookSrc.read("book.json"))); } catch { add("extension/book", null, `Book folder "${e && e.bookFolder}" not found.`); }
    if (book && e && book.id !== e.book) add("extension/book", "extension.json", `book is "${e.book}" but ${e.bookFolder}/book.json id is "${book.id}".`);
    if (book && layer) {
      const ids = new Set();
      for (const c of book.chapters || []) {
        try { for (const m of dec.decode(await bookSrc.read(c.file)).matchAll(/\sid="([^"]+)"/g)) ids.add(m[1]); } catch {}
      }
      const bad = [];
      const walk = (v, k) => { if (Array.isArray(v)) v.forEach((x) => walk(x)); else if (v && typeof v === "object") Object.entries(v).forEach(([kk, x]) => walk(x, kk)); else if (k === "at" && typeof v === "string" && !ids.has(v)) bad.push(v); };
      walk(layer);
      if (bad.length) add("layers/anchors", "layer.json", `${bad.length} items point at IDs not in the book, e.g. ${bad.slice(0, 3).join(", ")}.`);
    }
  }
  const counts = { fail: 0, warn: 0, info: 0 };
  for (const r of results) counts[r.level]++;
  return { libercheck: VERSION, spec: SPEC, target: ext.name, kind: "extension", status: counts.fail ? "fail" : "pass", counts, book: e ? { id: e.book, title: e.title } : null, results };
}

/** Compare a folder source with its packed .liber: same files, same bytes. */
export async function compareSources(folder, liber) {
  /* Narration audio (mp3, m4a) and film clips (mp4) stream from the media host and are never packed (tools/liber-pack.mjs). */
  const a = new Set(folder.files.filter((f) => f !== "mimetype" && !/(^|\/)\./.test(f) && !/\.(mp3|m4a|mp4)$/i.test(f)));
  const b = new Set(liber.files.filter((f) => f !== "mimetype"));
  const onlyFolder = [...a].filter((f) => !b.has(f));
  const onlyZip = [...b].filter((f) => !a.has(f));
  const differ = [];
  for (const f of a) {
    if (!b.has(f)) continue;
    const [x, y] = await Promise.all([folder.read(f), liber.read(f)]);
    if (x.length !== y.length || x.some((v, i) => v !== y[i])) differ.push(f);
  }
  return { onlyFolder, onlyZip, differ, same: !onlyFolder.length && !onlyZip.length && !differ.length };
}

// ---------- report ----------

export function formatText(rep, { verbose = false } = {}) {
  const icon = { fail: "FAIL", warn: "warn", info: "info" };
  const head = rep.status === "pass" ? (rep.counts.warn ? `PASS with ${rep.counts.warn} warning${rep.counts.warn > 1 ? "s" : ""}` : "PASS") : `FAIL (${rep.counts.fail} error${rep.counts.fail > 1 ? "s" : ""})`;
  const t = rep.book && rep.book.title ? `${rep.book.title} ` : "";
  const s = rep.stats ? ` · ${rep.stats.chapters} chapters, ${rep.stats.ids} IDs, ${rep.stats.words} words, ${rep.stats.layers} layers` : "";
  const lines = [`${head}  ${t}(${rep.target})${s}`];
  for (const r of rep.results) {
    if (r.level === "info" && !verbose) continue;
    lines.push(`  ${icon[r.level]}  ${r.rule}${r.file ? `  ${r.file}` : ""}: ${r.message}`);
    if (r.level !== "info") lines.push(`        fix: ${r.fix}`);
  }
  if (!verbose && rep.counts.info) lines.push(`  (${rep.counts.info} info notes hidden; --verbose shows them)`);
  return lines.join("\n");
}

export function rulesMarkdown() {
  const cell = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\|/g, "\\|");
  const rows = Object.entries(RULES).map(([id, [level, says, fix]]) => `| \`${id}\` | ${level} | ${cell(says)} | ${cell(fix)} |`);
  return ["| Rule | Level | Checks that | Fix |", "|---|---|---|---|", ...rows].join("\n");
}
