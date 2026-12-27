/* The home page's "Keep reading" link: the book this reader has open (open-book.js), at their place. build.mjs puts both
   scripts inside the home page, straight after the empty link, so its space is there before the page is first drawn.
   The store adds one to the day's total of home page visits, and one when the link is used (worker/count.js). It isn't
   told which book. */
(function () {
  "use strict";
  function count(kind) {
    if (navigator.webdriver) return;   /* our own site tests */
    try { navigator.sendBeacon("/api/count", JSON.stringify({ slug: "(home)", kind: kind })); } catch (e) {}
  }
  count("home");
  var link = document.getElementById("keep-reading"), open = window.bookstreamOpenBook();
  if (!open) return;
  link.hidden = false;
  open.then(function (b) {
    if (!b) { link.hidden = true; return; }
    link.querySelector("img").src = b.cover;
    link.querySelector(".kr-t").textContent = b.title;
    link.querySelector(".kr-p").textContent = b.label;
    link.href = b.href;
  });
  function used(e) { if (link.href && e.button < 2) count("home_continue"); }
  link.addEventListener("click", used);
  link.addEventListener("auxclick", used);   /* middle click: opens in a new tab */
})();
