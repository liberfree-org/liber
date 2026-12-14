// Liber Studio: turn a manuscript model into a Liber book (spec v0.1): book.json, index.html,
// ch-001.html ..., stable paragraph IDs, images and an optional Notes layer from footnotes.
// Works in browsers and Node 18+, no packages. Licence: MIT, The Liber contributors.
//
// Model (what the importers in this folder produce):
//   { meta: { title, subtitle, authors: [name], language, description, published, rights, publisher },
//     chapters: [{ title, blocks: [Block] }],
//     images: Map<path, { bytes: Uint8Array, type }>,
//     warnings: [string] }
//   Block: { k: "p" | "h2" | "h3" | "quote" | "li" | "oli" | "pre" | "hr" | "fig",
//            html (safe inline HTML), text (plain), notes?: [{ at: offset in text, text }],
//            src?, alt?, caption? (figures) }

export const STUDIO_VERSION = "0.1.0";

export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const norm = (s) => String(s || "").normalize("NFC").replace(/[­​-‍]/g, "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
const words = (s) => (String(s || "").match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;

export function slugify(s) {
  return String(s || "my-book").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "") || "my-book";
}

export const RIGHTS = {
  "all-rights-reserved": "All rights reserved",
  "CC-BY-4.0": "Creative Commons Attribution 4.0 (CC BY 4.0)",
  "CC-BY-SA-4.0": "Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0)",
  "CC-BY-NC-4.0": "Creative Commons Attribution-NonCommercial 4.0 (CC BY-NC 4.0)",
  "CC-BY-NC-ND-4.0": "Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 (CC BY-NC-ND 4.0)",
  "CC0-1.0": "No rights reserved (CC0 1.0)",
  "public-domain": "Public domain",
};
const RIGHTS_URL = {
  "CC-BY-4.0": "https://creativecommons.org/licenses/by/4.0/", "CC-BY-SA-4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  "CC-BY-NC-4.0": "https://creativecommons.org/licenses/by-nc/4.0/", "CC-BY-NC-ND-4.0": "https://creativecommons.org/licenses/by-nc-nd/4.0/",
  "CC0-1.0": "https://creativecommons.org/publicdomain/zero/1.0/",
};

/** The IDs and texts of an earlier edition, so a revised draft keeps its links. prev: { id, chapters: [{ blocks: [{ id, text }] }] } */
function matchIds(chapters, prev) {
  const ids = chapters.map((c) => c.blocks.map(() => null));
  if (!prev) return { ids, kept: 0, removed: 0 };
  const old = [];
  prev.chapters.forEach((c, ci) => c.blocks.forEach((b, bi) => old.push({ ...b, ci, bi, key: norm(b.text), used: false })));
  const byKey = new Map();
  for (const o of old) if (o.key) (byKey.get(o.key) || byKey.set(o.key, []).get(o.key)).push(o);
  // 1. Same text, anywhere in the book: same ID (first unused match, in order).
  chapters.forEach((c, ci) => c.blocks.forEach((b, bi) => {
    const key = norm(b.text); if (!key) return;
    const o = (byKey.get(key) || []).find((x) => !x.used);
    if (o) { o.used = true; ids[ci][bi] = o.id; }
  }));
  // 2. Edited paragraphs: between two kept neighbours, pair leftovers in order when they still look alike.
  const sim = (a, b) => {
    const A = new Set(a.split(" ")), B = new Set(b.split(" "));
    let n = 0; for (const w of A) if (B.has(w)) n++;
    return n / Math.max(1, Math.min(A.size, B.size) + Math.abs(A.size - B.size) / 2);
  };
  const oldPos = new Map(old.map((o, i) => [o.id, i]));
  chapters.forEach((c, ci) => {
    let lastOld = -1;
    c.blocks.forEach((b, bi) => {
      if (ids[ci][bi]) { lastOld = oldPos.get(ids[ci][bi]); return; }
      const key = norm(b.text); if (!key) return;
      for (let j = lastOld + 1; j < old.length && j <= lastOld + 6; j++) {
        const o = old[j];
        if (o.used) continue;
        if (o.key && sim(o.key, key) >= 0.5) { o.used = true; ids[ci][bi] = o.id; lastOld = j; break; }
      }
    });
  });
  return { ids, kept: old.filter((o) => o.used).length, removed: old.filter((o) => !o.used && o.key).length, removedIds: old.filter((o) => !o.used && o.key).map((o) => o.id) };
}

function quoteFor(text, at) {
  // The few words just before the footnote mark, exactly as they are in the paragraph.
  const before = text.slice(0, at).replace(/\s+$/, "");
  if (!before) { const m = text.match(/^\s*(\S+(?:\s+\S+){0,4})/); return m ? m[1] : ""; }
  const m = before.match(/(\S+(?:\s+\S+){0,5})$/);
  return (m ? m[1] : before).replace(/^[“"‘'(\[]+/, "");
}

/**
 * Build the book. Returns { slug, files: Map<path, string|Uint8Array>, manifest, report }.
 * opts: { styleCss, readerJs (strings), cover: { bytes, type } | null, coverIsTypeOnly, prev (earlier edition), today: "YYYY-MM-DD", bookId }
 */
export function buildBook(model, opts = {}) {
  const meta = { ...model.meta };
  const title = (meta.title || "").trim() || "Untitled";
  const authors = (meta.authors || []).map((a) => String(a).trim()).filter(Boolean);
  const lang = (meta.language || "en").trim();
  const rights = meta.rights || "all-rights-reserved";
  const today = opts.today || new Date().toISOString().slice(0, 10);
  const year = String(meta.published || today.slice(0, 4));
  const slug = opts.slug || slugify(title);
  const chapters = model.chapters.filter((c) => c.blocks.length || c.title);
  const files = new Map();
  const report = { chapters: chapters.length, paragraphs: 0, words: 0, notes: 0, pictures: 0, keptIds: 0, newIds: 0, removedIds: 0, warnings: [...(model.warnings || [])] };

  const { ids, kept, removed, removedIds } = matchIds(chapters, opts.prev);
  report.keptIds = kept; report.removedIds = removed; report.removedIdList = removedIds || [];
  // Fresh IDs never reuse an old one, even a removed one: old links must not land on new text.
  const taken = new Set();
  if (opts.prev) for (const c of opts.prev.chapters) for (const b of c.blocks) taken.add(b.id);
  ids.forEach((row) => row.forEach((id) => id && taken.add(id)));

  const fileOf = (i) => `ch-${String(i + 1).padStart(3, "0")}.html`;
  const authorLine = authors.length > 1 ? authors.slice(0, -1).join(", ") + " and " + authors.at(-1) : authors[0] || "";
  const notes = [];
  const manifestChapters = [];

  chapters.forEach((c, ci) => {
    const cn = String(ci + 1).padStart(3, "0");
    let next = 1;
    const fresh = () => { let id; do id = `c${cn}-p${String(next++).padStart(4, "0")}`; while (taken.has(id)); taken.add(id); report.newIds++; return id; };
    const out = [];
    let list = null; // "ul" | "ol" while inside a list
    const closeList = () => { if (list) { out.push(`  </${list}>`); list = null; } };
    let wc = 0;
    c.blocks.forEach((b, bi) => {
      if (b.k === "hr") { closeList(); out.push('  <hr class="break">'); return; }
      const id = b.k === "fig" || norm(b.text) ? ids[ci][bi] || fresh() : null;
      if (!id) return;
      report.paragraphs++;
      wc += words(b.text);
      if (b.k === "li" || b.k === "oli") {
        const want = b.k === "li" ? "ul" : "ol";
        if (list !== want) { closeList(); out.push(`  <${want}>`); list = want; }
        out.push(`    <li id="${id}">${b.html}</li>`);
      } else {
        closeList();
        if (b.k === "h2" || b.k === "h3") out.push(`  <${b.k} id="${id}">${b.html}</${b.k}>`);
        else if (b.k === "quote") out.push(`  <blockquote id="${id}"><p>${b.html}</p></blockquote>`);
        else if (b.k === "pre") out.push(`  <p id="${id}" class="pre"><code>${b.html}</code></p>`);
        else if (b.k === "fig") {
          report.pictures++;
          out.push(`  <figure id="${id}"><img src="${esc(b.src)}" alt="${esc(b.alt || "")}" loading="lazy">${b.caption ? `<figcaption>${b.caption}</figcaption>` : ""}</figure>`);
        } else out.push(`  <p id="${id}"${b.cls ? ` class="${esc(b.cls)}"` : ""}>${b.html}</p>`);
      }
      for (const n of b.notes || []) {
        const quote = quoteFor(b.text, n.at);
        notes.push({ at: id, ...(quote ? { quote } : {}), text: n.text });
      }
    });
    closeList();
    report.words += wc;
    const ctitle = (c.title || "").trim() || `Chapter ${ci + 1}`;
    const prevF = ci ? fileOf(ci - 1) : "index.html", nextF = ci + 1 < chapters.length ? fileOf(ci + 1) : null;
    const nav = (where) => `<nav class="chapter-nav ${where}" aria-label="Chapters">${ci ? `<a href="${prevF}" rel="prev">‹ Previous</a>` : "<span></span>"}<a href="index.html">Contents</a>${nextF ? `<a href="${nextF}" rel="next">Next ›</a>` : where === "bottom" ? '<span class="the-end">The end</span>' : "<span></span>"}</nav>`;
    const body = `${nav("top")}\n<main>\n<section class="chapter" id="c${cn}">\n  <h1 id="c${cn}-h">${esc(ctitle)}</h1>\n${out.join("\n")}\n</section>\n</main>\n${nav("bottom")}`;
    files.set(fileOf(ci), page(lang, `${ctitle} · ${title}`, body, `<link rel="prev" href="${prevF}">\n${nextF ? `<link rel="next" href="${nextF}">\n` : ""}`));
    manifestChapters.push({ file: fileOf(ci), title: ctitle, words: wc });
  });
  if (!manifestChapters.length) throw new Error("The manuscript has no text.");

  // Pictures the chapters use.
  const used = new Set(chapters.flatMap((c) => c.blocks.filter((b) => b.k === "fig").map((b) => b.src)));
  for (const [p, im] of model.images || []) if (used.has(p)) files.set(p, im.bytes);

  // Cover.
  let cover = null;
  if (opts.cover && opts.cover.bytes) {
    cover = "images/cover." + (/png/.test(opts.cover.type) ? "png" : "jpg");
    files.set(cover, opts.cover.bytes);
  }

  const manifest = {
    liber: "0.1",
    id: opts.bookId || opts.prev?.id || `urn:liber:${slug}:${Math.random().toString(36).slice(2, 8)}`,
    title,
    ...(meta.subtitle ? { subtitle: meta.subtitle.trim() } : {}),
    authors: (authors.length ? authors : ["Anonymous"]).map((name) => ({ name, role: "author" })),
    language: lang,
    published: year,
    edition: today,
    rights,
    ...(meta.description ? { description: meta.description.trim() } : {}),
    ...(meta.publisher ? { publisher: meta.publisher.trim() } : {}),
    ...(cover ? { cover, coverArt: opts.coverIsTypeOnly ? null : { title, artist: (meta.coverArtist || "").trim() || authorLine || "The author", licence: rights } } : {}),
    made: `Liber Studio ${STUDIO_VERSION}`,
    chapters: manifestChapters,
  };
  if (notes.length) {
    report.notes = notes.length;
    manifest.layers = [{ id: "notes", file: "layers/notes.json", title: "Notes", about: `${authorLine ? authorLine + (/s$/i.test(authorLine) ? "’" : "’s") : "The author’s"} own notes. Tap an underlined phrase to read one.`, ai: false, on: true }];
    files.set("layers/notes.json", JSON.stringify({ "liber-layer": "0.1", kind: "notes", id: "notes", title: "Notes",
      description: "The author’s notes, from the footnotes of the manuscript.", by: authorLine || "The author", ai: false,
      licence: rights === "all-rights-reserved" ? "all-rights-reserved" : rights, items: notes }, null, 2) + "\n");
  }
  files.set("book.json", JSON.stringify(manifest, null, 2) + "\n");

  // Title page.
  const rightsText = rights === "all-rights-reserved" ? `© ${esc(year)} ${esc(authorLine || title)}. All rights reserved.`
    : rights === "public-domain" ? "This text is in the public domain."
    : `© ${esc(year)} ${esc(authorLine || title)}. Licensed under <a href="${RIGHTS_URL[rights]}">${esc(RIGHTS[rights])}</a>.`;
  const toc = manifestChapters.map((c) => `    <li><a href="${c.file}"><span class="toc-title">${esc(c.title)}</span></a></li>`).join("\n");
  const index = `<main class="title-page">\n<div class="flow">\n<header class="book-head">\n`
    + (cover ? `  <img class="cover" src="${cover}" alt="${esc(title)}${authorLine ? ", by " + esc(authorLine) : ""}">\n` : "")
    + `  <h1 class="book-title">${esc(title)}</h1>\n`
    + (meta.subtitle ? `  <p class="book-subtitle">${esc(meta.subtitle)}</p>\n` : "")
    + (authorLine ? `  <p class="book-author">${esc(authorLine)}</p>\n` : "")
    + `  <p><a class="start" href="${manifestChapters[0].file}">Start reading</a></p>\n</header>\n`
    + `<nav class="toc" aria-label="Contents">\n  <h2>Contents</h2>\n  <ol class="toc-list">\n${toc}\n  </ol>\n</nav>\n`
    + `<section class="about">\n  <h2>About this book</h2>\n`
    + (meta.description ? `  <p>${esc(meta.description)}</p>\n` : "")
    + `  <p>${rightsText}</p>\n`
    + `  <p>This is a Liber book: plain web pages you can read in any browser and keep for good. No app, no account, no DRM. Every paragraph has its own link, so you can share the exact line you love. Learn more at <a href="https://liberfree.org">liberfree.org</a>.</p>\n`
    + `</section>\n</div>\n</main>`;
  files.set("index.html", page(lang, title, index, `<link rel="next" href="${manifestChapters[0].file}">\n`));
  if (opts.styleCss != null) files.set("style.css", opts.styleCss + STUDIO_CSS);
  if (opts.readerJs != null) files.set("liber.js", opts.readerJs);
  return { slug, files, manifest, report };
}

// A few rules the classic stylesheet lacks, for things authors use: lists, figures, code, subtitles.
export const STUDIO_CSS = `
/* Liber Studio additions */
.chapter ul, .chapter ol { margin: 0.6rem 0 0.6rem 1.4rem; padding: 0; }
.chapter li { margin: 0.2rem 0; }
.chapter h2, .chapter h3 { font-weight: normal; font-style: italic; margin: 1.4rem 0 0.4rem; }
.chapter h2 + p, .chapter h3 + p, .chapter ul + p, .chapter ol + p, .chapter figure + p, .chapter p.pre + p { text-indent: 0; }
.chapter figure { margin: 1rem 0; text-align: center; break-inside: avoid; }
.chapter figure img { max-width: 100%; max-height: 70vh; height: auto; }
.chapter figcaption { font-size: 0.9rem; color: var(--muted); margin-top: 0.4rem; }
.chapter p.pre { text-indent: 0; white-space: pre-wrap; font-size: 0.9em; }
.chapter p.center { text-align: center; text-indent: 0; }
.book-subtitle { font-style: italic; font-size: 1.1rem; margin: 0 0 0.75rem; }
`;

function page(lang, title, body, head = "") {
  return `<!doctype html>\n<html lang="${esc(lang)}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(title)}</title>\n<link rel="stylesheet" href="style.css">\n${head}<script src="liber.js" defer></script>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
}

/** Read an earlier edition back (for keeping IDs): files is a Map or object of path -> string. */
export function readEdition(get) {
  const m = JSON.parse(get("book.json"));
  const chapters = (m.chapters || []).map((c) => {
    const html = get(c.file) || "";
    const blocks = [];
    for (const x of html.matchAll(/<(p|h[2-6]|li|figure|blockquote)\s[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)) {
      const text = x[3].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
      blocks.push({ id: x[2], text: x[1] === "figure" ? (x[3].match(/src="([^"]+)"/) || [])[1] || x[2] : text });
    }
    return { title: c.title, blocks };
  });
  return { id: m.id, manifest: m, chapters };
}
