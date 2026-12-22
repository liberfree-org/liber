  /* ---------- the book's own structure: parts, volumes, cantos ---------- */
  /* Chapter files are numbered straight through (ch-010.html), but books aren't: A Study in
     Scarlet's tenth file is Part II, Chapter I. Labels follow the book. Parts come from
     book.json "parts" ([{title, from}]), from part pages (no words, titled "Part II",
     "Book the First"...), or from the title page's contents. A chapter's "label" in
     book.json always wins (plays: the publisher's choice). */
  var ROMAN = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  var ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"];
  var ROMANS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  var SHORT = { chapter: "Ch.", part: "Pt.", book: "Bk.", volume: "Vol." };
  var MATTER = /\b(preface|introduction|foreword|dedication|epigraph|prologue|epilogue|afterword|conclusion|advertisement|postscript|appendix|notes?)$/i;
  function toNum(s) {
    if (/^\d+$/.test(s)) return +s;
    var n = 0;
    for (var i = 0; i < s.length; i++) { var v = ROMAN[s[i]], w = ROMAN[s[i + 1]] || 0; if (!v) return null; n += v < w ? -v : v; }
    return n;
  }
  /* "Chapter VII" -> {type: "Chapter", numeral: "VII", n: 7}; "Book the First" -> Book I. */
  function parseTitle(t) {
    t = String(t || "").trim();
    var m = t.match(/^([A-Za-z]+) the ([A-Za-z]+)$/), k = m ? ORDINALS.indexOf(m[2].toLowerCase()) : -1;
    if (k >= 0) return { type: m[1], numeral: ROMANS[k], n: k + 1 };
    m = t.match(/^(Part|Book|Volume) ([A-Za-z]+)$/i); k = m ? ORDINALS.indexOf(m[2].toLowerCase()) : -1;   /* "Book First" (Henry James) */
    if (k >= 0) return { type: m[1], numeral: ROMANS[k], n: k + 1 };
    m = t.match(/^([A-Za-z]+)\.?\s+([IVXLCDM]+|\d+)\.?$/);
    if (m && toNum(m[2])) return { type: m[1], numeral: m[2], n: toNum(m[2]) };
    return null;
  }
  function isPartTitle(t) { var p = parseTitle(t); return !!p && /^(part|book|volume)$/i.test(p.type); }
  var structure = null, structureJob = null;
  function buildStructure(m, tocParts) {
    var list = ((m && m.chapters) || []).filter(function (c) { return /^ch-\d+\.html$/.test(c.file); });
    var entries = list.map(function (c, i) { return { n: i + 1, file: c.file, title: c.title || "", label: c.label, part: -1 }; });
    var parts = [];
    if (m && m.parts && m.parts.length) {
      m.parts.forEach(function (p) {
        /* A listed part that starts on its own page ("Book II") uses that page as its heading. */
        var e = entries[p.from - 1], own = !!e && (e.title === p.title || isPartTitle(e.title));
        if (own) e.isPart = true;
        parts.push({ title: p.title, from: p.from, page: own ? p.from : null });
      });
    } else {
      entries.forEach(function (e, i) {
        /* A part page may carry an epigraph or a short verse (Tristram Shandy's Book III, Tom
           Jones's books): still a part, as long as chapters follow it rather than another part. */
        var next = entries[i + 1], w = list[i].words || 0;
        var sameKind = next && isPartTitle(e.title) && isPartTitle(next.title) && parseTitle(next.title).type.toLowerCase() === parseTitle(e.title).type.toLowerCase();
        if (isPartTitle(e.title) && (w === 0 || (w <= 600 && next && !sameKind))) {
          e.isPart = true; parts.push({ title: e.title, from: e.n, page: e.n });
        }
      });
      if (!parts.length && tocParts) tocParts.forEach(function (p) { parts.push({ title: p.title, from: p.from, page: null }); });
    }
    /* Two levels (Les Misérables: Volume I > Book I): the first part's kind is the outer one. */
    var outerType = parts.length && parseTitle(parts[0].title) ? parseTitle(parts[0].title).type : null, lastOuter = -1;
    var nested = outerType && parts.some(function (p) { var q = parseTitle(p.title); return q && q.type !== outerType; });
    parts.forEach(function (p, k) {
      var to = k + 1 < parts.length ? parts[k + 1].from - 1 : entries.length;
      for (var n = p.from; n <= to; n++) if (entries[n - 1]) entries[n - 1].part = k;
      p.parsed = parseTitle(p.title);
      p.isOuter = !!nested && !!p.parsed && p.parsed.type === outerType;
      if (p.isOuter) lastOuter = k; else if (nested) p.outer = lastOuter;
    });
    var named = !entries.some(function (e) { return parseTitle(e.title); });
    var k = 0;
    entries.forEach(function (e) {
      var p = parseTitle(e.title);
      e.matter = !p && MATTER.test(e.title);
      e.num = p ? p.n : null;
      if (e.isPart) e.short = p ? p.type + " " + p.numeral : e.title;
      else if (p) e.short = (p.type.toLowerCase() === "chapter" ? "Ch." : p.type) + " " + p.numeral;
      else if (e.matter) e.short = e.title.length <= 20 ? e.title : e.title.match(MATTER)[1].replace(/^./, function (c) { return c.toUpperCase(); });
      else if (named) { e.num = ++k; e.short = "Ch. " + k; }
      else e.short = e.title.length <= 16 ? e.title : e.title.slice(0, 14).trim() + "…";
      e.parsed = p;
    });
    /* Numbering that restarts in each part ("Chapter I" twice) needs the part in front, for
       every chapter in a part; a repeated "Preface" gets it only where it repeats. */
    var seen = {}, restarts = false;
    entries.forEach(function (e) { seen[e.short] = (seen[e.short] || 0) + 1; });
    entries.forEach(function (e) { if (e.part >= 0 && e.parsed && !e.isPart && seen[e.short] > 1) restarts = true; });
    entries.forEach(function (e) {
      var part = e.part >= 0 && !e.isPart ? parts[e.part] : null, pp = part && part.parsed;
      if (e.label) { e.short = e.full = e.label; return; }
      var outer = part && part.outer >= 0 ? parts[part.outer] : null;
      e.full = part && e.parsed ? (outer ? outer.title + ", " : "") + part.title + ", " + e.title : e.title;
      var po = e.isPart && parts[e.part].outer >= 0 ? parts[parts[e.part].outer] : null;
      if (po) {
        e.full = po.title + ", " + e.title;
        if (po.parsed && e.parsed) e.short = (SHORT[po.parsed.type.toLowerCase()] || po.parsed.type) + " " + po.parsed.numeral + " · " +
          (SHORT[e.parsed.type.toLowerCase()] || e.parsed.type) + " " + e.parsed.numeral;
      }
      if (part && !e.parsed && seen[e.short] > 1) e.full = part.title + ", " + e.title;
      if (part && e.parsed && restarts) {
        /* Short enough for a phone's toolbar: "Pt. II · 1" (Part II, Chapter I), "Bk. III · 13". */
        e.short = outer && outer.parsed ? (SHORT[outer.parsed.type.toLowerCase()] || outer.parsed.type) + " " + outer.parsed.numeral + " · " + (pp ? pp.n : "") + " · " + e.parsed.n
          : pp ? (SHORT[pp.type.toLowerCase()] || pp.type) + " " + pp.numeral + " · " + e.parsed.n
          : (part.title.length > 8 ? part.title.slice(0, 4) + "." : part.title) + " " + e.parsed.n;   /* "Inferno 4", "Purg. 33" */
      }
    });
    return { entries: entries, parts: parts };
  }
  function tocPartsOf(html) {
    var doc = new DOMParser().parseFromString(html, "text/html"), parts = [], cur = null;
    doc.querySelectorAll(".toc .part h3, .toc .toc-part, .toc a[href]").forEach(function (x) {
      if (x.tagName !== "A") { cur = { title: x.textContent.trim(), from: 0 }; parts.push(cur); return; }
      var m = (x.getAttribute("href") || "").match(/^ch-(\d+)\.html/);
      if (m && cur && !cur.from) cur.from = parseInt(m[1], 10);
    });
    return parts.filter(function (p) { return p.from; });
  }
  /* Resolves to the structure; also fetches the title page's contents when book.json has no parts. */
  function getStructure() {
    if (structureJob) return structureJob;
    var m0 = manifest ? Promise.resolve(manifest) : fetch("book.json").then(function (r) { return r.json(); });
    structureJob = m0.then(function (m) {
      structure = buildStructure(m, null);
      if (structure.parts.length) return structure;
      return fetch("index.html").then(function (r) { return r.text(); }).then(function (html) {
        var tp = tocPartsOf(html);
        if (tp.length) structure = buildStructure(m, tp);
        return structure;
      }).catch(function () { return structure; });
    }).catch(function () { structureJob = null; return null; });
    return structureJob;
  }
  function entryOf(n) { return structure && structure.entries[n - 1] || null; }
  /* Before book.json arrives: read the page's own heading ("Chapter I") for the toolbar. */
  function headingShort() {
    var h = section && section.querySelector(":scope > h1");
    if (!h) return "Ch. " + chapterNo;
    var c = h.cloneNode(true), s = c.querySelector(".sub");
    if (s) s.remove();
    var p = parseTitle(c.textContent.replace(/\s+/g, " "));
    return barLabel(p ? (p.type.toLowerCase() === "chapter" ? "Ch." : p.type) + " " + p.numeral : "Ch. " + chapterNo);
  }
  function chapterLabel() { var e = isChapter && entryOf(chapterNo); return isChapter ? (e ? e.full : "Chapter " + chapterNo) : ""; }
  /* Top bar only: long words like "Introduction" break the toolbar on a phone, so shorten them there.
     The contents, the shelf and "Back to" keep the full names. */
  var BAR = { introduction: "Intro", prologue: "Pro", epilogue: "Epi", preface: "Pref", foreword: "Fwd",
    dedication: "Ded", afterword: "Aftwd", advertisement: "Advt", postscript: "PS", appendix: "App", conclusion: "Concl",
    epigraph: "Epig", acknowledgments: "Ack", acknowledgements: "Ack" };
  function barLabel(t) {
    t = String(t || "");
    /* "Translator’s Introduction" -> "Intro", "Prologue II" -> "Pro II" */
    var m = t.match(/\b(introduction|prologue|epilogue|preface|foreword|dedication|afterword|advertisement|postscript|appendix|conclusion|epigraph|acknowledge?ments)\b\.?(\s+([IVXLCDM]+|\d+|[A-Z])\.?)?\s*$/i);
    if (m) return BAR[m[1].toLowerCase()] + (m[3] ? " " + m[3] : "");
    t = t.replace(/\b([A-Za-z]{11,})\b(…)?/g, function (w, x, e) { return x.slice(0, 7) + (e || "."); });   /* any other very long word */
    return t.length > 16 ? t.slice(0, 14).trim() + "…" : t;
  }
  function narrowBar() { return !!(window.matchMedia && matchMedia("(max-width: 430px)").matches); }
  /* The chapter button's spoken name starts with the words it shows ("Ch. 4"), so voice control
     ("click Ch. 4") works, then gives the full title. */
  function whereLabel(w, full) {
    var shown = w.firstChild.textContent;
    w.setAttribute("aria-label", (full && full !== shown ? shown + ", " + full : shown) + ". Go to another chapter");
  }
  function relabel() {
    var w = document.querySelector(".lx-bar .lx-where"), e = isChapter && entryOf(chapterNo);
    if (!w || !e) return;
    var p = e.parsed, bar = narrowBar() && p && !e.isPart && !e.label && p.type.toLowerCase() === "chapter" ? "Ch. " + p.n : barLabel(e.short);
    w.firstChild.textContent = bar;
    w.style.fontSize = bar.length > 13 ? "0.75rem" : bar.length > 10 ? "0.8rem" : "";
    /* Tight phone: "Ch. 4" becomes "Ch.4" only if the bar would otherwise overflow. */
    var navBar = w.parentNode;
    if (/^Ch\. /.test(bar) && navBar.scrollWidth > navBar.clientWidth + 1) w.firstChild.textContent = bar.replace("Ch. ", "Ch.");
    whereLabel(w, e.full);
  }
  function shareUrl(id, quote) {
    var top = null;
    try { top = inFrame && sessionStorage.getItem("liber:top"); } catch (e) {}
    if (top) return top + "#" + id;   /* preview: the host passes only #name to the book */
    /* A copy kept in the reader app shares links to the book's public home, which anyone can open. */
    var home = load(bookKey + "source", null);
    var u = (home ? home + file : location.origin + location.pathname) + "#" + id;
    if (quote) u += ":~:text=" + encodeURIComponent(quote).replace(/-/g, "%2D");
    return u;
  }
  function trimQuote(text) {
    text = norm(text).trim();
    if (text.length <= 320) return text;
    var cut = text.slice(0, 320), stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    return stop > 120 ? cut.slice(0, stop + 1) + " …" : cut.replace(/\s+\S*$/, "") + " …";
  }
  /* Feedback lives in the Share window: one tap, about the passage on screen. */
  var FEEDBACK_BTN = '<button data-act="feedback"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>Send feedback</button>';
  var MYNOTE_BTN = '<button data-act="mynote">Note</button>';
  function onFeedback(s, block, passage) {
    var b = s.querySelector('[data-act="feedback"]');
    if (!b) return;
    var row = el("div", "lx-fbrow");
    row.appendChild(b);
    row.appendChild(el("small", "", "A typo, a bug or an idea about this passage. No account needed."));
    s.appendChild(row);
    b.addEventListener("click", function () { noteSheet(block, passage); });
  }
  function shareSheet(block, quote) {
    if (!quote && block && block.querySelector("span.line[id]")) return lineSheet(block.querySelector("span.line[id]"));
    if (!quote && block && block.matches && block.matches("span.line[id]")) return lineSheet(block);
    var list = Array.prototype.slice.call(section.querySelectorAll("p[id], figure[id]"));
    var idx = Math.max(0, list.indexOf(block)), hasFigs = list.some(isFigure);
    function render() {
      if (!quote && list[idx].querySelector("span.line[id]")) { closeSheet(); return lineSheet(list[idx].querySelector("span.line[id]")); }
      if (!quote && isFigure(list[idx])) return figureCard();
      var p = list[idx], q = quote || p.textContent, shown = trimQuote(q), url = shareUrl(p.id, quote ? norm(quote).trim() : null);
      var text = "“" + shown + "” — " + byline() + ", " + bookTitle;
      var native = !!navigator.share && !inFrame;
      /* With a system share sheet (phones, Macs): one Share button. Without one (many
         desktop browsers): direct buttons, so no two buttons ever do the same thing. */
      var targets = native ? '<button data-act="link" class="lx-primary">Share…</button>' :
        '<a class="lx-primary" target="_blank" rel="noopener" href="mailto:?subject=' + encodeURIComponent("Excerpt from " + bookTitle) +
          "&body=" + encodeURIComponent(text + "\n\n" + url) + '">Email</a>' +
        '<a target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(text + " " + url) + '">WhatsApp</a>' +
        '<a target="_blank" rel="noopener" href="https://x.com/intent/post?text=' + encodeURIComponent(text.length > 200 ? text.slice(0, 197) + "…”" : text) +
          "&url=" + encodeURIComponent(url) + '">X</a>';
      var s = sheet(
        '<div class="lx-kicker">Share ' + (quote ? "this quote" : "this paragraph") + "</div>" +
        '<figure class="lx-card"><blockquote>' + esc(shown) + "</blockquote><figcaption>" + esc(byline()) + " · <cite>" +
        esc(bookTitle) + "</cite> · " + esc(chapterLabel()) + "</figcaption></figure>" +
        (quote ? "" : '<div class="lx-step"><button data-step="-1" aria-label="Previous paragraph">‹</button>' +
          "<span>" + (hasFigs ? "" : "Paragraph ") + (idx + 1) + " of " + list.length + '</span><button data-step="1" aria-label="Next paragraph">›</button></div>') +
        '<div class="lx-actions">' + targets + '<button data-act="copy">Copy link</button>' +
        (quote ? '<button data-act="image">' + (native ? "Share picture" : "Save picture") + "</button>" : "") + MYNOTE_BTN + (quote ? "" : bmBtn(p.id)) +
        (window.LiberAccount ? '<button data-act="keep">Save to my quotes</button>' : "") + FEEDBACK_BTN + "</div>" +
        (quote ? "" : '<p class="lx-hint">Tip: select a few words to share them as a quote or a picture.</p>') +
        '<input class="lx-url" readonly value="' + esc(url) + '" aria-label="Link to this paragraph">', "lx-share");
      s.querySelectorAll("[data-step]").forEach(function (b) {
        b.addEventListener("click", function () { idx = Math.max(0, Math.min(list.length - 1, idx + +b.dataset.step)); render(); });
      });
      s.querySelector('[data-act="copy"]').addEventListener("click", function () { copy(url, s); });
      var shareBtn = s.querySelector('[data-act="link"]');
      if (shareBtn) shareBtn.addEventListener("click", function () {
        navigator.share({ title: "Excerpt from " + bookTitle, text: text, url: url }).catch(function (e) {
          if (!e || e.name !== "AbortError") copy(url, s);
        });
      });
      if (quote) s.querySelector('[data-act="image"]').addEventListener("click", function () { shareImage(shown, url); });
      onFeedback(s, p, quote ? norm(quote).trim() : p.textContent);
      onBookmark(s, p);
      s.querySelector('[data-act="mynote"]').addEventListener("click", function () { myNoteSheet(p, quote); });
      var keep = s.querySelector('[data-act="keep"]');
      if (keep) keep.addEventListener("click", function () {
        keep.disabled = true;
        window.LiberAccount.saveQuote({ bookId: manifest && manifest.id, slug: bookSlug(), title: bookTitle, author: byline(), at: p.id,
          quote: quote ? norm(quote).trim() : norm(p.textContent).trim(), url: url })
          .then(function (msg) { toast(msg); closeSheet(); })
          .catch(function (e) { keep.disabled = false; toast("Couldn’t save: " + e.message); });
      });
      s.querySelector(".lx-url").addEventListener("focus", function () { this.select(); });
    }
    /* A plate: the card shows the picture; the link opens the book at it. */
    function figureCard() {
      var f = list[idx], img = f.querySelector("img"), cap = figCaption(f), url = shareUrl(f.id, null);
      var text = (cap ? cap + " — " : "") + byline() + ", " + bookTitle;
      var native = !!navigator.share && !inFrame;
      var targets = native ? '<button data-act="link" class="lx-primary">Share…</button>' :
        '<a class="lx-primary" target="_blank" rel="noopener" href="mailto:?subject=' + encodeURIComponent("A picture from " + bookTitle) +
          "&body=" + encodeURIComponent(text + "\n\n" + url) + '">Email</a>' +
        '<a target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(text + " " + url) + '">WhatsApp</a>';
      var s = sheet(
        '<div class="lx-kicker">Share this picture</div>' +
        '<figure class="lx-card lx-card-pic"><img src="' + esc(img.getAttribute("src")) + '" alt="' + esc(img.alt) + '">' +
        "<figcaption>" + (cap ? esc(cap) + "<br>" : "") + esc(byline()) + " · <cite>" + esc(bookTitle) + "</cite> · " + esc(chapterLabel()) + "</figcaption></figure>" +
        '<div class="lx-step"><button data-step="-1" aria-label="Previous">‹</button><span>' + (idx + 1) + " of " + list.length +
        '</span><button data-step="1" aria-label="Next">›</button></div>' +
        '<div class="lx-actions">' + targets + '<button data-act="copy">Copy link</button>' +
        '<a download href="' + esc(img.getAttribute("src")) + '">Save picture</a>' + bmBtn(f.id) + FEEDBACK_BTN + "</div>" +
        '<input class="lx-url" readonly value="' + esc(url) + '" aria-label="Link to this picture">', "lx-share");
      s.querySelectorAll("[data-step]").forEach(function (b) {
        b.addEventListener("click", function () { idx = Math.max(0, Math.min(list.length - 1, idx + +b.dataset.step)); render(); });
      });
      s.querySelector('[data-act="copy"]').addEventListener("click", function () { copy(url, s); });
      onFeedback(s, f, cap || "Picture");
      onBookmark(s, f);
      var shareBtn = s.querySelector('[data-act="link"]');
      if (shareBtn) shareBtn.addEventListener("click", function () {
        navigator.share({ title: "A picture from " + bookTitle, text: text, url: url }).catch(function (e) {
          if (!e || e.name !== "AbortError") copy(url, s);
        });
      });
      s.querySelector(".lx-url").addEventListener("focus", function () { this.select(); });
    }
    render();
  }
  function isFigure(b) { return !!b && b.nodeName === "FIGURE"; }
  function figCaption(f) { var c = f.querySelector("figcaption"); return c ? norm(c.textContent).trim() : ""; }
  /* Tap a plate: it opens full size, ‹ › through the chapter's plates; tap the picture to zoom in, drag to look around. */
  function showFigure(fig) {
    var figs = [].slice.call(section.querySelectorAll("figure[id]")).filter(function (f) { return f.querySelector("img"); });
    var pos = Math.max(0, figs.indexOf(fig));
    closeSheet();
    var box = el("div", "lx-ui lx-light lx-fig-light",
      '<button class="lx-close" aria-label="Close">×</button>' +
      '<button class="lx-light-nav prev" aria-label="Previous picture">‹</button>' +
      '<figure class="lx-light-fig"><div class="lx-zoomwrap"><img alt=""></div><figcaption class="lx-light-cap"></figcaption></figure>' +
      '<button class="lx-light-nav next" aria-label="Next picture">›</button>');
    var img = box.querySelector("img"), cap = box.querySelector(".lx-light-cap"), wrap = box.querySelector(".lx-zoomwrap");
    function render() {
      var f = figs[pos], src = f.querySelector("img");
      box.classList.remove("lx-in", "lx-zoomed");
      img.onload = function () { box.classList.add("lx-in"); };
      img.src = src.getAttribute("src"); img.alt = src.alt;
      cap.innerHTML = '<span class="lx-light-title">' + esc(figCaption(f)) + "</span>" +
        '<span class="lx-light-meta">' + (figs.length > 1 ? (pos + 1) + " of " + figs.length : "") +
        ' <a href="#' + esc(f.id) + '" data-share>Share ›</a></span>';
      cap.querySelector("[data-share]").addEventListener("click", function (e) { e.preventDefault(); var ff = figs[pos]; closeSheet(); shareSheet(ff, null); });
      box.querySelector(".prev").disabled = pos === 0;
      box.querySelector(".next").disabled = pos === figs.length - 1;
      if (img.complete) box.classList.add("lx-in");
    }
    function step(n) { var p = pos + n; if (p < 0 || p >= figs.length) return; pos = p; render(); }
    box.querySelector(".prev").addEventListener("click", function (e) { e.stopPropagation(); step(-1); });
    box.querySelector(".next").addEventListener("click", function (e) { e.stopPropagation(); step(1); });
    box.querySelector(".lx-close").addEventListener("click", function () { closeSheet(); });
    img.addEventListener("click", function (e) {
      e.stopPropagation();
      var zoomed = box.classList.toggle("lx-zoomed");
      if (zoomed) { var r = img.getBoundingClientRect(); wrap.scrollLeft = (e.clientX - r.left) / r.width * wrap.scrollWidth - wrap.clientWidth / 2; }
    });
    box.addEventListener("click", function (e) { if (!e.target.closest("a, button, img")) closeSheet(); });
    var x0 = null;
    box.addEventListener("touchstart", function (e) { x0 = box.classList.contains("lx-zoomed") ? null : e.touches[0].clientX; }, { passive: true });
    box.addEventListener("touchend", function (e) {
      if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
    });
    box._key = function (e) {
      if (e.key === "ArrowRight") step(1); else if (e.key === "ArrowLeft") step(-1); else if (e.key === "Escape") closeSheet(); else return;
      e.preventDefault(); e.stopPropagation();
    };
    document.addEventListener("keydown", box._key, true);
    box._cleanup = function () { document.removeEventListener("keydown", box._key, true); };
    document.body.appendChild(box);
    openSheet = box;
    modal(box);
    render();
  }
  /* Poetry: every line has its own ID, so share one line, or extend to the next few. */
  function lineSheet(first) {
    var lines = Array.prototype.slice.call(section.querySelectorAll("span.line[id]"));
    var idx = Math.max(0, lines.indexOf(first)), n = 1;
    function render() {
      var run = lines.slice(idx, idx + n), shown = run.map(function (l) { return norm(l.textContent).trim(); }).join(" / ");
      var id = run[0].id + (n > 1 ? "~" + run[n - 1].id : ""), url = shareUrl(id, null);
      var text = "“" + shown + "” — " + byline() + ", " + bookTitle;
      var native = !!navigator.share && !inFrame;
      var targets = native ? '<button data-act="link" class="lx-primary">Share…</button>' :
        '<a class="lx-primary" target="_blank" rel="noopener" href="mailto:?subject=' + encodeURIComponent("Excerpt from " + bookTitle) +
          "&body=" + encodeURIComponent(text + "\n\n" + url) + '">Email</a>' +
        '<a target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(text + " " + url) + '">WhatsApp</a>';
      var s = sheet(
        '<div class="lx-kicker">Share ' + (n > 1 ? n + " lines" : "this line") + "</div>" +
        '<figure class="lx-card"><blockquote class="lx-lines">' + run.map(function (l) { return esc(norm(l.textContent).trim()); }).join("<br>") +
        "</blockquote><figcaption>" + esc(byline()) + " · <cite>" + esc(bookTitle) + "</cite> · " + esc(chapterLabel()) + "</figcaption></figure>" +
        '<div class="lx-step"><button data-step="-1" aria-label="Previous line">‹</button>' +
        "<span>Line " + (idx + 1) + (n > 1 ? "–" + (idx + n) : "") + " of " + lines.length + '</span><button data-step="1" aria-label="Next line">›</button></div>' +
        '<div class="lx-actions">' + targets + '<button data-act="copy">Copy link</button>' +
        (idx + n < lines.length && n < 12 ? '<button data-more="1">+ Next line</button>' : "") +
        (n > 1 ? '<button data-more="-1">− Last line</button>' : "") + bmBtn(run[0].id) + FEEDBACK_BTN + "</div>" +
        '<input class="lx-url" readonly value="' + esc(url) + '" aria-label="Link to ' + (n > 1 ? "these lines" : "this line") + '">', "lx-share");
      s.querySelectorAll("[data-step]").forEach(function (b) {
        b.addEventListener("click", function () { idx = Math.max(0, Math.min(lines.length - n, idx + +b.dataset.step)); render(); });
      });
      s.querySelectorAll("[data-more]").forEach(function (b) {
        b.addEventListener("click", function () { n = Math.max(1, Math.min(lines.length - idx, n + +b.dataset.more)); render(); });
      });
      onFeedback(s, run[0], shown);
      onBookmark(s, run[0]);
      s.querySelector('[data-act="copy"]').addEventListener("click", function () { copy(url, s); });
      var shareBtn = s.querySelector('[data-act="link"]');
      if (shareBtn) shareBtn.addEventListener("click", function () {
        navigator.share({ title: "Excerpt from " + bookTitle, text: text, url: url }).catch(function (e) {
          if (!e || e.name !== "AbortError") copy(url, s);
        });
      });
      s.querySelector(".lx-url").addEventListener("focus", function () { this.select(); });
    }
    render();
  }
  function copy(text, s) {
    var done = function () { toast("Link copied. Paste it anywhere."); };
    var fallback = function () { var i = s.querySelector(".lx-url"); i.focus(); i.select(); try { document.execCommand("copy"); done(); } catch (e) { toast("Select the link and copy it"); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }
  function cardCanvas(quote) {
    var W = 1080, H = 1350, c = document.createElement("canvas"), x = c.getContext("2d");
    c.width = W; c.height = H;
    x.fillStyle = "#fbf8f2"; x.fillRect(0, 0, W, H);
    x.strokeStyle = "#e2d9cb"; x.lineWidth = 4; x.strokeRect(48, 48, W - 96, H - 96);
    x.fillStyle = "#7a2e2a"; x.font = "200px Georgia, serif"; x.fillText("“", 96, 300);
    var serif = '"Iowan Old Style", Palatino, Georgia, serif', fs = 64, lines;
    function wrapLines(size) {
      x.font = size + "px " + serif;
      var words = quote.split(" "), out = [], line = "";
      words.forEach(function (w) {
        var t = line ? line + " " + w : w;
        if (x.measureText(t).width > W - 240 && line) { out.push(line); line = w; } else line = t;
      });
      if (line) out.push(line);
      return out;
    }
    do { lines = wrapLines(fs); fs -= 4; } while (lines.length * fs * 1.45 > H - 640 && fs > 28);
    fs += 4;
    x.fillStyle = "#1f1b16"; x.font = fs + "px " + serif;
    var y = 360;
    lines.forEach(function (l) { x.fillText(l, 120, y); y += fs * 1.45; });
    x.fillStyle = "#6b6257"; x.font = "italic 40px " + serif;
    x.fillText(byline() + ", " + bookTitle, 120, H - 230);
    x.font = "34px " + serif; x.fillText(chapterLabel(), 120, H - 180);
    x.fillStyle = "#7a2e2a"; x.font = "30px system-ui, sans-serif";
    x.fillText("LIBER · Free the book · liberfree.org", 120, H - 110);
    return c;
  }
  function shareImage(quote, url) {
    var c = cardCanvas(quote);
    c.toBlob(function (blob) {
      var f = new File([blob], "liber-quote.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], title: "Excerpt from " + bookTitle, text: url }).catch(function (e) { if (!e || e.name !== "AbortError") toast("Sharing pictures isn’t allowed here"); });
      } else {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = "liber-quote.png";
        document.body.appendChild(a); a.click(); a.remove();
        toast("Picture saved");
      }
    }, "image/png");
  }
  /* Select some words, get a Share quote button. */
  var pill = null;
  document.addEventListener("selectionchange", function () {
    if (!isChapter) return;
    var sel = window.getSelection(), text = String(sel).trim();
    var node = sel.rangeCount ? sel.getRangeAt(0).commonAncestorContainer : null;
    var p = node && (node.nodeType === 1 ? node : node.parentElement).closest("main p[id]");
    if (text.length > 2 && p) {
      if (!pill) {
        pill = el("button", "lx-ui lx-pill", "Share quote");
        pill.addEventListener("mousedown", function (e) { e.preventDefault(); });
        pill.addEventListener("click", function () {
          var s2 = window.getSelection(), t2 = String(s2).trim(), p2 = pill.target, ln = pill.line;
          pill.remove(); pill = null;
          if (s2.removeAllRanges) s2.removeAllRanges();
          if (ln) lineSheet(ln); else shareSheet(p2, t2);
        });
        document.body.appendChild(pill);
      }
      pill.target = p;
      /* Inside a poem, a selection shares its whole line (or lines), linked by line ID. */
      pill.line = (node.nodeType === 1 ? node : node.parentElement).closest("span.line[id]") ||
        (sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement).closest("span.line[id]")) || null;
      pill.textContent = pill.line ? "Share line" : "Share quote";
    } else if (pill) { pill.remove(); pill = null; }
  });

  /* Someone shared this with you. */
  function welcome() {
    var ids = hashIds(), id = ids[0], p = id && document.getElementById(id);
    if (!p) return;
    if (ids[1] && document.getElementById(ids[1])) {
      var all = Array.prototype.slice.call(section.querySelectorAll("span.line[id]"));
      var a = all.indexOf(p), z = all.indexOf(document.getElementById(ids[1]));
      if (a >= 0 && z >= a) all.slice(a, z + 1).forEach(function (l) { l.classList.add("lx-shared-p"); });
      else p.classList.add("lx-shared-p");
    } else if (sharedQuote) {
      var r = findQuote(p, sharedQuote);
      if (r) wrap(p, r[0], r[1], function () { return el("mark", "lx-shared"); });
    } else p.classList.add("lx-shared-p");
    var notesOn = isOn("notes") || !layerInfo("notes");   /* no notes layer: no button */
    var b = el("div", "lx-ui lx-welcome",
      '<p><strong>Shared with you:</strong> a ' + (sharedQuote || p.matches("span.line") ? "line" : isFigure(p) ? "picture" : "passage") + (byline() !== author ? " by " + esc(byline()) + " in <cite>" + esc(bookTitle) + "</cite>" : " from <cite>" + esc(bookTitle) + "</cite> by " + esc(author)) +
      ". It is free to read, here, with no app.</p>" +
      '<div class="lx-actions">' + (notesOn ? "" : '<button data-w="notes" class="lx-primary">Turn on notes</button>') +
      '<button data-w="read">Keep reading</button><a href="index.html">From the beginning</a></div>');
    function back() { layout(); goTo(p); }
    b.querySelector('[data-w="read"]').addEventListener("click", function () { b.remove(); back(); });
    var nb = b.querySelector('[data-w="notes"]');
    if (nb) nb.addEventListener("click", function () {
      setLayer("notes", true).then(function () {
        back();
        b.querySelector(".lx-actions").innerHTML = "";
        b.querySelector("p").innerHTML = "Notes are on. Tap any <span class=\"lx-note\">underlined words</span> for a note. Turn layers on and off with <strong>Aa</strong>.";
        back();
        setTimeout(function () { b.remove(); back(); }, 6000);
      });
    });
    main.parentNode.insertBefore(b, main);
  }

