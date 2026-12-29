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
    st.textContent = STYLES("page-edges");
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

