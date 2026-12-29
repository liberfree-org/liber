// Liber Studio: Markdown -> model. CommonMark basics: # headings, paragraphs, *em*, **strong**, `code`,
// [links](https://...), ![pictures](file.jpg "caption"), > quotes, lists, ``` code, --- or * * * scene breaks,
// footnotes [^1] with "[^1]: text", and optional front matter (title:, author:, language:, ...).
// Licence: MIT, The Liber contributors.
import { Inline, safeHref, chapterize } from "./blocks.mjs";

// Straight quotes to curly, the way Word does it (Markdown files usually have straight ones).
export const smart = (s) => s.replace(/(^|[\s(\[{\u2014\u2013-])"/g, "$1\u201c").replace(/"/g, "\u201d").replace(/(^|[\s(\[{\u2014\u2013-])'/g, "$1\u2018").replace(/'/g, "\u2019").replace(/(\S)--(\S)/g, "$1\u2014$2").replace(/\.\.\./g, "\u2026");

function inline(src, ib, notes) {
  const re = /\\([\\`*_{}\[\]()#+\-.!>~])|`([^`]+)`|\[\^([^\]]+)\]|!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|(\*\*|__)(?=\S)([\s\S]+?)(?<=\S)\8|(\*|_)(?=\S)([\s\S]+?)(?<=\S)\10(?![\w])|~~([\s\S]+?)~~|<br\s*\/?>|( {2,}|\\)\n|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;
  let last = 0, m;
  while ((m = re.exec(src))) {
    ib.add(src.slice(last, m.index));
    last = re.lastIndex;
    if (m[1]) ib.add(m[1]);
    else if (m[2] != null) ib.wrap("code", () => ib.add(m[2], true));
    else if (m[3]) { if (notes.has(m[3])) ib.note(notes.get(m[3]).text); }
    else if (m[4] != null || m[5]) ib.add(m[4] || "");
    else if (m[6]) { const h = safeHref(m[7]); if (h) ib.wrap("a", () => inline(m[6], ib, notes), ` href="${h.replace(/"/g, "%22")}"`); else inline(m[6], ib, notes); }
    else if (m[8]) ib.wrap("strong", () => inline(m[9], ib, notes));
    else if (m[10]) {
      if (m[10] === "_" && /\w/.test(src[m.index - 1] || "")) { ib.add(m[0]); }
      else ib.wrap("em", () => inline(m[11], ib, notes));
    }
    else if (m[12]) ib.wrap("s", () => inline(m[12], ib, notes));
    else if (m[13] != null || /^<br/i.test(m[0])) ib.br();
    else if (m[14]) { const h = safeHref(m[14]); ib.wrap("a", () => ib.add(m[14]), ` href="${h.replace(/"/g, "%22")}"`); }
  }
  ib.add(src.slice(last));
}

/** files: optional Map of picture name -> { bytes, type } dropped alongside the manuscript. */
export function fromMarkdown(source, files = new Map()) {
  const warnings = [];
  let src = String(source).replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const meta = {};
  const fm = src.match(/^---\n([\s\S]*?)\n(---|\.\.\.)\n/);
  if (fm) {
    src = src.slice(fm[0].length);
    for (const line of fm[1].split("\n")) {
      const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/); if (!kv) continue;
      const k = kv[1].toLowerCase(), v = kv[2].replace(/^["']|["']$/g, "").trim();
      if (k === "title") meta.title = v; else if (k === "subtitle") meta.subtitle = v;
      else if (k === "author" || k === "authors") meta.authors = v.replace(/^\[|\]$/g, "").split(/\s*(?:,| and |;)\s*/).map((s) => s.replace(/^["']|["']$/g, "")).filter(Boolean);
      else if (k === "language" || k === "lang") meta.language = v;
      else if (k === "description") meta.description = v;
      else if (k === "date" || k === "published" || k === "year") meta.published = (v.match(/\d{4}/) || [""])[0];
      else if (k === "rights" || k === "license" || k === "licence") meta.rights = v;
    }
  }
  // Footnote definitions, gathered first (they may sit anywhere).
  const notes = new Map();
  src = src.replace(/^\[\^([^\]]+)\]:[ \t]*(.*(?:\n(?: {2,}|\t).*)*)/gm, (_, id, text) => { notes.set(id, { text: smart(text.replace(/\n\s+/g, " ").trim()) }); return ""; });

  const lines = src.split("\n");
  const flat = [];
  const images = new Map();
  let para = [];
  const flush = (k = "p") => {
    if (!para.length) return;
    const raw = para.join("\n").trim(); para = [];
    if (!raw) return;
    const img = raw.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/);
    if (img && k === "p") { picture(img[2], img[1], img[3]); return; }
    const ib = new Inline(smart); inline(raw, ib, notes); flat.push(ib.done(k));
  };
  let picN = 0;
  const picture = (name, alt, caption) => {
    const base = decodeURIComponent(name.split("/").pop());
    const f = files.get(base) || files.get(name) || files.get(base.toLowerCase());
    if (!f) { warnings.push(`Picture “${name}” wasn’t found. Drop the picture file in together with the manuscript to include it.`); return; }
    const ext = (base.match(/\.(jpe?g|png|gif|webp|svg)$/i) || [, "jpg"])[1].toLowerCase().replace("jpeg", "jpg");
    const path = `images/fig-${String(++picN).padStart(3, "0")}.${ext}`;
    images.set(path, f);
    const cap = caption ? (() => { const ib = new Inline(smart); inline(caption, ib, notes); return ib.done().html; })() : "";
    flat.push({ k: "fig", src: path, alt: alt || caption || "", caption: cap, text: alt || caption || "" });
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if (/^\s*$/.test(line)) { flush(); continue; }
    if ((m = line.match(/^ {0,3}(`{3,}|~{3,})/))) {
      flush();
      const fence = m[1], code = [];
      for (i++; i < lines.length && !lines[i].startsWith(fence); i++) code.push(lines[i]);
      const ib = new Inline(smart); ib.html = code.join("\n").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>"); ib.text = code.join(" ");
      flat.push({ k: "pre", html: ib.html, text: ib.text });
      continue;
    }
    if ((m = line.match(/^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/))) { flush(); const ib = new Inline(smart); inline(m[2], ib, notes); flat.push(ib.done("h" + m[1].length)); continue; }
    if (/^ {0,3}([-*_])(\s*\1){2,}\s*$/.test(line) || /^\s*(#|\*|⁂|§)\s*$/.test(line)) {
      if (/^ {0,3}(-{3,}|={3,})\s*$/.test(line) && para.length) { const lvl = line.trim()[0] === "=" ? "h1" : "h2"; flush(lvl); continue; }
      flush(); flat.push({ k: "hr", text: "" }); continue;
    }
    if (/^ {0,3}=+\s*$/.test(line) && para.length) { flush("h1"); continue; }
    if ((m = line.match(/^ {0,3}>\s?(.*)$/))) {
      flush();
      const q = [m[1]];
      while (i + 1 < lines.length && (m = lines[i + 1].match(/^ {0,3}>\s?(.*)$/))) { q.push(m[1]); i++; }
      // A quote can hold several paragraphs: each becomes its own quote block.
      for (const part of q.join("\n").split(/\n\s*\n/)) { para = [part]; flush("quote"); }
      continue;
    }
    if ((m = line.match(/^ {0,3}([-*+]|\d{1,9}[.)])\s+(.*)$/))) {
      flush();
      const k = /\d/.test(m[1]) ? "oli" : "li";
      para = [m[2]];
      while (i + 1 < lines.length && /^\s{2,}\S/.test(lines[i + 1]) && !/^\s*([-*+]|\d{1,9}[.)])\s/.test(lines[i + 1])) para.push(lines[++i].trim());
      flush(k);
      continue;
    }
    para.push(line.replace(/^ {1,3}/, ""));
  }
  flush();
  const ch = chapterize(flat);
  if (!meta.title && ch.title) meta.title = ch.title;
  const unused = [...notes.keys()].filter((id) => !src.includes(`[^${id}]`));
  if (unused.length) warnings.push(`${unused.length} footnote${unused.length > 1 ? "s are" : " is"} never referred to in the text, so ${unused.length > 1 ? "they were" : "it was"} left out.`);
  return { meta, chapters: ch.chapters, images, warnings, how: ch.how };
}
