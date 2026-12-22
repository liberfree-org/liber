  /* ---------- journey books (a journal kept day by day, with journey/route.json) ----------
     A Text tab that picks the journal keeper (all, Lewis, Clark…), a map that follows the camps, the day's pictures, and a calendar. */
  var journey = null, journeyCal = null;   /* journeyCal: the route, kept only for the Calendar, on a chapter with no days */
  var journeySites = null;   /* settles once the sites and campgrounds are in, or have failed */
  function loadJourney() {
    if (!section.querySelector("section.day[id^='d']")) {
      if (!facingBook()) return Promise.resolve(null);
      return fetch("journey/route.json").then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j && j.all && j.all.length) journeyCal = j; return null; }).catch(function () { return null; });
    }
    return ask("journey/route.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.days) return null;
      journey = j;
      journeyPlates();
      /* A book may add sites to visit today (journey/sites.json): the map then offers a "Today" view. */
      if (!j.sites) return j;
      /* Only the map needs these, so the tabs and the facing page do not wait for them. */
      journeySites = fetch("journey/" + j.sites).then(function (r) { return r.ok ? r.json() : null; }).then(function (t) {
        if (t && t.sites) journey.today = t;
        /* …and the nearest campground today to each camp (journey/campgrounds.json), shown on the same view. */
        if (!t || !j.campgrounds) return j;
        return fetch("journey/" + j.campgrounds).then(function (r) { return r.ok ? r.json() : null; }).then(function (c) {
          if (c && c.campgrounds) journey.campgrounds = c;
          return j;
        });
      }).catch(function () { return j; });
      return j;
    }).catch(function () { return null; });
  }
  function journeyToday(now) {
    var t = journey.today, c = journey.campgrounds;
    if (!t) return null;
    var dayHref = function (date) { var day = journeyDay(date); return day && day.h ? "ch-" + ("00" + day.ch).slice(-3) + ".html#" + day.h : null; };
    return { ai: t.ai, bookLabel: t.bookLabel, basemaps: t.basemaps, sites: t.sites.map(function (x) {
      var o = {}, href = dayHref(x.date);
      Object.keys(x).forEach(function (k) { o[k] = x[k]; });
      if (href) { o.href = href; o.when = niceDate(x.date); }
      return o;
    }), campgrounds: c ? { by: c.by, credit: c.credit, list: c.campgrounds.map(function (x) {
      /* Each campground lists the camps it is nearest to; the one for the page's own day is marked. */
      var o = {}, first = x.camps[0];
      Object.keys(x).forEach(function (k) { o[k] = x[k]; });
      o.camps = x.camps.map(function (k) { return { date: k.date, km: k.km, when: niceDate(k.date), href: dayHref(k.date) }; });
      o.now = !!(now && x.camps.some(function (k) { return k.date === now.date; }));
      if (o.now) { o.nowCamp = o.camps.filter(function (k) { return k.date === now.date; })[0]; o.nowFrom = now.camp; }
      o.first = first;
      return o;
    }) } : null };
  }
  /* Keepers with at least one entry in this chapter: a journal with nothing here is never offered (it would be a blank page).
     A reader's pick of such a keeper is kept for later chapters; here the text shows all journals. */
  function hereKeepers() {
    var here = {};
    section.querySelectorAll("article.entry[data-who]").forEach(function (a) { a.dataset.who.split("-and-").forEach(function (k) { here[k] = 1; }); });
    return keepers().filter(function (k) { return here[k]; });
  }
  function keepers() {
    var n = {};
    (journey.all || []).forEach(function (d) { (d.who || []).forEach(function (w) { w.toLowerCase().split(" and ").forEach(function (k) { k = k.trim(); if (k) n[k] = (n[k] || 0) + 1; }); }); });
    var first = ["lewis", "clark"];
    return Object.keys(n).filter(function (k) { return n[k] >= 10; }).sort(function (a, b) {
      var ia = first.indexOf(a), ib = first.indexOf(b);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib);
      return n[b] - n[a];
    });
  }
  function dayOf(b) { var s = b && b.closest && b.closest("section.day"); return s || section.querySelector("section.day"); }
  /* One journal keeper at a time: other keepers' entries, and days with none of theirs, step aside (never removed). */
  function setWho(k) {
    var anchor = dayOf(currentBlock());
    /* A day that starts on this page is the place to keep (the page's first block may be the day before's tail). */
    if (!scrollMode) Array.prototype.some.call(section.querySelectorAll("section.day"), function (d) {
      var h = d.querySelector("h2");
      if (d.style.display === "none" || !h || pageOf(h) !== page) return false;
      anchor = d; return true;
    });
    section.querySelectorAll("article.entry").forEach(function (a) {
      a.style.display = !k || (a.dataset.who || "").split("-and-").indexOf(k) >= 0 ? "" : "none";
    });
    var days = section.querySelectorAll("section.day"), to = null, passed = false;
    days.forEach(function (d) {
      var any = !k || Array.prototype.some.call(d.querySelectorAll("article.entry"), function (a) { return a.style.display !== "none"; });
      d.style.display = any ? "" : "none";
      if (d === anchor) passed = true;
      if (passed && any && !to) to = d;
    });
    layout();
    var h = to && to.querySelector("h2");
    if (h) goTo(h); else show(0);
  }
  function niceDate(d) { var M = "January February March April May June July August September October November December".split(" "); return +d.slice(8) + " " + M[+d.slice(5, 7) - 1] + " " + d.slice(0, 4); }
  function journeyDay(date) {
    if (!journey.byDate) { journey.byDate = {}; journey.days.forEach(function (d) { journey.byDate[d.date] = d; }); }
    return journey.byDate[date] || null;
  }
  /* The book's pictures, placed on the day they belong to: animals, woodcuts and other plates on their day,
     Bodmer plates and Clark's maps on the first day of their stretch in each chapter. */
  function journeyPlates() {
    var P = journey.pictures || {}, items = [], firstIn = {};
    journey.days.forEach(function (d) { if (d.h && !firstIn[d.ch]) firstIn[d.ch] = d; });
    function put(file, caption, credit, d) { if (d && d.h) items.push({ at: d.h, ch: d.ch, full: file, thumb: file, caption: caption, credit: credit, date: d.date }); }
    function ranged(x, caption, credit) {
      var seen = {};
      journey.days.forEach(function (d) { if (d.h && d.date >= x.from && d.date <= x.to && !seen[d.ch]) { seen[d.ch] = 1; put(x.file, caption, credit, d); } });
    }
    ((P.woodcuts || {}).woodcuts || []).forEach(function (a) { put(a.file, "“" + a.title + "”" + (a.note ? " " + a.note : ""), P.woodcuts.credit, journeyDay(a.date)); });
    ((P.animals || {}).animals || []).forEach(function (a) { put(a.file, a.title + (a.note ? ". " + a.note : ""), (P.animals.credit || "") + (a.plate ? ", plate " + a.plate : ""), journeyDay(a.date)); });
    (P.pictures || []).forEach(function (x) { ranged(x, x.title, (P.artist || "") + ", " + x.year + ", some thirty years after the Corps passed."); });
    ((P.maps || {}).maps || []).forEach(function (x) { ranged(x, "Clark’s map " + x.number + ": " + x.title, x.credit || "William Clark, " + (x.year || 1805) + ", from Thwaites’s Atlas (1905). Public domain."); });
    ((P.plates || {}).items || []).forEach(function (a) { put(a.file, a.title + (a.note ? ". " + a.note : ""), a.credit, journeyDay(a.date)); });
    /* Films: short silent clips, shown like a picture (the poster) and played where the picture would open. */
    ((P.films || {}).items || []).forEach(function (a) {
      var n = items.length; put(a.file, a.title + (a.note ? ". " + a.note : ""), a.credit, journeyDay(a.date));
      if (items.length > n) items[n].video = a.video;
    });
    /* On a shared day a film goes first, so it plays on its day's page (the Video page promises that). */
    items.sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : (b.video ? 1 : 0) - (a.video ? 1 : 0); });
    layerData.plates = { items: items, by: "", ai: false };
  }
  /* A places layer made from the camps, for the shared map code: named places are pins, the line follows the camps,
     and today's camp is the moving "you are here". */
  function journeyMapData(today) {
    var J = journey, byId = {}, places = [], items = [], trail = [], prev = null;
    J.places.forEach(function (p) { if (p.track !== "lewis-1806") byId[p.id] = { id: p.id, name: p.name, about: p.about, lat: p.lat, lon: p.lon, region: "", via: {} }; });
    Object.keys(byId).forEach(function (k) { places.push(byId[k]); });
    J.days.forEach(function (d) {
      if (today && d.date > today.date) return;
      var isToday = today && d.date === today.date;
      if (d.place && byId[d.place] && d.place !== prev && !isToday) {
        if (prev) byId[d.place].via[prev] = trail.slice();
        items.push({ at: d.h, kind: "scene", place: d.place }); prev = d.place; trail = [];
      } else trail.push(d.camp);
      if (isToday && !(d.place && byId[d.place] && d.place === prev)) {
        var now = { id: "lx-today", name: d.label || "Camp, " + niceDate(d.date).replace(/ \d{4}$/, ""), about: "Camp on " + d.date + (d.approx ? " (position approximate)" : "") + ".", lat: d.camp[1], lon: d.camp[0], region: "", approx: d.approx, via: {}, zoom: 8 };
        if (d.place && byId[d.place]) { now = byId[d.place]; now.zoom = 8; }
        else places.push(now);
        if (prev && now.id !== prev) now.via[prev] = trail.slice(0, -1);
        items.push({ at: d.h, kind: "scene", place: now.id });
      }
    });
    return { places: places, items: items, start: null, ai: true, author: "", today: journeyToday(today),
      view: { center: [-104, 44], zoom: 3.5, minZoom: 2, maxBounds: null, placeZoom: 7 }, basemap: { pmtiles: "/tiles/world.pmtiles" } };
  }
  function nowDate() {
    var d = dayOf(lastBlock());
    return d ? d.id.slice(1) : null;
  }
  var TAB_PANELS = {
    pictures: function (box, head, ds) {
      var list = nowFirst(chapterItems(ds[0]));
      box.innerHTML = head + (list.length ? '<div class="lx-tp-grid">' + list.map(function (x) {
        var pic = '<img loading="lazy" src="' + esc(x.it.thumb) + '" alt="' + esc(capOf(x.it)) + '">';
        return '<figure data-plate="' + x.i + '"' + (x.now ? ' class="lx-tp-now"' : "") + ">" + hereTag(x.now) + (x.it.video ? '<span class="lx-tp-film">' + pic + "</span>" : pic) +
          "<figcaption>" + esc(capOf(x.it)) + "</figcaption></figure>";
      }).join("") + "</div>" : '<p class="lx-tp-empty">No pictures in this chapter.</p>') +
        (layerInfo("plates") ? '<p class="lx-tp-foot"><a href="illustrations.html">All pictures in the book ›</a></p>' : "");
      var order = list.map(function (x) { return x.i; });
      box.querySelectorAll("figure[data-plate]").forEach(function (f) { f.addEventListener("click", function () { showPlate(f, order); }); });
    },
    notes: function (box, head, ds, o) {
      var list = [];
      ds.forEach(function (d, k) { if (d) chapterItems(d).forEach(function (x) { x.d = d; x.layer = o.t.layers[k]; list.push(x); }); });
      list.sort(function (a, b) { return a.p.compareDocumentPosition(b.p) & 2 ? 1 : a.p === b.p ? 0 : -1; });
      list = nowFirst(list);
      box.innerHTML = head + itemsHtml(list, function (x, n) {
        return '<button class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '" data-go="' + n + '">' + hereTag(x.now) +
          (x.it.quote ? '<span class="lx-tp-q">“' + esc(x.it.quote) + '”</span>' : "") + "<p>" + esc(x.it.text) + "</p>" +
          (x.d.ext || x.layer !== "notes" ? '<small style="color:var(--muted)">' + esc(noteKicker(x.layer, x.d)) + "</small> " : "") +
          '<span class="lx-tp-go">' + (x.now ? "On this page" : "Go to this passage") + " ›</span></button>";
      });
      hookGo(box, list);
    },
    money: function (box, head, ds) {
      var list = nowFirst(chapterItems(ds[0])), d = ds[0];
      box.innerHTML = head + itemsHtml(list, function (x, n) {
        return '<button class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '" data-m="' + x.i + '" data-n="' + n + '">' + hereTag(x.now) +
          '<span class="lx-tp-q">“' + esc(x.it.quote) + '”</span><p>' + esc(x.it.label.charAt(0).toUpperCase() + x.it.label.slice(1)) + ". In today’s money ›</p></button>";
      });
      box.querySelectorAll("[data-m]").forEach(function (b) { b.addEventListener("click", function () { var s = document.createElement("span"); s.dataset.money = b.dataset.m; showMoney(s); }); });
      void d;
    },
    people: function (box, head, ds) {
      var list = mentioned(ds[0]).map(function (x) { x.now = onPage(x.it.names || [x.it.name]); return x; });
      list = nowFirst(list);
      box.innerHTML = head + itemsHtml(list, function (x) {
        return '<div class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '">' + hereTag(x.now) + "<strong>" + esc(x.it.name) + "</strong><p>" + esc(x.it.about) + "</p></div>";
      }) + '<p class="lx-tp-foot"><a href="people.html">' + (nonFiction() ? "All people" : "All characters") + ' ›</a></p>';
    },
    wiki: function (box, head, ds, o) {
      /* The entries of every Glossary layer that is switched on, those on this page first. */
      var ids = (o.t && o.t.layers) || [], all = [];
      ds.forEach(function (d, k) { if (d && (!ids[k] || isOn(ids[k]))) all = all.concat(mentioned(d)); });
      var list = nowFirst(all.map(function (x) { x.now = onPage(x.it.names || [x.it.name]); return x; }));
      box.innerHTML = head + itemsHtml(list, function (x) {
        return '<div class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '">' + hereTag(x.now) + "<strong>" + esc(x.it.name) + "</strong><p>" + esc(x.it.about) + "</p>" +
          '<p class="lx-src">' + glossSource(x.it) + "</p></div>";
      });
    },
    timeline: function (box, head, ds) {
      var d = ds[0], so = (d.items || []).filter(function (it) { return it.ch <= chapterNo; });
      box.innerHTML = head.replace(/<h2>.*?<\/h2>/, nonFiction() ? "<h2>The timeline so far</h2>" : "<h2>The story so far</h2>") + (so.length ? so.map(function (it) {
        var here = it.ch === chapterNo, p = here && inChapter(it.at), now = p && onThisPage(p);
        return '<div class="lx-tp-item' + (here ? " lx-tp-now" : "") + '">' + (here ? '<span class="lx-tp-here">' + (now ? "On this page" : "This chapter") + "</span>" : "") +
          "<strong>" + esc(it.when || "") + (d.clock && typeof it.day === "number" && !/\bday\b/i.test(it.when || "") ? " · " + esc(d.clock.label || "Day") + " " + it.day + (d.clock.of ? " of " + d.clock.of : "") : "") + "</strong><p>" + esc(it.text) + "</p></div>";
      }).join("") : '<p class="lx-tp-empty">Nothing yet.</p>') + '<p class="lx-tp-foot"><a href="timeline.html">' + (nonFiction() ? "Whole timeline" : "Whole timeline (spoilers hidden)") + ' ›</a></p>';
      var cur = box.querySelectorAll(".lx-tp-now");
      if (cur.length) setTimeout(function () { cur[0].scrollIntoView({ block: "center" }); }, 30);
    },
    mynotes: function (box, head, ds) {
      var list = nowFirst(chapterItems(ds[0]));
      box.innerHTML = head + itemsHtml(list, function (x, n) {
        return '<button class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '" data-go="' + n + '">' + hereTag(x.now) +
          (x.it.quote ? '<span class="lx-tp-q">“' + esc(x.it.quote) + '”</span>' : "") + "<p>" + esc(x.it.text || "") + '</p><span class="lx-tp-go">Go to this passage ›</span></button>';
      });
      hookGo(box, list);
    },
    calendar: function (box, head, ds, o, ym) {
      /* A day's writers as letters. A book may name them in journey.writers ([{name, initial, full}]): that fixes the order and the letter. */
      var J = journey || journeyCal, ws = J.writers || [], rank = {}, ini = {};
      ws.forEach(function (w, i) { rank[w.name] = i; ini[w.name] = w.initial || w.name.charAt(0); });
      function whoLetters(list) {
        var seen = {}, names = [];
        (list || []).forEach(function (w) { w.split(" and ").forEach(function (n) { n = n.trim(); if (n && !seen[n]) { seen[n] = 1; names.push(n); } }); });
        names.sort(function (a, b) { return (a in rank ? rank[a] : 99) - (b in rank ? rank[b] : 99); });
        return names.map(function (n) { return '<i title="' + esc(n) + '">' + esc(ini[n] || n.charAt(0)) + "</i>"; }).join("");
      }
      var key = ws.length ? ws.filter(function (w) { return (J.all || []).some(function (d) { return (d.who || []).some(function (x) { return x === w.name; }); }); })
        .map(function (w) { return "<b>" + esc(w.initial) + "</b> " + esc(w.full || w.name); }).join(" · ") : "";
      /* One month at a time; ‹ › step through the months of the journey. Days on other pages open those pages. */
      var all = J.all || [], here = all.filter(function (d) { return d.ch === chapterNo; }), today = nowDate();
      if (!all.length) return;
      var months = [];
      all.forEach(function (d) { var m = d.date.slice(0, 7); if (months[months.length - 1] !== m) months.push(m); });
      ym = ym || (today && months.indexOf(today.slice(0, 7)) >= 0 ? today.slice(0, 7) : (here[0] || all[0]).date.slice(0, 7));
      var mi = months.indexOf(ym), days = all.filter(function (d) { return d.date.slice(0, 7) === ym; });
      var pics = {};
      (layerData.plates ? layerData.plates.items : []).forEach(function (it) { if (it.date) pics[it.date] = 1; });
      var first = new Date(ym + "-01T12:00:00Z"), lead = (first.getUTCDay() + 6) % 7, cells = [];
      var have = {}; days.forEach(function (d) { have[d.date] = d; });
      var last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
      for (var i = 0; i < lead; i++) cells.push("<span></span>");
      for (var n = 1; n <= last; n++) {
        var date = ym + "-" + ("0" + n).slice(-2), d = have[date];
        if (!d) { cells.push('<button class="lx-cal-d lx-cal-none" disabled><b>' + n + "</b><span></span></button>"); continue; }
        var who = whoLetters(d.who);
        var away = d.ch !== chapterNo;
        cells.push('<button class="lx-cal-d' + (d.date === today ? " lx-cal-now" : "") + (away ? " lx-cal-away" : "") + (d.h ? "" : " lx-cal-none") + '"' +
          (d.h ? ' data-h="' + esc(d.h) + '" data-ch="' + d.ch + '"' : " disabled") + (away && d.h ? ' title="On another page"' : "") + ">" +
          "<b>" + n + "</b>" + (pics[d.date] ? '<em role="img" aria-label="has pictures"></em>' : "") + "<span>" + who + "</span></button>");
      }
      var name = first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
      var nav = '<div class="lx-cal-bar"><button class="lx-cal-step" data-step="-1" aria-label="Previous month"' + (mi > 0 ? "" : " disabled") + ">‹</button>" +
        "<strong>" + esc(name) + "</strong>" +
        '<button class="lx-cal-step" data-step="1" aria-label="Next month"' + (mi < months.length - 1 ? "" : " disabled") + ">›</button></div>";
      box.innerHTML = head.replace(/<p class="lx-tp-sub">.*?<\/p>/, '<p class="lx-tp-sub">Tap a day to read it. Letters show who wrote that day.</p>' + (key ? '<p class="lx-tp-sub lx-cal-key">' + key + "</p>" : "")) + nav +
        '<div class="lx-cal"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>' + cells.join("") + "</div>" +
        '<p class="lx-tp-foot"><a href="journey/">Fly the whole journey ›</a></p>';
      box.querySelectorAll("[data-step]").forEach(function (b) { b.addEventListener("click", function () {
        var to = months[mi + +b.dataset.step]; if (to) TAB_PANELS.calendar(box, head, ds, o, to);
        var f = box.querySelector('[data-step="' + b.dataset.step + '"]'); if (f && !f.disabled) f.focus();
      }); });
      box.querySelectorAll("[data-h]").forEach(function (b) { b.addEventListener("click", function () {
        if (+b.dataset.ch === chapterNo) backTo(document.getElementById(b.dataset.h));
        else location.href = "ch-" + ("00" + b.dataset.ch).slice(-3) + ".html" + location.search + "#" + b.dataset.h;
      }); });
    },
    map: function (box, head, ds, o) {
      if (journey) return journeyMap(box, head);
      var d = ds[0], here = pagePlaces(), seen = {}, list = [];
      (d.items || []).forEach(function (it) {
        var p = inChapter(it.at);
        if (!p) return;
        (it.route || [it.place]).forEach(function (pid) {
          if (!pid || seen[pid]) return; seen[pid] = 1;
          var pl = placeById(pid); if (pl) list.push({ pl: pl, p: p, now: onThisPage(p) });
        });
      });
      list = nowFirst(list);
      box.innerHTML = head + '<div class="lx-tp-map"></div><p class="lx-tp-sub lx-tp-at"></p>' +
        itemsHtml(list, function (x, n) {
          return '<button class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '" data-fly="' + esc(x.pl.id) + '" data-n="' + n + '">' + hereTag(x.now) +
            "<strong>" + esc(x.pl.name) + (x.pl.region && x.pl.region !== x.pl.name ? ' <small style="font-weight:400;color:var(--muted)">' + esc(x.pl.region) + "</small>" : "") + "</strong>" +
            (x.pl.about ? "<p>" + esc(x.pl.about) + "</p>" : "") + "</button>";
        }) + '<p class="lx-tp-foot"><a href="places.html">All places ›</a></p>';
      mapOn(box.querySelector(".lx-tp-map"), false).then(function (m) {
        if (!m) return;
        if (!tabPanel) { m.destroy(); return; }
        tabMap = m;
        var now = m.sceneAt(here.at), cap = box.querySelector(".lx-tp-at");
        if (cap && now) cap.innerHTML = (nonFiction() ? "On the map: <strong>" : "The story is at <strong>") + esc(now.name) + "</strong>" + (now.region && now.region !== now.name ? ", " + esc(now.region) : "");
        m.update(here.prevAt, [], false).then(function () { setTimeout(function () { if (tabMap === m) m.update(here.at, here.ids); }, 250); });
      });
      box.querySelectorAll("[data-fly]").forEach(function (b) { b.addEventListener("click", function () { if (tabMap) { tabMap.fly(b.dataset.fly); box.scrollTop = 0; tabPanel.scrollTop = 0; } }); });
      void o;
    }
  };
  function journeyMap(box, head) {
    var date = nowDate(), today = journeyDay(date);
    var list = [], seen = {};
    journey.days.forEach(function (d) {
      if (d.ch !== chapterNo || !d.place || seen[d.place]) return;
      var p = journey.places.filter(function (x) { return x.id === d.place; })[0];
      if (p) { seen[d.place] = 1; list.push({ p: p, d: d, now: d.date === date }); }
    });
    box.innerHTML = head.replace(/<p class="lx-tp-sub">.*?<\/p>/, '<p class="lx-tp-sub">Map · <span class="lx-ai">camps placed by AI, approximate</span></p>') +
      '<div class="lx-tp-map"></div><p class="lx-tp-sub lx-tp-at">' + (today ? "Camp, " + esc(niceDate(date)) + ": <strong>" + esc(today.label || "on the river") + "</strong>" + (today.approx ? " (approximate)" : "") : "") + "</p>" +
      itemsHtml(list, function (x) {
        return '<button class="lx-tp-item' + (x.now ? " lx-tp-now" : "") + '" data-fly="' + esc(x.p.id) + '">' + hereTag(x.now) + "<strong>" + esc(x.p.name) +
          ' <small style="font-weight:400;color:var(--muted)">' + esc(niceDate(x.d.date)) + "</small></strong>" + (x.p.about ? "<p>" + esc(x.p.about) + "</p>" : "") + "</button>";
      }) + '<p class="lx-tp-foot"><a href="journey/">Fly the whole journey ›</a></p>';
    Promise.all([loadMapScript(), journeySites]).then(function (r) {
      var L = r[0], spot = box.querySelector(".lx-tp-map");
      if (!L || !tabPanel || !spot) return;
      var m = L.create(spot, { data: journeyMapData(today), compact: false });
      tabMap = m;
      m.update(today ? today.h : null, [], false);
    }).catch(function () {});
    box.querySelectorAll("[data-fly]").forEach(function (b) { b.addEventListener("click", function () { if (tabMap) { tabMap.fly(b.dataset.fly); tabPanel.scrollTop = 0; } }); });
  }
