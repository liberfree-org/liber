// liber2epub: turn a Liber book folder into an EPUB 3 "classic edition".
// The classic edition is for apps that can't open Liber books yet (Thorium, KOReader, Apple Books, Kobo...).
// It keeps the text, chapters, paragraph IDs, pictures, notes (as footnotes) and the extras pages,
// and points readers back to the enhanced edition on the web. See the Spec, "EPUB export (classic edition)".
// This core runs anywhere (Node 18+, browsers): it reads the book through a small "source" and returns
// the EPUB's entries; liber2epub.mjs (Node) and Liber Studio (liberfree.org/write) zip them.
// Liber Studio serves a copy at books/write/lib/epub-core.mjs; GitHub fails a pull request if they drift.
// No packages. CLI: node tools/epub/cli.mjs <book-folder> [-o out.epub]
import { parse, xhtml, el, text, append, attr, setAttr, hasClass, walk, find, findAll, textOf, remove, insertAfter, unwrap } from "./html.mjs";

export const EPUB_TYPE = "application/epub+zip";
const MEDIA = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", svg: "image/svg+xml", webp: "image/webp", css: "text/css" };
const BLOCK = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "li", "div", "section", "figure", "table", "header", "footer", "ol", "ul", "hr"]);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const xname = (f) => f.replace(/\.html$/, ".xhtml");

/**
 * Build the classic-edition EPUB for one book.
 * @param src  the book: { slug, has(path), text(path), bytes(path) } (book.json, chapters, images, layers)
 * @param o.web       absolute URL of the book's enhanced (web) edition folder, e.g. https://bookstream.global/emma/
 * @param o.store     store name for "Read the enhanced edition free at <store>" (default Bookstream)
 * @param o.publisher publisher name in the metadata (default: the store)
 * @param o.authorEdition  an author's own book (Liber Studio): rights from book.json, no "AI note" or CC BY lines;
 *                    with o.web null there is no web edition, so no links to one
 * @returns {{ entries: [{ name, data, store? }], date: Date, warnings: string[], stats: object }}
 */
