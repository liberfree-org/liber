/* A book page's "Want to read" button. Your book lists live on this device, and in your account when
   you're signed in (see account.js). They show on your reading page at /account/. */
(function () {
  "use strict";
  function go() {
    var A = window.LiberAccount, b = document.querySelector("[data-want]");
    if (!A || !A.list || !b) return;
    var slug = b.dataset.want;
    var LABEL = { want: "✓ Want to read", reading: "✓ Reading", read: "✓ Read" };
    function draw() {
      var s = (A.list()[slug] || {}).s;
      b.textContent = LABEL[s] || "Want to read";
      b.setAttribute("aria-pressed", s && s !== "none" ? "true" : "false");
      b.title = s && s !== "none" ? "On your reading page. Tap to remove." : "Keep it on your reading page";
    }
    b.hidden = false; draw();
    b.addEventListener("click", function () {
      var s = (A.list()[slug] || {}).s;
      A.setStatus(slug, s && s !== "none" ? "none" : "want");
      draw();
    });
    if (A.signedIn()) A.syncList().then(draw);
  }
  if (window.LiberAccount) go(); else window.addEventListener("liber-account", go, { once: true });
})();
