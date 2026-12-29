// Liber Studio: EPUB (DRM-free, EPUB 2 or 3) -> model. Each document in the reading order becomes a
// chapter (titled by its first heading, else the table of contents); paragraphs, headings, quotes, lists,
// pictures and scene breaks carry over; footnotes and endnotes linked from the text become notes.
// The publisher's styling is left behind on purpose: a Liber book is plain, clean HTML.
// Licence: MIT, The Liber contributors.
import { readZip } from "../../check/zip.mjs";
import { parse, local, walk, kids, attr, textOf, find, findAll } from "./xml.mjs";
import { Inline, safeHref, chapterize } from "./blocks.mjs";

const td = new TextDecoder();
const dirOf = (p) => p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "";
function resolve(base, href) {
  const parts = (dirOf(base) + decodeURIComponent(href.split("#")[0])).split("/"), out = [];
  for (const s of parts) { if (s === "..") out.pop(); else if (s !== "." && s !== "") out.push(s); }
  return out.join("/");
}
const types = (e) => ((attr(e, "type") || "") + " " + (attr(e, "role") || "") + " " + (attr(e, "class") || "")).toLowerCase();
const BLOCK = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "ul", "ol", "li", "pre", "figure", "hr", "table", "div", "section", "article", "header", "footer", "aside", "nav", "main", "dl", "img", "svg"]);

