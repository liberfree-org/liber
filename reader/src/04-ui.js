  /* ---------- remember place ---------- */
  var ready = false;
  function remember() {
    if (!ready || !isChapter) return;
    var b = currentBlock();
    var e = entryOf(chapterNo);
    var pg = page + 1, pgs = pages;
    if (scrollMode) {   /* Scroll: how far down the chapter, as page n of 100, so shelves can show progress */
      var room = main.scrollHeight - main.clientHeight;
      pgs = 100; pg = Math.max(1, room > 0 ? Math.round(main.scrollTop / room * 100) : 1);
    }
    save(bookKey + "place", { file: file, id: b ? b.id : null, ch: chapterNo, page: pg, pages: pgs,
      label: e ? e.full : undefined, short: e ? e.short : undefined });
  }
  if (isChapter && chapterNo > load(bookKey + "furthest", 0)) save(bookKey + "furthest", chapterNo);

  /* ---------- small UI helpers ---------- */
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var openSheet = null, sheetOpener = null;
  function closeSheet() {
    var back = sheetOpener;
    sheetOpener = null;
    if (openSheet) { if (openSheet._cleanup) openSheet._cleanup(); openSheet.remove(); openSheet = null; }
    document.querySelectorAll(".lx-active").forEach(function (a) { a.classList.remove("lx-active"); });
    /* Focus goes back to whatever opened the panel (WCAG 2.4.3), unless something else already has it. */
    var a = document.activeElement;
    if (back && back.isConnected && (!a || a === document.body || !a.isConnected)) { try { back.focus({ preventScroll: true }); } catch (e) {} }
  }
  /* Panels are modal dialogs: named, focus moves in on open, Tab stays inside, focus returns on close. */
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  function focusables(box) {
    return [].filter.call(box.querySelectorAll(FOCUSABLE), function (x) { return x.getClientRects().length > 0; });
  }
  var DIALOG_NAMES = { "lx-settings": "Settings", "lx-chapters": "Chapters", "lx-light": "Picture", "lx-media-win": "On this page" };
  function modal(box, name) {
    if (!name) for (var c in DIALOG_NAMES) if (box.classList.contains(c)) { name = DIALOG_NAMES[c]; break; }
    if (!name) { var k = box.querySelector(".lx-kicker"); name = k ? k.textContent.split("·")[0].trim() : "Panel"; }
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-label", name);
    var a = document.activeElement;
    if (a && a !== document.body && !box.contains(a)) sheetOpener = a;
    box.addEventListener("keydown", function (e) {
      if (e.key === "Escape" || e.key === "Esc") { e.preventDefault(); e.stopPropagation(); if (box === openSheet) closeSheet(); return; }
      if (e.key !== "Tab") return;
      var f = focusables(box);
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    });
    setTimeout(function () {
      if (!box.isConnected || box.contains(document.activeElement)) return;
      var f = focusables(box), pick = f.filter(function (x) { return !x.classList.contains("lx-close"); })[0] || f[0];
      if (pick) pick.focus({ preventScroll: true });
    }, 0);
    keyboardSafe(box);
  }
  /* On-screen keyboard: on Android (Boox, phones) and iOS the keyboard covers the page instead of shrinking it,
     so a bottom sheet with a text box hid its own Send button. Lift the sheet above the keyboard, fit it to the
     space left, and keep the field being typed in and the form's Send button in view. */
  function keyboardSafe(box) {
    var vv = window.visualViewport;
    if (!vv || !box.classList.contains("lx-sheet")) return;
    var root = document.documentElement, t = 0;
    function typing() { var a = document.activeElement; return a && box.contains(a) && /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) ? a : null; }
    function reveal() {
      var a = typing();
      if (!a) return;
      var send = a.form && a.form.querySelector('button[type="submit"]');
      if (send) send.scrollIntoView({ block: "nearest" });
      a.scrollIntoView({ block: "nearest" });
    }
    function fit() {
      if (!box.isConnected) { vv.removeEventListener("resize", soon); vv.removeEventListener("scroll", soon); root.classList.remove("lx-kb"); return; }
      /* Space the keyboard takes at the bottom of the layout viewport; 0 when there is no keyboard or the page already shrank. */
      var kb = vv.scale > 1.01 ? 0 : Math.max(0, Math.round(root.clientHeight - vv.height - vv.offsetTop));
      var up = kb > 60;
      box.style.bottom = up ? kb + "px" : "";
      box.style.maxHeight = up ? Math.round(vv.height * 0.92) + "px" : "";
      root.classList.toggle("lx-kb", up);
      reveal();
    }
    function soon() { clearTimeout(t); t = setTimeout(fit, 60); }
    vv.addEventListener("resize", soon);
    vv.addEventListener("scroll", soon);
    box.addEventListener("focusin", function () { soon(); setTimeout(fit, 350); });
    box.addEventListener("focusout", soon);
  }
  function sheet(html, cls, name) {
    closeSheet();
    var s = el("div", "lx-ui lx-sheet " + (cls || ""), '<button class="lx-close" aria-label="Close">×</button>' + html);
    s.querySelector(".lx-close").addEventListener("click", closeSheet);
    document.body.appendChild(s);
    openSheet = s;
    modal(s, name);
    return s;
  }
  function toast(msg) {
    msg = String(msg); msg = msg.charAt(0).toUpperCase() + msg.slice(1);
    var t = el("div", "lx-ui lx-toast", esc(msg));
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }

  /* ---------- wrapping text without changing it ---------- */
  function textNodes(p) {
    var out = [], w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), n, pos = 0;
    while ((n = w.nextNode())) { out.push({ node: n, start: pos, end: pos + n.data.length }); pos += n.data.length; }
    return out;
  }
  /* Wrap text offsets [start, end) of block p, one wrapper per text node piece. */
  function wrap(p, start, end, make) {
    var nodes = textNodes(p), made = [];
    for (var i = nodes.length - 1; i >= 0; i--) {
      var t = nodes[i], s = Math.max(start, t.start), e = Math.min(end, t.end);
      if (s >= e) continue;
      var n = t.node;
      if (e < t.end) n.splitText(e - t.start);
      if (s > t.start) n = n.splitText(s - t.start);
      var w = make();
      n.parentNode.insertBefore(w, n);
      w.appendChild(n);
      made.unshift(w);
    }
    return made;
  }
  function unwrap(selector) {
    section.querySelectorAll(selector).forEach(function (w) {
      var parent = w.parentNode;
      while (w.firstChild) parent.insertBefore(w.firstChild, w);
      parent.removeChild(w);
      parent.normalize();
    });
  }
  function norm(s) { return s.replace(/\u2060/g, "").replace(/\s+/g, " "); }
  /* Where a quote sits in a block, as offsets into its real text. Quotes are matched without
     word-joiners and with runs of spaces as one, so the offsets are mapped back: otherwise a
     highlight lands early by one character per word-joiner before it. [start, end) or null. */
  function findQuote(p, q) {
    var raw = p.textContent, ns = "", map = [], sp = false;
    for (var i = 0; i < raw.length; i++) {
      var c = raw[i];
      if (c === "\u2060") continue;
      if (/\s/.test(c)) { if (sp) continue; sp = true; c = " "; } else sp = false;
      map.push(i); ns += c;
    }
    var qn = norm(q || ""), at = qn ? ns.indexOf(qn) : -1;
    if (at >= 0) return [map[at], map[at + qn.length - 1] + 1];
    at = q ? raw.indexOf(q) : -1;
    return at >= 0 ? [at, at + q.length] : null;
  }

