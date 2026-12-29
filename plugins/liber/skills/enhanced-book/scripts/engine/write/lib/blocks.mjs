// Shared pieces for Liber Studio's importers: an inline builder (safe HTML + plain text + footnote
// positions, built together) and chapterize(), which turns a flat list of blocks into chapters.
// Licence: MIT, The Liber contributors.
import { esc } from "./build.mjs";

/** Builds one block's inline HTML and its plain text side by side, so footnote marks know their place. */
export class Inline {
  constructor(filter) { this.filter = filter; this.html = ""; this.text = ""; this.notes = []; this.stack = []; }
  add(s, raw) { if (!s) return; if (this.filter && !raw) s = this.filter(s); s = s.replace(/[\t\r\n]+/g, " "); if (!this.text || /\s$/.test(this.text)) s = s.replace(/^ +/, ""); s = s.replace(/ {2,}/g, " "); if (!s) return; this.html += esc(s).replace(/&quot;/g, '"'); this.text += s; }
  open(tag, attrs = "") { this.html += `<${tag}${attrs}>`; this.stack.push(tag); }
  close(tag) { const i = this.stack.lastIndexOf(tag); if (i < 0) return; for (let j = this.stack.length - 1; j >= i; j--) this.html += `</${this.stack[j]}>`; this.stack.length = i; }
  wrap(tag, fn, attrs = "") { this.open(tag, attrs); fn(); this.close(tag); }
  br() { this.html += "<br>"; this.text += " "; }
  note(text) { const t = String(text || "").replace(/\s+/g, " ").trim(); if (t) this.notes.push({ at: this.text.replace(/\s+$/, "").length, text: t }); }
  done(k = "p", extra = {}) {
    while (this.stack.length) this.html += `</${this.stack.pop()}>`;
    const html = this.html.replace(/^(\s|<br>)+|(\s|<br>)+$/g, "").replace(/(<(i|em|b|strong|code|sup|sub)>)\s*<\/\2>/g, "");
    const text = this.text.replace(/\s+/g, " ").trim();
    return { k, html, text, ...(this.notes.length ? { notes: this.notes } : {}), ...extra };
  }
}

/** Safe link targets only: web, mail and in-book anchors are dropped to plain text. */
export const safeHref = (h) => /^(https?:|mailto:)/i.test(String(h || "").trim()) ? String(h).trim() : null;

const CHAPTER_WORD = /^(chapter|part|book|prologue|epilogue|preface|foreword|introduction|afterword|acknowledg|appendix|interlude|act|kapitel|chapitre|cap[ií]tulo|capitolo|teil)\b|^[IVXLC]+\.?$|^\d{1,3}\.?$/i;

/**
 * Flat blocks (headings are k "h1".."h6") -> { title?, chapters: [{ title, blocks }] }.
 * Picks the chapter level: the highest heading level used more than once; a single top heading at the
 * very start is the book's title. With no headings, short "Chapter 4" style lines become chapters.
 */
export function chapterize(flat, opts = {}) {
  const out = { title: null, chapters: [], how: "" };
  const lv = (b) => /^h[1-6]$/.test(b.k) ? +b.k[1] : 0;
  let list = flat.filter((b) => b.k === "hr" || b.k === "fig" || b.text);
  const counts = {};
  for (const b of list) if (lv(b)) counts[lv(b)] = (counts[lv(b)] || 0) + 1;
  let levels = Object.keys(counts).map(Number).sort();
  if (levels.length && counts[levels[0]] === 1 && levels.length > 1) {
    const i = list.findIndex((b) => lv(b) === levels[0]);
    if (list.slice(0, i).every((b) => !b.text || b.text.split(" ").length < 12)) { out.title = list[i].text; list.splice(i, 1); levels = levels.slice(1); }
  }
  let top = levels[0];
  if (opts.forceLevel) top = opts.forceLevel;
  if (!top) {
    // No headings: short lines that read like chapter titles.
    let n = 0;
    list = list.map((b) => {
      if (b.k === "p" && b.text.length <= 60 && CHAPTER_WORD.test(b.text) && !/[.,;:]$/.test(b.text.replace(/^\d+\.$|^[IVXLC]+\.$/, ""))) { n++; return { ...b, k: "h1" }; }
      return b;
    });
    if (n >= 2) { top = 1; out.how = `${n} chapters found from lines like “${list.find((b) => b.k === "h1").text}”.`; }
  } else out.how = `Chapters start at each ${top === 1 ? "Heading 1" : "Heading " + top}.`;
  let cur = null;
  for (const b of list) {
    const l = lv(b);
    if (top && l === top) { cur = { title: b.text, blocks: [] }; out.chapters.push(cur); continue; }
    if (!cur) { cur = { title: opts.firstTitle || "Opening", blocks: [] }; out.chapters.push(cur); }
    if (l) cur.blocks.push({ ...b, k: l - (top || 0) <= 1 ? "h2" : "h3" });
    else cur.blocks.push(b);
  }
  if (!top) out.how = "No chapter headings found, so the book is one chapter. Split it with Heading 1 (Word) or # (Markdown) for chapters.";
  // An "Opening" with no real text (a title, a stray line) is dropped; anything longer stays for the author to judge.
  if (out.chapters.length > 1 && out.chapters[0].title === (opts.firstTitle || "Opening") && out.chapters[0].blocks.every((b) => b.k !== "fig" && (!b.text || b.text.split(" ").length < 4)) && out.chapters[0].blocks.length <= 3) out.chapters.shift();
  for (const c of out.chapters) c.blocks = c.blocks.filter((b, i, a) => !(b.k === "hr" && (i === 0 || i === a.length - 1 || a[i - 1].k === "hr")));
  return out;
}
