/* Liber story map. Loaded by liber.js only when a reader opens a map.
   Draws a places layer (layers/places.json) on an OpenStreetMap basemap with MapLibre.
   Spoiler-safe: it only shows what the story has reached at the paragraph you give it.
   MIT licence, The Liber contributors. Map data © OpenStreetMap contributors (ODbL). */
(function () {
  "use strict";
  var here = document.currentScript ? document.currentScript.src.replace(/[^\/]*$/, "") : "map/";
  var libPromise = null, extrasPromises = {};

  function css(href) {
    if (document.querySelector('link[href="' + href + '"]')) return;
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = href;
    document.head.appendChild(l);
  }
  function lib() {
    if (libPromise) return libPromise;
    css(here + "lib/maplibre-gl.css");
    libPromise = Promise.all([
      import(here + "lib/maplibre-gl.mjs"),
      new Promise(function (ok, fail) {
        if (window.pmtiles) return ok();
        var s = document.createElement("script"); s.src = here + "lib/pmtiles.js";
        s.onload = ok; s.onerror = fail; document.head.appendChild(s);
      })
    ]).then(function (r) {
      var ml = r[0].default || r[0];
      var protocol = new window.pmtiles.Protocol();
      ml.addProtocol("pmtiles", protocol.tile);
      return ml;
    });
    return libPromise;
  }
  /* The plain coastline (1 MB) is the whole basemap for a map without tiles, and the fallback when the tiles
     do not load (offline). Under working tiles it is never seen, so it is not fetched. */
  function coastline() { return fetch(here + "coast.geojson").then(function (r) { return r.json(); }).catch(function () { return null; }); }
  /* The basemap's style, and the plain coastline when the map needs it. A book on tiles of its own names its own
     style ("basemap": {"style": "map/homer-basemap.json"}); it can't be basemap.json, because publishing and the
     shelf put the newest shared copy of that file in every book. If the named style is missing, the plain coastline stands in. */
  function extras(tiles, style) {
    var own = (/^map\/([\w-]+\.json)$/.exec(style || "") || [])[1], key = (own || "") + "|" + !!tiles;
    if (extrasPromises[key]) return extrasPromises[key];
    var layers = fetch(here + (own || "basemap.json")).then(function (r) { return r.json(); }).catch(function () { return own ? null : []; });
    extrasPromises[key] = Promise.all([layers, tiles ? layers.then(function (l) { return l ? null : coastline(); }) : coastline()])
      .then(function (r) { return [r[0] || [], r[1]]; });
    return extrasPromises[key];
  }
  function fullCss() {
    if (document.getElementById("lx-map-full-css")) return;
    var s = document.createElement("style"); s.id = "lx-map-full-css";
    s.textContent = ".lx-map.lx-map-full{position:fixed!important;inset:0!important;z-index:1000;width:auto!important;height:auto!important;margin:0!important;border:0!important;border-radius:0!important}" +
      ".lx-map-full .maplibregl-ctrl-top-right{top:env(safe-area-inset-top,0);right:env(safe-area-inset-right,0)}" +
      ".lx-map-full .maplibregl-ctrl-top-left{top:env(safe-area-inset-top,0);left:env(safe-area-inset-left,0)}" +
      ".lx-map-full .maplibregl-ctrl-bottom-right{bottom:env(safe-area-inset-bottom,0)}" +
      ".lx-full-ctrl button{display:flex;align-items:center;justify-content:center;color:#3b2f27}";
    document.head.appendChild(s);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* What the story has reached at paragraph `at` (null = everything). chapterOnly (non-fiction): the
     current place comes only from `at`'s own chapter, so a chapter that names no place has none. */
  function state(d, at, chapterOnly) {
    var byId = {}, known = {}, journey = [], routes = [], scene = d.start, prev = null, onPage = {};
    d.places.forEach(function (p) { byId[p.id] = p; });
    if (d.start) { known[d.start] = true; journey.push(d.start); prev = d.start; }
    if (chapterOnly && at) scene = null;
    d.items.forEach(function (it) {
      if (at && it.at > at) return;
      if (it.kind === "scene") {
        if (!chapterOnly || !at || it.at.split("-")[0] === at.split("-")[0]) scene = it.place;
        known[it.place] = true;
        if (it.place !== prev) { journey.push(it.place); prev = it.place; }
      } else if (it.kind === "route") {
        it.route.forEach(function (r) { known[r] = true; });
        routes.push(it);
      } else known[it.place] = true;
    });
    return { byId: byId, known: known, journey: journey, routes: routes, scene: scene, onPage: onPage };
  }

  /* create(container, {data, at, all, onReady, compact}) -> {update(at, pageIds), destroy()} */
  function create(box, opts) {
    var d = opts.data, view = d.view || {}, inventor = d.author || "Austen", map = null, markers = {}, popup = null, ml = null, last = null, destroyed = false, tilesDrawn = false, coastOn = false, colours = null;
    box.classList.add("lx-map");
    box.innerHTML = '<div class="lx-map-wait">Loading the map…</div>';
    function roughCoast(on) {
      if (on === coastOn) return;
      coastOn = on;
      if (!on) map.getSource("coast").setData({ type: "FeatureCollection", features: [] });
      else coastline().then(function (c) { if (c && map && coastOn) map.getSource("coast").setData(c); });
    }
    var ready = Promise.all([lib(), extras(d.basemap && d.basemap.pmtiles, d.basemap && d.basemap.style)]).then(function (r) {
      if (destroyed) return;
      ml = r[0];
      var basemap = r[1][0], coast = r[1][1];
      /* A paper map in both light and dark mode, like a map tipped into a printed book. */
      colours = { sea: "#bfd3d6", land: "#f3ecdc", line: "#7a2e2a" };
      var tiles = d.basemap && d.basemap.pmtiles;
      var style = {
        version: 8,
        sources: {
          coast: { type: "geojson", data: coast || { type: "FeatureCollection", features: [] }, attribution: "Natural Earth" },
          journey: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
          routes: { type: "geojson", data: { type: "FeatureCollection", features: [] } }
        },
        layers: [
          { id: "sea", type: "background", paint: { "background-color": colours.sea } },
          { id: "coast", type: "fill", source: "coast", paint: { "fill-color": colours.land } }
        ]
      };
      if (tiles) {
        /* Place and road names: glyphs sit beside the tiles, in fonts/ (Noto Sans, OFL). */
        style.glyphs = new URL("fonts/", new URL(tiles, location.href)).href + "{fontstack}/{range}.pbf";
        style.sources.protomaps = { type: "vector", url: "pmtiles://" + new URL(tiles, location.href).href,
          attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · <a href="https://protomaps.com">Protomaps</a>' };
        basemap.forEach(function (l) { if (l.id !== "background") style.layers.push(l); });
        /* Optional close-up extracts (a city at street zoom) drawn over the main tiles inside their bounds. */
        (d.basemap.detail || []).forEach(function (x, i) {
          var sid = "detail" + i;
          style.sources[sid] = { type: "vector", url: "pmtiles://" + new URL(x.pmtiles, location.href).href, bounds: x.bounds };
          basemap.forEach(function (l) {
            if (l.id === "background" || !l.source) return;
            var c = JSON.parse(JSON.stringify(l)); c.id = l.id + "-" + sid; c.source = sid;
            c.minzoom = Math.max(l.minzoom || 0, x.minzoom != null ? x.minzoom : 7);
            style.layers.push(c);
          });
        });
      }
      style.layers.push(
        { id: "routes", type: "line", source: "routes", paint: { "line-color": "#b0552f", "line-width": 2, "line-dasharray": [1.5, 1.5], "line-opacity": 0.85 } },
        { id: "journey", type: "line", source: "journey", layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": colours.line, "line-width": 2.2, "line-opacity": 0.55 } });
      box.innerHTML = "";
      try {
        map = new ml.Map({
          container: box, style: style, center: view.center || [-1.2, 52.4], zoom: view.zoom || 5.3,
          minZoom: view.minZoom != null ? view.minZoom : 4, maxZoom: 15,
          maxBounds: view.maxBounds === undefined ? [[-12, 48], [6, 60]] : view.maxBounds, attributionControl: { compact: true },
          dragRotate: false, pitchWithRotate: false, touchPitch: false, cooperativeGestures: false
        });
      } catch (e) {
        box.innerHTML = '<div class="lx-map-wait">This browser cannot draw the map (it needs WebGL).</div>';
        return;
      }
      if (tiles) {
        /* One failed request does not mean the tiles are down (a cancelled one can take its neighbour with it). Once any
           tile arrives, the rough coastline goes, or its blocky edges show in the bays. With no signal it stays: some
           tiles can still come from the browser's cache, and the rest of the map would be empty sea. */
        map.on("error", function (e) { if (e && e.sourceId === "protomaps" && (!tilesDrawn || navigator.onLine === false)) roughCoast(true); });
        map.on("sourcedata", function (e) {
          if (e.sourceId !== "protomaps" || !e.tile || e.tile.state !== "loaded" || navigator.onLine === false) return;
          tilesDrawn = true; roughCoast(false);
        });
      }
      map.touchZoomRotate.disableRotation();
      /* Zoomed out, only the big places and the highlighted ones keep their names. */
      var zoomClass = function () { box.classList.toggle("lx-z-low", map.getZoom() < 9.6); };
      map.on("zoom", zoomClass); zoomClass();
      map.addControl(fullControl(), "top-right");
      if (!opts.compact) map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      if (d.period && !d.today) map.addControl(periodControl(d.period), "top-left");   /* with both, one row of buttons holds them all */
      if (d.today) map.addControl(todayControl(d.today), "top-left");
      return new Promise(function (ok) { map.on("load", ok); }).then(function () { if (periodOn()) setPeriod(true); if (d.today && todayPick() !== "book") setToday(todayPick()); });
    }).catch(function () {
      /* Never leave "Loading the map…" up for ever: say so, and let the next open try again. */
      libPromise = null; extrasPromises = {};
      if (!destroyed && !map) box.innerHTML = '<div class="lx-map-wait">The map didn’t load. Close it and open it again to retry.</div>';
    });

    /* "Today | 1796": lay a period map over the modern one. The image loads only when asked for. */
    var PKEY = "liber:map-period", pbtns = null;
    function periodOn() { if (d.period && d.today) return pick() === "period"; try { return localStorage.getItem(PKEY) === "1"; } catch (e) { return false; } }
    /* A book with an old map and today's has one row of buttons and one choice, kept for that map alone: it opens on
       the old map if that was made for the book ("first": true), whatever the reader last chose in another book. */
    function pick() {
      var v = null; try { v = localStorage.getItem("liber:map-pick:" + d.period.id); } catch (e) {}
      return ["period", "book", "map", "satellite"].indexOf(v) >= 0 ? v : d.period.first ? "period" : "book";
    }
    function setPeriod(on) {
      var p = d.period;
      if (!map || !p) return;
      /* Three sizes, each drawn only at the zooms it suits: WebGL has no mipmaps for one big image, and it would shimmer. */
      var levels = p.levels || [["s", 0, 6.4], ["m", 6.4, 7.6], ["", 7.6, 24]];
      if (on && !map.getSource("period")) {
        levels.forEach(function (l) {
          addSheet("period" + l[0], p.image.replace(/\.webp$/, l[0] ? "-" + l[0] + ".webp" : ".webp"), p.bounds, l[1], l[2]);
        });
        map.on("moveend", sheetsNearby); map.on("moveend", periodCredit);
      }
      periodVisible = !!on;
      ids().forEach(function (id) { map.setPaintProperty(id, "raster-opacity", on ? 1 : 0); });
      if (on) sheetsNearby();
      /* The sheets hold no more detail past this zoom; closer in it is only blur. */
      map.setMaxZoom(on ? p.maxZoom || 11 : 15);
      box.classList.toggle("lx-period", !!on);
      if (tbtns) tbtns.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.mode === (on ? "period" : todayMode))); });
      if (pbtns) { pbtns[0].setAttribute("aria-pressed", String(!on)); pbtns[1].setAttribute("aria-pressed", String(!!on)); }
      periodCredit();
    }
    var periodVisible = false;
    function ids() { return map.getStyle().layers.map(function (l) { return l.id; }).filter(function (id) { return /^period/.test(id); }); }
    function addSheet(id, image, b, minzoom, maxzoom) {
      map.addSource(id, { type: "image", url: new URL(image, location.href).href,
        coordinates: [[b[0], b[3]], [b[2], b[3]], [b[2], b[1]], [b[0], b[1]]] });
      map.addLayer({ id: id, type: "raster", source: id, minzoom: minzoom, maxzoom: maxzoom,
        paint: { "raster-opacity": periodVisible ? 1 : 0, "raster-opacity-transition": { duration: 450 }, "raster-fade-duration": 0 } }, "routes");
    }
    /* County sheets: drawn over the country map when zoomed in, fetched only when one is in view. */
    function sheetAt() {
      var c = map.getCenter();
      return map.getZoom() >= 8 && (d.period.sheets || []).filter(function (sh) {
        var b = sh.bounds; return c.lng > b[0] && c.lng < b[2] && c.lat > b[1] && c.lat < b[3];
      })[0];
    }
    function sheetsNearby() {
      if (!periodVisible || map.getZoom() < 7.5) return;
      var v = map.getBounds();
      (d.period.sheets || []).forEach(function (sh) {
        var b = sh.bounds, id = "period-" + sh.id;
        if (map.getSource(id) || b[0] > v.getEast() || b[2] < v.getWest() || b[1] > v.getNorth() || b[3] < v.getSouth()) return;
        addSheet(id, sh.image, b, 8, 24);
      });
    }
    function periodCredit() {
      var credit = box.querySelector(".lx-period-credit");
      if (!periodVisible) { if (credit) credit.remove(); return; }
      var sh = sheetAt() || d.period;
      if (!credit) {
        credit = document.createElement("a"); credit.className = "lx-period-credit";
        credit.target = "_blank"; credit.rel = "noopener"; box.appendChild(credit);
      }
      credit.href = sh.source; credit.title = sh.credit; credit.textContent = sh.short || "Map: John Cary, 1796";
    }
    function periodControl(p) {
      return { onAdd: function () {
        var c = document.createElement("div");
        c.className = "maplibregl-ctrl lx-period-ctrl"; c.setAttribute("role", "group"); c.setAttribute("aria-label", "Map style");
        c.innerHTML = '<button type="button" aria-pressed="true">Today</button><button type="button" aria-pressed="false" title="' +
          esc(p.title) + '">' + esc(p.label) + "</button>";
        pbtns = c.querySelectorAll("button");
        pbtns[0].addEventListener("click", function (e) { e.stopPropagation(); try { localStorage.setItem(PKEY, "0"); } catch (x) {} setPeriod(false); });
        pbtns[1].addEventListener("click", function (e) { e.stopPropagation(); try { localStorage.setItem(PKEY, "1"); } catch (x) {} setPeriod(true); });
        return c;
      }, onRemove: function () {} };
    }

    /* "Book | Today | Satellite" (a book opts in with d.today): a modern map to travel the route now, with the
       sites you can visit today marked. Raster tiles load only when asked for; links open maps elsewhere only on a tap. */
    var TKEY = "liber:map-today", tbtns = null, todayMode = "book", sitePins = [], campPins = [];
    function todayPick() { if (d.period && d.today) { var w = pick(); return w === "period" ? "book" : w; } try { var v = localStorage.getItem(TKEY); return v === "map" || v === "satellite" ? v : "book"; } catch (e) { return "book"; } }
    function setToday(mode) {
      var t = d.today;
      if (!map || !t) return;
      todayCss();
      todayMode = mode;
      ["map", "satellite"].forEach(function (k) {
        var b = t.basemaps && t.basemaps[k], id = "today-" + k;
        if (!b) return;
        if (mode === k && !map.getSource(id)) {
          map.addSource(id, { type: "raster", tiles: [b.tiles], tileSize: b.tileSize || 256, maxzoom: b.maxzoom || 16, attribution: b.attribution || "" });
          /* From the air, today's place names stay on top (the first label layer); the road map has its own. */
          var labels = k === "satellite" && map.getStyle().layers.filter(function (l) { return l.type === "symbol"; })[0];
          map.addLayer({ id: id, type: "raster", source: id, paint: { "raster-fade-duration": 150 } }, labels ? labels.id : "routes");
        }
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", mode === k ? "visible" : "none");
      });
      satLabels(mode === "satellite");
      map.setPaintProperty("journey", "line-opacity", mode === "book" ? 0.55 : 0.95);
      map.setPaintProperty("journey", "line-width", mode === "book" ? 2.2 : 3.5);
      map.setPaintProperty("journey", "line-color", mode === "satellite" ? "#ffd54a" : colours.line);
      if (mode !== "book" && !sitePins.length) (t.sites || []).forEach(function (x) { sitePins.push(siteMarker(x)); });
      sitePins.forEach(function (m) { if (mode === "book") m.remove(); else m.addTo(map); });
      if (mode !== "book" && t.campgrounds && !campPins.length) t.campgrounds.list.forEach(function (x) { campPins.push(campMarker(x)); });
      campPins.forEach(function (m) { if (mode === "book") m.remove(); else m.addTo(map); });
      campLink(mode !== "book" && t.campgrounds);
      box.classList.toggle("lx-today", mode !== "book");
      box.classList.toggle("lx-today-sat", mode === "satellite");
      if (tbtns) tbtns.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.mode === (mode === "book" && periodVisible ? "period" : mode))); });
      var legend = box.querySelector(".lx-site-legend");
      /* No sites to visit (a plain modern map of the route): no legend. */
      if (mode === "book" || !(t.sites || []).length && !t.campgrounds) { if (legend) legend.remove(); }
      else if (!legend) {
        legend = document.createElement("div"); legend.className = "lx-site-legend";
        legend.innerHTML = Object.keys(SITE_KINDS).map(function (k) { return '<span><i class="lx-site-' + k + '"></i>' + SITE_KINDS[k] + "</span>"; }).join("") +
          (t.campgrounds ? '<span><i class="lx-site-campground"></i>Nearest campground</span>' : "") +
          (d.ai || t.ai ? '<small class="lx-ai">Sites chosen by AI</small>' : "");
        box.appendChild(legend);
      }
      if (popup) popup.remove();
    }
    /* Over a photo the paper map's soft brown labels vanish: white type, a dark outline, a size up, in Medium weight. */
    var labelsWas = null;
    function bigger(e) {
      if (typeof e === "number") return Math.round(e * 1.25 * 10) / 10;
      if (Array.isArray(e) && (e[0] === "interpolate" || e[0] === "step")) {
        var out = e.slice(), first = 4;
        if (e[0] === "step") out[2] = ["*", 1.25, e[2]];
        for (var i = first; i < out.length; i += 2) out[i] = ["*", 1.25, out[i]];
        return out;
      }
      return e;
    }
    function satLabels(on) {
      var layers = map.getStyle().layers.filter(function (l) { return l.type === "symbol" && l.source && l.source.indexOf("protomaps") === 0 || l.type === "symbol" && /^detail/.test(l.source || ""); });
      if (on && !labelsWas) {
        labelsWas = layers.map(function (l) {
          return { id: l.id, color: map.getPaintProperty(l.id, "text-color"), halo: map.getPaintProperty(l.id, "text-halo-color"),
            width: map.getPaintProperty(l.id, "text-halo-width"), blur: map.getPaintProperty(l.id, "text-halo-blur"), size: map.getLayoutProperty(l.id, "text-size"), font: map.getLayoutProperty(l.id, "text-font") };
        });
        labelsWas.forEach(function (w) {
          map.setPaintProperty(w.id, "text-color", "#ffffff");
          map.setPaintProperty(w.id, "text-halo-color", "#000000");
          map.setPaintProperty(w.id, "text-halo-width", 2.6);
          map.setPaintProperty(w.id, "text-halo-blur", 0);
          if (w.size != null) map.setLayoutProperty(w.id, "text-size", bigger(w.size));
          if (JSON.stringify(w.font || "").indexOf("Italic") < 0) map.setLayoutProperty(w.id, "text-font", ["Noto Sans Medium"]);
        });
      } else if (!on && labelsWas) {
        labelsWas.forEach(function (w) {
          map.setPaintProperty(w.id, "text-color", w.color);
          map.setPaintProperty(w.id, "text-halo-color", w.halo);
          map.setPaintProperty(w.id, "text-halo-width", w.width);
          map.setPaintProperty(w.id, "text-halo-blur", w.blur);
          map.setLayoutProperty(w.id, "text-size", w.size);
          map.setLayoutProperty(w.id, "text-font", w.font);
        });
        labelsWas = null;
      }
    }
    var SITE_KINDS = { fort: "Fort", center: "Visitor center", site: "Historic site", camp: "Camp site" };
    function todayControl(t) {
      return { onAdd: function () {
        var c = document.createElement("div");
        c.className = "maplibregl-ctrl lx-period-ctrl lx-today-ctrl"; c.setAttribute("role", "group"); c.setAttribute("aria-label", "Map style");
        c.innerHTML = (d.period ? '<button type="button" data-mode="period" aria-pressed="false" title="' + esc(d.period.title) + '">' + esc(d.period.label) + "</button>" : "") +
          '<button type="button" data-mode="book" aria-pressed="true">' + esc(t.bookLabel || "Book") + '</button>' +
          '<button type="button" data-mode="map" aria-pressed="false" title="Today’s roads and towns, with places you can visit">Today</button>' +
          (t.basemaps && t.basemaps.satellite ? '<button type="button" data-mode="satellite" aria-pressed="false" title="Today, from the air">Satellite</button>' : "");
        tbtns = Array.prototype.slice.call(c.querySelectorAll("button"));
        var at = periodOn() ? "period" : todayPick();   /* the map itself takes a moment to change over */
        tbtns.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.mode === at)); });
        tbtns.forEach(function (b) { b.addEventListener("click", function (e) {
          e.stopPropagation(); var mode = b.dataset.mode;
          try { localStorage.setItem(d.period ? "liber:map-pick:" + d.period.id : TKEY, mode); } catch (x) {}
          if (d.period) setPeriod(mode === "period");
          setToday(mode === "period" ? "book" : mode);
        }); });
        return c;
      }, onRemove: function () {} };
    }
    function directions(lat, lon, q) {
      /* Plain links, opened only when tapped: no map service is loaded into the book. */
      return '<span class="lx-site-go"><a href="https://www.google.com/maps/dir/?api=1&amp;destination=' + encodeURIComponent(q || lat + "," + lon) +
        '" target="_blank" rel="noopener">Directions ›</a> <a href="https://www.google.com/maps/search/?api=1&amp;query=' + lat + "%2C" + lon +
        '" target="_blank" rel="noopener">Google Maps</a> <a href="https://maps.apple.com/?ll=' + lat + "," + lon + "&amp;q=" + encodeURIComponent(q || "") +
        '" target="_blank" rel="noopener">Apple Maps</a></span>';
    }
    function siteMarker(x) {
      var e = document.createElement("button");
      e.type = "button"; e.className = "lx-site lx-site-" + (SITE_KINDS[x.kind] ? x.kind : "site"); e.style.zIndex = "2";
      e.innerHTML = "<i></i><span>" + esc(x.name) + "</span>";
      e.setAttribute("aria-label", x.name + ", " + (SITE_KINDS[x.kind] || "site"));
      e.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (popup) popup.remove();
        popup = new ml.Popup({ closeButton: true, maxWidth: "270px", offset: 12, className: "lx-map-pop" })
          .setLngLat([x.lon, x.lat])
          .setHTML("<strong>" + esc(x.name) + '</strong><span class="lx-tag">' + esc(SITE_KINDS[x.kind] || "Site") + (x.near ? " · near " + esc(x.near) : "") +
            (x.approx ? " · position approximate" : "") + "</span><p>" + esc(x.about || "") + "</p>" +
            (x.href ? '<a href="' + esc(x.href) + '">Read ' + esc(x.when || "this day") + " in the book ›</a>" : "") +
            directions(x.lat, x.lon, x.name + (x.near ? ", " + x.near : "")) +
            (d.ai || d.today.ai ? '<small class="lx-ai">AI-written</small>' : ""))
          .addTo(map);
      });
      return new ml.Marker({ element: e, anchor: "left", offset: [-6, 0] }).setLngLat([x.lon, x.lat]);
    }
    /* Campgrounds today: the nearest one to each camp (a book's journey/campgrounds.json). The one for the page's own day
       is marked, with a dashed line from the camp. */
    function campRange(x) {
      var c = x.camps, kms = c.map(function (k) { return k.km; }), lo = Math.min.apply(null, kms), hi = Math.max.apply(null, kms);
      var dist = function (a, b) { return a === b ? a + " km" : a + "–" + b + " km"; };
      if (x.now) return "Nearest campground to the camp of " + esc(x.nowCamp.when) + ", " + x.nowCamp.km + " km away" +
        (c.length > 1 ? " (and to " + (c.length - 1) + " other camp" + (c.length > 2 ? "s" : "") + ")" : "") + ".";
      if (c.length === 1) return "Nearest campground to the camp of " + esc(c[0].when) + ", " + c[0].km + " km away.";
      return "Nearest campground to " + c.length + " camps, " + esc(c[0].when) + " to " + esc(c[c.length - 1].when) + " (" + dist(lo, hi) + ").";
    }
    function campMarker(x) {
      var e = document.createElement("button");
      e.type = "button"; e.className = "lx-site lx-site-campground" + (x.now ? " lx-site-now" : ""); e.style.zIndex = x.now ? "3" : "1";
      e.innerHTML = "<i></i><span>" + esc(x.name) + "</span>";
      e.setAttribute("aria-label", x.name + ", campground");
      e.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (popup) popup.remove();
        var read = x.now ? null : x.camps[0];
        popup = new ml.Popup({ closeButton: true, maxWidth: "270px", offset: 12, className: "lx-map-pop" })
          .setLngLat([x.lon, x.lat])
          .setHTML("<strong>" + esc(x.name) + '</strong><span class="lx-tag">Campground' + (x.by ? " · " + esc(x.by) : "") + "</span><p>" + campRange(x) + "</p>" +
            (read && read.href ? '<a href="' + esc(read.href) + '">Read ' + esc(read.when) + " in the book ›</a>" : "") +
            (x.url ? ' <a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + (x.src === "ridb" ? "Recreation.gov" : "Website") + " ›</a>" : "") +
            directions(x.lat, x.lon, x.name) +
            '<small class="lx-ai">' + (x.src === "ridb" ? "Recreation.gov" : "Overture Maps") + " data, matched to the camp by distance" + ". Check it is open before you go.</small>")
          .addTo(map);
      });
      return new ml.Marker({ element: e, anchor: "left", offset: [-6, 0] }).setLngLat([x.lon, x.lat]);
    }
    function campLink(cg) {
      var now = cg && cg.list.filter(function (x) { return x.now && x.nowFrom; })[0];
      var data = { type: "FeatureCollection", features: now ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [now.nowFrom, [now.lon, now.lat]] } }] : [] };
      if (map.getSource("camp-link")) { map.getSource("camp-link").setData(data); return; }
      if (!now) return;
      map.addSource("camp-link", { type: "geojson", data: data });
      map.addLayer({ id: "camp-link", type: "line", source: "camp-link", paint: { "line-color": "#2e6b3a", "line-width": 2, "line-dasharray": [2, 2] } });
    }
    function todayCss() {
      if (document.getElementById("lx-today-css")) return;
      var s = document.createElement("style"); s.id = "lx-today-css";
      s.textContent = ".lx-map .lx-today-ctrl{margin-top:10px}" +
        ".lx-site{display:flex;align-items:center;gap:4px;background:none;border:0;padding:0;cursor:pointer;font:600 11px/1.2 var(--sans,system-ui);color:#1f2a33}" +
        ".lx-site i{width:12px;height:12px;border:2px solid #fff;border-radius:3px;box-shadow:0 1px 3px rgba(0,0,0,.45);flex:none}" +
        ".lx-site span{background:rgba(255,255,255,.88);padding:1px 4px;border-radius:3px;white-space:nowrap;max-width:14em;overflow:hidden;text-overflow:ellipsis}" +
        ".lx-z-low .lx-site span{display:none}.lx-site:hover span,.lx-site:focus span{display:block}" +
        ".lx-site-campground i{width:0;height:0;border:6px solid transparent;border-bottom:11px solid #2e6b3a;border-top:0;border-radius:0;box-shadow:none;filter:drop-shadow(0 0 1.5px #fff) drop-shadow(0 1px 2px rgba(0,0,0,.4))}" +
        ".lx-site-now i{border-width:0 8px 14px}.lx-z-low .lx-site-now span{display:block}.lx-site-now span{background:#fff;box-shadow:0 0 0 1.5px #2e6b3a;transform:translateY(20px)}" +
        ".lx-site-legend i.lx-site-campground{width:0;height:0;border:5px solid transparent;border-bottom:9px solid #2e6b3a;border-top:0;border-radius:0;background:none}" +
        ".lx-site-fort i{background:#8d3b1e}.lx-site-center i{background:#1f6f8b;border-radius:50%}.lx-site-site i{background:#5b7f2a;transform:rotate(45deg)}.lx-site-camp i{background:#c08a12;border-radius:50% 50% 50% 0}" +
        ".lx-map .maplibregl-popup{z-index:3}.lx-site-legend{position:absolute;left:10px;top:46px;z-index:1;display:flex;flex-wrap:wrap;gap:4px 10px;max-width:calc(100% - 70px);background:rgba(255,255,255,.9);border-radius:6px;padding:4px 8px;font:11px/1.3 var(--sans,system-ui);color:#333;box-shadow:0 1px 3px rgba(0,0,0,.25)}" +
        ".lx-site-legend span{display:flex;align-items:center;gap:4px}.lx-site-legend i{width:9px;height:9px;display:inline-block;border-radius:2px}" +
        ".lx-site-legend .lx-site-center{border-radius:50%}.lx-site-legend .lx-site-site{transform:rotate(45deg)}.lx-site-legend .lx-site-camp{border-radius:50% 50% 50% 0}" +
        ".lx-site-legend .lx-site-fort{background:#8d3b1e}.lx-site-legend .lx-site-center{background:#1f6f8b}.lx-site-legend .lx-site-site{background:#5b7f2a}.lx-site-legend .lx-site-camp{background:#c08a12}" +
        ".lx-site-legend small{color:#666}" +
        ".lx-site-go{display:flex;flex-wrap:wrap;gap:4px 10px;margin-top:6px}.lx-site-go a{white-space:nowrap}" ;
      document.head.appendChild(s);
    }

    function marker(p) {
      var e = document.createElement("button");
      e.type = "button";
      e.className = "lx-pin" + (p.fictional ? " lx-pin-invented" : "") + (p.major ? " lx-pin-major" : "");
      e.innerHTML = '<i></i><span>' + esc(p.name) + "</span>";
      e.setAttribute("aria-label", p.name + (p.fictional ? " (invented by " + inventor + ")" : ""));
      e.addEventListener("click", function (ev) { ev.stopPropagation(); showPlace(p); });
      return new ml.Marker({ element: e, anchor: "left", offset: [-7, 0] }).setLngLat([p.lon, p.lat]);
    }
    function showPlace(p) {
      if (popup) popup.remove();
      var tag = p.fictional ? '<span class="lx-tag">Invented by ' + esc(inventor) + ' · placed roughly</span>' :
        p.approx ? '<span class="lx-tag">Position uncertain</span>' : '<span class="lx-tag">' + esc(p.region) + "</span>";
      var link = p.first ? '<a href="ch-' + p.first.slice(1, 4) + ".html#" + esc(p.first) + '">Read where it comes in ›</a>' : "";
      popup = new ml.Popup({ closeButton: true, maxWidth: "260px", offset: 12, className: "lx-map-pop" })
        .setLngLat([p.lon, p.lat])
        .setHTML("<strong>" + esc(p.name) + "</strong>" + tag + "<p>" + esc(p.about) + "</p>" + link +
          (todayMode !== "book" ? directions(p.lat, p.lon) : "") +
          (d.ai ? '<small class="lx-ai">AI-written</small>' : ""))
        .addTo(map);
    }
    /* Longitudes carried on past ±180, so a line across the Pacific goes the short way. */
    function unwrapped(ids, byId) {
      /* A place may say how the story reached it from the place before ("via": sea lanes, passes). */
      var out = [], prev = null, prevId = null;
      function push(lon, lat) {
        if (prev !== null) { while (lon - prev > 180) lon -= 360; while (prev - lon > 180) lon += 360; }
        out.push([lon, lat]); prev = lon;
      }
      ids.forEach(function (id) {
        var p = byId[id], via = prevId && p.via && p.via[prevId];
        if (via) via.forEach(function (c) { push(c[0], c[1]); });
        push(p.lon, p.lat); prevId = id;
      });
      return out;
    }
    function lineOf(ids, byId) {
      return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: unwrapped(ids, byId) } };
    }
    /* Move to paragraph `at`. pageIds: place ids named on the page, to frame with the scene. */
    function update(at, pageIds, animate) {
      return ready.then(function () {
        if (!map || destroyed) return;
        var s = state(d, at, opts.chapterOnly), key = (at || "*") + "|" + (pageIds || []).join(",");
        Object.keys(s.byId).forEach(function (id) {
          var show = !!s.known[id];
          if (show && !markers[id]) markers[id] = marker(s.byId[id]);
          if (markers[id]) {
            if (show) markers[id].addTo(map); else markers[id].remove();
            var el = markers[id].getElement();
            el.classList.toggle("lx-pin-now", id === s.scene);
            el.classList.toggle("lx-pin-page", (pageIds || []).indexOf(id) >= 0 && id !== s.scene);
          }
        });
        map.getSource("journey").setData({ type: "FeatureCollection", features: d.trail !== false && s.journey.length > 1 ? [lineOf(s.journey, s.byId)] : [] });
        map.getSource("routes").setData({ type: "FeatureCollection", features: s.routes.map(function (r) { return lineOf(r.route, s.byId); }) });
        if (key === last) return;
        last = key;
        var focus = [s.scene].concat(pageIds || []).filter(function (id, i, a) { return id && s.byId[id] && a.indexOf(id) === i; });
        if (opts.overview || (opts.all && !at)) focus = Object.keys(s.known);
        var pad = opts.compact ? 36 : 60;
        if (view.world && (opts.overview || (opts.all && !at))) {
          /* A journey round the globe: show the whole circle, with the start at both edges. */
          var wz = Math.max(0, Math.log2(box.clientWidth / 512) - 0.08);
          if (animate === false) map.jumpTo({ center: view.center, zoom: wz });
          else map.flyTo({ center: view.center, zoom: wz, speed: 0.9 });
          return;
        }
        if (focus.length > 1) {
          var b = new ml.LngLatBounds();
          unwrapped(focus, s.byId).forEach(function (c) { b.extend(c); });
          map.fitBounds(b, { padding: { top: pad, bottom: pad, left: pad, right: pad + 70 }, maxZoom: 10, duration: animate === false ? 0 : 1800 });
        } else if (focus.length) {
          var p = s.byId[focus[0]], z = opts.overview ? (view.overviewZoom || 6.5) : p.zoom || (p.region === "London" ? 11 : view.placeZoom || 9);
          if (animate === false) map.jumpTo({ center: [p.lon, p.lat], zoom: z });
          else map.flyTo({ center: [p.lon, p.lat], zoom: z, speed: 0.9, curve: 1.5 });
        }
      });
    }
    /* The same map for another day: new places and "now" marks, without building the map again. */
    function setData(data) {
      d = data;
      ready.then(function () {
        if (!map || destroyed) return;
        if (popup) popup.remove();
        Object.keys(markers).forEach(function (id) { markers[id].remove(); }); markers = {};
        sitePins.concat(campPins).forEach(function (m) { m.remove(); }); sitePins = []; campPins = [];
        if (d.today && todayMode !== "book") setToday(todayMode);
      });
    }
    function resize() { if (map) map.resize(); }
    function destroy() { destroyed = true; if (full) setFull(false, true); if (map) map.remove(); map = null; }

    /* Full screen: the map leaves its window and covers the page (works on iPhone, which has no
       fullscreen API for pages). Close with the button, Escape, or the phone's Back. */
    var full = null, fullBtn = null;
    var ICON_EXPAND = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    var ICON_SHRINK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    function fullControl() {
      fullCss();
      return { onAdd: function () {
        var c = document.createElement("div");
        c.className = "maplibregl-ctrl maplibregl-ctrl-group lx-full-ctrl";
        c.innerHTML = '<button type="button" aria-label="Full screen map" title="Full screen">' + ICON_EXPAND + "</button>";
        fullBtn = c.querySelector("button");
        fullBtn.addEventListener("click", function (e) { e.stopPropagation(); setFull(!full); });
        return c;
      }, onRemove: function () {} };
    }
    function onKey(e) { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); setFull(false); } }
    function onBack() { if (full) setFull(false, true); }
    function setFull(on, fromBack) {
      if (!!on === !!full) return;
      if (on) {
        full = document.createComment("map");
        box.parentNode.insertBefore(full, box);
        document.body.appendChild(box);
        box.classList.add("lx-map-full");
        box.addEventListener("keydown", onKey);
        try { history.pushState({ lxMapFull: 1 }, ""); addEventListener("popstate", onBack); } catch (x) {}
      } else {
        var spot = full; full = null;
        box.classList.remove("lx-map-full");
        box.removeEventListener("keydown", onKey);
        removeEventListener("popstate", onBack);
        if (spot.parentNode) spot.parentNode.replaceChild(box, spot); else box.remove();
        if (!fromBack && history.state && history.state.lxMapFull) try { history.back(); } catch (x) {}
      }
      if (fullBtn) {
        fullBtn.innerHTML = on ? ICON_SHRINK : ICON_EXPAND;
        fullBtn.setAttribute("aria-label", on ? "Close full screen map" : "Full screen map");
        fullBtn.title = on ? "Close full screen" : "Full screen";
        if (on) fullBtn.focus({ preventScroll: true });
      }
      /* Safari clears a WebGL canvas that moves in the page: redraw it once it has settled. */
      if (map) [0, 120, 400].forEach(function (t) { setTimeout(function () { if (map) { map.resize(); map.triggerRepaint(); } }, t); });
    }
    function sceneAt(at) { var s = state(d, at, opts.chapterOnly); return s.byId[s.scene]; }
    function fly(id) {
      return ready.then(function () {
        var p = map && d.places.filter(function (x) { return x.id === id; })[0];
        if (!p) return;
        map.flyTo({ center: [p.lon, p.lat], zoom: 10, speed: 1.2 });
        if (markers[id]) showPlace(p);
      });
    }
    return { update: update, setData: setData, resize: resize, destroy: destroy, sceneAt: sceneAt, fly: fly, ready: ready };
  }

  window.LiberMap = { create: create, state: state };
})();
