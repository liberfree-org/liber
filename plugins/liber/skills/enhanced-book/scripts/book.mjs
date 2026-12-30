// What the skill's tools share: reading a built Liber book, and finding the paragraph that holds a phrase.
// Node 18+, no packages, no network. Licence: MIT, The Liber contributors.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export class Stop extends Error { constructor(m, code = 1) { super(m); this.code = code; } }
export const json = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch (e) { throw new Stop(`${f}: ${e.message}`); } };

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] !== "#" ? NAMED[e.toLowerCase()] ?? m : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1))));

export function openBook(dir) {
  if (!dir || !existsSync(join(dir, "book.json"))) throw new Stop(`${dir || "(nothing)"} is not a Liber book's folder: it has no book.json.`, 2);
  const book = json(join(dir, "book.json"));
  const chapters = book.chapters.filter((c) => /^ch-\d{3}\.html$/.test(c.file)).map((c) => {
    const html = readFileSync(join(dir, c.file), "utf8"), n = +c.file.slice(3, 6), blocks = [];
    for (const m of html.matchAll(/<(p|h[1-6]|li|blockquote|figure|table)\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)) {
      const runs = m[3].split(/<[^>]+>/).map(decode);
      blocks.push({ id: m[2], tag: m[1], runs, text: runs.join("") });
    }
    return { n, file: c.file, title: c.title, blocks };
  });
  return { dir, book, chapters, chapter: (n) => chapters.find((c) => c.n === n) };
}

/** The paragraph that holds a phrase. It has to be in the chapter once; a note's phrase also inside one run of text. */
export function placer(b, bad) {
  return (what, n, phrase, whole = false) => {
    const c = b.chapter(n);
    if (!c) { bad.push(`${what}: there is no chapter ${n}`); return null; }
    if (phrase == null) return { at: `c${String(n).padStart(3, "0")}-h` };
    if (!phrase.trim()) { bad.push(`${what}, chapter ${n}: the phrase is empty`); return null; }
    const id = c.blocks.find((x) => x.id === phrase);
    if (id) return { at: id.id };
    const count = (s, p) => s.split(p).length - 1;
    for (const p of [phrase, phrase.replace(/'/g, "’")]) {
      const hits = c.blocks.flatMap((x) => { const k = whole ? x.runs.reduce((s, r) => s + count(r, p), 0) : count(x.text, p); return Array(k).fill(x); });
      if (hits.length === 1) return { at: hits[0].id, quote: p };
      if (hits.length > 1) { bad.push(`${what}, chapter ${n}: “${phrase}” is there ${hits.length} times; use more of the sentence`); return null; }
    }
    const split = whole && c.blocks.some((x) => x.text.includes(phrase));
    bad.push(`${what}, chapter ${n}: “${phrase}” ${split ? "runs across italics or another tag; use words on one side of it" : "is not there"}`);
    return null;
  };
}
