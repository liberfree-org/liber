/* My reading journey (/journey/): the open book, the paths a reader is on, and what they have finished, with dates and
   saved quotes. Made in the browser from the reader's own lists and quotes, for them alone. The share card is a picture
   drawn on this device; it goes nowhere unless the reader shares it. No streaks and no yearly counts (Charlie, 12-27).
   Needs open-book.js and account.js first. */
(function () {
  "use strict";
  var A = window.LiberAccount, box = document.getElementById("journey");
  if (!A || !box) return;
  var esc = A.esc, cat = null, paths = [], ren = {}, quotes = [], open = null, looked = false;
  var out = !A.signedIn();
  function date(t) { return new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }); }
  function plural(n, one) { return n + " " + one + (n === 1 ? "" : "s"); }
  function name() { try { return ((JSON.parse(localStorage.getItem("liber:bookplate")) || {}).name || "").trim(); } catch (e) { return ""; } }

  /* The reader's list, with retired editions counted as the book that replaced them: the newest change wins. */
  function lists() {
    var l = A.signedIn() ? A.list() : {}, by = {};
    Object.keys(l).forEach(function (k) { var s = (ren[k] && ren[k].to) || k; if (!by[s] || l[k].t > by[s].t) by[s] = l[k]; });
    return by;
  }
  function book(s) { return cat[s] || { s: s, t: s, a: "" }; }
  function pic(b, cls) {
    return b.live ? '<img class="' + cls + '" src="/covers/' + esc(b.s) + '.jpg" alt="" loading="lazy">' : '<span class="' + cls + ' jn-none" aria-hidden="true"></span>';
  }
  function title(b) { return b.live ? '<a href="/books/' + esc(b.s) + '/">' + esc(b.t) + "</a>" : esc(b.t); }

  function facts() {
    var l = lists(), done = [], f = { on: [], ended: [], done: done, reading: null };
    Object.keys(l).forEach(function (s) {
      if (l[s].s === "read") done.push({ b: book(s), t: l[s].t });
      if (l[s].s === "reading" && (!f.reading || l[s].t > f.reading.t)) f.reading = { b: book(s), t: l[s].t };
    });
    done.sort(function (a, b) { return b.t - a.t; });
    paths.forEach(function (p) {
      var read = p.b.filter(function (s) { return l[s] && l[s].s === "read"; }), now = p.b.filter(function (s) { return l[s] && l[s].s === "reading"; });
      var last = Math.max.apply(null, [0].concat(read.concat(now).map(function (s) { return l[s].t; })));
      var x = { p: p, n: read.length, of: p.b.length, t: last };
      if (p.b.length && x.n === x.of) { f.ended.push(x); return; }
      if (!x.n && !now.length) return;
      /* The next book: the one being read, or the first unfinished one that is out. */
      var left = p.b.filter(function (s) { return read.indexOf(s) < 0; });
      x.now = now.length > 0;
      x.next = book(now[0] || left.filter(function (s) { return book(s).live; })[0] || left[0]);
      f.on.push(x);
    });
    f.on.sort(function (a, b) { return b.t - a.t; }); f.ended.sort(function (a, b) { return b.t - a.t; });
    return f;
  }

  function sec(id, h, body) { return '<section class="me-sec" aria-labelledby="' + id + '"><h2 id="' + id + '">' + h + "</h2>" + body + "</section>"; }
  function drawOpen(f) {
    var o = open, b = o ? { s: o.slug, t: o.title, live: true } : f.reading && f.reading.b.live ? f.reading.b : null;
    if (!b) return looked ? '<p class="note">No book open just now. <a href="/browse/">Find a book ›</a></p>' : '<p class="note">Loading…</p>';
    var by = (cat[b.s] || {}).a || "";
    return '<div class="jn-open">' + pic(b, "jn-big") + '<div><p class="jn-t">' + title(b) + '</p><p class="note">' + esc(by) + "</p>" + (o ? "<p>" + esc(o.label) + "</p>" : "") +
      '<p><a class="btn primary" href="' + esc(o ? o.href : "/" + b.s + "/") + '">Keep reading</a></p></div></div>';
  }
  function drawOn(f) {
    if (!f.on.length) return '<p class="note">' + (f.ended.length ? "No path under way. " : "Start or finish a book on a reading path and the path shows here. ") + '<a href="/paths/">Choose a path ›</a></p>';
    return '<ul class="jn-list">' + f.on.map(function (x) {
      return '<li><p class="jn-t"><a href="/paths/' + esc(x.p.s) + '/">' + esc(x.p.t) + '</a></p><p class="pg-count">' + x.n + " of " + x.of + ' finished</p><div class="me-bar" aria-hidden="true"><i style="width:' + x.n / x.of * 100 + '%"></i></div>' +
        "<p>" + (x.now ? "Reading now: " : "Next: ") + title(x.next) + (x.next.live ? "" : ' <span class="tag-soon">Coming soon</span>') + "</p></li>";
    }).join("") + "</ul>";
  }
  function quote(q) {
    var t = q.quote.length > 280 ? q.quote.slice(0, 277) + "…" : q.quote;
    return "<blockquote>" + esc(t) + (q.url ? ' <a href="' + esc(q.url) + '">Open ›</a>' : "") + "</blockquote>";
  }
  function drawDone(f) {
    if (!f.done.length) return '<p class="note">Reach the last chapter of a book here and it joins this list. Read it somewhere else? Press <strong>Mark as finished</strong> on its page.</p>';
    return (f.ended.length ? '<ul class="jn-list">' + f.ended.map(function (x) {
      return '<li><p class="jn-t"><span class="jn-tick" aria-hidden="true">✓</span> <a href="/paths/' + esc(x.p.s) + '/">' + esc(x.p.t) + '</a></p><p class="note">Path completed ' + esc(date(x.t)) + " · " + plural(x.of, "book") + "</p></li>";
    }).join("") + "</ul>" : "") + '<ul class="me-books">' + f.done.map(function (d) {
      var qs = quotes.filter(function (q) { var s = q.book_slug; return ((ren[s] && ren[s].to) || s) === d.b.s; });
      return '<li><span class="me-cover">' + pic(d.b, "jn-cv") + '</span><div class="me-bk"><p class="jn-t">' + title(d.b) + '</p><p class="note">' + (d.b.a ? esc(d.b.a) + " · " : "") + "Finished " + esc(date(d.t)) + "</p>" +
        qs.slice(0, 2).map(quote).join("") + (qs.length > 2 ? '<p><a href="/quotes/">All ' + qs.length + " quotes ›</a></p>" : "") + "</div></li>";
    }).join("") + "</ul>";
  }

  function draw() {
    if (!cat) return;
    var f = facts();
    if (out) {
      box.innerHTML = (open ? sec("h-open", "Open now", drawOpen(f)) : "") +
        '<section class="me-sec first"><p>See the reading paths you’re on, the ones you’ve completed, and every book you’ve finished, with your saved quotes. Only you can see it.</p>' +
        '<p><a class="btn primary" href="/account/?then=/journey/">Join free or sign in</a></p></section>';
      return;
    }
    var keep = document.getElementById("jn-share");
    if (!keep) {
      box.innerHTML = '<div id="jn-body"></div><section class="me-sec" id="jn-share" aria-labelledby="h-share"><h2 id="h-share">Share my journey</h2></section>';
      shareBox();
    }
    document.getElementById("jn-body").innerHTML = '<p class="note">Only you can see this page.</p>' + sec("h-open", "Open now", drawOpen(f)) + sec("h-on", "Paths I’m on", drawOn(f)) + sec("h-done", "Finished", drawDone(f));
    drawCard(f);
  }

  /* ---------- the share card ---------- */
  var card = null, facts1 = null;
  function shareBox() {
    var s = document.getElementById("jn-share"), n = name();
    s.insertAdjacentHTML("beforeend", '<p>This page is private. To show it off, share this picture. It’s made on your device and goes nowhere until you share it. It never has your email or quotes.</p>' +
      '<canvas id="jn-card" width="1080" height="1350" role="img"></canvas>' +
      '<div class="jn-opts">' + (n ? '<label><input type="checkbox" id="jn-name"> Show my name (' + esc(n) + ")</label>" : "") + '<label><input type="checkbox" id="jn-books" checked> Show book titles</label></div>' +
      '<p class="me-row"><button class="btn primary" type="button" id="jn-go" hidden>Share…</button><button class="btn" type="button" id="jn-save">Save picture</button></p><p class="note" id="jn-ok" role="status"></p>');
    card = document.getElementById("jn-card");
    s.addEventListener("change", function () { drawCard(facts1); });
    function blob() { return new Promise(function (ok) { card.toBlob(ok, "image/png"); }); }
    function say(t) { document.getElementById("jn-ok").textContent = t; }
    var go = document.getElementById("jn-go");
    try { go.hidden = !(navigator.canShare && navigator.canShare({ files: [new File([""], "a.png", { type: "image/png" })] })); } catch (e) {}
    if (go.hidden) document.getElementById("jn-save").classList.add("primary");
    go.addEventListener("click", function () {
      blob().then(function (b) { return navigator.share({ files: [new File([b], "my-reading-journey.png", { type: "image/png" })] }); })
        .catch(function (e) { if (e.name !== "AbortError") say("Sharing didn’t work here. Save the picture instead."); });
    });
    document.getElementById("jn-save").addEventListener("click", function () {
      blob().then(function (b) {
        var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "my-reading-journey.png";
        document.body.appendChild(a); a.click(); a.remove(); say("Saved.");
      });
    });
  }
  function drawCard(f) {
    facts1 = f;
    if (!card || !f) return;
    var c = card.getContext("2d"), W = 1080, H = 1350, M = 96, y, said = [];
    var who = document.getElementById("jn-name"), titles = document.getElementById("jn-books").checked;
    function text(t, size, color, bold, serif) {
      c.font = (bold ? "700 " : "400 ") + size + "px " + (serif ? "Georgia, serif" : "system-ui, -apple-system, 'Segoe UI', sans-serif");
      c.fillStyle = color;
      if (c.measureText(t).width > W - 2 * M) { while (t && c.measureText(t + "…").width > W - 2 * M) t = t.slice(0, -1); t = t.trim() + "…"; }
      c.fillText(t, M, y); said.push(t);
    }
    var INK = "#f6ecd2", GOLD = "#e0b95b", SOFT = "#b9cdbf";
    c.fillStyle = "#123c31"; c.fillRect(0, 0, W, H);
    c.strokeStyle = GOLD; c.lineWidth = 4; c.strokeRect(40, 40, W - 80, H - 80);
    y = 170; text(who && who.checked ? name() + "’s reading journey" : "My reading journey", 68, INK, true, true);
    y = 250; text([plural(f.done.length, "book") + " finished"].concat(f.ended.length ? plural(f.ended.length, "path") + " completed" : []).join(" · "), 38, GOLD, true);
    y = 300;
    /* Paths first, finished ones on top; then as many book titles as fit above the foot. */
    f.ended.slice(0, 3).forEach(function (x) { y += 74; text("✓ " + x.p.t, 40, INK, true); });
    f.on.filter(function (x) { return x.n; }).slice(0, 4 - Math.min(3, f.ended.length)).forEach(function (x) {
      y += 74; text(x.p.t, 40, INK, true); y += 46; text(x.n + " of " + x.of + " finished", 30, SOFT);
      y += 22; c.fillStyle = "#2b5a4c"; c.fillRect(M, y, W - 2 * M, 10); c.fillStyle = GOLD; c.fillRect(M, y, (W - 2 * M) * x.n / x.of, 10); y += 10;
    });
    if (titles && f.done.length) {
      y += 90; text("Books I’ve finished", 32, GOLD, true);
      var room = Math.floor((H - 190 - y) / 56), more = f.done.length > room;
      f.done.slice(0, more ? room - 1 : room).forEach(function (d) { y += 56; text(d.b.t, 36, INK, false, true); });
      if (more) { y += 56; text("and " + (f.done.length - room + 1) + " more", 32, SOFT); }
    }
    y = H - 96; text("bookstream.global", 34, SOFT, true);
    card.setAttribute("aria-label", "Picture to share: " + said.join(". "));
    document.getElementById("jn-share").hidden = !f.done.length;
  }

  function look() {
    var p = window.bookstreamOpenBook && window.bookstreamOpenBook();
    Promise.resolve(p).then(function (b) { open = b; looked = true; draw(); });
  }
  fetch("/catalog.json").then(function (r) { return r.json(); }).then(function (c) {
    cat = {}; paths = c.paths || []; ren = c.renamed || {};
    paths.forEach(function (p) { Object.keys(p.x || {}).forEach(function (s) { cat[s] = { s: s, t: p.x[s], a: "" }; }); });
    c.books.forEach(function (b) { cat[b.s] = b; });
    draw();
  }).catch(function () { box.innerHTML = '<p class="err">We couldn’t reach Bookstream just now. Reload this page to try again.</p>'; });
  look();
  window.addEventListener("storage", function (e) { if (!e.key || /^(bookstream:list|liber:.*place)$/.test(e.key)) { look(); } if (e.key === "bookstream:session") location.reload(); });
  window.addEventListener("pageshow", function (e) { if (e.persisted) look(); });
  if (!out) {
    A.syncList().then(draw);
    A.rest("quotes?select=quote,book_slug,url,created_at&order=created_at.desc").then(function (r) { quotes = r || []; draw(); }).catch(function () {});
  }
})();
