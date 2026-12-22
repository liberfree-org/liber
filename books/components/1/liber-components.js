/* Liber components 1.0.0: a story map, read to me, layers and share, for any web page.
     <script src="https://liberfree.org/components/1/liber-components.js"></script>
     <liber-listen></liber-listen>  <liber-layer src="notes.json"></liber-layer>
     <liber-map src="places.json"></liber-map>  <liber-share></liber-share>
   How to use them: https://liberfree.org/components/   The same code runs the Liber reader.
   Built from reader/shared and reader/components by tools/reader/build.mjs.
   MIT licence, The Liber contributors. */
(function () {
  "use strict";
  if (!window.customElements || customElements.get("liber-map")) return;
  var HERE = document.currentScript ? document.currentScript.src.replace(/[^\/]*$/, "") : "";
  (function () {
    var st = document.createElement("style");
    st.textContent =
      ".lx-map { position: relative; background: #bfd3d6; border-radius: 0.6rem; overflow: hidden; font-family: var(--sans); }" +
      ".lx-map-wait { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #6b6257; font-size: 0.85rem; padding: 1rem; text-align: center; }" +
      ".lx-pin { display: flex; align-items: center; gap: 0.3rem; background: none; border: 0; padding: 0; cursor: pointer; font: 600 0.72rem/1 var(--sans); color: #3b2f26; }" +
      ".lx-pin i { width: 0.7rem; height: 0.7rem; border-radius: 50%; background: #7a2e2a; border: 2px solid #fbf8f2; box-shadow: 0 0 0 1px #7a2e2a; flex: none; }" +
      ".lx-pin-invented i { background: #fbf8f2; border-color: #7a2e2a; box-shadow: none; }" +
      ".lx-pin span { background: rgba(251, 248, 242, 0.85); padding: 0.12rem 0.3rem; border-radius: 0.25rem; white-space: nowrap; opacity: 0.85; }" +
      ".lx-pin-page span { background: #fff3d6; opacity: 1; }" +
      ".lx-pin-page i { background: #d9822b; box-shadow: 0 0 0 1px #d9822b; }" +
      ".lx-pin-now { z-index: 2; font-size: 0.85rem; }" +
      ".lx-pin-now span { background: #7a2e2a; color: #fbf8f2; opacity: 1; }" +
      ".lx-pin-now i { width: 0.95rem; height: 0.95rem; animation: lx-pulse 2s ease-out infinite; }" +
      "@keyframes lx-pulse { 0% { box-shadow: 0 0 0 0 rgba(122,46,42,0.6); } 100% { box-shadow: 0 0 0 14px rgba(122,46,42,0); } }" +
      "@media (prefers-reduced-motion: reduce) { .lx-pin-now i { animation: none; } }" +
      ".lx-map-pop .maplibregl-popup-content { font: 0.85rem/1.4 var(--sans); color: #1f1b16; background: #fffdf8; border-radius: 0.6rem; padding: 0.7rem 1.6rem 0.6rem 0.8rem; }" +
      ".lx-map-pop strong { display: block; font-size: 0.95rem; }" +
      ".lx-map-pop .lx-tag { display: block; color: #6b6257; font-size: 0.75rem; margin-top: 0.1rem; }" +
      ".lx-map-pop p { margin: 0.4rem 0; }" +
      ".lx-map-pop a { color: #7a2e2a; }" +
      ".lx-map-pop small { display: block; margin-top: 0.35rem; }" +
      ".lx-map .maplibregl-ctrl-attrib { font-size: 0.65rem; }" +
      ".lx-period-ctrl { display: flex; background: rgba(255,252,245,0.92); border-radius: 999px; box-shadow: 0 1px 4px rgba(0,0,0,0.18); overflow: hidden; }" +
      ".lx-map .lx-period-ctrl button { width: auto; height: auto; border: 0; border-radius: 0; background: none; font: 600 0.75rem var(--sans); color: #6b6257; padding: 0.4rem 0.75rem; cursor: pointer; }" +
      ".lx-map .lx-period-ctrl button[aria-pressed=\"true\"], .lx-map .lx-period-ctrl button[aria-pressed=\"true\"]:hover { background: #7a2e2a; color: #fff; }" +
      ".lx-period-credit { position: absolute; left: 0.6rem; top: 2.65rem; font-size: 0.65rem; background: rgba(255,252,245,0.88); color: #4a3f35; padding: 0.1rem 0.45rem; border-radius: 0.3rem; z-index: 2; text-decoration: none; }" +
      ".lx-z-low .lx-pin:not(.lx-pin-now):not(.lx-pin-page):not(.lx-pin-major) span { display: none; }" +
      "liber-layer, liber-listen, liber-share { display: inline-block; vertical-align: middle; }" +
      "liber-map { display: block; height: 22rem; }" +
      ".lc-map-box { height: 100%; }" +
      ".lx-map { --sans: system-ui, sans-serif; }" +
      ".lc-btn { display: inline-flex; align-items: center; gap: 0.35rem; min-height: 2.75rem; padding: 0.4rem 1rem; border: 1px solid var(--lc-accent, #7a2e2a); border-radius: 2rem; background: var(--lc-paper, #fffdf8); color: var(--lc-accent, #7a2e2a); font: 0.95rem/1.2 system-ui, sans-serif; cursor: pointer; }" +
      ".lc-btn[hidden], .lc-player[hidden] { display: none; }" +
      ".lc-btn[aria-pressed=\"true\"], .lc-pill { background: var(--lc-accent, #7a2e2a); color: var(--lc-paper, #fffdf8); }" +
      ".lc-pill { position: absolute; z-index: 1000; box-shadow: 0 2px 10px rgba(0,0,0,0.25); }" +
      ".lc-player { position: fixed; left: 50%; bottom: calc(1rem + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 1000; box-shadow: 0 2px 14px rgba(0,0,0,0.25); display: inline-flex; align-items: center; gap: 0.1rem; max-width: calc(100% - 1rem); box-sizing: border-box; padding: 0 0.4rem; border: 1px solid var(--lc-accent, #7a2e2a); border-radius: 2rem; background: var(--lc-paper, #fffdf8); color: var(--lc-ink, #1f1b16); font: 0.85rem/1.2 system-ui, sans-serif; }" +
      ".lc-player button { min-width: 2.6rem; height: 2.75rem; display: inline-flex; align-items: center; justify-content: center; border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }" +
      ".lc-credit { padding: 0 0.5rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }" +
      ".lc-reading { background: var(--lc-reading, rgba(217,130,43,0.18)); box-shadow: 0 0 0 0.3em var(--lc-reading, rgba(217,130,43,0.18)); border-radius: 0.1em; }" +
      ".lx-note, .lx-name, .lx-wiki { cursor: pointer; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.2em; text-decoration-color: var(--lc-accent, #7a2e2a); }" +
      ".lx-note { text-decoration-style: dotted; text-decoration-thickness: 2px; }" +
      ".lx-wiki { text-decoration-style: dashed; }" +
      ".lx-note:focus-visible, .lx-name:focus-visible, .lx-wiki:focus-visible, .lc-btn:focus-visible, .lc-player button:focus-visible, .lc-sheet :focus-visible { outline: 3px solid #d9822b; outline-offset: 2px; }" +
      ".lc-sheet { position: fixed; inset: auto 0 0; margin: 0 auto; width: min(34rem, 100%); max-width: none; max-height: 80vh; overflow: auto; box-sizing: border-box; padding: 1.1rem 1.25rem calc(1.25rem + env(safe-area-inset-bottom, 0px)); border: 0; border-radius: 1rem 1rem 0 0; background: var(--lc-paper, #fffdf8); color: var(--lc-ink, #1f1b16); font: 1rem/1.5 system-ui, sans-serif; text-align: left; box-shadow: 0 -4px 30px rgba(0,0,0,0.25); }" +
      ".lc-sheet::backdrop { background: rgba(0,0,0,0.25); }" +
      ".lc-sheet p { margin: 0 0 0.6rem; }" +
      ".lc-sheet a { color: var(--lc-accent, #7a2e2a); }" +
      ".lc-close { position: absolute; top: 0.3rem; right: 0.4rem; width: 2.75rem; height: 2.75rem; border: 0; background: none; color: inherit; font-size: 1.6rem; line-height: 1; cursor: pointer; }" +
      ".lc-sheet .lc-kicker { margin-right: 2.5rem; font-size: 0.78rem; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.8; }" +
      ".lc-quote, .lc-card { font-family: Georgia, serif; font-style: italic; }" +
      ".lc-name { font-family: Georgia, serif; font-size: 1.25rem; }" +
      ".lc-small { font-size: 0.85rem; }" +
      ".lc-card { margin: 0 0 1rem; padding: 0 0 0 0.9rem; border-left: 3px solid var(--lc-accent, #7a2e2a); }" +
      ".lc-card blockquote { margin: 0; }" +
      ".lc-card figcaption { margin-top: 0.4rem; font: 0.85rem system-ui, sans-serif; }" +
      ".lc-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.8rem; }" +
      ".lc-actions a, .lc-actions button { display: inline-flex; align-items: center; min-height: 2.75rem; box-sizing: border-box; padding: 0.4rem 1rem; border: 1px solid var(--lc-accent, #7a2e2a); border-radius: 2rem; background: none; color: var(--lc-accent, #7a2e2a); font: 0.92rem system-ui, sans-serif; text-decoration: none; cursor: pointer; }" +
      ".lc-actions .lx-primary { background: var(--lc-accent, #7a2e2a); color: var(--lc-paper, #fffdf8); }" +
      ".lc-url { width: 100%; box-sizing: border-box; padding: 0.5rem; border: 1px solid #cfc4b4; border-radius: 0.4rem; background: transparent; color: inherit; font: 0.85rem system-ui, sans-serif; }" +
      ".lc-toast { position: fixed; left: 50%; bottom: 5.5rem; transform: translateX(-50%); z-index: 1001; padding: 0.6rem 1.1rem; border-radius: 2rem; background: #1f1b16; color: #fffdf8; font: 0.92rem system-ui, sans-serif; }";
    document.head.insertBefore(st, document.head.firstChild);   /* first, so the page's own styles win */
  })();

  /* ---------- what the four components share ---------- */
  /* The text a component works on: for="css selector", or the article or main part it sits in, or the page. */
  function textOf(node) {
    var sel = node.getAttribute("for");
    return (sel && document.querySelector(sel)) || node.closest("article, main") || document.querySelector("article, main") || document.body;
  }
  function inTools(x) { return !!x.closest("liber-map, liber-listen, liber-layer, liber-share, .lc-sheet"); }
  /* The paragraphs and headings to read or share, top to bottom, without a component's own words. */
  function passages(scope) {
    return [].filter.call(scope.querySelectorAll("h1, h2, h3, h4, p, li, blockquote"), function (b) {
      return !inTools(b) && !b.querySelector("p, li, blockquote") && b.getClientRects().length && norm(b.textContent).trim();
    });
  }
  function getJson(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(url + " answered " + r.status); return r.json(); });
  }
  function complain(node, e) { console.error("<" + node.localName + ">", e); }
  function toast(msg) {
    var t = el("div", "lc-toast", esc(msg));
    t.setAttribute("role", "status");
    (document.querySelector("dialog.lc-sheet[open]") || document.body).appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }
  /* A panel at the foot of the screen. The browser's own dialog keeps the focus inside and closes on Escape. */
  function sheet(html, name) {
    var d = el("dialog", "lc-sheet", '<button class="lc-close" aria-label="Close">×</button>' + html);
    d.setAttribute("aria-label", name);
    d.addEventListener("click", function (e) { if (e.target === d || e.target.closest(".lc-close")) d.close(); });
    d.addEventListener("close", function () { d.remove(); });
    document.body.appendChild(d);
    d.showModal();
    return d;
  }
  /* Elements start once the page has been read, so a tag may come before the text it is about. */
  function define(name, start, stop) {
    class LiberElement extends HTMLElement {
      connectedCallback() {
        if (this._started) return;
        var self = this, go = function () { if (self.isConnected && !self._started) { self._started = true; start(self); } };
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go, { once: true }); else go();
      }
      disconnectedCallback() {
        var self = this;
        setTimeout(function () { if (!self.isConnected && self._started) { self._started = false; if (stop) stop(self); } }, 0);
      }
    }
    customElements.define(name, LiberElement);
  }
  /* Shared by the reader (liber.js) and the component package (liber-components.js). Nothing here may use
     either one's own variables: everything comes in as an argument. */

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ---------- wrapping text without changing it ---------- */
  function textNodes(p) {
    var out = [], w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), n, pos = 0;
    while ((n = w.nextNode())) { out.push({ node: n, start: pos, end: pos + n.data.length }); pos += n.data.length; }
    return out;
  }
  /* Wrap text offsets [start, end) of block p, one wrapper per text node piece. */
  function wrap(p, start, end, make) {
    var nodes = textNodes(p), made = [];
    for (var i = nodes.length - 1; i >= 0; i--) {
      var t = nodes[i], s = Math.max(start, t.start), e = Math.min(end, t.end);
      if (s >= e) continue;
      var n = t.node;
      if (e < t.end) n.splitText(e - t.start);
      if (s > t.start) n = n.splitText(s - t.start);
      var w = make();
      n.parentNode.insertBefore(w, n);
      w.appendChild(n);
      made.unshift(w);
    }
    return made;
  }
  function unwrapOne(w) {
    var parent = w.parentNode;
    if (!parent) return;
    while (w.firstChild) parent.insertBefore(w.firstChild, w);
    parent.removeChild(w);
    parent.normalize();
  }
  function unwrapIn(scope, selector) { scope.querySelectorAll(selector).forEach(unwrapOne); }
  function norm(s) { return s.replace(/\u2060/g, "").replace(/\s+/g, " "); }
  /* Where a quote sits in a block, as offsets into its real text. Quotes are matched without
     word-joiners and with runs of spaces as one, so the offsets are mapped back: otherwise a
     highlight lands early by one character per word-joiner before it. [start, end) or null. */
  function findQuote(p, q) {
    var raw = p.textContent, ns = "", map = [], sp = false;
    for (var i = 0; i < raw.length; i++) {
      var c = raw[i];
      if (c === "\u2060") continue;
      if (/\s/.test(c)) { if (sp) continue; sp = true; c = " "; } else sp = false;
      map.push(i); ns += c;
    }
    var qn = norm(q || ""), at = qn ? ns.indexOf(qn) : -1;
    if (at >= 0) return [map[at], map[at + qn.length - 1] + 1];
    at = q ? raw.indexOf(q) : -1;
    return at >= 0 ? [at, at + q.length] : null;
  }
  function trimQuote(text) {
    text = norm(text).trim();
    if (text.length <= 320) return text;
    var cut = text.slice(0, 320), stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    return stop > 120 ? cut.slice(0, stop + 1) + " …" : cut.replace(/\s+\S*$/, "") + " …";
  }

  /* ---------- marking the words a layer is about ---------- */
  /* A tappable stretch of text; data says which entry it opens. */
  function tapSpan(cls, data) {
    var s = el("span", cls);
    for (var k in data) s.dataset[k] = data[k];
    s.tabIndex = 0; s.setAttribute("role", "button");
    return s;
  }
  /* Notes and money: each item names a paragraph ("at") and the words in it ("quote"). With opening set,
     an item without a quote marks the paragraph's first six words. make(item, index) returns the wrapper. */
  function markQuotes(scope, items, opening, make) {
    items.forEach(function (it, i) {
      var p = document.getElementById(it.at);
      if (!p || !scope.contains(p)) return;
      var r = findQuote(p, it.quote || (opening ? norm(p.textContent).trim().split(" ").slice(0, 6).join(" ") : ""));
      if (r) wrap(p, r[0], r[1], function () { return make(it, i); });
    });
  }
  /* People and the glossary: every name an item goes by, longest first, so "Phileas Fogg" wins over "Fogg".
     patterns (people): a name may be a pattern, such as "Mary(?! King)", with every "." taken as a plain dot. */
  function nameFinder(items, idOf, patterns) {
    var alts = [];
    items.forEach(function (it, i) { (it.names || [it.name]).forEach(function (n) { alts.push({ n: n, id: idOf(it, i) }); }); });
    if (!alts.length) return null;
    alts.sort(function (a, b) { return b.n.length - a.n.length; });
    return { ids: alts.map(function (a) { return a.id; }), re: new RegExp("\\b(?:" + alts.map(function (a) {
      return "(" + (patterns ? a.n.replace(/\\?\./g, "\\.") : a.n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).replace(/ /g, "\\s+") + ")";
    }).join("|") + ")\\b", "g") };
  }
  /* Marks the names in every paragraph; once: only the first mention of each. make(id) returns the wrapper. */
  function markNames(scope, finder, once, make) {
    if (!finder) return;
    var seen = {};
    scope.querySelectorAll("p[id]").forEach(function (p) {
      var text = p.textContent, m, found = [];
      finder.re.lastIndex = 0;
      while ((m = finder.re.exec(text))) {
        for (var g = 1; g < m.length; g++) if (m[g] !== undefined) {
          var id = finder.ids[g - 1];
          if (!once || !seen[id]) { seen[id] = 1; found.push([m.index, m.index + m[0].length, id]); }
          break;
        }
      }
      found.reverse().forEach(function (f) { wrap(p, f[0], f[1], function () { return make(f[2]); }); });
    });
  }

  /* ---------- sharing a passage ---------- */
  /* Browsers scroll to the quoted words and highlight them. */
  function textFragment(quote) { return quote ? ":~:text=" + encodeURIComponent(quote).replace(/-/g, "%2D") : ""; }
  /* Direct buttons, for browsers without a system share sheet. */
  function shareLinks(subject, text, url, withX) {
    return '<a class="lx-primary" target="_blank" rel="noopener" href="mailto:?subject=' + encodeURIComponent(subject) +
        "&body=" + encodeURIComponent(text + "\n\n" + url) + '">Email</a>' +
      '<a target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(text + " " + url) + '">WhatsApp</a>' +
      (withX ? '<a target="_blank" rel="noopener" href="https://x.com/intent/post?text=' + encodeURIComponent(text.length > 200 ? text.slice(0, 197) + "…”" : text) +
        "&url=" + encodeURIComponent(url) + '">X</a>' : "");
  }
  /* The system share sheet; fallback runs if it fails, not if the reader closes it. */
  function systemShare(what, fallback) {
    navigator.share(what).catch(function (e) { if (!e || e.name !== "AbortError") fallback(); });
  }
  /* input: a text box holding the same link, for browsers that won't touch the clipboard. say(message) tells the reader. */
  function copyText(text, input, say) {
    var done = function () { say("Link copied. Paste it anywhere."); };
    var fallback = function () { input.focus(); input.select(); try { document.execCommand("copy"); done(); } catch (e) { say("Select the link and copy it"); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }
  /* A quote as a picture, 1080 by 1350. */
  function quoteCard(quote, credit, place, foot) {
    var W = 1080, H = 1350, c = document.createElement("canvas"), x = c.getContext("2d");
    c.width = W; c.height = H;
    x.fillStyle = "#fbf8f2"; x.fillRect(0, 0, W, H);
    x.strokeStyle = "#e2d9cb"; x.lineWidth = 4; x.strokeRect(48, 48, W - 96, H - 96);
    x.fillStyle = "#7a2e2a"; x.font = "200px Georgia, serif"; x.fillText("“", 96, 300);
    var serif = '"Iowan Old Style", Palatino, Georgia, serif', fs = 64, lines;
    function wrapLines(size) {
      x.font = size + "px " + serif;
      var words = quote.split(" "), out = [], line = "";
      words.forEach(function (w) {
        var t = line ? line + " " + w : w;
        if (x.measureText(t).width > W - 240 && line) { out.push(line); line = w; } else line = t;
      });
      if (line) out.push(line);
      return out;
    }
    do { lines = wrapLines(fs); fs -= 4; } while (lines.length * fs * 1.45 > H - 640 && fs > 28);
    fs += 4;
    x.fillStyle = "#1f1b16"; x.font = fs + "px " + serif;
    var y = 360;
    lines.forEach(function (l) { x.fillText(l, 120, y); y += fs * 1.45; });
    x.fillStyle = "#6b6257"; x.font = "italic 40px " + serif;
    x.fillText(credit, 120, H - 230);
    x.font = "34px " + serif; x.fillText(place, 120, H - 180);
    x.fillStyle = "#7a2e2a"; x.font = "30px system-ui, sans-serif";
    x.fillText(foot, 120, H - 110);
    return c;
  }
  function sendPicture(canvas, name, title, text, say) {
    canvas.toBlob(function (blob) {
      var f = new File([blob], name, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        systemShare({ files: [f], title: title, text: text }, function () { say("Sharing pictures isn’t allowed here"); });
      } else {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        say("Picture saved");
      }
    }, "image/png");
  }

  /* ---------- reading aloud ---------- */
  /* A recording whose parts can sit in several files, or share one: "segments" [{src, from, to}] says which part
     of which file to play. Time runs across the parts, end to end, as in the timings ("t" per paragraph). */
  function segmentsOf(rec) { return rec.segments || [{ src: rec.src, from: 0, to: rec.duration || 1e9 }]; }
  function makeTape(rec, rate) {
    var a = new Audio(), tape = { audio: a, seekTo: 0 }, segs, starts, seg;
    function load(r) {
      segs = segmentsOf(r); starts = []; seg = -1;
      segs.reduce(function (sum, s) { starts.push(sum); return sum + (s.to - s.from); }, 0);
    }
    load(rec);
    a.preload = "auto";
    a.playbackRate = rate;
    a.addEventListener("loadedmetadata", function () {
      if (tape.seekTo && Math.abs(a.currentTime - tape.seekTo) > 1) a.currentTime = tape.seekTo;
      tape.seekTo = 0;
      a.playbackRate = rate;
    });
    tape.setRate = function (r) { rate = r; a.playbackRate = r; };
    tape.now = function () { return starts[seg] + Math.max(0, a.currentTime - segs[seg].from); };
    tape.seek = function (v) {
      var k = 0;
      while (k + 1 < segs.length && v >= starts[k + 1]) k++;
      var s = segs[k], at = s.from + Math.max(0, v - starts[k]);
      if (k !== seg || !a.getAttribute("src")) {
        seg = k; tape.seekTo = at;
        a.src = s.src + (at ? "#t=" + at.toFixed(1) : "");
      } else a.currentTime = at;
    };
    tape.partOver = function () { return !!segs[seg] && a.currentTime >= segs[seg].to - 0.05 && !a.seeking; };
    /* Go to the next part; false when that was the last. */
    tape.nextPart = function () { if (seg + 1 >= segs.length) return false; tape.seek(starts[seg + 1]); return true; };
    /* The next chapter, on the same audio element. If it runs on in the same file, the sound never stops. */
    tape.carryOn = function (r) {
      load(r);
      var s0 = segs[0];
      if ((a.getAttribute("src") || "").split("#")[0] === s0.src && !a.ended) {
        seg = 0;
        if (Math.abs(a.currentTime - s0.from) > 1) a.currentTime = s0.from;
      } else tape.seek(0);
    };
    return tape;
  }
  /* Which paragraph is being read at time t, and how far through it (0 to 1). times: [{el, t}], plus times.end. */
  function timeIndex(times, t) {
    var i = 0;
    while (i + 1 < times.length && times[i + 1].t <= t) i++;
    return i;
  }
  function timeWithin(times, i, t) {
    var end = i + 1 < times.length ? times[i + 1].t : times.end;
    return Math.max(0, Math.min(1, (t - times[i].t) / Math.max(1, end - times[i].t)));
  }

  /* The device's own voice: one sentence at a time (long utterances stall in some browsers). */
  function canSpeak() { return "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function"; }
  function pickVoice(lang) {
    var vs = speechSynthesis.getVoices();
    return vs.filter(function (v) { return v.lang === lang && v.localService; })[0] ||
      vs.filter(function (v) { return v.lang === lang; })[0] ||
      vs.filter(function (v) { return v.lang.indexOf(lang.slice(0, 2)) === 0; })[0] || null;
  }
  /* o: lang, rate(), alive() (false once something else is being read), progress(0 to 1), done(), fail(). */
  function speakText(text, o) {
    text = norm(text).trim();
    var parts = text.match(/[^.!?;:]+[.!?;:]*[”’"]*\s*/g) || [text], k = 0, voice = pickVoice(o.lang);
    (function say() {
      if (!o.alive()) return;
      if (k >= parts.length) return o.done();
      var u = new SpeechSynthesisUtterance(parts[k]);
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang : o.lang;
      u.rate = o.rate();
      u.onend = function () { k++; if (o.alive()) { o.progress(k / parts.length); say(); } };
      u.onerror = function (e) { if (e.error !== "interrupted" && e.error !== "canceled" && o.alive()) o.fail(); };
      speechSynthesis.speak(u);
    })();
  }


  /* ---------- <liber-layer src="notes.json" for="#story" on> ---------- */
  /* A layer file (notes, people or glossary), laid over the text behind one button. The text itself never changes.
     Items point at paragraph IDs, as in a Liber book: https://liberfree.org/spec/ */
  var KINDS = {
    notes: { title: "Notes", cls: "lx-note", mark: function (scope, d, make) { markQuotes(scope, d.items, true, function (it, i) { return make(i); }); },
      show: function (it) { return (it.quote ? '<p class="lc-quote">“' + esc(it.quote) + "”</p>" : "") + "<p>" + esc(it.text) + "</p>"; } },
    people: { title: "Who’s who", cls: "lx-name", mark: function (scope, d, make) { markNames(scope, nameFinder(d.items, index, true), false, make); }, show: about },
    wiki: { title: "Glossary", cls: "lx-wiki", mark: function (scope, d, make) { markNames(scope, nameFinder(d.items, index), true, make); },
      show: function (it) {
        var src = /^https?:/i.test(it.wikipedia || "") ? '<a href="' + esc(it.wikipedia) + '" target="_blank" rel="noopener">Wikipedia ›</a>' : esc(it.source || "");
        return about(it) + (src ? '<p class="lc-small">Source: ' + src + "</p>" : "");
      } }
  };
  function index(it, i) { return i; }
  function about(it) { return '<p class="lc-name">' + esc(it.name) + "</p><p>" + esc(it.about) + "</p>"; }

  define("liber-layer", function (node) {
    getJson(node.getAttribute("src")).then(function (d) {
      var kind = KINDS[d.kind];
      if (!kind) throw new Error("a layer of kind “" + d.kind + "” needs the full reader; this element shows " + Object.keys(KINDS).join(", "));
      var scope = textOf(node), title = node.getAttribute("label") || d.title || kind.title, mine = [], on = false;
      var b = el("button", "lc-btn", esc(title));
      b.type = "button";
      function open(i) {
        var by = d.ai ? ' · <span class="lc-ai">AI-written</span>' : "";
        sheet('<p class="lc-kicker">' + esc(title) + by + "</p>" + kind.show(d.items[i]), title);
      }
      function make(i) {
        var s = tapSpan(kind.cls, { item: i });
        s.addEventListener("click", function (e) { if (e.target.closest("a")) return; e.stopPropagation(); open(i); });
        s.addEventListener("keydown", function (e) { if (e.target === s && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); open(i); } });
        mine.push(s);
        return s;
      }
      node.toggle = function (want) {
        on = want === undefined ? !on : !!want;
        if (on && !mine.length) kind.mark(scope, d, make);
        if (!on) { mine.forEach(unwrapOne); mine = []; }
        b.setAttribute("aria-pressed", String(on));
      };
      b.addEventListener("click", function () { node.toggle(); });
      node.replaceChildren(b);
      node.toggle(node.hasAttribute("on"));
    }).catch(function (e) { complain(node, e); });
  }, function (node) { if (node.toggle) node.toggle(false); });

  /* ---------- <liber-map src="places.json" at="p12" follow> ---------- */
  /* The story map. at: show the story up to this paragraph. follow: move with the reader down the page.
     With neither, every place shows. The map code and MapLibre load only when the map is near the screen. */
  var mapScript = null;
  function loadMap() {
    if (!mapScript) mapScript = window.LiberMap ? Promise.resolve(window.LiberMap) : new Promise(function (ok, fail) {
      var s = document.createElement("script");
      s.src = HERE + "map/liber-map.js";
      s.onload = function () { ok(window.LiberMap); };
      s.onerror = function () { mapScript = null; fail(new Error("the map code did not load")); };
      document.head.appendChild(s);
    });
    return mapScript;
  }
  define("liber-map", function (node) {
    var box = el("div", "lc-map-box"), near = new IntersectionObserver(function (seen) {
      if (!seen.some(function (x) { return x.isIntersecting; })) return;
      near.disconnect();
      begin();
    }, { rootMargin: "400px" });
    node.replaceChildren(box);
    near.observe(node);
    node._stop = function () { near.disconnect(); };
    function begin() {
      Promise.all([loadMap(), getJson(node.getAttribute("src"))]).then(function (r) {
        if (!node.isConnected) return;
        var follow = node.hasAttribute("follow"), at = node.getAttribute("at"), last;
        var map = r[0].create(box, { data: r[1], compact: true, all: true });
        var size = new ResizeObserver(function () { map.resize(); });
        size.observe(box);
        /* The last place the story reaches above the middle of the screen is where the reader is. */
        function here() {
          var id = null;
          r[1].items.forEach(function (it) {
            var p = document.getElementById(it.at);
            if (p && p.getClientRects().length && p.getBoundingClientRect().top < innerHeight / 2) id = it.at;
          });
          return id;
        }
        function move(animate) {
          var id = here() || at || r[1].items[0].at;
          if (id === last) return;
          last = id;
          map.update(id, [], animate);
        }
        var timer = 0;
        function soon() { clearTimeout(timer); timer = setTimeout(function () { move(true); }, 150); }
        if (follow) { addEventListener("scroll", soon, { passive: true }); move(false); }
        else map.update(at || null, [], false);
        node.showAt = function (id) { return map.update(id, [], true); };
        node.fly = map.fly;
        node._stop = function () { clearTimeout(timer); removeEventListener("scroll", soon); size.disconnect(); map.destroy(); };
      }).catch(function (e) { complain(node, e); box.textContent = "The map could not load."; });
    }
  }, function (node) { node._stop(); });

  /* ---------- <liber-listen audio="story.mp3" timings="story.json" credit="Karen Savage"> ---------- */
  /* Reads the text aloud and marks the paragraph being read. With a recording and its timings
     ({"items": [{"at": paragraph ID, "t": seconds}], "end": seconds}) it plays that; otherwise, or if the
     recording can't load, the device's own voice reads. The controls stay at the foot of the screen while it does. lang: the text's language, if the page doesn't say. */
  var speaking = null;   /* one voice at a time on a page */
  function icon(d) { return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="' + d + '" fill="currentColor"/></svg>'; }
  var PLAY = icon("M8 5v14l11-7z"), PAUSE = icon("M7 5h3.5v14H7zM13.5 5H17v14h-3.5z");
  var BACK = icon("M6 5h2v14H6zM20 5v14L9 12z"), FORWARD = icon("M16 5h2v14h-2zM4 5v14l11-7z"), SPEEDS = [1, 1.25, 1.5, 0.75];

  define("liber-listen", function (node) {
    var scope = textOf(node), audio = node.getAttribute("audio"), timings = node.getAttribute("timings");
    var times = null, list = [], tape = null, at = -1, turn = 0, rate = 1, playing = false, open = false;
    node.innerHTML = '<button type="button" class="lc-btn lc-start">' + PLAY + esc(node.getAttribute("label") || "Read to me") + "</button>" +
      '<span class="lc-player" hidden><button type="button" data-do="back" aria-label="Previous paragraph">' + BACK + "</button>" +
      '<button type="button" data-do="play" aria-label="Pause">' + PAUSE + "</button>" +
      '<button type="button" data-do="forward" aria-label="Next paragraph">' + FORWARD + "</button>" +
      '<button type="button" data-do="speed" aria-label="Reading speed">1×</button><span class="lc-credit"></span>' +
      '<button type="button" data-do="stop" aria-label="Stop reading">×</button></span>';
    var start = node.querySelector(".lc-start"), bar = node.querySelector(".lc-player"), pp = node.querySelector('[data-do="play"]');
    /* Timings come first, so a tap can start the sound at once: iPhones insist. */
    if (audio && timings) {
      start.disabled = true;
      getJson(timings).then(function (t) {
        var found = t.items.map(function (it) { return { el: document.getElementById(it.at), t: it.t }; }).filter(function (it) { return it.el; });
        found.end = t.end;
        if (found.length) times = found;
      }).catch(function (e) { complain(node, e); }).then(function () { start.disabled = false; start.hidden = !times && !canSpeak(); });
    } else start.hidden = !canSpeak();

    function setPlaying(on) {
      playing = on;
      pp.innerHTML = on ? PAUSE : PLAY;
      pp.setAttribute("aria-label", on ? "Pause" : "Play");
    }
    function mark(i) {
      if (i === at && list[i].classList.contains("lc-reading")) return;
      if (list[at]) list[at].classList.remove("lc-reading");
      at = i;
      list[i].classList.add("lc-reading");
      var r = list[i].getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) list[i].scrollIntoView({ block: r.height > innerHeight / 2 ? "start" : "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
    function speakFrom(i) {
      var mine = ++turn;
      speechSynthesis.cancel();
      if (!list[i]) return stop();
      mark(i); setPlaying(true);
      speakText(list[i].textContent, {
        lang: node.getAttribute("lang") || document.documentElement.lang || navigator.language || "en-GB",
        rate: function () { return rate; },
        alive: function () { return open && mine === turn; },
        progress: function () {},
        done: function () { speakFrom(i + 1); },
        fail: function () { setPlaying(false); }
      });
    }
    function play() {
      if (tape) { var p = tape.audio.play(); if (p && p.catch) p.catch(function () { setPlaying(false); }); }
      else speakFrom(Math.max(0, at));
    }
    function pause() { if (tape) tape.audio.pause(); else { turn++; speechSynthesis.cancel(); setPlaying(false); } }
    function go(i) {
      i = Math.max(0, Math.min(list.length - 1, i));
      if (tape) { tape.seek(times[i].t); mark(i); }
      else if (playing) speakFrom(i);
      else mark(i);
    }
    function record() {
      tape = makeTape({ src: audio }, rate);
      var a = tape.audio, mine = tape;
      a.addEventListener("play", function () { setPlaying(true); });
      a.addEventListener("pause", function () { setPlaying(false); });
      a.addEventListener("ended", stop);
      a.addEventListener("timeupdate", function () { if (tape === mine && !tape.seekTo) mark(timeIndex(times, tape.now() + 0.15)); });
      a.addEventListener("error", function () {
        if (tape !== mine) return;
        tape = null;
        if (!canSpeak()) { stop(); toast("The recording couldn’t load just now."); return; }
        toast("The recording couldn’t load, so your device will read.");
        device(list[at]);
      });
      list = times.map(function (x) { return x.el; });
      credit(node.getAttribute("credit") ? "Read by " + node.getAttribute("credit") : "");
      tape.seek(0);
      mark(0);
      play();
    }
    function device(from) {
      list = passages(scope);
      if (list[at]) at = -1;
      credit("Your device’s voice");
      speakFrom(Math.max(0, list.indexOf(from)));
    }
    function credit(words) { node.querySelector(".lc-credit").textContent = words; }
    function stop() {
      open = false; turn++;
      if (tape) { var a = tape.audio; tape = null; a.pause(); a.removeAttribute("src"); a.load(); }
      else if (canSpeak()) speechSynthesis.cancel();
      scope.querySelectorAll(".lc-reading").forEach(function (x) { x.classList.remove("lc-reading"); });
      at = -1; setPlaying(false);
      bar.hidden = true; start.removeAttribute("aria-pressed");
      if (speaking === stop) speaking = null;
    }
    start.addEventListener("click", function () {
      if (open) return playing ? pause() : play();
      if (speaking) speaking();
      speaking = stop; open = true;
      bar.hidden = false; start.setAttribute("aria-pressed", "true");
      if (times) record(); else device(null);
      pp.focus({ preventScroll: true });
    });
    bar.addEventListener("click", function (e) {
      var b = e.target.closest("[data-do]"), what = b && b.dataset.do;
      if (what === "play") { if (playing) pause(); else play(); }
      if (what === "back") go(at - 1);
      if (what === "forward") go(at + 1);
      if (what === "stop") { stop(); start.focus({ preventScroll: true }); }
      if (what === "speed") {
        rate = SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length];
        b.textContent = rate + "×";
        if (tape) tape.setRate(rate); else if (playing) speakFrom(at);
      }
    });
    node._stop = stop;
  }, function (node) { node._stop(); });

  /* ---------- <liber-share for="#story" title="The story" author="A. Writer"> ---------- */
  /* Select a few words and a "Share quote" button appears beside them; the element's own button shares the
     paragraph on screen. The link opens the page at those words. */
  define("liber-share", function (node) {
    var scope = textOf(node), pill = null, timer = 0;
    var title = node.getAttribute("title") || document.title, author = node.getAttribute("author") || "";
    node.removeAttribute("title");   /* or it shows as a tooltip */
    var b = el("button", "lc-btn", esc(node.getAttribute("label") || "Share"));
    b.type = "button";
    node.replaceChildren(b);

    function linkTo(p, quote) {
      var named = p && (p.id ? p : p.closest("[id]"));
      if (named && !scope.contains(named)) named = null;
      var frag = textFragment(quote);
      return location.href.split("#")[0] + (named || frag ? "#" + (named ? encodeURIComponent(named.id) : "") + frag : "");
    }
    function open(p, quote) {
      var shown = trimQuote(quote || p.textContent), credit = (author ? author + ", " : "") + title;
      /* A paragraph with no ID of its own is found by its first words instead. */
      var url = linkTo(p, quote || (p.id ? "" : norm(p.textContent).trim().split(" ").slice(0, 8).join(" ")));
      var text = "“" + shown + "” — " + credit, subject = "Excerpt from " + title, native = !!navigator.share;
      var s = sheet('<p class="lc-kicker">Share this ' + (quote ? "quote" : "paragraph") + "</p>" +
        '<figure class="lc-card"><blockquote>' + esc(shown) + "</blockquote><figcaption>" + esc(credit) + "</figcaption></figure>" +
        '<div class="lc-actions">' + (native ? '<button type="button" class="lx-primary" data-do="share">Share…</button>' : shareLinks(subject, text, url, true)) +
        '<button type="button" data-do="copy">Copy link</button><button type="button" data-do="picture">' + (native ? "Share" : "Save") + " picture</button></div>" +
        '<input class="lc-url" readonly value="' + esc(url) + '" aria-label="Link to these words">', "Share");
      var input = s.querySelector(".lc-url");
      function copy() { copyText(url, input, toast); }
      s.querySelector('[data-do="copy"]').addEventListener("click", copy);
      s.querySelector('[data-do="picture"]').addEventListener("click", function () {
        sendPicture(quoteCard(shown, credit, "", node.getAttribute("footer") || location.hostname), "quote.png", subject, url, toast);
      });
      if (native) s.querySelector('[data-do="share"]').addEventListener("click", function () { systemShare({ title: subject, text: text, url: url }, copy); });
    }
    b.addEventListener("click", function () {
      var all = passages(scope), on = all.filter(function (p) { var r = p.getBoundingClientRect(); return p.matches("p, li, blockquote") && r.top >= 0 && r.top < innerHeight; })[0];
      if (on || all.length) open(on || all[0], "");
    });

    function drop() { if (pill) { pill.remove(); pill = null; } }
    function picked() {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var sel = getSelection(), quote = sel.rangeCount && !sel.isCollapsed ? norm(String(sel)).trim() : "";
        var at = quote && sel.getRangeAt(0).startContainer, p = at && (at.nodeType === 1 ? at : at.parentElement);
        drop();
        if (quote.length < 3 || !scope.contains(p) || !scope.contains(sel.getRangeAt(0).endContainer) || inTools(p)) return;
        var r = sel.getRangeAt(0).getBoundingClientRect();
        pill = el("button", "lc-btn lc-pill", "Share quote");
        pill.type = "button";
        pill.style.left = Math.max(8, Math.min(innerWidth - 130, r.left + r.width / 2 - 60)) + scrollX + "px";
        pill.style.top = r.bottom + scrollY + 10 + "px";
        pill.addEventListener("pointerdown", function (e) { e.preventDefault(); });   /* keep the words selected */
        pill.addEventListener("click", function () { drop(); open(p.closest("p, li, blockquote, h1, h2, h3, h4") || p, quote); });
        document.body.appendChild(pill);
      }, 250);
    }
    document.addEventListener("selectionchange", picked);
    node._stop = function () { document.removeEventListener("selectionchange", picked); clearTimeout(timer); drop(); };
  }, function (node) { node._stop(); });
})();
