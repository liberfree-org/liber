// A tiny HTML reader and XHTML writer for Liber book pages. No packages.
// Liber pages are made by our own tools, so they are tidy HTML; this reads them into a small tree
// and writes them back as XHTML, which EPUB needs (closed tags, quoted attributes, XML entities only).

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style"]);
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", shy: "­", mdash: "—", ndash: "–", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", copy: "©", reg: "®", trade: "™", times: "×", middot: "·", deg: "°", pound: "£", eacute: "é" };

export const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : NAMED[e] ?? m);

export const el = (name, attrs = {}, kids = []) => {
  const n = { t: "el", name, attrs: Object.entries(attrs).filter(([, v]) => v != null), kids: [], parent: null };
  for (const k of kids) append(n, k);
  return n;
};
export const text = (v) => ({ t: "text", v, parent: null });
export const append = (parent, node) => { if (typeof node === "string") node = text(node); node.parent = parent; parent.kids.push(node); return node; };
export const attr = (n, k) => n.attrs?.find(([a]) => a === k)?.[1];
export const setAttr = (n, k, v) => { const a = n.attrs.find(([x]) => x === k); if (v == null) n.attrs = n.attrs.filter(([x]) => x !== k); else if (a) a[1] = v; else n.attrs.push([k, v]); };
export const hasClass = (n, c) => (attr(n, "class") || "").split(/\s+/).includes(c);

/** Parse HTML into a tree: { t: "root", kids }. Elements: { t: "el", name, attrs: [[k, v]], kids }. Text: { t: "text", v }. */
export function parse(html) {
  const root = { t: "root", kids: [], parent: null };
  let cur = root;
  const re = /<!--[\s\S]*?-->|<![^>]*>|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+|<)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[5] != null) { append(cur, text(decode(m[5]))); continue; }
    if (m[1]) { // close tag: pop to the matching open element, if there is one
      const name = m[1].toLowerCase();
      for (let n = cur; n && n.t === "el"; n = n.parent) if (n.name === name) { cur = n.parent; break; }
      continue;
    }
    if (!m[2]) continue; // comment or doctype
    const name = m[2].toLowerCase();
    const attrs = [];
    const ar = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let a;
    while ((a = ar.exec(m[3] || ""))) attrs.push([a[1].toLowerCase(), decode(a[2] ?? a[3] ?? a[4] ?? "")]);
    const node = append(cur, { t: "el", name, attrs, kids: [], parent: null });
    if (RAW.has(name)) { // keep raw text up to the closing tag
      const end = html.toLowerCase().indexOf(`</${name}`, re.lastIndex);
      const stop = end < 0 ? html.length : end;
      append(node, text(html.slice(re.lastIndex, stop)));
      re.lastIndex = stop;
      const close = html.indexOf(">", stop);
      re.lastIndex = close < 0 ? html.length : close + 1;
      continue;
    }
    if (!VOID.has(name) && !m[4]) cur = node;
  }
  return root;
}

const escText = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s) => escText(String(s)).replace(/"/g, "&quot;");

/** Write a node (or a list of nodes) as XHTML. */
export function xhtml(node) {
  if (Array.isArray(node)) return node.map(xhtml).join("");
  if (node.t === "text") return escText(node.v);
  if (node.t === "root") return xhtml(node.kids);
  const at = node.attrs.map(([k, v]) => ` ${k}="${escAttr(v)}"`).join("");
  if (VOID.has(node.name)) return `<${node.name}${at}/>`;
  return `<${node.name}${at}>${xhtml(node.kids)}</${node.name}>`;
}

/** Every element under n, depth first, in document order. */
export function* walk(n) {
  for (const k of n.kids || []) { if (k.t === "el") { yield k; yield* walk(k); } }
}
export const find = (n, test) => { for (const e of walk(n)) if (test(e)) return e; return null; };
export const findAll = (n, test) => [...walk(n)].filter(test);
export const textOf = (n) => (n.t === "text" ? n.v : (n.kids || []).map(textOf).join(""));
export const remove = (n) => { const p = n.parent; if (p) p.kids.splice(p.kids.indexOf(n), 1); n.parent = null; };
export const insertAfter = (ref, node) => { const p = ref.parent; node.parent = p; p.kids.splice(p.kids.indexOf(ref) + 1, 0, node); return node; };
export const unwrap = (n) => { const p = n.parent; const i = p.kids.indexOf(n); for (const k of n.kids) k.parent = p; p.kids.splice(i, 1, ...n.kids); };
