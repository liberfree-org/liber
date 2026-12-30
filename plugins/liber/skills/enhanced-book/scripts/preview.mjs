// One HTML file that shows the whole book, in the real reader, anywhere Claude can show a page: beside the chat, as an
// artifact, or in a browser. It asks the network for nothing, so everything it needs is inside it.
// Node 18+, no packages. Licence: MIT, The Liber contributors.
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { openBook } from "./book.mjs";

const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml", ".avif": "image/avif", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".mp4": "video/mp4" };
const LIMIT = 11e6;   // bytes of pictures and sound: base64 adds a third, and an artifact may be 16 MB
const inScript = (v) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/* Runs inside each page before the reader does. The page has no address of its own, so it is given one; data comes from
   the outer page (directly, or by message where the two may not touch); and a link tells the outer page what to show next. */
function guest(at) {
  var D = null, kept = {}, waiting = {}, count = 0;
  try { D = parent.LIBER_PREVIEW; D = D && D.text ? D : null; } catch (e) { D = null; }
  function own(o, f) { return Object.prototype.hasOwnProperty.call(o, f); }
  function want(kind, f) { if (D) return Promise.resolve(own(D[kind], f) ? D[kind][f] : null); return new Promise(function (ok) { var id = ++count; waiting[id] = ok; parent.postMessage({ want: kind, file: f, id: id }, "*"); }); }
  window.addEventListener("message", function (e) { var d = e.data; if (e.source === parent && d && waiting[d.id]) { waiting[d.id](d.data); delete waiting[d.id]; } });
  if (!D) at.sound.forEach(function (f) { want("media", f).then(function (v) { kept[f] = v; }); });
  var base = "https://book.local/preview/", left = false;
  function go(url) { if (left) return; var u = new URL(url, base + at.page); if (u.href.indexOf(base) === 0) { left = true; parent.postMessage({ go: u.href.slice(base.length) }, "*"); } else window.open(u.href, "_blank", "noopener"); }
  var here = new URL(at.page + at.hash, base), loc = { reload: function () { go(at.page); }, replace: go, assign: go, toString: function () { return here.href; } };
  ["origin", "protocol", "host", "hostname", "pathname", "search"].forEach(function (k) { loc[k] = here[k]; });
  Object.defineProperty(loc, "href", { get: function () { return here.href; }, set: go });
  Object.defineProperty(loc, "hash", { get: function () { return here.hash; }, set: function (h) { here.hash = h; var e = document.getElementById(here.hash.slice(1)); if (e) e.scrollIntoView(); } });
  function move(s, t, url) { if (url) { here = new URL(url, here.href); loc.pathname = here.pathname; loc.search = here.search; } }
  var hist = { state: null, length: 1, pushState: move, replaceState: move, back: function () {}, forward: function () {}, go: function () {} };
  function file(url) { try { var u = new URL(url, base + at.page).href.split(/[?#]/)[0]; return u.indexOf(base) === 0 ? decodeURIComponent(u.slice(base.length)) : null; } catch (e) { return null; } }
  function get(url) {
    var f = file(url && url.url || url);
    return (f ? want("text", f) : Promise.resolve(null)).then(function (t) { return t == null ? new Response("", { status: 404 }) : new Response(t, { headers: { "Content-Type": /html$/.test(f) ? "text/html" : "application/json" } }); });
  }
  function name(url) { return url && !/^(data|blob):/.test(url) ? file(url) : null; }
  function inside(url) { var f = name(url); return f && (D ? own(D.media, f) && D.media[f] : kept[f]) || null; }
  [HTMLImageElement, HTMLMediaElement].forEach(function (C) {
    var d = Object.getOwnPropertyDescriptor(C.prototype, "src");
    Object.defineProperty(C.prototype, "src", { configurable: true, enumerable: true, get: d.get, set: function (v) { var to = inside(v); if (to) d.set.call(this, to); else this.setAttribute("src", v); } });
  });
  function mend(n) { if (n.nodeType !== 1) return; (n.matches("img[src],video[src],audio[src],video[poster]") ? [n] : []).concat([].slice.call(n.querySelectorAll("img[src],video[src],audio[src],video[poster]"))).forEach(function (e) {
    ["src", "poster"].forEach(function (k) { var v = e.getAttribute(k), to = v && inside(v), f = name(v); if (to) e.setAttribute(k, to);
      else if (f && !D) want("media", f).then(function (d) { if (d) { kept[f] = d; if (e.getAttribute(k) === v) e.setAttribute(k, d); } }); }); }); }
  new MutationObserver(function (all) { all.forEach(function (m) { if (m.type === "attributes") mend(m.target); else m.addedNodes.forEach(mend); }); }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "poster"] });
  window.addEventListener("click", function (e) { var a = e.target.closest && e.target.closest("a[href]"); if (!a) return; var h = a.getAttribute("href"), same = h.charAt(0) === "#";
    if (e.defaultPrevented) return; e.preventDefault(); if (same) { var t = document.getElementById(h.slice(1)); if (t) t.scrollIntoView(); } else if (/\.(html)?([?#]|$)|^https?:|^[^.]*$/.test(h)) go(h); });
  return { location: loc, history: hist, fetch: get };
}

/* The outer page. */
function host(D, guestCode) {
  var frame = document.getElementById("book"), box = document.getElementById("box"), pick = document.getElementById("page");
  function show(to) {
    var m = /^([^#?]*)(?:\?[^#]*)?(#.*)?$/.exec(to), page = m[1] || "index.html", html = D.text[page]; if (!html) return;
    var hash = m[2] || "", old = frame, next = document.createElement("iframe"); next.id = "book"; next.title = "The book"; next.setAttribute("allow", "autoplay; fullscreen");
    var at = { page: page, hash: hash, sound: Object.keys(D.media).filter(function (f) { return /(mp3|m4a|mp4)$/i.test(f); }) };
    var end = "<" + "/script>", run = "<script>window.liberGuest = (" + guestCode + ")(" + JSON.stringify(at).replace(/</g, "\\u003c") + ");" + end;
    var reader = "<script>(function (location, history, fetch) {\n" + D.reader + "\n})(liberGuest.location, liberGuest.history, liberGuest.fetch);" + end;
    next.srcdoc = html.replace(/<link rel="stylesheet" href="style\.css">/, function () { return "<style>" + D.style + "</style>" + run; })
      .replace(/<script src="liber\.js" defer><\/script>/, "").replace(/<\/body>/, function () { return reader + "</body>"; })
      .replace(/<img([^>]*?) src="([^"]+)"/g, function (all, a, f) { return D.media[f] ? "<img" + a + ' src="' + D.media[f] + '"' : all; });
    old.replaceWith(next); frame = next; pick.value = page;
  }
  window.addEventListener("message", function (e) { var d = e.data; if (e.source !== frame.contentWindow || !d) return;
    if (typeof d.go === "string") show(d.go); else if (d.want === "text" || d.want === "media") frame.contentWindow.postMessage({ id: d.id, data: Object.prototype.hasOwnProperty.call(D[d.want], d.file) ? D[d.want][d.file] : null }, "*"); });
  pick.addEventListener("change", function () { show(pick.value); });
  [].forEach.call(document.querySelectorAll("[data-size]"), function (b) { b.addEventListener("click", function () { box.className = b.dataset.size; [].forEach.call(document.querySelectorAll("[data-size]"), function (x) { x.setAttribute("aria-pressed", String(x === b)); }); show(pick.value); }); });
  show("index.html");
}

/** Writes the preview, and says what would not fit in it. */
export function preview(dir, out) {
  const b = openBook(dir), read = (f) => readFileSync(join(dir, f), "utf8"), text = {}, media = {}, left = [], m = structuredClone(b.book);
  /* The map needs a website: its place in the preview is a list. */
  m.layers = (m.layers || []).filter((l) => l.kind !== "places");
  /* The author is looking, so nothing from later chapters is hidden, and every extra is switched on. */
  m.fiction = false; for (const l of m.layers) if (l.kind !== "translation" && l.kind !== "audio") l.on = true;
  text["book.json"] = JSON.stringify(m);
  const files = readdirSync(dir, { recursive: true }).map((f) => String(f).split("\\").join("/")).filter((f) => !f.startsWith("map/") && statSync(join(dir, f)).isFile());
  for (const f of files) if (/\.html$/.test(f)) text[f] = read(f).replace(/ data-ch="\d+"/g, "").replace('<div class="lx-map-slot" id="story-map" aria-label="Map"></div>\n', '<p class="lede">The map shows in the finished book, not in this preview.</p>\n'); else if (/^layers\/.*\.json$/.test(f) && f !== "layers/places.json") text[f] = read(f);
  /* Pictures first, then films and sound from the smallest up, for as long as there is room. */
  let room = LIMIT - Object.values(text).reduce((n, t) => n + t.length, 0) * 0.75;
  const size = (f) => statSync(join(dir, f)).size, kind = (f) => (/\.(mp3|m4a|mp4)$/i.test(f) ? 1 : 0);
  for (const f of files.filter((x) => MIME[extname(x).toLowerCase()]).sort((x, y) => kind(x) - kind(y) || size(x) - size(y))) {
    if (size(f) > room) { left.push(f); continue; }
    room -= size(f); media[f] = `data:${MIME[extname(f).toLowerCase()]};base64,${readFileSync(join(dir, f)).toString("base64")}`;
  }
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"), D = { title: m.title, text, media, style: read("style.css").replace(/<\/style/gi, "<\\/style") };
  /* The reader's code is in here once, and is handed to each page of the book as it opens. */
  D.reader = read("liber.js").replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
  const page = (f, t) => `<option value="${esc(f)}">${esc(t)}</option>`;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(m.title)}</title>
<meta name="claude:search" content="A preview of a book being made: its title page, chapters, and pictures, to page through at full width or phone size.">
<style>
:root { color-scheme: light dark; --bar: #f3efe7; --ink: #1f1b16; --rule: #d9cfbf; --desk: #e6dfd2; }
@media (prefers-color-scheme: dark) { :root { --bar: #211e1a; --ink: #e8e1d6; --rule: #3a352e; --desk: #0c0b0a; } }
* { box-sizing: border-box; }
html, body { height: 100%; margin: 0; }
body { display: flex; flex-direction: column; min-height: 560px; background: var(--desk); color: var(--ink); font: 14px system-ui, sans-serif; }
.bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 12px; background: var(--bar); border-bottom: 1px solid var(--rule); }
.bar label { flex: 1 1 12rem; min-width: 0; } .bar select { width: 100%; }
.bar select, .bar button { font: inherit; color: inherit; background: transparent; border: 1px solid var(--rule); border-radius: 6px; padding: 7px 10px; min-height: 36px; }
.bar option { color: #1f1b16; background: #fff; }
.bar button[aria-pressed="true"] { background: var(--ink); color: var(--bar); }
#box { flex: 1; display: flex; justify-content: center; min-height: 0; }
iframe { border: 0; width: 100%; height: 100%; background: #fbf8f2; }
#box.phone { padding: 14px; } #box.phone iframe { width: 390px; max-width: 100%; max-height: 844px; border: 1px solid var(--rule); border-radius: 22px; }
@media (max-width: 480px) { .sizes { display: none; } }
</style>
</head>
<body>
<div class="bar"><label><select id="page" aria-label="Page">${page("index.html", "Title page")}${b.book.chapters.map((c) => page(c.file, c.title)).join("")}${(m.extras || []).map((e) => page(e.file, e.title)).join("")}</select></label><span class="sizes"><button type="button" data-size="full" aria-pressed="true">Full width</button> <button type="button" data-size="phone" aria-pressed="false">Phone</button></span></div>
<div id="box" class="full"><iframe id="book" title="The book"></iframe></div>
<script>
window.LIBER_PREVIEW = ${inScript(D)};
(${host})(window.LIBER_PREVIEW, ${inScript(String(guest))});
</script>
</body>
</html>
`;
  writeFileSync(out, html);
  return { file: out, size: Buffer.byteLength(html), left };
}
