  /* ---------- the story map ---------- */
  var mapScript = null, dock = null, dockMap = null;
  function loadMapScript() {
    if (!mapScript) mapScript = new Promise(function (ok, fail) {
      if (window.LiberMap) return ok(window.LiberMap);
      var sc = document.createElement("script");
      sc.src = "map/liber-map.js";
      sc.onload = function () { ok(window.LiberMap); };
      sc.onerror = fail;
      document.head.appendChild(sc);
    });
    return mapScript;
  }
  function mapOn(container, compact, extra) {
    return Promise.all([loadMapScript(), getLayer("places")]).then(function (r) {
      if (!r[0] || !r[1]) return null;
      var opts = { data: r[1], compact: compact, chapterOnly: nonFiction() };
      for (var k in extra || {}) opts[k] = extra[k];
      return r[0].create(container, opts);
    }).catch(function () { container.textContent = "The map could not load."; return null; });
  }
  function placeById(id) {
    var d = layerData.places, out = null;
    (d ? d.places : []).forEach(function (p) { if (p.id === id) out = p; });
    return out;
  }
  /* The last paragraph that starts on this page, and the places this page names. */
  function lastBlock() {
    var list = blocks(), last = null;
    var bottom = scrollMode ? main.getBoundingClientRect().bottom : 0;
    for (var i = 0; i < list.length; i++) {
      if (scrollMode ? list[i].getBoundingClientRect().top < bottom : pageOf(list[i]) <= page) last = list[i]; else break;
    }
    return last || currentBlock();
  }
  function pagePlaces() {
    var b = lastBlock(), at = b ? b.id : null, ids = [], prevAt = null;
    currentMedia().forEach(function (m) {
      if (m.kind !== "place") return;
      if (m.it.kind === "mention") ids.push(m.it.place);
      if (m.it.kind === "route") ids = ids.concat(m.it.route);
    });
    var first = currentBlock(), list = blocks();
    for (var i = 0; i < list.length; i++) if (list[i] === first) { prevAt = i ? list[i - 1].id : prevAt; break; }
    return { at: at, ids: ids, prevAt: prevAt || at };
  }
  /* "Keep the map open": a map docked beside the page (wide screens) or under it (phones)
     that flies to wherever the story goes as you turn pages. The page itself never changes.
     With facing pages there is no dock: the map already has the facing page, and a second one beside it would leave
     the text a strip. There, keeping the map open is picking the facing page's Map tab. */
  function mapStays() { return facing ? facing.now === "map" : !!dock; }
  function keepMap() {
    save(bookKey + "follow", true); save(bookKey + "facing-pick", "map");
    if (facing) facingShow("map"); else openDock();
  }
  function letMapGo() {
    save(bookKey + "follow", false);
    if (!facing) return closeDock();
    var other = facing.tabs.filter(function (id) { return id !== "map"; })[0];
    if (other) { save(bookKey + "facing-pick", other); facingShow(other); }
  }
  /* The dock, for a reader who asked for it, unless this screen has facing pages or is about to. */
  function dockIfKept(at) {
    if (isChapter && isOn("places") && layerData.places && load(bookKey + "follow", false) && !facing && !(facingWanted() && facingTabs().length)) openDock(at);
  }
  function openDock(at) {
    if (dock || !isChapter) return;
    dock = el("aside", "lx-ui lx-dock", '<div class="lx-dock-map"></div><div class="lx-dock-bar"><span class="lx-dock-now"></span>' +
      '<a href="places.html">Places</a><button class="lx-dock-close" aria-label="Close the map">×</button></div>');
    dock.querySelector(".lx-dock-close").addEventListener("click", letMapGo);
    var anchor = at || currentBlock();
    document.body.insertBefore(dock, counter);
    root.classList.add("lx-following");
    placeDock();
    layoutAt(anchor);
    var mine = dock;
    mapOn(dock.querySelector(".lx-dock-map"), true).then(function (m) {
      if (dock !== mine) { if (m) m.destroy(); return; }   /* closed while it loaded */
      dockMap = m;
      if (m) { m.resize(); followDock(false); }
    });
  }
  function closeDock() {
    if (!dock) return;
    var anchor = currentBlock();
    clearTimeout(followTimer);
    if (dockMap) dockMap.destroy();
    dock.remove(); dock = null; dockMap = null;
    root.classList.remove("lx-following");
    layoutAt(anchor);
  }
  function placeDock() {
    var nav = document.querySelector(".chapter-nav.top");
    if (dock && nav) root.style.setProperty("--dock-top", nav.getBoundingClientRect().bottom + "px");
    root.style.setProperty("--dock-bottom", (tabsBar ? tabsBar.offsetHeight : 0) + "px");
  }
  var followTimer = null;
  function followDock(animate) {
    if (!dockMap || !ready) return;
    clearTimeout(followTimer);
    followTimer = setTimeout(function () {
      var here = pagePlaces(), now = dockMap.sceneAt(here.at), cap = dock && dock.querySelector(".lx-dock-now");
      if (cap && !now) cap.innerHTML = "";
      if (cap && now) cap.innerHTML = "<strong>" + esc(now.name) + "</strong>" + (now.region && now.region !== now.name ? " · " + esc(now.region) : "");
      dockMap.update(here.at, here.ids, animate);
    }, 150);
  }
  function placesPage() {
    var slot = document.getElementById("story-map");
    if (!slot) return;
    fetch("book.json").then(function (r) { return r.json(); }).then(function (m) {
      manifest = m;
      var place = load(bookKey + "place", null), furthest = load(bookKey + "furthest", 0);
      var at = furthest ? "c" + ("00" + furthest).slice(-3) + "-z" : "c001-h";
      if (place && place.id && place.ch === furthest) at = place.id;
      return mapOn(slot, false, { overview: true }).then(function (map) {
        if (!map) return;
        map.update(at, [], false);
        var reveal = section.querySelector(".lx-reveal");
        if (reveal) reveal.addEventListener("click", function () { map.update(null, [], true); });
        else if (!section.querySelector(".lx-spoiler")) map.update(null, [], false);
        section.querySelectorAll("[data-place]").forEach(function (li) {
          li.addEventListener("click", function (e) { if (!e.target.closest("a")) map.fly(li.dataset.place); });
        });
      });
    });
  }
  /* Lightbox: one picture large, with ‹ › through a set (this page, or the gallery). */
  function showPlate(a, list) {
    var d = layerData.plates, i = +a.dataset.plate;
    if (!d || !d.items[i]) return;
    if (!list) list = plateSet(a);
    closeSheet();
    var box = el("div", "lx-ui lx-light",
      '<button class="lx-close" aria-label="Close">×</button>' +
      '<button class="lx-light-nav prev" aria-label="Previous picture">‹</button>' +
      '<figure class="lx-light-fig"><img alt=""><video class="lx-light-vid" controls playsinline preload="metadata" hidden style="max-width:100%;max-height:calc(100vh - 9.5rem);background:#000;box-shadow:0 18px 50px rgba(0,0,0,.55)"></video><figcaption class="lx-light-cap"></figcaption></figure>' +
      '<button class="lx-light-nav next" aria-label="Next picture">›</button>');
    var img = box.querySelector("img"), vid = box.querySelector("video"), cap = box.querySelector(".lx-light-cap"), pos = Math.max(0, list.indexOf(i));
    function render() {
      var k = list[pos], it = d.items[k];
      box.classList.remove("lx-in");
      img.onload = function () { box.classList.add("lx-in"); };
      vid.pause();
      if (it.video) { img.hidden = true; img.removeAttribute("src"); vid.hidden = false; vid.poster = it.full; vid.src = it.video; vid.setAttribute("aria-label", capOf(it)); box.classList.add("lx-in"); }
      else { vid.hidden = true; vid.removeAttribute("src"); img.hidden = false; img.src = it.full; img.alt = capOf(it); }
      var here = isChapter && it.ch === chapterNo;
      cap.innerHTML = '<span class="lx-light-title">' + esc(capOf(it)) + "</span>" +
        '<small>' + esc(it.credit || d.by || "") + "</small>" +
        '<span class="lx-light-meta">' + (list.length > 1 ? (pos + 1) + " of " + list.length : "") +
        (here ? "" : ' <a href="ch-' + ("00" + it.ch).slice(-3) + ".html#" + esc(it.at) + '">Read this moment ›</a>') + "</span>";
      box.querySelector(".prev").disabled = pos === 0;
      box.querySelector(".next").disabled = pos === list.length - 1;
      if (img.complete || it.video) box.classList.add("lx-in");
    }
    function step(n) { var p = pos + n; if (p < 0 || p >= list.length) return; pos = p; render(); }
    box.querySelector(".prev").addEventListener("click", function (e) { e.stopPropagation(); step(-1); });
    box.querySelector(".next").addEventListener("click", function (e) { e.stopPropagation(); step(1); });
    box.querySelector(".lx-close").addEventListener("click", function () { closeSheet(); });
    box.addEventListener("click", function (e) { if (!e.target.closest("a, button, video")) closeSheet(); });
    var x0 = null;
    box.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    box.addEventListener("touchend", function (e) {
      if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
    });
    box._key = function (e) {
      if (e.key === "ArrowRight") step(1); else if (e.key === "ArrowLeft") step(-1); else if (e.key === "Escape") closeSheet(); else return;
      e.preventDefault(); e.stopPropagation();
    };
    document.addEventListener("keydown", box._key, true);
    box._cleanup = function () { vid.pause(); document.removeEventListener("keydown", box._key, true); };
    document.body.appendChild(box);
    openSheet = box;
    modal(box);
    render();
  }
  function galleryPage() {
    if (!section.querySelector(".gallery")) return;
    fetch("book.json").then(function (r) { return r.json(); }).then(function (m) { manifest = m; return getLayer("plates"); })
      .catch(function () {});
  }
  /* The pictures a lightbox steps through: the gallery's visible ones, or this page's. */
  function plateSet(a) {
    var g = a.closest && a.closest(".gallery");
    if (g) return [].slice.call(g.querySelectorAll(".pic:not(.lx-spoiler) [data-plate]")).map(function (x) { return +x.dataset.plate; });
    var here = currentMedia().filter(function (m) { return m.kind === "plate"; }).map(function (m) { return m.i; });
    return here.length ? here : [+a.dataset.plate];
  }

