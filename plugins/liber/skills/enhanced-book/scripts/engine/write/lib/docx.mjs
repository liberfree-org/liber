// Liber Studio: Word (.docx) -> model. Reads the document's own structure: Heading 1 starts a chapter,
// Heading 2/3 are section headings, Quote style is a quotation, lists stay lists, italics and bold stay,
// pictures become figures (with the Caption paragraph under them), footnotes and endnotes become notes,
// a line of * * * (or #) is a scene break. Title / Subtitle styles fill in the book's details.
// Licence: MIT, The Liber contributors.
import { readZip } from "../../check/zip.mjs";
import { parse, local, walk, kids, attr, textOf, find, findAll } from "./xml.mjs";
import { Inline, safeHref, chapterize } from "./blocks.mjs";

const td = new TextDecoder();
const W = (n, name) => n.t === "el" && local(n.name) === name.toLowerCase();

export async function fromDocx(bytes) {
  const zip = readZip(bytes);
  const names = new Set(zip.entries.map((e) => e.name));
  const read = async (n) => (names.has(n) ? td.decode(await zip.read(n)) : null);
  const doc = await read("word/document.xml");
  if (!doc) throw new Error("This doesn’t look like a Word document (.docx). Old .doc files: open in Word and Save As .docx.");
  const warnings = [];
  const tree = parse(doc);
  const body = find(tree, (e) => W(e, "body"));

  // Styles: id -> { name, level (heading), kind }
  const styles = new Map();
  const st = await read("word/styles.xml");
  if (st) for (const s of findAll(parse(st), (e) => W(e, "style"))) {
    const id = attr(s, "styleId"), nm = find(s, (e) => W(e, "name")), name = (nm ? attr(nm, "val") : id || "").toLowerCase();
    const ol = find(s, (e) => W(e, "outlineLvl"));
    const based = find(s, (e) => W(e, "basedOn"));
    styles.set(id, { name, outline: ol ? +attr(ol, "val") : null, based: based ? attr(based, "val") : null });
  }
  const styleInfo = (id) => {
    for (let i = 0, s = styles.get(id); s && i < 8; i++, s = styles.get(s.based)) {
      let m;
      if (s.name === "title") return { title: true };
      if (s.name === "subtitle") return { subtitle: true };
      if ((m = s.name.match(/^heading (\d)$/))) return { level: +m[1] };
      if (/quote/.test(s.name) || s.name === "block text") return { quote: true };
      if (s.name === "caption") return { caption: true };
      if (/list/.test(s.name)) return { list: true };
      if (s.outline != null && s.outline < 6) return { level: s.outline + 1 };
    }
    const raw = String(id || "").toLowerCase();
    let m;
    if ((m = raw.match(/^heading(\d)$/))) return { level: +m[1] };
    if (raw === "title") return { title: true };
    return {};
  };

  // Lists: numId -> level -> numFmt
  const numFmt = new Map();
  const numXml = await read("word/numbering.xml");
  if (numXml) {
    const nt = parse(numXml), abs = new Map();
    for (const a of findAll(nt, (e) => W(e, "abstractNum"))) {
      const lv = {};
      for (const l of kids(a, (e) => W(e, "lvl"))) { const f = find(l, (e) => W(e, "numFmt")); lv[attr(l, "ilvl")] = f ? attr(f, "val") : "bullet"; }
      abs.set(attr(a, "abstractNumId"), lv);
    }
    for (const n of findAll(nt, (e) => W(e, "num"))) { const a = find(n, (e) => W(e, "abstractNumId")); numFmt.set(attr(n, "numId"), abs.get(a && attr(a, "val")) || {}); }
  }

  // Relationships (links, pictures)
  const rels = new Map();
  const relXml = await read("word/_rels/document.xml.rels");
  if (relXml) for (const r of findAll(parse(relXml), (e) => local(e.name) === "relationship")) rels.set(attr(r, "Id"), { target: attr(r, "Target"), external: attr(r, "TargetMode") === "External" });

  // Footnotes and endnotes: id -> plain text
  const notesOf = async (file, tag) => {
    const m = new Map(), x = await read(file);
    if (x) for (const n of findAll(parse(x), (e) => W(e, tag))) {
      if (attr(n, "type") && attr(n, "type") !== "normal") continue;
      const t = findAll(n, (e) => W(e, "p")).map((p) => runsText(p)).join(" ").replace(/\s+/g, " ").trim();
      m.set(attr(n, "id"), t);
    }
    return m;
  };
  const runsText = (p) => findAll(p, (e) => W(e, "t") || W(e, "tab")).map((e) => (W(e, "tab") ? " " : textOf(e))).join("");
  const foot = await notesOf("word/footnotes.xml", "footnote"), end = await notesOf("word/endnotes.xml", "endnote");

  const meta = {};
  const cp = await read("docProps/core.xml");
  if (cp) {
    const c = parse(cp);
    const g = (n) => { const e = find(c, (x) => local(x.name) === n); return e ? textOf(e).trim() : ""; };
    if (g("title")) meta.title = g("title");
    if (g("creator")) meta.authors = [g("creator")];
    if (g("language")) meta.language = g("language");
    if (g("description")) meta.description = g("description");
  }
  let langSeen = null;

  const images = new Map();
  let picN = 0;
  const flat = [];

  function runs(node, ib, figs) {
    for (const k of node.kids || []) {
      if (k.t !== "el") continue;
      const n = local(k.name);
      if (n === "r") {
        const pr = find(k, (e) => W(e, "rPr"));
        const on = (tag) => { const e = pr && kids(pr, (x) => W(x, tag))[0]; return e && !/^(0|false|none)$/i.test(attr(e, "val") || "1"); };
        const va = pr && kids(pr, (x) => W(x, "vertAlign"))[0], vav = va ? attr(va, "val") : "";
        const lang = pr && kids(pr, (x) => W(x, "lang"))[0];
        if (lang && !langSeen) langSeen = attr(lang, "val");
        const tags = [on("b") && "strong", on("i") && "em", vav === "superscript" && "sup", vav === "subscript" && "sub", on("strike") && "s"].filter(Boolean);
        tags.forEach((t) => ib.open(t));
        for (const c of k.kids) {
          if (c.t !== "el") continue;
          const cn = local(c.name);
          if (cn === "t") ib.add(on("caps") ? textOf(c).toUpperCase() : textOf(c));
          else if (cn === "tab") ib.add(" ");
          else if (cn === "br" && attr(c, "type") !== "page" && attr(c, "type") !== "column") ib.br();
          else if (cn === "nobreakhyphen") ib.add("‑");
          else if (cn === "footnotereference") ib.note(foot.get(attr(c, "id")));
          else if (cn === "endnotereference") ib.note(end.get(attr(c, "id")));
          else if (cn === "drawing" || cn === "pict" || cn === "object") {
            const blip = find(c, (e) => local(e.name) === "blip" || local(e.name) === "imagedata");
            const rid = blip && (attr(blip, "embed") || attr(blip, "id"));
            const docPr = find(c, (e) => local(e.name) === "docpr");
            if (rid && rels.get(rid)) figs.push({ target: rels.get(rid).target, alt: docPr ? attr(docPr, "descr") || attr(docPr, "title") || "" : "" });
          }
        }
        tags.reverse().forEach((t) => ib.close(t));
      } else if (n === "hyperlink") {
        const rel = rels.get(attr(k, "id")), h = rel && rel.external ? safeHref(rel.target) : null;
        if (h) ib.wrap("a", () => runs(k, ib, figs), ` href="${h.replace(/"/g, "%22")}"`); else runs(k, ib, figs);
      } else if (n === "smarttag" || n === "ins" || n === "sdt" || n === "sdtcontent" || n === "fldsimple" || n === "customxml") runs(k, ib, figs);
      // w:del (tracked deletions) and w:moveFrom are skipped.
    }
  }

  async function picture(f) {
    const p = ("word/" + f.target).replace(/\/[^/]+\/\.\.\//g, "/").replace(/^word\/\//, "word/");
    const path = f.target.startsWith("/") ? f.target.slice(1) : p;
    if (!names.has(path)) return null;
    const ext = (path.match(/\.(jpe?g|png|gif|webp)$/i) || [])[1];
    if (!ext) { warnings.push(`A picture in a format reading apps can’t show (${path.split(".").pop()}) was left out. Save it as JPEG or PNG in Word.`); return null; }
    const out = `images/fig-${String(++picN).padStart(3, "0")}.${ext.toLowerCase().replace("jpeg", "jpg")}`;
    images.set(out, { bytes: await zip.read(path), type: ext.toLowerCase() === "png" ? "image/png" : "image/jpeg" });
    return out;
  }

  async function paragraph(p) {
    const ppr = kids(p, (e) => W(e, "pPr"))[0];
    const sid = ppr && kids(ppr, (e) => W(e, "pStyle"))[0];
    const info = styleInfo(sid ? attr(sid, "val") : null);
    const ol = ppr && kids(ppr, (e) => W(e, "outlineLvl"))[0];
    if (ol && !info.level && +attr(ol, "val") < 6) info.level = +attr(ol, "val") + 1;
    const num = ppr && find(ppr, (e) => W(e, "numPr"));
    const jc = ppr && kids(ppr, (e) => W(e, "jc"))[0];
    const ib = new Inline(), figs = [];
    runs(p, ib, figs);
    for (const f of figs) { const src = await picture(f); if (src) flat.push({ k: "fig", src, alt: f.alt, caption: "", text: f.alt || "" }); }
    const b = ib.done();
    if (!b.text) return;
    if (info.caption) { const last = flat.at(-1); if (last && last.k === "fig" && !last.caption) { last.caption = b.html; if (!last.alt) last.alt = b.text; last.text = last.alt; return; } }
    if (/^([*#~⁂§•·]\s*){1,5}$/.test(b.text)) { flat.push({ k: "hr", text: "" }); return; }
    if (info.title) { if (!meta.titleFromStyle) { meta.titleFromStyle = true; meta.title = b.text; } return; }
    if (info.subtitle) { if (!meta.subtitle) meta.subtitle = b.text; return; }
    if (info.level) { flat.push({ ...b, k: "h" + Math.min(6, info.level) }); return; }
    if (num || info.list) {
      const ilvl = num && find(num, (e) => W(e, "ilvl")), nid = num && find(num, (e) => W(e, "numId"));
      const fmt = nid ? (numFmt.get(attr(nid, "val")) || {})[ilvl ? attr(ilvl, "val") : "0"] : "bullet";
      if (nid && attr(nid, "val") === "0") { flat.push(b); return; }
      flat.push({ ...b, k: fmt && fmt !== "bullet" && fmt !== "none" ? "oli" : "li" }); return;
    }
    if (info.quote) { flat.push({ ...b, k: "quote" }); return; }
    flat.push(jc && attr(jc, "val") === "center" && b.text.length < 120 ? { ...b, cls: "center" } : b);
  }

  async function blocks(n) {
    for (const k of n.kids || []) {
      if (k.t !== "el") continue;
      const nm = local(k.name);
      if (nm === "p") await paragraph(k);
      else if (nm === "tbl") { warnings.push("A table was turned into plain paragraphs (tables come in a later version)."); for (const p of findAll(k, (e) => W(e, "p"))) await paragraph(p); }
      else if (nm === "sdt" || nm === "sdtcontent" || nm === "customxml") await blocks(k);
    }
  }
  await blocks(body);
  delete meta.titleFromStyle;
  if (!meta.language && langSeen) meta.language = langSeen;
  const ch = chapterize(flat);
  if (!meta.title && ch.title) meta.title = ch.title;
  return { meta, chapters: ch.chapters, images, warnings, how: ch.how };
}
