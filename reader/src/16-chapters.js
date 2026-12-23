  /* ---------- chapter picker (tap the chapter label) ---------- */
  /* One group per part, volume or canticle, numbered the way the book numbers them; prefaces,
     dedications and epilogues sit as links beside the grid, and a part's own page is its heading. */
  function chapterPicker() {
    var furthest = load(bookKey + "furthest", 0);
    function state(n) { return n === chapterNo ? " lx-ch-now" : n <= furthest ? " lx-ch-read" : ""; }
    function cur(n) { return n === chapterNo ? ' aria-current="page"' : ""; }
    function cell(e) {
      return '<a href="' + e.file + '" class="lx-ch' + state(e.n) + '"' + cur(e.n) + ' aria-label="' + esc(e.full) + '">' + (e.num || e.n) + "</a>";
    }
    function link(e) {
      return '<a href="' + e.file + '"' + cur(e.n) + (e.n === chapterNo ? ' style="font-weight:600"' : "") + ">" + esc(e.title) + "</a>";
    }
    function render(st) {
      var groups = [], g = null;
      st.entries.forEach(function (e) {
        if (!g || g.key !== e.part) {
          g = { key: e.part, title: e.part >= 0 ? st.parts[e.part].title : "", page: null, runs: [] };
          groups.push(g);
        }
        if (e.isPart) { g.page = e.n; return; }
        /* Runs in reading order: a preface between two chapters (Tristram Shandy) or an
           epilogue sits where the book puts it, not above the grid. */
        var kind = e.num ? "cells" : "links", last = g.runs[g.runs.length - 1];
        if (!last || last.kind !== kind) g.runs.push(last = { kind: kind, items: [] });
        last.items.push(e);
      });
      var s = sheet(bookmarksBlock() + '<div class="lx-kicker">Go to a chapter</div>' + groups.map(function (g) {
        var big = g.key >= 0 && st.parts[g.key].isOuter ? ' style="font-size:0.9rem;color:var(--ink);margin-top:1rem"' : "";
        var head = g.page ? '<p class="lx-part"' + big + '><a href="' + st.entries[g.page - 1].file + '"' + cur(g.page) +
            ' style="color:inherit' + (g.page === chapterNo ? ";text-decoration:underline" : "") + '">' + esc(g.title) + "</a></p>"
          : g.title ? '<p class="lx-part">' + esc(g.title) + "</p>" : "";
        return head + g.runs.map(function (r) {
          return r.kind === "links" ? '<div class="lx-extras" style="flex-wrap:wrap;gap:0.3rem 1.1rem;padding:0.4rem 0">' + r.items.map(link).join("") + "</div>"
            : '<div class="lx-chgrid">' + r.items.map(cell).join("") + "</div>";
        }).join("");
      }).join("") + '<div class="lx-extras"><a href="index.html">Title page ›</a>' +
        (manifest && manifest.extras ? manifest.extras.map(function (x) { return '<a href="' + esc(x.file) + '">' + esc(x.title) + " ›</a>"; }).join("") : "") +
        "</div>", "lx-chapters");
      bookmarkHooks(s, chapterPicker);
      var now = s.querySelector('[aria-current="page"]');
      if (now) now.focus();
    }
    function grid() {
      getStructure().then(function (st) {
        if (st && st.entries.length) return render(st);
        var total = chapterNo || 1, entries = [];
        for (var n = 1; n <= total; n++) entries.push({ n: n, file: "ch-" + ("00" + n).slice(-3) + ".html", title: "Chapter " + n, full: "Chapter " + n, part: -1 });
        render({ entries: entries, parts: [] });
      });
    }
    /* A book with a Contents page: the picker shows that same list, so the two always match. */
    var hasContents = manifest && (manifest.extras || []).some(function (x) { return x.file === "contents.html"; });
    if (!hasContents) return grid();
    fetch("contents.html").then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (html) {
      var toc = new DOMParser().parseFromString(html, "text/html").querySelector("nav.toc");
      if (!toc) throw 0;
      toc.removeAttribute("id");
      var s = sheet(bookmarksBlock() + '<div class="lx-kicker">Contents</div>' + toc.outerHTML, "lx-chapters"), done = false;
      bookmarkHooks(s, chapterPicker);
      Array.prototype.forEach.call(s.querySelectorAll("nav.toc a[href]"), function (a) {
        var h = a.getAttribute("href"), m = /^ch-(\d+)\.html$/.exec(h);
        if (h === file && !done) { done = true; a.setAttribute("aria-current", "page"); a.style.fontWeight = "600"; }
        else if (m && parseInt(m[1], 10) <= furthest) a.style.color = "var(--muted)";
      });
      var now = s.querySelector('[aria-current="page"]');
      if (now) {
        now.focus({ preventScroll: true });
        /* Scroll the sheet only (not the page), so the current entry sits mid-sheet. */
        for (var box = now.parentElement; box && box !== document.body; box = box.parentElement) {
          if (box.scrollHeight > box.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(box).overflowY)) {
            box.scrollTop += now.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2;
            break;
          }
        }
      }
    }).catch(grid);
  }

  /* ---------- bookplate: "From the Library of …" on the title page ----------
     Members only (signed in to a store account). Drawn on this device only, and only once the member types a name
     (⚙ › Bookplate). Never written into the book, its .liber file, an export or a share. */
  function plateName() {
    var p = load("liber:bookplate", {}) || {}, A = window.LiberAccount;
    if (p.off || !(A && A.signedIn())) return "";   /* members only: no account, no plate */
    return p.name ? String(p.name) : "";   /* a name the member typed; never the account email, which a screenshot would show */
  }
  function bookplate() {
    var head = document.querySelector(".title-page .book-head");
    if (!head) return;
    var old = head.querySelector(".lx-bookplate"), name = plateName();
    if (old) old.remove();
    if (name) {
      var b = el("p", "lx-ui lx-bookplate", "<span>From the Library of</span><strong>" + esc(name) + "</strong>");
      b.title = "Change your bookplate";
      b.addEventListener("click", function (e) { e.stopPropagation(); settingsPanel(); });
      var at = head.querySelector(".book-meta") || head.querySelector(".book-author") || head.querySelector(".book-title");
      if (at) at.after(b); else head.appendChild(b);
    }
    if (ready) relayout();
  }
  function plateBlock() {
    var p = load("liber:bookplate", {}) || {}, A = window.LiberAccount;
    if (!(A && A.signedIn())) return "";
    return '<div class="lx-kicker">Bookplate</div>' +
      '<label class="lx-toggle"><input type="checkbox" data-plate-on' + (p.off ? "" : " checked") + '><span><strong>From the Library of …</strong>' +
      "<small>Shown on each book’s title page, on this device only. Never written into the book or anything you share.</small></span></label>" +
      '<form class="lx-plate-form"' + (p.off ? " hidden" : "") + '><input name="plate" maxlength="80" autocomplete="off" aria-label="Name on your bookplate" value="' +
      esc(p.name || "") + '" placeholder="Your name"><button type="submit">Save</button></form>' +
      (!p.name && !p.off ? '<p class="lx-hint">Type the name to show on your title pages.</p>' : "");
  }
  function plateHooks(s) {
    var on = s.querySelector("[data-plate-on]"), form = s.querySelector(".lx-plate-form");
    if (!on || !form) return;
    function put(ch) { var p = load("liber:bookplate", {}) || {}; ch(p); save("liber:bookplate", p); bookplate(); }
    on.addEventListener("change", function () { put(function (p) { if (on.checked) delete p.off; else p.off = true; }); form.hidden = !on.checked; });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = form.plate.value.replace(/\s+/g, " ").trim();
      put(function (p) { if (v) p.name = v; else delete p.name; });
      toast(v ? "Bookplate saved" : "Bookplate cleared");
    });
  }

  /* ---------- title page, characters, timeline ---------- */
  function titlePage() {
    bookplate();
    if (!window.LiberAccount) window.addEventListener("liber-account", bookplate, { once: true });
    var start = document.querySelector(".book-head .start");
    if (shelfHref() && start) { var sh = el("a", "start secondary lx-to-shelf", "‹ Your shelf"); sh.href = shelfHref(); start.parentNode.appendChild(sh); }
    if (storeHref() && start) { var st = el("a", "start secondary", "‹ Bookstream"); st.href = storeHref(); start.parentNode.appendChild(st); }
    var place = load(bookKey + "place", null);
    if (start && place && place.file) {
      var c = el("a", "start continue", "Continue · " + (place.label || "Chapter " + place.ch));
      c.href = place.file + (place.id ? "#" + place.id : "");
      start.parentNode.insertBefore(c, start);
      start.classList.add("secondary");
      start.textContent = "From the beginning";
    }
  }
  function spoilers() {
    var hidden = section.querySelectorAll("[data-ch]");
    if (!hidden.length) return;
    var furthest = load(bookKey + "furthest", 0), count = 0;
    hidden.forEach(function (x) { if (+x.dataset.ch > furthest) { x.classList.add("lx-spoiler"); count++; } });
    if (!count) return;
    function showAll() { section.querySelectorAll(".lx-spoiler").forEach(function (x) { x.classList.remove("lx-spoiler"); }); relayout(); }
    /* Hidden first (no flash of spoilers), then book.json decides: non-fiction has nothing to spoil, so everything shows. */
    var b = el("button", "lx-ui lx-reveal", "Show everything (spoilers) · " + count + " hidden");
    b.addEventListener("click", function () { b.remove(); showAll(); });
    var lede = section.querySelector(".lede");
    (lede || section.firstElementChild).after(b);
    (manifest ? Promise.resolve(manifest) : fetch("book.json").then(function (r) { return r.json(); })).then(function (m) {
      if (!manifest) manifest = m;
      if (m && m.fiction === false && b.isConnected) { b.remove(); showAll(); }
    }).catch(function () {});
  }

