/* Working with Claude: Copy buttons for Try it cards, and re-pagination when an answer opens.
   Optional: the book reads without this file. Every card already has an Open in Claude link. */
(function () {
  "use strict";
  function copyText(t, btn) {
    var done = function () { var o = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = o; }, 1600); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { fallback(t); done(); });
    else { fallback(t); done(); }
  }
  function fallback(t) {
    var a = document.createElement("textarea"); a.value = t; a.setAttribute("readonly", ""); a.style.position = "fixed"; a.style.opacity = "0";
    document.body.appendChild(a); a.select(); try { document.execCommand("copy"); } catch (e) {} document.body.removeChild(a);
  }
  function init() {
    var cards = document.querySelectorAll(".try-card, .ba");
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i], acts = card.querySelector(".try-actions");
      var prompt = card.querySelector(".ba-after .ba-prompt") || card.querySelector(".try-prompt");
      if (!acts || !prompt) continue;
      var b = document.createElement("button"); b.type = "button"; b.className = "try-copy"; b.textContent = "Copy";
      (function (p, btn) { btn.addEventListener("click", function (e) { e.stopPropagation(); copyText(p.textContent, btn); }); })(prompt, b);
      acts.appendChild(b);
    }
    /* Opening an answer makes the chapter longer: tell the reader to measure the pages again. */
    var ds = document.querySelectorAll(".check details");
    for (var j = 0; j < ds.length; j++) ds[j].addEventListener("toggle", function () { window.dispatchEvent(new Event("resize")); });
    /* Taps on cards' buttons and links must not turn the page. */
    var stops = document.querySelectorAll(".try-actions a, .try-actions button, .check summary");
    for (var k = 0; k < stops.length; k++) stops[k].addEventListener("click", function (e) { e.stopPropagation(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
