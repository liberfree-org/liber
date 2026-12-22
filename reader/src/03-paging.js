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

