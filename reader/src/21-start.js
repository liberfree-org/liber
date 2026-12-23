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
