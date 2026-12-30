/* Built from reader/src by tools/reader/build.mjs: edit the files there, not this one. */
/* Liber reader. Optional: without this script every page is plain, scrolling HTML.
   With it: screen-sized pages (tap, swipe, arrow keys) or, if the reader picks Scroll,
   one long scrolling page; text size, remembered place,
   share a paragraph or a quote as a link or a picture, and layers (illustrations,
   notes, who's who) that sit on top of the text and never change it.
   MIT licence, The Liber contributors. */
(function () {
  "use strict";
  var root = document.documentElement;
  /* Theme: Auto follows the device; Light, Sepia and Dark are the reader's own choice. */
  try { var th = JSON.parse(localStorage.getItem("liber:theme") || "null"); if (th) root.setAttribute("data-theme", th); } catch (e) {}
  var main = document.querySelector("main");
  var section = document.querySelector("main .chapter, main .flow");
  if (!main || !section || !("columnWidth" in root.style || "webkitColumnWidth" in root.style)) { root.classList.add("lx-up"); return; }
  root.classList.add("paged");
  /* Scroll (a setting, off by default): the chapter is one long page that scrolls inside
     the same frame. Everything else (toolbar, layers, sharing, place) works the same. */
  var scrollMode = false, scrollPref = false;
  try { scrollPref = JSON.parse(localStorage.getItem("liber:scroll") || "false") === true; } catch (e) {}
  /* Extras (timeline, characters, places, notes, pictures) are reference pages, not the book:
     they always scroll, even when the book is paged. */
  var pageName = location.pathname.split("/").pop() || "index.html";
  /* Book pages (title, Rights Page, Contents, Colophon and the other ending pages) are part of
     the book: they turn page by page like chapters, unless the reader picked Scroll. */
  var bookPage = !!document.querySelector("main .flow.book-page");
  /* Media pages at the end (Text, Pictures, Audio ...) scroll, but belong to the same Contents. */
  var mediaPage = !!document.querySelector("main .flow.media-page");
  var alwaysScroll = pageName !== "index.html" && !/^ch-\d+\.html$/.test(pageName) && !bookPage;
  scrollMode = scrollPref || alwaysScroll;
  root.classList.toggle("lx-scroll", scrollMode);
  (function () {
    var st = document.createElement("style");
    st.textContent =
      ".paged.lx-scroll main{overflow-x:hidden;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;scroll-behavior:auto}" +
      ".paged.lx-scroll .chapter,.paged.lx-scroll .flow{height:auto;column-width:auto;columns:auto;column-gap:normal;transform:none!important;will-change:auto;padding-bottom:1rem}" +
      ".paged.lx-scroll .lx-map-slot{height:min(55vh,460px)}" +
      ".lx-end-nav{display:flex;justify-content:space-between;gap:1rem;margin:0 var(--page-margin,20px);padding:1.25rem 0 2.5rem;border-top:1px solid var(--rule,#ccc);font-family:var(--sans,system-ui,sans-serif)}" +
      ".lx-end-nav a{color:var(--accent,inherit);text-decoration:none;font-weight:600;padding:.4rem 0}" +
      "html:not(.lx-scroll) .lx-end-nav{display:none}" +
      ".lx-wiki{text-decoration:underline dotted;text-decoration-color:var(--muted,#888);text-underline-offset:.18em;cursor:pointer}" +
      ".lx-wiki.lx-active{background:var(--highlight,rgba(255,220,120,.35))}" +
      ".lx-src{font-size:.78rem;color:var(--muted,#777);margin:.35rem 0 0}" +
      ".lx-src a{color:var(--accent,#7a2e2a);font-weight:600}" +
      ".lx-cue{display:inline-flex;align-items:center;justify-content:center;vertical-align:baseline;width:1.9em;height:1.9em;margin:0 0 0 .35em;padding:0;border-radius:50%;border:1px solid color-mix(in srgb,var(--accent,#7a2e2a) 55%,transparent);background:color-mix(in srgb,var(--accent,#7a2e2a) 10%,transparent);color:var(--accent,#7a2e2a);font:600 1em/1 var(--sans,system-ui,sans-serif);cursor:pointer;text-indent:0;position:relative}" +
      ".lx-music::before{content:\"\\266A\"}" +
      ".lx-sound::before{content:\"\\200B\"}" +
      ".lx-cue::after{content:\"\";position:absolute;inset:-.5em}" +
      ".lx-cue.lx-lit{background:var(--accent,#7a2e2a);color:#fff}" +
      ".lx-cue+.lx-cue{margin-left:1em}" +
      ".lx-mynote{background:rgba(255,213,79,.32);box-shadow:inset 0 -2px 0 rgba(214,160,0,.55);cursor:pointer;border-radius:2px}" +
      "[data-theme=dark] .lx-mynote{background:rgba(255,213,79,.18)}" +
      ".lx-mynote-form textarea{width:100%;box-sizing:border-box;font:inherit;padding:.5rem;border-radius:.5rem;border:1px solid var(--rule,#ccc);background:transparent;color:inherit}" +
      ".lx-plate-form button{font:600 .9rem var(--sans,system-ui,sans-serif);padding:.45rem 1.1rem;border-radius:999px;border:0;background:var(--accent,#7a2e2a);color:#fff;cursor:pointer}" +
      ".lx-mynote-form .lx-actions{margin-top:.6rem}" +
      ".lx-no-shelf .lx-to-shelf{display:none!important}" +
      ".lx-bm{position:relative}" +
      ".lx-bm::before{content:\"\";position:absolute;left:-.8rem;top:.15em;width:.5rem;height:1.15em;background:var(--accent,#7a2e2a);clip-path:polygon(0 0,100% 0,100% 100%,50% 78%,0 100%);pointer-events:none}" +
      ".lx-actions [data-act=bookmark]{display:inline-flex;align-items:center;gap:.3rem}" +
      ".lx-actions [data-act=bookmark][aria-pressed=true]{color:var(--accent,#7a2e2a);border-color:var(--accent,#7a2e2a)}" +
      ".lx-actions [data-act=bookmark][aria-pressed=true] svg path{fill:currentColor}" +
      ".lx-bmlist{clear:both;list-style:none;margin:.2rem 0 1rem;padding:0;border-bottom:1px solid var(--rule,#ccc)}" +
      ".lx-bmlist li{display:flex;align-items:flex-start;gap:.4rem;padding:.35rem 0}" +
      ".lx-bmlist a{flex:1;min-width:0;color:inherit;text-decoration:none;font:.95rem/1.35 var(--serif,Georgia,serif);min-height:44px;display:block}" +
      ".lx-bmlist a strong{display:block;font:600 .8rem var(--sans,system-ui,sans-serif);color:var(--accent,#7a2e2a)}" +
      ".lx-bmlist button{flex:none;min-width:44px;min-height:44px;border:0;background:none;color:var(--muted,#777);font-size:1.2rem;cursor:pointer;border-radius:.4rem}" +
      ".lx-bar{flex-wrap:nowrap}" +
      ".lx-bar .lx-where{white-space:nowrap}" +
      ".lx-bar button,.lx-bar a{min-height:44px;min-width:44px!important;justify-content:center;box-sizing:border-box}" +
      ".lx-plate-form button{min-height:44px}" +
      "@media (max-width:430px){.lx-bar{justify-content:space-evenly;width:100%;max-width:none;margin-left:0;margin-right:0;padding-left:.25rem;padding-right:.25rem;box-sizing:border-box}.lx-bar .lx-turn{display:none}.lx-bar .lx-contents{display:none}.lx-bar .lx-where{margin-right:0}.lx-bar button{padding-left:.5rem;padding-right:.5rem}}" +
      "@media (max-width:340px){.lx-bar{gap:0}.lx-bar button{padding-left:.4rem;padding-right:.4rem}}" +
      ".lx-fb textarea,.lx-fb input[type=email]{background:color-mix(in srgb,var(--paper,#fff) 90%,var(--ink,#000));color:var(--ink,inherit);border-color:var(--rule,#ccc)}" +
      ".lx-fb textarea::placeholder,.lx-fb input::placeholder{color:var(--muted,#888);opacity:1}" +
      "html.lx-kb .lx-fb textarea{height:4.8em;min-height:3.2em}" +
      "html.lx-kb .lx-sheet{border-radius:.6rem .6rem 0 0;padding-bottom:.6rem}" +
      ".lx-fbrow{margin-top:1rem;padding-top:.9rem;border-top:1px solid var(--rule,#ccc)}" +
      ".lx-fbrow button{display:inline-flex;align-items:center;gap:.5rem;font:600 .95rem var(--sans,system-ui,sans-serif);padding:.6rem 1.15rem;border-radius:999px;border:1.5px solid var(--accent);background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--ink,inherit);cursor:pointer}" +
      ".lx-fbrow small{display:block;margin-top:.35rem;color:var(--muted,#888);font:.8rem var(--sans,system-ui,sans-serif)}" +
      ".chapter table,.chapter thead,.chapter tbody,.chapter tfoot,.chapter caption{display:block;max-width:100%}" +
      ".chapter tr{display:flex;gap:0 .75em;max-width:100%;padding:.3em 0;border-bottom:1px solid var(--rule);break-inside:avoid}" +
      ".chapter tr:last-child{border-bottom:0}" +
      ".chapter td,.chapter th,.chapter td:last-child{display:block;flex:1 1 0;min-width:0;padding:0;border:0;text-align:left;white-space:normal;overflow-wrap:break-word;hyphens:auto}" +
      ".chapter tr>:first-child:nth-last-child(2){flex:0 0 38%}" +
      ".lx-bookplate{display:inline-flex;flex-direction:column;align-items:center;gap:.15rem;margin:.2rem auto 1.4rem;padding:.7rem 1.4rem;border:1px solid var(--rule,#ccc);outline:1px solid var(--rule,#ccc);outline-offset:3px;border-radius:2px;text-align:center;max-width:100%;cursor:pointer}" +
      ".lx-bookplate span{font:600 .68rem/1.2 var(--sans,system-ui,sans-serif);letter-spacing:.14em;text-transform:uppercase;color:var(--muted,#777)}" +
      ".lx-bookplate strong{font:italic 400 1.15rem/1.3 var(--serif,Georgia,serif);overflow-wrap:anywhere}" +
      ".lx-plate-form{display:flex;gap:.5rem;font-family:var(--sans,system-ui,sans-serif)}" +
      ".lx-plate-form input{flex:1;min-width:0;font:inherit;padding:.45rem .6rem;border:1px solid var(--rule,#ccc);border-radius:.4rem;background:transparent;color:inherit}" +
      ".lx-find{flex:none;display:flex;align-items:center;gap:.25rem;width:100%;max-width:40rem;margin:0 auto;padding:.15rem .5rem .35rem;box-sizing:border-box;font-family:var(--sans,system-ui,sans-serif)}" +
      ".lx-find form{flex:1;min-width:0;display:flex;align-items:center;position:relative;margin:0}" +
      ".lx-find input{flex:1;min-width:0;font:16px/1.2 var(--sans,system-ui,sans-serif);padding:.55rem 4.2em .55rem .85rem;border:1px solid var(--rule,#ccc);border-radius:999px;background:color-mix(in srgb,var(--paper,#fff) 92%,var(--ink,#000));color:var(--ink,inherit);-webkit-appearance:none;appearance:none}" +
      ".lx-find input::-webkit-search-cancel-button{display:none}" +
      ".lx-find input::placeholder{color:var(--muted,#888);opacity:1}" +
      ".lx-find-n{position:absolute;right:.85rem;font:.78rem var(--sans,system-ui,sans-serif);color:var(--muted,#888);white-space:nowrap;pointer-events:none}" +
      ".lx-find button{display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;padding:0;border:0;border-radius:.5rem;background:none;color:var(--accent,inherit);font:1.6rem/1 var(--sans,system-ui,sans-serif);cursor:pointer}" +
      ".lx-find button:disabled{color:var(--rule,#ccc);cursor:default}" +
      ".lx-find .lx-find-x{color:var(--muted,#888);font-size:1.35rem;min-width:36px}" +
      ".lx-bar .lx-find-btn.lx-lit{color:var(--accent);background:color-mix(in srgb,var(--accent) 12%,transparent)}" +
      "mark.lx-hit{background:color-mix(in srgb,#e8b84a 38%,transparent);color:inherit;border-radius:2px}" +
      "mark.lx-hit.lx-hit-now{background:#f0a020;color:#111;box-shadow:0 0 0 2px #f0a020}" +
      "mark.lx-hit-pulse{animation:lx-hit-pulse .6s ease-out}" +
      "@keyframes lx-hit-pulse{0%{box-shadow:0 0 0 2px #f0a020}40%{box-shadow:0 0 0 8px color-mix(in srgb,#f0a020 45%,transparent)}100%{box-shadow:0 0 0 2px #f0a020}}" +
      ".lx-store{display:flex;align-items:center;justify-content:space-between;gap:.5rem;margin:0 2.6rem .9rem 0;padding:.65rem .9rem;border-radius:.6rem;background:color-mix(in srgb,var(--accent) 10%,transparent);color:var(--accent);font:600 .95rem var(--sans,system-ui,sans-serif);text-decoration:none}" +
      "@media (prefers-reduced-motion:no-preference){html.lx-up[data-region] :is(body,.lx-fp,.lx-tabs,.lx-tabpanel,.lx-dock){transition:background-color .6s}}" +
      "html[data-theme=eink]{--muted:#111}" +
      "html[data-theme=eink] body{-webkit-text-stroke:.011em currentColor}" +
      "html[data-theme=eink] :is(h1,h2,h3,strong,b,button,.lx-map,svg){-webkit-text-stroke-width:0}" +
      "html[data-theme=eink] :is(main,.lx-fp,.lx-mini,.lx-light,.lx-sheet,.lx-tabpanel) img{filter:grayscale(1) contrast(1.2)}" +
      "html[data-theme=eink] :is(.lx-note,.lx-name,.lx-wiki,.lx-money){background:none;text-decoration-color:#000}" +
      "html[data-theme=eink] .lx-mynote{background:none;text-decoration:underline solid #000 2px;text-underline-offset:.18em}" +
      "html[data-theme=eink] mark.lx-shared{background:none;text-decoration:underline solid #000 3px;text-underline-offset:.18em}" +
      "html[data-theme=eink] :is(.lx-reading,.lx-shared-p){background:none;outline:2px solid #000;outline-offset:.15em}" +
      "html[data-theme=eink] mark.lx-hit{background:none;outline:1px solid #000}" +
      "html[data-theme=eink] :is(.lx-active,mark.lx-hit-now){background:#000;color:#fff}" +
      "html[data-theme=eink] .lx-edge span{opacity:.75;font-weight:400}" +
      "html[data-theme=eink].lx-edge-quiet .lx-edge span{opacity:0}" +
      "html[data-theme=eink] .lx-fp-strip button{opacity:1}" +
      "html[data-theme=eink] ::placeholder{font-style:italic}";
    document.head.appendChild(st);
  })();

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

  /* ---------- storage (never fatal: private modes and sandboxes may refuse) ---------- */
  var bookKey = "liber:" + location.pathname.replace(/[^\/]*$/, "");
  function load(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var file = location.pathname.split("/").pop() || "index.html";
  /* Short links: book/#c034-p0004 opens chapter 34 at that paragraph. */
  var short = /^#c(\d{3})-[a-z]/.exec(location.hash);
  if (file === "index.html" && short) {
    try { sessionStorage.setItem("liber:arrived", "1"); } catch (e) {}
    location.replace("ch-" + short[1] + ".html" + location.search + location.hash);
    return;
  }
  /* In a hosted preview frame, remember the outer page's address so shared links point there. */
  var inFrame = window.top !== window;
  if (inFrame && /^https:\/\/claude\.ai\//.test(document.referrer)) { try { sessionStorage.setItem("liber:top", document.referrer.split("#")[0]); } catch (e) {} }
  var chMatch = /^ch-(\d+)\.html$/.exec(file);
  var chapterNo = chMatch ? parseInt(chMatch[1], 10) : 0;
  var isChapter = chapterNo > 0;
  /* Files every chapter needs are asked for at once, before the first layout, instead of one after another.
     Each is used once; a later call (or a retry after a failure) fetches again. */
  var early = {};
  function askAhead(url) { early[url] = fetch(url); early[url].catch(function () {}); }
  function ask(url) { var job = early[url]; delete early[url]; return job || fetch(url); }
  if (isChapter) {
    askAhead("book.json");
    if (section.querySelector("section.day[id^='d']")) askAhead("journey/route.json");
  }
  var params = new URLSearchParams(location.search);
  /* A shared link is just chapter.html#paragraph-id, so it works in any browser, even
     without this script. A quote adds a text fragment (#id:~:text=...), which browsers
     highlight natively; the old ?q= form still works. */
  function readQuote() {
    if (params.get("q")) return params.get("q");
    try {
      var nav = performance.getEntriesByType("navigation")[0], u = (nav && nav.name) || location.href;
      var m = /:~:text=([^&]+)/.exec(u);
      return m ? decodeURIComponent(m[1]).replace(/^[^,]*-,|,-.*$/g, "") : null;
    } catch (e) { return null; }
  }
  var sharedQuote = readQuote();
  var cameFromOutside = !document.referrer || document.referrer.indexOf(location.origin) !== 0;
  try { if (sessionStorage.getItem("liber:arrived")) { cameFromOutside = true; sessionStorage.removeItem("liber:arrived"); } } catch (e) {}
  var arrivedShared = params.has("s") || !!sharedQuote || (/^#c\d{3}-[pl]\d+/.test(location.hash) && cameFromOutside);
  /* Tell the page hosting the book that someone opened a shared line. A DOM event only: the book sends nothing
     itself, and a host may count it (Bookstream does, anonymously, for the adoption KPI "paragraph-link opens"). */
  if (arrivedShared && isChapter) setTimeout(function () {
    try { document.dispatchEvent(new CustomEvent("liber:shared-open", { detail: { kind: sharedQuote ? "quote" : "paragraph" } })); } catch (e) {}
  }, 0);

  /* ---------- text size ---------- */
  var SIZES = [0.7, 0.77, 0.85, 0.93, 1, 1.1, 1.22, 1.36];
  /* Saved as the scale itself, so adding sizes never moves a reader's choice. */
  var size = SIZES.indexOf(load("liber:text-scale", 0));
  if (size < 0) {
    var old = load("liber:size", null);   /* older readers saved an index into [0.85 … 1.36] */
    size = typeof old === "number" && old >= 0 && old <= 5 ? old + 2 : SIZES.indexOf(1);
  }
  function applySize() { root.style.setProperty("--text-scale", SIZES[size]); }
  applySize();

  /* ---------- paging ---------- */
  var next = document.querySelector('link[rel="next"]');
  var prev = document.querySelector('link[rel="prev"]');
  var counter = document.createElement("div");
  counter.className = "page-count";
  counter.setAttribute("aria-live", "polite");
  counter.textContent = "\u00a0";   /* as tall as it will be: an empty counter grew after the first layout and re-flowed the chapter */
  document.body.appendChild(counter);

  /* page = one screen. With "Two pages" on, a landscape screen shows a spread of two
     columns, like an open book. Portrait screens and phones stay one page. */
  var page = 0, pages = 1, width = 1, spread = false, columns = 1;
  var findPin = false;   /* the page shows the current search match (until the reader turns the page) */
  var twoPages = load("liber:two-pages", false);
  function wantSpread(w, h) { return twoPages && w >= 640 && w > h; }

  /* The tab bar and the facing page arrive after book.json, and each used to re-flow the whole chapter.
     Keep the room they took on the last page of this book, so the first layout is the final one.
     Only for the same screen size and settings; if they do not come after all, the room is given back. */
  var held = null, holdFacing = false;
  function holdShape() {
    var k = load(bookKey + "shape", null);
    if (!isChapter || scrollMode || !k || k.w !== innerWidth || k.h !== innerHeight) return;
    if (k.tabs && (params.get("tabs") === "0" || load(bookKey + "tabs", true) === false)) return;
    if (k.facing && (load(bookKey + "two-pages", true) === false || load(bookKey + "facing", true) === false)) return;
    held = { facing: k.facing, two: twoPages, room: document.createElement("div") };
    if (k.facing) { twoPages = true; document.body.style[k.left ? "paddingLeft" : "paddingRight"] = "50%"; }
    held.room.style.cssText = "flex:none;height:" + k.tabs + "px";
    document.body.appendChild(held.room);
    if (k.tabs) counter.style.paddingBottom = ".25rem";   /* as style .lx-tabs-on .page-count */
  }
  function dropShape() {
    if (!held) return;
    held.room.remove(); counter.style.paddingBottom = ""; document.body.style.paddingLeft = document.body.style.paddingRight = ""; held = null;
  }
  function saveShape() {
    if (!isChapter || scrollMode) return;
    save(bookKey + "shape", { w: innerWidth, h: innerHeight, facing: !!facing, left: facingSide === "left", tabs: tabsBar ? tabsBar.offsetHeight : 0 });
  }
  function layout() {
    if (scrollMode) {
      var sw = main.clientWidth;
      spread = false; root.classList.remove("lx-spread");
      var sm = Math.max(20, (sw - 600) / 2);
      root.style.setProperty("--page-margin", sm + "px");
      root.style.setProperty("--page-column", (sw - 2 * sm) + "px");
      root.style.setProperty("--page-height", main.clientHeight + "px");
      width = sw; section.style.transform = "none";
      columns = 1; pages = 1; main.scrollLeft = 0;
      return;
    }
    var w = main.getBoundingClientRect().width;   /* fractional: rounding drifts a page over long chapters */
    var beside = facing || holdFacing || (held && held.facing);
    spread = !beside && wantSpread(w, main.clientHeight);   /* facing pages: the other page is pictures, not more text */
    root.classList.toggle("lx-spread", spread);
    var unit = spread ? w / 2 : w;                 /* one column = one book page */
    var margin = spread ? Math.max(24, (unit - 560) / 2) : beside ? Math.max(36, (w - 560) / 2) : Math.max(20, (w - 600) / 2);
    root.style.setProperty("--page-margin", margin + "px");
    root.style.setProperty("--page-column", (unit - 2 * margin) + "px");
    root.style.setProperty("--page-height", main.clientHeight + "px");
    width = w;
    section.style.transform = "none";
    var last = section.lastElementChild;
    while (last && !last.getClientRects().length) last = last.previousElementSibling;   /* a day set aside (another journal’s) has no place */
    var right = last ? last.getBoundingClientRect().right - section.getBoundingClientRect().left : w;
    columns = Math.max(1, Math.floor((right - 1) / unit) + 1);
    pages = spread ? Math.ceil(columns / 2) : columns;
    main.scrollLeft = 0;
  }
  function show(n) {
    page = Math.max(0, Math.min(n, pages - 1));
    if (!scrollMode) section.style.transform = "translateX(" + (-page * width) + "px)";
    updateCounter();
    if (listen && !listen.turning && !scrollMode) listen.moved = true;
    remember();
    updateMedia();
    facingSync();
  }
  function updateCounter() {
    var t;
    if (spread) {
      var a = page * 2 + 1, b = Math.min(a + 1, columns);
      t = (b > a ? a + "–" + b : a) + " / " + columns;
    } else if (scrollMode) {
      var room = main.scrollHeight - main.clientHeight;
      t = (room > 0 ? Math.round(Math.min(1, main.scrollTop / room) * 100) : 100) + "%";
    } else t = (page + 1) + " / " + pages;
    var c = clockText();
    if (swapped) t = (swappedBadge || (layerInfo("translation") || {}).badge || "Original") + " · " + t;
    counter.textContent = c ? c + " · " + t : t;
    if (regions) colorPage();
  }
  /* Day count (a timeline layer with a "clock"): the last dated event the reader has reached. */
  var clock = null;
  function clockText() {
    if (!clock || !isChapter) return "";
    var b = currentBlock(), id = b ? b.id : "", day = null;
    for (var i = 0; i < clock.items.length && clock.items[i].at <= id; i++) day = clock.items[i].day;
    if (day === null) return "";
    return clock.label + " " + day + (clock.of && day <= clock.of ? " of " + clock.of : "");
  }
  function pageOf(el) {
    var x = el.getBoundingClientRect().left - section.getBoundingClientRect().left;
    return Math.max(0, Math.floor((x + 2) / width));   /* blocks start at a column's left edge; in a spread, either column */
  }
  function go(dir) {
    findPin = false;
    if (scrollMode) {
      /* One screen at a time (keys, toolbar arrows); past either end, the next or previous chapter. */
      var room = main.scrollHeight - main.clientHeight;
      if (dir > 0 && main.scrollTop >= room - 2) { if (next) location.href = next.getAttribute("href"); return; }
      if (dir < 0 && main.scrollTop <= 2) { if (prev) location.href = prev.getAttribute("href") + "#end"; return; }
      main.scrollTop += dir * Math.max(40, main.clientHeight - 48);
      return;
    }
    if (dir > 0 && page >= pages - 1) { if (next) location.href = next.getAttribute("href"); return; }
    if (dir < 0 && page <= 0) { if (prev) location.href = prev.getAttribute("href") + "#end"; return; }
    edgeTurned();
    show(page + dir);
  }
  /* A picture that is content (figure with an ID) is a block like a paragraph (Spec: Pictures as content). */
  function blocks() { return section.querySelectorAll("p[id], h1[id], figure[id]"); }
  /* The paragraph a reader would call "this page": the first one that starts here,
     or the one running over from the page before. */
  function mainTop() { return main.getBoundingClientRect().top; }
  function currentBlock() {
    var list = blocks(), before = null;
    if (scrollMode) {
      /* The first block still showing at the top of the screen. */
      var top = mainTop() + 1;
      for (var j = 0; j < list.length; j++) if (list[j].getBoundingClientRect().bottom > top) return list[j];
      return list[list.length - 1] || null;
    }
    for (var i = 0; i < list.length; i++) {
      var p = pageOf(list[i]);
      if (p === page) return list[i];
      if (p < page) before = list[i]; else break;
    }
    return before || list[0] || null;
  }
  /* A link's target (#d1805-07-28) that starts on this page stays the place when the layout changes, e.g. when
     the facing page takes the second column of a spread: the first block on the page may be the day before. */
  function keepBlock() {
    var id = hashIds()[0], t = id && id !== "end" && document.getElementById(id);
    return t && !scrollMode && t.getClientRects().length && pageOf(t) === page ? t : currentBlock();
  }
  function relayout() {
    var anchor = keepBlock();
    var off = scrollMode && anchor ? anchor.getBoundingClientRect().top - mainTop() : 0;
    /* A search match on screen stays on screen (its paragraph may start a page earlier). */
    var hit = findPin && !scrollMode && section.querySelector("mark.lx-hit-now");
    if (!scrollMode && !hit) return layoutAt(anchor);
    layout();
    if (scrollMode) { if (anchor) main.scrollTop += anchor.getBoundingClientRect().top - mainTop() - off; show(0); }
    else show(pageOf(hit));
  }
  /* Lay the chapter out again and stay with a block. A long paragraph runs over several pages: if nothing moved,
     the page stays the one being read, not the one its paragraph starts on. The end of a chapter stays the end. */
  function layoutAt(block) {
    var was = page, count = pages, from = block && !scrollMode && onThisPage(block) ? pageOf(block) : -1;
    var atEnd = hashIds()[0] === "end" && !scrollMode && page === pages - 1;
    layout();
    if (atEnd) return show(pages - 1);
    if (from >= 0 && !scrollMode && pages === count && pageOf(block) === from) return show(was);
    goTo(block);
  }
  /* Bring a block to the top of the screen: its page, or (Scroll) scroll to it. */
  function goTo(el) {
    if (!scrollMode) return show(el ? pageOf(el) : 0);
    if (el) main.scrollTop += el.getBoundingClientRect().top - mainTop() - 12;
    else main.scrollTop = 0;
    show(0);
  }
  /* #c012-p0003-l02~c012-p0003-l05 is a run of poetry lines; the first ID is where it starts. */
  function hashIds() { return decodeURIComponent(location.hash.slice(1)).split("~"); }
  function fromHash() {
    var id = hashIds()[0];
    if (id === "end") { if (scrollMode) { main.scrollTop = main.scrollHeight; return show(0); } return show(pages - 1); }
    var el = id && document.getElementById(id), place = null;
    if (!el && isChapter && !id) {
      place = load(bookKey + "place", null);
      if (place && place.file === file && place.id) el = document.getElementById(place.id);
    }
    goTo(el);
    /* The place is a paragraph; on the same layout, also the page of it that was open. */
    if (el && place && !scrollMode && place.pages === pages && place.page - 1 > page) {
      var start = page;
      show(place.page - 1);
      if (!onThisPage(el)) show(start);
    }
  }

  /* ---------- remember place ---------- */
  var ready = false;
  function remember() {
    if (!ready || !isChapter) return;
    var b = currentBlock();
    var e = entryOf(chapterNo);
    var pg = page + 1, pgs = pages;
    if (scrollMode) {   /* Scroll: how far down the chapter, as page n of 100, so shelves can show progress */
      var room = main.scrollHeight - main.clientHeight;
      pgs = 100; pg = Math.max(1, room > 0 ? Math.round(main.scrollTop / room * 100) : 1);
    }
    save(bookKey + "place", { file: file, id: b ? b.id : null, ch: chapterNo, page: pg, pages: pgs,
      label: e ? e.full : undefined, short: e ? e.short : undefined });
  }
  if (isChapter && chapterNo > load(bookKey + "furthest", 0)) save(bookKey + "furthest", chapterNo);

  /* ---------- small UI helpers ---------- */
  var openSheet = null, sheetOpener = null;
  function closeSheet() {
    var back = sheetOpener;
    sheetOpener = null;
    if (openSheet) { if (openSheet._cleanup) openSheet._cleanup(); openSheet.remove(); openSheet = null; }
    document.querySelectorAll(".lx-active").forEach(function (a) { a.classList.remove("lx-active"); });
    /* Focus goes back to whatever opened the panel (WCAG 2.4.3), unless something else already has it. */
    var a = document.activeElement;
    if (back && back.isConnected && (!a || a === document.body || !a.isConnected)) { try { back.focus({ preventScroll: true }); } catch (e) {} }
  }
  /* Panels are modal dialogs: named, focus moves in on open, Tab stays inside, focus returns on close. */
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  function focusables(box) {
    return [].filter.call(box.querySelectorAll(FOCUSABLE), function (x) { return x.getClientRects().length > 0; });
  }
  var DIALOG_NAMES = { "lx-settings": "Settings", "lx-chapters": "Chapters", "lx-light": "Picture", "lx-media-win": "On this page" };
  function modal(box, name) {
    if (!name) for (var c in DIALOG_NAMES) if (box.classList.contains(c)) { name = DIALOG_NAMES[c]; break; }
    if (!name) { var k = box.querySelector(".lx-kicker"); name = k ? k.textContent.split("·")[0].trim() : "Panel"; }
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", name);
    var a = document.activeElement;
    if (a && a !== document.body && !box.contains(a)) sheetOpener = a;
    box.addEventListener("keydown", function (e) {
      if (e.key === "Escape" || e.key === "Esc") { e.preventDefault(); e.stopPropagation(); if (box === openSheet) closeSheet(); return; }
      if (e.key !== "Tab") return;
      var f = focusables(box);
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    });
    setTimeout(function () {
      if (!box.isConnected || box.contains(document.activeElement)) return;
      var f = focusables(box), pick = f.filter(function (x) { return !x.classList.contains("lx-close"); })[0] || f[0];
      if (pick) pick.focus({ preventScroll: true });
    }, 0);
    keyboardSafe(box);
  }
  /* On-screen keyboard: on Android (Boox, phones) and iOS the keyboard covers the page instead of shrinking it,
     so a bottom sheet with a text box hid its own Send button. Lift the sheet above the keyboard, fit it to the
     space left, and keep the field being typed in and the form's Send button in view. */
  function keyboardSafe(box) {
    var vv = window.visualViewport;
    if (!vv || !box.classList.contains("lx-sheet")) return;
    var root = document.documentElement, t = 0;
    function typing() { var a = document.activeElement; return a && box.contains(a) && /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) ? a : null; }
    function reveal() {
      var a = typing();
      if (!a) return;
      var send = a.form && a.form.querySelector('button[type="submit"]');
      if (send) send.scrollIntoView({ block: "nearest" });
      a.scrollIntoView({ block: "nearest" });
    }
    function fit() {
      if (!box.isConnected) { vv.removeEventListener("resize", soon); vv.removeEventListener("scroll", soon); root.classList.remove("lx-kb"); return; }
      /* Space the keyboard takes at the bottom of the layout viewport; 0 when there is no keyboard or the page already shrank. */
      var kb = vv.scale > 1.01 ? 0 : Math.max(0, Math.round(root.clientHeight - vv.height - vv.offsetTop));
      var up = kb > 60;
      box.style.bottom = up ? kb + "px" : "";
      box.style.maxHeight = up ? Math.round(vv.height * 0.92) + "px" : "";
      root.classList.toggle("lx-kb", up);
      reveal();
    }
    function soon() { clearTimeout(t); t = setTimeout(fit, 60); }
    vv.addEventListener("resize", soon);
    vv.addEventListener("scroll", soon);
    box.addEventListener("focusin", function () { soon(); setTimeout(fit, 350); });
    box.addEventListener("focusout", soon);
  }
  function sheet(html, cls, name) {
    closeSheet();
    var s = el("div", "lx-ui lx-sheet " + (cls || ""), '<button class="lx-close" aria-label="Close">×</button>' + html);
    s.querySelector(".lx-close").addEventListener("click", closeSheet);
    document.body.appendChild(s);
    openSheet = s;
    modal(s, name);
    return s;
  }
  function toast(msg) {
    msg = String(msg); msg = msg.charAt(0).toUpperCase() + msg.slice(1);
    var t = el("div", "lx-ui lx-toast", esc(msg));
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }

  function unwrap(selector) { unwrapIn(section, selector); }

  /* ---------- layers ---------- */
  var manifest = null, layerData = {}, layerOn = load(bookKey + "layers", null);
  var LAYERS = {
    plates: { apply: applyPlates, remove: function () {
      pageMedia = pageMedia.filter(function (m) { return m.kind !== "plate"; }); updateMedia(); } },
    notes: { apply: applyNotes, remove: function () { unwrap(".lx-note"); } },
    money: { apply: applyMoney, remove: function () { unwrap(".lx-money"); } },
    people: { apply: applyPeople, remove: function () { unwrap(".lx-name"); } },
    wiki: { apply: applyWiki, remove: function () { unwrap(".lx-wiki"); } },
    music: { apply: function (d, id) { applyCues("music", d, id); }, remove: function () { removeCues("music"); } },
    sound: { apply: function (d, id) { applyCues("sound", d, id); }, remove: function () { removeCues("sound"); } },
    regions: { apply: applyRegions, remove: removeRegions },
    mynotes: { apply: applyMyNotes, remove: function () { unwrap(".lx-mynote"); } },
    timeline: { only: function (l) { return !!l.clock; },
      apply: function (d) {
        if (!d.clock) return;
        clock = { label: d.clock.label || "Day", of: d.clock.of,
          items: d.items.filter(function (it) { return it.day != null; }).sort(function (x, y) { return x.at < y.at ? -1 : x.at > y.at ? 1 : 0; }) };
        updateCounter();
      },
      remove: function () { clock = null; updateCounter(); } },
    translation: { apply: applyTranslation, remove: removeTranslation },
    places: { apply: applyPlaces, remove: function () {
      pageMedia = pageMedia.filter(function (m) { return m.kind !== "place"; }); updateMedia(); closeDock(); } }
  };

  /* The original-language edition (a "translation" layer): shown in place of the text while it is on,
     paragraph by paragraph at the same place. The book's own files never change; turning it off
     puts the text back exactly as it was. Notes and names are taken off first and put back after. */
  var swapped = null, swappedBadge = "", swappedData = null;
  /* A translation's text is plain, with two marks: **bold** and [a link](href). Built as nodes, never as HTML,
     so a layer (or an extension) can't slip in markup or script. Links stay inside the book or go to https. */
  function putInline(target, text) {
    text.split("\n").forEach(function (line, i) {
      if (i) target.appendChild(document.createElement("br"));
      var re = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g, at = 0, m;
      while ((m = re.exec(line))) {
        if (m.index > at) target.appendChild(document.createTextNode(line.slice(at, m.index)));
        if (m[1] != null) { var b = document.createElement("strong"); b.textContent = m[1]; target.appendChild(b); }
        else if (/^(https:\/\/|[\w.-]+\.html\b|#)/.test(m[3])) { var a = document.createElement("a"); a.href = m[3]; a.textContent = m[2]; target.appendChild(a); }
        else target.appendChild(document.createTextNode(m[2]));
        at = re.lastIndex;
      }
      if (at < line.length) target.appendChild(document.createTextNode(line.slice(at)));
    });
  }
  /* A picture's caption in the edition on the page (a translation layer may carry "captions" by image file). */
  function capOf(it) {
    var c = swappedData && swappedData.captions;
    return (c && it && (c[it.full] || c[it.thumb])) || (it && it.caption) || "";
  }
  function reapply(kinds) { kinds.forEach(function (k) { reapplyKind(k); }); }
  function applyTranslation(d) {
    if (swapped) return;
    /* A partial translation (say, chapter 1 only) leaves chapters it doesn't cover as they are. */
    if (!d.items.some(function (it) { var e = document.getElementById(it.at); return e && section.contains(e); })) return;
    ["notes", "people", "wiki", "mynotes", "music", "sound"].forEach(function (id) { if (LAYERS[id]) LAYERS[id].remove(); });
    swapped = []; swappedBadge = d.badge || ""; swappedData = d;
    var byAt = {};
    d.items.forEach(function (it) { byAt[it.at] = it; });
    section.querySelectorAll("p[id], table[id], h1[id], h2[id], h3[id]").forEach(function (el) {
      var it = byAt[el.id], target = el.tagName === "H1" ? el.querySelector(".sub") || (it && el.querySelector(".label")) : el;
      if (!target || swapped.some(function (x) { return x.el === target; })) return;   /* already hidden, as part of the passage before */
      swapped.push({ el: target, html: target.innerHTML, lang: target.getAttribute("lang"), hidden: target.style.display });
      if (it) {
        var tl = target.querySelector(".try-label"), text = it.text;
        target.textContent = "";
        if (tl && d.tryLabel && text.indexOf(d.tryLabel) === 0) {   /* "Try it" boxes keep their label, in the other language */
          var lab = document.createElement("span"); lab.className = "try-label"; lab.textContent = d.tryLabel; target.appendChild(lab); target.appendChild(document.createTextNode(" "));
          text = text.slice(d.tryLabel.length).replace(/^[.:!]?\s*/, "");
        }
        putInline(target, text);
        target.setAttribute("lang", d.lang || "fr");
        (it.span || []).slice(1).forEach(function (sid) { var o = document.getElementById(sid); if (o) { swapped.push({ el: o, html: o.innerHTML, lang: o.getAttribute("lang"), hidden: o.style.display }); o.style.display = "none"; } });
      } else if (!/^H\d$/.test(el.tagName) && target.style.display !== "none") {   /* headings without a counterpart stay */
        target.style.display = "none";   /* no counterpart in the other edition */
      }
    });
    root.classList.add("lx-translated");
  }
  function removeTranslation() {
    if (!swapped) return;
    swapped.forEach(function (x) {
      x.el.innerHTML = x.html; x.el.style.display = x.hidden;
      if (x.lang) x.el.setAttribute("lang", x.lang); else x.el.removeAttribute("lang");
    });
    swapped = null; swappedData = null;
    root.classList.remove("lx-translated");
    reapply(["notes", "people", "wiki", "mynotes", "music", "sound"]);
  }

  /* Pictures never sit in the text: the top-bar button lights up when the page has one ("preserve the book"). */
  function applyPlates(d) {
    d.items.forEach(function (it, i) {
      var p = document.getElementById(it.at);
      if (p && section.contains(p)) pageMedia.push({ kind: "plate", i: i, p: p });
    });
  }
  /* The map is media too: the button lights when the story moves to a new place,
     names a place, or follows a journey. Staying put doesn't light it. */
  function applyPlaces(d) {
    var prevScene = d.start;
    d.items.forEach(function (it, i) {
      var moment = it.kind !== "scene" || it.place !== prevScene;
      if (it.kind === "scene") prevScene = it.place;
      var p = document.getElementById(it.at);
      if (moment && p && section.contains(p)) pageMedia.push({ kind: "place", i: i, p: p, it: it });
    });
  }
  function applyNotes(d, layerId) {
    markQuotes(section, d.items, true, function (it, i) { return tapSpan("lx-note", { note: i, layer: layerId || "notes" }); });
  }
  function applyMoney(d) {
    markQuotes(section, d.items, false, function (it, i) { return tapSpan("lx-money", { money: i }); });
  }
  /* An anthology's people belong to their own story: a person (or their family) can say which
     chapters they are in ("in": ["ch-003.html", "ch-004.html"]), so "Gabriel" in one story is never
     taken for another story's Gabriel. Without "in", a name counts anywhere in the book. */
  function inScope(it, d) {
    var fam = it.family && (d.families || []).filter(function (f) { return f.id === it.family; })[0];
    var only = it.in || (fam && fam.in);
    return !Array.isArray(only) || only.indexOf(file) >= 0;
  }
  var names = null, nameFile = null;
  function applyPeople(d) {
    if (nameFile !== file) { names = null; nameFile = file; }   /* read-to-me can swap in the next chapter */
    if (!names) names = nameFinder(d.items.filter(function (person) { return inScope(person, d); }), function (person) { return person.id; }, true);
    markNames(section, names, false, function (id) { return tapSpan("lx-name", { person: id }); });
  }

  /* Page color (a "regions" layer): the paper takes a faint color from where the story is.
     regions: { id: { title, paper: { light, sepia, dark } } }; items, in book order: { at, region }, each from its
     paragraph on. Only the paper changes, never the ink. A theme the layer has no color for (E-ink) keeps its own.
     The colors are kept on this device while the layer is on, so the next chapter opens in its color at once. */
  var regions = load(bookKey + "regions", null);
  function applyRegions(d) {
    regions = { regions: d.regions || {}, items: d.items || [] };
    save(bookKey + "regions", regions);
    colorPage();
  }
  function removeRegions() {
    regions = null;
    try { localStorage.removeItem(bookKey + "regions"); } catch (e) {}
    colorPage();
  }
  function themeNow() {
    return root.getAttribute("data-theme") || (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  }
  function regionHere() {
    if (!regions || !isChapter) return "";
    /* Headings have no place in the order (c011-h), so a chapter's first page goes with its first paragraph. */
    var list = [].slice.call(blocks()), b = list.slice(Math.max(0, list.indexOf(currentBlock()))).filter(function (n) { return /^c\d+-p/.test(n.id); })[0], at = "";
    if (b) regions.items.forEach(function (it) { if (it.at <= b.id) at = it.region; });
    return at;
  }
  function colorPage() {
    var id = regionHere(), r = id && regions.regions[id], color = r && r.paper && r.paper[themeNow()];
    if (/^#[0-9a-f]{6}$/i.test(color || "")) { root.style.setProperty("--paper", color); root.setAttribute("data-region", id); }
    else { root.style.removeProperty("--paper"); root.removeAttribute("data-region"); }
  }
  if (window.matchMedia) {
    var night = matchMedia("(prefers-color-scheme: dark)");
    if (night.addEventListener) night.addEventListener("change", colorPage);
  }

  /* Wikipedia links: real people, places and things, linked on their first mention in the chapter only,
     so the page never fills up with underlines. Summaries are Liber's own writing; the link goes to Wikipedia. */
  /* Tap-to-play cues: a "music" layer (♪, period tunes the text mentions, e.g. the fiddle on the expedition) and a
     "sound" layer (a speaker, natural sounds such as wolves or thunder). A small button after the paragraph, one of
     each kind at most; nothing ever plays by itself, and only one plays at a time. Tapping it pauses the narration,
     and the narration always wins: when it starts, the cue fades out. Items: { at, quote, track };
     tracks: { id: { title, src, about } }. The button holds no text (♪ is CSS, the speaker a hidden picture), so it is never read aloud. */
  var CUES = {
    music: { name: "Music", mark: "♪ ", again: "♪", icon: "" },
    sound: { name: "Sound", mark: "", again: "the speaker", icon: '<svg viewBox="0 0 24 24" width="1.2em" height="1.2em" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/>' +
      '<path d="M15 9a4.2 4.2 0 0 1 0 6M17.6 6.4a8 8 0 0 1 0 11.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' }
  };
  var music = null;   /* the cue now playing, of either kind */
  function applyCues(kind, d, id) {
    var cue = CUES[kind];
    (d.items || []).forEach(function (it) {
      var p = document.getElementById(it.at), tr = d.tracks && d.tracks[it.track];
      if (!p || !tr || !tr.src || !section.contains(p) || p.querySelector(".lx-" + kind)) return;
      var b = el("button", "lx-cue lx-" + kind, cue.icon);
      b.type = "button"; b.dataset.layer = id || kind; b.dataset.track = it.track;
      b.setAttribute("aria-label", "Play " + (tr.title || cue.name.toLowerCase()));
      b.title = (tr.title || cue.name) + (tr.about ? " · " + tr.about : "");
      b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); toggleMusic(kind, tr, b); });
      p.insertBefore(b, kind === "music" ? p.querySelector(".lx-sound") : null);   /* ♪ first, whichever layer loads first */
    });
  }
  function removeCues(kind) {
    if (music && music.kind === kind) stopMusic(0);
    document.querySelectorAll(".lx-" + kind).forEach(function (b) { b.remove(); });
  }
  function musicLit(btn) {
    document.querySelectorAll(".lx-cue").forEach(function (b) {
      b.classList.toggle("lx-lit", !!btn && b.dataset.layer === btn.dataset.layer && b.dataset.track === btn.dataset.track);
    });
  }
  function toggleMusic(kind, tr, btn) {
    var cue = CUES[kind], word = cue.name.toLowerCase();
    if (music && music.tr === tr && !music.a.paused) return stopMusic(600);
    stopMusic(0);
    if (listen && listen.playing) { pause(); toast("Reading paused for the " + word); }
    var a = new Audio(tr.src);
    music = { a: a, kind: kind, tr: tr, fade: 0 };
    a.volume = 0.85;
    a.addEventListener("ended", function () { if (music && music.a === a) { music = null; musicLit(null); } });
    a.addEventListener("error", function () { if (music && music.a === a) { music = null; musicLit(null); toast("The " + word + " couldn’t load just now."); } });
    var p = a.play();
    if (p && p.catch) p.catch(function () { if (music && music.a === a) { music = null; musicLit(null); } });
    musicLit(btn);
    toast(cue.mark + (tr.title || cue.name) + (tr.about ? " · " + tr.about : "") + ". Tap " + cue.again + " again to stop.");
  }
  /* Fade out over ms (0 = at once). iOS ignores volume, so the stop at the end is what counts there. */
  function stopMusic(ms) {
    if (!music) return;
    var m = music; music = null; musicLit(null);
    clearInterval(m.fade);
    if (!ms) { m.a.pause(); m.a.removeAttribute("src"); return; }
    var v0 = m.a.volume, t0 = Date.now();
    m.fade = setInterval(function () {
      var k = Math.min(1, (Date.now() - t0) / ms);
      try { m.a.volume = Math.max(0, v0 * (1 - k)); } catch (e) {}
      if (k >= 1) { clearInterval(m.fade); m.a.pause(); m.a.removeAttribute("src"); }
    }, 50);
  }
  function applyWiki(d, id) {
    if (!d.finder) d.finder = nameFinder(d.items, function (it, i) { return i; });
    markNames(section, d.finder, true, function (i) { return tapSpan("lx-wiki", { wiki: i, layer: id || "wiki" }); });
  }

  /* ---------- my notes: the reader's own notes, a layer like any other ----------
     Kept on this device, keyed to paragraph IDs, sitting on top of the text and never inside it.
     Export gives a plain notes layer file that any Liber reader can load as an extension. */
  function myNotes() { return load(bookKey + "mynotes", []); }
  function saveMyNotes(list) {
    save(bookKey + "mynotes", list); save(bookKey + "mynotes:t", Date.now());
    delete layerData.mynotes; if (manifest) withExtensions(manifest);
    var A = window.LiberAccount;   /* a store's optional account backs notes up (Bookstream: see store/site/account.js) */
    if (A && A.signedIn()) A.pushNotes(bookDir(), bookSlug(), manifest && manifest.id).catch(function () {});
  }
  function bookDir() { return location.pathname.replace(/[^\/]*$/, ""); }
  /* When a store's account is present: sync this book's notes, and open notes someone shared by link (?notes=). */
  function accountHooks() {
    var A = window.LiberAccount;
    if (!A || !manifest) return;
    if (A.signedIn()) A.syncNotes(bookDir(), bookSlug(), manifest.id).then(function (changed) {
      if (!changed) return;
      saveMyNotesQuiet(); reapplyKind("mynotes").then(relayout);
    }).catch(function () {});
    if (A.syncBookmarks && A.signedIn()) A.syncBookmarks(bookDir(), bookSlug(), manifest.id).then(function (changed) { if (changed) markBookmarks(); }).catch(function () {});
    var sid = new URLSearchParams(location.search).get("notes");
    if (sid && !installed().some(function (x) { return x.id === "shared-" + sid; })) A.sharedNotes(sid).then(function (d) {
      if (!d || !Array.isArray(d.items) || (d.book_id && d.book_id !== manifest.id)) return;
      var list = installed();
      list.push({ id: "shared-" + sid, kind: "notes", title: "Shared notes", description: "A reader’s notes, shared by link.",
        by: "A reader’s own notes, shared from " + (A.name || "a store") + ".", ai: false,
        data: { items: d.items.filter(function (n) { return n && n.at && n.text; }), ai: false, title: "Shared notes" } });
      save(bookKey + "ext", list); withExtensions(manifest);
      reapplyKind("notes").then(relayout); toast("Showing a reader’s shared notes. Turn them off in ⚙ › Extensions.");
    });
  }
  function saveMyNotesQuiet() { delete layerData.mynotes; if (manifest) withExtensions(manifest); layerOn = layerOn || {}; if (!("mynotes" in layerOn)) layerOn.mynotes = true; }
  function applyMyNotes(d) {
    d.items.forEach(function (it, i) {
      var p = document.getElementById(it.at);
      if (!p || !section.contains(p)) return;
      var q = norm(it.quote || "").trim(), r = q ? findQuote(p, q) : null;
      if (!r) { q = norm(p.textContent).trim().split(" ").slice(0, 6).join(" "); r = q ? findQuote(p, q) : null; }
      if (!r) return;
      wrap(p, r[0], r[1], function () {
        var s = el("span", "lx-mynote");
        s.dataset.mynote = i; s.tabIndex = 0; s.setAttribute("role", "button"); s.setAttribute("aria-label", "Your note");
        return s;
      });
    });
  }
  function showMyNote(span) { var it = myNotes()[+span.dataset.mynote]; if (it) myNoteSheet(document.getElementById(it.at), it.quote, +span.dataset.mynote); }
  function myNoteSheet(p, quote, index) {
    if (!p) return;
    var list = myNotes(), it = index != null ? list[index] : null;
    quote = quote ? norm(quote).trim() : "";
    var shown = trimQuote(quote || p.textContent);
    if (shown.length > 160) shown = shown.slice(0, 157).replace(/\s+\S*$/, "") + " …";
    var s = sheet('<div class="lx-kicker">My note</div><form class="lx-mynote-form">' +
      '<p class="lx-hint">On: “' + esc(shown) + "”" + (isChapter ? " · " + esc(chapterLabel()) : "") + "</p>" +
      '<textarea name="text" rows="5" maxlength="4000" required aria-label="Your note" placeholder="Write a note. Only you see it.">' + esc(it ? it.text : "") + "</textarea>" +
      '<div class="lx-actions"><button type="submit" class="lx-primary">Save</button>' + (it ? '<button type="button" data-del>Delete</button>' : "") + "</div>" +
      '<p class="lx-hint">Kept on this device. Export your notes from ⚙ to keep or share them.</p></form>', "lx-settings", "My note");
    var f = s.querySelector("form"), ta = f.querySelector("textarea");
    setTimeout(function () { ta.focus(); }, 50);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = ta.value.trim(), all = myNotes();
      if (!text) return;
      if (it) { all[index] = { at: it.at, quote: it.quote, text: text, t: Date.now() }; }
      else all.push({ at: p.id, quote: quote || norm(p.textContent).trim().split(" ").slice(0, 6).join(" "), text: text, t: Date.now() });
      saveMyNotes(all);
      layerOn = layerOn || {}; layerOn.mynotes = true; save(bookKey + "layers", layerOn);
      closeSheet(); reapplyKind("mynotes").then(relayout); toast("Note saved");
    });
    var del = f.querySelector("[data-del]");
    if (del) del.addEventListener("click", function () {
      var all = myNotes(); all.splice(index, 1); saveMyNotes(all);
      closeSheet(); reapplyKind("mynotes").then(relayout); toast("Note deleted");
    });
  }
  /* ---------- bookmarks: places the reader keeps (on this device; synced when signed in to a store) ----------
     Set from the Share window, listed at the top of the chapter list, marked by a ribbon in the margin.
     Keyed to paragraph, line or picture IDs, so a bookmark survives text size, theme and layout changes. */
  var ICON_BM = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 3h12v18l-6-4.5L6 21z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  function bookmarks() { return load(bookKey + "bookmarks", []); }
  /* A store's optional account backs bookmarks up and syncs them across devices, like My notes. */
  function saveBookmarks(all) {
    save(bookKey + "bookmarks", all); save(bookKey + "bookmarks:t", Date.now());
    markBookmarks();
    var A = window.LiberAccount;
    if (A && A.pushBookmarks && A.signedIn()) A.pushBookmarks(bookDir(), bookSlug(), manifest && manifest.id).catch(function () {});
  }
  function bookmarkAt(id) { var all = bookmarks(); for (var i = 0; i < all.length; i++) if (all[i].file === file && all[i].at === id) return i; return -1; }
  function bmBtn(id) {
    if (hides("bookmarks")) return "";
    var on = bookmarkAt(id) >= 0;
    return '<button data-act="bookmark" aria-pressed="' + on + '">' + ICON_BM + (on ? "Bookmarked" : "Bookmark") + "</button>";
  }
  /* The ribbon goes on the paragraph or picture (a poem line marks its stanza). */
  function bmTarget(b) { return (b && b.closest && b.closest("p[id], figure[id]")) || b; }
  function markBookmarks() {
    section.querySelectorAll(".lx-bm").forEach(function (b) { b.classList.remove("lx-bm"); });
    if (hides("bookmarks")) return;
    bookmarks().forEach(function (b) {
      var e = b.file === file && document.getElementById(b.at);
      if (e && section.contains(e)) bmTarget(e).classList.add("lx-bm");
    });
  }
  function toggleBookmark(block, what) {
    var all = bookmarks(), i = bookmarkAt(block.id);
    if (i >= 0) all.splice(i, 1);
    else {
      var t = isFigure(block) ? figCaption(block) || "Picture" : norm(block.textContent).trim();
      if (t.length > 90) t = t.slice(0, 88).replace(/\s+\S*$/, "") + " …";
      all.push({ at: block.id, file: file, label: chapterLabel() || pageTitle(), text: t, t: Date.now() });
    }
    saveBookmarks(all);
    toast(i >= 0 ? "Bookmark removed" : "Bookmarked. Find it in the chapter list.");
    return i < 0;
  }
  function onBookmark(s, block) {
    var b = s.querySelector('[data-act="bookmark"]');
    if (b) b.addEventListener("click", function () {
      var on = toggleBookmark(block);
      b.setAttribute("aria-pressed", on);
      b.innerHTML = ICON_BM + (on ? "Bookmarked" : "Bookmark");
    });
  }
  function pageTitle() { var h = section.querySelector("h1, h2"); return h ? norm(h.textContent).trim() : document.title; }
  /* At the top of the chapter list: every bookmark in this book, in reading order. */
  function bookmarksBlock() {
    var all = bookmarks();
    if (!all.length || hides("bookmarks")) return "";
    all = all.map(function (b, i) { b.i = i; return b; }).sort(function (a, b) { return a.file < b.file ? -1 : a.file > b.file ? 1 : a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
    return '<div class="lx-kicker">Bookmarks</div><ul class="lx-bmlist">' + all.map(function (b) {
      return '<li><a href="' + esc(b.file + "#" + b.at) + '" data-bm="' + b.i + '"><strong>' + esc(b.label || "") + "</strong>" + esc(b.text || "") + "</a>" +
        '<button type="button" data-bm-del="' + b.i + '" aria-label="Remove bookmark: ' + esc(b.label || "") + '">×</button></li>';
    }).join("") + "</ul>";
  }
  function bookmarkHooks(s, again) {
    s.querySelectorAll("[data-bm]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        var b = bookmarks()[+a.dataset.bm];
        if (!b || b.file !== file) return;   /* another chapter: an ordinary link */
        e.preventDefault(); closeSheet();
        var t = document.getElementById(b.at);
        if (t) { try { history.replaceState(null, "", "#" + b.at); } catch (x) {} goTo(t); }
      });
    });
    s.querySelectorAll("[data-bm-del]").forEach(function (d) {
      d.addEventListener("click", function () {
        var all = bookmarks(); all.splice(+d.dataset.bmDel, 1); saveBookmarks(all);
        toast("Bookmark removed"); again();
      });
    });
  }
  function bookSlug() { return (manifest && manifest.id || "").split(":")[2] || location.pathname.split("/").filter(Boolean).slice(-1)[0] || "book"; }
  function exportMyNotes() {
    var list = myNotes();
    if (!list.length) { toast("No notes in this book yet"); return; }
    var file = { "liber-layer": "0.1", kind: "notes", id: bookSlug() + "-my-notes", book: manifest && manifest.id,
      title: "My notes on " + bookTitle, description: "A reader’s own notes.", by: "A reader’s notes, written by hand.",
      ai: false, mine: true, exported: new Date().toISOString().slice(0, 10),
      items: list.map(function (n) { return { at: n.at, quote: n.quote || undefined, text: n.text }; }) };
    var blob = new Blob([JSON.stringify(file, null, 1)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = bookSlug() + ".notes.json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast("Notes exported");
  }
  /* Import a notes file: your own (merged back into My notes) or someone else's (added as an extension, under their name). */
  function importNotes(done) {
    var inp = document.createElement("input");
    inp.type = "file"; inp.accept = ".json,application/json";
    inp.addEventListener("change", function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      f.text().then(function (txt) {
        var d = JSON.parse(txt);
        if (d.kind !== "notes" || !Array.isArray(d.items)) throw new Error("not notes");
        if (d.book && manifest && manifest.id && d.book !== manifest.id) { toast("Those notes are for another book"); return; }
        var items = d.items.filter(function (it) { return it && typeof it.at === "string" && typeof it.text === "string"; })
          .map(function (it) { return { at: it.at, quote: typeof it.quote === "string" ? it.quote : null, text: it.text.slice(0, 4000) }; });
        if (d.mine) {
          var all = myNotes(), have = {};
          all.forEach(function (n) { have[n.at + "|" + n.text] = 1; });
          items.forEach(function (n) { if (!have[n.at + "|" + n.text]) all.push({ at: n.at, quote: n.quote, text: n.text, t: Date.now() }); });
          saveMyNotes(all); layerOn = layerOn || {}; layerOn.mynotes = true; save(bookKey + "layers", layerOn);
          reapplyKind("mynotes").then(relayout); toast(items.length + " notes added to My notes");
        } else {
          var id = "file-" + Date.now().toString(36), list = installed();
          list.push({ id: id, kind: "notes", title: String(d.title || f.name).slice(0, 80), description: String(d.description || "").slice(0, 200),
            by: String(d.by || "Imported from a file").slice(0, 120), ai: !!d.ai, data: { items: items, ai: !!d.ai, title: String(d.title || f.name).slice(0, 80) } });
          save(bookKey + "ext", list); withExtensions(manifest);
          reapplyKind("notes").then(relayout); toast("Added “" + String(d.title || f.name).slice(0, 40) + "” to Extensions");
        }
        if (done) done();
      }).catch(function () { toast("That file isn’t a Liber notes file"); });
    });
    inp.click();
  }

  /* Non-fiction books ("fiction": false in book.json) get plain labels: places, people and a timeline, not a story,
     characters and spoilers. */
  function nonFiction() { return !!(manifest && manifest.fiction === false); }
  function layerInfo(id) {
    return manifest && (manifest.layers || []).filter(function (l) { return l.id === id; })[0];
  }
  function isOn(id) {
    if (id === "plates") return true;
    if (layerOn && id in layerOn) return layerOn[id];
    var l = layerInfo(id);
    return !!(l && l.on);
  }
  /* A layer's kind says how it is drawn (notes, translation...). A book's own layers use their id;
     extension layers name their kind, so several notes layers can be on at once. */
  function kindOf(id) {
    var l = layerInfo(id);
    return l && l.kind && LAYERS[l.kind] ? l.kind : id;
  }
  function setLayer(id, on) {
    layerOn = layerOn || {};
    layerOn[id] = on;
    var k = kindOf(id);
    if (on && k === "translation") (manifest && manifest.layers || []).forEach(function (l) {
      if (l.id !== id && kindOf(l.id) === "translation") layerOn[l.id] = false;   /* one other edition at a time */
    });
    save(bookKey + "layers", layerOn);
    return reapplyKind(k).then(relayout);
  }
  /* Take a kind off the page, then put back every layer of that kind that is on. */
  function reapplyKind(k) {
    if (!LAYERS[k]) return Promise.resolve();
    var ids = (manifest && manifest.layers || []).filter(function (l) { return usable(l) && kindOf(l.id) === k && isOn(l.id); })
      .map(function (l) { return l.id; });
    return Promise.all(ids.map(getLayer)).then(function (ds) {
      LAYERS[k].remove();
      ds.forEach(function (d, i) { if (d) LAYERS[k].apply(d, ids[i]); });
    });
  }
  function getLayer(id) {
    if (layerData[id]) return Promise.resolve(layerData[id]);
    var l = layerInfo(id);
    if (!l) return Promise.resolve(null);
    if (l.mine) return Promise.resolve(layerData[id] = { items: myNotes(), mine: true });
    if (l.data) { layerData[id] = l.data; l.data.ext = true; l.data.title = l.data.title || l.title; return Promise.resolve(l.data); }
    return fetch(l.file).then(function (r) { return r.json(); }).then(function (d) {
      if (l.ext) { d.ext = true; d.title = d.title || l.title; }
      layerData[id] = d; return d;
    }).catch(function () { return null; });
  }

  /* ---------- extensions: layers made by anyone, listed in the Liber extensions library ----------
     An extension is a layer file (for now: notes or a translation) keyed to one book's paragraph IDs.
     The library is /extensions/index.json on liberfree.org, built from the GitHub repo, where every
     extension arrives as a pull request. Extensions are data, never code: they cannot run scripts. */
  var EXT_KINDS = { notes: true, translation: true };
  var EXT_LIBRARY = "https://liberfree.org/extensions/index.json";
  var EXT_HOW = "https://github.com/liberfree-org/liber/blob/main/EXTENSIONS.md";
  function installed() { return load(bookKey + "ext", []); }
  function withExtensions(m) {
    m.layers = (m.layers || []).filter(function (l) { return !l.ext; }).concat(installed().filter(function (x) {
      return EXT_KINDS[x.kind];
    }).map(function (x) {
      return { id: "ext-" + x.id, kind: x.kind, file: x.file, data: x.data, title: x.title, about: x.description, ai: x.ai,
        by: x.by, lang: x.lang, badge: x.badge, ext: true, on: true };
    }));
    m.layers = m.layers.filter(function (l) { return l.id !== "mynotes"; });
    if (myNotes().length && !hides("notes")) m.layers.push({ id: "mynotes", kind: "mynotes", title: "My notes",
      about: "Your own notes, kept on this device.", ai: false, mine: true, on: true });
    return m;
  }
  function libraryUrl() {
    /* Same site when served from liberfree.org or a preview; the public library otherwise (a downloaded book). */
    return /^https?:/.test(location.protocol) ? "/extensions/index.json" : EXT_LIBRARY;
  }
  /* The library, fetched once per page, narrowed to extensions made for this book. */
  var extLibJob = null;
  function extensionsForBook() {
    if (!extLibJob) extLibJob = fetch(libraryUrl()).then(function (r) { return r.json(); }).then(function (lib) {
      var bookId = manifest && manifest.id;
      return (lib.extensions || []).filter(function (x) { return EXT_KINDS[x.kind] && (x.book === bookId || x.book === "*"); });
    }).catch(function (e) { extLibJob = null; throw e; });
    return extLibJob;
  }
  function extensionRows() {
    var list = installed();
    if (!list.length) return '<p class="lx-hint">None yet. Extensions are layers made by readers and contributors: extra notes, guides, other languages.</p>';
    return list.map(function (x) {
      var id = "ext-" + x.id;
      return '<label class="lx-toggle"><input type="checkbox" data-layer="' + esc(id) + '"' + (isOn(id) ? " checked" : "") +
        "><span><strong>" + esc(x.title) + "</strong><small>" + esc(x.by || "") + (x.ai ? ' · <span class="lx-ai">AI-written</span>' : "") +
        ' · <a href="#" data-ext-remove="' + esc(x.id) + '">Remove</a></small></span></label>';
    }).join("");
  }
  function extensionsSheet() {
    var s = sheet('<div class="lx-kicker">Extensions library</div>' +
      '<p class="lx-hint">Layers made by readers and contributors for this book. They sit on top of the text and never change it.</p>' +
      '<input class="lx-ext-search" type="search" placeholder="Search extensions" aria-label="Search extensions" hidden>' +
      '<div class="lx-ext-list"><p class="lx-hint">Loading the library…</p></div>' +
      '<p class="lx-hint"><a href="' + EXT_HOW + '" target="_blank" rel="noopener">Make your own extension ›</a></p>', "lx-settings lx-ext");
    var listBox = s.querySelector(".lx-ext-list"), all = [];
    function draw() {
      var q = s.querySelector(".lx-ext-search").value.toLowerCase().trim(), have = {};
      installed().forEach(function (x) { have[x.id] = true; });
      var shown = all.filter(function (x) {
        return !q || (x.title + " " + x.description + " " + (x.by || "")).toLowerCase().indexOf(q) >= 0;
      });
      listBox.innerHTML = shown.length ? shown.map(function (x) {
        return '<div class="lx-ext-item"><div><strong>' + esc(x.title) + "</strong><small>" + esc(x.description) + "<br>" +
          esc(x.by || "") + (x.ai ? ' · <span class="lx-ai">AI-written</span>' : "") + "</small></div>" +
          (have[x.id] ? '<button type="button" disabled>Added</button>' : '<button type="button" data-ext-add="' + esc(x.id) + '">Add</button>') + "</div>";
      }).join("") : '<p class="lx-hint">' + (all.length ? "Nothing matches “" + esc(q) + "”." : "No extensions for this book yet. Be the first!") + "</p>";
      listBox.querySelectorAll("[data-ext-add]").forEach(function (b) {
        b.addEventListener("click", function () {
          var x = all.filter(function (e) { return e.id === b.dataset.extAdd; })[0];
          if (!x) return;
          var base = libraryUrl().replace(/index\.json$/, "");
          var list = installed().filter(function (e) { return e.id !== x.id; });
          list.push({ id: x.id, title: x.title, description: x.description, by: x.by, ai: !!x.ai, kind: x.kind,
            lang: x.lang, badge: x.badge, file: new URL(x.file, new URL(base, location.href)).href });
          save(bookKey + "ext", list);
          withExtensions(manifest);
          setLayer("ext-" + x.id, true).then(function () { toast("Added: " + x.title); draw(); });
        });
      });
    }
    s.querySelector(".lx-ext-search").addEventListener("input", draw);
    extensionsForBook().then(function (list) {
      all = list;
      /* A search box only earns its place when there is a list worth searching. */
      s.querySelector(".lx-ext-search").hidden = all.length < 6;
      draw();
    }).catch(function () { listBox.innerHTML = '<p class="lx-hint">The library needs an internet connection.</p>'; });
  }
  /* The layers, the tabs and half of Settings need book.json, so a dropped connection gets two more tries. */
  function fetchManifest(retries) {
    return ask("book.json").then(function (r) {
      if (!r.ok) throw new Error("book.json " + r.status);
      return r.json();
    }).catch(function (e) {
      if (!retries) throw e;
      return new Promise(function (done) { setTimeout(done, 1500); }).then(function () { return fetchManifest(retries - 1); });
    });
  }
  function startLayers() {
    if (!isChapter) return Promise.resolve();
    return fetchManifest(2).then(function (m) {
      manifest = withExtensions(m); setAuthor(m);
      /* Facing-pages books keep their own Two pages setting, on by default: facing pages sit under it. */
      if (m.layout === "facing" && isChapter) { var tp = load(bookKey + "two-pages", true) !== false; if (tp !== twoPages) { twoPages = tp; relayout(); } }
      /* Settings opened before book.json arrived has no Facing pages or Layers rows: draw it again, at the same place. */
      if (openSheet && openSheet.classList.contains("lx-settings")) {
        var top = openSheet.scrollTop;
        closeSheet(); settingsPanel(); openSheet.scrollTop = top;
      }
      var jobs = (m.layers || []).filter(function (l) { return usable(l) && isOn(l.id); }).map(function (l) {
        return getLayer(l.id).then(function (d) { if (d) LAYERS[kindOf(l.id)].apply(d, l.id); });
      });
      /* Colors kept from last time, for a layer this book no longer has. */
      if (regions && !m.layers.some(function (l) { return kindOf(l.id) === "regions" && isOn(l.id); })) removeRegions();
      return Promise.all(jobs).then(notesHint).then(function () {
        if (window.LiberAccount) accountHooks(); else window.addEventListener("liber-account", accountHooks, { once: true });
      });
    }).catch(function () { manifest = manifest || null; });
  }
  /* Notes stay off so the page stays clean; say once, on this device, that they are one tap away. */
  function notesHint() {
    var l = layerInfo("notes");
    if (!l || !usable(l) || isOn("notes") || load("liber:notes-hint", 0) || tabsWanted) return;   /* with tabs, Notes is a tab */
    getLayer("notes").then(function () { if (chapterCount("notes") && !isOn("notes")) showNotesHint(); });
  }
  function showNotesHint() {
    save("liber:notes-hint", 1);
    var h = el("div", "lx-ui lx-toast lx-notes-hint",
      '<span>This book has notes. They’re off, so the page stays clean.</span> ' +
      '<button type="button" data-on>Turn on</button><button type="button" data-no aria-label="Dismiss">×</button>');
    h.setAttribute("role", "status");
    h.style.cssText = "display:flex;align-items:center;gap:0.6rem;width:max-content;max-width:calc(100vw - 2rem);border-radius:1rem;bottom:4.5rem";
    h.querySelectorAll("button").forEach(function (b) {
      b.style.cssText = "font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:1rem;padding:0.2rem 0.7rem;min-height:2rem;cursor:pointer;flex:none";
    });
    var done = function () { h.remove(); };
    h.querySelector("[data-on]").addEventListener("click", function () {
      done(); applyLayers(toggleable().filter(function (id) { return isOn(id) || id === "notes"; }));
    });
    h.querySelector("[data-no]").addEventListener("click", done);
    document.body.appendChild(h);
    setTimeout(done, 12000);
  }

  /* ---------- popups for notes, names and pictures ---------- */
  /* A notes popup is headed by its layer: "Note" for the book's own notes, the layer's title for any other
     notes-kind layer (Gatsby's "Analysis") or an extension. */
  function noteKicker(id, d) {
    if (d && d.ext) return d.title || "Extension";
    var l = id !== "notes" && layerInfo(id);
    return l && l.title || "Note";
  }
  function showNote(span) {
    var id = span.dataset.layer || "notes", d = layerData[id], it = d && d.items[+span.dataset.note];
    if (!it) return;
    span.classList.add("lx-active");
    sheet('<div class="lx-kicker">' + esc(noteKicker(id, d)) + (d.ai ? ' · <span class="lx-ai">AI-written</span>' : "") + "</div>" +
      (it.quote ? '<p class="lx-quote">“' + esc(it.quote) + '”</p>' : "") + "<p>" + esc(it.text) + "</p>", "lx-pop");
  }
  /* Money: 1813 pounds -> today's pounds, 1813 dollars, today's dollars. Two measures, because they differ hugely. */
  function money(n, sym, exact) {
    if (exact) return sym + Number(n.toFixed(2)).toLocaleString("en-GB", { maximumFractionDigits: 2 });
    var a = Math.abs(n), unit = "", v = n;
    if (a >= 1e9) { v = n / 1e9; unit = " billion"; } else if (a >= 1e6) { v = n / 1e6; unit = " million"; }
    var digits = Math.floor(Math.log10(Math.abs(v) || 1)) + 1, keep = Math.max(0, 2 - digits);
    var r = Number(v.toPrecision(2));
    if (!unit && r >= 1000) r = Math.round(r);
    return sym + (unit ? r.toFixed(keep).replace(/\.0$/, "") : r.toLocaleString("en-GB", { maximumFractionDigits: 2 })) + unit;
  }
  function showMoney(span) {
    var d = layerData.money, it = d && d.items[+span.dataset.money];
    if (!it) return;
    var R = d.rates, hi = it.gbp_high, per = it.yearly ? " a year" : "";
    function both(f, sym, exact) { return money(it.gbp * f, sym, exact) + (hi ? "–" + money(hi * f, sym, exact).replace(sym, "") : "") + per; }
    function row(label, val) { return '<tr><th scope="row">' + label + "</th><td>" + val + "</td></tr>"; }
    span.classList.add("lx-active");
    sheet('<div class="lx-kicker">Money' + (d.ai ? ' · <span class="lx-ai">labels AI-written</span>' : "") + "</div>" +
      '<p class="lx-quote">“' + esc(it.quote) + '”</p><p>' + esc(it.label.charAt(0).toUpperCase() + it.label.slice(1)) + ".</p>" +
      '<table class="lx-money-t"><tbody>' +
      row("In " + R.from, both(1, "£", true)) +
      row("Today, by prices", both(R.gbp_prices, "£")) +
      row("Today, by earnings", both(R.gbp_earnings, "£")) +
      row("In " + R.from + " dollars", both(R.usd_per_gbp, "$", true)) +
      row("Today, by prices", both(R.usd_per_gbp * R.usd_prices, "$")) +
      row("Today, by earnings", both(R.usd_per_gbp * R.usd_earnings, "$")) +
      "</tbody></table>" +
      '<p class="lx-hint">' + esc(R.note) + "</p>", "lx-pop");
  }
  function showPerson(span) {
    var d = layerData.people, id = span.dataset.person, person = null;
    (d ? d.items : []).forEach(function (x) { if (x.id === id) person = x; });
    if (!person) return;
    span.classList.add("lx-active");
    sheet('<div class="lx-kicker">Who’s who' + (d.ai ? ' · <span class="lx-ai">AI-written</span>' : "") + "</div>" +
      '<p class="lx-name-title">' + esc(person.name) + "</p><p>" + esc(person.about) + "</p>" +
      '<p><a href="people.html#' + esc(person.id) + '">' + (nonFiction() ? "All people" : "All characters") + ' ›</a></p>', "lx-pop");
  }
  function showWiki(span) {
    var d = layerData[span.dataset.layer || "wiki"], it = d && d.items[+span.dataset.wiki];
    if (!it) return;
    span.classList.add("lx-active");
    /* Every wiki-kind layer is the Glossary to the reader; each entry names its source. */
    var wp = (span.dataset.layer || "wiki") === "wiki", kick = "Glossary";
    sheet('<div class="lx-kicker">' + kick + (d.ai ? ' · <span class="lx-ai">' + (wp ? "AI-written summary" : "AI-written") + "</span>" : "") + "</div>" +
      '<p class="lx-name-title">' + esc(it.name) + "</p><p>" + esc(it.about) + "</p>" +
      '<p class="lx-src">' + glossSource(it) + "</p>" +
      (it.wikipedia ? '<p class="lx-hint">Summary written for this edition, not copied from Wikipedia.</p>' : ""), "lx-pop");
  }
  /* A Glossary entry's source line: Wikipedia with its link (its licence asks for credit), the entry's own source, or Bookstream. */
  function glossSource(it) {
    if (it.wikipedia) return 'Source: <a href="' + esc(it.wikipedia) + '" target="_blank" rel="noopener">Wikipedia ›</a>';
    return "Source: " + esc(it.source || "Bookstream");
  }
  /* "Media on this page": one toolbar button that lights up when the page has pictures
     (later: audio, maps). Layers register items here with the paragraph they belong to. */
  var pageMedia = [], mediaBtn = null;
  function onThisPage(p) {
    if (scrollMode) {
      var r = p.getBoundingClientRect(), mr = main.getBoundingClientRect();
      return (r.width || r.height) && r.bottom > mr.top && r.top < mr.bottom;
    }
    var rects = p.getClientRects(), base = section.getBoundingClientRect().left;
    if (!rects.length) return false;
    var first = Math.floor((rects[0].left - base + 2) / width), last = Math.floor((rects[rects.length - 1].left - base + 2) / width);
    return page >= first && page <= last;
  }
  function currentMedia() { return pageMedia.filter(function (m) { return onThisPage(m.p); }); }
  var ICON_PICTURE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
    '<circle cx="9" cy="10" r="1.7" fill="currentColor"/><path d="M4 17l5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  var ICON_MAP = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14 M15 6v14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
  function updateMedia() {
    if (!mediaBtn) return;
    var items = pageMedia.length ? currentMedia() : [];
    var pics = items.filter(function (m) { return m.kind === "plate"; }).length, map = items.length - pics;
    var n = items.length;
    mediaBtn.classList.toggle("lx-lit", n > 0);
    mediaBtn.disabled = n === 0;
    var icon = !pics && map ? "map" : "picture";
    if (mediaBtn.dataset.icon !== icon) { mediaBtn.innerHTML = icon === "map" ? ICON_MAP : ICON_PICTURE; mediaBtn.dataset.icon = icon; }
    var label = [];
    if (pics) label.push(pics + (pics > 1 ? " pictures" : " picture"));
    if (map) label.push("the map");
    mediaBtn.setAttribute("aria-label", n ? label.join(" and ") + " for this page" : "Nothing to show on this page");
    if (dock) followDock();
    tabDots();
  }
  function showPageMedia() {
    var d = layerData.plates, items = currentMedia();
    var pics = items.filter(function (m) { return m.kind === "plate"; });
    var hasMap = items.length > pics.length && layerData.places;
    if (!items.length) return;
    closeSheet();
    var r = mediaBtn.getBoundingClientRect(), w = Math.min(hasMap ? 380 : 320, innerWidth - 24);
    var box = el("div", "lx-ui lx-mini lx-media-win",
      '<button class="lx-close" aria-label="Close">×</button>' +
      '<div class="lx-kicker">On this page</div>' +
      (hasMap ? '<div class="lx-mini-map"></div><p class="lx-map-now"></p>' +
        '<div class="lx-map-acts"><button class="lx-primary" data-follow>Keep the map open</button><a href="places.html">All places ›</a></div>' : "") +
      pics.map(function (m) {
        var it = d.items[m.i];
        return '<figure><img data-plate="' + m.i + '" src="' + esc(it.thumb) + '" alt="' + esc(capOf(it)) + '">' +
          '<figcaption>' + esc(capOf(it)) + ' <button class="lx-mini-full" data-plate="' + m.i + '">Full size ›</button></figcaption></figure>';
      }).join(""));
    box.style.width = w + "px";
    box.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + "px";
    box.style.top = (r.bottom + 8) + "px";
    box.querySelector(".lx-close").addEventListener("click", closeSheet);
    box.querySelectorAll("[data-plate]").forEach(function (x) { x.addEventListener("click", function () { showPlate(x); }); });
    document.body.appendChild(box);
    openSheet = box;
    modal(box);
    if (hasMap) {
      var f = box.querySelector("[data-follow]");
      f.addEventListener("click", function () { closeSheet(); keepMap(); });
      if (mapStays()) f.remove();
      var here = pagePlaces();
      mapOn(box.querySelector(".lx-mini-map"), true).then(function (m) {
        if (!m) return;
        box._map = m;
        var now = m.sceneAt(here.at), cap = box.querySelector(".lx-map-now");
        if (cap && now) cap.innerHTML = (nonFiction() ? "On the map: <strong>" : "The story is at <strong>") + esc(now.name) + "</strong>" +
          (now.fictional ? " <small>(invented by " + esc(byline().split(" ").pop() || "the author") + ")</small>" : now.region && now.region !== now.name ? ", " + esc(now.region) : "") +
          (here.ids.length ? '. Also on this page: ' + here.ids.map(function (id) {
            var p = placeById(id); return p ? esc(p.name) : ""; }).join(", ") : "") + ".";
        m.update(here.prevAt, [], false).then(function () { setTimeout(function () { m.update(here.at, here.ids); }, 250); });
      });
    }
  }

  /* ---------- the story map ---------- */
  var mapScript = null, dock = null, dockMap = null;
  function loadMapScript() {
    if (!mapScript) mapScript = new Promise(function (ok, fail) {
      if (window.LiberMap) return ok(window.LiberMap);
      var sc = document.createElement("script");
      sc.src = "map/liber-map.js";
      sc.onload = function () { ok(window.LiberMap); };
      sc.onerror = fail;
      document.head.appendChild(sc);
    });
    return mapScript;
  }
  function mapOn(container, compact, extra) {
    return Promise.all([loadMapScript(), getLayer("places")]).then(function (r) {
      if (!r[0] || !r[1]) return null;
      var opts = { data: r[1], compact: compact, chapterOnly: nonFiction() };
      for (var k in extra || {}) opts[k] = extra[k];
      return r[0].create(container, opts);
    }).catch(function () { container.textContent = "The map could not load."; return null; });
  }
  function placeById(id) {
    var d = layerData.places, out = null;
    (d ? d.places : []).forEach(function (p) { if (p.id === id) out = p; });
    return out;
  }
  /* The last paragraph that starts on this page, and the places this page names. */
  function lastBlock() {
    var list = blocks(), last = null;
    var bottom = scrollMode ? main.getBoundingClientRect().bottom : 0;
    for (var i = 0; i < list.length; i++) {
      if (scrollMode ? list[i].getBoundingClientRect().top < bottom : pageOf(list[i]) <= page) last = list[i]; else break;
    }
    return last || currentBlock();
  }
  function pagePlaces() {
    var b = lastBlock(), at = b ? b.id : null, ids = [], prevAt = null;
    currentMedia().forEach(function (m) {
      if (m.kind !== "place") return;
      if (m.it.kind === "mention") ids.push(m.it.place);
      if (m.it.kind === "route") ids = ids.concat(m.it.route);
    });
    var first = currentBlock(), list = blocks();
    for (var i = 0; i < list.length; i++) if (list[i] === first) { prevAt = i ? list[i - 1].id : prevAt; break; }
    return { at: at, ids: ids, prevAt: prevAt || at };
  }
  /* "Keep the map open": a map docked beside the page (wide screens) or under it (phones)
     that flies to wherever the story goes as you turn pages. The page itself never changes.
     With facing pages there is no dock: the map already has the facing page, and a second one beside it would leave
     the text a strip. There, keeping the map open is picking the facing page's Map tab. */
  function mapStays() { return facing ? facing.now === "map" : !!dock; }
  function keepMap() {
    save(bookKey + "follow", true); save(bookKey + "facing-pick", "map");
    if (facing) facingShow("map"); else openDock();
  }
  function letMapGo() {
    save(bookKey + "follow", false);
    if (!facing) return closeDock();
    var other = facing.tabs.filter(function (id) { return id !== "map"; })[0];
    if (other) { save(bookKey + "facing-pick", other); facingShow(other); }
  }
  /* The dock, for a reader who asked for it, unless this screen has facing pages or is about to. */
  function dockIfKept(at) {
    if (isChapter && isOn("places") && layerData.places && load(bookKey + "follow", false) && !facing && !(facingWanted() && facingTabs().length)) openDock(at);
  }
  function openDock(at) {
    if (dock || !isChapter) return;
    dock = el("aside", "lx-ui lx-dock", '<div class="lx-dock-map"></div><div class="lx-dock-bar"><span class="lx-dock-now"></span>' +
      '<a href="places.html">Places</a><button class="lx-dock-close" aria-label="Close the map">×</button></div>');
    dock.querySelector(".lx-dock-close").addEventListener("click", letMapGo);
    var anchor = at || currentBlock();
    document.body.insertBefore(dock, counter);
    root.classList.add("lx-following");
    placeDock();
    layoutAt(anchor);
    var mine = dock;
    mapOn(dock.querySelector(".lx-dock-map"), true).then(function (m) {
      if (dock !== mine) { if (m) m.destroy(); return; }   /* closed while it loaded */
      dockMap = m;
      if (m) { m.resize(); followDock(false); }
    });
  }
  function closeDock() {
    if (!dock) return;
    var anchor = currentBlock();
    clearTimeout(followTimer);
    if (dockMap) dockMap.destroy();
    dock.remove(); dock = null; dockMap = null;
    root.classList.remove("lx-following");
    layoutAt(anchor);
  }
  function placeDock() {
    var nav = document.querySelector(".chapter-nav.top");
    if (dock && nav) root.style.setProperty("--dock-top", nav.getBoundingClientRect().bottom + "px");
    root.style.setProperty("--dock-bottom", (tabsBar ? tabsBar.offsetHeight : 0) + "px");
  }
  var followTimer = null;
  function followDock(animate) {
    if (!dockMap || !ready) return;
    clearTimeout(followTimer);
    followTimer = setTimeout(function () {
      var here = pagePlaces(), now = dockMap.sceneAt(here.at), cap = dock && dock.querySelector(".lx-dock-now");
      if (cap && !now) cap.innerHTML = "";
      if (cap && now) cap.innerHTML = "<strong>" + esc(now.name) + "</strong>" + (now.region && now.region !== now.name ? " · " + esc(now.region) : "");
      dockMap.update(here.at, here.ids, animate);
    }, 150);
  }
  function placesPage() {
    var slot = document.getElementById("story-map");
    if (!slot) return;
    fetch("book.json").then(function (r) { return r.json(); }).then(function (m) {
      manifest = m;
      var place = load(bookKey + "place", null), furthest = load(bookKey + "furthest", 0);
      var at = furthest ? "c" + ("00" + furthest).slice(-3) + "-z" : "c001-h";
      if (place && place.id && place.ch === furthest) at = place.id;
      return mapOn(slot, false, { overview: true }).then(function (map) {
        if (!map) return;
        map.update(at, [], false);
        var reveal = section.querySelector(".lx-reveal");
        if (reveal) reveal.addEventListener("click", function () { map.update(null, [], true); });
        else if (!section.querySelector(".lx-spoiler")) map.update(null, [], false);
        section.querySelectorAll("[data-place]").forEach(function (li) {
          li.addEventListener("click", function (e) { if (!e.target.closest("a")) map.fly(li.dataset.place); });
        });
      });
    });
  }
  /* Lightbox: one picture large, with ‹ › through a set (this page, or the gallery). */
  function showPlate(a, list) {
    var d = layerData.plates, i = +a.dataset.plate;
    if (!d || !d.items[i]) return;
    if (!list) list = plateSet(a);
    closeSheet();
    var box = el("div", "lx-ui lx-light",
      '<button class="lx-close" aria-label="Close">×</button>' +
      '<button class="lx-light-nav prev" aria-label="Previous picture">‹</button>' +
      '<figure class="lx-light-fig"><img alt=""><video class="lx-light-vid" controls playsinline preload="metadata" hidden style="max-width:100%;max-height:calc(100vh - 9.5rem);background:#000;box-shadow:0 18px 50px rgba(0,0,0,.55)"></video><figcaption class="lx-light-cap"></figcaption></figure>' +
      '<button class="lx-light-nav next" aria-label="Next picture">›</button>');
    var img = box.querySelector("img"), vid = box.querySelector("video"), cap = box.querySelector(".lx-light-cap"), pos = Math.max(0, list.indexOf(i));
    function render() {
      var k = list[pos], it = d.items[k];
      box.classList.remove("lx-in");
      img.onload = function () { box.classList.add("lx-in"); };
      vid.pause();
      if (it.video) { img.hidden = true; img.removeAttribute("src"); vid.hidden = false; vid.poster = it.full; vid.src = it.video; vid.setAttribute("aria-label", capOf(it)); box.classList.add("lx-in"); }
      else { vid.hidden = true; vid.removeAttribute("src"); img.hidden = false; img.src = it.full; img.alt = capOf(it); }
      var here = isChapter && it.ch === chapterNo;
      cap.innerHTML = '<span class="lx-light-title">' + esc(capOf(it)) + "</span>" +
        '<small>' + esc(it.credit || d.by || "") + "</small>" +
        '<span class="lx-light-meta">' + (list.length > 1 ? (pos + 1) + " of " + list.length : "") +
        (here ? "" : ' <a href="ch-' + ("00" + it.ch).slice(-3) + ".html#" + esc(it.at) + '">Read this moment ›</a>') + "</span>";
      box.querySelector(".prev").disabled = pos === 0;
      box.querySelector(".next").disabled = pos === list.length - 1;
      if (img.complete || it.video) box.classList.add("lx-in");
    }
    function step(n) { var p = pos + n; if (p < 0 || p >= list.length) return; pos = p; render(); }
    box.querySelector(".prev").addEventListener("click", function (e) { e.stopPropagation(); step(-1); });
    box.querySelector(".next").addEventListener("click", function (e) { e.stopPropagation(); step(1); });
    box.querySelector(".lx-close").addEventListener("click", function () { closeSheet(); });
    box.addEventListener("click", function (e) { if (!e.target.closest("a, button, video")) closeSheet(); });
    var x0 = null;
    box.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    box.addEventListener("touchend", function (e) {
      if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
    });
    box._key = function (e) {
      if (e.key === "ArrowRight") step(1); else if (e.key === "ArrowLeft") step(-1); else if (e.key === "Escape") closeSheet(); else return;
      e.preventDefault(); e.stopPropagation();
    };
    document.addEventListener("keydown", box._key, true);
    box._cleanup = function () { vid.pause(); document.removeEventListener("keydown", box._key, true); };
    document.body.appendChild(box);
    openSheet = box;
    modal(box);
    render();
  }
  function galleryPage() {
    if (!section.querySelector(".gallery")) return;
    fetch("book.json").then(function (r) { return r.json(); }).then(function (m) { manifest = m; return getLayer("plates"); })
      .catch(function () {});
  }
  /* The pictures a lightbox steps through: the gallery's visible ones, or this page's. */
  function plateSet(a) {
    var g = a.closest && a.closest(".gallery");
    if (g) return [].slice.call(g.querySelectorAll(".pic:not(.lx-spoiler) [data-plate]")).map(function (x) { return +x.dataset.plate; });
    var here = currentMedia().filter(function (m) { return m.kind === "plate"; }).map(function (m) { return m.i; });
    return here.length ? here : [+a.dataset.plate];
  }

  /* ---------- share a paragraph or a quote ---------- */
  var bookTitle = (document.title.split(" · ")[1] || document.title);
  var author = "";
  /* The book's byline: book.json "byline" if it has one (a short credit for many hands:
     "Dickens, Gaskell, Wilde and others"), else "A and B", "A, B and C", "A, B and others".
     In an anthology each story can say its own author: see byline(). */
  function setAuthor(m) {
    var names = ((m && m.authors) || []).filter(function (a) { return !a.role || a.role === "author"; })
      .map(function (a) { return a.name; });
    author = m && typeof m.byline === "string" && m.byline ? m.byline : names.length > 3 ? names.slice(0, 2).join(", ") + " and others"
      : names.length > 2 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names.join(" and ");
  }
  /* Who wrote the words on this page. In an anthology a chapter (story, essay, poem) can name its
     own author in book.json ("author": "Charles Dickens", or a list); quote cards, share text and
     the lock screen use it. Anywhere else, the book's byline. */
  function byline() {
    var c = isChapter && manifest && (manifest.chapters || []).filter(function (x) { return x.file === file; })[0];
    var a = c && c.author;
    if (Array.isArray(a)) a = a.length > 2 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a.join(" and ");
    return a || author;
  }
  /* ---------- the book's own structure: parts, volumes, cantos ---------- */
  /* Chapter files are numbered straight through (ch-010.html), but books aren't: A Study in
     Scarlet's tenth file is Part II, Chapter I. Labels follow the book. Parts come from
     book.json "parts" ([{title, from}]), from part pages (no words, titled "Part II",
     "Book the First"...), or from the title page's contents. A chapter's "label" in
     book.json always wins (plays: the publisher's choice). */
  var ROMAN = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  var ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"];
  var ROMANS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  var SHORT = { chapter: "Ch.", part: "Pt.", book: "Bk.", volume: "Vol." };
  var MATTER = /\b(preface|introduction|foreword|dedication|epigraph|prologue|epilogue|afterword|conclusion|advertisement|postscript|appendix|notes?)$/i;
  function toNum(s) {
    if (/^\d+$/.test(s)) return +s;
    var n = 0;
    for (var i = 0; i < s.length; i++) { var v = ROMAN[s[i]], w = ROMAN[s[i + 1]] || 0; if (!v) return null; n += v < w ? -v : v; }
    return n;
  }
  /* "Chapter VII" -> {type: "Chapter", numeral: "VII", n: 7}; "Book the First" -> Book I. */
  function parseTitle(t) {
    t = String(t || "").trim();
    var m = t.match(/^([A-Za-z]+) the ([A-Za-z]+)$/), k = m ? ORDINALS.indexOf(m[2].toLowerCase()) : -1;
    if (k >= 0) return { type: m[1], numeral: ROMANS[k], n: k + 1 };
    m = t.match(/^(Part|Book|Volume) ([A-Za-z]+)$/i); k = m ? ORDINALS.indexOf(m[2].toLowerCase()) : -1;   /* "Book First" (Henry James) */
    if (k >= 0) return { type: m[1], numeral: ROMANS[k], n: k + 1 };
    m = t.match(/^([A-Za-z]+)\.?\s+([IVXLCDM]+|\d+)\.?$/);
    if (m && toNum(m[2])) return { type: m[1], numeral: m[2], n: toNum(m[2]) };
    return null;
  }
  function isPartTitle(t) { var p = parseTitle(t); return !!p && /^(part|book|volume)$/i.test(p.type); }
  var structure = null, structureJob = null;
  function buildStructure(m, tocParts) {
    var list = ((m && m.chapters) || []).filter(function (c) { return /^ch-\d+\.html$/.test(c.file); });
    var entries = list.map(function (c, i) { return { n: i + 1, file: c.file, title: c.title || "", label: c.label, part: -1 }; });
    var parts = [];
    if (m && m.parts && m.parts.length) {
      m.parts.forEach(function (p) {
        /* A listed part that starts on its own page ("Book II") uses that page as its heading. */
        var e = entries[p.from - 1], own = !!e && (e.title === p.title || isPartTitle(e.title));
        if (own) e.isPart = true;
        parts.push({ title: p.title, from: p.from, page: own ? p.from : null });
      });
    } else {
      entries.forEach(function (e, i) {
        /* A part page may carry an epigraph or a short verse (Tristram Shandy's Book III, Tom
           Jones's books): still a part, as long as chapters follow it rather than another part. */
        var next = entries[i + 1], w = list[i].words || 0;
        var sameKind = next && isPartTitle(e.title) && isPartTitle(next.title) && parseTitle(next.title).type.toLowerCase() === parseTitle(e.title).type.toLowerCase();
        if (isPartTitle(e.title) && (w === 0 || (w <= 600 && next && !sameKind))) {
          e.isPart = true; parts.push({ title: e.title, from: e.n, page: e.n });
        }
      });
      if (!parts.length && tocParts) tocParts.forEach(function (p) { parts.push({ title: p.title, from: p.from, page: null }); });
    }
    /* Two levels (Les Misérables: Volume I > Book I): the first part's kind is the outer one. */
    var outerType = parts.length && parseTitle(parts[0].title) ? parseTitle(parts[0].title).type : null, lastOuter = -1;
    var nested = outerType && parts.some(function (p) { var q = parseTitle(p.title); return q && q.type !== outerType; });
    parts.forEach(function (p, k) {
      var to = k + 1 < parts.length ? parts[k + 1].from - 1 : entries.length;
      for (var n = p.from; n <= to; n++) if (entries[n - 1]) entries[n - 1].part = k;
      p.parsed = parseTitle(p.title);
      p.isOuter = !!nested && !!p.parsed && p.parsed.type === outerType;
      if (p.isOuter) lastOuter = k; else if (nested) p.outer = lastOuter;
    });
    var named = !entries.some(function (e) { return parseTitle(e.title); });
    var k = 0;
    entries.forEach(function (e) {
      var p = parseTitle(e.title);
      e.matter = !p && MATTER.test(e.title);
      e.num = p ? p.n : null;
      if (e.isPart) e.short = p ? p.type + " " + p.numeral : e.title;
      else if (p) e.short = (p.type.toLowerCase() === "chapter" ? "Ch." : p.type) + " " + p.numeral;
      else if (e.matter) e.short = e.title.length <= 20 ? e.title : e.title.match(MATTER)[1].replace(/^./, function (c) { return c.toUpperCase(); });
      else if (named) { e.num = ++k; e.short = "Ch. " + k; }
      else e.short = e.title.length <= 16 ? e.title : e.title.slice(0, 14).trim() + "…";
      e.parsed = p;
    });
    /* Numbering that restarts in each part ("Chapter I" twice) needs the part in front, for
       every chapter in a part; a repeated "Preface" gets it only where it repeats. */
    var seen = {}, restarts = false;
    entries.forEach(function (e) { seen[e.short] = (seen[e.short] || 0) + 1; });
    entries.forEach(function (e) { if (e.part >= 0 && e.parsed && !e.isPart && seen[e.short] > 1) restarts = true; });
    entries.forEach(function (e) {
      var part = e.part >= 0 && !e.isPart ? parts[e.part] : null, pp = part && part.parsed;
      if (e.label) { e.short = e.full = e.label; return; }
      var outer = part && part.outer >= 0 ? parts[part.outer] : null;
      e.full = part && e.parsed ? (outer ? outer.title + ", " : "") + part.title + ", " + e.title : e.title;
      var po = e.isPart && parts[e.part].outer >= 0 ? parts[parts[e.part].outer] : null;
      if (po) {
        e.full = po.title + ", " + e.title;
        if (po.parsed && e.parsed) e.short = (SHORT[po.parsed.type.toLowerCase()] || po.parsed.type) + " " + po.parsed.numeral + " · " +
          (SHORT[e.parsed.type.toLowerCase()] || e.parsed.type) + " " + e.parsed.numeral;
      }
      if (part && !e.parsed && seen[e.short] > 1) e.full = part.title + ", " + e.title;
      if (part && e.parsed && restarts) {
        /* Short enough for a phone's toolbar: "Pt. II · 1" (Part II, Chapter I), "Bk. III · 13". */
        e.short = outer && outer.parsed ? (SHORT[outer.parsed.type.toLowerCase()] || outer.parsed.type) + " " + outer.parsed.numeral + " · " + (pp ? pp.n : "") + " · " + e.parsed.n
          : pp ? (SHORT[pp.type.toLowerCase()] || pp.type) + " " + pp.numeral + " · " + e.parsed.n
          : (part.title.length > 8 ? part.title.slice(0, 4) + "." : part.title) + " " + e.parsed.n;   /* "Inferno 4", "Purg. 33" */
      }
    });
    return { entries: entries, parts: parts };
  }
  function tocPartsOf(html) {
    var doc = new DOMParser().parseFromString(html, "text/html"), parts = [], cur = null;
    doc.querySelectorAll(".toc .part h3, .toc .toc-part, .toc a[href]").forEach(function (x) {
      if (x.tagName !== "A") { cur = { title: x.textContent.trim(), from: 0 }; parts.push(cur); return; }
      var m = (x.getAttribute("href") || "").match(/^ch-(\d+)\.html/);
      if (m && cur && !cur.from) cur.from = parseInt(m[1], 10);
    });
    return parts.filter(function (p) { return p.from; });
  }
  /* Resolves to the structure; also fetches the title page's contents when book.json has no parts. */
  function getStructure() {
    if (structureJob) return structureJob;
    var m0 = manifest ? Promise.resolve(manifest) : fetch("book.json").then(function (r) { return r.json(); });
    structureJob = m0.then(function (m) {
      structure = buildStructure(m, null);
      if (structure.parts.length) return structure;
      return fetch("index.html").then(function (r) { return r.text(); }).then(function (html) {
        var tp = tocPartsOf(html);
        if (tp.length) structure = buildStructure(m, tp);
        return structure;
      }).catch(function () { return structure; });
    }).catch(function () { structureJob = null; return null; });
    return structureJob;
  }
  function entryOf(n) { return structure && structure.entries[n - 1] || null; }
  /* Before book.json arrives: read the page's own heading ("Chapter I") for the toolbar. */
  function headingShort() {
    var h = section && section.querySelector(":scope > h1");
    if (!h) return "Ch. " + chapterNo;
    var c = h.cloneNode(true), s = c.querySelector(".sub");
    if (s) s.remove();
    var p = parseTitle(c.textContent.replace(/\s+/g, " "));
    return barLabel(p ? (p.type.toLowerCase() === "chapter" ? "Ch." : p.type) + " " + p.numeral : "Ch. " + chapterNo);
  }
  function chapterLabel() { var e = isChapter && entryOf(chapterNo); return isChapter ? (e ? e.full : "Chapter " + chapterNo) : ""; }
  /* Top bar only: long words like "Introduction" break the toolbar on a phone, so shorten them there.
     The contents, the shelf and "Back to" keep the full names. */
  var BAR = { introduction: "Intro", prologue: "Pro", epilogue: "Epi", preface: "Pref", foreword: "Fwd",
    dedication: "Ded", afterword: "Aftwd", advertisement: "Advt", postscript: "PS", appendix: "App", conclusion: "Concl",
    epigraph: "Epig", acknowledgments: "Ack", acknowledgements: "Ack" };
  function barLabel(t) {
    t = String(t || "");
    /* "Translator’s Introduction" -> "Intro", "Prologue II" -> "Pro II" */
    var m = t.match(/\b(introduction|prologue|epilogue|preface|foreword|dedication|afterword|advertisement|postscript|appendix|conclusion|epigraph|acknowledge?ments)\b\.?(\s+([IVXLCDM]+|\d+|[A-Z])\.?)?\s*$/i);
    if (m) return BAR[m[1].toLowerCase()] + (m[3] ? " " + m[3] : "");
    t = t.replace(/\b([A-Za-z]{11,})\b(…)?/g, function (w, x, e) { return x.slice(0, 7) + (e || "."); });   /* any other very long word */
    return t.length > 16 ? t.slice(0, 14).trim() + "…" : t;
  }
  function narrowBar() { return !!(window.matchMedia && matchMedia("(max-width: 430px)").matches); }
  /* The chapter button's spoken name starts with the words it shows ("Ch. 4"), so voice control
     ("click Ch. 4") works, then gives the full title. */
  function whereLabel(w, full) {
    var shown = w.firstChild.textContent;
    w.setAttribute("aria-label", (full && full !== shown ? shown + ", " + full : shown) + ". Go to another chapter");
  }
  function relabel() {
    var w = document.querySelector(".lx-bar .lx-where"), e = isChapter && entryOf(chapterNo);
    if (!w || !e) return;
    var p = e.parsed, bar = narrowBar() && p && !e.isPart && !e.label && p.type.toLowerCase() === "chapter" ? "Ch. " + p.n : barLabel(e.short);
    w.firstChild.textContent = bar;
    w.style.fontSize = bar.length > 13 ? "0.75rem" : bar.length > 10 ? "0.8rem" : "";
    /* Tight phone: "Ch. 4" becomes "Ch.4" only if the bar would otherwise overflow. */
    var navBar = w.parentNode;
    if (/^Ch\. /.test(bar) && navBar.scrollWidth > navBar.clientWidth + 1) w.firstChild.textContent = bar.replace("Ch. ", "Ch.");
    whereLabel(w, e.full);
  }
  function shareUrl(id, quote) {
    var top = null;
    try { top = inFrame && sessionStorage.getItem("liber:top"); } catch (e) {}
    if (top) return top + "#" + id;   /* preview: the host passes only #name to the book */
    /* A copy kept in the reader app shares links to the book's public home, which anyone can open. */
    var home = load(bookKey + "source", null);
    var u = (home ? home + file : location.origin + location.pathname) + "#" + id;
    return u + textFragment(quote);
  }
  /* Feedback lives in the Share window: one tap, about the passage on screen. */
  var FEEDBACK_BTN = '<button data-act="feedback"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>Send feedback</button>';
  function noteBtn() { return hides("notes") ? "" : '<button data-act="mynote">Note</button>'; }
  function onFeedback(s, block, passage) {
    var b = s.querySelector('[data-act="feedback"]');
    if (!b) return;
    var row = el("div", "lx-fbrow");
    row.appendChild(b);
    row.appendChild(el("small", "", "A typo, a bug or an idea about this passage. No account needed."));
    s.appendChild(row);
    b.addEventListener("click", function () { noteSheet(block, passage); });
  }
  function shareSheet(block, quote) {
    if (!quote && block && block.querySelector("span.line[id]")) return lineSheet(block.querySelector("span.line[id]"));
    if (!quote && block && block.matches && block.matches("span.line[id]")) return lineSheet(block);
    var list = Array.prototype.slice.call(section.querySelectorAll("p[id], figure[id]"));
    var idx = Math.max(0, list.indexOf(block)), hasFigs = list.some(isFigure);
    function render() {
      if (!quote && list[idx].querySelector("span.line[id]")) { closeSheet(); return lineSheet(list[idx].querySelector("span.line[id]")); }
      if (!quote && isFigure(list[idx])) return figureCard();
      var p = list[idx], q = quote || p.textContent, shown = trimQuote(q), url = shareUrl(p.id, quote ? norm(quote).trim() : null);
      var text = "“" + shown + "” — " + byline() + ", " + bookTitle;
      var native = !!navigator.share && !inFrame;
      /* With a system share sheet (phones, Macs): one Share button. Without one (many
         desktop browsers): direct buttons, so no two buttons ever do the same thing. */
      var targets = native ? '<button data-act="link" class="lx-primary">Share…</button>' :
        shareLinks("Excerpt from " + bookTitle, text, url, true);
      var s = sheet(
        '<div class="lx-kicker">Share ' + (quote ? "this quote" : "this paragraph") + "</div>" +
        '<figure class="lx-card"><blockquote>' + esc(shown) + "</blockquote><figcaption>" + esc(byline()) + " · <cite>" +
        esc(bookTitle) + "</cite> · " + esc(chapterLabel()) + "</figcaption></figure>" +
        (quote ? "" : '<div class="lx-step"><button data-step="-1" aria-label="Previous paragraph">‹</button>' +
          "<span>" + (hasFigs ? "" : "Paragraph ") + (idx + 1) + " of " + list.length + '</span><button data-step="1" aria-label="Next paragraph">›</button></div>') +
        '<div class="lx-actions">' + targets + '<button data-act="copy">Copy link</button>' +
        (quote ? '<button data-act="image">' + (native ? "Share picture" : "Save picture") + "</button>" : "") + noteBtn() + (quote ? "" : bmBtn(p.id)) +
        (window.LiberAccount && !hides("quotes") ? '<button data-act="keep">Save to my quotes</button>' : "") + FEEDBACK_BTN + "</div>" + joinLine() +
        (quote ? "" : '<p class="lx-hint">Tip: select a few words to share them as a quote or a picture.</p>') +
        '<input class="lx-url" readonly value="' + esc(url) + '" aria-label="Link to this paragraph">', "lx-share");
      s.querySelectorAll("[data-step]").forEach(function (b) {
        b.addEventListener("click", function () { idx = Math.max(0, Math.min(list.length - 1, idx + +b.dataset.step)); render(); });
      });
      s.querySelector('[data-act="copy"]').addEventListener("click", function () { copy(url, s); });
      var shareBtn = s.querySelector('[data-act="link"]');
      if (shareBtn) shareBtn.addEventListener("click", function () {
        systemShare({ title: "Excerpt from " + bookTitle, text: text, url: url }, function () { copy(url, s); });
      });
      if (quote) s.querySelector('[data-act="image"]').addEventListener("click", function () { shareImage(shown, url); });
      onFeedback(s, p, quote ? norm(quote).trim() : p.textContent);
      onBookmark(s, p);
      var note = s.querySelector('[data-act="mynote"]');
      if (note) note.addEventListener("click", function () { myNoteSheet(p, quote); });
      var keep = s.querySelector('[data-act="keep"]');
      if (keep) keep.addEventListener("click", function () {
        keep.disabled = true;
        window.LiberAccount.saveQuote({ bookId: manifest && manifest.id, slug: bookSlug(), title: bookTitle, author: byline(), at: p.id,
          quote: quote ? norm(quote).trim() : norm(p.textContent).trim(), url: url })
          .then(function (msg) { toast(msg); closeSheet(); })
          .catch(function (e) { keep.disabled = false; toast("Couldn’t save: " + e.message); });
      });
      s.querySelector(".lx-url").addEventListener("focus", function () { this.select(); });
    }
    /* A plate: the card shows the picture; the link opens the book at it. */
    function figureCard() {
      var f = list[idx], img = f.querySelector("img"), cap = figCaption(f), url = shareUrl(f.id, null);
      var text = (cap ? cap + " — " : "") + byline() + ", " + bookTitle;
      var native = !!navigator.share && !inFrame;
      var targets = native ? '<button data-act="link" class="lx-primary">Share…</button>' :
        shareLinks("A picture from " + bookTitle, text, url, false);
      var s = sheet(
        '<div class="lx-kicker">Share this picture</div>' +
        '<figure class="lx-card lx-card-pic"><img src="' + esc(img.getAttribute("src")) + '" alt="' + esc(img.alt) + '">' +
        "<figcaption>" + (cap ? esc(cap) + "<br>" : "") + esc(byline()) + " · <cite>" + esc(bookTitle) + "</cite> · " + esc(chapterLabel()) + "</figcaption></figure>" +
        '<div class="lx-step"><button data-step="-1" aria-label="Previous">‹</button><span>' + (idx + 1) + " of " + list.length +
        '</span><button data-step="1" aria-label="Next">›</button></div>' +
        '<div class="lx-actions">' + targets + '<button data-act="copy">Copy link</button>' +
        '<a download href="' + esc(img.getAttribute("src")) + '">Save picture</a>' + bmBtn(f.id) + FEEDBACK_BTN + "</div>" + joinLine() +
        '<input class="lx-url" readonly value="' + esc(url) + '" aria-label="Link to this picture">', "lx-share");
      s.querySelectorAll("[data-step]").forEach(function (b) {
        b.addEventListener("click", function () { idx = Math.max(0, Math.min(list.length - 1, idx + +b.dataset.step)); render(); });
      });
      s.querySelector('[data-act="copy"]').addEventListener("click", function () { copy(url, s); });
      onFeedback(s, f, cap || "Picture");
      onBookmark(s, f);
      var shareBtn = s.querySelector('[data-act="link"]');
      if (shareBtn) shareBtn.addEventListener("click", function () {
        systemShare({ title: "A picture from " + bookTitle, text: text, url: url }, function () { copy(url, s); });
      });
      s.querySelector(".lx-url").addEventListener("focus", function () { this.select(); });
    }
    render();
  }
  function isFigure(b) { return !!b && b.nodeName === "FIGURE"; }
  function figCaption(f) { var c = f.querySelector("figcaption"); return c ? norm(c.textContent).trim() : ""; }
  /* Tap a plate: it opens full size, ‹ › through the chapter's plates; tap the picture to zoom in, drag to look around. */
  function showFigure(fig) {
    var figs = [].slice.call(section.querySelectorAll("figure[id]")).filter(function (f) { return f.querySelector("img"); });
    var pos = Math.max(0, figs.indexOf(fig));
    closeSheet();
    var box = el("div", "lx-ui lx-light lx-fig-light",
      '<button class="lx-close" aria-label="Close">×</button>' +
      '<button class="lx-light-nav prev" aria-label="Previous picture">‹</button>' +
      '<figure class="lx-light-fig"><div class="lx-zoomwrap"><img alt=""></div><figcaption class="lx-light-cap"></figcaption></figure>' +
      '<button class="lx-light-nav next" aria-label="Next picture">›</button>');
    var img = box.querySelector("img"), cap = box.querySelector(".lx-light-cap"), wrap = box.querySelector(".lx-zoomwrap");
    function render() {
      var f = figs[pos], src = f.querySelector("img");
      box.classList.remove("lx-in", "lx-zoomed");
      img.onload = function () { box.classList.add("lx-in"); };
      img.src = src.getAttribute("src"); img.alt = src.alt;
      cap.innerHTML = '<span class="lx-light-title">' + esc(figCaption(f)) + "</span>" +
        '<span class="lx-light-meta">' + (figs.length > 1 ? (pos + 1) + " of " + figs.length : "") +
        ' <a href="#' + esc(f.id) + '" data-share>Share ›</a></span>';
      cap.querySelector("[data-share]").addEventListener("click", function (e) { e.preventDefault(); var ff = figs[pos]; closeSheet(); shareSheet(ff, null); });
      box.querySelector(".prev").disabled = pos === 0;
      box.querySelector(".next").disabled = pos === figs.length - 1;
      if (img.complete) box.classList.add("lx-in");
    }
    function step(n) { var p = pos + n; if (p < 0 || p >= figs.length) return; pos = p; render(); }
    box.querySelector(".prev").addEventListener("click", function (e) { e.stopPropagation(); step(-1); });
    box.querySelector(".next").addEventListener("click", function (e) { e.stopPropagation(); step(1); });
    box.querySelector(".lx-close").addEventListener("click", function () { closeSheet(); });
    img.addEventListener("click", function (e) {
      e.stopPropagation();
      var zoomed = box.classList.toggle("lx-zoomed");
      if (zoomed) { var r = img.getBoundingClientRect(); wrap.scrollLeft = (e.clientX - r.left) / r.width * wrap.scrollWidth - wrap.clientWidth / 2; }
    });
    box.addEventListener("click", function (e) { if (!e.target.closest("a, button, img")) closeSheet(); });
    var x0 = null;
    box.addEventListener("touchstart", function (e) { x0 = box.classList.contains("lx-zoomed") ? null : e.touches[0].clientX; }, { passive: true });
    box.addEventListener("touchend", function (e) {
      if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
    });
    box._key = function (e) {
      if (e.key === "ArrowRight") step(1); else if (e.key === "ArrowLeft") step(-1); else if (e.key === "Escape") closeSheet(); else return;
      e.preventDefault(); e.stopPropagation();
    };
    document.addEventListener("keydown", box._key, true);
    box._cleanup = function () { document.removeEventListener("keydown", box._key, true); };
    document.body.appendChild(box);
    openSheet = box;
    modal(box);
    render();
  }
  /* Poetry: every line has its own ID, so share one line, or extend to the next few. */
  function lineSheet(first) {
    var lines = Array.prototype.slice.call(section.querySelectorAll("span.line[id]"));
    var idx = Math.max(0, lines.indexOf(first)), n = 1;
    function render() {
      var run = lines.slice(idx, idx + n), shown = run.map(function (l) { return norm(l.textContent).trim(); }).join(" / ");
      var id = run[0].id + (n > 1 ? "~" + run[n - 1].id : ""), url = shareUrl(id, null);
      var text = "“" + shown + "” — " + byline() + ", " + bookTitle;
      var native = !!navigator.share && !inFrame;
      var targets = native ? '<button data-act="link" class="lx-primary">Share…</button>' :
        shareLinks("Excerpt from " + bookTitle, text, url, false);
      var s = sheet(
        '<div class="lx-kicker">Share ' + (n > 1 ? n + " lines" : "this line") + "</div>" +
        '<figure class="lx-card"><blockquote class="lx-lines">' + run.map(function (l) { return esc(norm(l.textContent).trim()); }).join("<br>") +
        "</blockquote><figcaption>" + esc(byline()) + " · <cite>" + esc(bookTitle) + "</cite> · " + esc(chapterLabel()) + "</figcaption></figure>" +
        '<div class="lx-step"><button data-step="-1" aria-label="Previous line">‹</button>' +
        "<span>Line " + (idx + 1) + (n > 1 ? "–" + (idx + n) : "") + " of " + lines.length + '</span><button data-step="1" aria-label="Next line">›</button></div>' +
        '<div class="lx-actions">' + targets + '<button data-act="copy">Copy link</button>' +
        (idx + n < lines.length && n < 12 ? '<button data-more="1">+ Next line</button>' : "") +
        (n > 1 ? '<button data-more="-1">− Last line</button>' : "") + bmBtn(run[0].id) + FEEDBACK_BTN + "</div>" + joinLine() +
        '<input class="lx-url" readonly value="' + esc(url) + '" aria-label="Link to ' + (n > 1 ? "these lines" : "this line") + '">', "lx-share");
      s.querySelectorAll("[data-step]").forEach(function (b) {
        b.addEventListener("click", function () { idx = Math.max(0, Math.min(lines.length - n, idx + +b.dataset.step)); render(); });
      });
      s.querySelectorAll("[data-more]").forEach(function (b) {
        b.addEventListener("click", function () { n = Math.max(1, Math.min(lines.length - idx, n + +b.dataset.more)); render(); });
      });
      onFeedback(s, run[0], shown);
      onBookmark(s, run[0]);
      s.querySelector('[data-act="copy"]').addEventListener("click", function () { copy(url, s); });
      var shareBtn = s.querySelector('[data-act="link"]');
      if (shareBtn) shareBtn.addEventListener("click", function () {
        systemShare({ title: "Excerpt from " + bookTitle, text: text, url: url }, function () { copy(url, s); });
      });
      s.querySelector(".lx-url").addEventListener("focus", function () { this.select(); });
    }
    render();
  }
  function copy(text, s) { copyText(text, s.querySelector(".lx-url"), toast); }
  function shareImage(quote, url) {
    sendPicture(quoteCard(quote, byline() + ", " + bookTitle, chapterLabel(), "LIBER · Free the book · liberfree.org"), "liber-quote.png", "Excerpt from " + bookTitle, url, toast);
  }
  /* Select some words, get a Share quote button. */
  var pill = null;
  document.addEventListener("selectionchange", function () {
    if (!isChapter) return;
    var sel = window.getSelection(), text = String(sel).trim();
    var node = sel.rangeCount ? sel.getRangeAt(0).commonAncestorContainer : null;
    var p = node && (node.nodeType === 1 ? node : node.parentElement).closest("main p[id]");
    if (text.length > 2 && p) {
      if (!pill) {
        pill = el("button", "lx-ui lx-pill", "Share quote");
        pill.addEventListener("mousedown", function (e) { e.preventDefault(); });
        pill.addEventListener("click", function () {
          var s2 = window.getSelection(), t2 = String(s2).trim(), p2 = pill.target, ln = pill.line;
          pill.remove(); pill = null;
          if (s2.removeAllRanges) s2.removeAllRanges();
          if (ln) lineSheet(ln); else shareSheet(p2, t2);
        });
        document.body.appendChild(pill);
      }
      pill.target = p;
      /* Inside a poem, a selection shares its whole line (or lines), linked by line ID. */
      pill.line = (node.nodeType === 1 ? node : node.parentElement).closest("span.line[id]") ||
        (sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement).closest("span.line[id]")) || null;
      pill.textContent = pill.line ? "Share line" : "Share quote";
    } else if (pill) { pill.remove(); pill = null; }
  });

  /* Someone shared this with you. */
  function welcome() {
    var ids = hashIds(), id = ids[0], p = id && document.getElementById(id);
    if (!p) return;
    if (ids[1] && document.getElementById(ids[1])) {
      var all = Array.prototype.slice.call(section.querySelectorAll("span.line[id]"));
      var a = all.indexOf(p), z = all.indexOf(document.getElementById(ids[1]));
      if (a >= 0 && z >= a) all.slice(a, z + 1).forEach(function (l) { l.classList.add("lx-shared-p"); });
      else p.classList.add("lx-shared-p");
    } else if (sharedQuote) {
      var r = findQuote(p, sharedQuote);
      if (r) wrap(p, r[0], r[1], function () { return el("mark", "lx-shared"); });
    } else p.classList.add("lx-shared-p");
    var notesOn = isOn("notes") || !layerInfo("notes");   /* no notes layer: no button */
    var b = el("div", "lx-ui lx-welcome",
      '<p><strong>Shared with you:</strong> a ' + (sharedQuote || p.matches("span.line") ? "line" : isFigure(p) ? "picture" : "passage") + (byline() !== author ? " by " + esc(byline()) + " in <cite>" + esc(bookTitle) + "</cite>" : " from <cite>" + esc(bookTitle) + "</cite> by " + esc(author)) +
      ". It is free to read, here, with no app.</p>" +
      '<div class="lx-actions">' + (notesOn ? "" : '<button data-w="notes" class="lx-primary">Turn on notes</button>') +
      '<button data-w="read">Keep reading</button><a href="index.html">From the beginning</a></div>');
    function back() { layout(); goTo(p); }
    b.querySelector('[data-w="read"]').addEventListener("click", function () { b.remove(); back(); });
    var nb = b.querySelector('[data-w="notes"]');
    if (nb) nb.addEventListener("click", function () {
      setLayer("notes", true).then(function () {
        back();
        b.querySelector(".lx-actions").innerHTML = "";
        b.querySelector("p").innerHTML = "Notes are on. Tap any <span class=\"lx-note\">underlined words</span> for a note. Turn layers on and off with <strong>Aa</strong>.";
        back();
        setTimeout(function () { b.remove(); back(); }, 6000);
      });
    });
    main.parentNode.insertBefore(b, main);
  }

  /* ---------- read to me ---------- */
  /* A human recording (the "audio" layer: per chapter, one or more stretches of audio files, plus
     the second each paragraph starts), streamed from where it lives. A chapter can share a file
     with the next one, or run over two files: "segments" [{src, from, to}] says which part to play. The page highlights the paragraph being read and turns
     itself. Without a recording, or if it can't load, the device's own voice reads instead. */
  var listen = null, listenBtn = null, audioTimes = null;
  var RATES = [1, 1.25, 1.5, 0.75];
  var ICON_PLAY = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>';
  var ICON_PAUSE = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>';
  var ICON_EARS = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 15v-3a8 8 0 0 1 16 0v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    '<rect x="3" y="14" width="4.5" height="6.5" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  /* An anthology can be read by several people from several recordings: the layer lists them in
     "recordings" [{reader, title, page, archive, source, licence}] and a chapter says which with
     "rec" (its index). Without them, the layer's own fields cover every chapter.
     "source" names where the recording comes from ("" for none, say an author reading their own
     book); left out, it is LibriVox when the page or archive is LibriVox's, else none.
     "licence" is shown as written. */
  function recordingInfo(ch, data) {
    var d = data || layerData.audio || {}, r = (ch && d.recordings && d.recordings[ch.rec]) || {};
    function pick(k) { return r[k] != null && r[k] !== "" ? r[k] : d[k]; }
    var source = "source" in r ? r.source : "source" in d ? d.source :
      /librivox/i.test((pick("page") || "") + " " + (pick("archive") || "")) ? "LibriVox" : "";
    var licence = pick("licence") || pick("license") || (pick("rights") === "public-domain" ? "public domain" : "");
    return { reader: pick("reader"), title: pick("title"), page: pick("page"), source: source || "", licence: licence || "", ai: !!pick("ai") };
  }
  function isLibriVox(info) { return /^librivox$/i.test(info.source); }
  function creditHtml() {
    if (!(listen && listen.mode === "audio")) return "Your device’s voice";
    var info = recordingInfo(recording());
    var name = info.page ? '<a href="' + esc(info.page) + '" target="_blank" rel="noopener">' + esc(info.reader) + "</a>" : esc(info.reader);
    if (info.ai) return "AI narration" + (info.source ? " · " + esc(info.source) : "");   /* machine-made voices are always labelled */
    return isLibriVox(info) ? name + " · LibriVox" : "Read by " + name + (info.source ? " · " + esc(info.source) : "");
  }
  /* The small print under the recording in ⚙ > Read to me. */
  function recordingAbout(ch, data) {
    var info = recordingInfo(ch, data);
    if (isLibriVox(info)) return "LibriVox, public domain. Streams from archive.org.";
    var src = ch && ((ch.segments && ch.segments[0] && ch.segments[0].src) || ch.src) || "", m = /^https?:\/\/(?:www\.)?([^\/?#]+)/i.exec(src);
    var bits = [info.source, info.licence].filter(Boolean).join(", ");
    var where = m ? "Streams from " + m[1] + "." : src ? "Comes with the book." : "";
    bits = (bits ? bits + ". " : "") + where;
    return bits.charAt(0).toUpperCase() + bits.slice(1);
  }
  function recording() {
    var d = layerData.audio;
    return d && d.chapters && d.chapters[file] && audioTimes && load("liber:voice", "recording") !== "device" ? d.chapters[file] : null;
  }
  /* A book can have more than one human reading, say Homer in English and in Greek. The audio layer is the first
     reader; it lists the others in "voices" [{id, label, lang, file}], each file in the same shape as the layer.
     The pick is kept for the book. A reader who did only some chapters: the first one reads the rest. */
  var firstVoice = null, voices = [];
  function pickedVoice() {
    var id = load(bookKey + "voice", "");
    return voices.filter(function (v) { return v.id === id; })[0] || null;
  }
  function hasChapter(d, chapter) { return !!(d && d.chapters && d.chapters[chapter]); }
  function voiceFor(chapter) {
    var v = pickedVoice();
    return v && hasChapter(v.data, chapter) ? v.data : firstVoice;
  }
  function getJson(url) { return fetch(url).then(function (r) { if (!r.ok) throw r.status; return r.json(); }); }
  function loadVoice(v) {
    if (!v || v.data) return Promise.resolve();
    return getJson(v.file).then(function (d) { v.data = d; }, function () {});
  }
  function loadTimes(d, chapter) {
    var ch = hasChapter(d, chapter) ? d.chapters[chapter] : null;
    if (!ch || ch.times) return Promise.resolve();
    return getJson(ch.file).then(function (t) { ch.times = t; }, function () {});
  }
  /* Make the picked reader the one that plays, with the timings of the chapter on the page. */
  function useVoice(d) {
    if (d) layerData.audio = d;
    var ch = hasChapter(d, file) ? d.chapters[file] : null;
    audioTimes = null;
    if (!ch || !ch.times) return;
    audioTimes = ch.times.items.map(function (it) { return { el: document.getElementById(it.at), t: it.t }; })
      .filter(function (it) { return it.el; });
    audioTimes.end = ch.times.end || ch.duration;
    if (!audioTimes.length) audioTimes = null;
  }
  /* Every reader's files for this chapter, fetched when Settings opens: a pick can then start the sound within the
     tap itself, as iPhones insist. */
  function readyVoices() {
    if (!voices.length) return Promise.resolve();
    return Promise.all([loadTimes(firstVoice, file)].concat(voices.map(function (v) {
      return loadVoice(v).then(function () { return loadTimes(v.data, file); });
    })));
  }
  function readingNow() {
    if (!listen || listen.idx < 0) return null;
    return listen.mode === "audio" ? audioTimes[listen.idx].el : blocks()[listen.idx];
  }
  /* A new pick in Settings: whoever was reading stops, and the new voice goes on from the same paragraph. */
  function switchVoice(value) {
    save("liber:voice", value === "device" ? "device" : "recording");
    if (value !== "device" && firstVoice) save(bookKey + "voice", value.indexOf("voice:") === 0 ? value.slice(6) : "");
    var goOn = !!listen, at = readingNow(), picked = pickedVoice();
    if (goOn) { stopListening(); closeSheet(); }
    ahead = null;   /* the next chapter was fetched for the voice before */
    if (!firstVoice) { if (goOn) startListening(at); return; }
    function go() {
      if (pickedVoice() !== picked) return;   /* changed again meanwhile */
      if (listen) { goOn = true; at = readingNow(); stopListening(); }
      useVoice(voiceFor(file));
      if (goOn) startListening(at);
    }
    var d = voiceFor(file);
    if ((!picked || picked.data) && (!hasChapter(d, file) || d.chapters[file].times)) go();
    else loadVoice(picked).then(function () { return loadTimes(voiceFor(file), file); }).then(go);
  }
  /* The choices in ⚙ > Read to me. */
  function voiceAbout(v) {
    if (!v.data) return "";
    if (hasChapter(v.data, file)) return recordingAbout(v.data.chapters[file], v.data);
    var info = recordingInfo(null, v.data);
    return [info.source, info.licence].filter(Boolean).concat("").join(". ") + "Not in this chapter, so " +
      (hasChapter(firstVoice, file) ? recordingInfo(firstVoice.chapters[file], firstVoice).reader : "your device") + " reads it.";
  }
  function voiceRows() {
    var device = load("liber:voice", "recording") === "device", picked = pickedVoice();
    var d = firstVoice || layerData.audio, ch = d && d.chapters && d.chapters[file];
    function row(value, on, name, about) {
      return '<label><input type="radio" name="lx-voice" value="' + esc(value) + '"' + (on ? " checked" : "") + "><span><strong>" + esc(name) +
        "</strong><small>" + esc(about) + "</small></span></label>";
    }
    return row("recording", !device && !picked, (d && recordingInfo(ch, d).reader) || "Human recording", recordingAbout(ch, d)) +
      voices.map(function (v) { return row("voice:" + v.id, !device && picked === v, v.label || v.id, voiceAbout(v)); }).join("") +
      row("device", device, "Your device’s voice", "Works offline. Sounds like your phone.");
  }
  function voiceHooks(s) {
    var radios = s.querySelectorAll('[name="lx-voice"]');
    radios.forEach(function (r) { r.addEventListener("change", function () { switchVoice(r.value); }); });
    if (radios.length) readyVoices().then(function () {
      voices.forEach(function (v) {
        radios.forEach(function (r) {
          if (r.value === "voice:" + v.id) r.parentNode.querySelector("small").textContent = voiceAbout(v) || "Can’t be reached just now.";
        });
      });
    });
  }
  /* Fetch the small timing files ahead, so a tap can start the sound at once (iPhones insist). */
  function prefetchAudio() {
    if (!isChapter || !layerInfo("audio")) return;
    getLayer("audio").then(function (d) {
      if (!d) return;
      firstVoice = d; voices = d.voices || [];
      return loadVoice(pickedVoice()).then(function () { return loadTimes(voiceFor(file), file); })
        .then(function () { useVoice(voiceFor(file)); });
    }).catch(function () {}).then(function () {
      if (listenBtn) listenBtn.hidden = !recording() && !canSpeak();
      var cont = null;
      try { cont = sessionStorage.getItem("liber:listen"); sessionStorage.removeItem("liber:listen"); } catch (e) {}
      if (cont) startListening(blocks()[0], true);
    });
  }
  /* The end of this segment: go on to the next one, or to the next chapter. */
  function segmentEnd() {
    if (!listen || listen.ending) return;
    if (listen.tape.nextPart()) { play(); return; }
    listen.ending = true;
    nextChapter();
  }
  function readingIndex(block) {
    var list = listen.mode === "audio" ? audioTimes.map(function (x) { return x.el; }) : [].slice.call(blocks());
    var i = list.indexOf(block);
    /* No time for this paragraph in the recording: start from the last one before it that has one. */
    if (i < 0 && block) list.forEach(function (x, k) { if (x.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING) i = k; });
    return i < 0 ? 0 : i;
  }
  function startListening(from, continuing) {
    if (listen) return togglePlay();
    var rec = recording();
    listen = { mode: rec ? "audio" : "voice", idx: -1, rate: load("liber:rate", 1), playing: false, moved: false };
    playerBar();
    var i = readingIndex(from || currentBlock());
    if (listen.mode === "audio") {
      listen.tape = makeTape(rec, listen.rate);
      var a = listen.audio = listen.tape.audio;
      var t0 = i === 0 && page === 0 ? 0 : Math.max(0, audioTimes[i].t - 0.3);
      a.addEventListener("timeupdate", audioTick);
      a.addEventListener("play", function () { setPlaying(true); });
      a.addEventListener("pause", function () { if (!a.ended) setPlaying(false); });
      a.addEventListener("ended", segmentEnd);
      listen.tape.seek(t0);
      a.addEventListener("error", function () {
        if (!listen || listen.audio !== a) return;
        var at = listen.idx >= 0 ? audioTimes[listen.idx].el : from;
        stopListening();
        if (canSpeak()) { save("liber:voice", "device"); toast("The recording couldn’t load, so your device will read."); startListening(at); save("liber:voice", "recording"); }
        else toast("The recording couldn’t load just now.");
      });
      setReading(i, 0);
      play();
      if (continuing) setTimeout(function () { if (listen && !listen.playing) toast("Tap ▶ to keep listening"); }, 900);
    } else {
      listen.idx = i;
      if (continuing) { setReading(i, 0); setPlaying(false); toast("Tap ▶ to keep listening"); }
      else speakFrom(i);
    }
    mediaSession();
    setTimeout(fetchAhead, 3000);
  }
  function play() {
    if (!listen) return;
    if (listen.mode === "audio") {
      var p = listen.audio.play();
      if (p && p.catch) p.catch(function () { setPlaying(false); });
    } else speakFrom(listen.idx < 0 ? 0 : listen.idx);
  }
  function pause() {
    if (!listen) return;
    if (listen.mode === "audio") listen.audio.pause();
    else { listen.gen++; speechSynthesis.cancel(); setPlaying(false); }
  }
  function togglePlay() {
    if (!listen) return;
    if (listen.playing) return pause();
    /* Paged away while paused? Start from the page in front of the reader. */
    if (listen.moved) {
      var b = currentBlock(), cur = listen.idx >= 0 && (listen.mode === "audio" ? audioTimes[listen.idx].el : blocks()[listen.idx]);
      if (b && cur && !onThisPage(cur)) { listen.moved = false; return jumpTo(readingIndex(b), true); }
    }
    play();
  }
  function jumpTo(i, andPlay) {
    if (!listen) return;
    var max = (listen.mode === "audio" ? audioTimes.length : blocks().length) - 1;
    i = Math.max(0, Math.min(max, i));
    if (listen.mode === "audio") {
      listen.tape.seek(audioTimes[i].t);
      setReading(i, 0);
      if (andPlay) play();
    } else if (listen.playing || andPlay) speakFrom(i);
    else { listen.idx = i; setReading(i, 0); }
  }
  function listenFrom(p) {
    var i = listen.mode === "audio" ? audioTimes.map(function (x) { return x.el; }).indexOf(p) : [].slice.call(blocks()).indexOf(p);
    if (i < 0) return;
    listen.moved = false;
    jumpTo(i, true);
    p.classList.remove("lx-jump"); void p.offsetWidth; p.classList.add("lx-jump");
  }
  function stopListening() {
    if (!listen) return;
    if (listen.audio) { listen.audio.pause(); listen.audio.removeAttribute("src"); listen.audio.load(); }
    if (listen.mode === "voice") { listen.gen++; speechSynthesis.cancel(); }
    section.querySelectorAll(".lx-reading").forEach(function (x) { x.classList.remove("lx-reading"); });
    var bar = document.querySelector(".lx-player");
    if (bar) bar.remove();
    root.classList.remove("lx-listening");
    if (listenBtn) listenBtn.classList.remove("lx-lit");
    listen = null;
    relayout();
  }
  function setPlaying(on) {
    if (!listen) return;
    listen.playing = on;
    if (on) stopMusic(1200);   /* the narration always wins */
    var b = document.querySelector(".lx-player .lx-pp");
    if (b) { b.innerHTML = on ? ICON_PAUSE : ICON_PLAY; b.setAttribute("aria-label", on ? "Pause" : "Play"); }
    if (listenBtn) listenBtn.classList.toggle("lx-lit", on);
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = on ? "playing" : "paused";
  }
  /* Highlight the paragraph and keep it on screen. frac = how far through it the voice is,
     so a paragraph that runs over a page turns the page when the voice gets to the words on the next one. */
  function setReading(i, frac) {
    var list = listen.mode === "audio" ? audioTimes.map(function (x) { return x.el; }) : blocks();
    var p = list[i];
    if (!p) return;
    if (i !== listen.idx) {
      section.querySelectorAll(".lx-reading").forEach(function (x) { x.classList.remove("lx-reading"); });
      if (p.tagName === "P") p.classList.add("lx-reading");
      listen.idx = i;
      listen.moved = false;
    }
    if (listen.moved) return;
    if (scrollMode) {
      /* Keep the words being read on screen, a quarter of the way down. */
      var r = p.getBoundingClientRect(), mr = main.getBoundingClientRect(), y = r.top + (frac || 0) * r.height;
      if (y < mr.top + 16 || y > mr.bottom - 48) main.scrollTop += y - mr.top - main.clientHeight / 4;
      return;
    }
    var target = pageAt(p, frac || 0);
    if (target !== page) { listen.turning = true; show(target); listen.turning = false; }
  }
  /* The page that holds the word the voice has reached: the letter frac of the way through the paragraph's text.
     (The paragraph's own boxes can't tell: there is one per column, all equally wide however few lines they hold.) */
  function pageAt(p, frac) {
    if (p.getClientRects().length < 2) return pageOf(p);
    var walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), nodes = [], total = 0, n, r = document.createRange();
    while ((n = walk.nextNode())) {
      r.selectNodeContents(n);
      if (r.getClientRects().length) { nodes.push(n); total += n.length; }   /* not what is hidden */
    }
    var at = Math.min(total - 1, Math.floor(frac * total)), base = section.getBoundingClientRect().left, k = 0;
    while (k < nodes.length - 1 && at >= nodes[k].length) at -= nodes[k++].length;
    for (; k >= 0 && k < nodes.length; at = k ? nodes[k - 1].length - 1 : -1, k--) {
      for (; at >= 0; at--) {   /* a space at a line's end has no box: use the letter before it, in the words before if need be */
        r.setStart(nodes[k], at); r.setEnd(nodes[k], at + 1);
        var box = r.getClientRects()[0];
        if (box && box.width) return Math.max(0, Math.floor((box.left - base + 2) / width));
      }
    }
    return pageOf(p);
  }
  function audioTick() {
    if (!listen || listen.mode !== "audio") return;
    if (listen.tape.seekTo) return;
    if (listen.tape.partOver()) return segmentEnd();
    var t = listen.tape.now() + 0.15, i = timeIndex(audioTimes, t);
    /* A journal keeper the reader has set aside: skip his entries in the recording too. */
    if (!audioTimes[i].el.getClientRects().length) {
      var j = i + 1;
      while (j < audioTimes.length && !audioTimes[j].el.getClientRects().length) j++;
      if (j < audioTimes.length) listen.tape.seek(audioTimes[j].t); else segmentEnd();
      return;
    }
    setReading(i, timeWithin(audioTimes, i, t));
  }
  function speakFrom(i) {
    var list = blocks(), p = list[i];
    while (p && !p.getClientRects().length) p = list[++i];   /* skip what is set aside (another journal keeper's entries) */
    listen.gen = (listen.gen || 0) + 1;
    var gen = listen.gen;
    speechSynthesis.cancel();
    if (!p) return nextChapter();
    setReading(i, 0); setPlaying(true);
    speakText(p.textContent, {
      lang: (manifest && manifest.language) || "en-GB",
      rate: function () { return listen.rate; },
      alive: function () { return !!listen && gen === listen.gen; },
      progress: function (f) { setReading(i, f); },
      done: function () { speakFrom(i + 1); },
      fail: function () { setPlaying(false); }
    });
  }
  /* Listening carries on into the next chapter without leaving the page: the next chapter is
     fetched ahead, swapped in when this one ends, and the same audio element plays on. A new page
     would drop the sound, and iPhones won't start sound on a page the reader hasn't tapped. */
  var ahead = null, softNav = false;
  function nextHref() {
    var href = next && next.getAttribute("href");
    return href && /^ch-\d+\.html$/.test(href) ? href : null;
  }
  function fetchAhead() {
    var href = nextHref();
    if (!href || !listen) return Promise.resolve(null);
    if (ahead && ahead.href === href) return ahead.job;
    var a = ahead = { href: href };
    a.job = fetch(href).then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (html) {
      a.doc = new DOMParser().parseFromString(html, "text/html");
      a.voice = voiceFor(href);
      return loadTimes(a.voice, href);
    }).then(function () { a.ready = true; return a; }, function () { if (ahead === a) ahead = null; return null; });
    return a.job;
  }
  function swapIn(a) {
    var doc = a.doc, ns = doc && doc.querySelector("main .chapter, main .flow"), m = /^ch-(\d+)\.html$/.exec(a.href);
    if (!ns || !m) return false;
    closeSheet();
    if (pill) { pill.remove(); pill = null; }
    pageMedia = []; swapped = null; root.classList.remove("lx-translated");
    section.innerHTML = ns.innerHTML;
    section.className = ns.className;
    if (ns.id) section.id = ns.id; else section.removeAttribute("id");
    file = a.href; chapterNo = parseInt(m[1], 10);
    document.title = doc.title;
    function link(rel, mine) {
      var l = doc.querySelector('link[rel="' + rel + '"]');
      if (!l) { if (mine) mine.remove(); return null; }
      if (!mine) { mine = document.createElement("link"); mine.rel = rel; document.head.appendChild(mine); }
      mine.setAttribute("href", l.getAttribute("href"));
      return mine;
    }
    next = link("next", next); prev = link("prev", prev);
    var nb = doc.querySelector(".chapter-nav.bottom");
    if (nb) document.querySelectorAll(".chapter-nav.bottom, .lx-end-nav").forEach(function (n) { n.innerHTML = nb.innerHTML; });
    pageLinks(document.querySelectorAll(".chapter-nav.bottom a[rel]"));
    if (chapterNo > load(bookKey + "furthest", 0)) save(bookKey + "furthest", chapterNo);
    try { history.pushState({ liber: file }, "", file); softNav = true; } catch (e) {}
    chapterHeading();
    (manifest && manifest.layers || []).forEach(function (l) {
      if (usable(l) && isOn(l.id) && layerData[l.id]) LAYERS[kindOf(l.id)].apply(layerData[l.id], l.id);
    });
    relabel();
    var w = document.querySelector(".lx-bar .lx-where");
    if (w && !(structure && entryOf(chapterNo))) { w.firstChild.textContent = headingShort(); whereLabel(w, ""); }
    useVoice(a.voice);
    layout();
    if (tabsBar) { if (!section.id) section.id = "lx-text"; tabsBar.querySelectorAll('[aria-controls]:not([aria-controls="lx-tabpanel"])').forEach(function (b) { b.setAttribute("aria-controls", section.id); }); tabEmpties(); }
    if (scrollMode) main.scrollTop = 0;
    listen.turning = true; show(0); listen.turning = false;
    remember();
    return true;
  }
  /* The new chapter is on the page: read it from the top, with the same voice. */
  function carryOn() {
    var rec = recording();
    listen.idx = -1; listen.moved = false; listen.ending = false;
    if (listen.mode === "audio" && rec) {
      listen.tape.carryOn(rec);
      setReading(0, 0);
      play();
    } else if (listen.mode === "voice") speakFrom(0);
    else {
      /* No recording for this chapter: the device reads it. Leave a breath after the recording and say so,
         so the change of voice isn't a jolt. */
      var at = blocks()[0], mine = listen;
      if (listen.audio) listen.audio.pause();
      setPlaying(false);
      toast("No recording for this part, so your device will read it.");
      setTimeout(function () { if (listen === mine) { stopListening(); startListening(at); } }, 1800);
      return;
    }
    var cr = document.querySelector(".lx-player .lx-credit");
    if (cr) cr.innerHTML = creditHtml();   /* an anthology's next story can have another reader */
    mediaSession();
    setTimeout(fetchAhead, 3000);
  }
  function nextChapter() {
    var href = nextHref();
    if (!href) { stopListening(); toast("The end."); return; }
    function onward(a) {
      if (!listen) return;
      if (a && a.href === href && swapIn(a)) return carryOn();
      try { sessionStorage.setItem("liber:listen", "1"); } catch (e) {}   /* couldn't fetch it: open the page instead */
      location.href = href;
    }
    if (ahead && ahead.ready && ahead.href === href) onward(ahead);
    else fetchAhead().then(onward);
  }
  function cycleRate(b) {
    listen.rate = RATES[(RATES.indexOf(listen.rate) + 1) % RATES.length] || 1;
    save("liber:rate", listen.rate);
    b.textContent = listen.rate + "×";
    if (listen.audio) listen.tape.setRate(listen.rate);
    else if (listen.playing) speakFrom(listen.idx);
  }
  function playerBar() {
    var credit = creditHtml();
    var bar = el("div", "lx-ui lx-player",
      '<button class="lx-pb" data-p="-1" aria-label="Previous paragraph"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z" fill="currentColor"/></svg></button>' +
      '<button class="lx-pp" aria-label="Play">' + ICON_PLAY + "</button>" +
      '<button class="lx-pb" data-p="1" aria-label="Next paragraph"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z" fill="currentColor"/></svg></button>' +
      '<button class="lx-rate" aria-label="Reading speed">' + listen.rate + "×</button>" +
      '<span class="lx-credit">' + credit + "</span>" +
      '<button class="lx-pclose" aria-label="Stop reading">×</button>');
    bar.querySelector(".lx-pp").addEventListener("click", togglePlay);
    bar.querySelectorAll("[data-p]").forEach(function (b) {
      b.addEventListener("click", function () { listen.moved = false; jumpTo(listen.idx + +b.dataset.p, listen.playing); });
    });
    bar.querySelector(".lx-rate").addEventListener("click", function () { cycleRate(this); });
    bar.querySelector(".lx-pclose").addEventListener("click", stopListening);
    counter.parentNode.insertBefore(bar, counter);
    root.classList.add("lx-listening");
    relayout();
  }
  function mediaSession() {
    if (!("mediaSession" in navigator) || typeof MediaMetadata !== "function") return;
    var d = layerData.audio, info = recordingInfo(recording());
    navigator.mediaSession.metadata = new MediaMetadata({
      title: chapterLabel(), album: bookTitle,
      artist: byline() + (listen.mode === "audio" && d ? (info.ai ? " · AI narration" : " · read by " + info.reader) : "")
    });
    [["play", play], ["pause", pause],
     ["previoustrack", function () { jumpTo(listen.idx - 1, listen.playing); }],
     ["nexttrack", function () { jumpTo(listen.idx + 1, listen.playing); }]].forEach(function (h) {
      try { navigator.mediaSession.setActionHandler(h[0], h[1]); } catch (e) {}
    });
  }

  /* ---------- toolbar and settings panel ---------- */
  /* ---------- layer controls: the list in Settings ---------- */
  var LAYER_NAMES = { plates: "Pictures", notes: "Notes", money: "Money", people: "Who’s who", places: "Map", wiki: "Glossary", mynotes: "My notes", regions: "Page color" };
  function usable(l) {
    var k = l.kind && LAYERS[l.kind] ? l.kind : l.id;
    return !!LAYERS[k] && (!LAYERS[k].only || LAYERS[k].only(l));
  }
  function toggleable() {
    return manifest ? (manifest.layers || []).filter(usable).map(function (l) { return l.id; }) : [];
  }
  /* How many of a layer's items sit in this chapter (for the chips and the toast). */
  function chapterCount(id) {
    var d = layerData[id], pre = "c" + ("00" + chapterNo).slice(-3) + "-";
    if (!d || !d.items) return null;
    if (id === "people") {
      var seen = {};
      section.querySelectorAll(".lx-name").forEach(function (x) { seen[x.dataset.person] = 1; });
      return Object.keys(seen).length || null;
    }
    if (kindOf(id) === "wiki") return section.querySelectorAll(".lx-wiki").length || null;
    if (id === "mynotes") return section.querySelectorAll(".lx-mynote").length || null;
    return d.items.filter(function (it) { return (it.at || "").indexOf(pre) === 0; }).length;
  }
  /* Turn several layers on or off at once, then make the change visible. */
  function applyLayers(want, label) {
    var ids = toggleable(), jobs = [], turnedOn = [];
    ids.forEach(function (id) {
      var on = want.indexOf(id) >= 0;
      if (on !== isOn(id)) { jobs.push(setLayer(id, on)); if (on) turnedOn.push(id); }
    });
    return Promise.all(jobs).then(function () {
      if (!turnedOn.length) { if (label) toast(label); return; }
      document.documentElement.classList.remove("lx-flash");
      void document.documentElement.offsetWidth;
      document.documentElement.classList.add("lx-flash");
      setTimeout(function () { document.documentElement.classList.remove("lx-flash"); }, 1600);
      var bits = turnedOn.map(function (id) {
        var n = chapterCount(id), name = LAYER_NAMES[id] || id;
        if (id === "plates") return n ? n + (n > 1 ? " pictures" : " picture") : "pictures";
        if (id === "places") return "the story map";
        if (kindOf(id) === "regions") return "page color";
        if (kindOf(id) === "translation") return (layerInfo(id) || {}).title || "the original";
        if (id === "people") return n ? n + (n > 1 ? " people" : " person") : "who’s who";
        if (id === "mynotes") return n ? n + (n > 1 ? " of your notes" : " of your notes") : "your notes";
        if (kindOf(id) === "wiki") return n ? n + (n > 1 ? " glossary words" : " glossary word") : "no glossary words";
        if (kindOf(id) === "music") return n ? n + (n > 1 ? " tunes" : " tune") : "music";
        if (kindOf(id) === "sound") return n ? n + (n > 1 ? " sounds" : " sound") : "no sounds";
        if (id === "money") return n ? n + (n > 1 ? " sums of money" : " sum of money") : "no sums of money";
        return n ? n + " " + (n > 1 ? name.toLowerCase() : name.toLowerCase().replace(/s$/, "")) : name.toLowerCase();
      });
      toast((label ? label + ": " : "") + bits.join(", ") + (isChapter ? " in this chapter" : ""));
      if (turnedOn.indexOf("plates") >= 0 || turnedOn.indexOf("places") >= 0) {
        if (mediaBtn) { mediaBtn.classList.remove("lx-pulse"); void mediaBtn.offsetWidth; mediaBtn.classList.add("lx-pulse"); }
      }
    });
  }
  /* A store can keep some features for its members: LiberAccount.membersOnly lists them ("notes", "bookmarks", "quotes",
     "shelf", "bookplate"). While nobody is signed in the reader leaves those out: buttons, panels and saved marks. What is
     saved on the device stays there, untouched. No account, or no list: nothing is left out. */
  function hides(feature) {
    var A = window.LiberAccount;
    return !!(A && Array.isArray(A.membersOnly) && A.membersOnly.indexOf(feature) >= 0 && !A.signedIn());
  }
  function joinUrl() { return window.LiberAccount.accountUrl + "?then=" + encodeURIComponent(location.pathname); }
  function joinLine() { return hides("notes") ? '<p class="lx-hint lx-join"><a href="' + esc(joinUrl()) + '">Join free to keep notes ›</a></p>' : ""; }
  /* The store's account script can arrive after the page is drawn, and a reader can sign in or out: bring the page in line. */
  var leftOut = "";
  function membersChanged() {
    var now = ["notes", "bookmarks", "quotes", "shelf", "bookplate"].filter(hides).join();
    if (now === leftOut) return;
    leftOut = now;
    root.classList.toggle("lx-no-shelf", hides("shelf"));
    markBookmarks(); bookplate(); syncLayerTabs();
    if (manifest) { withExtensions(manifest); reapplyKind("mynotes").then(relayout); }
  }
  /* Members: only when a store offers an account (window.LiberAccount). The store says what each tier includes. */
  function membersBlock() {
    var A = window.LiberAccount;
    if (!A) return "";
    var tiers = (A.tiers || []).map(function (t) {
      return '<p class="lx-hint"><strong>' + esc(t.name) + "</strong> · " + esc(t.price || "") + "<br>" + (t.items || []).map(esc).join(" · ") + "</p>";
    }).join("");
    return '<div class="lx-kicker">Membership</div>' +
      (A.signedIn() ? '<p class="lx-hint">Signed in to ' + esc(A.name) + (A.email() ? " as " + esc(A.email()) : "") + ".</p>" : "") + tiers +
      '<div class="lx-extras">' + (A.signedIn() ? '<a href="' + esc(A.quotesUrl) + '">My quotes ›</a><a href="' + esc(A.accountUrl) + '">Account ›</a>' +
        (A.signOut ? '<a href="#" data-signout>Sign out</a>' : "") :
        '<a href="' + esc(joinUrl()) + '">Sign in or join free ›</a>') + "</div>" +
      '<p class="lx-hint">Reading never needs an account.</p>';
  }
  /* The book's other editions (translation layers). With two or more, they are one choice, not a row of switches. */
  function editions(withExt) {
    return manifest ? (manifest.layers || []).filter(function (l) { return usable(l) && kindOf(l.id) === "translation" && (withExt || !l.ext); }) : [];
  }
  function originalName() {
    var code = String(manifest && manifest.language || "").split("-")[0];
    try { var n = code && new Intl.DisplayNames([code], { type: "language" }).of(code); if (n) return "Original (" + n.charAt(0).toUpperCase() + n.slice(1) + ")"; } catch (e) {}
    return "Original";
  }
  function editionOn(list) { return (list || editions(true)).filter(function (l) { return isOn(l.id); })[0]; }
  /* Show one edition (or the original, with id ""): one at a time, the rest of the layers as they were. */
  function chooseEdition(id) {
    return applyLayers(toggleable().filter(function (x) { return kindOf(x) !== "translation" ? isOn(x) : x === id; }));
  }
  var langStyled = false;
  function langStyle() {
    if (langStyled) return; langStyled = true;
    var st = document.createElement("style");
    st.textContent =
      ".lx-lang{align-items:center;cursor:default}" +
      ".lx-lang>span{flex:1}" +
      ".lx-lang select{flex:none;max-width:12rem;font:600 .95rem var(--sans,system-ui,sans-serif);color:var(--ink,inherit);background:var(--paper,#fff);border:1px solid var(--rule,#ccc);border-radius:.5rem;padding:.45rem .5rem;min-height:2.6rem}" +
      ".lx-langmenu{position:fixed;z-index:8;min-width:11rem;background:var(--paper,#fff);color:var(--ink,inherit);border:1px solid var(--rule,#ccc);border-radius:.7rem;box-shadow:0 8px 28px rgba(0,0,0,.18);padding:.3rem;font-family:var(--sans,system-ui,sans-serif)}" +
      ".lx-langmenu .lx-lm-h{font:700 .62rem/1 var(--sans,system-ui,sans-serif);letter-spacing:.08em;text-transform:uppercase;color:var(--muted,#777);padding:.55rem .7rem .35rem}" +
      ".lx-langmenu button{display:flex;align-items:center;gap:.5rem;width:100%;min-height:2.75rem;border:0;background:none;color:inherit;font:500 1rem var(--sans,system-ui,sans-serif);text-align:left;padding:.5rem .7rem;border-radius:.45rem;cursor:pointer}" +
      ".lx-langmenu button::before{content:'';width:1rem;flex:none;text-align:center}" +
      ".lx-langmenu button[aria-checked=true]{color:var(--accent,#7a2e2a);font-weight:700}" +
      ".lx-langmenu button[aria-checked=true]::before{content:'✓'}" +
      ".lx-langmenu button:hover,.lx-langmenu button:focus-visible{background:color-mix(in srgb,var(--accent,#7a2e2a) 9%,transparent);outline:none}" +
      ".lx-langmenu .lx-lm-ai{font-size:.72rem;color:var(--muted,#777);padding:.35rem .7rem .45rem;border-top:1px solid var(--rule,#ddd);margin-top:.25rem}" +
      ".lx-tabs button .lx-caret{font-size:.6rem;margin-left:.15rem}";
    document.head.appendChild(st);
  }
  /* Each edition in its own words ("about" in book.json): a translation by Claude says so, Homer's own Greek doesn't. */
  function editionAbout(eds, on) {
    if (on && on.about) return esc(on.about) + (on.ai && !/\bAI\b/.test(on.about) ? ' · <span class="lx-ai">AI-written</span>' : "");
    return eds.every(function (l) { return !l.about || /AI-translated/i.test(l.about); }) ? '<span class="lx-ai">AI-translated, corrections welcome</span>' : "";
  }
  function languageAbout(eds, on) {
    return on && on.about ? editionAbout(eds, on) : ("The whole book in another language, paragraph by paragraph, at the same place. " + editionAbout(eds, on)).trim();
  }
  function languageRow() {
    langStyle();
    var eds = editions(false), on = editionOn(eds);
    return '<label class="lx-toggle lx-lang"><span><strong>Language</strong><small data-edition-about>' + languageAbout(eds, on) + '</small></span><select data-edition aria-label="Language">' +
      '<option value="">' + esc(originalName()) + "</option>" +
      eds.map(function (l) { return '<option value="' + esc(l.id) + '"' + (on && on.id === l.id ? " selected" : "") + ' lang="' + esc(l.lang || "") + '">' + esc(l.badge || l.title) + "</option>"; }).join("") +
      "</select></label>";
  }
  function layerRows() {
    var layers = manifest ? (manifest.layers || []).filter(function (l) { return usable(l) && l.id !== "plates" && !l.ext; }) : [];
    var menu = editions(false).length > 1, placed = false;
    return layers.map(function (l) {
      if (menu && kindOf(l.id) === "translation") { if (placed) return ""; placed = true; return languageRow(); }
      return '<label class="lx-toggle"><input type="checkbox" data-layer="' + esc(l.id) + '"' + (isOn(l.id) ? " checked" : "") +
        "><span><strong>" + esc(l.title) + "</strong><small>" + esc(l.about || "") + (l.ai ? ' · <span class="lx-ai">AI-written</span>' : "") +
        "</small></span></label>";
    }).join("");
  }
  /* No-GitHub feedback: a short note stored in Liber's Supabase table (insert-only, nobody can read it publicly). */
  var NOTE_API = "https://hxoagtvagflcnkedhasl.supabase.co/rest/v1/feedback", NOTE_KEY = "sb_publishable_7t3f-6kOy1rO5jDcrWRzQw_IkZ8-5ic";
  function noteSheet(block, passage) {
    var b = block || (section ? currentBlock() : null);
    var about = passage ? trimQuote(passage) : "";
    if (about.length > 160) about = about.slice(0, 157).replace(/\s+\S*$/, "") + " …";
    var s = sheet('<div class="lx-kicker">Feedback</div><form class="lx-fb">' +
      (about ? '<p class="lx-hint">About: “' + esc(about) + "”" + (isChapter ? " · " + esc(chapterLabel()) : "") + "</p>" : "") +
      '<textarea name="message" rows="5" maxlength="3700" required aria-label="Your feedback" placeholder="Anything at all: a typo, a bug, an idea, a question."></textarea>' +
      '<input name="email" type="email" maxlength="254" placeholder="Email, if you want a reply (optional)">' +
      '<input name="website" tabindex="-1" autocomplete="off" class="lx-hp" aria-hidden="true">' +
      '<button type="submit">Send</button>' +
      '<p class="lx-hint">No account needed. We attach this page and passage, store your note and email only to read and answer it, never share them, and delete them on request.</p>' +
      '<p class="lx-hint">On GitHub? <a href="' + esc(feedbackUrl("bug")) + '" target="_blank" rel="noopener">Report a bug</a>, ' +
      '<a href="' + esc(feedbackUrl("idea")) + '" target="_blank" rel="noopener">suggest an idea</a> or ' +
      '<a href="https://github.com/liberfree-org/liber/discussions" target="_blank" rel="noopener">join the discussion</a>.</p>' +
      "</form>", "lx-settings", "Feedback");
    var f = s.querySelector("form");
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var btnS = f.querySelector('button[type="submit"]');
      function done(msg) { closeSheet(); toast(msg); }
      if (f.website.value) return done("Thanks, sent.");
      var last = +load("liber:note", 0);
      if (Date.now() - last < 60000) return done("Please wait a minute before sending another.");
      var msg = f.message.value.trim();
      if (about) msg = "[" + (bookTitle ? bookTitle + " · " : "") + (isChapter ? chapterLabel() + " · " : "") + "“" + about + "”]\n\n" + msg;
      btnS.disabled = true; btnS.textContent = "Sending…";
      fetch(NOTE_API, {
        method: "POST",
        headers: { apikey: NOTE_KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({
          kind: "note", message: msg.slice(0, 4000), email: f.email.value.trim() || null,
          page: (location.origin + location.pathname + (b && b.id ? "#" + b.id : "")).slice(0, 500),
          device: navigator.userAgent.slice(0, 400)
        })
      }).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        save("liber:note", Date.now()); done("Thanks, your feedback is sent.");
      }).catch(function () {
        btnS.disabled = false; btnS.textContent = "Send";
        toast("Couldn’t send just now. Please try again later.");
      });
    });
    setTimeout(function () { f.message.focus(); }, 50);
  }
  /* Feedback goes to GitHub issue forms, prefilled with where the reader is. */
  function feedbackUrl(kind) {
    var b = section ? currentBlock() : null;
    var where = (manifest && manifest.title ? manifest.title + ": " : "") +
      location.origin + location.pathname + (b && b.id ? "#" + b.id : "");
    var q = "template=" + (kind === "bug" ? "bug.yml" : "idea.yml") + "&where=" + encodeURIComponent(where);
    if (kind === "bug") q += "&device=" + encodeURIComponent(navigator.userAgent);
    return "https://github.com/liberfree-org/liber/issues/new?" + q;
  }
  /* Keep this book on the device: hand the .liber to the Liber reader app (liberfree.org/read).
     A book at /<slug>/ is packed at /<slug>.liber, so any store laid out that way gets the button. */
  var inApp = /\/(read|shelf)\/books\/[^\/]+\//.test(location.pathname);
  function keepRow() {
    if (inApp) return hides("shelf") ? "" : '<div class="lx-kicker">Your books</div><div class="lx-extras"><a href="../../">‹ Back to your shelf</a></div>';
    if (location.protocol === "file:") return "";
    var liber = location.origin + location.pathname.replace(/\/[^\/]*$/, "") + ".liber";
    var b = currentBlock && section ? currentBlock() : null;
    var at = isChapter ? file + (b && b.id ? "#" + b.id : "") : "";
    var href = "https://liberfree.org/read/#add=" + encodeURIComponent(liber) + (at ? "&at=" + encodeURIComponent(at) : "");
    return '<div class="lx-kicker">Offline</div><div class="lx-extras"><a href="' + esc(href) + '">Keep on this device ›</a></div>' +
      '<p class="lx-hint">Saves the whole book in the Liber reader, so it opens with no signal.</p>';
  }
  function settingsPanel() {
    /* A book with a Contents page lists its extras there, so Settings leaves them out. */
    var hasContents = manifest && manifest.extras && manifest.extras.some(function (x) { return x.file === "contents.html"; });
    var extras = manifest && manifest.extras && !hasContents ? manifest.extras.map(function (x) {
      return '<a href="' + esc(x.file) + '">' + esc(x.title) + " ›</a>";
    }).join("") : "";
    var rows = layerRows();
    var layersBlock = rows ? '<div class="lx-kicker">Layers</div><p class="lx-hint">Layers sit on top of the text. The author’s words never change.</p>' + rows : "";
    var s = sheet(
      (storeHref() ? '<a class="lx-store" href="' + storeHref() + '"><span>‹ Bookstream</span><span>More books ›</span></a>' : "") +
      '<div class="lx-extras lx-help"><a href="https://liberfree.org/help/" target="_blank" rel="noopener">Help: how to read here ›</a></div>' +
      '<div class="lx-kicker">Text size</div><div class="lx-size"><button data-size="-1" aria-label="A− smaller text">A−</button>' +
      "<span>" + Math.round(SIZES[size] * 100) + '%</span><button data-size="1" aria-label="A+ larger text">A+</button></div>' +
      '<div class="lx-kicker">Theme</div><div class="lx-theme" role="radiogroup" aria-label="Theme">' +
      [["", "Auto"], ["light", "Light"], ["sepia", "Sepia"], ["dark", "Dark"], ["eink", "E-ink"]].map(function (t) {
        var on = (load("liber:theme", "") || "") === t[0];
        return '<button type="button" role="radio" data-theme="' + t[0] + '" aria-checked="' + on + '"' + (on ? ' class="on"' : "") + ">" + t[1] + "</button>";
      }).join("") + "</div>" +
      '<label class="lx-toggle"><input type="checkbox" data-scroll' + (scrollPref ? " checked" : "") + '><span><strong>Scroll</strong>' +
      "<small>Scroll down through each chapter instead of turning pages.</small></span></label>" +
      '<label class="lx-toggle"><input type="checkbox" data-two-pages' + (twoPages ? " checked" : "") + (scrollPref ? " disabled" : "") + '><span><strong>Two pages</strong>' +
      "<small>Side by side, like an open book, when the screen is landscape.</small></span></label>" +
      (facingBook() ? '<label class="lx-toggle lx-sub"' + (twoPages ? "" : ' style="opacity:.5"') + '><input type="checkbox" data-facing' + (facingPref ? " checked" : "") + (twoPages ? "" : " disabled") + '><span><strong>Facing pages</strong>' +
        "<small>On a tablet or computer: the text on one page, its pictures and map on the other.</small></span></label>" : "") +
      (isChapter ? '<label class="lx-toggle"><input type="checkbox" data-tabs' + (tabsWanted ? " checked" : "") + '><span><strong>Tabs</strong>' +
        "<small>One tab per layer under the page: Text, Map, Pictures, Notes and more. Remembered for this book.</small></span></label>" : "") +
      layersBlock +
      (isChapter && manifest && !hides("notes") ? '<div class="lx-kicker">My notes</div><p class="lx-hint">' +
        (myNotes().length ? myNotes().length + (myNotes().length > 1 ? " notes" : " note") + " in this book, kept on this device." :
          "Tap <strong>Share</strong>, then <strong>Note</strong>, to write a note on any paragraph. Only you see it.") +
        '</p><div class="lx-extras">' + (myNotes().length ? '<a href="#" data-mynotes-export>Export my notes ›</a>' : "") +
        '<a href="#" data-mynotes-import>Import notes from a file ›</a></div>' +
        (window.LiberAccount ? (window.LiberAccount.signedIn() ?
          '<p class="lx-hint">Backed up to your ' + esc(window.LiberAccount.name) + " account.</p>" +
            (myNotes().length ? '<div class="lx-extras"><a href="#" data-mynotes-share>Share my notes as a link ›</a></div>' : "") :
          '<div class="lx-extras"><a href="' + esc(joinUrl()) + '">Back up and share notes with a free ' +
            esc(window.LiberAccount.name) + " account ›</a></div>") : "") : "") +
      (layerInfo("places") ? '<label class="lx-toggle lx-sub"><input type="checkbox" data-follow' + (mapStays() ? " checked" : "") +
        (isOn("places") ? "" : " disabled") + '><span><strong>Keep the map open while reading</strong>' +
        "<small>The map sits beside the page and " + (nonFiction() ? "shows the places each page names." : "follows the story.") + "</small></span></label>" : "") +
      (layerInfo("audio") && canSpeak() ? '<div class="lx-kicker">Read to me</div><div class="lx-voice">' +
        voiceRows() + "</div>" : "") +
      (isChapter && manifest ? '<div class="lx-ext-block"' + (installed().length ? "" : " hidden") + '><div class="lx-kicker">Extensions</div><div class="lx-ext-mine">' + extensionRows() + "</div>" +
        '<div class="lx-extras"><a href="#" data-ext-find>Find extensions ›</a></div></div>' : "") +
      plateBlock() +
      membersBlock() +
      keepRow() +
      (extras ? '<div class="lx-kicker">Explore</div><div class="lx-extras">' + extras + "</div>" : "") +
      "", "lx-settings");
    plateHooks(s);
    var mnx = s.querySelector("[data-mynotes-export]"), mni = s.querySelector("[data-mynotes-import]");
    if (mnx) mnx.addEventListener("click", function (e) { e.preventDefault(); exportMyNotes(); });
    if (mni) mni.addEventListener("click", function (e) { e.preventDefault(); importNotes(function () { closeSheet(); settingsPanel(); }); });
    var mns = s.querySelector("[data-mynotes-share]");
    if (mns) mns.addEventListener("click", function (e) {
      e.preventDefault();
      window.LiberAccount.shareNotes(bookDir(), bookSlug(), manifest && manifest.id).then(function (u) {
        if (!u) return;
        if (navigator.share && !inFrame) navigator.share({ title: "My notes on " + bookTitle, url: u }).catch(function () {});
        else if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { toast("Link to your notes copied"); });
        else window.prompt("Link to your notes", u);
      }).catch(function (x) { toast("Couldn’t share: " + x.message); });
    });
    var so = s.querySelector("[data-signout]");
    if (so) so.addEventListener("click", function (e) {
      e.preventDefault();
      window.LiberAccount.signOut().then(function () { membersChanged(); closeSheet(); settingsPanel(); toast("Signed out"); })
        .catch(function (x) { toast("Couldn’t sign out: " + x.message); });
    });
    var noteLink = s.querySelector("[data-note]");
    if (noteLink) noteLink.addEventListener("click", function (e) { e.preventDefault(); noteSheet(); });
    var find = s.querySelector("[data-ext-find]");
    if (find) find.addEventListener("click", function (e) { e.preventDefault(); extensionsSheet(); });
    /* Extensions show only for a book that has some (or that has some added). */
    var extBlock = s.querySelector(".lx-ext-block");
    if (extBlock && extBlock.hidden) extensionsForBook().then(function (list) { if (list.length) extBlock.hidden = false; }).catch(function () {});
    s.querySelectorAll("[data-ext-remove]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault(); e.stopPropagation();
        var id = a.dataset.extRemove, lid = "ext-" + id, k = kindOf(lid);
        if (layerOn) delete layerOn[lid];
        save(bookKey + "layers", layerOn || {});
        save(bookKey + "ext", installed().filter(function (x) { return x.id !== id; }));
        delete layerData[lid];
        withExtensions(manifest);
        reapplyKind(k).then(relayout);
        closeSheet(); settingsPanel();
      });
    });
    s.querySelectorAll("[data-size]").forEach(function (b) {
      b.addEventListener("click", function () {
        size = Math.max(0, Math.min(SIZES.length - 1, size + +b.dataset.size));
        save("liber:text-scale", SIZES[size]); applySize(); relayout();
        s.querySelector(".lx-size span").textContent = Math.round(SIZES[size] * 100) + "%";
      });
    });
    s.querySelectorAll("[data-theme]").forEach(function (b) {
      b.addEventListener("click", function () {
        var t = b.dataset.theme;
        save("liber:theme", t || null);
        if (t) root.setAttribute("data-theme", t); else root.removeAttribute("data-theme");
        colorPage();
        s.querySelectorAll("[data-theme]").forEach(function (o) { o.classList.toggle("on", o === b); o.setAttribute("aria-checked", String(o === b)); });
      });
    });
    var two = s.querySelector("[data-two-pages]");
    var fBox = s.querySelector("[data-facing]");
    two.addEventListener("change", function () {
      twoPages = two.checked; save(facingBook() ? bookKey + "two-pages" : "liber:two-pages", twoPages);
      if (fBox) { fBox.disabled = !twoPages; fBox.parentNode.style.opacity = twoPages ? "" : ".5"; }
      relayout(); facingCheck(); syncFollow();
    });
    if (fBox) fBox.addEventListener("change", function () { facingPref = fBox.checked; save(bookKey + "facing", facingPref); facingCheck(); syncFollow(); });
    var tabsBox = s.querySelector("[data-tabs]");
    if (tabsBox) tabsBox.addEventListener("change", function () { save(bookKey + "tabs", tabsBox.checked);
      /* reload(), not replace(): replacing an address that has a #place with itself only scrolls, so nothing changed.
         ?tabs= goes first, or it would win over the switch. */
      try { history.replaceState(history.state, "", location.pathname + location.search.replace(/([?&])tabs=[01]&?/, "$1").replace(/[?&]$/, "") + location.hash); } catch (e) {}
      location.reload(); });
    var scr = s.querySelector("[data-scroll]");
    scr.addEventListener("change", function () { setScroll(scr.checked); two.disabled = scrollPref; });
    function syncFollow() {
      var f = s.querySelector("[data-follow]");
      if (!f) return;
      f.disabled = !isOn("places"); f.checked = isOn("places") && mapStays();
      f.parentNode.style.display = facing && facing.tabs.length < 2 ? "none" : "";   /* the map is all this facing page has: nothing to choose */
    }
    function syncAll() {
      s.querySelectorAll("[data-layer]").forEach(function (b) { b.checked = isOn(b.dataset.layer); });
      var ed = s.querySelector("[data-edition]"), now = editionOn(editions(false));
      if (ed) { ed.value = now ? now.id : ""; s.querySelector("[data-edition-about]").innerHTML = languageAbout(editions(false), now); }
      syncFollow();
    }
    s.querySelectorAll("[data-layer]").forEach(function (box) {
      box.addEventListener("change", function () {
        applyLayers(box.checked ? toggleable().filter(function (id) { return isOn(id) || id === box.dataset.layer; })
                                : toggleable().filter(function (id) { return isOn(id) && id !== box.dataset.layer; })).then(function () { syncAll(); syncLayerTabs(); });
      });
    });
    var edSel = s.querySelector("[data-edition]");
    if (edSel) edSel.addEventListener("change", function () { chooseEdition(edSel.value).then(function () { syncAll(); if (tabsBar) { tabNow = tabText = edSel.value ? "text2" : "text"; relabelLang(); markTabs(); } }); });
    voiceHooks(s);
    var follow = s.querySelector("[data-follow]");
    if (follow) follow.addEventListener("change", function () { if (follow.checked) { closeSheet(); keepMap(); } else letMapGo(); });
    syncFollow();
  }

  /* ---------- search the book ----------
     The magnifier (right of the chapter control) opens a bar under the toolbar. Type a word or phrase and
     press Enter: every chapter this reader can open is searched. A paid book's locked chapters answer 402
     (store/middleware.js) and are skipped, so results never reach past what the reader has bought.
     ‹ and › step through the matches, on into other chapters; the search follows the reader from chapter
     to chapter (sessionStorage, this tab only) until × closes it. The text itself never changes: matches
     are marks wrapped around it, like a shared quote. */
  var ICON_FIND = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M15.2 15.2l5.3 5.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  var FIND_KEY = bookKey + "find", FIND_MAX = 5000;
  var findBar = null, findBtn = null, find = null, findTexts = {}, findBusy = false, findLeaving = false;
  function findGet() { try { return JSON.parse(sessionStorage.getItem(FIND_KEY) || "null"); } catch (e) { return null; } }
  function findPut(v) { try { if (v) sessionStorage.setItem(FIND_KEY, JSON.stringify(v)); else sessionStorage.removeItem(FIND_KEY); } catch (e) {} }
  /* Matching ignores case, accents, curly versus straight quotes, dash kinds, word-joiners and runs of
     spaces; map[] points each folded character back into the real text, so marks land exactly. */
  function foldChar(c) {
    if (c.normalize) c = c.normalize("NFD")[0];
    c = c.toLowerCase()[0];
    return /[\u2018\u2019\u201b\u02bc]/.test(c) ? "'" : /[\u201c\u201d\u201f]/.test(c) ? '"' : /[\u2010-\u2015]/.test(c) ? "-" : c;
  }
  function folded(raw) {
    var s = "", map = [], sp = false;
    for (var i = 0; i < raw.length; i++) {
      var c = raw[i];
      if (c === "\u2060" || c === "\u00ad" || c === "\u200b") continue;
      if (/\s/.test(c)) { if (sp) continue; sp = true; c = " "; } else { sp = false; c = foldChar(c); }
      s += c; map.push(i);
    }
    return { s: s, map: map };
  }
  /* A chapter's searchable text: its blocks (paragraphs, headings, pictures' captions) by ID. */
  function textsOf(sec, live) {
    var out = [], days = [].slice.call(sec.querySelectorAll("section.day"));
    [].forEach.call(sec.querySelectorAll("p[id], h1[id], figure[id]"), function (b) {
      if (b.querySelector("p[id], h1[id], figure[id]")) return;   /* a container: its own blocks are searched */
      if (live && steppedAside(b, sec)) return;   /* another journal's entry, set aside: not on the page */
      var a = b.closest("article.entry"), d = b.closest("section.day");
      out.push({ id: b.id, t: b.textContent, w: a ? a.dataset.who || "" : null, d: d ? days.indexOf(d) : -1 });
    });
    return out;
  }
  function steppedAside(b, sec) {
    for (var x = b; x && x !== sec; x = x.parentElement) if (x.style.display === "none") return true;
    return false;
  }
  /* Journey books show one journal keeper at a time (setWho): another chapter is searched as the reader will see it. */
  function whoNow() { return journey ? load(bookKey + "who", "") || "" : ""; }
  function whoTexts(texts) {
    var k = whoNow();
    function his(x) { return x.w != null && x.w.split("-and-").indexOf(k) >= 0; }
    if (!k || !texts.some(his)) return texts;   /* a keeper with nothing in a chapter: it shows all journals */
    var on = {};
    texts.forEach(function (x) { if (his(x)) on[x.d] = 1; });
    return texts.filter(function (x) { return x.w != null ? his(x) : x.d < 0 || on[x.d]; });
  }
  /* A term typed with a trailing space ("art ") is a whole word: "art" but not "heart" or "artist". */
  var WORD_CHAR = /[\p{L}\p{N}_]/u;
  function hitsIn(f, texts, q) {
    var out = [], whole = / $/.test(q);
    if (whole) q = q.slice(0, -1);
    texts.forEach(function (b) {
      var fb = folded(b.t), at = fb.s.indexOf(q);
      while (at >= 0) {
        var end = at + q.length;
        if (!whole || (!(at > 0 && WORD_CHAR.test(fb.s[at - 1])) && !(end < fb.s.length && WORD_CHAR.test(fb.s[end]))))
          out.push({ f: f, id: b.id, s: fb.map[at], e: fb.map[end - 1] + 1 });
        at = fb.s.indexOf(q, whole ? at + 1 : end);
      }
    });
    return out;
  }
  function chapterTexts(f) {
    if (f === file) return Promise.resolve(textsOf(section, true));   /* this page: what the reader sees */
    if (findTexts[f]) return Promise.resolve(whoTexts(findTexts[f]));
    return fetch(f, { credentials: "same-origin" }).then(function (r) {
      if (!r.ok) return null;   /* 402: a chapter of a paid book this reader hasn't bought */
      return r.text().then(function (html) {
        var sec = new DOMParser().parseFromString(html, "text/html").querySelector("main .chapter, main .flow");
        return whoTexts(findTexts[f] = sec ? textsOf(sec) : []);
      });
    }).catch(function () { return null; });
  }
  function searchBook(q) {
    return getStructure().then(function (st) {
      var files = st && st.entries.length ? st.entries.map(function (e) { return e.file; }) : [file];
      if (files.indexOf(file) < 0 && isChapter) files.push(file);
      var per = new Array(files.length), skipped = 0, nextI = 0;
      function worker() {
        if (nextI >= files.length) return Promise.resolve();
        var i = nextI++;
        return chapterTexts(files[i]).then(function (texts) {
          if (!texts) { skipped++; per[i] = []; } else per[i] = hitsIn(files[i], texts, q);
          return worker();
        });
      }
      var pool = [];
      for (var k = 0; k < 6; k++) pool.push(worker());
      return Promise.all(pool).then(function () {
        var hits = [].concat.apply([], per);
        return { q: q, hits: hits.slice(0, FIND_MAX), more: hits.length > FIND_MAX, skipped: skipped, i: -1 };
      });
    });
  }
  /* The first match at or after the reader's place. */
  function firstFromHere(hits) {
    var order = structure && structure.entries.length ? structure.entries.map(function (e) { return e.file; }) : [file];
    var here = order.indexOf(file), cur = currentBlock();
    for (var i = 0; i < hits.length; i++) {
      var at = order.indexOf(hits[i].f);
      if (at > here) return i;
      if (at === here) {
        var b = document.getElementById(hits[i].id);
        if (!cur || !b || b === cur || (cur.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)) return i;
      }
    }
    return 0;
  }
  function markHits() {
    unwrap("mark.lx-hit");
    if (!find) return;
    find.hits.forEach(function (h, i) {
      if (h.f !== file) return;
      var b = document.getElementById(h.id);
      if (!b) return;
      wrap(b, h.s, h.e, function () { var m = document.createElement("mark"); m.className = "lx-hit"; m.dataset.hit = i; return m; });
    });
  }
  function findCount(msg) {
    if (!findBar) return;
    var n = findBar.querySelector(".lx-find-n"), many = find && find.hits.length;
    n.textContent = msg != null ? msg : !find ? "" : !many ? "None" : (find.i + 1) + "/" + many + (find.more ? "+" : "");
    findBar.querySelectorAll(".lx-find-prev, .lx-find-next").forEach(function (b) { b.disabled = !msg && !!find && !many; });
  }
  function showHit(i) {
    if (!find || !find.hits.length) return;
    var n = find.hits.length;
    find.i = (i % n + n) % n;
    findPut(find); findCount();
    var h = find.hits[find.i];
    if (h.f !== file) { findLeaving = true; location.href = h.f + "#" + h.id; return; }
    var sel = 'mark.lx-hit[data-hit="' + find.i + '"]';
    /* A layer may have redrawn the text since the marks went in (a journal or language switch): mark again. */
    if (!section.querySelector(sel)) markHits();
    section.querySelectorAll("mark.lx-hit-now").forEach(function (m) { m.classList.remove("lx-hit-now", "lx-hit-pulse"); });
    var ms = section.querySelectorAll(sel);
    ms.forEach(function (m) { m.classList.add("lx-hit-now"); });
    var m = ms[0];
    if (!m) { var b = document.getElementById(h.id); if (b) goTo(b); return; }   /* the words aren't there as stored: at least the paragraph */
    var before = page;
    findPin = true;
    toHit(m);
    if (page === before && !scrollMode) { void m.offsetWidth; m.classList.add("lx-hit-pulse"); }   /* same page: show that it moved */
    /* Pages can still settle (fonts, the keyboard closing, a layer arriving): check again and follow the match. */
    function again() { if (findPin && m.isConnected && m.classList.contains("lx-hit-now")) toHit(m); }   /* only the current match */
    setTimeout(again, 350);
    setTimeout(again, 1200);
  }
  /* Bring a match onto the screen, by where its first piece of text actually is on screen. */
  function toHit(m) {
    var r = m.getClientRects()[0] || m.getBoundingClientRect(), box = main.getBoundingClientRect();
    if (scrollMode) {
      if (r.top < box.top + 8 || r.bottom > box.bottom - 8) { main.scrollTop += r.top - box.top - main.clientHeight / 3; show(0); }
      return;
    }
    var x = r.left - section.getBoundingClientRect().left;
    var want = Math.max(0, Math.min(pages - 1, Math.floor((x + 2) / width)));
    if (want !== page) show(want);
  }
  function runFind(step) {
    var input = findBar && findBar.querySelector("input");
    if (!input || findBusy || findLeaving) return;   /* on the way to another chapter: one step at a time */
    var typed = input.value.replace(/^\s+/, ""), q = folded(typed).s;   /* a trailing space stays: whole word */
    if (!q.trim()) { input.focus(); return; }
    if (find && find.q === q && (find.who || "") === whoNow()) { showHit(find.i + step); return; }   /* another journal picked: search again */
    findBusy = true; findCount("…");
    searchBook(q).then(function (res) {
      findBusy = false;
      find = res; find.text = typed; find.who = whoNow();
      markHits();
      if (!find.hits.length) {
        findPut(find); findCount();
        toast(find.skipped ? "No matches in the chapters you can open." : "No matches in this book.");
        return;
      }
      if (find.skipped) toast("Searched the chapters you can open.");
      showHit(firstFromHere(find.hits));
    }, function () { findBusy = false; findCount(""); toast("Search didn’t work. Try again."); });
  }
  function openFind(restore) {
    var nav = document.querySelector(".chapter-nav.top.lx-bar");
    if (!nav) return;
    if (!findBar) {
      findBar = el("div", "lx-ui lx-find",
        '<button type="button" class="lx-find-prev" aria-label="Previous match">‹</button>' +
        '<form role="search"><input type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search this book" aria-label="Search this book">' +
        '<span class="lx-find-n" aria-live="polite"></span></form>' +
        '<button type="button" class="lx-find-next" aria-label="Next match">›</button>' +
        '<button type="button" class="lx-find-x" aria-label="Close search">×</button>');
      nav.parentNode.insertBefore(findBar, nav.nextSibling);
      var input = findBar.querySelector("input");
      findBar.querySelector("form").addEventListener("submit", function (e) { e.preventDefault(); runFind(1); input.blur(); });
      findBar.querySelector(".lx-find-prev").addEventListener("click", function () { runFind(-1); });
      findBar.querySelector(".lx-find-next").addEventListener("click", function () { runFind(1); });
      findBar.querySelector(".lx-find-x").addEventListener("click", closeFind);
      input.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); closeFind(); } });
      if (findBtn) { findBtn.classList.add("lx-lit"); findBtn.setAttribute("aria-expanded", "true"); }
      relayout();
    }
    var box = findBar.querySelector("input");
    if (find && find.text) box.value = find.text;
    findCount();
    if (!restore) box.focus();
  }
  function closeFind() {
    if (findBar) { findBar.remove(); findBar = null; }
    if (findBtn) { findBtn.classList.remove("lx-lit"); findBtn.setAttribute("aria-expanded", "false"); try { findBtn.focus({ preventScroll: true }); } catch (e) {} }
    find = null; findPut(null);
    unwrap("mark.lx-hit");
    relayout();
  }
  /* Arriving on a chapter with a search running (a step from another chapter, or reading on). */
  function resumeFind() {
    var f = findGet();
    if (!f || !isChapter || !f.hits) return;
    find = f;
    openFind(true);
    markHits();
    var h = find.hits[find.i];
    if (!h) return;
    if (h.f === file) showHit(find.i);
    else { findLeaving = true; location.replace(h.f + "#" + h.id); }   /* the search moved on while this chapter loaded */
  }
  /* Back to a page kept in memory (Back button): the search can step again. */
  window.addEventListener("pageshow", function () { findLeaving = false; });

  /* Back to the shelf: the reader app's shelf for a kept copy, the store's shelf for a book read online there. */
  function storeHref() {
    return /(^|\.)bookstream\.global$|^bookstream-[\w-]+\.vercel\.app$/.test(location.hostname) ? "/" : null;
  }
  function shelfHref() {
    if (inApp) return "../../";
    if (/(^|\.)bookstream\.global$|^bookstream-[\w-]+\.vercel\.app$/.test(location.hostname)) return "/shelf/";
    return null;
  }

  function toolbar() {
    var nav = document.querySelector(".chapter-nav.top");
    if (!nav || !isChapter) return;
    var prevA = nav.querySelector('a[rel="prev"]'), nextA = nav.querySelector('a[rel="next"]');
    nav.innerHTML = "";
    nav.classList.add("lx-bar");
    function btn(label, aria, fn, cls) {
      var b = el("button", cls || "", label);
      b.type = "button"; b.setAttribute("aria-label", aria);
      b.addEventListener("click", function (e) { e.preventDefault(); fn(); });
      return b;
    }
    var home = shelfHref();
    if (home) {
      var sh = el("a", "lx-shelf lx-to-shelf", '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 4v15M9 4v15M13.5 5.2l3.8 13.6M3 20h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>');
      sh.href = home; sh.setAttribute("aria-label", "Your shelf"); sh.title = "Your shelf";
      sh.style.cssText = "display:inline-flex;align-items:center;padding:0.55rem 0.5rem;border-radius:0.5rem;color:var(--accent)";
      nav.appendChild(sh);
    }
    nav.appendChild(btn("‹", "Previous page", function () { go(-1); }, "lx-turn"));
    nav.appendChild(btn(headingShort() + '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
      headingShort() + ". Go to another chapter", chapterPicker, "lx-where"));
    nav.lastChild.style.whiteSpace = "nowrap";
    findBtn = btn(ICON_FIND, "Search this book", function () { if (findBar) closeFind(); else openFind(); }, "lx-find-btn");
    nav.appendChild(findBtn);
    listenBtn = btn(ICON_EARS, "Read to me", function () { startListening(null); }, "lx-listen");
    nav.appendChild(listenBtn);
    mediaBtn = btn('<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
      '<circle cx="9" cy="10" r="1.7" fill="currentColor"/><path d="M4 17l5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
      "Pictures on this page", showPageMedia, "lx-media");
    mediaBtn.disabled = true; mediaBtn.setAttribute("aria-label", "No pictures on this page");
    nav.appendChild(mediaBtn);
    nav.appendChild(btn('<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M18.99 10.29 L21.49 10.57 L21.49 13.43 L18.99 13.71 L18.16 15.74 L19.73 17.70 L17.70 19.73 L15.74 18.16 L13.71 18.99 L13.43 21.49 L10.57 21.49 L10.29 18.99 L8.26 18.16 L6.30 19.73 L4.27 17.70 L5.84 15.74 L5.01 13.71 L2.51 13.43 L2.51 10.57 L5.01 10.29 L5.84 8.26 L4.27 6.30 L6.30 4.27 L8.26 5.84 L10.29 5.01 L10.57 2.51 L13.43 2.51 L13.71 5.01 L15.74 5.84 L17.70 4.27 L19.73 6.30 L18.16 8.26Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>', "Settings", settingsPanel, "lx-aa"));
    nav.appendChild(btn('<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      "Share", function () { shareSheet(currentBlock(), null); }, "lx-share-btn"));
    nav.appendChild(btn("›", "Next page", function () { go(1); }, "lx-turn"));
    void prevA; void nextA;
  }

  /* Extras pages (Characters, Timeline, Places): a bar that leads back to the reader's
     exact page, plus the chapter list, which also links to the other extras. */
  function extrasBar() {
    var nav = document.querySelector(".chapter-nav.top");
    if (!nav || isChapter || file === "index.html" || file === "") return;
    var place = load(bookKey + "place", null);
    nav.innerHTML = "";
    nav.classList.add("lx-bar", "lx-xbar");
    var back = el("a", "lx-back", place && place.file ? "‹ Back to " + (place.short || "Chapter " + place.ch) : "‹ Contents");
    back.href = place && place.file ? place.file + (place.id ? "#" + place.id : "") : "index.html";
    nav.appendChild(back);
    var pick = el("button", "lx-where", (bookPage || mediaPage ? "Contents" : "Chapters") + '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>');
    pick.type = "button"; pick.setAttribute("aria-label", (bookPage || mediaPage ? "Contents" : "Chapters") + ": go to a chapter or another page");
    pick.addEventListener("click", function (e) { e.preventDefault(); chapterPicker(); });
    nav.appendChild(pick);
  }

  /* ---------- chapter picker (tap the chapter label) ---------- */
  /* One group per part, volume or canticle, numbered the way the book numbers them; prefaces,
     dedications and epilogues sit as links beside the grid, and a part's own page is its heading. */
  function chapterPicker() {
    var furthest = load(bookKey + "furthest", 0);
    function state(n) { return n === chapterNo ? " lx-ch-now" : n <= furthest ? " lx-ch-read" : ""; }
    function cur(n) { return n === chapterNo ? ' aria-current="page"' : ""; }
    function cell(e) {
      return '<a href="' + e.file + '" class="lx-ch' + state(e.n) + '"' + cur(e.n) + ' aria-label="' + esc(e.full) + '">' + (e.num || e.n) + "</a>";
    }
    function link(e) {
      return '<a href="' + e.file + '"' + cur(e.n) + (e.n === chapterNo ? ' style="font-weight:600"' : "") + ">" + esc(e.title) + "</a>";
    }
    function render(st) {
      var groups = [], g = null;
      st.entries.forEach(function (e) {
        if (!g || g.key !== e.part) {
          g = { key: e.part, title: e.part >= 0 ? st.parts[e.part].title : "", page: null, runs: [] };
          groups.push(g);
        }
        if (e.isPart) { g.page = e.n; return; }
        /* Runs in reading order: a preface between two chapters (Tristram Shandy) or an
           epilogue sits where the book puts it, not above the grid. */
        var kind = e.num ? "cells" : "links", last = g.runs[g.runs.length - 1];
        if (!last || last.kind !== kind) g.runs.push(last = { kind: kind, items: [] });
        last.items.push(e);
      });
      var s = sheet(bookmarksBlock() + '<div class="lx-kicker">Go to a chapter</div>' + groups.map(function (g) {
        var big = g.key >= 0 && st.parts[g.key].isOuter ? ' style="font-size:0.9rem;color:var(--ink);margin-top:1rem"' : "";
        var head = g.page ? '<p class="lx-part"' + big + '><a href="' + st.entries[g.page - 1].file + '"' + cur(g.page) +
            ' style="color:inherit' + (g.page === chapterNo ? ";text-decoration:underline" : "") + '">' + esc(g.title) + "</a></p>"
          : g.title ? '<p class="lx-part">' + esc(g.title) + "</p>" : "";
        return head + g.runs.map(function (r) {
          return r.kind === "links" ? '<div class="lx-extras" style="flex-wrap:wrap;gap:0.3rem 1.1rem;padding:0.4rem 0">' + r.items.map(link).join("") + "</div>"
            : '<div class="lx-chgrid">' + r.items.map(cell).join("") + "</div>";
        }).join("");
      }).join("") + '<div class="lx-extras"><a href="index.html">Title page ›</a>' +
        (manifest && manifest.extras ? manifest.extras.map(function (x) { return '<a href="' + esc(x.file) + '">' + esc(x.title) + " ›</a>"; }).join("") : "") +
        "</div>", "lx-chapters");
      bookmarkHooks(s, chapterPicker);
      var now = s.querySelector('[aria-current="page"]');
      if (now) now.focus();
    }
    function grid() {
      getStructure().then(function (st) {
        if (st && st.entries.length) return render(st);
        var total = chapterNo || 1, entries = [];
        for (var n = 1; n <= total; n++) entries.push({ n: n, file: "ch-" + ("00" + n).slice(-3) + ".html", title: "Chapter " + n, full: "Chapter " + n, part: -1 });
        render({ entries: entries, parts: [] });
      });
    }
    /* A book with a Contents page: the picker shows that same list, so the two always match. */
    var hasContents = manifest && (manifest.extras || []).some(function (x) { return x.file === "contents.html"; });
    if (!hasContents) return grid();
    fetch("contents.html").then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (html) {
      var toc = new DOMParser().parseFromString(html, "text/html").querySelector("nav.toc");
      if (!toc) throw 0;
      toc.removeAttribute("id");
      var s = sheet(bookmarksBlock() + '<div class="lx-kicker">Contents</div>' + toc.outerHTML, "lx-chapters"), done = false;
      bookmarkHooks(s, chapterPicker);
      Array.prototype.forEach.call(s.querySelectorAll("nav.toc a[href]"), function (a) {
        var h = a.getAttribute("href"), m = /^ch-(\d+)\.html$/.exec(h);
        if (h === file && !done) { done = true; a.setAttribute("aria-current", "page"); a.style.fontWeight = "600"; }
        else if (m && parseInt(m[1], 10) <= furthest) a.style.color = "var(--muted)";
      });
      var now = s.querySelector('[aria-current="page"]');
      if (now) {
        now.focus({ preventScroll: true });
        /* Scroll the sheet only (not the page), so the current entry sits mid-sheet. */
        for (var box = now.parentElement; box && box !== document.body; box = box.parentElement) {
          if (box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(box).overflowY)) {
            box.scrollTop += now.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2;
            break;
          }
        }
      }
    }).catch(grid);
  }

  /* ---------- bookplate: "From the Library of …" on the title page ----------
     Members only (signed in to a store account). Drawn on this device only, and only once the member types a name
     (⚙ › Bookplate). Never written into the book, its .liber file, an export or a share. */
  function plateName() {
    var p = load("liber:bookplate", {}) || {}, A = window.LiberAccount;
    if (p.off || !(A && A.signedIn())) return "";   /* members only: no account, no plate */
    return p.name ? String(p.name) : "";   /* a name the member typed; never the account email, which a screenshot would show */
  }
  function bookplate() {
    var head = document.querySelector(".title-page .book-head");
    if (!head) return;
    var old = head.querySelector(".lx-bookplate"), name = plateName();
    if (old) old.remove();
    if (name) {
      var b = el("p", "lx-ui lx-bookplate", "<span>From the Library of</span><strong>" + esc(name) + "</strong>");
      b.title = "Change your bookplate";
      b.addEventListener("click", function (e) { e.stopPropagation(); settingsPanel(); });
      var at = head.querySelector(".book-meta") || head.querySelector(".book-author") || head.querySelector(".book-title");
      if (at) at.after(b); else head.appendChild(b);
    }
    if (ready) relayout();
  }
  function plateBlock() {
    var p = load("liber:bookplate", {}) || {}, A = window.LiberAccount;
    if (!(A && A.signedIn())) return "";
    return '<div class="lx-kicker">Bookplate</div>' +
      '<label class="lx-toggle"><input type="checkbox" data-plate-on' + (p.off ? "" : " checked") + '><span><strong>From the Library of …</strong>' +
      "<small>Shown on each book’s title page, on this device only. Never written into the book or anything you share.</small></span></label>" +
      '<form class="lx-plate-form"' + (p.off ? " hidden" : "") + '><input name="plate" maxlength="80" autocomplete="off" aria-label="Name on your bookplate" value="' +
      esc(p.name || "") + '" placeholder="Your name"><button type="submit">Save</button></form>' +
      (!p.name && !p.off ? '<p class="lx-hint">Type the name to show on your title pages.</p>' : "");
  }
  function plateHooks(s) {
    var on = s.querySelector("[data-plate-on]"), form = s.querySelector(".lx-plate-form");
    if (!on || !form) return;
    function put(ch) { var p = load("liber:bookplate", {}) || {}; ch(p); save("liber:bookplate", p); bookplate(); }
    on.addEventListener("change", function () { put(function (p) { if (on.checked) delete p.off; else p.off = true; }); form.hidden = !on.checked; });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = form.plate.value.replace(/\s+/g, " ").trim();
      put(function (p) { if (v) p.name = v; else delete p.name; });
      toast(v ? "Bookplate saved" : "Bookplate cleared");
    });
  }

  /* ---------- title page, characters, timeline ---------- */
  function titlePage() {
    bookplate();
    if (!window.LiberAccount) window.addEventListener("liber-account", bookplate, { once: true });
    var start = document.querySelector(".book-head .start");
    if (shelfHref() && start) { var sh = el("a", "start secondary lx-to-shelf", "‹ Your shelf"); sh.href = shelfHref(); start.parentNode.appendChild(sh); }
    if (storeHref() && start) { var st = el("a", "start secondary", "‹ Bookstream"); st.href = storeHref(); start.parentNode.appendChild(st); }
    var place = load(bookKey + "place", null);
    if (start && place && place.file) {
      var c = el("a", "start continue", "Continue · " + (place.label || "Chapter " + place.ch));
      c.href = place.file + (place.id ? "#" + place.id : "");
      start.parentNode.insertBefore(c, start);
      start.classList.add("secondary");
      start.textContent = "From the beginning";
    }
  }
  function spoilers() {
    var hidden = section.querySelectorAll("[data-ch]");
    if (!hidden.length) return;
    var furthest = load(bookKey + "furthest", 0), count = 0;
    hidden.forEach(function (x) { if (+x.dataset.ch > furthest) { x.classList.add("lx-spoiler"); count++; } });
    if (!count) return;
    function showAll() { section.querySelectorAll(".lx-spoiler").forEach(function (x) { x.classList.remove("lx-spoiler"); }); relayout(); }
    /* Hidden first (no flash of spoilers), then book.json decides: non-fiction has nothing to spoil, so everything shows. */
    var b = el("button", "lx-ui lx-reveal", "Show everything (spoilers) · " + count + " hidden");
    b.addEventListener("click", function () { b.remove(); showAll(); });
    var lede = section.querySelector(".lede");
    (lede || section.firstElementChild).after(b);
    (manifest ? Promise.resolve(manifest) : fetch("book.json").then(function (r) { return r.json(); })).then(function (m) {
      if (!manifest) manifest = m;
      if (m && m.fiction === false && b.isConnected) { b.remove(); showAll(); }
    }).catch(function () {});
  }

  /* ---------- input ---------- */
  main.addEventListener("click", function (e) {
    var t = e.target;
    var plate = t.closest("[data-plate]"), hit = t.closest(".lx-note, .lx-name, .lx-money, .lx-wiki, .lx-mynote");
    if (plate) { e.preventDefault(); showPlate(plate); return; }
    if (hit) { if (hit.classList.contains("lx-note")) showNote(hit); else if (hit.classList.contains("lx-money")) showMoney(hit); else if (hit.classList.contains("lx-wiki")) showWiki(hit); else if (hit.classList.contains("lx-mynote")) showMyNote(hit); else showPerson(hit); return; }
    /* After the marked words: a note on a word of the title opens; the rest of the title is the way to the chapter list. */
    if (isChapter && t.closest(".chapter > h1")) { chapterPicker(); return; }
    if (openSheet) { closeSheet(); return; }
    if (t.closest("a, button, input, label, .lx-map") || String(window.getSelection())) return;
    /* Listening: tap the middle of a paragraph to read from there; the side thirds still turn pages.
       Thirds of the text page itself, not of the screen: with facing pages the text is only half the screen. */
    var box = main.getBoundingClientRect(), x = e.clientX - box.left, third = box.width / 3, para = t.closest("main p[id]"), fig = isChapter && t.closest("main figure[id]");
    if (fig && fig.querySelector("img") && x >= third && x <= 2 * third) { showFigure(fig); return; }
    if (listen && para && x >= third && x <= 2 * third) { listenFrom(para); return; }
    if (sectionTurns()) { turnSection(x < third ? -1 : 1); return; }   /* end pages that scroll: a tap goes to the next section */
    if (scrollMode) { if (listen && para) listenFrom(para); return; }   /* Scroll: taps never turn pages */
    go(x < third ? -1 : 1);
  });
  main.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.matches(".lx-note, .lx-name, .lx-money, .lx-wiki, .lx-mynote")) e.target.click();
  });
  var startX = null, startY = 0;
  main.addEventListener("touchstart", function (e) {
    if ((scrollMode && !sectionTurns()) || e.target.closest(".lx-map")) { startX = null; return; }
    startX = e.touches[0].clientX; startY = e.touches[0].clientY;
  }, { passive: true });
  main.addEventListener("touchend", function (e) {
    if (startX === null) return;
    var dx = e.changedTouches[0].clientX - startX, dy = e.changedTouches[0].clientY - startY;
    startX = null;
    if (String(window.getSelection())) return;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { e.preventDefault(); closeSheet(); if (sectionTurns()) turnSection(dx < 0 ? 1 : -1); else go(dx < 0 ? 1 : -1); }
  });
  /* End pages that always scroll but sit in the book's page order (Lewis and Clark's Text, Pictures, Maps ...
     pages, and every other ending page from About the Authors on): taps, swipes and the edge strips go straight to the next or previous section.
     Going back into a paged page lands on its last page; into another scrolling end page, on its top. */
  function sectionTurns() { return alwaysScroll && !!(next || prev); }
  function turnSection(dir) {
    var l = dir > 0 ? next : prev;
    if (!l) return;
    var href = l.getAttribute("href");
    location.href = href + (dir < 0 && !(mediaPage && SCROLL_ENDS.test(href)) ? "#end" : "");
  }
  /* Ending pages that scroll: all of them (About the Authors, Colophon, media pages, Liber, Sideways, Bookstream). */
  var SCROLL_ENDS = /^(media-[^\/]*|end-[a-z-]+)\.html$/;
  /* Edge arrows: a strip down each side of the screen that always turns the page, even over the
     picture page, so a thumb holding a tablet (Fire, iPad) can turn pages without reaching for the text.
     The arrows show faintly for a reader's first few turns, then fade out; the strips keep working. */
  var edges = null, EDGE_HINTS = 6;
  function edgeStart() {
    if (edges || !(isChapter || bookPage || sectionTurns())) return;
    root.classList.toggle("lx-sections", sectionTurns());
    var st = document.createElement("style");
    st.textContent =
      ".lx-edge{position:fixed;top:22%;bottom:22%;width:44px;z-index:6;border:0;margin:0;padding:0;background:none;cursor:pointer;display:flex;align-items:center;justify-content:center;color:var(--muted,#777);-webkit-tap-highlight-color:transparent}" +
      ".lx-edge-prev{left:0}" +
      ".lx-edge-next{right:0}" +
      "@media (max-width:599px){.lx-edge{width:22px}}" +
      ".lx-edge span{font:300 2.4rem/1 var(--sans,system-ui,sans-serif);opacity:.5;transition:opacity 1.2s ease}" +
      ".lx-edge:focus-visible span,.lx-edge:hover span{opacity:.8}" +
      "html.lx-edge-quiet .lx-edge span{opacity:0}" +
      "html.lx-scroll:not(.lx-sections) .lx-edge{display:none}" +
      "@media print{.lx-edge{display:none}}";
    document.head.appendChild(st);
    edges = [-1, 1].map(function (dir) {
      var b = el("button", "lx-ui lx-edge " + (dir < 0 ? "lx-edge-prev" : "lx-edge-next"), "<span aria-hidden=\"true\">" + (dir < 0 ? "\u2039" : "\u203A") + "</span>");
      b.type = "button"; b.tabIndex = -1;   /* keys already turn pages; the toolbar arrows are the keyboard's buttons */
      b.setAttribute("aria-label", dir < 0 ? "Previous page" : "Next page");
      b.addEventListener("click", function (e) { e.stopPropagation(); closeSheet(); if (sectionTurns()) turnSection(dir); else go(dir); });
      document.body.appendChild(b);
      return b;
    });
    if (load("liber:edge-turns", 0) >= EDGE_HINTS) root.classList.add("lx-edge-quiet");
  }
  function edgeTurned() {
    if (root.classList.contains("lx-edge-quiet")) return;
    var n = load("liber:edge-turns", 0) + 1;
    save("liber:edge-turns", n);
    if (n >= EDGE_HINTS) root.classList.add("lx-edge-quiet");
  }
  /* Swipes and taps on the facing (picture) page turn pages too, except on the map, the picture strip,
     buttons and links. A tap on the big picture still opens it. */
  function facingInput(pane) {
    var fx = null, fy = 0;
    function skip(t) { return t.closest(".lx-fp-map, .lx-map, .lx-fp-strip, .lx-fp-tabs, a, button, input, video, label"); }
    pane.addEventListener("touchstart", function (e) {
      fx = scrollMode || skip(e.target) && !e.target.closest(".lx-fp-big") ? null : e.touches[0].clientX; fy = e.touches[0].clientY;
    }, { passive: true });
    pane.addEventListener("touchend", function (e) {
      if (fx === null) return;
      var dx = e.changedTouches[0].clientX - fx, dy = e.changedTouches[0].clientY - fy;
      fx = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { e.preventDefault(); closeSheet(); go(dx < 0 ? 1 : -1); }
    });
    /* The big-picture button fills the page; only a tap on the picture itself opens it. */
    pane.addEventListener("click", function (e) {
      var big = e.target.closest(".lx-fp-big"), pic = big && big.querySelector("img, video");
      if (!big || !pic || scrollMode) return;
      var r = pic.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return;
      e.stopPropagation(); e.preventDefault();
      if (openSheet) { closeSheet(); return; }
      go(1);
    }, true);
    pane.addEventListener("click", function (e) {
      if (scrollMode || skip(e.target) || String(window.getSelection())) return;
      if (openSheet) { closeSheet(); return; }
      go(1);
    });
  }
  document.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest(".lx-map")) return;
    if (e.key === "Escape") return closeSheet();
    /* Inside a panel or a form field, keys belong to the control, not to page turning. */
    if (e.target.matches("input, select, textarea") || e.target.closest('[role="dialog"]')) return;
    if (scrollMode && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); main.scrollTop += e.key === "ArrowDown" ? 48 : -48; return; }
    if (["ArrowRight", "PageDown", " "].indexOf(e.key) >= 0) { e.preventDefault(); go(e.shiftKey && e.key === " " ? -1 : 1); }
    if (["ArrowLeft", "PageUp"].indexOf(e.key) >= 0) { e.preventDefault(); go(-1); }
  });
  /* Paged, the page never scrolls: undo any scroll the browser makes (find, focus, text selection).
     Scroll: the chapter scrolls inside main; keep the counter, place and media button in step. */
  var scrollTick = false;
  function unscroll() {
    if (scrollMode) {
      if (main.scrollLeft) main.scrollLeft = 0;
      if (!scrollTick) { scrollTick = true; requestAnimationFrame(function () { scrollTick = false; show(0); }); }
    } else if (main.scrollLeft || main.scrollTop) { main.scrollLeft = 0; main.scrollTop = 0; }
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  }
  main.addEventListener("scroll", unscroll);
  window.addEventListener("scroll", unscroll);
  /* Scrolling by hand while listening stops the page following the voice (the player can jump back). */
  ["wheel", "touchmove"].forEach(function (ev) {
    main.addEventListener(ev, function () { if (scrollMode && listen) listen.moved = true; }, { passive: true });
  });
  /* Scroll: at the end of a chapter, a plain link on to the next one. */
  var bottomNav = document.querySelector(".chapter-nav.bottom");
  if (bottomNav && (next || prev)) {
    var endNav = bottomNav.cloneNode(true);
    endNav.className = "lx-ui lx-end-nav";
    endNav.removeAttribute("aria-label");
    endNav.setAttribute("aria-label", "Next and previous");
    main.appendChild(endNav);
  }
  function setScroll(on) {
    var anchor = currentBlock();
    scrollPref = !!on;
    scrollMode = scrollPref || alwaysScroll;
    save("liber:scroll", scrollPref);
    root.classList.toggle("lx-scroll", scrollMode);
    if (!scrollMode) main.scrollTop = 0;
    layout(); goTo(anchor);
  }

  /* On pages without the toolbar, Previous and Next links still turn pages. */
  function pageLinks(list) {
    list.forEach(function (a) {
      a.addEventListener("click", function (e) { e.preventDefault(); go(a.rel === "prev" ? -1 : 1); });
    });
  }
  pageLinks(document.querySelectorAll(".chapter-nav a[rel]"));
  /* Back after listening on into later chapters: open the chapter the address now names. */
  window.addEventListener("popstate", function () {
    if (softNav && (location.pathname.split("/").pop() || "index.html") !== file) location.reload();
  });
  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { relabel(); placeDock(); relayout(); if (dockMap) dockMap.resize(); }, 120);
  });
  window.addEventListener("hashchange", function () { fromHash(); });

  /* ---------- tabs: one tab per layer ----------
     On by default in every book. ⚙ › Tabs (or ?tabs=0 / ?tabs=1) turns them off or on for this book only, and the
     choice is remembered per book. Text is the clean page;
     a second edition (a translation layer) swaps in at the same place, still in pages; every other tab is a
     panel over the page that shows only what belongs to this chapter, with what is on this page first. */
  var tabsWanted = false;
  (function () {
    var q = /[?&]tabs=([01])/.exec(location.search);
    if (q) save(bookKey + "tabs", q[1] === "1");
    tabsWanted = load(bookKey + "tabs", true) !== false;
  })();
  var tabsBar = null, tabPanel = null, tabNow = "text", tabText = "text", tabMap = null, tabList = [];
  var TAB_ICON = {
    text: '<path d="M5 4h14M5 9h14M5 14h14M5 19h9"/>',
    /* Text with a choice (whose journal, which language): the lines with a chevron that says "pick one". */
    textpick: '<path d="M4 5h16M4 10h16M4 15h9"/><path d="M15 16l3 3 3-3"/>',
    /* Text with nothing to choose: an open book, not a menu icon. */
    textonly: '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13"/>',
    text2: '<path d="M4 5h9M8.5 3v2M6 5c0 4 3 7 6 8M11 5c-1 4-4 7-7 8M13 20l4-9 4 9M14.5 17h5"/>',
    map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14 M15 6v14"/>',
    pictures: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-5 4 4 3-3 4 4"/>',
    notes: '<path d="M5 3h10l4 4v14H5z M15 3v4h4 M8 11h8 M8 15h8"/>',
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><circle cx="17" cy="9" r="2.3"/><path d="M16 14c3 0 5 2 5 5"/>',
    wiki: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18"/>',
    glossary: '<path d="M6 3h12v18H6a2 2 0 01-2-2V5a2 2 0 012-2z M4 17a2 2 0 012-2h12 M9 12l2.5-6 2.5 6 M9.8 10h3.4"/>',
    timeline: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    money: '<path d="M15 6.5c-.8-1-2-1.5-3.3-1.5C9.6 5 8.5 6.3 8.5 8c0 4 0 6-2 9.5h9.5 M6.5 12h7"/>',
    mynotes: '<path d="M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17 M8 3v4 M16 3v4 M7.5 14h2 M11 14h2 M14.5 14h2 M7.5 17h2 M11 17h2"/>'
  };
  function tabIcon(k) {
    return '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + TAB_ICON[k] + "</svg>";
  }
  function inChapter(at) { var p = at && document.getElementById(at); return p && section.contains(p) ? p : null; }
  /* The tabs this book can show, in a fixed order: Text, the other edition, Map, Pictures, Notes, then the rest. */
  function tabsFor() {
    var ls = (manifest && manifest.layers || []).filter(usable), out = [{ id: "text", key: "text", label: "Text", textLike: true }];
    if (journey) {
      /* One Text tab; its menu picks whose entries to read (all journals, Lewis, Clark…), instead of one tab per keeper. */
      if (hereKeepers().length > 1) { out[0].whoMenu = true; out[0].menu = true; }
      out.push({ id: "map", key: "map", label: "Map" });
      if (layerData.plates && layerData.plates.items.length) out.push({ id: "pictures", key: "pictures", label: "Pictures" });
      out.push({ id: "calendar", key: "calendar", label: "Calendar" });
      return out;
    }
    function first(test) { return ls.filter(test)[0]; }
    var tr = first(function (l) { return kindOf(l.id) === "translation"; });
    var eds = ls.filter(function (l) { return kindOf(l.id) === "translation"; });
    if (eds.length > 1) {
      var edOn = editionOn(eds);
      out.push({ id: "text2", key: "text2", layer: (edOn || eds[0]).id, label: edOn ? edOn.badge || edOn.title : "Language", textLike: true, menu: true });
    } else if (tr) out.push({ id: "text2", key: "text2", layer: tr.id, label: tr.badge || tr.title || "Text 2", textLike: true });
    if (layerInfo("places")) out.push({ id: "map", key: "map", label: "Map" });
    if (layerInfo("plates")) out.push({ id: "pictures", key: "pictures", label: "Pictures" });
    /* A journey book's chapters before the first day (Lewis and Clark's opening essays) keep the Calendar, in the same place. */
    if (journeyCal) out.push({ id: "calendar", key: "calendar", label: "Calendar" });
    var notes = ls.filter(function (l) { return kindOf(l.id) === "notes"; });
    if (notes.length) out.push({ id: "notes", key: "notes", label: "Notes", layers: notes.map(function (l) { return l.id; }) });
    if (layerInfo("people")) out.push({ id: "people", key: "people", label: "People" });
    /* Every wiki-kind layer (Wikipedia links, a glossary) feeds one Glossary tab, shown only while one of them is on. */
    var wks = ls.filter(function (l) { return kindOf(l.id) === "wiki"; }).map(function (l) { return l.id; });
    if (wks.length) out.push({ id: "wiki", key: "glossary", layer: wks[0], layers: wks, label: "Glossary", onlyWhenOn: true });
    if (layerInfo("timeline")) out.push({ id: "timeline", key: "timeline", label: layerInfo("timeline").clock ? "Days" : "Timeline" });
    if (layerInfo("money")) out.push({ id: "money", key: "money", label: "Money" });
    if (myNotes().length && !hides("notes")) out.push({ id: "mynotes", key: "mynotes", label: "My notes" });
    return out;
  }
  function tabsStyle() {
    var st = document.createElement("style");
    st.textContent =
      ".lx-tabs{flex:none;display:flex;gap:0;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;border-top:1px solid var(--rule,#ccc);background:var(--paper,#fff);padding:0 max(.25rem,env(safe-area-inset-left)) max(.3rem,env(safe-area-inset-bottom));font-family:var(--sans,system-ui,sans-serif);z-index:6;position:relative}" +
      ".lx-tabs::-webkit-scrollbar{display:none}" +
      ".lx-tabs button{flex:1 0 auto;min-width:3.9rem;display:flex;flex-direction:column;align-items:center;gap:.1rem;padding:.4rem .35rem .2rem;border:0;background:none;color:var(--muted,#777);font:500 .68rem/1.1 var(--sans,system-ui,sans-serif);cursor:pointer;position:relative;border-top:2px solid transparent;margin-top:-1px}" +
      ".lx-tabs button.lx-tab-fixed{cursor:default;color:var(--muted,#777);border-top-color:transparent!important;font-weight:500}" +
      ".lx-tabs button.lx-empty{display:none}" +
      ".lx-tabs button.lx-dot{color:var(--ink,#222)}" +
      ".lx-tabs button:focus-visible{outline:2px solid var(--accent,#7a2e2a);outline-offset:-3px}" +
      ".lx-tabs.lx-more-r{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 2.6rem),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 2.6rem),transparent)}" +
      ".lx-tabs.lx-more-l{-webkit-mask-image:linear-gradient(90deg,transparent,#000 2.6rem);mask-image:linear-gradient(90deg,transparent,#000 2.6rem)}" +
      ".lx-tabs.lx-more-l.lx-more-r{-webkit-mask-image:linear-gradient(90deg,transparent,#000 2.6rem,#000 calc(100% - 2.6rem),transparent);mask-image:linear-gradient(90deg,transparent,#000 2.6rem,#000 calc(100% - 2.6rem),transparent)}" +
      ".lx-tabs button[aria-selected=true]{color:var(--accent,#7a2e2a);border-top-color:var(--accent,#7a2e2a);font-weight:700}" +
      ".lx-tabs button.lx-dot::after{content:'';position:absolute;top:.35rem;left:calc(50% + .55rem);width:.42rem;height:.42rem;border-radius:50%;background:var(--accent,#7a2e2a)}" +
      "@media (max-width:430px){.lx-tabs button{flex:1 1 auto;min-width:0;padding-left:.15rem;padding-right:.15rem;letter-spacing:-.01em}}" +
      "@media (min-width:1000px){.lx-tabs:not(.lx-fp-tabs){justify-content:center}.lx-tabs:not(.lx-fp-tabs) button{flex:0 1 7.5rem}}" +
      ".lx-tabs-on .page-count{padding-bottom:.25rem}" +
      "@media (min-width:900px){.lx-tabs-on .lx-dock{bottom:var(--dock-bottom,0)}}" +
      ".lx-tabs-on .lx-bar .lx-media{display:none}" +
      ".lx-tabpanel{position:fixed;left:0;right:0;z-index:5;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;background:var(--paper,#fff);font-family:var(--sans,system-ui,sans-serif);color:var(--ink,inherit)}" +
      ".lx-tabpanel .lx-tp{max-width:680px;margin:0 auto;padding:.9rem 1.1rem 2rem}" +
      ".lx-tp h2{font:700 1.05rem/1.3 var(--sans,system-ui,sans-serif);margin:.2rem 0 .1rem}" +
      ".lx-tp .lx-tp-sub{color:var(--muted,#777);font-size:.8rem;margin:0 0 .9rem}" +
      ".lx-tp .lx-tp-sub .lx-ai{font-weight:600}" +
      ".lx-tp-item{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid var(--rule,#ddd);background:none;color:inherit;font:inherit;padding:.75rem 0;cursor:pointer}" +
      ".lx-tp-item:last-child{border-bottom:0}" +
      ".lx-tp-item q,.lx-tp-item .lx-tp-q{display:block;font:italic 1rem/1.4 var(--serif,Georgia,serif);color:var(--muted,#666);margin-bottom:.2rem;quotes:'“' '”'}" +
      ".lx-tp-item strong{display:block;font-size:.98rem;margin-bottom:.15rem}" +
      ".lx-tp-item p{margin:0;font-size:.92rem;line-height:1.45}" +
      ".lx-tp-item .lx-tp-go{display:inline-block;margin-top:.35rem;color:var(--accent,#7a2e2a);font-size:.8rem;font-weight:600}" +
      ".lx-tp-here{font:700 .62rem/1 var(--sans,system-ui,sans-serif);letter-spacing:.08em;text-transform:uppercase;color:var(--accent,#7a2e2a);margin:0 0 .3rem;display:block}" +
      ".lx-tp-now{background:color-mix(in srgb,var(--accent,#7a2e2a) 7%,transparent);border-radius:.5rem;padding-left:.6rem;padding-right:.6rem;border-bottom-color:transparent;margin-bottom:.15rem}" +
      ".lx-tp-later{opacity:.55}" +
      ".lx-tp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:.8rem}" +
      ".lx-tp-grid figure{margin:0;cursor:pointer}" +
      ".lx-tp-grid img{width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:.35rem;background:var(--rule,#eee);display:block}" +
      ".lx-tp-grid figcaption{font-size:.78rem;line-height:1.3;margin-top:.3rem}" +
      ".lx-tp-grid figure.lx-tp-now{padding:.35rem}" +
      ".lx-tp-film{position:relative;display:block}" +
      ".lx-tp-film::after{content:'\\25B6  Film';position:absolute;left:.4rem;bottom:.4rem;padding:.15rem .45rem;border-radius:.3rem;background:rgba(0,0,0,.65);color:#fff;font:600 .7rem/1.2 var(--sans,system-ui,sans-serif);pointer-events:none}" +
      ".lx-tp-map{height:52vh;height:52dvh;min-height:220px;border-radius:.5rem;overflow:hidden;margin-bottom:.6rem}" +
      ".lx-tp-empty{color:var(--muted,#777);font-size:.92rem;padding:1rem 0}" +
      "p.lx-flashp{animation:lx-flashp 1.8s ease-out}" +
      "@keyframes lx-flashp{0%,40%{background:color-mix(in srgb,var(--accent,#7a2e2a) 16%,transparent)}100%{background:transparent}}" +
      ".lx-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.25rem}" +
      ".lx-cal>span{font-size:.68rem;color:var(--muted,#777);text-align:center;padding-bottom:.2rem}" +
      ".lx-cal-d{position:relative;min-width:0;min-height:3.4rem;border:1px solid var(--rule,#ddd);border-radius:.45rem;background:none;color:inherit;font:inherit;padding:.25rem;display:flex;flex-direction:column;align-items:flex-start;justify-content:space-between;cursor:pointer}" +
      ".lx-cal-d b{font-size:.95rem}" +
      ".lx-cal-d span{display:flex;gap:1px;flex-wrap:wrap}" +
      ".lx-cal-d i{font:700 .52rem/1 var(--sans,system-ui,sans-serif);font-style:normal;color:var(--accent,#7a2e2a)}" +
      ".lx-cal-d em{position:absolute;top:.35rem;right:.35rem;width:.4rem;height:.4rem;border-radius:50%;background:var(--accent,#7a2e2a)}" +
      ".lx-cal-now{border:2px solid var(--accent,#7a2e2a);background:color-mix(in srgb,var(--accent,#7a2e2a) 8%,transparent)}" +
      ".lx-cal-none{opacity:.35}" +
      ".lx-cal-away{border-style:dashed}" +
      ".lx-cal-away b{color:var(--muted,#777)}" +
      ".lx-cal-bar{display:flex;align-items:center;justify-content:space-between;gap:.5rem;margin:0 0 .6rem}" +
      ".lx-cal-bar strong{font-size:1rem}" +
      ".lx-cal-step{width:2.4rem;height:2.4rem;border:1px solid var(--rule,#ddd);border-radius:50%;background:none;color:inherit;font:600 1.3rem/1 var(--sans,system-ui,sans-serif);cursor:pointer}" +
      ".lx-cal-step:disabled{opacity:.3;cursor:default}" +
      ".lx-tp-foot{margin-top:1rem;font-size:.85rem}" +
      ".lx-tp-foot a{color:var(--accent,#7a2e2a);font-weight:600;text-decoration:none}";
    document.head.appendChild(st);
  }
  function startTabs() {
    if ((!tabsWanted && !facingBook()) || !isChapter || !manifest || tabsBar) return;
    loadJourney().then(function () {
      if (held) {   /* swap the held room for the real thing in one step, so nothing re-flows in between */
        var was = keepBlock(), two = held.facing;
        dropShape();
        if (two && facingWanted() && facingTabs().length) root.classList.add("lx-facing"), root.classList.toggle("lx-facing-left", facingSide === "left"), facingStyle(), holdFacing = true;
        if (tabsWanted) buildTabs(was);
        holdFacing = false;
        facingCheck(was);
        if (!facing) { root.classList.remove("lx-facing", "lx-facing-left"); layoutAt(was); }
      } else {
        if (tabsWanted) buildTabs();
        facingCheck();
      }
      saveShape();
      /* A link can open a layer: ch-012.html?tab=pictures#d1804-08-30 (the journey map's tab bar uses this). */
      var want = params.get("tab");
      if (want && want !== tabNow && tabList.some(function (t) { return t.id === want; })) openTab(want);
    });
  }
  /* A tab tied to a layer the reader can switch off (the Glossary) hides while that layer is off. */
  function syncLayerTabs() {
    if (!tabsBar) return;
    tabList.forEach(function (t) {
      var mine = t.id === "mynotes";
      if (!t.onlyWhenOn && !mine) return;
      var b = tabsBar.querySelector('[data-tab="' + t.id + '"]'), on = mine ? !hides("notes") : (t.layers || [t.layer]).some(isOn);
      if (b) b.style.display = on ? "" : "none";
      if (!on && tabNow === t.id) openTab(tabText);
    });
  }
  function buildTabs(at) {
    if (tabsBar) return;
    tabList = tabsFor();
    if (tabList.length < 2) return;
    /* The bar takes room from the page, so the text reflows: keep the reader's place (a shared link's paragraph first). */
    var hashEl = hashIds()[0] && document.getElementById(hashIds()[0]);
    var keep = at || (hashEl && onThisPage(hashEl) ? hashEl : currentBlock());
    tabsStyle();
    root.classList.add("lx-tabs-on");
    tabsBar = el("nav", "lx-ui lx-tabs");
    tabsBar.setAttribute("role", "tablist"); tabsBar.setAttribute("aria-label", "Layers");
    if (!section.id) section.id = "lx-text";
    tabList.forEach(function (t) {
      var b = el("button", "", tabIcon(t.key) + "<span>" + esc(t.label) + (t.menu ? '<span class="lx-caret" aria-hidden="true">▾</span>' : "") + "</span>");
      b.type = "button"; b.setAttribute("role", "tab"); b.dataset.tab = t.id; b.id = "lx-tab-" + t.id;
      if (t.menu) { langStyle(); b.setAttribute("aria-haspopup", "menu"); b.setAttribute("aria-expanded", "false"); }
      b.setAttribute("aria-controls", t.textLike ? section.id : "lx-tabpanel");
      b.addEventListener("click", function () { if (!b.classList.contains("lx-tab-fixed")) openTab(t.id, true); });
      tabsBar.appendChild(b);
    });
    /* The tabs pattern: one tab in the Tab order (the selected one); Left/Right, Home/End move between tabs,
       Enter or Space opens the one with focus. */
    tabsBar.addEventListener("keydown", function (e) {
      var bs = [].slice.call(tabsBar.querySelectorAll("[role=tab]:not(.lx-empty)")), i = bs.indexOf(document.activeElement), to = -1;
      if (i < 0) return;
      if (e.key === "ArrowRight") to = (i + 1) % bs.length;
      else if (e.key === "ArrowLeft") to = (i - 1 + bs.length) % bs.length;
      else if (e.key === "Home") to = 0;
      else if (e.key === "End") to = bs.length - 1;
      else { if (e.key === " " || e.key === "Enter") e.stopPropagation(); return; }   /* the button opens its tab; the page does not turn */
      e.preventDefault(); e.stopPropagation();
      bs.forEach(function (b, k) { b.tabIndex = k === to ? 0 : -1; });
      bs[to].focus();
      if (bs[to].scrollIntoView) bs[to].scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    tabsBar.addEventListener("scroll", tabFade, { passive: true });
    document.body.appendChild(tabsBar);
    layoutAt(keep);
    placeDock();
    var tr = tabList.filter(function (t) { return t.id === "text2"; })[0];
    tabNow = tabText = tr && (tr.menu ? editionOn() : isOn(tr.layer)) ? "text2" : "text";
    var who = journey && load(bookKey + "who", "");
    if (who && hereKeepers().indexOf(who) >= 0) { setWho(who); relabelWho(who); }
    syncLayerTabs();
    markTabs();
    textTabLook();
    relayout();
    tabEmpties();
  }
  /* The Text tab shows whether it offers a choice: lines with a chevron (and ▾) when it opens a menu
     (whose journal, which language), an open book when there is only the one text. Alone on its bar
     (facing pages put Pictures and Map on the other page) and with no choice, it is a quiet label, not a button. */
  function textTabLook() {
    if (!tabsBar) return;
    var t = tabList.filter(function (x) { return x.id === "text"; })[0], b = tabsBar.querySelector('[data-tab="text"]');
    if (!t || !b) return;
    var pick = !!t.menu || tabList.some(function (x) { return x.id === "text2"; });
    var others = tabList.filter(function (x) { return x.id !== "text" && !(facing && FACING_MEDIA[x.id]); }).length;
    var svg = b.querySelector("svg"), fresh = document.createElement("span");
    fresh.innerHTML = tabIcon(pick ? "textpick" : "textonly");
    if (svg) svg.replaceWith(fresh.firstChild);
    var fixed = !pick && !others;
    b.classList.toggle("lx-tab-fixed", fixed);
    if (fixed) { b.setAttribute("aria-disabled", "true"); b.title = "Only one text here"; }
    else { b.removeAttribute("aria-disabled"); b.title = pick ? "Choose what to read" : ""; }
  }
  function markTabs() {
    if (!tabsBar) return;
    var focusIn = tabsBar.contains(document.activeElement);
    tabsBar.querySelectorAll("[data-tab]").forEach(function (b) {
      var on = b.dataset.tab === tabNow;
      b.setAttribute("aria-selected", String(on));
      if (!focusIn || on) b.tabIndex = on ? 0 : -1;
      if (on && b.scrollIntoView && tabsBar.scrollWidth > tabsBar.clientWidth) b.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    tabFade();
  }
  /* Fade the edge of the bar that has more tabs past it. */
  function tabFade() {
    if (!tabsBar) return;
    var x = Math.abs(tabsBar.scrollLeft), more = tabsBar.scrollWidth - tabsBar.clientWidth;
    tabsBar.classList.toggle("lx-more-l", more > 2 && x > 2);
    tabsBar.classList.toggle("lx-more-r", more > 2 && x < more - 2);
  }
  /* Every layer tab is in one of three states, the same in every book:
       regular – the layer has something here (what the tab shows when opened);
       bright  – that something changed from the previous page (a new picture, a new stop on the map, new notes or names);
       empty   – nothing here: the icon is not drawn, but its slot stays, so the tabs never move from page to page.
     Text, a second edition and the Calendar are always regular. */
  var tabHas = {}, tabSigNow = { key: null, sigs: {} }, tabSigPrev = {};
  function tabEmpty(t, ds) {
    var d = ds[0];
    if (t.id === "text" || t.who) return false;
    if (!d) return false;
    if (t.id === "people") return !mentioned(d).length;
    if (t.id === "wiki") return !ds.some(function (x) { return x && mentioned(x).length; });
    if (t.id === "timeline") return !(d.items || []).some(function (it) { return it.ch === chapterNo; });
    if (t.id === "notes") return !ds.some(function (x) { return x && chapterItems(x).length; });
    return !chapterItems(d).length;
  }
  function tabEmpties() {
    if (!tabsBar || journey) return;
    tabList.forEach(function (t) {
      if ((t.textLike && t.id !== "text2") || t.id === "calendar") return;
      var ids = t.layers || [t.layer || (t.id === "map" ? "places" : t.id === "pictures" ? "plates" : t.id)];
      Promise.all(ids.map(getLayer)).then(function (ds) { tabHas[t.id] = !tabEmpty(t, ds); tabDots(); });
    });
  }
  /* What a tab has on this page, as a short key: the items anchored here, the camp on the map, the names
     mentioned. "" when the page has nothing of its own for it. */
  function tabSigs() {
    var sigs = {}, onPg = function (d) { return chapterItems(d).filter(function (x) { return x.now; }).map(function (x) { return x.i; }).join(","); };
    if (layerData.plates) sigs.pictures = onPg(layerData.plates);
    if (journey) { var day = journeyDay(nowDate()); sigs.map = day && day.place || ""; }
    else if (layerData.places) sigs.map = (layerData.places.items || []).map(function (it, i) { var p = inChapter(it.at); return p && it.kind !== "scene" && onThisPage(p) ? i : -1; })
      .filter(function (i) { return i >= 0; }).join(",");
    var pageText = null;
    function named(d) {
      if (pageText === null) pageText = norm([].slice.call(blocks()).filter(onThisPage).map(function (b) { return b.textContent; }).join(" "));
      return mentioned(d).filter(function (x) {
        return (x.it.names || [x.it.name]).some(function (n) { return n && new RegExp("\\b" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+") + "\\b").test(pageText); });
      }).map(function (x) { return x.i; }).join(",");
    }
    tabList.forEach(function (t) {
      if (t.id === "notes") sigs.notes = t.layers.map(function (id) { return layerData[id] ? onPg(layerData[id]) : ""; }).filter(Boolean).join("|");
      else if (t.id === "people" && layerData.people) sigs.people = named(layerData.people);
      else if (t.id === "wiki") sigs.wiki = t.layers.map(function (id) { return layerData[id] && isOn(id) ? named(layerData[id]) : ""; }).filter(Boolean).join("|");
      else if ((t.id === "money" || t.id === "timeline") && layerData[t.id]) sigs[t.id] = onPg(layerData[t.id]);
    });
    return sigs;
  }
  function tabDots() {
    if ((!tabsBar && !facing) || !ready) return;
    var key = scrollMode ? ((currentBlock() || {}).id || "") : String(page), sigs = tabSigs();
    if (tabSigNow.key !== key) { if (tabSigNow.key !== null) tabSigPrev = tabSigNow.sigs; tabSigNow = { key: key, sigs: sigs }; }
    else tabSigNow.sigs = sigs;
    function paint(b, id, selected) {
      /* On the facing page, Pictures and Map are never blank (it falls back to an earlier picture or the map). */
      var has = id === "text" || id === "text2" || id === "calendar" || !!journey || (facing && FACING_MEDIA[id]) || tabHas[id] === true;   /* hidden until its layer has loaded */
      var bright = has && !selected && !!sigs[id] && sigs[id] !== tabSigPrev[id];
      b.classList.toggle("lx-empty", !has && !selected);
      b.classList.toggle("lx-dot", bright);
      if (!has && !selected) { b.setAttribute("aria-hidden", "true"); b.tabIndex = -1; }
      else b.removeAttribute("aria-hidden");
      if (bright) b.setAttribute("aria-description", "New on this page"); else b.removeAttribute("aria-description");
    }
    if (tabsBar) tabsBar.querySelectorAll("[data-tab]").forEach(function (b) { paint(b, b.dataset.tab, b.dataset.tab === tabNow); });
    if (facing) facing.bar.querySelectorAll("[data-fp]").forEach(function (b) { paint(b, b.dataset.fp, b.dataset.fp === facing.now); });
    tabFade();   /* empty tabs leave the bar, so its width changes: refresh the edge fades */
  }
  function placePanel() {
    if (!tabPanel) return;
    var top = main.getBoundingClientRect().top, bottom = tabsBar.getBoundingClientRect().top;
    tabPanel.style.top = top + "px";
    tabPanel.style.height = Math.max(120, bottom - top) + "px";
  }
  function closePanel() {
    if (tabMap) { tabMap.destroy(); tabMap = null; }
    if (tabPanel) { tabPanel.remove(); tabPanel = null; }
  }
  function openTab(id, tapped) {
    if (facing && FACING_MEDIA[id]) { save(bookKey + "facing-pick", id); facingShow(id); return; }   /* pictures and map live on the facing page */
    var t = tabList.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    closeSheet();
    var tr = tabList.filter(function (x) { return x.id === "text2"; })[0];
    if (t.whoMenu) {   /* Text with a keeper menu: from another tab, back to the text; on the text, the menu */
      if (tapped && tabNow === id) { whoMenu(); return; }
      closeLangMenu(); closePanel(); tabNow = tabText = id; markTabs(); relayout(); tabDots(); return;
    }
    if (t.menu && tapped) { langMenu(); return; }
    if (t.menu) { closeLangMenu(); closePanel(); tabNow = tabText = id; markTabs(); relayout(); tabDots(); return; }
    closeLangMenu();
    if (t.textLike && tr && tr.menu) {   /* Text: back to the original edition */
      closePanel();
      tabNow = tabText = id; markTabs();
      (editionOn() ? chooseEdition("") : Promise.resolve()).then(function () { relabelLang(); relayout(); tabDots(); });
      return;
    }
    if (t.textLike) {
      closePanel();
      tabNow = tabText = id; markTabs();
      var want = id === "text2";
      var job = tr && isOn(tr.layer) !== want ? setLayer(tr.layer, want) : Promise.resolve();
      job.then(function () { if (journey) { save(bookKey + "who", t.who || ""); setWho(t.who || ""); } else relayout(); tabDots(); });
      return;
    }
    var anchor = currentBlock(), last = lastBlock();
    tabNow = id; markTabs(); tabDots();
    closePanel();
    tabPanel = el("div", "lx-ui lx-tabpanel", '<div class="lx-tp"></div>');
    tabPanel.setAttribute("role", "tabpanel"); tabPanel.id = "lx-tabpanel"; tabPanel.setAttribute("aria-labelledby", "lx-tab-" + id); tabPanel.tabIndex = -1;
    document.body.appendChild(tabPanel);
    placePanel();
    var box = tabPanel.querySelector(".lx-tp");
    var head = '<h2>' + esc(chapterLabel() || "This chapter") + "</h2>";
    var ids = t.layers || [t.layer || (id === "map" ? "places" : id === "pictures" ? "plates" : id)];
    (journey ? Promise.resolve([id === "pictures" ? layerData.plates : journey]) : id === "calendar" ? Promise.resolve([journeyCal]) : Promise.all(ids.map(getLayer))).then(function (ds) {
      if (!tabPanel || tabNow !== id) return;
      var d = ds[0];
      if (!d) { box.innerHTML = head + '<p class="lx-tp-empty">This layer could not load.</p>'; return; }
      var by = '<p class="lx-tp-sub">' + esc(t.label) + (d.ai ? ' · <span class="lx-ai">AI-written</span>' : "") + "</p>";
      TAB_PANELS[id](box, head + by, ds, { anchor: anchor, last: last, t: t });
    });
  }
  /* The Language tab: a short menu above it (Original and each edition), instead of one tab per language. */
  var langMenuBox = null, menuTab = "text2";
  function relabelLang() {
    var t = tabList.filter(function (x) { return x.menu && !x.whoMenu; })[0], b = t && tabsBar && tabsBar.querySelector('[data-tab="text2"]');
    if (!b) return;
    var on = editionOn();
    t.label = on ? on.badge || on.title : "Language"; if (on) t.layer = on.id;
    b.querySelector("span").firstChild.nodeValue = t.label;
  }
  function closeLangMenu(back) {
    if (!langMenuBox) return;
    langMenuBox.remove(); langMenuBox = null;
    document.removeEventListener("pointerdown", langOutside, true);
    var b = tabsBar && tabsBar.querySelector('[data-tab="' + menuTab + '"]');
    if (b) { b.setAttribute("aria-expanded", "false"); if (back) b.focus(); }
  }
  function langOutside(e) {
    if (langMenuBox && !langMenuBox.contains(e.target) && !(e.target.closest && e.target.closest('[data-tab="' + menuTab + '"]'))) closeLangMenu();
  }
  function langMenu() {
    if (langMenuBox) { closeLangMenu(true); return; }
    var eds = editions(true), on = editionOn(eds);
    var opts = [{ id: "", label: originalName() }].concat(eds.map(function (l) { return { id: l.id, label: l.badge || l.title, lang: l.lang }; }));
    var about = editionAbout(eds, on);
    tabMenu("text2", "Language", opts, on ? on.id : "", about ? '<div class="lx-lm-ai">' + about + "</div>" : "", function (id) {
      closePanel();
      tabNow = tabText = id ? "text2" : "text"; markTabs();
      chooseEdition(id).then(function () { relabelLang(); relayout(); tabDots(); });
    });
  }
  /* The Text tab of a journal: whose entries to read. */
  function relabelWho(k) {
    var b = tabsBar && tabsBar.querySelector('[data-tab="text"]');
    if (b) b.querySelector("span").firstChild.nodeValue = k ? k.charAt(0).toUpperCase() + k.slice(1) : "Text";
  }
  function chooseWho(k) { save(bookKey + "who", k); setWho(k); relabelWho(k); }
  function whoMenu() {
    if (langMenuBox) { closeLangMenu(true); return; }
    var opts = [{ id: "", label: "All journals" }].concat(hereKeepers().map(function (k) { return { id: k, label: k.charAt(0).toUpperCase() + k.slice(1) }; }));
    var on = load(bookKey + "who", "") || "";
    tabMenu("text", "Journal", opts, hereKeepers().indexOf(on) >= 0 ? on : "", "", function (k) { chooseWho(k); tabDots(); });
  }
  /* A short menu above a tab (one choice from a list), instead of one tab per choice. */
  function tabMenu(tab, heading, opts, curId, foot, pick) {
    langStyle();
    menuTab = tab;
    var b = tabsBar.querySelector('[data-tab="' + tab + '"]');
    langMenuBox = el("div", "lx-ui lx-langmenu", '<div class="lx-lm-h" id="lx-lm-h">' + esc(heading) + "</div>" +
      opts.map(function (o) {
        return '<button type="button" role="menuitemradio" data-ed="' + esc(o.id) + '" aria-checked="' + (o.id === curId) + '" tabindex="-1"' + (o.lang ? ' lang="' + esc(o.lang) + '"' : "") + ">" + esc(o.label) + "</button>";
      }).join("") + foot);
    langMenuBox.setAttribute("role", "menu"); langMenuBox.setAttribute("aria-labelledby", "lx-lm-h");
    document.body.appendChild(langMenuBox);
    var r = b.getBoundingClientRect(), w = langMenuBox.offsetWidth;
    langMenuBox.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
    langMenuBox.style.bottom = (innerHeight - r.top + 6) + "px";
    b.setAttribute("aria-expanded", "true");
    var items = [].slice.call(langMenuBox.querySelectorAll("[data-ed]"));
    items.forEach(function (x) {
      x.addEventListener("click", function () {
        closeLangMenu(true);
        pick(x.dataset.ed);
      });
    });
    langMenuBox.addEventListener("keydown", function (e) {
      var i = items.indexOf(document.activeElement), to = -1;
      if (e.key === "ArrowDown") to = (i + 1) % items.length;
      else if (e.key === "ArrowUp") to = (i - 1 + items.length) % items.length;
      else if (e.key === "Home") to = 0;
      else if (e.key === "End") to = items.length - 1;
      else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); closeLangMenu(true); }
      else { if (e.key === " " || e.key === "Enter") e.stopPropagation(); return; }
      e.stopPropagation();
      if (to >= 0) { e.preventDefault(); items[to].focus(); }
    });
    var cur = items.filter(function (x) { return x.getAttribute("aria-checked") === "true"; })[0] || items[0];
    setTimeout(function () { cur.focus(); }, 0);
    document.addEventListener("pointerdown", langOutside, true);
  }
  /* Back to the text at a paragraph, with a short flash so the eye finds it. */
  function backTo(p) {
    if (!p) return;
    openTab(journey && !p.getClientRects().length ? "text" : tabText);
    if (journey && !p.getClientRects().length) { save(bookKey + "who", ""); relabelWho(""); section.querySelectorAll("section.day, article.entry").forEach(function (x) { x.style.display = ""; }); relayout(); }
    setTimeout(function () {
      goTo(p);
      p.classList.add("lx-flashp");
      setTimeout(function () { p.classList.remove("lx-flashp"); }, 1800);
    }, 80);
  }
  function hereTag(now) { return now ? '<span class="lx-tp-here">On this page</span>' : ""; }
  /* Items of a layer that sit in this chapter, those on this page first, then in reading order. */
  function chapterItems(d) {
    var out = [];
    (d.items || []).forEach(function (it, i) { var p = inChapter(it.at); if (p) out.push({ it: it, i: i, p: p, now: onThisPage(p) }); });
    return out;
  }
  function nowFirst(list) { return list.filter(function (x) { return x.now; }).concat(list.filter(function (x) { return !x.now; })); }
  function mentioned(d) {
    var text = norm(section.textContent);
    return (d.items || []).map(function (it, i) { return { it: it, i: i }; }).filter(function (x) {
      return inScope(x.it, d) && (x.it.names || [x.it.name]).some(function (n) {
        return n && new RegExp("\\b" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+") + "\\b").test(text);
      });
    });
  }
  function onPage(names) {
    var list = blocks();
    for (var i = 0; i < list.length; i++) {
      if (!onThisPage(list[i])) continue;
      var t = norm(list[i].textContent);
      if (names.some(function (n) { return n && new RegExp("\\b" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+") + "\\b").test(t); })) return true;
    }
    return false;
  }
  function itemsHtml(list, row) { return list.length ? list.map(row).join("") : '<p class="lx-tp-empty">Nothing in this chapter.</p>'; }
  function hookGo(box, list) {
    box.querySelectorAll("[data-go]").forEach(function (b) { b.addEventListener("click", function () { backTo(list[+b.dataset.go].p); }); });
  }
  /* ---------- journey books (a journal kept day by day, with journey/route.json) ----------
     A Text tab that picks the journal keeper (all, Lewis, Clark…), a map that follows the camps, the day's pictures, and a calendar. */
  var journey = null, journeyCal = null;   /* journeyCal: the route, kept only for the Calendar, on a chapter with no days */
  var journeySites = null;   /* settles once the sites and campgrounds are in, or have failed */
  function loadJourney() {
    if (!section.querySelector("section.day[id^='d']")) {
      if (!facingBook()) return Promise.resolve(null);
      return fetch("journey/route.json").then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j && j.all && j.all.length) journeyCal = j; return null; }).catch(function () { return null; });
    }
    return ask("journey/route.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.days) return null;
      journey = j;
      journeyPlates();
      /* A book may add sites to visit today (journey/sites.json): the map then offers a "Today" view. */
      if (!j.sites) return j;
      /* Only the map needs these, so the tabs and the facing page do not wait for them. */
      journeySites = fetch("journey/" + j.sites).then(function (r) { return r.ok ? r.json() : null; }).then(function (t) {
        if (t && t.sites) journey.today = t;
        /* …and the nearest campground today to each camp (journey/campgrounds.json), shown on the same view. */
        if (!t || !j.campgrounds) return j;
        return fetch("journey/" + j.campgrounds).then(function (r) { return r.ok ? r.json() : null; }).then(function (c) {
          if (c && c.campgrounds) journey.campgrounds = c;
          return j;
        });
      }).catch(function () { return j; });
      return j;
    }).catch(function () { return null; });
  }
  function journeyToday(now) {
    var t = journey.today, c = journey.campgrounds;
    if (!t) return null;
    var dayHref = function (date) { var day = journeyDay(date); return day && day.h ? "ch-" + ("00" + day.ch).slice(-3) + ".html#" + day.h : null; };
    return { ai: t.ai, bookLabel: t.bookLabel, basemaps: t.basemaps, sites: t.sites.map(function (x) {
      var o = {}, href = dayHref(x.date);
      Object.keys(x).forEach(function (k) { o[k] = x[k]; });
      if (href) { o.href = href; o.when = niceDate(x.date); }
      return o;
    }), campgrounds: c ? { by: c.by, credit: c.credit, list: c.campgrounds.map(function (x) {
      /* Each campground lists the camps it is nearest to; the one for the page's own day is marked. */
      var o = {}, first = x.camps[0];
      Object.keys(x).forEach(function (k) { o[k] = x[k]; });
      o.camps = x.camps.map(function (k) { return { date: k.date, km: k.km, when: niceDate(k.date), href: dayHref(k.date) }; });
      o.now = !!(now && x.camps.some(function (k) { return k.date === now.date; }));
      if (o.now) { o.nowCamp = o.camps.filter(function (k) { return k.date === now.date; })[0]; o.nowFrom = now.camp; }
      o.first = first;
      return o;
    }) } : null };
  }
  /* Keepers with at least one entry in this chapter: a journal with nothing here is never offered (it would be a blank page).
     A reader's pick of such a keeper is kept for later chapters; here the text shows all journals. */
  function hereKeepers() {
    var here = {};
    section.querySelectorAll("article.entry[data-who]").forEach(function (a) { a.dataset.who.split("-and-").forEach(function (k) { here[k] = 1; }); });
    return keepers().filter(function (k) { return here[k]; });
  }
  function keepers() {
    var n = {};
    (journey.all || []).forEach(function (d) { (d.who || []).forEach(function (w) { w.toLowerCase().split(" and ").forEach(function (k) { k = k.trim(); if (k) n[k] = (n[k] || 0) + 1; }); }); });
    var first = ["lewis", "clark"];
    return Object.keys(n).filter(function (k) { return n[k] >= 10; }).sort(function (a, b) {
      var ia = first.indexOf(a), ib = first.indexOf(b);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib);
      return n[b] - n[a];
    });
  }
  function dayOf(b) { var s = b && b.closest && b.closest("section.day"); return s || section.querySelector("section.day"); }
  /* One journal keeper at a time: other keepers' entries, and days with none of theirs, step aside (never removed). */
  function setWho(k) {
    var anchor = dayOf(currentBlock());
    /* A day that starts on this page is the place to keep (the page's first block may be the day before's tail). */
    if (!scrollMode) Array.prototype.some.call(section.querySelectorAll("section.day"), function (d) {
      var h = d.querySelector("h2");
      if (d.style.display === "none" || !h || pageOf(h) !== page) return false;
      anchor = d; return true;
    });
    section.querySelectorAll("article.entry").forEach(function (a) {
      a.style.display = !k || (a.dataset.who || "").split("-and-").indexOf(k) >= 0 ? "" : "none";
    });
    var days = section.querySelectorAll("section.day"), to = null, passed = false;
    days.forEach(function (d) {
      var any = !k || Array.prototype.some.call(d.querySelectorAll("article.entry"), function (a) { return a.style.display !== "none"; });
      d.style.display = any ? "" : "none";
      if (d === anchor) passed = true;
      if (passed && any && !to) to = d;
    });
    layout();
    var h = to && to.querySelector("h2");
    if (h) goTo(h); else show(0);
  }
  function niceDate(d) { var M = "January February March April May June July August September October November December".split(" "); return +d.slice(8) + " " + M[+d.slice(5, 7) - 1] + " " + d.slice(0, 4); }
  function journeyDay(date) {
    if (!journey.byDate) { journey.byDate = {}; journey.days.forEach(function (d) { journey.byDate[d.date] = d; }); }
    return journey.byDate[date] || null;
  }
  /* The book's pictures, placed on the day they belong to: animals, woodcuts and other plates on their day,
     Bodmer plates and Clark's maps on the first day of their stretch in each chapter. */
  function journeyPlates() {
    var P = journey.pictures || {}, items = [], firstIn = {};
    journey.days.forEach(function (d) { if (d.h && !firstIn[d.ch]) firstIn[d.ch] = d; });
    function put(file, caption, credit, d) { if (d && d.h) items.push({ at: d.h, ch: d.ch, full: file, thumb: file, caption: caption, credit: credit, date: d.date }); }
    function ranged(x, caption, credit) {
      var seen = {};
      journey.days.forEach(function (d) { if (d.h && d.date >= x.from && d.date <= x.to && !seen[d.ch]) { seen[d.ch] = 1; put(x.file, caption, credit, d); } });
    }
    ((P.woodcuts || {}).woodcuts || []).forEach(function (a) { put(a.file, "“" + a.title + "”" + (a.note ? " " + a.note : ""), P.woodcuts.credit, journeyDay(a.date)); });
    ((P.animals || {}).animals || []).forEach(function (a) { put(a.file, a.title + (a.note ? ". " + a.note : ""), (P.animals.credit || "") + (a.plate ? ", plate " + a.plate : ""), journeyDay(a.date)); });
    (P.pictures || []).forEach(function (x) { ranged(x, x.title, (P.artist || "") + ", " + x.year + ", some thirty years after the Corps passed."); });
    ((P.maps || {}).maps || []).forEach(function (x) { ranged(x, "Clark’s map " + x.number + ": " + x.title, x.credit || "William Clark, " + (x.year || 1805) + ", from Thwaites’s Atlas (1905). Public domain."); });
    ((P.plates || {}).items || []).forEach(function (a) { put(a.file, a.title + (a.note ? ". " + a.note : ""), a.credit, journeyDay(a.date)); });
    /* Films: short silent clips, shown like a picture (the poster) and played where the picture would open. */
    ((P.films || {}).items || []).forEach(function (a) {
      var n = items.length; put(a.file, a.title + (a.note ? ". " + a.note : ""), a.credit, journeyDay(a.date));
      if (items.length > n) items[n].video = a.video;
    });
    /* On a shared day a film goes first, so it plays on its day's page (the Video page promises that). */
    items.sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : (b.video ? 1 : 0) - (a.video ? 1 : 0); });
    layerData.plates = { items: items, by: "", ai: false };
  }
  /* A places layer made from the camps, for the shared map code: named places are pins, the line follows the camps,
     and today's camp is the moving "you are here". */
  function journeyMapData(today) {
    var J = journey, byId = {}, places = [], items = [], trail = [], prev = null;
    J.places.forEach(function (p) { if (p.track !== "lewis-1806") byId[p.id] = { id: p.id, name: p.name, about: p.about, lat: p.lat, lon: p.lon, region: "", via: {} }; });
    Object.keys(byId).forEach(function (k) { places.push(byId[k]); });
    J.days.forEach(function (d) {
      if (today && d.date > today.date) return;
      var isToday = today && d.date === today.date;
      if (d.place && byId[d.place] && d.place !== prev && !isToday) {
        if (prev) byId[d.place].via[prev] = trail.slice();
        items.push({ at: d.h, kind: "scene", place: d.place }); prev = d.place; trail = [];
      } else trail.push(d.camp);
      if (isToday && !(d.place && byId[d.place] && d.place === prev)) {
        var now = { id: "lx-today", name: d.label || "Camp, " + niceDate(d.date).replace(/ \d{4}$/, ""), about: "Camp on " + d.date + (d.approx ? " (position approximate)" : "") + ".", lat: d.camp[1], lon: d.camp[0], region: "", approx: d.approx, via: {}, zoom: 8 };
        if (d.place && byId[d.place]) { now = byId[d.place]; now.zoom = 8; }
        else places.push(now);
        if (prev && now.id !== prev) now.via[prev] = trail.slice(0, -1);
        items.push({ at: d.h, kind: "scene", place: now.id });
      }
    });
    return { places: places, items: items, start: null, ai: true, author: "", today: journeyToday(today),
      view: { center: [-104, 44], zoom: 3.5, minZoom: 2, maxBounds: null, placeZoom: 7 }, basemap: { pmtiles: "/tiles/world.pmtiles" } };
  }
  function nowDate() {
    var d = dayOf(lastBlock());
    return d ? d.id.slice(1) : null;
  }
  var TAB_PANELS = {
    pictures: function (box, head, ds) {
      var list = nowFirst(chapterItems(ds[0]));
      box.innerHTML = head + (list.length ? '<div class="lx-tp-grid">' + list.map(function (x) {
        var pic = '<img loading="lazy" src="' + esc(x.it.thumb) + '" alt="' + esc(capOf(x.it)) + '">';
        return '<figure data-plate="' + x.i + '"' + (x.now ? ' class="lx-tp-now"' : "") + ">" + hereTag(x.now) + (x.it.video ? '<span class="lx-tp-film">' + pic + "</span>" : pic) +
          "<figcaption>" + esc(capOf(x.it)) + "</figcaption></figure>";
      }).join("") + "</div>" : '<p class="lx-tp-empty">No pictures in this chapter.</p>') +
        (layerInfo("plates") ? '<p class="lx-tp-foot"><a href="illustrations.html">All pictures in the book ›</a></p>' : "");
      var order = list.map(function (x) { return x.i; });
      box.querySelectorAll("figure[data-plate]").forEach(function (f) { f.addEventListener("click", function () { showPlate(f, order); }); });
    },
    notes: function (box, head, ds, o) {
      var list = [];
      ds.forEach(function (d, k) { if (d) chapterItems(d).forEach(function (x) { x.d = d; x.layer = o.t.layers[k]; list.push(x); }); });
      list.sort(function (a, b) { return a.p.compareDocumentPosition(b.p) & 2 ? 1 : a.p === b.p ? 0 : -1; });
      list = nowFirst(list);
      box.innerHTML = head + itemsHtml(list, function (x, n) {
        return '<button class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '" data-go="' + n + '">' + hereTag(x.now) +
          (x.it.quote ? '<span class="lx-tp-q">“' + esc(x.it.quote) + '”</span>' : "") + "<p>" + esc(x.it.text) + "</p>" +
          (x.d.ext || x.layer !== "notes" ? '<small style="color:var(--muted)">' + esc(noteKicker(x.layer, x.d)) + "</small> " : "") +
          '<span class="lx-tp-go">' + (x.now ? "On this page" : "Go to this passage") + " ›</span></button>";
      });
      hookGo(box, list);
    },
    money: function (box, head, ds) {
      var list = nowFirst(chapterItems(ds[0])), d = ds[0];
      box.innerHTML = head + itemsHtml(list, function (x, n) {
        return '<button class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '" data-m="' + x.i + '" data-n="' + n + '">' + hereTag(x.now) +
          '<span class="lx-tp-q">“' + esc(x.it.quote) + '”</span><p>' + esc(x.it.label.charAt(0).toUpperCase() + x.it.label.slice(1)) + ". In today’s money ›</p></button>";
      });
      box.querySelectorAll("[data-m]").forEach(function (b) { b.addEventListener("click", function () { var s = document.createElement("span"); s.dataset.money = b.dataset.m; showMoney(s); }); });
      void d;
    },
    people: function (box, head, ds) {
      var list = mentioned(ds[0]).map(function (x) { x.now = onPage(x.it.names || [x.it.name]); return x; });
      list = nowFirst(list);
      box.innerHTML = head + itemsHtml(list, function (x) {
        return '<div class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '">' + hereTag(x.now) + "<strong>" + esc(x.it.name) + "</strong><p>" + esc(x.it.about) + "</p></div>";
      }) + '<p class="lx-tp-foot"><a href="people.html">' + (nonFiction() ? "All people" : "All characters") + ' ›</a></p>';
    },
    wiki: function (box, head, ds, o) {
      /* The entries of every Glossary layer that is switched on, those on this page first. */
      var ids = (o.t && o.t.layers) || [], all = [];
      ds.forEach(function (d, k) { if (d && (!ids[k] || isOn(ids[k]))) all = all.concat(mentioned(d)); });
      var list = nowFirst(all.map(function (x) { x.now = onPage(x.it.names || [x.it.name]); return x; }));
      box.innerHTML = head + itemsHtml(list, function (x) {
        return '<div class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '">' + hereTag(x.now) + "<strong>" + esc(x.it.name) + "</strong><p>" + esc(x.it.about) + "</p>" +
          '<p class="lx-src">' + glossSource(x.it) + "</p></div>";
      });
    },
    timeline: function (box, head, ds) {
      var d = ds[0], so = (d.items || []).filter(function (it) { return it.ch <= chapterNo; });
      box.innerHTML = head.replace(/<h2>.*?<\/h2>/, nonFiction() ? "<h2>The timeline so far</h2>" : "<h2>The story so far</h2>") + (so.length ? so.map(function (it) {
        var here = it.ch === chapterNo, p = here && inChapter(it.at), now = p && onThisPage(p);
        return '<div class="lx-tp-item' + (here ? " lx-tp-now" : "") + '">' + (here ? '<span class="lx-tp-here">' + (now ? "On this page" : "This chapter") + "</span>" : "") +
          "<strong>" + esc(it.when || "") + (d.clock && typeof it.day === "number" && !/\bday\b/i.test(it.when || "") ? " · " + esc(d.clock.label || "Day") + " " + it.day + (d.clock.of ? " of " + d.clock.of : "") : "") + "</strong><p>" + esc(it.text) + "</p></div>";
      }).join("") : '<p class="lx-tp-empty">Nothing yet.</p>') + '<p class="lx-tp-foot"><a href="timeline.html">' + (nonFiction() ? "Whole timeline" : "Whole timeline (spoilers hidden)") + ' ›</a></p>';
      var cur = box.querySelectorAll(".lx-tp-now");
      if (cur.length) setTimeout(function () { cur[0].scrollIntoView({ block: "center" }); }, 30);
    },
    mynotes: function (box, head, ds) {
      var list = nowFirst(chapterItems(ds[0]));
      box.innerHTML = head + itemsHtml(list, function (x, n) {
        return '<button class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '" data-go="' + n + '">' + hereTag(x.now) +
          (x.it.quote ? '<span class="lx-tp-q">“' + esc(x.it.quote) + '”</span>' : "") + "<p>" + esc(x.it.text || "") + '</p><span class="lx-tp-go">Go to this passage ›</span></button>';
      });
      hookGo(box, list);
    },
    calendar: function (box, head, ds, o, ym) {
      /* A day's writers as letters. A book may name them in journey.writers ([{name, initial, full}]): that fixes the order and the letter. */
      var J = journey || journeyCal, ws = J.writers || [], rank = {}, ini = {};
      ws.forEach(function (w, i) { rank[w.name] = i; ini[w.name] = w.initial || w.name.charAt(0); });
      function whoLetters(list) {
        var seen = {}, names = [];
        (list || []).forEach(function (w) { w.split(" and ").forEach(function (n) { n = n.trim(); if (n && !seen[n]) { seen[n] = 1; names.push(n); } }); });
        names.sort(function (a, b) { return (a in rank ? rank[a] : 99) - (b in rank ? rank[b] : 99); });
        return names.map(function (n) { return '<i title="' + esc(n) + '">' + esc(ini[n] || n.charAt(0)) + "</i>"; }).join("");
      }
      var key = ws.length ? ws.filter(function (w) { return (J.all || []).some(function (d) { return (d.who || []).some(function (x) { return x === w.name; }); }); })
        .map(function (w) { return "<b>" + esc(w.initial) + "</b> " + esc(w.full || w.name); }).join(" · ") : "";
      /* One month at a time; ‹ › step through the months of the journey. Days on other pages open those pages. */
      var all = J.all || [], here = all.filter(function (d) { return d.ch === chapterNo; }), today = nowDate();
      if (!all.length) return;
      var months = [];
      all.forEach(function (d) { var m = d.date.slice(0, 7); if (months[months.length - 1] !== m) months.push(m); });
      ym = ym || (today && months.indexOf(today.slice(0, 7)) >= 0 ? today.slice(0, 7) : (here[0] || all[0]).date.slice(0, 7));
      var mi = months.indexOf(ym), days = all.filter(function (d) { return d.date.slice(0, 7) === ym; });
      var pics = {};
      (layerData.plates ? layerData.plates.items : []).forEach(function (it) { if (it.date) pics[it.date] = 1; });
      var first = new Date(ym + "-01T12:00:00Z"), lead = (first.getUTCDay() + 6) % 7, cells = [];
      var have = {}; days.forEach(function (d) { have[d.date] = d; });
      var last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
      for (var i = 0; i < lead; i++) cells.push("<span></span>");
      for (var n = 1; n <= last; n++) {
        var date = ym + "-" + ("0" + n).slice(-2), d = have[date];
        if (!d) { cells.push('<button class="lx-cal-d lx-cal-none" disabled><b>' + n + "</b><span></span></button>"); continue; }
        var who = whoLetters(d.who);
        var away = d.ch !== chapterNo;
        cells.push('<button class="lx-cal-d' + (d.date === today ? " lx-cal-now" : "") + (away ? " lx-cal-away" : "") + (d.h ? "" : " lx-cal-none") + '"' +
          (d.h ? ' data-h="' + esc(d.h) + '" data-ch="' + d.ch + '"' : " disabled") + (away && d.h ? ' title="On another page"' : "") + ">" +
          "<b>" + n + "</b>" + (pics[d.date] ? '<em role="img" aria-label="has pictures"></em>' : "") + "<span>" + who + "</span></button>");
      }
      var name = first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
      var nav = '<div class="lx-cal-bar"><button class="lx-cal-step" data-step="-1" aria-label="Previous month"' + (mi > 0 ? "" : " disabled") + ">‹</button>" +
        "<strong>" + esc(name) + "</strong>" +
        '<button class="lx-cal-step" data-step="1" aria-label="Next month"' + (mi < months.length - 1 ? "" : " disabled") + ">›</button></div>";
      box.innerHTML = head.replace(/<p class="lx-tp-sub">.*?<\/p>/, '<p class="lx-tp-sub">Tap a day to read it. Letters show who wrote that day.</p>' + (key ? '<p class="lx-tp-sub lx-cal-key">' + key + "</p>" : "")) + nav +
        '<div class="lx-cal"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>' + cells.join("") + "</div>" +
        '<p class="lx-tp-foot"><a href="journey/">Fly the whole journey ›</a></p>';
      box.querySelectorAll("[data-step]").forEach(function (b) { b.addEventListener("click", function () {
        var to = months[mi + +b.dataset.step]; if (to) TAB_PANELS.calendar(box, head, ds, o, to);
        var f = box.querySelector('[data-step="' + b.dataset.step + '"]'); if (f && !f.disabled) f.focus();
      }); });
      box.querySelectorAll("[data-h]").forEach(function (b) { b.addEventListener("click", function () {
        if (+b.dataset.ch === chapterNo) backTo(document.getElementById(b.dataset.h));
        else location.href = "ch-" + ("00" + b.dataset.ch).slice(-3) + ".html" + location.search + "#" + b.dataset.h;
      }); });
    },
    map: function (box, head, ds, o) {
      if (journey) return journeyMap(box, head);
      var d = ds[0], here = pagePlaces(), seen = {}, list = [];
      (d.items || []).forEach(function (it) {
        var p = inChapter(it.at);
        if (!p) return;
        (it.route || [it.place]).forEach(function (pid) {
          if (!pid || seen[pid]) return; seen[pid] = 1;
          var pl = placeById(pid); if (pl) list.push({ pl: pl, p: p, now: onThisPage(p) });
        });
      });
      list = nowFirst(list);
      box.innerHTML = head + '<div class="lx-tp-map"></div><p class="lx-tp-sub lx-tp-at"></p>' +
        itemsHtml(list, function (x, n) {
          return '<button class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '" data-fly="' + esc(x.pl.id) + '" data-n="' + n + '">' + hereTag(x.now) +
            "<strong>" + esc(x.pl.name) + (x.pl.region && x.pl.region !== x.pl.name ? ' <small style="font-weight:400;color:var(--muted)">' + esc(x.pl.region) + "</small>" : "") + "</strong>" +
            (x.pl.about ? "<p>" + esc(x.pl.about) + "</p>" : "") + "</button>";
        }) + '<p class="lx-tp-foot"><a href="places.html">All places ›</a></p>';
      mapOn(box.querySelector(".lx-tp-map"), false).then(function (m) {
        if (!m) return;
        if (!tabPanel) { m.destroy(); return; }
        tabMap = m;
        var now = m.sceneAt(here.at), cap = box.querySelector(".lx-tp-at");
        if (cap && now) cap.innerHTML = (nonFiction() ? "On the map: <strong>" : "The story is at <strong>") + esc(now.name) + "</strong>" + (now.region && now.region !== now.name ? ", " + esc(now.region) : "");
        m.update(here.prevAt, [], false).then(function () { setTimeout(function () { if (tabMap === m) m.update(here.at, here.ids); }, 250); });
      });
      box.querySelectorAll("[data-fly]").forEach(function (b) { b.addEventListener("click", function () { if (tabMap) { tabMap.fly(b.dataset.fly); box.scrollTop = 0; tabPanel.scrollTop = 0; } }); });
      void o;
    }
  };
  function journeyMap(box, head) {
    var date = nowDate(), today = journeyDay(date);
    var list = [], seen = {};
    journey.days.forEach(function (d) {
      if (d.ch !== chapterNo || !d.place || seen[d.place]) return;
      var p = journey.places.filter(function (x) { return x.id === d.place; })[0];
      if (p) { seen[d.place] = 1; list.push({ p: p, d: d, now: d.date === date }); }
    });
    box.innerHTML = head.replace(/<p class="lx-tp-sub">.*?<\/p>/, '<p class="lx-tp-sub">Map · <span class="lx-ai">camps placed by AI, approximate</span></p>') +
      '<div class="lx-tp-map"></div><p class="lx-tp-sub lx-tp-at">' + (today ? "Camp, " + esc(niceDate(date)) + ": <strong>" + esc(today.label || "on the river") + "</strong>" + (today.approx ? " (approximate)" : "") : "") + "</p>" +
      itemsHtml(list, function (x) {
        return '<button class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '" data-fly="' + esc(x.p.id) + '">' + hereTag(x.now) + "<strong>" + esc(x.p.name) +
          ' <small style="font-weight:400;color:var(--muted)">' + esc(niceDate(x.d.date)) + "</small></strong>" + (x.p.about ? "<p>" + esc(x.p.about) + "</p>" : "") + "</button>";
      }) + '<p class="lx-tp-foot"><a href="journey/">Fly the whole journey ›</a></p>';
    Promise.all([loadMapScript(), journeySites]).then(function (r) {
      var L = r[0], spot = box.querySelector(".lx-tp-map");
      if (!L || !tabPanel || !spot) return;
      var m = L.create(spot, { data: journeyMapData(today), compact: false });
      tabMap = m;
      m.update(today ? today.h : null, [], false);
    }).catch(function () {});
    box.querySelectorAll("[data-fly]").forEach(function (b) { b.addEventListener("click", function () { if (tabMap) { tabMap.fly(b.dataset.fly); tabPanel.scrollTop = 0; } }); });
  }
  /* ---------- facing pages (a book opts in with "layout": "facing" in book.json) ----------
     On a computer or tablet the screen is an open book: the text on one page and, on the facing page,
     the pictures and the map for the part being read. The text's tabs (Text, Calendar, Notes…) sit under
     the text; the picture tabs (Pictures, Map) sit under the facing page. Phones keep one page and one bar.
     On by default for such a book; the reader can turn it off in settings (⚙) or swap the two sides.
     Pictures stay out of the text flow: the facing page shows them beside it. */
  var FACING_MEDIA = { beside: "Translation", pictures: "Pictures", map: "Map" };
  /* A book with a second edition of its own (a "translation" layer) can show it beside the text, passage by passage.
     The one the reader has chosen, else the first. "first": true on the layer opens the facing page on it, for a book
     whose own words need it (Chaucer); any other book opens on its pictures or map as before. */
  function facingEdition() { var eds = editions(false); return editionOn(eds) || eds[0] || null; }
  /* With that edition swapped into the text, the facing page holds the book's own words, and its tab says so. */
  function facingLabel(id) {
    if (id !== "beside") return FACING_MEDIA[id];
    var ed = facingEdition();
    return swapped && swappedData === layerData[ed.id] ? "Original" : ed.badge || ed.title || FACING_MEDIA.beside;
  }
  var facing = null, facingPref = load(bookKey + "facing", true) !== false, facingSide = load(bookKey + "facing-side", "right") === "left" ? "left" : "right";
  function facingBook() { return isChapter && !!manifest && manifest.layout === "facing"; }
  /* Landscape only: a portrait tablet (Fire HD 10 at 800 wide, iPad at 820) would leave the text a phone-wide strip. */
  function facingFits() { return innerWidth >= 720 && innerHeight >= 460 && innerWidth > innerHeight; }
  function facingWanted() { return facingBook() && twoPages && facingPref && facingFits(); }
  function facingTabs() {
    var out = [];
    var plates = layerData.plates || null;
    if ((journey && plates && plates.items.length) || (!journey && layerInfo("plates"))) out.push("pictures");
    if (journey || layerInfo("places")) out.push("map");
    var ed = !journey && facingEdition();
    if (ed) out[editions(false).some(function (l) { return l.first; }) ? "unshift" : "push"]("beside");
    return out;
  }
  function facingStyle() {
    if (document.getElementById("lx-facing-css")) return;
    var st = document.createElement("style");
    st.id = "lx-facing-css";
    st.textContent =
      "html.lx-facing body{padding-right:50%}" +
      "html.lx-facing.lx-facing-left body{padding-right:0;padding-left:50%}" +
      "html.lx-facing .lx-tabpanel{right:50%}" +
      "html.lx-facing.lx-facing-left .lx-tabpanel{right:0;left:50%}" +
      "html.lx-facing .lx-tabs:not(.lx-fp-tabs) [data-tab=map],html.lx-facing .lx-tabs:not(.lx-fp-tabs) [data-tab=pictures]{display:none}" +
      ".lx-fp{position:fixed;top:0;bottom:0;right:0;width:50%;display:flex;flex-direction:column;z-index:4;background:var(--paper,#fff);color:var(--ink,inherit);font-family:var(--sans,system-ui,sans-serif);border-left:1px solid var(--rule,#ccc);box-shadow:inset 14px 0 18px -16px rgba(0,0,0,.28)}" +
      "html.lx-facing-left .lx-fp{right:auto;left:0;border-left:0;border-right:1px solid var(--rule,#ccc);box-shadow:inset -14px 0 18px -16px rgba(0,0,0,.28)}" +
      ".lx-fp{padding-right:44px}" +
      "html.lx-facing-left .lx-fp{padding-right:0;padding-left:44px}" +
      "html.lx-scroll .lx-fp{padding-left:0;padding-right:0}" +
      ".lx-fp-body{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:1.1rem 1.6rem 1rem;display:flex;flex-direction:column}" +
      ".lx-fp-body>*{flex:none}" +
      ".lx-fp-body.lx-fp-full{padding:0;display:flex;flex-direction:column;overflow:hidden}" +
      ".lx-fp-kicker{font:700 .62rem/1 var(--sans,system-ui,sans-serif);letter-spacing:.09em;text-transform:uppercase;color:var(--accent,#7a2e2a);margin:0 0 .6rem;text-align:center}" +
      ".lx-fp-body>.lx-fp-fig{flex:1 1 auto;min-height:180px;margin:0;display:flex;flex-direction:column;align-items:center}" +
      ".lx-fp-fig button.lx-fp-big{flex:1 1 auto;min-height:0;width:100%;border:0;padding:0;background:none;cursor:zoom-in;display:flex;align-items:flex-end;justify-content:center}" +
      ".lx-fp-vid{display:block;flex:1 1 auto;min-height:0;width:100%;max-height:100%;object-fit:contain;background:#000;box-shadow:0 1px 3px rgba(0,0,0,.18),0 6px 18px rgba(0,0,0,.12)}" +
      ".lx-film{position:relative}" +
      ".lx-film::after{content:'\\25B6';position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:1.3rem;text-shadow:0 1px 4px rgba(0,0,0,.8);pointer-events:none}" +
      ".lx-fp-fig img{display:block;max-width:100%;max-height:100%;object-fit:contain;margin:0 auto;box-shadow:0 1px 3px rgba(0,0,0,.18),0 6px 18px rgba(0,0,0,.12);background:var(--rule,#eee)}" +
      ".lx-fp-fig figcaption{flex:none;max-width:34rem;margin:.8rem auto 0;text-align:center;font:italic .98rem/1.45 var(--serif,Georgia,serif)}" +
      ".lx-fp-fig figcaption small{display:block;margin-top:.3rem;font:.74rem/1.35 var(--sans,system-ui,sans-serif);font-style:normal;color:var(--muted,#777)}" +
      ".lx-fp-go{display:inline-block;margin-top:.45rem;border:0;background:none;padding:.2rem 0;font:600 .8rem var(--sans,system-ui,sans-serif);color:var(--accent,#7a2e2a);cursor:pointer}" +
      ".lx-fp-pics{display:flex;gap:.8rem;margin:0 0 .9rem}" +
      ".lx-fp-fig.lx-fp-here{flex:1 1 0;min-width:0;min-height:0;margin:0;display:flex;flex-direction:column;align-items:center}" +
      ".lx-fp-here button.lx-fp-big.lx-fp-big,.lx-fp-here img,.lx-fp-here video{max-height:42vh;flex:none}" +
      ".lx-fp-here:not(:only-child) button.lx-fp-big.lx-fp-big,.lx-fp-here:not(:only-child) img,.lx-fp-here:not(:only-child) video{max-height:28vh}" +
      ".lx-fp-here figcaption{margin-top:.4rem;font-size:.86rem}" +
      ".lx-fp-beside{max-width:36rem;width:100%;margin:0 auto;font:1.05rem/1.6 var(--serif,Georgia,serif)}" +
      ".lx-fp-body .lx-fp-beside .lx-fp-pass{margin:0 0 1em;text-indent:0}" +
      ".lx-fp-body>.lx-fp-under{flex:1 1 auto;min-height:9rem;overflow-y:auto;overscroll-behavior:contain}" +
      ".lx-fp-beside .line{display:inline-block}" +
      ".lx-fp-strip{display:flex;gap:.5rem;overflow-x:auto;margin:.4rem 0 0;padding:.2rem .1rem .4rem;scrollbar-width:thin}" +
      ".lx-fp-strip button{flex:none;border:2px solid transparent;border-radius:.35rem;padding:0;background:none;cursor:pointer;opacity:.75}" +
      ".lx-fp-strip button[aria-current=true]{border-color:var(--accent,#7a2e2a);opacity:1}" +
      ".lx-fp-strip button:hover{opacity:1}" +
      ".lx-fp-strip img{display:block;height:64px;width:auto;max-width:120px;object-fit:cover;border-radius:.2rem}" +
      ".lx-fp-strip-h{font-size:.72rem;color:var(--muted,#777);margin:.8rem 0 0}" +
      ".lx-fp-empty{color:var(--muted,#777);text-align:center;margin:auto;max-width:22rem;font-size:.95rem}" +
      ".lx-fp-map{flex:1;min-height:0}" +
      ".lx-fp-cap{flex:none;padding:.55rem 1rem;font-size:.85rem;border-top:1px solid var(--rule,#ccc)}" +
      ".lx-fp-cap .lx-ai{color:var(--muted,#777);font-size:.75rem;display:block}" +
      ".lx-fp-tabs .lx-fp-swap{flex:0 0 auto;min-width:3.2rem}" +
      "@media print{.lx-fp{display:none}html.lx-facing body{padding:0}}";
    document.head.appendChild(st);
  }
  function facingCheck(at) {
    if (!isChapter || !manifest) return;
    var want = facingWanted() && facingTabs().length > 0;
    if (want && !facing) facingStart(at);
    else if (!want && facing) facingStop();
  }
  function facingStart(at) {
    facingStyle();
    var tabs = facingTabs(), keep = at || keepBlock();
    closeDock();
    /* The reader's own pick wins (a map kept open counts as one). Otherwise the map shows once, the first time a book offers one, so readers
       find it; after that the facing page opens on pictures. */
    var saved = load(bookKey + "facing-pick", "") || (load(bookKey + "follow", false) ? "map" : ""), first = tabs[0];
    if (tabs.indexOf(saved) >= 0) first = saved;
    else if (first !== "beside" && tabs.indexOf("map") >= 0 && !load(bookKey + "facing-map-seen", "")) { first = "map"; save(bookKey + "facing-map-seen", "1"); }
    facing = { tabs: tabs, now: first, map: null, mapKey: null, pinned: null, key: null, timer: null };
    var pane = el("aside", "lx-ui lx-fp", '<div class="lx-fp-body" id="lx-fp-body" role="tabpanel" tabindex="-1"></div>');
    var what = tabs.indexOf("beside") >= 0 ? "Translation, pictures and map" : "Pictures and map";
    pane.setAttribute("aria-label", what + " for this page");
    var bar = el("nav", "lx-tabs lx-fp-tabs");
    bar.setAttribute("role", "tablist"); bar.setAttribute("aria-label", what);
    tabs.forEach(function (id) {
      var b = el("button", "", tabIcon(id === "beside" ? "text2" : id) + "<span>" + esc(facingLabel(id)) + "</span>");
      b.type = "button"; b.setAttribute("role", "tab"); b.dataset.fp = id; b.setAttribute("aria-controls", "lx-fp-body");
      b.addEventListener("click", function () { save(bookKey + "facing-pick", id); facingShow(id); });
      bar.appendChild(b);
    });
    var sw = el("button", "lx-fp-swap", '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h15l-4-4 M20 16H5l4 4"/></svg><span>Swap</span>');
    sw.type = "button"; sw.setAttribute("aria-label", "Swap the text and picture pages");
    sw.addEventListener("click", function () { facingSide = facingSide === "left" ? "right" : "left"; save(bookKey + "facing-side", facingSide); facingSides(); });
    bar.appendChild(sw);
    bar.addEventListener("keydown", function (e) {
      var bs = [].slice.call(bar.querySelectorAll("button:not(.lx-empty)")), i = bs.indexOf(document.activeElement);
      if (i < 0 || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
      e.preventDefault(); e.stopPropagation();
      bs[(i + (e.key === "ArrowRight" ? 1 : bs.length - 1)) % bs.length].focus();
    });
    if (!tabsWanted) bar.style.display = "none";   /* Tabs off means no bar on the facing page either */
    pane.appendChild(bar);
    if (!document.querySelector(".lx-tabs:not(.lx-fp-tabs)")) { tabsStyle(); }
    document.body.appendChild(pane);
    facingInput(pane);
    facing.pane = pane; facing.bar = bar; facing.body = pane.querySelector(".lx-fp-body");
    if (tabNow === "map" || tabNow === "pictures") { closePanel(); tabNow = tabText; markTabs(); }
    root.classList.add("lx-facing");
    textTabLook();
    facingSides();
    layoutAt(keep);
    facingShow(facing.now);
  }
  function facingSides() {
    root.classList.toggle("lx-facing-left", facingSide === "left");
    placePanel();
    if (facing && facing.map) setTimeout(function () { if (facing && facing.map) facing.map.resize(); }, 60);
  }
  function facingStop() {
    var keep = currentBlock();
    if (facing.map) facing.map.destroy();
    clearTimeout(facing.timer);
    facing.pane.remove(); facing = null;
    root.classList.remove("lx-facing", "lx-facing-left");
    textTabLook();
    layoutAt(keep); placePanel();
    dockIfKept(keep);
  }
  function facingShow(id) {
    if (!facing) return;
    facing.now = id;
    facing.bar.querySelectorAll("[data-fp]").forEach(function (b) {
      var on = b.dataset.fp === id;
      b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1;
    });
    facing.body.setAttribute("aria-labelledby", "");
    if (id !== "map" && facing.map) { facing.map.destroy(); facing.map = null; facing.mapKey = null; }
    facing.key = null; facing.pinned = null;
    facingRender();
    tabDots();
  }
  /* After every page turn (and a change of journal keeper): what the facing page shows follows the text. */
  function facingSync() {
    if (!facing) return;
    clearTimeout(facing.timer);
    facing.timer = setTimeout(function () { if (facing) { facing.pinned = null; facingRender(); } }, 90);
  }
  function facingRender() {
    if (!facing) return;
    var other = facing.bar.querySelector('[data-fp="beside"] span');
    if (other) other.textContent = facingLabel("beside");
    if (facing.now === "map") return facingMap();
    if (facing.now === "beside") return facingBeside();
    var job = journey ? Promise.resolve(layerData.plates) : getLayer("plates");
    job.then(function (d) { if (facing && facing.now === "pictures") facingPictures(d); });
  }
  /* A picture (or a film) on the facing page; a tap opens a picture larger. */
  function facingPlate(x) {
    var it = x.it, src = esc(it.full || it.thumb), cap = esc(capOf(it));
    return it.video ? '<video class="lx-fp-vid" controls playsinline preload="metadata" poster="' + src + '" src="' + esc(it.video) + '" aria-label="' + cap + '"></video>' :
      '<button class="lx-fp-big" type="button" data-plate="' + x.i + '" aria-label="Open the picture larger"><img src="' + src + '" alt="' + cap + '"></button>';
  }
  /* The picture for this page: one that belongs to it always comes first. A picture belongs to every page its passage
     runs over (in a journal, every page of its day). Several on one page take turns, and the ones left over wait for
     pages with no picture of their own, the nearest passage first. With none waiting, the last one shown stays. */
  function facingPick(list) {
    var base = section.getBoundingClientRect().left, waiting = list.slice(), shown = null;
    function pageAt(r) { return Math.max(0, Math.floor((r.left - base + 2) / width)); }
    list.forEach(function (x) {
      var r = (journey && dayOf(x.p) || x.p).getClientRects();
      x.from = pageOf(x.p); x.to = Math.max(x.from, r.length ? pageAt(r[r.length - 1]) : 0);
    });
    for (var pg = 0; pg <= page; pg++) {
      var here = function (x) { return x.from <= pg && pg <= x.to; };
      var next = waiting.filter(function (x) { return x.from === pg; })[0] || waiting.filter(here)[0];
      if (!next && !list.some(here)) waiting.forEach(function (x) { if (x.from < pg && (!next || x.from > next.from)) next = x; });
      if (next) { shown = next; waiting.splice(waiting.indexOf(next), 1); }
      else if (!shown || !here(shown)) shown = list.filter(here).pop() || shown;
    }
    return shown;
  }
  function facingPictures(d) {
    var box = facing.body, list = d ? chapterItems(d) : [];
    box.classList.remove("lx-fp-full");
    if (!list.length) {
      /* The facing page is never blank: a chapter with no picture keeps the last picture before it,
         else shows the map, else the first picture still to come. */
      var all = d ? (d.items || []).map(function (it, i) { return { it: it, i: i, ch: it.ch || parseInt(String(it.at || "").slice(1, 4), 10) || 0 }; }) : [];
      var before = all.filter(function (x) { return x.ch && x.ch < chapterNo; }), after = all.filter(function (x) { return x.ch > chapterNo; });
      if (!before.length && facing.tabs.indexOf("map") >= 0) { facingMap(); return; }
      var other = before.length ? before[before.length - 1] : after[0];
      if (!other) {
        if (facing.key === "none") return;
        facing.key = "none";
        box.innerHTML = '<p class="lx-fp-empty">No pictures in this book yet.</p>';
        return;
      }
      list = [{ it: other.it, i: other.i, p: null, now: false, away: before.length ? "From an earlier chapter" : "Coming up in a later chapter" }];
    }
    var pick = null, kicker = "";
    var seen = list[0].away ? list : list.filter(function (x) { return x.p.getClientRects().length; });   /* not in a journal the reader has hidden */
    if (seen.length) list = seen;
    if (list[0].away) { pick = list[0]; kicker = pick.away; }
    else if (scrollMode) {
      var here = currentBlock();
      list.forEach(function (x) { if (!pick && x.now) { pick = x; kicker = "On this page"; } });
      if (!pick && here) list.forEach(function (x) { if (here.compareDocumentPosition(x.p) & 2) { pick = x; kicker = "Earlier in this chapter"; } });
    } else {
      pick = facingPick(list);
      if (pick) kicker = pick.now ? "On this page" : pick.from <= page && page <= pick.to ? "From this day" : "Earlier in this chapter";
    }
    if (!pick) { pick = list[0]; kicker = "Coming up"; }
    if (facing.pinned !== null) list.forEach(function (x) { if (x.i === facing.pinned) { pick = x; kicker = x.now ? "On this page" : "In this chapter"; } });
    var key = pick.i + "|" + kicker + "|" + list.length;
    if (facing.key === key) return;
    facing.key = key;
    var it = pick.it, order = list.map(function (x) { return x.i; });
    box.innerHTML = '<p class="lx-fp-kicker">' + esc(kicker) + "</p>" +
      '<figure class="lx-fp-fig">' + facingPlate(pick) +
      "<figcaption>" + esc(capOf(it)) + (it.credit ? "<small>" + esc(it.credit) + "</small>" : "") +
      (pick.now ? "" : pick.away ? '<a class="lx-fp-go" href="ch-' + ("00" + (it.ch || String(it.at).slice(1, 4))).slice(-3) + ".html#" + esc(it.at) + '">' + (it.date ? "Read " + esc(niceDate(it.date)) : "Read this moment") + " ›</a>" :
        '<button class="lx-fp-go" type="button" data-fp-go>' + (it.date ? "Read " + esc(niceDate(it.date)) : "Go to this passage") + " ›</button>") + "</figcaption></figure>" +
      (list.length > 1 ? '<p class="lx-fp-strip-h">' + list.length + " pictures in this chapter</p>" + '<div class="lx-fp-strip">' + list.map(function (x) {
        return '<button type="button" data-pick="' + x.i + '"' + (x.it.video ? ' class="lx-film"' : "") + ' aria-current="' + (x === pick) + '" aria-label="' + esc(capOf(x.it)) + '"><img loading="lazy" src="' + esc(x.it.thumb || x.it.full) + '" alt=""></button>';
      }).join("") + "</div>" : "");
    var big = box.querySelector(".lx-fp-big");
    if (big) big.addEventListener("click", function (e) { showPlate(e.currentTarget, order); });
    var g = box.querySelector("[data-fp-go]");
    if (g) g.addEventListener("click", function () { facing.pinned = null; backTo(pick.p); });
    box.querySelectorAll("[data-pick]").forEach(function (b) {
      b.addEventListener("click", function () { facing.pinned = +b.dataset.pick; facingRender(); });
    });
    var cur = box.querySelector('.lx-fp-strip [aria-current="true"]');
    var strip = box.querySelector(".lx-fp-strip");   /* centre the current thumbnail, without scrolling the page */
    if (cur && strip) strip.scrollLeft = Math.max(0, cur.offsetLeft - strip.offsetLeft - (strip.clientWidth - cur.offsetWidth) / 2);
    box.scrollTop = 0;
  }
  function facingMap() {
    var box = facing.body;
    if (journey) {
      var date = nowDate(), today = journeyDay(date);
      var cap = today ? "Camp, " + esc(niceDate(date)) + ": <strong>" + esc(today.label || "on the river") + "</strong>" + (today.approx ? " (approximate)" : "") : "";
      if (facing.mapKey === date && facing.map) { var c0 = box.querySelector(".lx-fp-cap span"); if (c0) c0.innerHTML = cap; return; }
      facing.mapKey = date;
      if (facing.map && facing.map.setData) {   /* a new day moves the same map: building one is the slowest thing a page does */
        facing.map.setData(journeyMapData(today));
        facing.map.update(today ? today.h : null, [], false);
        var c1 = box.querySelector(".lx-fp-cap span"); if (c1) c1.innerHTML = cap;
        return;
      }
      if (facing.map) { facing.map.destroy(); facing.map = null; }
      box.classList.add("lx-fp-full");
      box.innerHTML = '<div class="lx-fp-map"></div><p class="lx-fp-cap"><span>' + cap + '</span><span class="lx-ai">Camps placed by AI, approximate. <a href="journey/">Fly the whole journey ›</a></span></p>';
      Promise.all([loadMapScript(), journeySites]).then(function (r) {
        var L = r[0];
        if (!L || !facing || facing.now !== "map" || facing.mapKey !== date) return;
        var m = L.create(box.querySelector(".lx-fp-map"), { data: journeyMapData(today), compact: false });
        facing.map = m;
        m.update(today ? today.h : null, [], false);
      }).catch(function () {});
      return;
    }
    var here = pagePlaces();
    if (!facing.map) {
      facing.mapKey = "places";
      box.classList.add("lx-fp-full");
      box.innerHTML = '<div class="lx-fp-map"></div><p class="lx-fp-cap"><span></span></p>';
      mapOn(box.querySelector(".lx-fp-map"), false).then(function (m) {
        if (!m) return;
        if (!facing || facing.now !== "map") { m.destroy(); return; }
        facing.map = m; facingMap();
      });
      return;
    }
    facing.map.update(here.at, here.ids);
    var now = facing.map.sceneAt(here.at), c = box.querySelector(".lx-fp-cap span");
    if (c) c.innerHTML = now ? (nonFiction() ? "On the map: <strong>" : "The story is at <strong>") + esc(now.name) + "</strong>" : "";
  }
  /* The other edition's passages for the paragraphs on this page, under any picture placed in one of them: a book with
     both shows the picture where the text refers to it, and never hides the passage. When the reader has swapped that
     edition into the text itself, the facing page shows the book's own words, so the two always sit side by side. */
  function facingBeside() {
    var ed = facingEdition();
    Promise.all([getLayer(ed.id), layerInfo("plates") ? getLayer("plates") : null]).then(function (got) {
      var d = got[0];
      if (!facing || facing.now !== "beside" || facingEdition() !== ed) return;
      if (!d) { facing.key = null; facing.body.innerHTML = '<p class="lx-fp-empty">The translation didn’t load. Turn the page to try again.</p>'; return; }
      var pics = got[1] ? chapterItems(got[1]).filter(function (x) { return x.now && (scrollMode || pageOf(x.p) === page); }) : [];
      var own = swapped && swappedData === d, byAt = {}, seen = [], first = null, last = null, lead = 0, here = false;
      if (own) swapped.forEach(function (x) { byAt[x.el.id] = byAt[x.el.id] || x; });
      else d.items.forEach(function (it) { (it.span || [it.at]).forEach(function (id) { byAt[id] = it; }); });
      section.querySelectorAll("p[id], table[id], h2[id], h3[id]").forEach(function (e) {
        /* A paragraph the other edition folds into the one before it, or leaves out, is hidden: it goes with that one. */
        var shows = e.getClientRects().length > 0;
        if (shows) here = onThisPage(e); else if (!own) return;
        var it = here && byAt[e.id];
        if (!it || seen.indexOf(it) >= 0) return;
        seen.push(it);
        if (!first) { first = last = e; if (!own && it.span) { first = inChapter(it.span[0]) || e; last = inChapter(it.span[it.span.length - 1]) || e; } }
        if (seen.length === 1 || !shows && lead === seen.length - 1) lead = seen.length;   /* how many go with the first */
      });
      var key = "beside|" + ed.id + "|" + !!own + "|" + page + "|" + seen.map(function (it) { return own ? it.el.id : it.at; }).join(",") + "|" + pics.map(function (x) { return x.i; }).join(",");
      if (facing.key === key) return;
      facing.key = key;
      var box = facing.body;
      box.classList.remove("lx-fp-full");
      box.innerHTML = '<p class="lx-fp-kicker">' + esc(own ? "The book’s own words" : facingLabel("beside")) + "</p>" + (pics.length ? '<div class="lx-fp-pics">' : "") + pics.map(function (x) {
        return '<figure class="lx-fp-fig lx-fp-here">' + facingPlate(x) + "<figcaption>" + esc(capOf(x.it)) + "</figcaption></figure>";
      }).join("") + (pics.length ? "</div>" : "") + '<div class="lx-fp-beside' + (pics.length ? " lx-fp-under" : "") + '"></div>';
      box.querySelectorAll(".lx-fp-big").forEach(function (b) { b.addEventListener("click", function () { showPlate(b, pics.map(function (x) { return x.i; })); }); });
      var into = box.querySelector(".lx-fp-beside");
      into.setAttribute("lang", (own ? root.getAttribute("lang") : d.lang) || "");
      seen.forEach(function (it) {
        var p = el(own && it.el.tagName === "TABLE" ? "table" : "p", "lx-fp-pass");
        if (own) { p.innerHTML = it.html; p.querySelectorAll("[id]").forEach(function (x) { x.removeAttribute("id"); }); }
        else putInline(p, it.text);
        into.appendChild(p);
      });
      if (!seen.length) into.innerHTML = '<p class="lx-fp-empty">Nothing to show beside this page.</p>';
      /* A long passage (or a run of them that the other edition folds into one) goes on for several pages: start as far
         into its counterpart as this page is into it. */
      var view = pics.length ? into : box;   /* under a picture, only the words scroll */
      view.scrollTop = 0;
      if (lead && !scrollMode) {
        var ends = last.getClientRects(), top = into.children[0].getBoundingClientRect().top;
        var from = pageOf(first), to = ends.length ? Math.floor((ends[ends.length - 1].left - section.getBoundingClientRect().left + 2) / width) : from;
        var tall = into.children[lead - 1].getBoundingClientRect().bottom - top;
        if (page > from) view.scrollTop = top - view.getBoundingClientRect().top + tall * (page - from) / (to - from + 1) - 40;
      }
    });
  }
  window.addEventListener("resize", function () { setTimeout(function () { facingCheck(); if (facing && facing.map) facing.map.resize(); if (tabsBar || facing) saveShape(); }, 160); });
  /* While a panel is open, keys belong to it: no page turning underneath. */
  document.addEventListener("keydown", function (e) {
    if (!tabPanel || e.target.closest(".lx-tabs")) return;
    if (e.key === "Escape" && !openSheet) { e.preventDefault(); openTab(tabText); return; }
    if (["ArrowRight", "ArrowLeft", "PageDown", "PageUp", " "].indexOf(e.key) >= 0 && !e.target.closest('[role="dialog"]')) e.stopPropagation();
  }, true);
  window.addEventListener("resize", function () { setTimeout(function () { placePanel(); tabFade(); if (tabMap) tabMap.resize(); }, 140); });

  /* ---------- start ---------- */
  toolbar();
  extrasBar();
  /* The chapter heading on the page is a way in to the chapter list too. */
  function chapterHeading() {
    var heading = isChapter && section.querySelector(":scope > h1");
    /* It stays a heading for screen readers (no button role); keyboard users have the chapter button in the bar. */
    if (heading) { heading.classList.add("lx-ch-head"); heading.title = "Go to another chapter"; }
  }
  chapterHeading();
  markBookmarks();
  if (!isChapter && file !== "index.html" && file !== "") { spoilers(); placesPage(); galleryPage(); }
  if (file === "index.html" || file === "") titlePage();
  holdShape();
  layout();
  edgeStart();
  fromHash();
  if (regions) void getComputedStyle(document.body).backgroundColor;   /* the page opens in its color: only later changes fade */
  root.classList.add("lx-up");   /* style.css keeps the page hidden until now: no one-page flash before a spread */
  membersChanged();
  window.addEventListener("liber-account", membersChanged);
  window.addEventListener("pageshow", membersChanged);   /* back to a page kept in memory, after signing in or out */
  startLayers().then(function () { return isChapter ? getStructure() : null; }).then(function () {
    if (held && !manifest) { twoPages = held.two; dropShape(); }   /* book.json never came: plain text gets its room back */
    relabel();
    if (isChapter && arrivedShared) welcome();
    layout(); fromHash(); ready = true; remember();
    resumeFind();
    prefetchAudio();
    dockIfKept();
    startTabs();
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (ready) relayout(); });
})();
