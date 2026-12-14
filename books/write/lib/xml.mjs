// A small, forgiving XML and HTML reader for Liber Studio. Works in browsers and Node 18+, no packages.
// It reads Word's XML (w:p, w:r), EPUB's XHTML and plain HTML into one small tree:
//   { t: "root", kids }   elements { t: "el", name, attrs: {k: v}, kids, parent }   text { t: "text", v }
// Licence: MIT, The Liber contributors.

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style"]);
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", shy: "­", mdash: "—", ndash: "–", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»", copy: "©", reg: "®", trade: "™", times: "×", middot: "·",
  deg: "°", pound: "£", euro: "€", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", uuml: "ü", ouml: "ö", auml: "ä", szlig: "ß",
  thinsp: " ", ensp: " ", emsp: " ", zwj: "‍", zwnj: "‌", bull: "•", dagger: "†", Dagger: "‡", sect: "§", para: "¶" };

export const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
  if (e[0] !== "#") return NAMED[e] ?? m;
  const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  try { return String.fromCodePoint(n); } catch { return ""; }
});

/** Parse XML or HTML. opts.html: lowercase names, void elements, raw script/style. */
export function parse(src, opts = {}) {
  const html = !!opts.html;
  const root = { t: "root", kids: [], parent: null };
  let cur = root;
  const add = (n) => { n.parent = cur; cur.kids.push(n); return n; };
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/([A-Za-z_][\w:.-]*)\s*>|<([A-Za-z_][\w:.-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+|<)/g;
  let m;
  while ((m = re.exec(src))) {
    if (m[6] != null) { add({ t: "text", v: decode(m[6]) }); continue; }
    if (m[1] != null) { add({ t: "text", v: m[1] }); continue; }
    if (m[2]) {
      const name = html ? m[2].toLowerCase() : m[2];
      for (let n = cur; n && n.t === "el"; n = n.parent) if (n.name === name) { cur = n.parent; break; }
      continue;
    }
    if (!m[3]) continue;
    const name = html ? m[3].toLowerCase() : m[3];
    const attrs = {};
    const ar = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let a;
    while ((a = ar.exec(m[4] || ""))) attrs[html ? a[1].toLowerCase() : a[1]] = decode(a[2] ?? a[3] ?? a[4] ?? "");
    const node = add({ t: "el", name, attrs, kids: [], parent: null });
    if (html && RAW.has(name)) {
      const end = src.toLowerCase().indexOf(`</${name}`, re.lastIndex);
      const stop = end < 0 ? src.length : end;
      node.kids.push({ t: "text", v: src.slice(re.lastIndex, stop), parent: node });
      const close = src.indexOf(">", stop);
      re.lastIndex = close < 0 ? src.length : close + 1;
      continue;
    }
    if (m[5] || (html && VOID.has(name))) continue;
    cur = node;
  }
  return root;
}

/** Local name without a namespace prefix: "w:p" -> "p", "epub:type" -> "type". */
export const local = (name) => name.slice(name.indexOf(":") + 1).toLowerCase();
export function* walk(n) { for (const k of n.kids || []) if (k.t === "el") { yield k; yield* walk(k); } }
export const find = (n, test) => { for (const e of walk(n)) if (test(e)) return e; return null; };
export const findAll = (n, test) => [...walk(n)].filter(test);
export const kids = (n, test = () => true) => (n.kids || []).filter((k) => k.t === "el" && test(k));
export const textOf = (n) => (n.t === "text" ? n.v : (n.kids || []).map(textOf).join(""));
/** Attribute by name, ignoring any namespace prefix (w:val, val). */
export const attr = (n, k) => {
  if (!n.attrs) return undefined;
  if (k in n.attrs) return n.attrs[k];
  for (const [a, v] of Object.entries(n.attrs)) if (local(a) === k.toLowerCase()) return v;
  return undefined;
};