export async function fromEpub(bytes) {
  const zip = readZip(bytes);
  const names = new Set(zip.entries.map((e) => e.name));
  if (names.has("META-INF/encryption.xml")) {
    const enc = td.decode(await zip.read("META-INF/encryption.xml"));
    const algs = [...enc.matchAll(/Algorithm="([^"]+)"/g)].map((m) => m[1]).filter((a) => /#|enc/.test(a) && !/xmldsig|xmlenc#sha|idpf\.org\/2008\/embedding|adobe\.com\/pdf\/enc#RC/.test(a));
    if (algs.length) throw new Error("This EPUB is locked with DRM, so it can’t be converted. Use the DRM-free file from your publisher or distributor.");
  }
  const read = async (n) => td.decode(await zip.read(n));
  if (!names.has("META-INF/container.xml")) throw new Error("This doesn’t look like an EPUB file.");
  const container = parse(await read("META-INF/container.xml"));
  const rf = find(container, (e) => local(e.name) === "rootfile");
  const opfPath = rf && attr(rf, "full-path");
  if (!opfPath || !names.has(opfPath)) throw new Error("This EPUB has no package file.");
  const opf = parse(await read(opfPath));
  const warnings = [];

  // Details
  const meta = {};
  const dc = (n) => findAll(opf, (e) => local(e.name) === n && e.name.includes(":")).map((e) => textOf(e).trim()).filter(Boolean);
  if (dc("title")[0]) meta.title = dc("title")[0];
  if (dc("creator").length) meta.authors = dc("creator");
  if (dc("language")[0]) meta.language = dc("language")[0];
  if (dc("description")[0]) meta.description = dc("description")[0].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 2000);
  if (dc("date")[0]) meta.published = (dc("date")[0].match(/\d{4}/) || [""])[0];
  if (dc("publisher")[0]) meta.publisher = dc("publisher")[0];

  // Manifest, spine, cover
  const items = new Map();
  for (const it of findAll(opf, (e) => local(e.name) === "item")) items.set(attr(it, "id"), { href: resolve(opfPath, attr(it, "href") || ""), type: attr(it, "media-type") || "", props: attr(it, "properties") || "" });
  const coverMeta = find(opf, (e) => local(e.name) === "meta" && attr(e, "name") === "cover");
  let coverItem = [...items.values()].find((i) => /cover-image/.test(i.props)) || (coverMeta && items.get(attr(coverMeta, "content")));
  let cover = null;
  if (coverItem && /image\/(jpeg|png)/.test(coverItem.type) && names.has(coverItem.href)) cover = { bytes: await zip.read(coverItem.href), type: coverItem.type };
  const spine = findAll(opf, (e) => local(e.name) === "itemref").filter((r) => attr(r, "linear") !== "no").map((r) => items.get(attr(r, "idref"))).filter((i) => i && /html/.test(i.type) && !/\bnav\b/.test(i.props));

  // Table of contents labels (EPUB 3 nav or EPUB 2 NCX), by file
  const tocLabel = new Map();
  const navItem = [...items.values()].find((i) => /\bnav\b/.test(i.props));
  if (navItem && names.has(navItem.href)) {
    const nav = parse(await read(navItem.href), { html: true });
    const toc = find(nav, (e) => e.name === "nav" && /toc/.test(types(e))) || find(nav, (e) => e.name === "nav");
    if (toc) for (const a of findAll(toc, (e) => e.name === "a" && attr(e, "href"))) { const f = resolve(navItem.href, attr(a, "href")); if (!tocLabel.has(f)) tocLabel.set(f, textOf(a).replace(/\s+/g, " ").trim()); }
  } else {
    const ncxItem = [...items.values()].find((i) => /ncx/.test(i.type));
    if (ncxItem && names.has(ncxItem.href)) for (const np of findAll(parse(await read(ncxItem.href)), (e) => local(e.name) === "navpoint")) {
      const c = find(np, (e) => local(e.name) === "content"), l = find(np, (e) => local(e.name) === "text");
      if (c && l) { const f = resolve(ncxItem.href, attr(c, "src") || ""); if (!tocLabel.has(f)) tocLabel.set(f, textOf(l).trim()); }
    }
  }

  // Parse every spine document once; collect note targets (footnotes/endnotes) by file#id.
  const docs = [];
  for (const it of spine) { if (names.has(it.href)) docs.push({ href: it.href, tree: parse(await read(it.href), { html: true }) }); }
  const byId = new Map();
  for (const d of docs) for (const e of walk(d.tree)) if (attr(e, "id")) byId.set(d.href + "#" + attr(e, "id"), e);
  const noteTargets = new Set();
  const isNoteRef = (a) => /noteref/.test(types(a)) || (/^#|\.x?html#/.test(attr(a, "href") || "") && a.kids.length && /^\s*\[?\*?\d{1,3}\]?\s*$|^\s*[*†‡§]\s*$/.test(textOf(a)) && (a.parent && (a.parent.name === "sup" || /note|fn/.test(types(a)))));
  const noteText = (target) => {
    let e = target;
    while (e && e.t === "el" && !/^(aside|li|p|div|dd|section)$/.test(e.name)) e = e.parent;
    if (!e || e.t !== "el") return "";
    noteTargets.add(e);
    const clone = (n) => (n.t === "text" ? n.v : n.name === "a" && /backlink|noteref/.test(types(n)) || n.name === "a" && /^\s*[↩↑\d\[\]]+\s*$/.test(textOf(n)) ? "" : (n.kids || []).map(clone).join(""));
    return clone(e).replace(/^\s*\[?\d{1,3}\]?[.)]?\s*/, "").replace(/\s+/g, " ").trim();
  };

  const images = new Map();
  const imgOut = new Map();
  let picN = 0;
  async function pic(base, src) {
    const p = resolve(base, src);
    if (imgOut.has(p)) return imgOut.get(p);
    if (!names.has(p)) return null;
    const ext = (p.match(/\.(jpe?g|png|gif|webp)$/i) || [])[1];
    if (!ext) return null;
    const out = `images/fig-${String(++picN).padStart(3, "0")}.${ext.toLowerCase().replace("jpeg", "jpg")}`;
    images.set(out, { bytes: await zip.read(p), type: "image/" + ext.toLowerCase().replace("jpg", "jpeg") });
    imgOut.set(p, out);
    return out;
  }

  const flat = [];
  const isBlockEl = (e) => e.t === "el" && BLOCK.has(e.name);
  function inlineFrom(n, ib, base) {
    for (const k of n.kids || []) {
      if (k.t === "text") { ib.add(k.v); continue; }
      if (k.t !== "el") continue;
      const nm = k.name;
      if (nm === "br") { ib.br(); continue; }
      if (nm === "img" || nm === "svg" || nm === "script" || nm === "style") continue;
      if (nm === "a") {
        if (isNoteRef(k)) { const h = attr(k, "href") || "", file = h.startsWith("#") ? base : resolve(base, h); const t = byId.get(file + "#" + (h.split("#")[1] || "")); ib.note(t ? noteText(t) : ""); continue; }
        const h = safeHref(attr(k, "href"));
        if (h) ib.wrap("a", () => inlineFrom(k, ib, base), ` href="${h.replace(/"/g, "%22")}"`); else inlineFrom(k, ib, base);
        continue;
      }
      if (nm === "sup" && k.kids.length === 1 && k.kids[0].t === "el" && k.kids[0].name === "a" && isNoteRef(k.kids[0])) { inlineFrom(k, ib, base); continue; }
      const tag = { i: "i", em: "em", cite: "i", b: "b", strong: "strong", sup: "sup", sub: "sub", code: "code", s: "s", del: "s" }[nm];
      if (tag) ib.wrap(tag, () => inlineFrom(k, ib, base)); else inlineFrom(k, ib, base);
    }
  }
  async function blockFrom(e, base, ctx = {}) {
    if (noteTargets.has(e) || /footnote|endnote|rearnote|\bnotes\b|pagebreak|page-break|web-edition/.test(types(e)) && !/body/.test(e.name)) return;
    const nm = e.name;
    if (nm === "hr") { flat.push({ k: "hr", text: "" }); return; }
    if (nm === "img" || nm === "svg") {
      const im = nm === "img" ? e : find(e, (x) => x.name === "image");
      const src = im && (attr(im, "src") || attr(im, "href"));
      const out = src && await pic(base, src);
      if (out) flat.push({ k: "fig", src: out, alt: attr(im, "alt") || "", caption: "", text: attr(im, "alt") || "" });
      return;
    }
    if (nm === "figure" || (nm === "div" && find(e, (x) => x.name === "img") && !find(e, (x) => x.name === "p" && textOf(x).trim().length > 200))) {
      const im = find(e, (x) => x.name === "img" || x.name === "image");
      const src = im && (attr(im, "src") || attr(im, "href"));
      const out = src && await pic(base, src);
      const capEl = find(e, (x) => x.name === "figcaption") || (nm === "div" ? find(e, (x) => x.name === "p") : null);
      let caption = "", ctext = "";
      if (capEl) { const ib = new Inline(); inlineFrom(capEl, ib, base); const b = ib.done(); caption = b.html; ctext = b.text; }
      if (out) { flat.push({ k: "fig", src: out, alt: (im && attr(im, "alt")) || ctext, caption, text: (im && attr(im, "alt")) || ctext || "" }); return; }
      if (nm === "figure") return;
    }
    if (/^h[1-6]$/.test(nm) || /^(p|li|pre|dt|dd|td|th|caption)$/.test(nm) || (nm === "div" || nm === "blockquote") && !(e.kids || []).some(isBlockEl)) {
      if (/^(ul|ol)$/.test(e.parent?.name) && nm !== "li") return;
      if ((e.kids || []).some((k) => isBlockEl(k) && k.name !== "img" && k.name !== "svg")) { for (const k of e.kids) if (k.t === "el") await blockFrom(k, base, ctx); return; }
      if (textOf(e).trim().length < 2) { for (const im of findAll(e, (x) => x.name === "img")) { const out = await pic(base, attr(im, "src") || ""); if (out) flat.push({ k: "fig", src: out, alt: attr(im, "alt") || "", caption: "", text: attr(im, "alt") || "" }); } return; }
      const ib = new Inline(); inlineFrom(e, ib, base);
      let k = /^h[1-6]$/.test(nm) ? nm : nm === "li" ? (ctx.ol ? "oli" : "li") : nm === "pre" ? "pre" : ctx.quote || nm === "blockquote" ? "quote" : "p";
      const b = ib.done(k);
      if (!b.text) return;
      if (/^([*#~⁂§•·]\s*){1,5}$/.test(b.text)) { flat.push({ k: "hr", text: "" }); return; }
      if (k === "p" && /\bcent(er|re)\b/.test(types(e)) && b.text.length < 120) b.cls = "center";
      flat.push(b);
      return;
    }
    const sub = { ...ctx, quote: ctx.quote || nm === "blockquote", ol: nm === "ol" ? true : nm === "ul" ? false : ctx.ol };
    if (nm === "table") warnings.push("A table was turned into plain paragraphs (tables come in a later version).");
    for (const k of e.kids || []) {
      if (k.t === "el") await blockFrom(k, base, sub);
      else if (k.t === "text" && k.v.trim() && nm !== "ul" && nm !== "ol" && nm !== "table") { const ib = new Inline(); ib.add(k.v); flat.push(ib.done(sub.quote ? "quote" : "p")); }
    }
  }

  let added = 0;
  for (const d of docs) {
    const bodyEl = find(d.tree, (e) => e.name === "body");
    if (!bodyEl) continue;
    if (/\b(cover|titlepage|halftitlepage|copyright-page|imprint|colophon|toc)\b/.test(types(bodyEl) + " " + types(find(bodyEl, (e) => e.name === "section") || { attrs: {} })) && textOf(bodyEl).trim().length < 1500) continue;
    const start = flat.length;
    await blockFrom(bodyEl, d.href);
    const mine = flat.slice(start);
    if (!mine.some((b) => b.text && b.k !== "fig")) { flat.length = start; continue; }
    // A long document holding many chapters (common in Gutenberg and older EPUBs): split at its headings.
    const wordsIn = mine.reduce((n, b) => n + (b.text ? b.text.split(" ").length : 0), 0);
    const per = {};
    for (const b of mine) if (/^h[1-6]$/.test(b.k)) per[b.k] = (per[b.k] || 0) + 1;
    const splitAt = Object.keys(per).sort().find((k) => per[k] >= 3);
    if (wordsIn > 6000 && splitAt) {
      flat.length = start;
      const firstAt = mine.findIndex((b) => b.k === splitAt);
      const pre = mine.slice(0, firstAt);
      if (pre.some((b) => b.text && !/^h[1-6]$/.test(b.k) && b.text.split(" ").length > 30)) flat.push({ k: "h1", text: tocLabel.get(d.href) || (pre.find((b) => /^h[1-6]$/.test(b.k)) || {}).text || `Part ${added + 1}`, html: "" }, ...pre.map((b) => /^h[1-6]$/.test(b.k) ? { ...b, k: "h2" } : b));
      for (const b of mine.slice(firstAt)) {
        if (b.k === splitAt) { flat.push({ ...b, k: "h1" }); added++; }
        else flat.push(/^h[1-6]$/.test(b.k) ? { ...b, k: +b.k[1] < +splitAt[1] ? "h2" : "h" + Math.min(6, Math.max(2, +b.k[1])) } : b);
      }
      continue;
    }
    // Every document starts a chapter: its first heading is the title, else the contents label.
    const hi = mine.findIndex((b) => /^h[1-6]$/.test(b.k));
    const preText = hi < 0 ? mine : mine.slice(0, hi);
    let title;
    if (hi >= 0 && preText.every((b) => b.k === "fig" || b.text.split(" ").length < 8)) {
      title = mine[hi].text;
      // "Chapter 3" followed by a subtitle heading: join them.
      const nx = mine[hi + 1];
      if (nx && /^h[1-6]$/.test(nx.k) && /^(chapter|part|book)?\s*[\divxlc]+\.?$/i.test(title.replace(/^(chapter|part|book)\s+/i, "")) ) { title += ": " + nx.text; mine.splice(hi + 1, 1); }
      mine.splice(hi, 1);
    } else title = tocLabel.get(d.href) || `Chapter ${added + 1}`;
    flat.length = start;
    flat.push({ k: "h1", text: title, html: "" }, ...mine.map((b) => /^h[1-6]$/.test(b.k) ? { ...b, k: "h" + Math.min(6, Math.max(2, +b.k[1])) } : b));
    added++;
  }
  // Documents that were only notes (an endnotes chapter) are now empty: drop them.
  const out = [];
  for (let i = 0; i < flat.length; i++) {
    if (flat[i].k === "h1") {
      let j = i + 1; while (j < flat.length && flat[j].k !== "h1" && !flat[j].text && flat[j].k !== "fig") j++;
      if ((j >= flat.length || flat[j].k === "h1") && /notes?$/i.test(flat[i].text)) { i = j - 1; continue; }
    }
    out.push(flat[i]);
  }
  const ch = chapterize(out, { forceLevel: 1 });
  return { meta, chapters: ch.chapters, images, warnings, cover, how: `${ch.chapters.length} chapters, from the EPUB’s reading order and headings.` };
}