export function buildEpubEntries(src, o = {}) {
  const store = o.store || "Bookstream";
  const m = JSON.parse(src.text("book.json"));
  const slug = src.slug;
  const web = o.web === null ? null : (o.web || `https://bookstream.global/${slug}/`).replace(/\/?$/, "/");
  const lang = m.language || "en";
  const author = (m.authors || []).filter((a) => !a.role || a.role === "author").map((a) => a.name).join(", ") || "Anonymous";
  const warnings = [];
  const has = (f) => src.has(f);

  // ---------- layers, by kind ----------
  const layers = {};
  for (const l of m.layers || []) {
    if (!l.file || !has(l.file)) continue;
    const data = JSON.parse(src.text(l.file));
    layers[data.kind || l.id] ??= { ...data, meta: l };
  }

  // ---------- content documents ----------
  // docs: name (x.xhtml) -> { name, src, title, body: tree, role: "chapter"|"endnotes"|"extra"|"made" }
  const docs = new Map();
  const bodyOf = (file) => {
    const tree = parse(src.text(file));
    const main = find(tree, (e) => e.name === "main") || find(tree, (e) => e.name === "body") || tree;
    for (const e of findAll(main, (e) => e.name === "nav" || e.name === "script" || e.name === "style")) remove(e);
    const body = el("body");
    for (const k of [...main.kids]) append(body, k);
    return { body, title: textOf(find(tree, (e) => e.name === "title") || text("")).replace(/\s*·.*$/, "").trim() };
  };
  const chapterFiles = new Set((m.chapters || []).map((c) => c.file));
  for (const c of m.chapters || []) {
    if (!has(c.file)) { warnings.push(`missing chapter ${c.file}`); continue; }
    const { body } = bodyOf(c.file);
    for (const s of findAll(body, (e) => e.name === "section" && hasClass(e, "chapter"))) setAttr(s, "epub:type", "chapter");
    docs.set(xname(c.file), { name: xname(c.file), src: c.file, title: c.title, body, role: "chapter" });
  }
  // The book's own endnotes (notes.html, notes-ch-NNN.html): any local page a chapter links to.
  const extraFiles = new Set((m.extras || []).map((e) => e.file));
  const queue = [...docs.values()];
  while (queue.length) {
    const d = queue.shift();
    for (const a of findAll(d.body, (e) => e.name === "a" && attr(e, "href"))) {
      const file = attr(a, "href").split("#")[0];
      if (!/^[\w.-]+\.html$/.test(file) || file === "index.html" || chapterFiles.has(file) || extraFiles.has(file) || docs.has(xname(file)) || !has(file)) continue;
      const { body, title } = bodyOf(file);
      const nd = { name: xname(file), src: file, title: title || "Notes", body, role: "endnotes" };
      docs.set(nd.name, nd);
      queue.push(nd);
    }
  }
  // Where each paragraph ID lives.
  const idIndex = new Map();
  for (const d of docs.values()) for (const e of walk(d.body)) { const id = attr(e, "id"); if (id) idIndex.set(id, { doc: d, node: e }); }

  // ---------- pictures, inline after the paragraph they belong to ----------
  const blockOf = (n) => { while (n.parent && n.parent.t === "el" && !BLOCK.has(n.name)) n = n.parent; return n; };
  let plates = 0;
  if (layers.plates) {
    const lastAt = new Map();
    for (const [i, p] of (layers.plates.items || []).entries()) {
      const hit = idIndex.get(p.at);
      const src = p.full && has(p.full) ? p.full : p.thumb && has(p.thumb) ? p.thumb : null;
      if (!hit || !src) { warnings.push(`plate ${i} (${p.at}) not placed`); continue; }
      const fig = el("figure", { class: "plate", id: `lx-plate-${i + 1}` }, [
        el("img", { src, alt: p.alt || p.caption || "Illustration" }),
        ...(p.caption ? [el("figcaption", {}, [p.caption])] : []),
      ]);
      const block = blockOf(hit.node);
      const target = block.name === "section" ? (find(block, (e) => /^h[1-6]$/.test(e.name)) || block) : block;
      if (target === block && block.name === "section") block.kids.unshift(Object.assign(fig, { parent: block }));
      else insertAfter(lastAt.get(p.at) || target, fig);
      lastAt.set(p.at, fig);
      plates++;
    }
  }

  // ---------- notes, as EPUB footnotes (always on; labelled as AI-written where they are) ----------
  let footnotes = 0;
  if (layers.notes) {
    const ai = layers.notes.ai !== false;
    const perDoc = new Map();
    for (const n of layers.notes.items || []) {
      const hit = idIndex.get(n.at);
      if (!hit) { warnings.push(`note at ${n.at} not placed`); continue; }
      const d = hit.doc;
      const k = (perDoc.get(d) || 0) + 1;
      perDoc.set(d, k);
      const ref = el("a", { class: "noteref", "epub:type": "noteref", role: "doc-noteref", id: `lx-fnref-${k}`, href: `#lx-fn-${k}` }, [String(k)]);
      // After the quoted words if they sit in one run of text; otherwise at the end of the paragraph.
      let placed = false;
      if (n.quote) {
        for (const t of textNodes(hit.node)) {
          const i = t.v.indexOf(n.quote);
          if (i < 0) continue;
          const cut = i + n.quote.length;
          const rest = text(t.v.slice(cut));
          t.v = t.v.slice(0, cut);
          insertAfter(t, ref);
          if (rest.v) insertAfter(ref, rest);
          placed = true;
          break;
        }
      }
      if (!placed) append(hit.node, ref);
      (d.notes ??= new Map()).set(k, { ai, text: n.text });
      footnotes++;
    }
  }

  // Each chapter ends with a link to the same chapter in the enhanced edition, then its footnotes.
  for (const d of docs.values()) {
    if (web && d.role === "chapter") append(d.body, el("p", { class: "web-edition" }, [el("a", { href: web + d.src }, ["Read this chapter in the enhanced edition"])]));
    if (!d.notes) continue;
    // Number the notes in reading order, then list them at the end of the chapter.
    const sec = el("section", { class: "footnotes", "epub:type": "footnotes", role: "doc-endnotes", "aria-label": "Notes" });
    let n = 0;
    for (const ref of findAll(d.body, (e) => e.name === "a" && hasClass(e, "noteref") && /^lx-fnref-/.test(attr(e, "id") || ""))) {
      const note = d.notes.get(+attr(ref, "id").slice(9));
      n++;
      setAttr(ref, "id", `lx-fnref-${n}`); setAttr(ref, "href", `#lx-fn-${n}`); ref.kids = [text(String(n))];
      append(sec, el("aside", { class: "footnote", "epub:type": "footnote", role: "doc-footnote", id: `lx-fn-${n}` }, [
        el("p", {}, [el("a", { class: "fn-back", href: `#lx-fnref-${n}`, role: "doc-backlink" }, [`${n}.`]), " ",
          ...(note.ai ? [el("span", { class: "ai" }, ["AI note."]), " "] : []), note.text]),
      ]));
    }
    append(d.body, sec);
  }

  // ---------- extras pages (characters, timeline, places, illustrations) as appendix pages ----------
  for (const x of m.extras || []) {
    if (!has(x.file)) continue;
    const { body } = bodyOf(x.file);
    for (const e of findAll(body, (e) => hasClass(e, "lx-map-slot"))) remove(e);
    // Gallery: the picture itself, not a link to it; the full image is already in the book.
    for (const a of findAll(body, (e) => e.name === "a" && attr(e, "data-plate") != null)) {
      const img = find(a, (e) => e.name === "img");
      const full = attr(a, "href");
      if (img && full && has(full)) setAttr(img, "src", full);
      unwrap(a);
    }
    // On the web these pages hide what you haven't read yet. Here everything shows, so say so.
    for (const p of findAll(body, (e) => hasClass(e, "lede"))) {
      let cut = false;
      for (const t of textNodes(p)) { const v = t.v.replace(/\s*[^.]*\bhidden\b[^.]*\./gi, ""); if (v !== t.v) { t.v = v; cut = true; } }
      if (cut) append(p, " This page covers the whole book, so it gives away the ending.");
    }
    // The places page: the period maps, as pictures (the live map stays on the web).
    if (layers.places?.period && find(body, (e) => hasClass(e, "places"))) {
      const pd = layers.places.period;
      const maps = [pd, ...(pd.sheets || [])].map((s) => ({ ...s, image: [s.image?.replace(/\.webp$/, "-m.webp"), s.image].find((f) => f && has(f)) })).filter((s) => s.image);
      const lede = find(body, (e) => hasClass(e, "lede"));
      let after = lede || find(body, (e) => e.name === "h1");
      for (const s of maps) {
        const fig = el("figure", { class: "map" }, [el("img", { src: s.image, alt: s.title || "Map" }), el("figcaption", {}, [s.title || s.short || "", ...(s.credit ? [" ", el("small", {}, [s.credit])] : [])])]);
        if (after) after = insertAfter(after, fig); else append(body, fig);
      }
      if (web && maps.length) insertAfter(after, el("p", { class: "web-edition" }, [el("a", { href: web + x.file }, ["See the places on a live map in the enhanced edition"])]));
    }
    for (const e of walk(body)) { e.attrs = e.attrs.filter(([k]) => !k.startsWith("data-") && k !== "loading"); }
    docs.set(xname(x.file), { name: xname(x.file), src: x.file, title: x.title, body, role: "extra" });
  }

  // ---------- money table ----------
  if (layers.money?.items?.length) {
    const L = layers.money, r = L.rates || {};
    const gbp = (v) => "£" + Math.round(v).toLocaleString("en-GB");
    const sum = (i, k = 1) => gbp(i.gbp * k) + (i.gbp_high ? "–" + gbp(i.gbp_high * k) : "") + (i.yearly ? " a year" : "");
    const usd = (i, k) => "$" + Math.round(i.gbp * r.usd_per_gbp * k).toLocaleString("en-US") + (i.gbp_high ? "–$" + Math.round(i.gbp_high * r.usd_per_gbp * k).toLocaleString("en-US") : "");
    const rows = L.items.map((i) => {
      const hit = idIndex.get(i.at);
      return el("tr", {}, [
        el("td", {}, [hit ? el("a", { href: `${hit.doc.name}#${i.at}` }, [i.quote || sum(i)]) : i.quote || sum(i), ...(i.label ? [el("br"), el("small", {}, [i.label])] : [])]),
        el("td", {}, [sum(i)]),
        el("td", {}, [r.gbp_prices ? sum(i, r.gbp_prices) : ""]),
        el("td", {}, [r.gbp_earnings ? sum(i, r.gbp_earnings) : ""]),
        el("td", {}, [r.usd_per_gbp && r.usd_earnings ? usd(i, r.usd_earnings) : ""]),
      ]);
    });
    const body = el("body", {}, [el("section", { class: "extra money", id: "money" }, [
      el("h1", { class: "extra-title" }, [L.meta?.title || L.title || "Money"]),
      el("p", { class: "lede" }, [L.description || "Every sum in the book, in today’s money."]),
      el("table", {}, [
        el("thead", {}, [el("tr", {}, ["In the book", `In ${r.from || "the day"}`, `Today, by prices`, `Today, by earnings`, `In dollars, by earnings`].map((h) => el("th", { scope: "col" }, [h])))]),
        el("tbody", {}, rows),
      ]),
      ...(r.note ? [el("p", { class: "small" }, [r.note])] : []),
      ...(L.by ? [el("p", { class: "small" }, [L.by])] : []),
    ])]);
    docs.set("money.xhtml", { name: "money.xhtml", title: L.meta?.title || "Money", body, role: "extra" });
  }

  // ---------- cover, title page, colophon ----------
  const cover = m.cover && has(m.cover) ? m.cover : null;
  const made = (name, title, kids, role = "made") => docs.set(name, { name, title, body: el("body", {}, kids), role });
  if (cover) made("cover.xhtml", "Cover", [el("section", { class: "cover", "epub:type": "cover" }, [el("img", { src: cover, alt: `${m.title}, by ${author}` })])]);
  made("title.xhtml", m.title, [el("section", { class: "titlepage", "epub:type": "titlepage" }, [
    el("h1", {}, [m.title]),
    el("p", { class: "author" }, [author]),
    el("p", { class: "edition" }, ["Classic edition"]),
    ...(m.published ? [el("p", { class: "small" }, [`First published ${m.published}`])] : []),
    ...(web ? [el("p", { class: "web-edition" }, [el("a", { href: web }, [`Read the enhanced edition free at ${store}`])])] : []),
  ])]);

  const enhanced = [];
  const rec = layers.recording || layers.audio;
  if (rec) enhanced.push(`read-to-me${rec.reader ? ` with ${rec.reader}’s recording` : ""}, in step with the page`);
  if (layers.places) enhanced.push("a map that follows the story");
  if (layers.translation) enhanced.push("the original language beside the text");
  if (m.kind === "image-first") enhanced.push("every plate full size, zoomable, with its own link to share");
  if (Object.keys(layers).length) enhanced.push("notes and layers you turn on and off");
  enhanced.push("links to any sentence you want to share");
  const credits = [];
  for (const [kind, L] of Object.entries(layers)) {
    if (!["plates", "notes", "people", "timeline", "money", "places"].includes(kind) || !L.by) continue;
    if (kind === "places" && !docs.has("places.xhtml")) continue;
    credits.push(el("li", {}, [el("strong", {}, [L.meta?.title || L.title || kind]), ": ", L.by, ...(L.licence ? [` Licence: ${L.licence === "public-domain" ? "public domain" : L.licence.replace(/-/g, " ").replace("CC BY 4.0", "CC BY 4.0")}.`] : [])]));
  }
  made("colophon.xhtml", "About this edition", [el("section", { class: "colophon", "epub:type": "colophon" }, [
    el("h1", {}, ["About this edition"]),
    el("p", {}, [`This is the classic edition of `, el("cite", {}, [m.title]), `, made from the Liber edition of ${longDate(m.edition) || "this book"}. Liber is an open book format, made of plain web pages; this EPUB copy is for apps that can’t open Liber books yet.`]),
    ...(web ? [el("p", {}, [`The enhanced edition adds ${enhanced.slice(0, -1).join(", ")} and ${enhanced.at(-1)}.`]),
      el("p", { class: "web-edition" }, [el("a", { href: web }, [`Read the enhanced edition free at ${store}`])])] : []),
    ...(m.source ? [el("p", {}, ["Text: ", el("a", { href: m.source }, [m.source.replace(/^https?:\/\//, "")]), m.rights === "public-domain" ? ". The text is in the public domain." : "."])] : []),
    ...(credits.length ? [el("ul", { class: "credits" }, credits)] : []),
    ...(m.descriptions?.by ? [el("p", {}, [m.descriptions.by])] : []),
    ...(o.authorEdition ? [el("p", {}, [rightsLine(m, author), " No DRM: this book is yours to keep. Learn about Liber at ", el("a", { href: "https://liberfree.org" }, ["liberfree.org"]), "."])] : [
      el("p", {}, ["Paragraph IDs match the web edition, so a link to any paragraph there finds the same place here. Notes marked “AI note” were written by an AI and labelled as such."]),
      el("p", {}, ["Original notes and design: CC BY 4.0. No DRM: this book is yours to keep. Learn about Liber at ", el("a", { href: "https://liberfree.org" }, ["liberfree.org"]), "."])]),
  ])], "made");

  // ---------- contents (from the book's own contents page, so parts and volumes survive) ----------
  const toc = []; // [{ title, href, kids? }]
  if (has("index.html")) {
    const nav = find(parse(src.text("index.html")), (e) => e.name === "nav" && hasClass(e, "toc"));
    let part = null;
    if (nav) for (const e of walk(nav)) {
      if ((e.name === "h3" && e.parent && hasClass(e.parent, "part")) || (e.name === "li" && hasClass(e, "toc-part"))) { part = { title: textOf(e).trim(), kids: [] }; toc.push(part); continue; }
      if (e.name === "a" && attr(e, "href") && chapterFiles.has(attr(e, "href").split("#")[0])) {
        const t = find(e, (x) => hasClass(x, "toc-title"));
        const item = { title: textOf(t || e).replace(/\s+/g, " ").trim(), href: xname(attr(e, "href")) };
        (part ? part.kids : toc).push(item);
      }
    }
    for (const p of toc) if (p.kids && !p.kids.length) toc.splice(toc.indexOf(p), 1);
    for (const p of toc) if (p.kids) p.href = p.kids[0].href;
  }
  if (!toc.length) for (const c of m.chapters || []) toc.push({ title: c.title, href: xname(c.file) });
  const endnotes = [...docs.values()].filter((d) => d.role === "endnotes");
  if (endnotes.length) toc.push({ title: endnotes.length === 1 ? endnotes[0].title || "Notes" : "Notes", href: endnotes[0].name });
  for (const d of docs.values()) if (d.role === "extra") toc.push({ title: d.title, href: d.name });
  toc.push({ title: "About this edition", href: "colophon.xhtml" });

  // ---------- links and pictures ----------
  const resources = new Set();
  const ids = new Map([...docs.values()].map((d) => [d.name, new Set([...walk(d.body)].map((e) => attr(e, "id")).filter(Boolean))]));
  for (const d of docs.values()) {
    for (const a of findAll(d.body, (e) => e.name === "a" && attr(e, "href") != null)) {
      const href = attr(a, "href");
      if (/^(https?:|mailto:)/.test(href) || href.startsWith("#")) continue;
      const [file, frag] = href.split("#");
      const target = file === "" || file === "index.html" ? "title.xhtml" : xname(file);
      if (docs.has(target)) setAttr(a, "href", target + (frag && ids.get(target).has(frag) ? "#" + frag : ""));
      else if (has(file) && MEDIA[file.split(".").pop()]) resources.add(file);
      else unwrap(a); // a page that isn't in the classic edition
    }
    for (const img of findAll(d.body, (e) => e.name === "img")) {
      const src = attr(img, "src");
      if (src && has(src) && MEDIA[src.split(".").pop().toLowerCase()]) resources.add(src);
      else { warnings.push(`${d.name}: picture ${src} not found, left out`); remove(img); }
      if (attr(img, "alt") == null) setAttr(img, "alt", "");
    }
  }

  // ---------- write the package ----------
  const order = ["cover.xhtml", "title.xhtml", "nav.xhtml",
    ...[...docs.values()].filter((d) => d.role === "chapter").map((d) => d.name),
    ...endnotes.map((d) => d.name),
    ...[...docs.values()].filter((d) => d.role === "extra").map((d) => d.name),
    "colophon.xhtml"].filter((n) => n === "nav.xhtml" || docs.has(n));
  const typeOf = { chapter: "bodymatter", endnotes: "backmatter", extra: "backmatter" };
  const page = (title, body, type) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${esc(lang)}" xml:lang="${esc(lang)}">
<head>
<meta charset="utf-8"/>
<title>${esc(title)}</title>
<link rel="stylesheet" type="text/css" href="epub.css"/>
</head>
${body.replace(/^<body/, `<body${type ? ` epub:type="${type}"` : ""}`)}
</html>
`;
  const out = new Map();
  for (const d of docs.values()) out.set(d.name, page(d.title || m.title, xhtml(d.body), typeOf[d.role]));
  const li = (it) => `<li><a href="${esc(it.href)}">${esc(it.title)}</a>${it.kids ? `\n<ol>\n${it.kids.map(li).join("\n")}\n</ol>` : ""}</li>`;
  const firstChapter = order.find((n) => docs.get(n)?.role === "chapter");
  out.set("nav.xhtml", page("Contents", `<body>
<nav epub:type="toc" id="toc" role="doc-toc">
<h1>Contents</h1>
<ol>
${toc.map(li).join("\n")}
</ol>
</nav>
<nav epub:type="landmarks" hidden="hidden">
<h2>Landmarks</h2>
<ol>
${cover ? '<li><a epub:type="cover" href="cover.xhtml">Cover</a></li>\n' : ""}<li><a epub:type="toc" href="nav.xhtml">Contents</a></li>
${firstChapter ? `<li><a epub:type="bodymatter" href="${firstChapter}">Start reading</a></li>\n` : ""}<li><a epub:type="colophon" href="colophon.xhtml">About this edition</a></li>
</ol>
</nav>
</body>`));
  out.set("epub.css", CSS);

  // NCX, for older readers that don't read the EPUB 3 contents page.
  const play = new Map();
  const po = (href) => { const f = href.split("#")[0]; if (!play.has(f)) play.set(f, play.size + 1); return play.get(f); };
  let npId = 0;
  const np = (it) => `<navPoint id="np${++npId}" playOrder="${po(it.href)}"><navLabel><text>${esc(it.title)}</text></navLabel><content src="${esc(it.href)}"/>${it.kids ? it.kids.map(np).join("") : ""}</navPoint>`;
  const navPoints = toc.map(np).join("\n");
  const uid = `${m.id || "urn:liber:" + slug}:classic-epub`;
  out.set("toc.ncx", `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="${esc(lang)}">
<head><meta name="dtb:uid" content="${esc(uid)}"/><meta name="dtb:depth" content="${toc.some((t) => t.kids) ? 2 : 1}"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>
<docTitle><text>${esc(m.title)}</text></docTitle>
<navMap>
${navPoints}
</navMap>
</ncx>
`);

  const itemId = (f) => "i-" + f.replace(/[^A-Za-z0-9]/g, "-");
  const modified = (/^\d{4}-\d\d-\d\d$/.test(m.edition || "") ? m.edition : "2026-01-01") + "T00:00:00Z";
  const items = [
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    `<item id="css" href="epub.css" media-type="text/css"/>`,
    ...order.filter((n) => n !== "nav.xhtml").map((n) => `<item id="${itemId(n)}" href="${esc(n)}" media-type="application/xhtml+xml"${/<svg[\s>]/.test(String(out.get(n) || "")) ? ' properties="svg"' : ""}/>`),
    ...[...resources].sort().map((f) => `<item id="${itemId(f)}" href="${esc(f)}" media-type="${MEDIA[f.split(".").pop().toLowerCase()]}"${f === cover ? ' properties="cover-image"' : ""}/>`),
  ];
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${esc(lang)}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">${esc(uid)}</dc:identifier>
<dc:title>${esc(m.title)}</dc:title>
${(m.authors || []).map((a, i) => `<dc:creator id="cre${i + 1}">${esc(a.name)}</dc:creator>\n<meta refines="#cre${i + 1}" property="role" scheme="marc:relators">${{ author: "aut", translator: "trl", illustrator: "ill", editor: "edt" }[a.role || "author"] || "aut"}</meta>`).join("\n")}
<dc:language>${esc(lang)}</dc:language>
<dc:publisher>${esc(o.publisher || store)}</dc:publisher>
<dc:date>${esc(m.edition || modified.slice(0, 10))}</dc:date>
${m.source ? `<dc:source>${esc(m.source)}</dc:source>\n` : ""}<dc:rights>${o.authorEdition ? esc(rightsLine(m, author)) : m.rights === "public-domain" ? "The text is in the public domain. Original notes and design: CC BY 4.0." : "See About this edition."}</dc:rights>
<dc:description>${web ? `Classic edition. Read the enhanced edition free at ${esc(store)}: ${esc(web)}` : esc(m.description || "Classic edition of a Liber book.")}</dc:description>
<meta property="dcterms:modified">${modified}</meta>
${cover ? `<meta name="cover" content="${itemId(cover)}"/>\n` : ""}<meta property="schema:accessMode">textual</meta>
${resources.size ? '<meta property="schema:accessMode">visual</meta>\n' : ""}<meta property="schema:accessModeSufficient">textual</meta>
<meta property="schema:accessibilityFeature">tableOfContents</meta>
<meta property="schema:accessibilityFeature">readingOrder</meta>
<meta property="schema:accessibilityFeature">structuralNavigation</meta>
${resources.size ? '<meta property="schema:accessibilityFeature">alternativeText</meta>\n' : ""}<meta property="schema:accessibilityHazard">none</meta>
<meta property="schema:accessibilitySummary">Plain reflowable text with a table of contents, headings, and text descriptions for pictures.</meta>
</metadata>
<manifest>
${items.join("\n")}
</manifest>
<spine toc="ncx">
${order.map((n) => `<itemref idref="${n === "nav.xhtml" ? "nav" : itemId(n)}"${n === "nav.xhtml" ? ' linear="no"' : ""}/>`).join("\n")}
</spine>
</package>
`;
  const entries = [
    { name: "mimetype", data: EPUB_TYPE, store: true },
    { name: "META-INF/container.xml", data: `<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n<rootfiles><rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/></rootfiles>\n</container>\n` },
    { name: "EPUB/package.opf", data: opf },
    ...[...out].map(([n, data]) => ({ name: "EPUB/" + n, data })),
    ...[...resources].sort().map((f) => ({ name: "EPUB/" + f, data: src.bytes(f) })),
  ];
  const date = new Date(modified);
  return { entries, date, warnings, stats: { chapters: [...docs.values()].filter((d) => d.role === "chapter").length, plates, footnotes, pictures: resources.size } };
}

const rightsLine = (m, author) => m.rights === "public-domain" ? "The text is in the public domain."
  : `© ${m.published || ""} ${author}.`.replace("©  ", "© ") + (m.rights === "all-rights-reserved" ? " All rights reserved." : ` Licence: ${String(m.rights).replace(/-/g, " ")}.`);

const longDate = (d) => (/^\d{4}-\d\d-\d\d$/.test(d || "") ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : d);

function textNodes(n) {
  const out = [];
  const go = (x) => { for (const k of x.kids || []) { if (k.t === "text") out.push(k); else if (!(k.name === "a" && hasClass(k, "noteref"))) go(k); } };
  go(n);
  return out;
}

const CSS = `/* Liber classic edition. Plain, so each reading app's own settings (font, size, theme) win. */
body { margin: 0 4%; line-height: 1.5; hyphens: auto; -webkit-hyphens: auto; }
h1, h2, h3 { font-weight: normal; text-align: center; hyphens: none; -webkit-hyphens: none; page-break-after: avoid; break-after: avoid; }
h1 { font-size: 1.5em; margin: 2em 0 1.5em; letter-spacing: 0.05em; }
h1 .label { display: block; font-size: 0.55em; letter-spacing: 0.2em; text-transform: uppercase; margin-bottom: 0.4em; }
h1 .sub { display: block; font-size: 0.65em; font-style: italic; letter-spacing: 0; margin-top: 0.5em; }
p { margin: 0; text-indent: 1.4em; orphans: 2; widows: 2; }
h1 + p, h2 + p, hr + p, blockquote + p, figure + p, header + p, table + p, blockquote > p:first-child, .extra p, .colophon p, .titlepage p, .footnote p { text-indent: 0; }
abbr { text-decoration: none; border: 0; }
hr { border: 0; margin: 1.5em 0; text-align: center; }
hr.break::after { content: "⁂"; }
blockquote { margin: 1em 1.5em; }
blockquote.letter { margin: 1em 0 1em 1em; padding-left: 0.8em; border-left: 1px solid #999; }
.letter .salutation, .letter .dateline, .letter .valediction, .letter .signature { text-indent: 0; }
.letter .dateline, .letter footer p, .letter .valediction { text-align: right; }
.poem p, .verse p, p.verse { text-indent: 0; margin: 0 0 1em; padding-left: 1.5em; }
.poem .i1, .verse .i1 { padding-left: 1em; }
.poem .i2, .verse .i2 { padding-left: 2em; }
.poem .i3, .verse .i3 { padding-left: 3em; }
.poem .i4, .verse .i4 { padding-left: 4em; }
section.sub > h2 { font-size: 1em; font-variant: small-caps; margin: 1.5em 0 0.75em; }
p.speech, p.direction { text-indent: 0; margin: 0 0 0.6em; }
p.speech.cont, p.direction { padding-left: 1.5em; }
.persona { font-variant: small-caps; letter-spacing: 0.03em; }
.direction { font-style: italic; }
p.caption, p.bridgehead { font-style: italic; text-indent: 0; }
p.caption { text-align: center; }
.notes ol { padding-left: 1.5em; }
.notes li { margin-bottom: 0.75em; }
table { border-collapse: collapse; margin: 1em auto; font-size: 0.9em; }
td, th { padding: 0.2em 0.5em; border-bottom: 1px solid #ccc; vertical-align: top; text-align: left; }
th { font-weight: bold; }
figure { margin: 1.5em 0; text-align: center; page-break-inside: avoid; break-inside: avoid; }
figure img { max-width: 100%; max-height: 90vh; height: auto; }
figcaption { font-size: 0.85em; font-style: italic; margin-top: 0.4em; }
figcaption small { display: block; font-style: normal; }
a.noteref { font-size: 0.7em; vertical-align: super; line-height: 0; text-decoration: none; padding: 0 0.1em; }
section.footnotes { margin-top: 2em; border-top: 1px solid #ccc; padding-top: 0.5em; font-size: 0.85em; }
aside.footnote p { margin: 0 0 0.5em; }
.ai { font-style: italic; }
p.web-edition { text-indent: 0; text-align: center; margin: 2em 0 1em; font-size: 0.85em; }
.small, small { font-size: 0.85em; }
.cover { text-align: center; margin: 0; }
.cover img { max-width: 100%; max-height: 100vh; }
.titlepage { text-align: center; margin-top: 20%; }
.titlepage h1 { font-size: 2em; margin-bottom: 0.5em; }
.titlepage .author { font-size: 1.2em; margin-bottom: 2em; }
.titlepage .edition { font-variant: small-caps; letter-spacing: 0.1em; }
.extra h1, .colophon h1 { margin-top: 1em; }
.extra p, .extra li { margin-bottom: 0.4em; }
.extra small { display: block; }
.extra ul, .extra ol { padding-left: 1.2em; }
.extra .couple, .extra .person { display: block; margin-bottom: 0.4em; }
.extra .amp { display: none; }
.timeline time { display: block; font-weight: bold; font-size: 0.9em; }
.timeline .ch { display: block; font-size: 0.85em; }
.gallery figure img { max-height: 60vh; }
nav ol { list-style: none; padding-left: 1em; }
`;
