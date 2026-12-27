/* A book page's "Want to read" button. Book lists are for Members (see account.js) and show on /account/.
   Signed out, the button leads to sign-in and the book joins the list from there. */
(function () {
  "use strict";
  function go() {
    var A = window.LiberAccount, b = document.querySelector("[data-want]");
    if (!A || !A.list || !b) return;
    var slug = b.dataset.want;
    var LABEL = { want: "✓ Want to read", reading: "✓ Reading" };
    function draw() {
      var s = A.signedIn() && (A.list()[slug] || {}).s;
      b.textContent = LABEL[s] || "Want to read";
      b.setAttribute("aria-pressed", s && s !== "none" ? "true" : "false");
      b.hidden = s === "read";   /* the "✓ Finished" button (progress.js) says it */
      b.title = s && s !== "none" ? "On your reading page. Tap to remove." : "Keep it on your reading page";
    }
    draw();
    window.addEventListener("bookstream-progress", draw);
    b.addEventListener("click", function () {
      if (!A.signedIn()) { A.want(slug); return; }
      var s = (A.list()[slug] || {}).s;
      A.setStatus(slug, s && s !== "none" ? "none" : "want");
      draw();
    });
    if (A.signedIn()) A.syncList().then(draw);
  }
  if (window.LiberAccount) go(); else window.addEventListener("liber-account", go, { once: true });
})();
