/* The Account and My quotes pages. Needs account.js first. */
(function () {
  "use strict";
  var A = window.LiberAccount, esc = A.esc;
  var box = document.getElementById("account"), qbox = document.getElementById("quotes");
  var params = new URLSearchParams(location.search);
  function fmtDate(d) { return new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }); }

  /* ---------- Account: the reader page ----------
     One page for everything a reader has here: books (Reading, Want to read, Finished), notes, quotes,
     shares, membership, devices and sync, bookplate, and their data. All of that is for Members and Sponsors;
     without an account (Anon) the page shows the books bought on this device and how to join. No reading-time estimates, ever. */
  function load(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function save(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function ago(t) {
    var s = (Date.now() - t) / 1000;
    if (s < 90) return "just now";
    if (s < 5400) return Math.round(s / 60) + " minutes ago";
    if (s < 129600) return Math.round(s / 3600) + " hours ago";
    if (s < 3888000) return Math.round(s / 86400) + " days ago";
    return fmtDate(t);
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }

  var cat = null, catP = null, ren = {}, paths = null;
  function catalog() {
    if (!catP) catP = fetch("/catalog.json").then(function (r) { return r.json(); }).then(function (c) {
      cat = {}; (c.books || []).forEach(function (b) { cat[b.s] = b; }); ren = c.renamed || {}; paths = c.paths || []; return cat;
    }).catch(function () { cat = {}; return cat; });
    return catP;
  }
  /* A retired edition counts as the book that replaced it (store/renamed.json). */
  function to(slug) { return (ren[slug] && ren[slug].to) || slug; }
  function movePlace(slug, p) {
    var r = ren[slug];
    if (!r || !p || !p.file) return p;
    var f = (r.pages || {})[p.file], n = f && /ch-(\d+)/.exec(f);
    return f ? { file: f, ch: n ? +n[1] : p.ch, t: p.t } : null;
  }
  /* Fold old slugs into new ones; a value already under the new slug wins unless better(old, cur) says otherwise. */
  function fold(o, fix, better) {
    var out = {};
    Object.keys(o).forEach(function (k) { if (!ren[k]) out[k] = o[k]; });
    Object.keys(o).forEach(function (k) {
      if (!ren[k]) return;
      var v = fix ? fix(k, o[k]) : o[k], n = to(k);
      if (v && (!out[n] || (better && better(v, out[n])))) out[n] = v;
    });
    return out;
  }
  var manifests = {};
  function manifest(slug) {
    if (!manifests[slug]) manifests[slug] = fetch("/" + slug + "/book.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    return manifests[slug];
  }

  /* Everything this device knows about your books. */
  function localData() {
    var places = {}, notes = {}, bookmarks = {}, keys = [];
    try { for (var i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i)); } catch (e) {}
    keys.forEach(function (k) {
      var m = /^liber:\/(?:shelf\/books\/)?([a-z0-9-]+)\/(place|mynotes|bookmarks)$/.exec(k || "");
      if (!m) return;
      var v = load(k, null);
      if (m[2] === "place" && v && v.file) {
        var old = places[m[1]];
        if (!old || (v.ch || 0) > (old.ch || 0)) places[m[1]] = v;
      }
      if (m[2] === "mynotes" && v && v.length) notes[m[1]] = (notes[m[1]] || []).concat(v);
      if (m[2] === "bookmarks" && v && v.length) bookmarks[m[1]] = (bookmarks[m[1]] || []).concat(v);
    });
    var kept = {};
    load("liber:shelf", []).forEach(function (b) { kept[b.slug] = b; });
    return { places: places, notes: notes, bookmarks: bookmarks, kept: kept };
  }
  function pct(p, total) {
    if (!p || !p.ch || !total) return 0;
    return Math.max(1, Math.min(100, Math.round(((p.ch - 1) + (p.pages ? (p.page || 1) / p.pages : 0)) / total * 100)));
  }
  function streak(days) {
    var set = {}, n = 0, d = new Date();
    days.forEach(function (x) { set[x] = 1; });
    function key(dt) { return dt.getFullYear() + "-" + ("0" + (dt.getMonth() + 1)).slice(-2) + "-" + ("0" + dt.getDate()).slice(-2); }
    if (!set[key(d)]) d.setDate(d.getDate() - 1);   /* today not read yet: the streak still counts to yesterday */
    while (set[key(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  var state = { tab: "reading", member: null, quotes: null, serverNotes: [], devices: null, syncDoc: null, gift: null };

  /* Joining and signing in have the page to themselves: one form, "Check your email", then in. So has a gift when it opens.
     "steps" is any of those; otherwise it's the whole page. */
  var article = box && box.closest("article"), current = "";
  function view() {
    if (A.arriving) return "steps wait";
    if (!A.signedIn()) return "steps out";
    var m = state.member;
    if (state.gift) return "steps in";
    if (!m) return auto || upgrade || A.fromLink ? "steps in" : "in";
    return !m.error && (auto || reset || (upgrade && !thanks && !m.sponsor)) ? "steps in" : "in";
  }
  function shell() {
    var v = view();
    if (v === current) return;
    current = v;
    if (article) article.classList.toggle("is-steps", v.indexOf("steps") === 0);
    if (v.indexOf("steps") === 0) {
      box.innerHTML = '<section class="me-sec first me-step"><div id="me-member"></div><p class="err" id="err" role="alert"></p>' + (v === "steps out" ? '<div id="me-bought"></div>' : "") + "</section>";
      return;
    }
    box.innerHTML =
      '<header class="me-head"><div class="me-avatar" id="me-av" aria-hidden="true"></div><div><p class="me-name" id="me-name"></p>' +
        '<p class="me-sub" id="me-sub"></p><p class="me-act" id="me-act"></p></div></header>' +
      '<div class="me-stats" id="me-stats"></div>' +
      '<section class="me-sec" aria-labelledby="h-member"><h2 id="h-member">Membership</h2><div id="me-member"></div><p class="err" id="err" role="alert"></p></section>' +
      '<section class="me-sec" aria-labelledby="h-books"><h2 id="h-books">My books</h2>' +
        '<div class="me-tabs" role="tablist" id="me-tabs"></div><div id="me-books"><p class="note">Loading…</p></div></section>' +
      '<section class="me-sec" aria-labelledby="h-bought"><h2 id="h-bought">My purchases</h2><div id="me-bought"></div></section>' +
      '<section class="me-sec" aria-labelledby="h-notes"><h2 id="h-notes">My notes</h2><div id="me-notes"></div></section>' +
      '<section class="me-sec" aria-labelledby="h-quotes"><h2 id="h-quotes">My quotes</h2><div id="me-quotes"></div></section>' +
      '<section class="me-sec" aria-labelledby="h-shares"><h2 id="h-shares">My shares</h2><div id="me-shares"></div></section>' +
      '<section class="me-sec" aria-labelledby="h-dev"><h2 id="h-dev">Devices and sync</h2><div id="me-dev"></div></section>' +
      '<section class="me-sec" aria-labelledby="h-plate"><h2 id="h-plate">Bookplate</h2><div id="me-plate"></div></section>' +
      '<section class="me-sec" aria-labelledby="h-data"><h2 id="h-data">My data</h2><div id="me-data"></div></section>';
  }

  function render() {
    if (qbox) quotesView();
    if (!box) return;
    if (!A.signedIn()) state.member = null;
    drawAll();
    catalog().then(drawAll);
    if (A.signedIn()) {
      A.membership().then(function (m) { if (state.gift !== "busy") { state.member = m || { error: "Please try again in a minute." }; drawAll(); } })
        .catch(function (x) { state.member = { error: x.message }; drawAll(); });
      A.rest("quotes?select=id,quote,book_title,book_slug,author,url,created_at&order=created_at.desc").then(function (r) { state.quotes = r || []; drawAll(); })
        .catch(function () { state.quotes = []; drawAll(); });
      A.rest("book_notes?select=book_slug,items,updated_at,share_id").then(function (r) { state.serverNotes = r || []; drawAll(); }).catch(function () {});
      A.rest("member_devices?select=device_id,name,first_seen,last_seen&order=last_seen.desc").then(function (r) { state.devices = r || []; drawAll(); }).catch(function () { state.devices = []; });
      A.seeDevice();
      A.syncList().then(drawAll);
    }
    window.addEventListener("bookstream-owned", function () { drawBooks(); drawBought(); });
    window.addEventListener("liber-sync", function (e) { state.syncDoc = (e.detail && e.detail.doc) || state.syncDoc; drawDevices(); drawBooks(); });
    if (window.LiberSync && window.LiberSync.state()) window.LiberSync.sync();
  }
  function drawAll() {
    shell();
    if (current === "steps wait") { document.getElementById("me-member").innerHTML = '<p class="note" role="status">Opening your account…</p>'; return; }
    if (current !== "in") { drawMember(); drawBought(); return; }
    drawHead(); drawBooks(); drawBought(); drawMember(); drawNotes(); drawQuotes(); drawShares(); drawDevices(); drawPlate(); drawData();
  }

  /* ---------- who ---------- */
  function plateName() { var b = load("liber:bookplate", {}) || {}; return (b.name || "").trim(); }
  function tier() { return state.member && state.member.sponsor ? { name: "Sponsor", cls: "sponsor" } : { name: "Member", cls: "member" }; }
  function drawHead() {
    var name = plateName() || A.email() || "Your reading", t = tier();
    document.getElementById("me-av").textContent = (name.charAt(0) || "B").toUpperCase();
    document.getElementById("me-name").textContent = name;
    document.getElementById("me-sub").innerHTML = '<span class="me-badge ' + t.cls + '">' + esc(t.name) + "</span> " +
      (plateName() && A.email() ? esc(A.email()) : "Signed in");
    /* Always a plain button here, so readers can find how to sign out without scrolling. */
    document.getElementById("me-act").innerHTML = '<a class="btn small primary" href="/journey/">My reading journey</a> <button class="btn small" id="me-out" type="button">Sign out</button>';
    var out = document.getElementById("me-out");
    out.addEventListener("click", function () { out.disabled = true; A.signOut().then(render, render); });
    var d = books(), days = A.days(), notesN = notesList().reduce(function (n, b) { return n + b.items.length; }, 0);
    var tiles = [[d.reading.length, "Reading"], [d.read.length, "Finished"], [d.want.length, "Want to read"], [notesN, notesN === 1 ? "Note" : "Notes"],
      [state.quotes ? state.quotes.length : "–", "Quotes"], [A.shares().length, "Shares"], [streak(days), "Day streak"], [days.length, "Days read"], [pathsDone(d.read), "Paths completed", "/journey/"]];
    document.getElementById("me-stats").innerHTML = tiles.map(function (x) {
      var t = x[2] ? "a" : "div";
      return "<" + t + ' class="me-stat"' + (x[2] ? ' href="' + x[2] + '"' : "") + "><b>" + esc(x[0]) + "</b><span>" + esc(x[1]) + "</span></" + t + ">";
    }).join("");
  }

  /* ---------- books ---------- */
  /* Reading paths with every book finished. "–" until the catalog is here. */
  function pathsDone(read) {
    if (!paths) return "–";
    var done = {}; read.forEach(function (b) { done[b.slug] = 1; });
    return paths.filter(function (p) { return p.b.length && p.b.every(function (s) { return done[s]; }); }).length;
  }
  function books() {
    var L = localData(), list = fold(A.list()), out = { reading: [], want: [], read: [] }, seen = {};
    var other = {};
    L.places = fold(L.places, movePlace, function (a, b) { return (a.ch || 0) > (b.ch || 0); });
    L.kept = fold(L.kept, function () { return null; }); /* an offline copy of the old edition is not the new book */
    var doc = state.syncDoc || (window.LiberSync && window.LiberSync.doc && window.LiberSync.doc());
    if (doc && doc.books) Object.keys(doc.books).forEach(function (id) {
      var b = doc.books[id], m = /\/([a-z0-9-]+)\.liber(\?|$)/.exec(b.source || "") || /:([a-z0-9-]+)$/.exec(id);
      if (m && b.place) other[m[1]] = { place: b.place, dev: b.dev, title: b.title, author: b.author };
    });
    function add(slug) {
      if (seen[slug]) return; seen[slug] = 1;
      var st = list[slug] && list[slug].s, p = L.places[slug], o = other[slug];
      if (st === "none") return;
      var s = st || (p || o ? "reading" : null);
      if (!s) return;
      var c = (cat && cat[slug]) || {}, k = L.kept[slug] || {};
      out[s].push({ slug: slug, s: s, t: (list[slug] && list[slug].t) || 0, title: c.t || k.title || (o && o.title) || slug, author: c.a || k.author || (o && o.author) || "",
        place: p || (o && o.place) || null, elsewhere: !p && o ? o.dev : null, kept: !!L.kept[slug], chapters: k.chapters || 0 });
    }
    other = fold(other, function (k, o) { var p = movePlace(k, o.place); return p ? { place: p, dev: o.dev } : null; });
    Object.keys(list).forEach(add); Object.keys(L.places).forEach(add); Object.keys(L.kept).forEach(add); Object.keys(other).forEach(add);
    out.reading.sort(function (a, b) { return b.t - a.t; }); out.want.sort(function (a, b) { return b.t - a.t; }); out.read.sort(function (a, b) { return b.t - a.t; });
    return out;
  }
  var TABS = [["reading", "Reading"], ["want", "Want to read"], ["read", "Finished"]];
  function drawBooks() {
    var d = books(), tabs = document.getElementById("me-tabs");
    if (!tabs) return;
    tabs.innerHTML = TABS.map(function (t) {
      return '<button role="tab" type="button" data-tab="' + t[0] + '" aria-selected="' + (state.tab === t[0]) + '">' + t[1] + " <span>" + d[t[0]].length + "</span></button>";
    }).join("");
    tabs.querySelectorAll("[data-tab]").forEach(function (b) { b.addEventListener("click", function () { state.tab = b.dataset.tab; drawBooks(); }); });
    var rows = d[state.tab], el = document.getElementById("me-books");
    if (!rows.length) {
      el.innerHTML = '<p class="note">' + (state.tab === "reading" ? "Books you open here show up as you read. <a href=\"/browse/\">Find a book ›</a>" :
        state.tab === "want" ? "Tap <strong>Want to read</strong> on any book’s page to keep it here. <a href=\"/browse/\">Browse ›</a>" :
        "Books you finish land here. You can also move a book here yourself.") + "</p>";
      return;
    }
    el.innerHTML = '<ul class="me-books">' + rows.map(function (b) {
      var href = "/" + b.slug + "/" + (b.place && b.place.file && !b.elsewhere ? b.place.file + (b.place.id ? "#" + b.place.id : "") : "");
      var where = b.place && b.place.ch ? (b.place.label || "Chapter " + b.place.ch) : (b.s === "want" ? "Not started" : "");
      return '<li data-slug="' + esc(b.slug) + '"><a class="me-cover" href="/books/' + esc(b.slug) + '/"><img src="/covers/' + esc(b.slug) + '.jpg" alt="" loading="lazy"></a>' +
        '<div class="me-bk"><a class="me-t" href="/books/' + esc(b.slug) + '/">' + esc(b.title) + '</a><div class="me-a">' + esc(b.author) + "</div>" +
        '<div class="me-where" data-where>' + esc(where) + (b.elsewhere ? " · on your " + esc(b.elsewhere) : "") + (b.kept ? " · kept offline" : "") + (boughtSlugs().indexOf(b.slug) >= 0 ? " · purchased" : "") + "</div>" +
        (b.place && b.place.ch && b.s === "reading" ? '<div class="me-bar" aria-hidden="true"><i data-bar style="width:0"></i></div>' : "") +
        '<div class="me-row"><a class="btn small primary" href="' + esc(href) + '">' + (b.s === "read" ? "Read again" : b.place ? "Continue" : "Start") + "</a>" +
        '<label class="me-move"><span class="sr">Move ' + esc(b.title) + '</span><select data-move>' +
          '<option value="">Move to…</option><option value="reading">Reading</option><option value="want">Want to read</option><option value="read">Finished</option><option value="none">Remove from my books</option>' +
        "</select></label></div></div></li>";
    }).join("") + "</ul>";
    el.querySelectorAll("[data-move]").forEach(function (s) {
      s.addEventListener("change", function () {
        if (!s.value) return;
        A.setStatus(s.closest("li").dataset.slug, s.value).then(drawAll);
        drawAll();
      });
    });
    /* Chapter counts come from each book's own book.json. */
    rows.forEach(function (b) {
      if (!b.place || !b.place.ch) return;
      (b.chapters ? Promise.resolve({ chapters: { length: b.chapters } }) : manifest(b.slug)).then(function (m) {
        var total = m && m.chapters ? m.chapters.length : 0, li = el.querySelector('li[data-slug="' + b.slug + '"]');
        if (!li || !total) return;
        var w = li.querySelector("[data-where]");
        if (!b.place.label) w.firstChild && (w.firstChild.textContent = "Chapter " + b.place.ch + " of " + total + w.firstChild.textContent.replace(/^Chapter \d+/, ""));
        var bar = li.querySelector("[data-bar]"); if (bar) bar.style.width = pct(b.place, total) + "%";
      });
    });
  }

  /* ---------- purchases: books bought with this account's email ----------
     account.js asks the store (/api/restore) on every visit here and keeps the answer on this device;
     the list comes from the store's purchase records, so it follows the account to every device. */
  function owned() { return (A.owned && A.owned()) || null; }
  function uniq(a) { return a.map(to).filter(function (x, i, all) { return all.indexOf(x) === i; }); }
  function boughtSlugs() { var o = owned(); return o && A.signedIn() ? uniq(o.slugs) : []; }
  function drawBought() {
    var el = document.getElementById("me-bought");
    if (!el) return;
    if (!A.signedIn()) {
      /* bs_owned: the books on this device's pass, readable so the store can say Read instead of Buy. */
      var m = document.cookie.match(/(?:^|;\s*)bs_owned=([^;]*)/), here = uniq(m ? decodeURIComponent(m[1]).split(",").filter(Boolean) : []);
      el.innerHTML = here.length && !gifted && !A.sent() ? '<h2 class="me-here">Books you bought on this device</h2><ul class="me-books">' + here.map(function (x) { return row(x, true); }).join("") + "</ul>" : "";
      return;
    }
    var o = owned();
    if (!o) { el.innerHTML = '<p class="note">Checking your purchases…</p>'; return; }
    var slugs = uniq(o.slugs), held = uniq(o.held).filter(function (x) { return slugs.indexOf(x) < 0; });
    var passes = passList(o.passes || []);
    if (!slugs.length && !held.length) {
      el.innerHTML = passes + '<p class="note">Books you buy show up here, ready to read on any device where you sign in. <a href="/browse/">Browse ›</a></p>' + givenList(o.given || []);
      return;
    }
    function row(slug, ok) {
      var c = (cat && cat[slug]) || {};
      return '<li data-slug="' + esc(slug) + '"><a class="me-cover" href="/books/' + esc(slug) + '/"><img src="/covers/' + esc(slug) + '.jpg" alt="" loading="lazy"></a>' +
        '<div class="me-bk"><a class="me-t" href="/books/' + esc(slug) + '/">' + esc(c.t || slug) + '</a><div class="me-a">' + esc(c.a || "") + "</div>" +
        (ok ? '<div class="me-where">Purchased · yours to keep</div>' +
          '<div class="me-row"><a class="btn small primary" href="/' + esc(slug) + '/">Read</a><a class="btn small" href="/' + esc(slug) + '.liber" download>Download .liber</a></div>'
        : '<div class="me-where">Purchased · this edition opens in the United States only</div>') +
        "</div></li>";
    }
    el.innerHTML = passes + '<ul class="me-books">' + slugs.map(function (x) { return row(x, true); }).concat(held.map(function (x) { return row(x, false); })).join("") + "</ul>" +
      '<p class="note">Bought with ' + esc(A.email() || "this account’s email") + ". Missing a book? It may be under another email: sign in with that one.</p>" + givenList(o.given || []);
  }
  /* Passes that open a set of books until a date (store/prices.json). */
  function passList(passes) {
    return passes.filter(function (p) { return new Date(p.until) > new Date(); }).map(function (p) {
      return '<p><strong>' + esc(p.title) + "</strong> · until " + esc(fmtDate(p.until)) + ' · <a href="/paths/' + esc(p.path) + '/">See the books ›</a></p>';
    }).join("");
  }
  /* "Gift link" opens the giver's page, which needs this device marked as the giver's (cookie bs_gave, worker/gift.js). */
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-gave]"); if (!a) return;
    var had = ((document.cookie.match(/(?:^|; )bs_gave=([A-Za-z0-9.]+)/) || [])[1] || "").split(".").filter(function (c) { return c && c !== a.dataset.gave; });
    document.cookie = "bs_gave=" + [a.dataset.gave].concat(had).slice(0, 30).join(".") + "; path=/; max-age=31536000; secure; " + (top !== self ? "samesite=none; partitioned" : "samesite=lax");
  });
  /* Gifts this reader gave, bought or free as a Sponsor, each with its gift link, so a lost link can be sent again. */
  function givenList(given) {
    if (!given.length) return "";
    return '<h3>Gifts you gave</h3><ul class="me-books">' + given.map(function (g) {
      var c = (cat && cat[g.slug]) || {}, link = location.origin + "/gift/?c=" + encodeURIComponent(g.code);
      return '<li><a class="me-cover" href="/books/' + esc(g.slug) + '/"><img src="/covers/' + esc(g.slug) + '.jpg" alt="" loading="lazy"></a>' +
        '<div class="me-bk"><a class="me-t" href="/books/' + esc(g.slug) + '/">' + esc(c.t || g.slug) + "</a>" +
        '<div class="me-where">' + (g.to ? "For " + esc(g.to) + " · " : "") + (g.claimed ? "Opened" : "Not opened yet") + "</div>" +
        (g.claimed ? "" : '<div class="me-row"><a class="btn small" href="' + esc(link) + '&amp;sent=1" data-gave="' + esc(g.code) + '">Gift link</a></div>') + "</div></li>";
    }).join("") + "</ul>";
  }

  /* ---------- membership ---------- */
  /* Signed out: join with an email and a password, then press the button in one email; or sign in. The email has a link and
     no code, so the page never asks for one. A gift goes the same way, with its own words. */
  /* Came from a Christmas card (christmas.js), a book gift (worker/gift.js) or with a coupon typed on /membership/ (?coupon=):
     it's used for them, once, as soon as their email is confirmed. It travels in the emailed link's address, so the button
     works in any browser or on another device. The coupon itself is only shown to someone who already has one. */
  var card = params.get("card") === "1", typed = (params.get("coupon") || "").trim().slice(0, 24), auto = card || !!typed, gifted = auto;
  /* Signed in before they came, and not by this gift's own email: ask before adding it, since it may be the wrong account. */
  var ask = card && A.signedIn() && !A.fromLink && !A.arriving && !params.has("add");
  /* Chose a paid plan on another page (?plan=), or back from paying (?sponsor=thanks). */
  var chosen = /^(month|year|bitcoin)$/.test(params.get("plan") || "") ? params.get("plan") : "", thanks = params.get("sponsor") === "thanks";
  /* The level chosen on Join (?level=sponsor from /membership/). Someone who chose Sponsor pays, or uses a coupon, as soon as they're in. */
  var level = chosen || typed || params.get("level") === "sponsor" ? "sponsor" : "member", upgrade = level === "sponsor" && !typed;
  /* Which level? Only asked of someone who came to Join by itself: the Membership page, a coupon or a page they came from has settled it. */
  var asks = !["level", "plan", "coupon", "then", "why", "card"].some(function (k) { return params.has(k); });
  /* From "Forgot password?": the emailed link comes back with reset=1. */
  var reset = params.get("reset") === "1";
  var mode = params.get("mode") === "signin" ? "signin" : "join";
  var WHY = { quote: "Your quote is saved as soon as you’re in.", share: "Join or sign in to share your notes by link.", want: "The book goes on your Want to read list as soon as you’re in.", shelf: "Your shelf keeps books on this device, to read with no signal. It’s for Members, and joining is free." };
  function giftNote() {
    return card ? '<p class="me-gift" data-gift>Your gift: a year as a Bookstream Sponsor. <s>$50</s> Free.</p>' :
      typed ? '<p class="me-gift">Your coupon is used as soon as you’re in.</p>' : "";
  }
  /* Keep the choice in the address: the emailed link brings it back, and so does a reload. Sponsor finishes here, so "then" goes. */
  function choose(to, code) {
    level = to; typed = to === "sponsor" ? code.trim() : "";
    if (to !== "sponsor" || typed) chosen = "";
    auto = !!typed; gifted = auto; upgrade = to === "sponsor" && !typed;
    ["level", "plan", "coupon"].concat(to === "sponsor" ? ["then", "why"] : []).forEach(function (k) { params.delete(k); });
    if (typed) params.set("coupon", typed); else if (chosen) params.set("plan", chosen); else if (upgrade || !asks) params.set("level", to);
    address();
  }
  function pick(value, title, text) {
    return '<label class="pick"><input type="radio" name="level" value="' + value + '"' + (value === level ? " checked" : "") + "><span><strong>" + title + "</strong><span>" + text + "</span></span></label>";
  }
  function levelPicks() {
    return '<fieldset class="picks"><legend class="sr">Choose a level</legend>' +
      pick("member", "Member <em>Free</em>", "Your library, notes and quotes, and your place on every device.") +
      pick("sponsor", "Sponsor <em>$50 a year</em>", "Everything in Member, plus every $0.99 book free and unlimited gifts. Or $5 a month, or $40 a year in bitcoin.") + "</fieldset>";
  }
  /* A Sponsor's coupon, behind a small link. It's the only way in while card and bitcoin payments are switched off. */
  var COUPON = '<div id="with-coupon" hidden><p class="note"><button class="link" type="button" id="has-coupon">Have a coupon?</button></p>' +
    '<label hidden>Coupon <input name="coupon" maxlength="24" autocapitalize="characters" autocomplete="off" spellcheck="false"></label><p class="note" id="pay-next"></p></div>';
  function wireLevel(form) {
    var box = form.querySelector("#with-coupon"), link = form.querySelector("#has-coupon"), c = form.elements.coupon, next = form.querySelector("#pay-next"), open = !!typed, paid = true;
    c.value = typed;
    function show() {
      var sponsor = (form.elements.level ? form.elements.level.value : level) === "sponsor", must = sponsor && (open || !paid);
      box.hidden = !sponsor; link.parentNode.hidden = must; c.parentNode.hidden = !must; c.disabled = !must; c.required = must && !paid;
      next.textContent = !paid ? "Card and bitcoin payments are paused just now. A coupon still works." : must && c.value.trim() ? "" : "Next, you choose how to pay.";
      form.querySelector("[data-start]").textContent = sponsor ? "Continue" : "Join free";
    }
    link.addEventListener("click", function () { open = true; show(); c.focus(); });
    form.addEventListener("input", show);
    A.offer().then(function (o) { if (!o.unknown) paid = !!o.paid; if (form.isConnected) show(); });
    show();
  }
  /* All the free years gone: say so before they join, not after. */
  function checkGift(el) {
    if (card) A.offer().then(function (o) {
      var n = el.querySelector("[data-gift]"), b = el.querySelector("[data-start]");
      if (!n || o.open || o.unknown) return;
      n.textContent = "Sorry, all the free years have been taken. You can still join free as a Member."; n.classList.add("over");
      if (b && mode === "join") { b.textContent = "Join free"; el.querySelector("h2").textContent = "Join Bookstream"; }
    });
  }
  function busy(p, b) { b.disabled = true; err(""); return p.catch(function (x) { err(x.message); }).then(function () { b.disabled = false; }); }
  function top() { window.scrollTo(0, 0); }
  var EMAIL = '<label>Email <input type="email" name="email" required autocomplete="AC" autocapitalize="off" spellcheck="false" maxlength="254"></label>';
  function drawJoin(el) {
    if (A.sent()) { drawSent(el); return; }
    if (el.querySelector("form")) return;   /* keep a half-typed email */
    if (A.linkError || (thanks && !el.dataset.seen)) mode = "signin";
    el.dataset.seen = "1";
    var why = thanks ? "Thank you! Sign in to open your Sponsor membership." : upgrade && mode === "signin" ? "Sign in first. Then you become a Sponsor." : WHY[params.get("why")], join = mode === "join", was = A.lastEmail();
    var levels = join && !card;
    el.innerHTML = (levels ? "" : giftNote()) + "<h2>" + (join ? (card ? "Start your free year" : level === "sponsor" && !asks ? "Become a Sponsor" : "Join Bookstream") : mode === "forgot" ? "Forgot your password?" : "Sign in") + "</h2>" +
      (why ? '<p class="note">' + esc(why) + "</p>" : "") +
      (mode === "forgot" ? "<p>We’ll email you a button to choose a new one.</p>" : !levels || asks || why ? "" : level === "sponsor"
        ? "<p>Every $0.99 book free, and unlimited gifts. $50 a year, $5 a month, or $40 a year in bitcoin.</p>"
        : "<p>Free. Keep your library, notes and quotes, and your place on every device.</p>") +
      '<form class="acct-form">' + (levels && asks ? levelPicks() : "") + EMAIL.replace("AC", join ? "email" : "username") +
      (mode === "forgot" ? "" : '<label>Password <input type="password" name="password" required maxlength="72" ' + (join ? 'minlength="8" autocomplete="new-password" placeholder="At least 8 characters"' : 'autocomplete="current-password"') + "></label>") +
      (levels ? COUPON : "") +
      '<button class="btn primary" type="submit" data-start>' + (join ? (card ? "Start my free year" : "Join free") : mode === "forgot" ? "Email me" : "Sign in") + "</button></form>" +
      (join ? '<p class="note">By joining you agree to the <a href="/terms/" target="_blank" rel="noopener">terms</a> and <a href="/privacy/" target="_blank" rel="noopener">privacy page</a>.</p>' : "") +
      (mode === "signin" ? '<p class="note"><button class="link" type="button" data-mode="forgot">Forgot password?</button></p>' : "") +
      '<p class="note">' + (join ? (card ? 'Already have a Bookstream account? <button class="link" type="button" data-mode="signin">Sign in to add this gift</button>' : 'Already have an account? <button class="link" type="button" data-mode="signin">Sign in</button>') : 'New here? <button class="link" type="button" data-mode="join">' + (card ? "Start your free year" : "Join free") + "</button>") + "</p>";
    checkGift(el);
    var form = el.querySelector("form");
    if (levels) wireLevel(form);
    function chose() { if (levels) choose(form.elements.level ? form.elements.level.value : level, form.elements.coupon.disabled ? "" : form.elements.coupon.value); }
    if (was) form.email.value = was;
    if (A.linkError) {
      err("That button was already used, or is too old. " + (card ? "Sign in and your free year starts." : "Sign in to carry on."));
      A.linkError = false;
    }
    el.querySelectorAll("[data-mode]").forEach(function (b) {
      b.addEventListener("click", function () { chose(); mode = b.dataset.mode; A.lastEmail(form.email.value.trim()); el.innerHTML = ""; err(""); drawJoin(el); });
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var email = form.email.value.trim(), pw = form.password && form.password.value, b = form.querySelector("button[type=submit]");
      chose();
      busy((mode === "forgot" ? A.forgot(email) : join ? A.join(email, pw) : A.signIn(email, pw)).then(function () { if (A.sent()) { drawAll(); top(); } }), b);
    });
  }
  /* "Check your email": nothing to type. The address is shown plainly: a typo is the usual reason no email arrives. */
  function drawSent(el) {
    if (el.querySelector("#me-sent")) return;
    var v = A.sent();
    el.innerHTML = '<div id="me-sent">' + giftNote() + "<h2>Check your email</h2>" +
      "<p>" + (v.how === "forgot" ? "If <strong>" + esc(v.email) + "</strong> has an account, we’ve sent it an email. Press the button in it to choose a new password." :
        "We sent an email to <strong>" + esc(v.email) + "</strong>. Press the button in it" + (upgrade ? ", then" : "") + " " + (card ? "and your free year starts." : typed ? "and your coupon is used." : upgrade ? "choose how to pay, and you’re a Sponsor." : "and you’re in.")) + "</p>" +
      '<p class="note">Nothing after a minute? Look in your spam folder, or <button class="link" type="button" id="again">send it again</button>.</p>' +
      '<p class="note">Wrong address? <button class="link" type="button" id="redo">Change it</button></p><p class="note" id="again-ok" role="status"></p></div>';
    checkGift(el);
    el.querySelector("#redo").addEventListener("click", function () { A.lastEmail(v.email); A.sent(null); el.innerHTML = ""; err(""); drawAll(); });
    var again = el.querySelector("#again"), ok = el.querySelector("#again-ok");
    again.addEventListener("click", function () { ok.textContent = ""; busy(A.resend().then(function () { ok.textContent = "Sent again. Use the newest one."; }), again); });
  }
  /* The email's button opens its own tab. This one then points there, instead of still asking for the email to be opened. */
  window.addEventListener("storage", function () {
    var el = document.getElementById("me-sent");
    if (!el || !A.signedIn()) return;
    el.innerHTML = "<h2>You’re in</h2><p>Carry on in the tab that the email opened. You can close this one.</p>" +
      '<p><button class="btn" type="button" id="here">Carry on here instead</button></p>';
    err("");
    el.querySelector("#here").addEventListener("click", function () { location.reload(); });
  });
  /* A password form: "reset" after Forgot password, or to add or change one. */
  function passwordForm(el, how) {
    el.innerHTML = '<form class="acct-form" id="newpass">' + (how ? "<h2>Choose a new password</h2>" : "") +
      '<input type="email" name="email" value="' + esc(A.email() || "") + '" autocomplete="username" hidden>' +
      '<label>New password <input type="password" name="password" required minlength="8" maxlength="72" autocomplete="new-password" placeholder="At least 8 characters"></label>' +
      '<button class="btn primary" type="submit">Save password</button></form>';
    var f = el.querySelector("form");
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var b = f.querySelector("button"); b.disabled = true; err("");
      A.setPassword(f.password.value).then(function () {
        if (state.member) state.member.has_password = true;
        el.innerHTML = '<p class="note" role="status">Password saved.</p>';
        if (how) { reset = false; clean(); A.goOn(); }
      }).catch(function (x) { b.disabled = false; err(x.message); });
    });
  }
  /* What brought them here is done: a reload shouldn't start it again. */
  function address() { var q = params.toString(); history.replaceState(null, "", location.pathname + (q ? "?" + q : "")); }
  function clean() { ["reset", "mode", "add", "card", "coupon", "via", "level", "plan"].forEach(function (k) { params.delete(k); }); address(); }
  /* "Have a coupon?": type one in to become a Sponsor. */
  var NOT = { closed: "All the free years have been taken.", used: "This account has already had its free year.", unknown: "That coupon isn’t right. Check it and try again." };
  function couponBox(c) {
    c.innerHTML = '<form class="coupon-form"><label>Have a coupon? <input name="code" required maxlength="24" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="Coupon"></label>' +
      '<button class="btn" type="submit">Use it</button></form>';
    var f = c.querySelector("form"), b = f.querySelector("button");
    function use(code) {
      b.disabled = true; err("");
      return A.redeem(code).then(function (r) {
        b.disabled = false;
        if (r.ok) return A.membership().then(function (x) { state.member = x; if (upgrade) state.gift = "on"; document.getElementById("me-member").innerHTML = ""; drawAll(); });
        err(NOT[r.reason] || "The coupon didn’t work. Please try again in a minute.");
      }).catch(function (x) { b.disabled = false; err(x.message); });
    }
    f.addEventListener("submit", function (e) { e.preventDefault(); use(f.code.value); });
  }
  /* A card, a gift or a coupon from /membership/ is used by itself. state.gift: "busy", "on", or why it didn't work. */
  function useGift() {
    auto = false;
    if (state.member.sponsor) { state.gift = "on"; return; }   /* the button pressed twice, or a Sponsor already */
    state.gift = "busy";
    (typed ? Promise.resolve(typed) : A.offer().then(function (o) {
      if (o.unknown) throw new Error("offline");
      return o.open ? o.code : null;
    })).then(function (c) { return c ? A.redeem(c) : { reason: "closed" }; }).then(function (r) {
      return A.membership().then(function (x) { state.member = x; state.gift = x.sponsor ? "on" : NOT[r.reason] || "Please try again in a minute."; });
    }).catch(function () { state.gift = "We couldn’t reach Bookstream just now. Reload this page to try again."; })
      .then(function () { drawAll(); top(); });
  }
  function drawAsk(el) {
    if (el.querySelector("#me-add")) return;
    el.innerHTML = giftNote() + "<h2>Add this gift?</h2><p>You’re signed in as <strong>" + esc(A.email() || "a Member") + "</strong>.</p>" +
      '<p><button class="btn primary" type="button" id="me-add">Add this gift to my account</button></p><p class="note"><button class="link" type="button" id="me-other">Use a different email</button></p>';
    el.querySelector("#me-add").addEventListener("click", function () { ask = false; drawAll(); });
    el.querySelector("#me-other").addEventListener("click", function () { ask = false; A.signOut().then(function () { location.reload(); }); });
  }
  function drawGift(el) {
    var on = state.gift === "on";
    if (state.gift === "busy") { el.innerHTML = '<p class="note" role="status">Starting your free year…</p>'; return; }
    el.innerHTML = on
      ? '<div role="status"><h2>Your ' + (state.member.sponsor_source === "coupon" ? "free year" : "Sponsor membership") + ' is on</h2><p>It’s on your account, <strong>' + esc(A.email() || "") + '</strong>. Every $0.99 book on Bookstream is free for you until <strong>' + esc(fmtDate(state.member.sponsor_until)) + "</strong>, and you can give as many as you like to friends.</p></div>" +
        '<p><a class="btn primary" href="/browse/">Start reading</a></p><p class="note"><button class="link" type="button" id="me-go">Go to my account</button></p>'
      : '<div role="status"><h2>The free year didn’t start</h2><p>' + esc(state.gift) + ' You’re a Bookstream Member, and that’s free.</p></div><p><button class="btn primary" type="button" id="me-go">Go to my account</button></p>';
    el.querySelector("#me-go").addEventListener("click", function () {
      state.gift = null; gifted = upgrade = false; clean(); drawAll(); top();
    });
  }
  /* Signed in and chose Sponsor: one screen to pay or type a coupon. */
  function drawUpgrade(el) {
    if (el.querySelector("#up-plans")) return;
    el.innerHTML = "<h2>" + (A.fromLink ? "You’re in. One step left" : "Become a Sponsor") + '</h2><div id="up-plans"></div><div id="up-coupon"></div><p class="note"><button class="link" type="button" id="me-go">Not now, go to my account</button></p>';
    var c = el.querySelector("#up-plans");
    A.offer().then(function (o) { if (!o.paid && c.isConnected) c.innerHTML = '<p>Every $0.99 book free, and unlimited gifts.</p><p class="note">Card and bitcoin payments are paused just now. A coupon still works.</p>'; });
    planBox(c); couponBox(el.querySelector("#up-coupon"));
    el.querySelector("#me-go").addEventListener("click", function () { upgrade = false; clean(); drawAll(); top(); });
  }
  /* ---------- paid Sponsor plans ---------- */
  var PORTAL = "https://billing.stripe.com/p/login/eVq00k8544Aq4jD5Ldebu00";
  var PLANS = { year: "$50 a year", month: "$5 a month", bitcoin: "$40 a year in bitcoin" };
  function planBox(c, more) {
    A.offer().then(function (o) {
      if (!o.paid || !c.isConnected) return;
      var L = window.BookstreamLightning;
      c.innerHTML = '<div class="join-sponsor"><p><strong>' + (more ? "Stay a Sponsor." : upgrade ? "Sponsor." : "Become a Sponsor.") + "</strong> Every $0.99 book, and as many gifts as you like." + (more ? " New time is added to what you have left." : "") + "</p>" +
        '<p class="actions">' + Object.keys(PLANS).map(function (k) {
          return '<button class="btn' + (k === (chosen || "year") ? " primary" : "") + '" type="button" data-plan="' + k + '"' + (k === "bitcoin" ? " hidden" : "") + ">" + PLANS[k] + "</button>";
        }).join("") + "</p>" +
        '<p class="note">Card plans renew by themselves, $50 every year or $5 every month plus any sales tax, until you cancel. Cancel any time on this page and you stay a Sponsor to the end of the time you paid for. ' +
        "Bitcoin is one payment for one year, over Lightning, and doesn’t renew. Full refund within 14 days: see the <a href=\"/terms/#plans\">terms</a>.</p></div>";
      if (L) L.on.then(function (y) { var b = c.querySelector("[data-plan=bitcoin]"); if (b) b.hidden = !y; });
      c.querySelectorAll("[data-plan]").forEach(function (b) {
        b.addEventListener("click", function () {
          var k = b.dataset.plan; err(""); b.disabled = true;
          (k === "bitcoin" ? A.sponsorBody(k).then(function (body) { b.disabled = false; L.open("/api/sponsor", body, paidUp); })
            : A.sponsorCheckout(k).then(function (url) { location.href = url; })).catch(function (x) { b.disabled = false; err(x.message); });
        });
      });
    });
  }
  /* Just paid: the level changes as soon as Stripe or Strike has told us, usually within seconds. */
  function paidUp() {
    var tries = 0, was = state.member && state.member.sponsor_until, el = document.getElementById("me-member");
    thanks = false;
    try { history.replaceState(null, "", "/account/"); } catch (e) {}
    el.innerHTML = '<p role="status" data-paying><strong>Thank you!</strong> Opening your Sponsor membership…</p>';
    (function look() {
      A.membership().then(function (m) {
        if (m && m.sponsor && (m.plan || m.sponsor_until !== was || m.sponsor_source === "bitcoin")) {
          state.member = m; el.innerHTML = ""; drawAll();
          return A.restorePurchases();
        }
        throw 0;
      }).catch(function () {
        if (++tries < 20) return setTimeout(look, 2000);
        el.innerHTML = '<p role="status"><strong>Thank you!</strong> Your payment is taking longer than usual to arrive. Reload this page in a few minutes. Still a Member then? Email <a href="mailto:cs@coworkers.global">cs@coworkers.global</a>.</p>';
      });
    })();
  }
  /* The card plan's lines in the membership list: when it renews or ends, and where to change it. */
  function planLines(p) {
    var late = p.status === "past_due" || p.status === "unpaid", price = p.plan === "year" ? "$50 a year" : "$5 a month";
    return "<dt>Your plan</dt><dd>" + price + " by card, plus any sales tax</dd>" +
      (late ? '<dt>Payment</dt><dd class="err">Your last card payment didn’t go through. Update your card to stay a Sponsor.</dd>'
        : "<dt>" + (p.ends ? "Ends" : "Renews") + "</dt><dd>" + esc(fmtDate(p.date)) + (p.ends ? ". You won’t be charged again." : "") + "</dd>") +
      '<dt>Change it</dt><dd><a href="' + PORTAL + "?prefilled_email=" + encodeURIComponent(p.email) + '" target="_blank" rel="noopener">Cancel, change your card or see receipts ›</a><br>' +
      '<span class="note">Opens Stripe, under the name of our company, Coworkers.Global. It emails a sign-in link to ' + esc(p.email) + ".</span></dd>";
  }
  function drawMember() {
    var el = document.getElementById("me-member");
    if (!el) return;
    if (!A.signedIn()) { drawJoin(el); return; }
    A.sent(null);
    if (state.gift) { drawGift(el); return; }
    var m = state.member;
    if (!m) { el.innerHTML = '<p class="note">Checking your membership…</p>'; return; }
    if (m.error) { el.innerHTML = '<p class="err">Couldn’t load your membership: ' + esc(m.error) + "</p>"; return; }
    if (el.querySelector("form:not(.coupon-form), [data-paying]")) return;   /* keep a half-typed password, or the wait for a payment */
    if (reset) { passwordForm(el, "reset"); return; }
    if (ask && !m.sponsor) { drawAsk(el); return; }
    if (auto) { useGift(); drawGift(el); return; }
    if (thanks) { paidUp(); return; }
    if (upgrade && !m.sponsor) { drawUpgrade(el); return; }
    var until = m.sponsor_until ? new Date(m.sponsor_until) : null, now = new Date(), since = m.created_at ? "<dt>Member since</dt><dd>" + esc(fmtDate(m.created_at)) + "</dd>" : "";
    var table = '<p><a href="/membership/">What each level includes ›</a></p><p><button class="link" type="button" id="chpass">' + (m.has_password ? "Change password" : "Add a password") + '</button></p><div id="chbox"></div>';
    if (m.sponsor) {
      var left = Math.ceil((until - now) / 86400000);
      el.innerHTML = '<p><span class="me-badge sponsor">Sponsor</span> Every $0.99 book is yours to read and download, and you can give them away free.</p>' +
        '<dl class="me-dl">' + (m.plan ? planLines(m.plan) : "<dt>Sponsor until</dt><dd>" + esc(fmtDate(until)) + " (" + plural(left, "day") + " left)</dd>") +
        (m.plan && !m.plan.ends ? "" : "<dt>After that</dt><dd>You’re a Member again" + (m.plan ? "" : ". There is no card on file, so nothing is charged") + ". Books you downloaded and gifts you gave keep working. Other $0.99 books lock again.</dd>") + since + "</dl>" + '<div id="plans"></div>' +
        '<p class="note">To give a book, open its page and tap <strong>Give as a gift</strong>. <a href="/browse/">Find one ›</a></p>' + table;
      if (left <= 30 && (!m.plan || m.plan.ends)) planBox(document.getElementById("plans"), true);
    } else {
      el.innerHTML = '<p><span class="me-badge member">Member</span></p>' +
        (until ? '<p class="note">Your Sponsor time ended on ' + esc(fmtDate(until)) + ". Books you bought or downloaded, and gifts you gave, keep working.</p>" : "") +
        '<div id="plans"></div><div id="coupon"></div><dl class="me-dl">' + (m.plan ? planLines(m.plan) : "") + since + "</dl>" + table;
      if (!m.plan || m.plan.ends) planBox(document.getElementById("plans"));
      couponBox(document.getElementById("coupon"));
    }
    document.getElementById("chpass").addEventListener("click", function () { passwordForm(document.getElementById("chbox")); });
  }

  /* ---------- notes ---------- */
  function notesList() {
    var L = localData(), by = {};
    function add(slug, items, extra) {
      var b = by[slug] || (by[slug] = { slug: slug, items: [], share: null, keys: {} });
      (items || []).forEach(function (n) { var k = n.at + "|" + n.text; if (!b.keys[k]) { b.keys[k] = 1; b.items.push(n); } });
      if (extra && extra.share_id) b.share = extra.share_id;
    }
    Object.keys(L.notes).forEach(function (s) { add(s, L.notes[s]); });
    state.serverNotes.forEach(function (r) { add(r.book_slug, r.items, r); });
    return Object.keys(by).map(function (k) { return by[k]; }).filter(function (b) { return b.items.length; })
      .sort(function (a, b) { return Math.max.apply(null, b.items.map(function (n) { return n.t || 0; })) - Math.max.apply(null, a.items.map(function (n) { return n.t || 0; })); });
  }
  function noteHref(slug, m, at) {
    var c = /^c(\d+)-/.exec(at || ""), ch = m && m.chapters && c ? m.chapters[+c[1] - 1] : null;
    return "/" + slug + "/" + (ch ? ch.file : "") + "#" + at;
  }
  function drawNotes() {
    var el = document.getElementById("me-notes"), all = notesList();
    if (!el) return;
    if (!all.length) { el.innerHTML = '<p class="note">While you read, tap a paragraph, then <strong>Share › Note</strong>. Your notes gather here, book by book.</p>'; return; }
    el.innerHTML = all.map(function (b) {
      var c = (cat && cat[to(b.slug)]) || {};
      return '<details class="me-nb" data-slug="' + esc(b.slug) + '"><summary><strong>' + esc(c.t || b.slug) + "</strong> · " + plural(b.items.length, "note") +
        (b.share ? ' · <span class="me-badge member">Shared</span>' : "") + "</summary><ul>" +
        b.items.slice().sort(function (x, y) { return (y.t || 0) - (x.t || 0); }).map(function (n) {
          return '<li><span class="me-q">“' + esc(n.quote || "") + '…”</span><p>' + esc(n.text) + '</p><a data-at="' + esc(n.at) + '" href="/' + esc(b.slug) + '/#' + esc(n.at) + '">Open in the book ›</a>' +
            (n.t ? ' <span class="note">' + esc(ago(n.t)) + "</span>" : "") + "</li>";
        }).join("") + "</ul>" +
        (b.share ? '<p class="note">Shared link: <a href="/' + esc(b.slug) + "/?notes=" + esc(b.share) + '">' + esc(location.host + "/" + b.slug + "/?notes=…") + '</a> <button class="link" data-unshare>Stop sharing</button></p>' : "") +
        "</details>";
    }).join("") + '<p class="note">Edit, export or share notes from ⚙ › My notes inside each book.' + (A.signedIn() ? " Backed up to your account." : " On this device only.") + "</p>";
    el.querySelectorAll(".me-nb").forEach(function (d) {
      d.addEventListener("toggle", function () {
        if (!d.open) return;
        manifest(d.dataset.slug).then(function (m) { d.querySelectorAll("[data-at]").forEach(function (a) { a.href = noteHref(d.dataset.slug, m, a.dataset.at); }); });
      });
      var u = d.querySelector("[data-unshare]");
      if (u) u.addEventListener("click", function () {
        A.rest("rpc/unshare_notes", { method: "POST", body: { p_book_slug: d.dataset.slug } }).then(function () {
          state.serverNotes.forEach(function (r) { if (r.book_slug === d.dataset.slug) r.share_id = null; }); drawNotes();
        }).catch(function (x) { err(x.message); });
      });
    });
  }

  /* ---------- quotes ---------- */
  function drawQuotes() {
    var el = document.getElementById("me-quotes");
    if (!el) return;
    if (!A.signedIn()) { el.innerHTML = '<p class="note">Save any passage with <strong>Share › Save to my quotes</strong>. Quotes need a free account, so they follow you to every device.</p>'; return; }
    if (!state.quotes) { el.innerHTML = '<p class="note">Loading…</p>'; return; }
    if (!state.quotes.length) { el.innerHTML = '<p class="note">No quotes yet. While you read, tap <strong>Share</strong>, then <strong>Save to my quotes</strong>.</p>'; return; }
    el.innerHTML = state.quotes.slice(0, 3).map(function (q) {
      return '<figure class="q"><blockquote>' + esc(q.quote.length > 280 ? q.quote.slice(0, 277) + "…" : q.quote) + "</blockquote><figcaption>" + esc(q.author || "") +
        (q.book_title ? " · <cite>" + esc(q.book_title) + "</cite>" : "") + (q.url ? ' · <a href="' + esc(q.url) + '">Open ›</a>' : "") + "</figcaption></figure>";
    }).join("") + '<p><a class="btn" href="/quotes/">All ' + plural(state.quotes.length, "quote") + ": search and export</a></p>";
  }

  /* ---------- shares ---------- */
  function drawShares() {
    var el = document.getElementById("me-shares");
    if (!el) return;
    var log = A.shares(), shared = notesList().filter(function (b) { return b.share; });
    if (!log.length && !shared.length) {
      el.innerHTML = '<p class="note">Lines, quotes and pictures you share from a book are listed here, so you can find them again. The list stays on this device.</p>';
      return;
    }
    el.innerHTML = (log.length ? '<ul class="me-shares">' + log.slice(0, 10).map(function (x) {
      return "<li>" + (x.quote ? '<span class="me-q">“' + esc(x.quote.length > 140 ? x.quote.slice(0, 137) + "…" : x.quote.replace(/^“|”$/g, "")) + '”</span>' : "") +
        '<span class="note">' + esc(x.title || x.slug) + " · " + esc(x.how) + " · " + esc(ago(x.t)) + '</span> <a href="' + esc(x.url) + '">Open ›</a></li>';
    }).join("") + "</ul>" + (log.length > 10 ? '<p class="note">Showing the latest 10 of ' + log.length + ".</p>" : "") : "") +
      (shared.length ? "<p>Notes you share by link: " + shared.map(function (b) { var c = (cat && cat[to(b.slug)]) || {}; return '<a href="/' + esc(b.slug) + "/?notes=" + esc(b.share) + '">' + esc(c.t || b.slug) + "</a>"; }).join(", ") + ".</p>" : "") +
      (log.length ? '<p><button class="link" id="clear-shares">Clear this list</button> <span class="note">(on this device only)</span></p>' : "");
    var c = document.getElementById("clear-shares");
    if (c) c.addEventListener("click", function () { A.clearShares(); drawShares(); drawHead(); });
  }

  /* ---------- devices and sync ---------- */
  function drawDevices() {
    var el = document.getElementById("me-dev");
    if (!el) return;
    var me = A.device(), S = window.LiberSync, st = S && S.state(), doc = state.syncDoc || (S && S.doc && S.doc());
    var rows = [], ids = {};
    rows.push({ name: me.name, note: "This device", t: Date.now(), me: true });
    if (state.devices) state.devices.forEach(function (d) {
      if (d.device_id === me.id) return;
      ids[d.name] = 1; rows.push({ name: d.name, note: "Signed in", t: Date.parse(d.last_seen) });
    });
    if (doc && doc.devices) Object.keys(doc.devices).forEach(function (id) {
      var d = doc.devices[id];
      if (st && id === st.devId) return;
      var n = d.name + (d.browser ? " · " + d.browser : "");
      rows.push({ name: n, note: "Synced", t: d.seen || 0 });
    });
    var sync = !S ? '<p class="note">Sync isn’t available in this browser.</p>' :
      st ? '<p><span class="me-dot ok" aria-hidden="true"></span><strong>Sync is on.</strong> ' +
          (st.error ? '<span class="err">' + esc(st.error) + "</span>" : st.last ? "Last synced " + esc(ago(st.last)) + "." : "Syncing…") +
          ' Your place, shelf and theme follow you between paired devices, encrypted on each device.</p>' +
          '<p><button class="btn small" id="sync-now" type="button">Sync now</button> <a class="btn small" href="/shelf/#sync">Add a device</a></p>' :
        '<p><span class="me-dot" aria-hidden="true"></span><strong>Sync is off.</strong> Pair your phone and computer with a code to pick up where you left off. No account needed.</p>' +
          '<p><a class="btn small" href="/shelf/#sync">Set up sync</a></p>';
    el.innerHTML = '<ul class="me-devs">' + rows.map(function (r) {
      return "<li><strong>" + esc(r.name) + '</strong> <span class="note">' + esc(r.note) + (r.me ? "" : " · " + esc(ago(r.t))) + "</span></li>";
    }).join("") + "</ul>" + sync +
      (A.signedIn() ? '<p class="note">Signed in, your book lists, notes and quotes follow your account to any device.</p>' : "");
    var b = document.getElementById("sync-now");
    if (b) b.addEventListener("click", function () { b.disabled = true; S.sync().then(function () { b.disabled = false; drawDevices(); }); });
  }

  /* ---------- bookplate ---------- */
  function drawPlate() {
    var el = document.getElementById("me-plate");
    if (!el || el.querySelector("form")) return;
    var b = load("liber:bookplate", {}) || {};
    el.innerHTML = '<p>Type a name and your books open with <em>From the Library of</em> and that name on the title page. We never show your email there. It stays on this device and never goes into a book file or a share.</p>' +
      '<form class="acct-form" id="plate"><label>Name on your bookplate <input name="name" maxlength="60" autocomplete="name" value="' + esc(b.name || "") + '" placeholder="Your name"></label>' +
      '<label class="me-check"><input type="checkbox" name="off"' + (b.off ? " checked" : "") + "> Hide the bookplate</label>" +
      '<button class="btn" type="submit">Save</button> <span class="note" id="plate-ok" role="status"></span></form>';
    el.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target, v = load("liber:bookplate", {}) || {};
      v.name = f.name.value.trim(); v.off = f.off.checked; save("liber:bookplate", v);
      document.getElementById("plate-ok").textContent = "Saved"; drawHead();
    });
  }

  /* ---------- my data ---------- */
  function drawData() {
    var el = document.getElementById("me-data");
    if (!el) return;
    el.innerHTML = '<p>Your reading is yours. Download all of it, any time.' + (A.signedIn() ? " Delete your account, with its library, notes, bookmarks and quotes, any time. Records of purchases and gifts stay: <a href=\"/privacy/#your-data\">what we keep</a>." : "") + "</p>" +
      '<p class="me-row"><button class="btn small" id="export" type="button">Download my data (JSON)</button>' +
      (A.signedIn() ? '<button class="btn small" id="out" type="button">Sign out</button><button class="btn small" id="del" type="button">Delete my account</button>' : "") + "</p>";
    document.getElementById("export").addEventListener("click", function () {
      var L = localData(), d = books();
      download("my-bookstream-data.json", "application/json", JSON.stringify({
        exported: new Date().toISOString(), account: A.signedIn() ? { email: A.email(), membership: state.member } : null,
        books: { reading: d.reading, want_to_read: d.want, read: d.read }, notes: notesList().map(function (b) { return { book: b.slug, items: b.items, shared: !!b.share }; }),
        bookmarks: L.bookmarks, quotes: state.quotes || [], shares: A.shares(), reading_days: A.days(), bookplate: load("liber:bookplate", null), places: L.places
      }, null, 2) + "\n");
    });
    var out = document.getElementById("out"), del = document.getElementById("del");
    if (out) out.addEventListener("click", function () { A.signOut().then(render); });
    if (del) del.addEventListener("click", function () {
      if (!window.confirm("Delete your account, quotes, book lists and backed-up notes and bookmarks? A Sponsor year ends with the account. Records of purchases and gifts stay.")) return;
      A.deleteAccount().then(render).catch(function (x) { err(x.message); });
    });
  }
  function err(m) { var e = document.getElementById("err"); if (e) e.textContent = m; }
  window.bookstreamAccountPage = render;

  /* ---------- My quotes ---------- */
  var all = [];
  function quotesView() {
    if (!A.signedIn()) {
      qbox.innerHTML = '<p>Save any passage with <strong>Share › Save to my quotes</strong> while you read. ' +
        '<a href="/account/?then=/quotes/">Join free or sign in</a> to see your quotes here.</p>';
      return;
    }
    qbox.innerHTML = '<div class="q-tools"><input type="search" id="qs" placeholder="Search my quotes" aria-label="Search my quotes">' +
      '<select id="qb" aria-label="Book"><option value="">All books</option></select>' +
      '<button class="btn" id="md">Export Markdown</button><button class="btn" id="csv">Export CSV</button></div><div id="ql"><p>Loading…</p></div>';
    A.rest("quotes?select=*&order=created_at.desc").then(function (rows) {
      all = rows || [];
      var books = {};
      all.forEach(function (q) { books[q.book_slug || q.book_id] = q.book_title || q.book_slug; });
      document.getElementById("qb").innerHTML += Object.keys(books).sort(function (a, b) { return books[a] < books[b] ? -1 : 1; })
        .map(function (k) { return '<option value="' + esc(k) + '">' + esc(books[k]) + "</option>"; }).join("");
      draw();
    }).catch(function (x) { document.getElementById("ql").innerHTML = '<p class="err">Couldn’t load your quotes: ' + esc(x.message) + "</p>"; });
    document.getElementById("qs").addEventListener("input", draw);
    document.getElementById("qb").addEventListener("change", draw);
    document.getElementById("md").addEventListener("click", function () { download("my-quotes.md", "text/markdown", shown().map(function (q) {
      return "> " + q.quote.replace(/\n/g, "\n> ") + "\n\n— " + (q.author || "") + ", *" + (q.book_title || "") + "*" + (q.url ? " · " + q.url : "") + (q.note ? "\n\n" + q.note : "");
    }).join("\n\n---\n\n") + "\n"); });
    document.getElementById("csv").addEventListener("click", function () {
      var c = function (s) { return '"' + String(s == null ? "" : s).replace(/"/g, '""') + '"'; };
      download("my-quotes.csv", "text/csv", "quote,book,author,link,note,saved\n" + shown().map(function (q) {
        return [q.quote, q.book_title, q.author, q.url, q.note, q.created_at].map(c).join(",");
      }).join("\n") + "\n");
    });
  }
  function shown() {
    var s = (document.getElementById("qs").value || "").toLowerCase(), b = document.getElementById("qb").value;
    return all.filter(function (q) {
      return (!b || (q.book_slug || q.book_id) === b) && (!s || (q.quote + " " + (q.note || "") + " " + (q.book_title || "") + " " + (q.author || "")).toLowerCase().indexOf(s) >= 0);
    });
  }
  function draw() {
    var list = shown(), el = document.getElementById("ql");
    if (!all.length) { el.innerHTML = "<p>No quotes yet. While you read, tap <strong>Share</strong>, then <strong>Save to my quotes</strong>.</p>"; return; }
    el.innerHTML = list.length ? list.map(function (q) {
      return '<figure class="q" data-id="' + esc(q.id) + '"><blockquote>' + esc(q.quote) + "</blockquote><figcaption>" + esc(q.author || "") +
        (q.book_title ? " · <cite>" + esc(q.book_title) + "</cite>" : "") + " · " + esc(fmtDate(q.created_at)) + "</figcaption>" +
        (q.note ? '<p class="q-note">' + esc(q.note) + "</p>" : "") +
        '<p class="q-act">' + (q.url ? '<a href="' + esc(q.url) + '">Open in the book ›</a> ' : "") +
        '<button class="link" data-note>Note</button> <button class="link" data-del>Delete</button></p></figure>';
    }).join("") : "<p>Nothing matches.</p>";
    el.querySelectorAll("[data-del]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.closest(".q").dataset.id;
        A.rest("quotes?id=eq." + id, { method: "DELETE" }).then(function () { all = all.filter(function (q) { return q.id !== id; }); draw(); });
      });
    });
    el.querySelectorAll("[data-note]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.closest(".q").dataset.id, q = all.filter(function (x) { return x.id === id; })[0];
        var t = window.prompt("Your note on this quote", q.note || "");
        if (t === null) return;
        A.rest("quotes?id=eq." + id, { method: "PATCH", body: { note: t.slice(0, 4000) || null } }).then(function () { q.note = t || null; draw(); });
      });
    });
  }
  function download(name, type, text) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }
  render();
})();
