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
    st.textContent = STYLES("base") + STYLES("eink");
    document.head.appendChild(st);
  })();

