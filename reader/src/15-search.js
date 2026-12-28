  /* ---------- search the book ----------
     The magnifier (right of the chapter control) opens a bar under the toolbar. Type a word or phrase and
     press Enter: every chapter this reader can open is searched. A paid book's locked chapters answer 402
     (store/middleware.js) and are skipped, so results never reach past what the reader has bought.
     ‹ and › step through the matches, on into other chapters; the search follows the reader from chapter
     to chapter (sessionStorage, this tab only) until × closes it. The text itself never changes: matches
     are marks wrapped around it, like a shared quote. */
  var ICON_FIND = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M15.2 15.2l5.3 5.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  var FIND_KEY = bookKey + "find", FIND_MAX = 5000;
  var findBar = null, findBtn = null, find = null, findTexts = {}, findBusy = false, findLeaving = false;
  function findGet() { try { return JSON.parse(sessionStorage.getItem(FIND_KEY) || "null"); } catch (e) { return null; } }
  function findPut(v) { try { if (v) sessionStorage.setItem(FIND_KEY, JSON.stringify(v)); else sessionStorage.removeItem(FIND_KEY); } catch (e) {} }
  /* Matching ignores case, accents, curly versus straight quotes, dash kinds, word-joiners and runs of
     spaces; map[] points each folded character back into the real text, so marks land exactly. */
  function foldChar(c) {
    if (c.normalize) c = c.normalize("NFD")[0];
    c = c.toLowerCase()[0];
    return /[\u2018\u2019\u201b\u02bc]/.test(c) ? "'" : /[\u201c\u201d\u201f]/.test(c) ? '"' : /[\u2010-\u2015]/.test(c) ? "-" : c;
  }
  function folded(raw) {
    var s = "", map = [], sp = false;
    for (var i = 0; i < raw.length; i++) {
      var c = raw[i];
      if (c === "\u2060" || c === "\u00ad" || c === "\u200b") continue;
      if (/\s/.test(c)) { if (sp) continue; sp = true; c = " "; } else { sp = false; c = foldChar(c); }
      s += c; map.push(i);
    }
    return { s: s, map: map };
  }
  /* A chapter's searchable text: its blocks (paragraphs, headings, pictures' captions) by ID. */
  function textsOf(sec, live) {
    var out = [], days = [].slice.call(sec.querySelectorAll("section.day"));
    [].forEach.call(sec.querySelectorAll("p[id], h1[id], figure[id]"), function (b) {
      if (b.querySelector("p[id], h1[id], figure[id]")) return;   /* a container: its own blocks are searched */
      if (live && steppedAside(b, sec)) return;   /* another journal's entry, set aside: not on the page */
      var a = b.closest("article.entry"), d = b.closest("section.day");
      out.push({ id: b.id, t: b.textContent, w: a ? a.dataset.who || "" : null, d: d ? days.indexOf(d) : -1 });
    });
    return out;
  }
  function steppedAside(b, sec) {
    for (var x = b; x && x !== sec; x = x.parentElement) if (x.style.display === "none") return true;
    return false;
  }
  /* Journey books show one journal keeper at a time (setWho): another chapter is searched as the reader will see it. */
  function whoNow() { return journey ? load(bookKey + "who", "") || "" : ""; }
  function whoTexts(texts) {
    var k = whoNow();
    function his(x) { return x.w != null && x.w.split("-and-").indexOf(k) >= 0; }
    if (!k || !texts.some(his)) return texts;   /* a keeper with nothing in a chapter: it shows all journals */
    var on = {};
    texts.forEach(function (x) { if (his(x)) on[x.d] = 1; });
    return texts.filter(function (x) { return x.w != null ? his(x) : x.d < 0 || on[x.d]; });
  }
  /* A term typed with a trailing space ("art ") is a whole word: "art" but not "heart" or "artist". */
  var WORD_CHAR = /[\p{L}\p{N}_]/u;
  function hitsIn(f, texts, q) {
    var out = [], whole = / $/.test(q);
    if (whole) q = q.slice(0, -1);
    texts.forEach(function (b) {
      var fb = folded(b.t), at = fb.s.indexOf(q);
      while (at >= 0) {
        var end = at + q.length;
        if (!whole || (!(at > 0 && WORD_CHAR.test(fb.s[at - 1])) && !(end < fb.s.length && WORD_CHAR.test(fb.s[end]))))
          out.push({ f: f, id: b.id, s: fb.map[at], e: fb.map[end - 1] + 1 });
        at = fb.s.indexOf(q, whole ? at + 1 : end);
      }
    });
    return out;
  }
  function chapterTexts(f) {
    if (f === file) return Promise.resolve(textsOf(section, true));   /* this page: what the reader sees */
    if (findTexts[f]) return Promise.resolve(whoTexts(findTexts[f]));
    return fetch(f, { credentials: "same-origin" }).then(function (r) {
      if (!r.ok) return null;   /* 402: a chapter of a paid book this reader hasn't bought */
      return r.text().then(function (html) {
        var sec = new DOMParser().parseFromString(html, "text/html").querySelector("main .chapter, main .flow");
        return whoTexts(findTexts[f] = sec ? textsOf(sec) : []);
      });
    }).catch(function () { return null; });
  }
  function searchBook(q) {
    return getStructure().then(function (st) {
      var files = st && st.entries.length ? st.entries.map(function (e) { return e.file; }) : [file];
      if (files.indexOf(file) < 0 && isChapter) files.push(file);
      var per = new Array(files.length), skipped = 0, nextI = 0;
      function worker() {
        if (nextI >= files.length) return Promise.resolve();
        var i = nextI++;
        return chapterTexts(files[i]).then(function (texts) {
          if (!texts) { skipped++; per[i] = []; } else per[i] = hitsIn(files[i], texts, q);
          return worker();
        });
      }
      var pool = [];
      for (var k = 0; k < 6; k++) pool.push(worker());
      return Promise.all(pool).then(function () {
        var hits = [].concat.apply([], per);
        return { q: q, hits: hits.slice(0, FIND_MAX), more: hits.length > FIND_MAX, skipped: skipped, i: -1 };
      });
    });
  }
  /* The first match at or after the reader's place. */
  function firstFromHere(hits) {
    var order = structure && structure.entries.length ? structure.entries.map(function (e) { return e.file; }) : [file];
    var here = order.indexOf(file), cur = currentBlock();
    for (var i = 0; i < hits.length; i++) {
      var at = order.indexOf(hits[i].f);
      if (at > here) return i;
      if (at === here) {
        var b = document.getElementById(hits[i].id);
        if (!cur || !b || b === cur || (cur.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)) return i;
      }
    }
    return 0;
  }
  function markHits() {
    unwrap("mark.lx-hit");
    if (!find) return;
    find.hits.forEach(function (h, i) {
      if (h.f !== file) return;
      var b = document.getElementById(h.id);
      if (!b) return;
      wrap(b, h.s, h.e, function () { var m = document.createElement("mark"); m.className = "lx-hit"; m.dataset.hit = i; return m; });
    });
  }
  function findCount(msg) {
    if (!findBar) return;
    var n = findBar.querySelector(".lx-find-n"), many = find && find.hits.length;
    n.textContent = msg != null ? msg : !find ? "" : !many ? "None" : (find.i + 1) + "/" + many + (find.more ? "+" : "");
    findBar.querySelectorAll(".lx-find-prev, .lx-find-next").forEach(function (b) { b.disabled = !msg && !!find && !many; });
  }
  function showHit(i) {
    if (!find || !find.hits.length) return;
    var n = find.hits.length;
    find.i = (i % n + n) % n;
    findPut(find); findCount();
    var h = find.hits[find.i];
    if (h.f !== file) { findLeaving = true; location.href = h.f + "#" + h.id; return; }
    var sel = 'mark.lx-hit[data-hit="' + find.i + '"]';
    /* A layer may have redrawn the text since the marks went in (a journal or language switch): mark again. */
    if (!section.querySelector(sel)) markHits();
    section.querySelectorAll("mark.lx-hit-now").forEach(function (m) { m.classList.remove("lx-hit-now", "lx-hit-pulse"); });
    var ms = section.querySelectorAll(sel);
    ms.forEach(function (m) { m.classList.add("lx-hit-now"); });
    var m = ms[0];
    if (!m) { var b = document.getElementById(h.id); if (b) goTo(b); return; }   /* the words aren't there as stored: at least the paragraph */
    var before = page;
    findPin = true;
    toHit(m);
    if (page === before && !scrollMode) { void m.offsetWidth; m.classList.add("lx-hit-pulse"); }   /* same page: show that it moved */
    /* Pages can still settle (fonts, the keyboard closing, a layer arriving): check again and follow the match. */
    function again() { if (findPin && m.isConnected && m.classList.contains("lx-hit-now")) toHit(m); }   /* only the current match */
    setTimeout(again, 350);
    setTimeout(again, 1200);
  }
  /* Bring a match onto the screen, by where its first piece of text actually is on screen. */
  function toHit(m) {
    var r = m.getClientRects()[0] || m.getBoundingClientRect(), box = main.getBoundingClientRect();
    if (scrollMode) {
      if (r.top < box.top + 8 || r.bottom > box.bottom - 8) { main.scrollTop += r.top - box.top - main.clientHeight / 3; show(0); }
      return;
    }
    var x = r.left - section.getBoundingClientRect().left;
    var want = Math.max(0, Math.min(pages - 1, Math.floor((x + 2) / width)));
    if (want !== page) show(want);
  }
  function runFind(step) {
    var input = findBar && findBar.querySelector("input");
    if (!input || findBusy || findLeaving) return;   /* on the way to another chapter: one step at a time */
    var typed = input.value.replace(/^\s+/, ""), q = folded(typed).s;   /* a trailing space stays: whole word */
    if (!q.trim()) { input.focus(); return; }
    if (find && find.q === q && (find.who || "") === whoNow()) { showHit(find.i + step); return; }   /* another journal picked: search again */
    findBusy = true; findCount("…");
    searchBook(q).then(function (res) {
      findBusy = false;
      find = res; find.text = typed; find.who = whoNow();
      markHits();
      if (!find.hits.length) {
        findPut(find); findCount();
        toast(find.skipped ? "No matches in the chapters you can open." : "No matches in this book.");
        return;
      }
      if (find.skipped) toast("Searched the chapters you can open.");
      showHit(firstFromHere(find.hits));
    }, function () { findBusy = false; findCount(""); toast("Search didn’t work. Try again."); });
  }
  function openFind(restore) {
    var nav = document.querySelector(".chapter-nav.top.lx-bar");
    if (!nav) return;
    if (!findBar) {
      findBar = el("div", "lx-ui lx-find",
        '<button type="button" class="lx-find-prev" aria-label="Previous match">‹</button>' +
        '<form role="search"><input type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Search this book" aria-label="Search this book">' +
        '<span class="lx-find-n" aria-live="polite"></span></form>' +
        '<button type="button" class="lx-find-next" aria-label="Next match">›</button>' +
        '<button type="button" class="lx-find-x" aria-label="Close search">×</button>');
      nav.parentNode.insertBefore(findBar, nav.nextSibling);
      var input = findBar.querySelector("input");
      findBar.querySelector("form").addEventListener("submit", function (e) { e.preventDefault(); runFind(1); input.blur(); });
      findBar.querySelector(".lx-find-prev").addEventListener("click", function () { runFind(-1); });
      findBar.querySelector(".lx-find-next").addEventListener("click", function () { runFind(1); });
      findBar.querySelector(".lx-find-x").addEventListener("click", closeFind);
      input.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); closeFind(); } });
      if (findBtn) { findBtn.classList.add("lx-lit"); findBtn.setAttribute("aria-expanded", "true"); }
      relayout();
    }
    var box = findBar.querySelector("input");
    if (find && find.text) box.value = find.text;
    findCount();
    if (!restore) box.focus();
  }
  function closeFind() {
    if (findBar) { findBar.remove(); findBar = null; }
    if (findBtn) { findBtn.classList.remove("lx-lit"); findBtn.setAttribute("aria-expanded", "false"); try { findBtn.focus({ preventScroll: true }); } catch (e) {} }
    find = null; findPut(null);
    unwrap("mark.lx-hit");
    relayout();
  }
  /* Arriving on a chapter with a search running (a step from another chapter, or reading on). */
  function resumeFind() {
    var f = findGet();
    if (!f || !isChapter || !f.hits) return;
    find = f;
    openFind(true);
    markHits();
    var h = find.hits[find.i];
    if (!h) return;
    if (h.f === file) showHit(find.i);
    else { findLeaving = true; location.replace(h.f + "#" + h.id); }   /* the search moved on while this chapter loaded */
  }
  /* Back to a page kept in memory (Back button): the search can step again. */
  window.addEventListener("pageshow", function () { findLeaving = false; });

  /* Back to the shelf: the reader app's shelf for a kept copy, the store's shelf for a book read online there. */
  function storeHref() {
    return /(^|\.)bookstream\.global$|^bookstream-[\w-]+\.vercel\.app$/.test(location.hostname) ? "/" : null;
  }
  function shelfHref() {
    if (inApp) return "../../";
    if (/(^|\.)bookstream\.global$|^bookstream-[\w-]+\.vercel\.app$/.test(location.hostname)) return "/shelf/";
    return null;
  }

  function toolbar() {
    var nav = document.querySelector(".chapter-nav.top");
    if (!nav || !isChapter) return;
    var prevA = nav.querySelector('a[rel="prev"]'), nextA = nav.querySelector('a[rel="next"]');
    nav.innerHTML = "";
    nav.classList.add("lx-bar");
    function btn(label, aria, fn, cls) {
      var b = el("button", cls || "", label);
      b.type = "button"; b.setAttribute("aria-label", aria);
      b.addEventListener("click", function (e) { e.preventDefault(); fn(); });
      return b;
    }
    var home = shelfHref();
    if (home) {
      var sh = el("a", "lx-shelf lx-to-shelf", '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 4v15M9 4v15M13.5 5.2l3.8 13.6M3 20h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>');
      sh.href = home; sh.setAttribute("aria-label", "Your shelf"); sh.title = "Your shelf";
      sh.style.cssText = "display:inline-flex;align-items:center;padding:0.55rem 0.5rem;border-radius:0.5rem;color:var(--accent)";
      nav.appendChild(sh);
    }
    nav.appendChild(btn("‹", "Previous page", function () { go(-1); }, "lx-turn"));
    nav.appendChild(btn(headingShort() + '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
      headingShort() + ". Go to another chapter", chapterPicker, "lx-where"));
    nav.lastChild.style.whiteSpace = "nowrap";
    findBtn = btn(ICON_FIND, "Search this book", function () { if (findBar) closeFind(); else openFind(); }, "lx-find-btn");
    nav.appendChild(findBtn);
    listenBtn = btn(ICON_EARS, "Read to me", function () { startListening(null); }, "lx-listen");
    nav.appendChild(listenBtn);
    mediaBtn = btn('<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
      '<circle cx="9" cy="10" r="1.7" fill="currentColor"/><path d="M4 17l5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
      "Pictures on this page", showPageMedia, "lx-media");
    mediaBtn.disabled = true; mediaBtn.setAttribute("aria-label", "No pictures on this page");
    nav.appendChild(mediaBtn);
    nav.appendChild(btn('<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M18.99 10.29 L21.49 10.57 L21.49 13.43 L18.99 13.71 L18.16 15.74 L19.73 17.70 L17.70 19.73 L15.74 18.16 L13.71 18.99 L13.43 21.49 L10.57 21.49 L10.29 18.99 L8.26 18.16 L6.30 19.73 L4.27 17.70 L5.84 15.74 L5.01 13.71 L2.51 13.43 L2.51 10.57 L5.01 10.29 L5.84 8.26 L4.27 6.30 L6.30 4.27 L8.26 5.84 L10.29 5.01 L10.57 2.51 L13.43 2.51 L13.71 5.01 L15.74 5.84 L17.70 4.27 L19.73 6.30 L18.16 8.26Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>', "Settings", settingsPanel, "lx-aa"));
    nav.appendChild(btn('<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      "Share", function () { shareSheet(currentBlock(), null); }, "lx-share-btn"));
    nav.appendChild(btn("›", "Next page", function () { go(1); }, "lx-turn"));
    void prevA; void nextA;
  }

  /* Extras pages (Characters, Timeline, Places): a bar that leads back to the reader's
     exact page, plus the chapter list, which also links to the other extras. */
  function extrasBar() {
    var nav = document.querySelector(".chapter-nav.top");
    if (!nav || isChapter || file === "index.html" || file === "") return;
    var place = load(bookKey + "place", null);
    nav.innerHTML = "";
    nav.classList.add("lx-bar", "lx-xbar");
    var back = el("a", "lx-back", place && place.file ? "‹ Back to " + (place.short || "Chapter " + place.ch) : "‹ Contents");
    back.href = place && place.file ? place.file + (place.id ? "#" + place.id : "") : "index.html";
    nav.appendChild(back);
    var pick = el("button", "lx-where", (bookPage || mediaPage ? "Contents" : "Chapters") + '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>');
    pick.type = "button"; pick.setAttribute("aria-label", (bookPage || mediaPage ? "Contents" : "Chapters") + ": go to a chapter or another page");
    pick.addEventListener("click", function (e) { e.preventDefault(); chapterPicker(); });
    nav.appendChild(pick);
  }

