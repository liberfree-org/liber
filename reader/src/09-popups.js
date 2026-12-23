  /* ---------- popups for notes, names and pictures ---------- */
  /* A notes popup is headed by its layer: "Note" for the book's own notes, the layer's title for any other
     notes-kind layer (Gatsby's "Analysis") or an extension. */
  function noteKicker(id, d) {
    if (d && d.ext) return d.title || "Extension";
    var l = id !== "notes" && layerInfo(id);
    return l && l.title || "Note";
  }
  function showNote(span) {
    var id = span.dataset.layer || "notes", d = layerData[id], it = d && d.items[+span.dataset.note];
    if (!it) return;
    span.classList.add("lx-active");
    sheet('<div class="lx-kicker">' + esc(noteKicker(id, d)) + (d.ai ? ' · <span class="lx-ai">AI-written</span>' : "") + "</div>" +
      (it.quote ? '<p class="lx-quote">“' + esc(it.quote) + '”</p>' : "") + "<p>" + esc(it.text) + "</p>", "lx-pop");
  }
  /* Money: 1813 pounds -> today's pounds, 1813 dollars, today's dollars. Two measures, because they differ hugely. */
  function money(n, sym, exact) {
    if (exact) return sym + Number(n.toFixed(2)).toLocaleString("en-GB", { maximumFractionDigits: 2 });
    var a = Math.abs(n), unit = "", v = n;
    if (a >= 1e9) { v = n / 1e9; unit = " billion"; } else if (a >= 1e6) { v = n / 1e6; unit = " million"; }
    var digits = Math.floor(Math.log10(Math.abs(v) || 1)) + 1, keep = Math.max(0, 2 - digits);
    var r = Number(v.toPrecision(2));
    if (!unit && r >= 1000) r = Math.round(r);
    return sym + (unit ? r.toFixed(keep).replace(/\.0$/, "") : r.toLocaleString("en-GB", { maximumFractionDigits: 2 })) + unit;
  }
  function showMoney(span) {
    var d = layerData.money, it = d && d.items[+span.dataset.money];
    if (!it) return;
    var R = d.rates, hi = it.gbp_high, per = it.yearly ? " a year" : "";
    function both(f, sym, exact) { return money(it.gbp * f, sym, exact) + (hi ? "–" + money(hi * f, sym, exact).replace(sym, "") : "") + per; }
    function row(label, val) { return '<tr><th scope="row">' + label + "</th><td>" + val + "</td></tr>"; }
    span.classList.add("lx-active");
    sheet('<div class="lx-kicker">Money' + (d.ai ? ' · <span class="lx-ai">labels AI-written</span>' : "") + "</div>" +
      '<p class="lx-quote">“' + esc(it.quote) + '”</p><p>' + esc(it.label.charAt(0).toUpperCase() + it.label.slice(1)) + ".</p>" +
      '<table class="lx-money-t"><tbody>' +
      row("In " + R.from, both(1, "£", true)) +
      row("Today, by prices", both(R.gbp_prices, "£")) +
      row("Today, by earnings", both(R.gbp_earnings, "£")) +
      row("In " + R.from + " dollars", both(R.usd_per_gbp, "$", true)) +
      row("Today, by prices", both(R.usd_per_gbp * R.usd_prices, "$")) +
      row("Today, by earnings", both(R.usd_per_gbp * R.usd_earnings, "$")) +
      "</tbody></table>" +
      '<p class="lx-hint">' + esc(R.note) + "</p>", "lx-pop");
  }
  function showPerson(span) {
    var d = layerData.people, id = span.dataset.person, person = null;
    (d ? d.items : []).forEach(function (x) { if (x.id === id) person = x; });
    if (!person) return;
    span.classList.add("lx-active");
    sheet('<div class="lx-kicker">Who’s who' + (d.ai ? ' · <span class="lx-ai">AI-written</span>' : "") + "</div>" +
      '<p class="lx-name-title">' + esc(person.name) + "</p><p>" + esc(person.about) + "</p>" +
      '<p><a href="people.html#' + esc(person.id) + '">' + (nonFiction() ? "All people" : "All characters") + ' ›</a></p>', "lx-pop");
  }
  function showWiki(span) {
    var d = layerData[span.dataset.layer || "wiki"], it = d && d.items[+span.dataset.wiki];
    if (!it) return;
    span.classList.add("lx-active");
    /* Every wiki-kind layer is the Glossary to the reader; each entry names its source. */
    var wp = (span.dataset.layer || "wiki") === "wiki", kick = "Glossary";
    sheet('<div class="lx-kicker">' + kick + (d.ai ? ' · <span class="lx-ai">' + (wp ? "AI-written summary" : "AI-written") + "</span>" : "") + "</div>" +
      '<p class="lx-name-title">' + esc(it.name) + "</p><p>" + esc(it.about) + "</p>" +
      '<p class="lx-src">' + glossSource(it) + "</p>" +
      (it.wikipedia ? '<p class="lx-hint">Summary written for this edition, not copied from Wikipedia.</p>' : ""), "lx-pop");
  }
  /* A Glossary entry's source line: Wikipedia with its link (its licence asks for credit), the entry's own source, or Bookstream. */
  function glossSource(it) {
    if (it.wikipedia) return 'Source: <a href="' + esc(it.wikipedia) + '" target="_blank" rel="noopener">Wikipedia ›</a>';
    return "Source: " + esc(it.source || "Bookstream");
  }
  /* "Media on this page": one toolbar button that lights up when the page has pictures
     (later: audio, maps). Layers register items here with the paragraph they belong to. */
  var pageMedia = [], mediaBtn = null;
  function onThisPage(p) {
    if (scrollMode) {
      var r = p.getBoundingClientRect(), mr = main.getBoundingClientRect();
      return (r.width || r.height) && r.bottom > mr.top && r.top < mr.bottom;
    }
    var rects = p.getClientRects(), base = section.getBoundingClientRect().left;
    if (!rects.length) return false;
    var first = Math.floor((rects[0].left - base + 2) / width), last = Math.floor((rects[rects.length - 1].left - base + 2) / width);
    return page >= first && page <= last;
  }
  function currentMedia() { return pageMedia.filter(function (m) { return onThisPage(m.p); }); }
  var ICON_PICTURE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
    '<circle cx="9" cy="10" r="1.7" fill="currentColor"/><path d="M4 17l5-5 4 4 3-3 4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  var ICON_MAP = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14 M15 6v14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
  function updateMedia() {
    if (!mediaBtn) return;
    var items = pageMedia.length ? currentMedia() : [];
    var pics = items.filter(function (m) { return m.kind === "plate"; }).length, map = items.length - pics;
    var n = items.length;
    mediaBtn.classList.toggle("lx-lit", n > 0);
    mediaBtn.disabled = n === 0;
    var icon = !pics && map ? "map" : "picture";
    if (mediaBtn.dataset.icon !== icon) { mediaBtn.innerHTML = icon === "map" ? ICON_MAP : ICON_PICTURE; mediaBtn.dataset.icon = icon; }
    var label = [];
    if (pics) label.push(pics + (pics > 1 ? " pictures" : " picture"));
    if (map) label.push("the map");
    mediaBtn.setAttribute("aria-label", n ? label.join(" and ") + " for this page" : "Nothing to show on this page");
    if (dock) followDock();
    tabDots();
  }
  function showPageMedia() {
    var d = layerData.plates, items = currentMedia();
    var pics = items.filter(function (m) { return m.kind === "plate"; });
    var hasMap = items.length > pics.length && layerData.places;
    if (!items.length) return;
    closeSheet();
    var r = mediaBtn.getBoundingClientRect(), w = Math.min(hasMap ? 380 : 320, innerWidth - 24);
    var box = el("div", "lx-ui lx-mini lx-media-win",
      '<button class="lx-close" aria-label="Close">×</button>' +
      '<div class="lx-kicker">On this page</div>' +
      (hasMap ? '<div class="lx-mini-map"></div><p class="lx-map-now"></p>' +
        '<div class="lx-map-acts"><button class="lx-primary" data-follow>Keep the map open</button><a href="places.html">All places ›</a></div>' : "") +
      pics.map(function (m) {
        var it = d.items[m.i];
        return '<figure><img data-plate="' + m.i + '" src="' + esc(it.thumb) + '" alt="' + esc(capOf(it)) + '">' +
          '<figcaption>' + esc(capOf(it)) + ' <button class="lx-mini-full" data-plate="' + m.i + '">Full size ›</button></figcaption></figure>';
      }).join(""));
    box.style.width = w + "px";
    box.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2)) + "px";
    box.style.top = (r.bottom + 8) + "px";
    box.querySelector(".lx-close").addEventListener("click", closeSheet);
    box.querySelectorAll("[data-plate]").forEach(function (x) { x.addEventListener("click", function () { showPlate(x); }); });
    document.body.appendChild(box);
    openSheet = box;
    modal(box);
    if (hasMap) {
      var f = box.querySelector("[data-follow]");
      f.addEventListener("click", function () { closeSheet(); keepMap(); });
      if (mapStays()) f.remove();
      var here = pagePlaces();
      mapOn(box.querySelector(".lx-mini-map"), true).then(function (m) {
        if (!m) return;
        box._map = m;
        var now = m.sceneAt(here.at), cap = box.querySelector(".lx-map-now");
        if (cap && now) cap.innerHTML = (nonFiction() ? "On the map: <strong>" : "The story is at <strong>") + esc(now.name) + "</strong>" +
          (now.fictional ? " <small>(invented by " + esc(byline().split(" ").pop() || "the author") + ")</small>" : now.region && now.region !== now.name ? ", " + esc(now.region) : "") +
          (here.ids.length ? '. Also on this page: ' + here.ids.map(function (id) {
            var p = placeById(id); return p ? esc(p.name) : ""; }).join(", ") : "") + ".";
        m.update(here.prevAt, [], false).then(function () { setTimeout(function () { m.update(here.at, here.ids); }, 250); });
      });
    }
  }

