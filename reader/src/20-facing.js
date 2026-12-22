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
    st.textContent = STYLES("facing");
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

