/* Reading-path progress for signed-in readers: a tick on each finished book, "3 of 7 finished" on each path, and the
   "Mark as finished" button on path and book pages. A finished book is one on the reader's Finished list (status "read"
   in account.js): it gets there when they reach its last chapter here, or with the button for a book read elsewhere.
   Only the reader sees any of this. Everything is worked out in the browser from their own list. */
(function () {
  "use strict";
  var LIST = "bookstream:list";
  function go() {
    var A = window.LiberAccount;
    if (!A || !A.list) return;
    var before = {};   /* what a book was before the button was pressed, so pressing it again puts it back */

    /* A book and the retired editions it replaced (data-was): the newest change among them counts. */
    function entry(list, slug, was) {
      return [slug].concat(was || []).map(function (s) { return list[s]; }).filter(Boolean).sort(function (a, b) { return b.t - a.t; })[0] || null;
    }
    function words(v) { return (v || "").split(" ").filter(Boolean); }
    /* data-books: "slug slug|old-slug slug" in reading order */
    function count(list, spec) {
      var all = words(spec);
      return { of: all.length, n: all.filter(function (x) { var s = x.split("|"), e = entry(list, s[0], s.slice(1)); return e && e.s === "read"; }).length };
    }
    function label(c) { return c.n === c.of ? "✓ Path completed" : c.n + " of " + c.of + " finished"; }

    function draw() {
      var on = A.signedIn(), list = on ? A.list() : {};
      document.querySelectorAll("[data-pg-out]").forEach(function (el) { el.hidden = on; });
      /* Path cards and the paths named on a book page: only once a book on that path is finished. */
      document.querySelectorAll("[data-pg-count]").forEach(function (el) {
        var c = count(list, el.dataset.books);
        el.hidden = !on || !c.n; el.textContent = c.n ? label(c) : "";
        el.classList.toggle("pg-done", c.n === c.of);
      });
      /* The top of a path page: always there when signed in, so the buttons below make sense at 0. */
      document.querySelectorAll("[data-pg-top]").forEach(function (el) {
        var c = count(list, el.dataset.books), p = el.querySelector("p"), text = label(c);
        el.hidden = !on;
        if (p.textContent !== text) p.textContent = text;
        el.querySelector("i").style.width = (c.of ? c.n / c.of * 100 : 0) + "%";
        el.classList.toggle("pg-done", c.n === c.of);
      });
      document.querySelectorAll("[data-finish]").forEach(function (b) {
        var e = entry(list, b.dataset.finish, words(b.dataset.was)), done = !!e && e.s === "read", step = b.closest(".step");
        b.hidden = !on;
        b.textContent = done ? "✓ Finished" : "Mark as finished";
        b.setAttribute("aria-pressed", done ? "true" : "false");
        b.title = done ? "Tap to undo" : "For a book you've read here or anywhere else";
        if (step) {
          var n = step.querySelector(".n");
          step.classList.toggle("finished", done);
          n.textContent = done ? "✓" : n.dataset.n;
          if (done) n.setAttribute("aria-label", "Book " + n.dataset.n + ", finished"); else n.removeAttribute("aria-label");
        }
      });
      try { window.dispatchEvent(new Event("bookstream-progress")); } catch (e) {}
    }
    /* Pressed by mistake: back to what it was, or to Reading if this device has a place in it, or off the lists. */
    function undo(slug) {
      if (before[slug]) return before[slug];
      try { return localStorage.getItem("liber:/" + slug + "/place") ? "reading" : "none"; } catch (e) { return "none"; }
    }
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-finish]");
      if (!b) return;
      if (!A.signedIn()) { draw(); return; }
      var slug = b.dataset.finish, x = entry(A.list(), slug, words(b.dataset.was));
      if (x && x.s === "read") A.setStatus(slug, undo(slug));
      else { before[slug] = x && x.s; A.setStatus(slug, "read"); }
      draw();
    });
    draw();
    /* Books open in their own tab: this page catches up when one is finished there, or when the reader comes back. */
    window.addEventListener("storage", function (e) { if (!e.key || e.key === LIST || e.key === "bookstream:session") draw(); });
    window.addEventListener("pageshow", draw);
    if (A.signedIn()) A.syncList().then(draw);
  }
  if (window.LiberAccount) go(); else window.addEventListener("liber-account", go, { once: true });
})();
