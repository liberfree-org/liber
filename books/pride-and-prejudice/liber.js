/* Liber paged reading. Optional: without this script the chapter scrolls.
   Turns a chapter into screen-sized pages: tap the right side or swipe left for
   the next page, the left side or swipe right for the previous one. Arrow keys,
   Space and Page Up/Down work too. Past the last page it opens the next chapter.
   MIT licence, The Liber contributors. */
(function () {
  "use strict";
  var root = document.documentElement;
  var main = document.querySelector("main");
  var section = document.querySelector("main .chapter, main .flow");
  if (!main || !section || !("columnWidth" in root.style || "webkitColumnWidth" in root.style)) return;
  root.classList.add("paged");

  var next = document.querySelector('link[rel="next"]');
  var prev = document.querySelector('link[rel="prev"]');
  var counter = document.createElement("div");
  counter.className = "page-count";
  counter.setAttribute("aria-live", "polite");
  document.body.appendChild(counter);

  var page = 0, pages = 1, width = 1;

  function layout() {
    var w = main.clientWidth;
    var margin = Math.max(20, (w - 600) / 2);
    root.style.setProperty("--page-margin", margin + "px");
    root.style.setProperty("--page-column", (w - 2 * margin) + "px");
    width = w;
    pages = Math.max(1, Math.round(main.scrollWidth / w));
  }
  function show(n) {
    page = Math.max(0, Math.min(n, pages - 1));
    main.scrollLeft = page * width;
    counter.textContent = (page + 1) + " / " + pages;
  }
  function pageOf(el) {
    var x = el.getBoundingClientRect().left + main.scrollLeft - main.getBoundingClientRect().left;
    return Math.floor(x / width);
  }
  function go(dir) {
    if (dir > 0 && page >= pages - 1) { if (next) location.href = next.getAttribute("href"); return; }
    if (dir < 0 && page <= 0) { if (prev) location.href = prev.getAttribute("href") + "#end"; return; }
    show(page + dir);
  }
  function fromHash() {
    var id = decodeURIComponent(location.hash.slice(1));
    if (id === "end") return show(pages - 1);
    var el = id && document.getElementById(id);
    show(el ? pageOf(el) : 0);
  }

  main.addEventListener("click", function (e) {
    if (e.target.closest("a") || String(window.getSelection())) return;
    go(e.clientX < main.clientWidth / 3 ? -1 : 1);
  });
  var startX = null, startY = 0;
  main.addEventListener("touchstart", function (e) {
    startX = e.touches[0].clientX; startY = e.touches[0].clientY;
  }, { passive: true });
  main.addEventListener("touchend", function (e) {
    if (startX === null) return;
    var dx = e.changedTouches[0].clientX - startX, dy = e.changedTouches[0].clientY - startY;
    startX = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { e.preventDefault(); go(dx < 0 ? 1 : -1); }
  });
  document.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (["ArrowRight", "PageDown", " "].indexOf(e.key) >= 0) { e.preventDefault(); go(e.shiftKey && e.key === " " ? -1 : 1); }
    if (["ArrowLeft", "PageUp"].indexOf(e.key) >= 0) { e.preventDefault(); go(-1); }
  });
  main.addEventListener("scroll", function () {   /* keep pages aligned if the browser scrolls */
    var n = Math.round(main.scrollLeft / width);
    if (Math.abs(main.scrollLeft - n * width) > 2) show(n);
  });
  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { var r = page / pages; layout(); show(Math.round(r * pages)); }, 120);
  });
  window.addEventListener("hashchange", fromHash);

  layout();
  fromHash();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { layout(); fromHash(); });
})();
