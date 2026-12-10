/* Liber reader. Optional: without this script every page is plain, scrolling HTML.
   With it: screen-sized pages (tap, swipe, arrow keys), text size, remembered place,
   share a paragraph or a quote as a link or a picture, and layers (illustrations,
   notes, who's who) that sit on top of the text and never change it.
   MIT licence, The Liber contributors. */
(function () {
  "use strict";
  var root = document.documentElement;
  var main = document.querySelector("main");
  var section = document.querySelector("main .chapter, main .flow");
  if (!main || !section || !("columnWidth" in root.style || "webkitColumnWidth" in root.style)) return;
  root.classList.add("paged");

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
  var arrivedShared = params.has("s") || !!sharedQuote || (/^#c\d{3}-p\d+/.test(location.hash) && cameFromOutside);

  /* ---------- text size ---------- */
  var SIZES = [0.85, 0.93, 1, 1.1, 1.22, 1.36];
  var size = load("liber:size", 2);
  function applySize() { root.style.setProperty("--text-scale", SIZES[size]); }
  applySize();

  /* ---------- paging ---------- */
  var next = document.querySelector('link[rel="next"]');
  var prev = document.querySelector('link[rel="prev"]');
  var counter = document.createElement("div");
  counter.className = "page-count";
  counter.setAttribute("aria-live", "polite");
  document.body.appendChild(counter);

  var page = 0, pages = 1, width = 1;

  function layout() {
    var w = main.getBoundingClientRect().width;   /* fractional: rounding drifts a page over long chapters */
    var margin = Math.max(20, (w - 600) / 2);
    root.style.setProperty("--page-margin", margin + "px");
    root.style.setProperty("--page-column", (w - 2 * margin) + "px");
    root.style.setProperty("--page-height", main.clientHeight + "px");
    width = w;
    section.style.transform = "none";
    var last = section.lastElementChild;
    var right = last ? last.getBoundingClientRect().right - section.getBoundingClientRect().left : w;
    pages = Math.max(1, Math.floor((right - 1) / w) + 1);
    main.scrollLeft = 0;
  }
  function show(n) {
    page = Math.max(0, Math.min(n, pages - 1));
    section.style.transform = "translateX(" + (-page * width) + "px)";
    counter.textContent = (page + 1) + " / " + pages;
    remember();
    updateMedia();
  }
  function pageOf(el) {
    var x = el.getBoundingClientRect().left - section.getBoundingClientRect().left;
    return Math.max(0, Math.round(x / width));   /* blocks start at a column's left edge */
  }
  function go(dir) {
    if (dir > 0 && page >= pages - 1) { if (next) location.href = next.getAttribute("href"); return; }
    if (dir < 0 && page <= 0) { if (prev) location.href = prev.getAttribute("href") + "#end"; return; }
    show(page + dir);
  }
  function blocks() { return section.querySelectorAll("p[id], h1[id]"); }
  /* The paragraph a reader would call "this page": the first one that starts here,
     or the one running over from the page before. */
  function currentBlock() {
    var list = blocks(), before = null;
    for (var i = 0; i < list.length; i++) {
      var p = pageOf(list[i]);
      if (p === page) return list[i];
      if (p < page) before = list[i]; else break;
    }
    return before || list[0] || null;
  }
  function relayout() {
    var anchor = currentBlock();
    layout();
    show(anchor ? pageOf(anchor) : 0);
  }
  function fromHash() {
    var id = decodeURIComponent(location.hash.slice(1));
    if (id === "end") return show(pages - 1);
    var el = id && document.getElementById(id);
    if (!el && isChapter && !id) {
      var place = load(bookKey + "place", null);
      if (place && place.file === file && place.id) el = document.getElementById(place.id);
    }
    show(el ? pageOf(el) : 0);
  }

  /* ---------- remember place ---------- */
  var ready = false;
  function remember() {
    if (!ready || !isChapter) return;
    var b = currentBlock();
    save(bookKey + "place", { file: file, id: b ? b.id : null, ch: chapterNo, page: page + 1, pages: pages });
  }
  if (isChapter && chapterNo > load(bookKey + "furthest", 0)) save(bookKey + "furthest", chapterNo);

  /* ---------- small UI helpers ---------- */
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var openSheet = null;
  function closeSheet() {
    if (openSheet) { if (openSheet._cleanup) openSheet._cleanup(); openSheet.remove(); openSheet = null; }
    document.querySelectorAll(".lx-active").forEach(function (a) { a.classList.remove("lx-active"); });
  }
  function sheet(html, cls) {
    closeSheet();
    var s = el("div", "lx-ui lx-sheet " + (cls || ""), '<button class="lx-close" aria-label="Close">×</button>' + html);
    s.setAttribute("role", "dialog");
    s.querySelector(".lx-close").addEventListener("click", closeSheet);
    document.body.appendChild(s);
    openSheet = s;
    return s;
  }
  function toast(msg) {
    var t = el("div", "lx-ui lx-toast", esc(msg));
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }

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
  function unwrap(selector) {
    section.querySelectorAll(selector).forEach(function (w) {
      var parent = w.parentNode;
      while (w.firstChild) parent.insertBefore(w.firstChild, w);
      parent.removeChild(w);
      parent.normalize();
    });
  }
  function norm(s) { return s.replace(/\u2060/g, "").replace(/\s+/g, " "); }

  /* ---------- layers ---------- */
  var manifest = null, layerData = {}, layerOn = load(bookKey + "layers", null);
  var LAYERS = {
    plates: { apply: applyPlates, remove: function () {
      pageMedia = pageMedia.filter(function (m) { return m.kind !== "plate"; }); updateMedia(); } },
    notes: { apply: applyNotes, remove: function () { unwrap(".lx-note"); } },
    people: { apply: applyPeople, remove: function () { unwrap(".lx-name"); } },
    places: { apply: applyPlaces, remove: function () {
      pageMedia = pageMedia.filter(function (m) { return m.kind !== "place"; }); updateMedia(); closeDock(); } }
  };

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
  function applyNotes(d) {
    d.items.forEach(function (it, i) {
      var p = document.getElementById(it.at);
      if (!p || !section.contains(p)) return;
      var at = norm(p.textContent).indexOf(norm(it.quote));
      if (at < 0) at = p.textContent.indexOf(it.quote);
      if (at < 0) return;
      wrap(p, at, at + it.quote.length, function () {
        var s = el("span", "lx-note");
        s.dataset.note = i; s.tabIndex = 0; s.setAttribute("role", "button");
        return s;
      });
    });
  }
  var nameRe = null, nameIds = [];
  function applyPeople(d) {
    if (!nameRe) {
      var alts = [];
      d.items.forEach(function (person) {
        person.names.forEach(function (n) { alts.push({ n: n, id: person.id }); });
      });
      alts.sort(function (a, b) { return b.n.length - a.n.length; });
      nameIds = alts.map(function (a) { return a.id; });
      nameRe = new RegExp("\\b(?:" + alts.map(function (a) {
        return "(" + a.n.replace(/\./g, "\\.").replace(/ /g, "\\s+") + ")";
      }).join("|") + ")\\b", "g");
    }
    section.querySelectorAll("p[id]").forEach(function (p) {
      var text = p.textContent, m, found = [];
      nameRe.lastIndex = 0;
      while ((m = nameRe.exec(text))) {
        for (var g = 1; g < m.length; g++) if (m[g] !== undefined) { found.push([m.index, m.index + m[0].length, nameIds[g - 1]]); break; }
      }
      for (var k = found.length - 1; k >= 0; k--) {
        (function (f) {
          wrap(p, f[0], f[1], function () {
            var s = el("span", "lx-name");
            s.dataset.person = f[2]; s.tabIndex = 0; s.setAttribute("role", "button");
            return s;
          });
        })(found[k]);
      }
    });
  }

  function layerInfo(id) {
    return manifest && (manifest.layers || []).filter(function (l) { return l.id === id; })[0];
  }
  function isOn(id) {
    if (id === "plates") return !(layerOn && layerOn.plates === false);
    if (layerOn && id in layerOn) return layerOn[id];
    var l = layerInfo(id);
    return !!(l && l.on);
  }
  function setLayer(id, on) {
    layerOn = layerOn || {};
    layerOn[id] = on;
    save(bookKey + "layers", layerOn);
    return getLayer(id).then(function (d) {
      if (!d || !LAYERS[id]) return;
      LAYERS[id].remove();
      if (on) LAYERS[id].apply(d);
      relayout();
    });
  }
  function getLayer(id) {
    if (layerData[id]) return Promise.resolve(layerData[id]);
    var l = layerInfo(id);
    if (!l) return Promise.resolve(null);
    return fetch(l.file).then(function (r) { return r.json(); }).then(function (d) { layerData[id] = d; return d; })
      .catch(function () { return null; });
  }
  function startLayers() {
    if (!isChapter) return Promise.resolve();
    return fetch("book.json").then(function (r) { return r.json(); }).then(function (m) {
      manifest = m;
      var jobs = (m.layers || []).filter(function (l) { return LAYERS[l.id] && isOn(l.id); }).map(function (l) {
        return getLayer(l.id).then(function (d) { if (d) LAYERS[l.id].apply(d); });
      });
      return Promise.all(jobs);
    }).catch(function () { manifest = manifest || null; });
  }

  /* ---------- popups for notes, names and pictures ---------- */
  function showNote(span) {
    var d = layerData.notes, it = d && d.items[+span.dataset.note];
    if (!it) return;
    span.classList.add("lx-active");
    sheet('<div class="lx-kicker">Note' + (d.ai ? ' · <span class="lx-ai">AI-written</span>' : "") + "</div>" +
      '<p class="lx-quote">“' + esc(it.quote) + '”</p><p>' + esc(it.text) + "</p>", "lx-pop");
  }
  function showPerson(span) {
    var d = layerData.people, id = span.dataset.person, person = null;
    (d ? d.items : []).forEach(function (x) { if (x.id === id) person = x; });
    if (!person) return;
    span.classList.add("lx-active");
    sheet('<div class="lx-kicker">Who’s who' + (d.ai ? ' · <span class="lx-ai">AI-written</span>' : "") + "</div>" +
      '<p class="lx-name-title">' + esc(person.name) + "</p><p>" + esc(person.about) + "</p>" +
      '<p><a href="people.html#' + esc(person.id) + '">All characters ›</a></p>', "lx-pop");
  }
  /* "Media on this page": one toolbar button that lights up when the page has pictures
     (later: audio, maps). Layers register items here with the paragraph they belong to. */
  var pageMedia = [], mediaBtn = null;
  function onThisPage(p) {
    var rects = p.getClientRects(), base = section.getBoundingClientRect().left;
    if (!rects.length) return false;
    var first = Math.round((rects[0].left - base) / width), last = Math.round((rects[rects.length - 1].left - base) / width);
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
        return '<figure><img data-plate="' + m.i + '" src="' + esc(it.thumb) + '" alt="' + esc(it.caption) + '">' +
          '<figcaption>' + esc(it.caption) + ' <button class="lx-mini-full" data-plate="' + m.i + '">Full size ›</button></figcaption></figure>';
      }).join(""));
    box.setAttribute("role", "dialog");
    box.style.width = w + "px";
    box.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + "px";
    box.style.top = (r.bottom + 8) + "px";
    box.querySelector(".lx-close").addEventListener("click", closeSheet);
    box.querySelectorAll("[data-plate]").forEach(function (x) { x.addEventListener("click", function () { showPlate(x); }); });
    document.body.appendChild(box);
    openSheet = box;
    if (hasMap) {
      var f = box.querySelector("[data-follow]");
      f.addEventListener("click", function () { closeSheet(); openDock(); });
      if (dock) f.remove();
      var here = pagePlaces();
      mapOn(box.querySelector(".lx-mini-map"), true).then(function (m) {
        if (!m) return;
        box._map = m;
        var now = m.sceneAt(here.at), cap = box.querySelector(".lx-map-now");
        if (cap && now) cap.innerHTML = "The story is at <strong>" + esc(now.name) + "</strong>" +
          (now.fictional ? " <small>(invented by Austen)</small>" : now.region && now.region !== now.name ? ", " + esc(now.region) : "") +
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
      var opts = { data: r[1], compact: compact };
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
    for (var i = 0; i < list.length; i++) { if (pageOf(list[i]) <= page) last = list[i]; else break; }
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
     that flies to wherever the story goes as you turn pages. The page itself never changes. */
  function openDock() {
    if (dock || !isChapter) return;
    save(bookKey + "follow", true);
    dock = el("aside", "lx-ui lx-dock", '<div class="lx-dock-map"></div><div class="lx-dock-bar"><span class="lx-dock-now"></span>' +
      '<a href="places.html">Places</a><button class="lx-dock-close" aria-label="Close the map">×</button></div>');
    dock.querySelector(".lx-dock-close").addEventListener("click", function () { closeDock(true); });
    var anchor = currentBlock();
    document.body.insertBefore(dock, counter);
    root.classList.add("lx-following");
    placeDock();
    layout(); show(anchor ? pageOf(anchor) : 0);
    mapOn(dock.querySelector(".lx-dock-map"), true).then(function (m) {
      dockMap = m;
      if (m) { m.resize(); followDock(false); }
    });
  }
  function closeDock(byUser) {
    if (!dock) return;
    if (byUser) save(bookKey + "follow", false);
    var anchor = currentBlock();
    if (dockMap) dockMap.destroy();
    dock.remove(); dock = null; dockMap = null;
    root.classList.remove("lx-following");
    layout(); show(anchor ? pageOf(anchor) : 0);
  }
  function placeDock() {
    var nav = document.querySelector(".chapter-nav.top");
    if (dock && nav) root.style.setProperty("--dock-top", nav.getBoundingClientRect().bottom + "px");
  }
  var followTimer = null;
  function followDock(animate) {
    if (!dockMap || !ready) return;
    clearTimeout(followTimer);
    followTimer = setTimeout(function () {
      var here = pagePlaces(), now = dockMap.sceneAt(here.at), cap = dock && dock.querySelector(".lx-dock-now");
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
      '<figure class="lx-light-fig"><img alt=""><figcaption class="lx-light-cap"></figcaption></figure>' +
      '<button class="lx-light-nav next" aria-label="Next picture">›</button>');
    box.setAttribute("role", "dialog");
    var img = box.querySelector("img"), cap = box.querySelector(".lx-light-cap"), pos = Math.max(0, list.indexOf(i));
    function render() {
      var k = list[pos], it = d.items[k];
      box.classList.remove("lx-in");
      img.onload = function () { box.classList.add("lx-in"); };
      img.src = it.full; img.alt = it.caption;
      var here = isChapter && it.ch === chapterNo;
      cap.innerHTML = '<span class="lx-light-title">' + esc(it.caption) + "</span>" +
        '<small>' + esc(it.credit || d.by || "") + "</small>" +
        '<span class="lx-light-meta">' + (list.length > 1 ? (pos + 1) + " of " + list.length : "") +
        (here ? "" : ' <a href="ch-' + ("00" + it.ch).slice(-3) + ".html#" + esc(it.at) + '">Read this moment ›</a>') + "</span>";
      box.querySelector(".prev").disabled = pos === 0;
      box.querySelector(".next").disabled = pos === list.length - 1;
      if (img.complete) box.classList.add("lx-in");
    }
    function step(n) { var p = pos + n; if (p < 0 || p >= list.length) return; pos = p; render(); }
    box.querySelector(".prev").addEventListener("click", function (e) { e.stopPropagation(); step(-1); });
    box.querySelector(".next").addEventListener("click", function (e) { e.stopPropagation(); step(1); });
    box.querySelector(".lx-close").addEventListener("click", function () { closeSheet(); });
    box.addEventListener("click", function (e) { if (!e.target.closest("a, button")) closeSheet(); });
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
    box._cleanup = function () { document.removeEventListener("keydown", box._key, true); };
    document.body.appendChild(box);
    openSheet = box;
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
  var author = "Jane Austen";
  function chapterLabel() { return isChapter ? "Chapter " + chapterNo : ""; }
  function shareUrl(id, quote) {
    var top = null;
    try { top = inFrame && sessionStorage.getItem("liber:top"); } catch (e) {}
    if (top) return top + "#" + id;   /* preview: the host passes only #name to the book */
    var u = location.origin + location.pathname + "#" + id;
    if (quote) u += ":~:text=" + encodeURIComponent(quote).replace(/-/g, "%2D");
    return u;
  }
  function trimQuote(text) {
    text = norm(text).trim();
    if (text.length <= 320) return text;
    var cut = text.slice(0, 320), stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    return stop > 120 ? cut.slice(0, stop + 1) + " …" : cut.replace(/\s+\S*$/, "") + " …";
  }
  function shareSheet(block, quote) {
    var list = Array.prototype.slice.call(section.querySelectorAll("p[id]"));
    var idx = Math.max(0, list.indexOf(block));
    function render() {
      var p = list[idx], q = quote || p.textContent, shown = trimQuote(q), url = shareUrl(p.id, quote ? norm(quote).trim() : null);
      var text = "“" + shown + "” — " + author + ", " + bookTitle;
      var native = !!navigator.share && !inFrame;
      /* With a system share sheet (phones, Macs): one Share button. Without one (many
         desktop browsers): direct buttons, so no two buttons ever do the same thing. */
      var targets = native ? '<button data-act="link" class="lx-primary">Share…</button>' :
        '<a class="lx-primary" target="_blank" rel="noopener" href="mailto:?subject=' + encodeURIComponent(bookTitle) +
          "&body=" + encodeURIComponent(text + "\n\n" + url) + '">Email</a>' +
        '<a target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(text + " " + url) + '">WhatsApp</a>' +
        '<a target="_blank" rel="noopener" href="https://x.com/intent/post?text=' + encodeURIComponent(text.length > 200 ? text.slice(0, 197) + "…”" : text) +
          "&url=" + encodeURIComponent(url) + '">X</a>';
      var s = sheet(
        '<div class="lx-kicker">Share ' + (quote ? "this quote" : "this paragraph") + "</div>" +
        '<figure class="lx-card"><blockquote>' + esc(shown) + "</blockquote><figcaption>" + esc(author) + " · <cite>" +
        esc(bookTitle) + "</cite> · " + esc(chapterLabel()) + "</figcaption></figure>" +
        (quote ? "" : '<div class="lx-step"><button data-step="-1" aria-label="Previous paragraph">‹</button>' +
          "<span>Paragraph " + (idx + 1) + " of " + list.length + '</span><button data-step="1" aria-label="Next paragraph">›</button></div>') +
        '<div class="lx-actions">' + targets + '<button data-act="copy">Copy link</button>' +
        (quote ? '<button data-act="image">' + (native ? "Share picture" : "Save picture") + "</button>" : "") + "</div>" +
        (quote ? "" : '<p class="lx-hint">Tip: select a few words to share them as a quote or a picture.</p>') +
        '<input class="lx-url" readonly value="' + esc(url) + '" aria-label="Link to this paragraph">', "lx-share");
      s.querySelectorAll("[data-step]").forEach(function (b) {
        b.addEventListener("click", function () { idx = Math.max(0, Math.min(list.length - 1, idx + +b.dataset.step)); render(); });
      });
      s.querySelector('[data-act="copy"]').addEventListener("click", function () { copy(url, s); });
      var shareBtn = s.querySelector('[data-act="link"]');
      if (shareBtn) shareBtn.addEventListener("click", function () {
        navigator.share({ title: bookTitle, text: text, url: url }).catch(function (e) {
          if (!e || e.name !== "AbortError") copy(url, s);
        });
      });
      if (quote) s.querySelector('[data-act="image"]').addEventListener("click", function () { shareImage(shown, url); });
      s.querySelector(".lx-url").addEventListener("focus", function () { this.select(); });
    }
    render();
  }
  function copy(text, s) {
    var done = function () { toast("Link copied. Paste it anywhere."); };
    var fallback = function () { var i = s.querySelector(".lx-url"); i.focus(); i.select(); try { document.execCommand("copy"); done(); } catch (e) { toast("Select the link and copy it"); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }
  function cardCanvas(quote) {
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
    x.fillText(author + ", " + bookTitle, 120, H - 230);
    x.font = "34px " + serif; x.fillText(chapterLabel(), 120, H - 180);
    x.fillStyle = "#7a2e2a"; x.font = "30px system-ui, sans-serif";
    x.fillText("LIBER · Free the book · liberfree.org", 120, H - 110);
    return c;
  }
  function shareImage(quote, url) {
    var c = cardCanvas(quote);
    c.toBlob(function (blob) {
      var f = new File([blob], "liber-quote.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], text: url }).catch(function (e) { if (!e || e.name !== "AbortError") toast("Sharing pictures isn’t allowed here"); });
      } else {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = "liber-quote.png";
        document.body.appendChild(a); a.click(); a.remove();
        toast("Picture saved");
      }
    }, "image/png");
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
          var s2 = window.getSelection(), t2 = String(s2).trim(), p2 = pill.target;
          pill.remove(); pill = null;
          if (s2.removeAllRanges) s2.removeAllRanges();
          shareSheet(p2, t2);
        });
        document.body.appendChild(pill);
      }
      pill.target = p;
    } else if (pill) { pill.remove(); pill = null; }
  });

  /* Someone shared this with you. */
  function welcome() {
    var id = decodeURIComponent(location.hash.slice(1)), p = id && document.getElementById(id);
    if (!p) return;
    if (sharedQuote) {
      var at = norm(p.textContent).indexOf(norm(sharedQuote));
      if (at >= 0) wrap(p, at, at + norm(sharedQuote).length, function () { return el("mark", "lx-shared"); });
    } else p.classList.add("lx-shared-p");
    var notesOn = isOn("notes");
    var b = el("div", "lx-ui lx-welcome",
      '<p><strong>Shared with you:</strong> a ' + (sharedQuote ? "line" : "passage") + " from <cite>" + esc(bookTitle) + "</cite> by " + esc(author) +
      ". It is free to read, here, with no app.</p>" +
      '<div class="lx-actions">' + (notesOn ? "" : '<button data-w="notes" class="lx-primary">Turn on notes</button>') +
      '<button data-w="read">Keep reading</button><a href="index.html">From the beginning</a></div>');
    function back() { layout(); show(pageOf(p)); }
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

  /* ---------- toolbar and settings panel ---------- */
  /* ---------- layer controls: three designs to try (Aa > Try a design) ---------- */
  var toggleStyle = load("liber:toggles", "editions");   /* "editions" | "chips" | "list" */
  var EDITIONS = [
    { id: "plain", name: "Plain", about: "Just Austen’s words.", on: [] },
    { id: "illustrated", name: "Illustrated", about: "Thomson’s 1894 drawings and the story map.", on: ["plates", "places"] },
    { id: "annotated", name: "Annotated", about: "All that, plus notes and who’s who.", on: ["plates", "places", "notes", "people"] }
  ];
  var LAYER_NAMES = { plates: "Pictures", notes: "Notes", people: "Who’s who", places: "Map" };
  function toggleable() {
    return manifest ? (manifest.layers || []).filter(function (l) { return LAYERS[l.id]; }).map(function (l) { return l.id; }) : [];
  }
  function currentEdition() {
    var ids = toggleable(), hit = null;
    EDITIONS.forEach(function (e) {
      if (ids.every(function (id) { return isOn(id) === (e.on.indexOf(id) >= 0); })) hit = e;
    });
    return hit;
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
        if (id === "people") return n ? n + (n > 1 ? " people" : " person") : "who’s who";
        return n ? n + " " + (n > 1 ? name.toLowerCase() : name.toLowerCase().replace(/s$/, "")) : name.toLowerCase();
      });
      toast((label ? label + ": " : "") + bits.join(", ") + (isChapter ? " in this chapter" : ""));
      if (turnedOn.indexOf("plates") >= 0 || turnedOn.indexOf("places") >= 0) {
        if (mediaBtn) { mediaBtn.classList.remove("lx-pulse"); void mediaBtn.offsetWidth; mediaBtn.classList.add("lx-pulse"); }
      }
    });
  }
  function layerRows(only) {
    var layers = manifest ? (manifest.layers || []).filter(function (l) { return LAYERS[l.id] && (!only || only(l)); }) : [];
    return layers.map(function (l) {
      return '<label class="lx-toggle"><input type="checkbox" data-layer="' + esc(l.id) + '"' + (isOn(l.id) ? " checked" : "") +
        "><span><strong>" + esc(l.title) + "</strong><small>" + esc(l.about || "") + (l.ai ? ' · <span class="lx-ai">AI-written</span>' : "") +
        "</small></span></label>";
    }).join("");
  }
  function editionCards() {
    var cur = currentEdition();
    return '<div class="lx-editions" role="radiogroup" aria-label="Edition">' + EDITIONS.map(function (e) {
      return '<button class="lx-ed" data-ed="' + e.id + '" role="radio" aria-checked="' + (cur && cur.id === e.id) + '">' +
        '<span class="lx-ed-art lx-ed-' + e.id + '" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' +
        "<strong>" + esc(e.name) + "</strong><small>" + esc(e.about) + "</small></button>";
    }).join("") + "</div>" +
      '<p class="lx-hint lx-ed-now">' + (cur ? "" : "Your own mix. ") + "Austen’s words never change.</p>";
  }
  function settingsPanel() {
    var extras = manifest && manifest.extras ? manifest.extras.map(function (x) {
      return '<a href="' + esc(x.file) + '">' + esc(x.title) + " ›</a>";
    }).join("") : "";
    var layersBlock = "";
    if (manifest) {
      if (toggleStyle === "editions") {
        layersBlock = '<div class="lx-kicker">Edition</div>' + editionCards() +
          '<details class="lx-custom"><summary>Choose layers one by one</summary>' + layerRows() + "</details>";
      } else if (toggleStyle === "chips") {
        layersBlock = '<div class="lx-kicker">Layers</div><p class="lx-hint">Layers now live in the bar under the toolbar. Tap the layers button to show it.</p>';
      } else {
        layersBlock = '<div class="lx-kicker">Layers</div><p class="lx-hint">Layers sit on top of the text. Austen’s words never change.</p>' + layerRows();
      }
    }
    var s = sheet(
      '<div class="lx-kicker">Text size</div><div class="lx-size"><button data-size="-1" aria-label="Smaller text">A−</button>' +
      "<span>" + Math.round(SIZES[size] * 100) + '%</span><button data-size="1" aria-label="Larger text">A+</button></div>' +
      layersBlock +
      (layerInfo("places") ? '<label class="lx-toggle lx-sub"><input type="checkbox" data-follow' + (dock ? " checked" : "") +
        (isOn("places") ? "" : " disabled") + '><span><strong>Keep the map open while reading</strong>' +
        "<small>The map sits beside the page and follows the story.</small></span></label>" : "") +
      (extras ? '<div class="lx-kicker">Explore</div><div class="lx-extras">' + extras + "</div>" : "") +
      '<div class="lx-kicker">Try a design <span class="lx-exp">experiment</span></div>' +
      '<div class="lx-seg" role="radiogroup" aria-label="Layer controls">' +
      [["editions", "Editions"], ["chips", "Layer bar"], ["list", "List"]].map(function (o) {
        return '<button data-style="' + o[0] + '" aria-pressed="' + (toggleStyle === o[0]) + '">' + o[1] + "</button>";
      }).join("") + "</div>", "lx-settings");
    s.querySelectorAll("[data-size]").forEach(function (b) {
      b.addEventListener("click", function () {
        size = Math.max(0, Math.min(SIZES.length - 1, size + +b.dataset.size));
        save("liber:size", size); applySize(); relayout();
        s.querySelector(".lx-size span").textContent = Math.round(SIZES[size] * 100) + "%";
      });
    });
    function syncFollow() {
      var f = s.querySelector("[data-follow]");
      if (f) { f.disabled = !isOn("places"); if (!isOn("places")) f.checked = false; }
    }
    function syncAll() {
      s.querySelectorAll("[data-layer]").forEach(function (b) { b.checked = isOn(b.dataset.layer); });
      var cur = currentEdition();
      s.querySelectorAll("[data-ed]").forEach(function (b) { b.setAttribute("aria-checked", !!cur && cur.id === b.dataset.ed); });
      var now = s.querySelector(".lx-ed-now");
      if (now) now.textContent = (cur ? "" : "Your own mix. ") + "Austen’s words never change.";
      syncFollow(); syncChips();
    }
    s.querySelectorAll("[data-layer]").forEach(function (box) {
      box.addEventListener("change", function () {
        applyLayers(box.checked ? toggleable().filter(function (id) { return isOn(id) || id === box.dataset.layer; })
                                : toggleable().filter(function (id) { return isOn(id) && id !== box.dataset.layer; })).then(syncAll);
      });
    });
    s.querySelectorAll("[data-ed]").forEach(function (b) {
      b.addEventListener("click", function () {
        var e = EDITIONS.filter(function (x) { return x.id === b.dataset.ed; })[0];
        closeSheet();   /* let the reader watch the page change */
        applyLayers(e.on, e.name + " edition");
      });
    });
    s.querySelectorAll("[data-style]").forEach(function (b) {
      b.addEventListener("click", function () {
        toggleStyle = b.dataset.style; save("liber:toggles", toggleStyle);
        layerBar(); settingsPanel();
      });
    });
    var follow = s.querySelector("[data-follow]");
    if (follow) follow.addEventListener("change", function () { if (follow.checked) { closeSheet(); openDock(); } else closeDock(true); });
  }

  /* Design 2: a layers button in the toolbar opens a slim bar of chips under it. */
  var chipBar = null, layersBtn = null;
  function syncChips() {
    if (!chipBar) return;
    chipBar.querySelectorAll("[data-chip]").forEach(function (c) {
      var id = c.dataset.chip, on = isOn(id), n = on ? chapterCount(id) : null;
      c.setAttribute("aria-pressed", on);
      c.querySelector("em").textContent = n ? n : "";
    });
    if (layersBtn) layersBtn.classList.toggle("lx-any", toggleable().some(function (id) { return id !== "plates" && isOn(id); }));
  }
  function layerBar() {
    if (!isChapter) return;
    var nav = document.querySelector(".lx-bar");
    if (toggleStyle !== "chips") {
      if (chipBar) { chipBar.remove(); chipBar = null; relayout(); }
      if (layersBtn) { layersBtn.remove(); layersBtn = null; }
      return;
    }
    if (!layersBtn && nav && mediaBtn) {
      layersBtn = el("button", "lx-layers-btn",
        '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3l9 5-9 5-9-5z M3 13l9 5 9-5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>');
      layersBtn.type = "button"; layersBtn.setAttribute("aria-label", "Layers"); layersBtn.setAttribute("aria-expanded", "false");
      layersBtn.addEventListener("click", function (e) {
        e.preventDefault(); closeSheet();
        var open = !chipBar;
        if (open) openChips(); else { chipBar.remove(); chipBar = null; relayout(); }
        layersBtn.setAttribute("aria-expanded", open);
      });
      nav.insertBefore(layersBtn, mediaBtn);
    }
    syncChips();
  }
  function openChips() {
    var ids = toggleable();
    chipBar = el("div", "lx-ui lx-chips", ids.map(function (id) {
      var l = layerInfo(id);
      return '<button data-chip="' + id + '" aria-pressed="' + isOn(id) + '">' + esc(LAYER_NAMES[id] || l.title) +
        (l.ai ? '<sup title="AI-written">AI</sup>' : "") + "<em></em></button>";
    }).join(""));
    var nav = document.querySelector(".lx-bar");
    nav.after(chipBar);
    Promise.all(ids.map(getLayer)).then(syncChips);
    chipBar.querySelectorAll("[data-chip]").forEach(function (c) {
      c.addEventListener("click", function () {
        var id = c.dataset.chip, on = !isOn(id);
        applyLayers(on ? ids.filter(function (x) { return isOn(x) || x === id; }) : ids.filter(function (x) { return isOn(x) && x !== id; }))
          .then(syncChips);
      });
    });
    relayout();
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
    nav.appendChild(btn("‹", "Previous page", function () { go(-1); }, "lx-turn"));
    var contents = el("a", "lx-contents", "Contents"); contents.href = "index.html";
    nav.appendChild(contents);
    nav.appendChild(btn("Ch. " + chapterNo + '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
      "Chapter " + chapterNo + ". Go to another chapter", chapterPicker, "lx-where"));
    mediaBtn = btn('<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
      '<circle cx="9" cy="10" r="1.7" fill="currentColor"/><path d="M4 17l5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
      "Pictures on this page", showPageMedia, "lx-media");
    mediaBtn.disabled = true; mediaBtn.setAttribute("aria-label", "No pictures on this page");
    nav.appendChild(mediaBtn);
    nav.appendChild(btn("Aa", "Text size and layers", settingsPanel, "lx-aa"));
    nav.appendChild(btn('<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Share</span>',
      "Share this page", function () { shareSheet(currentBlock(), null); }, "lx-share-btn"));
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
    var back = el("a", "lx-back", place && place.file ? "‹ Back to Chapter " + place.ch : "‹ Contents");
    back.href = place && place.file ? place.file + (place.id ? "#" + place.id : "") : "index.html";
    nav.appendChild(back);
    var pick = el("button", "lx-where", "Chapters" + '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>');
    pick.type = "button"; pick.setAttribute("aria-label", "Go to a chapter or another extra");
    pick.addEventListener("click", function (e) { e.preventDefault(); chapterPicker(); });
    nav.appendChild(pick);
  }

  /* ---------- chapter picker (tap "Ch. n") ---------- */
  function chapterPicker() {
    var furthest = load(bookKey + "furthest", 0);
    function cell(n) {
      var f = "ch-" + ("00" + n).slice(-3) + ".html";
      return '<a href="' + f + '" class="lx-ch' + (n === chapterNo ? " lx-ch-now" : n <= furthest ? " lx-ch-read" : "") + '"' +
        (n === chapterNo ? ' aria-current="page"' : "") + ">" + n + "</a>";
    }
    function render(parts) {
      var s = sheet('<div class="lx-kicker">Go to a chapter</div>' + parts.map(function (pt) {
        var cells = "";
        for (var n = pt.from; n <= pt.to; n++) cells += cell(n);
        return (pt.title ? '<p class="lx-part">' + esc(pt.title) + "</p>" : "") + '<div class="lx-chgrid">' + cells + "</div>";
      }).join("") + '<div class="lx-extras"><a href="index.html">Title page ›</a>' +
        (manifest && manifest.extras ? manifest.extras.map(function (x) { return '<a href="' + esc(x.file) + '">' + esc(x.title) + " ›</a>"; }).join("") : "") +
        "</div>", "lx-chapters");
      var now = s.querySelector(".lx-ch-now");
      if (now) now.focus();
    }
    /* Volumes come from the title page's contents, so any book's parts work; else one grid. */
    var total = manifest && manifest.chapters ? manifest.chapters.length : chapterNo;
    fetch("index.html").then(function (r) { return r.text(); }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, "text/html"), parts = [];
      doc.querySelectorAll(".toc .part").forEach(function (sec) {
        var ol = sec.querySelector("ol"), h = sec.querySelector("h3"), from = +(ol && ol.getAttribute("start") || 1);
        parts.push({ title: h ? h.textContent : "", from: from, to: from + (ol ? ol.children.length : 0) - 1 });
      });
      render(parts.length ? parts : [{ title: "", from: 1, to: total }]);
    }).catch(function () { render([{ title: "", from: 1, to: total }]); });
  }

  /* ---------- title page, characters, timeline ---------- */
  function titlePage() {
    var start = document.querySelector(".book-head .start");
    var place = load(bookKey + "place", null);
    if (start && place && place.file) {
      var c = el("a", "start continue", "Continue · Chapter " + place.ch);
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
    var b = el("button", "lx-ui lx-reveal", "Show everything (spoilers) · " + count + " hidden");
    b.addEventListener("click", function () {
      section.querySelectorAll(".lx-spoiler").forEach(function (x) { x.classList.remove("lx-spoiler"); });
      b.remove(); relayout();
    });
    var lede = section.querySelector(".lede");
    (lede || section.firstElementChild).after(b);
  }

  /* ---------- input ---------- */
  main.addEventListener("click", function (e) {
    var t = e.target;
    if (isChapter && t.closest(".chapter > h1")) { chapterPicker(); return; }
    var plate = t.closest("[data-plate]"), hit = t.closest(".lx-note, .lx-name");
    if (plate) { e.preventDefault(); showPlate(plate); return; }
    if (hit) { if (hit.classList.contains("lx-note")) showNote(hit); else showPerson(hit); return; }
    if (openSheet) { closeSheet(); return; }
    if (t.closest("a, button, input, label, .lx-map") || String(window.getSelection())) return;
    go(e.clientX < main.clientWidth / 3 ? -1 : 1);
  });
  main.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.matches(".lx-note, .lx-name")) e.target.click();
  });
  var startX = null, startY = 0;
  main.addEventListener("touchstart", function (e) {
    if (e.target.closest(".lx-map")) { startX = null; return; }
    startX = e.touches[0].clientX; startY = e.touches[0].clientY;
  }, { passive: true });
  main.addEventListener("touchend", function (e) {
    if (startX === null) return;
    var dx = e.changedTouches[0].clientX - startX, dy = e.changedTouches[0].clientY - startY;
    startX = null;
    if (String(window.getSelection())) return;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { e.preventDefault(); closeSheet(); go(dx < 0 ? 1 : -1); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.matches("input") || e.target.closest(".lx-map")) return;
    if (e.key === "Escape") return closeSheet();
    if (["ArrowRight", "PageDown", " "].indexOf(e.key) >= 0) { e.preventDefault(); go(e.shiftKey && e.key === " " ? -1 : 1); }
    if (["ArrowLeft", "PageUp"].indexOf(e.key) >= 0) { e.preventDefault(); go(-1); }
  });
  /* The page never scrolls: undo any scroll the browser makes (find, focus, text selection). */
  function unscroll() {
    if (main.scrollLeft || main.scrollTop) { main.scrollLeft = 0; main.scrollTop = 0; }
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  }
  main.addEventListener("scroll", unscroll);
  window.addEventListener("scroll", unscroll);

  /* On pages without the toolbar, Previous and Next links still turn pages. */
  document.querySelectorAll(".chapter-nav a[rel]").forEach(function (a) {
    a.addEventListener("click", function (e) { e.preventDefault(); go(a.rel === "prev" ? -1 : 1); });
  });
  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { placeDock(); relayout(); if (dockMap) dockMap.resize(); }, 120);
  });
  window.addEventListener("hashchange", function () { fromHash(); });

  /* ---------- start ---------- */
  toolbar();
  extrasBar();
  /* The chapter heading on the page is a way in to the chapter list too. */
  var heading = isChapter && section.querySelector(":scope > h1");
  if (heading) { heading.classList.add("lx-ch-head"); heading.title = "Go to another chapter"; heading.tabIndex = 0; heading.setAttribute("role", "button");
    heading.addEventListener("keydown", function (e) { if (e.key === "Enter") chapterPicker(); }); }
  if (!isChapter && file !== "index.html" && file !== "") { spoilers(); placesPage(); galleryPage(); }
  if (file === "index.html" || file === "") titlePage();
  layout();
  fromHash();
  startLayers().then(function () {
    if (isChapter && arrivedShared) welcome();
    layout(); fromHash(); ready = true; remember(); layerBar();
    if (isChapter && isOn("places") && layerData.places && load(bookKey + "follow", false)) openDock();
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (ready) relayout(); });
})();
