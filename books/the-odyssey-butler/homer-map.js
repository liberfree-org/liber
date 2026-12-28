/*! The map of Homer's world (MIT). Draws homer-map.json and the /tiles/homer-*.pmtiles with MapLibre.
    An optional script: without it the page still shows a picture of the map and the list of stops. */
(function () {
  "use strict";
  var box = document.getElementById("homer-map");
  if (!box || !window.fetch || !window.Promise) return;
  var DIR = new URL("map/", location.href).href;
  var TILES = new URL(box.dataset.tiles || "/tiles/", location.href).href;
  var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var SEE = [[5.2, 31.6], [30, 43.6]];                             /* the whole voyage */
  var C = { sea: "#2f6b80", land: "#d3cc98", gold: "#f4c95d", ink: "#2a1a1f", clay: "#c25a34", cream: "#fdf3dc", foam: "#d9efe2" };

  /* Little black-figure pictures, one for each stop, drawn on a 40 by 40 field. */
  var ICON = {
    horse: '<path d="M9 28h21l1.5-9.5 3-1.5-1-3.5-5-4.5-1.5 1.5-3 6.500H13.500L9 21z"/><path d="M12 28v3M27 28v3" stroke-width="2.6"/><circle cx="12" cy="32" r="2.4"/><circle cx="27" cy="32" r="2.4"/>',
    wine: '<path d="M14 8h12v2.500l-2 1.500v3c4 1.5 6 4.5 6 8 0 5-3.5 8-7 9.500V34h-6v-1.500C13.5 31 10 28 10 23c0-3.5 2-6.5 6-8v-3l-2-1.500z"/><path d="M15.5 13c-5-1-7.5 3-5 7M24.5 13c5-1 7.5 3 5 7" fill="none" stroke-width="2"/>',
    wind: '<path d="M7 16h17c5 0 5-7 .5-7-2.5 0-3.5 1.8-3.5 3.300M7 21h23c5 0 5 7.5 0 7.5-2.5 0-3.5-1.7-3.5-3.300M7 26h11c4 0 4 6 .3 6-2 0-2.8-1.4-2.8-2.7" fill="none" stroke-width="2.6" stroke-linecap="round"/>',
    winds: '<path d="M20 34c-8 0-11-5-9-11 1.5-4 5-5.5 6-9l-2.5-3L20 8l5.5 3-2.5 3c1 3.5 4.5 5 6 9 2 6-1 11-9 11z"/><path d="M15.5 14.500h9" stroke="#c96a42" stroke-width="1.6"/><path d="M29 9c2-3 5-2 5 0M31 14c3-1 5 1 4 3M11 9C9 6 6 7 6 9" fill="none" stroke-width="1.8" stroke-linecap="round"/>',
    lotus: '<path d="M20 7c4 5 4 12 0 18-4-6-4-13 0-18zM10 11c5 2 8 7 8.5 14C12 23.5 9 18 10 11zM30 11c-5 2-8 7-8.5 14C28 23.5 31 18 30 11zM5 19c5 0 9 2.5 12 7.500C11 28 6.5 25 5 19zM35 19c-5 0-9 2.5-12 7.500C29 28 33.5 25 35 19z"/><path d="M20 26v8" stroke-width="2.2"/>',
    eye: '<path d="M4 21C9 12 15 9 20 9s11 3 16 12c-5 7-11 9.5-16 9.500S9 28 4 21z"/><circle cx="20" cy="20" r="7.2" fill="#f3dcb8"/><circle cx="20" cy="20" r="3.8"/><path d="M8 11c3-3.5 7.5-5.5 12-5.500S29 7.5 32 11" fill="none" stroke-width="2.2" stroke-linecap="round"/>',
    rock: '<path d="M6 32V14l5-5 4 5v8l3 2v-3l3-1 3 3 2-1V11l5-4 4 6v19z"/><path d="M14 27h12l-2 4h-8z" fill="#f3dcb8"/>',
    cup: '<path d="M8 11h24c0 8-4 13-10 14v5h5v3H13v-3h5v-5C12 24 8 19 8 11z"/><path d="M8.5 13C4 12 3 17 6 18.500c2 1 4 .5 5-.5M31.5 13c4.5-1 5.5 4 2.5 5.5-2 1-4 .5-5-.5" fill="none" stroke-width="1.9"/><path d="M15 8c-1.5-2 1-3 0-5M21 8c-1.5-2 1-3 0-5" fill="none" stroke-width="1.6" stroke-linecap="round"/>',
    shade: '<path d="M20 6c4 0 6.5 3 6.5 6.5 0 2-1 4-2.5 5 5 1.5 7 6 7 11 0 2.5-1 5-2 5.5-1.5 0-1.5-2.5-3-2.500s-1.5 2.5-3 2.5-1.5-2.5-3-2.5-1.5 2.5-3 2.5-1.5-2.5-3-2.5-1.5 2.5-3 2.500c-1-.5-2-3-2-5.5 0-5 2-9.5 7-11-1.5-1-2.5-3-2.5-5C13.5 9 16 6 20 6z"/><circle cx="17.7" cy="12" r="1.3" fill="#c96a42"/><circle cx="22.3" cy="12" r="1.3" fill="#c96a42"/>',
    siren: '<path d="M22 6c3 0 5 2 5 4.7 0 2-1 3.5-2.5 4.3 6 1.5 9.5 6 10.5 12-4-1-6-1.5-8-1-1 4-4 6.5-8 6.500L6 33c3-1.5 5-3 6-6 .5-5 3-10 7.5-12C18 14 17 12.5 17 10.7 17 8 19 6 22 6z"/><path d="M18 32v4M22 31v4.5" stroke-width="1.9"/><path d="M14 20c4 0 9 2 12 6" fill="none" stroke="#c96a42" stroke-width="1.5"/>',
    whirl: '<path d="M20 21c0-2.2 3.5-2 3.5 1 0 4-7.5 4.5-8-.5-.5-6 9-8 12-1.5 3 7-5 13-12.5 10.500C6 27.5 6 15 14.5 11.5 24 7.5 35 13 34 24" fill="none" stroke-width="2.8" stroke-linecap="round"/>',
    sun: '<path d="M10 18C6 17 4 13 5 9c2 3 4 4 7 4.5 2-1.5 5-2 8-2s6 .5 8 2c3-.5 5-1.5 7-4.5 1 4-1 8-5 9-.5 5-2.5 8-4.5 11-1 2.5-3 4-5.5 4s-4.5-1.5-5.5-4C12.5 26 10.5 23 10 18z"/><circle cx="15.5" cy="19" r="1.4" fill="#f3dcb8"/><circle cx="24.5" cy="19" r="1.4" fill="#f3dcb8"/><path d="M17.5 28h5" stroke="#c96a42" stroke-width="1.6"/><circle cx="20" cy="7" r="3"/>',
    palm: '<path d="M19 33c1-6 1-11 0-17l3-.5c1 6 1 12 .5 17.500z"/><path d="M20 15c-3-5-8-6-12-3 5-.5 8 1 12 3zM20 15c3-5 8-6 12-3-5-.5-8 1-12 3zM20 15C14 14 9 17 8 23c4-4 7-6.5 12-8zM20 15c6-1 11 2 12 8-4-4-7-6.5-12-8zM20 15c-1-4 0-7 3-9-.5 3-.5 6-3 9z"/><path d="M8 34c6-2.5 18-2.5 24 0z"/>',
    ship: '<path d="M4 23h28c2 0 3-2 2.5-5 2.5 3 1.5 9-3.5 10.500L28 31H11c-4 0-6-4-7-8z"/><path d="M19 23V7" stroke-width="2"/><path d="M10 9h18c1.5 3 1.5 7 0 10H10c1.5-3 1.5-7 0-10z"/><path d="M12 31l-3 4M17 31l-3 4M22 31l-3 4M27 30.500L24 35" stroke-width="1.5"/>',
    bow: '<path d="M12 5c12 3 16 9 16 15s-4 12-16 15" fill="none" stroke-width="3" stroke-linecap="round"/><path d="M12 5v30" stroke-width="1.2"/><path d="M6 20h27" stroke-width="1.9"/><path d="M36 20l-6-3.500v7z"/><path d="M4 17l4 3-4 3z"/>'
  };
  function svg(k) { return '<svg viewBox="0 0 40 40" aria-hidden="true" fill="currentColor" stroke="currentColor" stroke-width="0">' + ICON[k] + "</svg>"; }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function script(src) { return new Promise(function (ok, no) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  function line(c, p) { return { type: "Feature", properties: p || {}, geometry: { type: "LineString", coordinates: c } }; }
  function point(x, y, p) { return { type: "Feature", properties: p || {}, geometry: { type: "Point", coordinates: [x, y] } }; }
  function letter(k) { return point(k[1], k[2], { t: k[0], r: k[3], s: k[4], a: k[5], z: k[6] }); }
  function fc(a) { return { type: "FeatureCollection", features: a }; }

  var css = el("link"); css.rel = "stylesheet"; css.href = DIR + "lib/maplibre-gl.css"; document.head.appendChild(css);
  var inBook = box.dataset.book || "";
  ["click", "touchstart", "touchend"].forEach(function (n) { box.addEventListener(n, function (e) { e.stopPropagation(); }, { passive: true }); });   // taps and swipes here never turn the page

  Promise.all([import(DIR + "lib/maplibre-gl.mjs"), window.pmtiles || script(DIR + "lib/pmtiles.js"),
    fetch(DIR + "homer-map.json").then(function (r) { return r.json(); }),
    fetch(TILES + "homer-vector.pmtiles", { headers: { Range: "bytes=0-99" } }).then(function (r) { if (!r.ok) throw new Error("no tiles: " + r.status); if (r.status === 200 && r.body) r.body.cancel(); })]).then(function (r) { start(r[0].default || r[0], r[2]); })
    .catch(function (e) { if (window.console) console.warn("map", e); });

  function start(ml, d) {
    ml.addProtocol("pmtiles", new window.pmtiles.Protocol().tile);
    var stage = el("div", "hm-stage lx-map"); box.classList.add("hm-on"); box.appendChild(stage);
    var src = function (f) { return "pmtiles://" + TILES + f; };
    var map = window.homerMap = new ml.Map({
      container: stage, bounds: SEE, fitBoundsOptions: { padding: 24 }, minZoom: 3.2, maxZoom: 15,
      maxBounds: [[-6.95, 29.75], [37.85, 46.6]], attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, fadeDuration: still ? 0 : 250,
      style: { version: 8, glyphs: TILES + "fonts/{fontstack}/{range}.pbf",
        sources: {
          v: { type: "vector", url: src("homer-vector.pmtiles") },
          sea: { type: "raster", url: src("homer-sea.pmtiles"), tileSize: 512 },
          wide: { type: "raster", url: src("homer-relief.pmtiles"), tileSize: 512 },
          fine: { type: "raster", url: src("homer-relief-close.pmtiles"), tileSize: 512 },
          areas: { type: "geojson", data: areas(d) },
          legs: { type: "geojson", data: fc(d.legs.map(function (l) { return line(l.line, { sure: l.sure ? 1 : 0 }); })) },
          side: { type: "geojson", data: fc(d.side.map(function (l) { return line(l.line); })) },
          done: { type: "geojson", data: fc([]) },
          tel: { type: "geojson", data: fc(d.telemachus.map(function (l) { return line(l.line, { t: l.name }); })) },
          men: { type: "geojson", data: fc(d.menelaus.map(function (l) { return line(l.line, { t: l.name }); })) },
          lands: { type: "geojson", data: fc(d.lands.map(letter)) },
          seas: { type: "geojson", data: fc(d.seas.map(letter)) },
          stops: { type: "geojson", data: fc(d.stops.map(function (s) { return point(s.lon, s.lat, { t: s.name, sure: s.sure ? 1 : 0, n: s.n, an: s.anchor }); })) },
          alts: { type: "geojson", data: fc([].concat.apply([], d.stops.map(function (s) { return s.alt.map(function (a) { return point(a.lon, a.lat, { t: s.name + "\n" + a.name }); }); }))) },
          towns: { type: "geojson", data: fc(d.towns.map(function (t, i) { return point(t.lon, t.lat, { t: t.name, i: i, major: t.major, approx: t.approx }); })) },
          kings: { type: "geojson", data: fc(d.kings.map(function (k) { return point(k.lon, k.lat, { ships: k.ships, side: k.side, t: k.leader + (k.ships ? "\n" + k.ships + " ships" : "\n" + k.name) }); })) }
        },
        layers: base().concat(lore()) }
    });
    map.touchZoomRotate.disableRotation();
    var wide = map.getZoom();   // the title and compass belong to the whole map: step aside for a closer look
    map.on("zoom", function () { box.classList.toggle("hm-near", map.getZoom() > wide + .45); });
    map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
    map.addControl(new ml.ScaleControl({ unit: "imperial", maxWidth: 110 }), "bottom-left");
    box.appendChild(el("div", "hm-credit", '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Copernicus · EMODnet · <a href="https://pleiades.stoa.org/">Pleiades</a>'));

    furniture(map);
    var ready = false; map.on("load", function () { ready = true; });
    var pins = d.stops.map(function (s, i) {
      var b = el("button", "hm-pin" + (s.sure ? "" : " hm-guess"), svg(s.icon)); b.type = "button";
      b.setAttribute("aria-label", s.n + ". " + s.name + (s.sure ? "" : ", a rough guess")); b.title = s.name;
      b.addEventListener("click", function (e) { e.stopPropagation(); go(i, true); });
      new ml.Marker({ element: b }).setLngLat([s.lon, s.lat]).addTo(map); return b;
    });
    var sizer = function () { stage.style.setProperty("--pin", Math.max(17, Math.min(38, 19 + (map.getZoom() - 4.75) * 6)) + "px"); };
    map.on("zoom", sizer); sizer();

    /* ---- the story card ---- */
    var card = el("section", "hm-card"); card.setAttribute("aria-live", "polite"); box.appendChild(card);
    var at = -1, ship = el("div", "hm-ship", svg("ship")), shipM = null, frame = 0;
    function path(i) {                                             /* the water between stop i-1 and stop i */
      var a = d.stops[i - 1].id, b = d.stops[i].id, L = function (x, y) { var f = d.legs.filter(function (l) { return l.a === x && l.b === y; })[0]; return f ? f.line : []; };
      if (a === "underworld") return L("aeaea", "underworld").slice().reverse().concat(L("aeaea", b));
      return L(a, b);
    }
    function sail(i, then) {
      cancelAnimationFrame(frame);
      var p = path(i), n = 0, seg = [0], done = [].concat.apply([], d.stops.slice(1, i).map(function (_, k) { return path(k + 1); }));
      for (var k = 1; k < p.length; k++) { n += Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]); seg.push(n); }
      if (!shipM) { shipM = new ml.Marker({ element: ship }).setLngLat(p[0]).addTo(map); }
      var t0 = null, T = still ? 1 : Math.min(4200, 1500 + n * 260);
      (function step(t) {
        if (t0 === null) t0 = t || performance.now();
        var u = Math.min(1, ((t || t0) - t0) / T), e = u * u * (3 - 2 * u) * n, k = 1; while (k < seg.length - 1 && seg[k] < e) k++;
        var f = (e - seg[k - 1]) / (seg[k] - seg[k - 1] || 1), q = [p[k - 1][0] + (p[k][0] - p[k - 1][0]) * f, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * f];
        shipM.setLngLat(q); ship.firstChild.style.transform = p[k][0] < p[k - 1][0] ? "scaleX(-1)" : "";
        map.getSource("done").setData(line(done.concat(p.slice(0, k), [q])));
        if (u < 1) frame = requestAnimationFrame(step); else if (then) then();
      })();
    }
    function go(i, jump) {
      var s = d.stops[i], was = at; at = i; box.classList.add("hm-story");
      pins.forEach(function (b, k) { b.classList.toggle("hm-now", k === i); });
      var link = s.at && /^the-odyssey/.test(inBook) ? '<a class="hm-read" href="ch-' + s.at.slice(1, 4) + ".html#" + s.at + '">Read it in ' + esc(s.book) + " ›</a>" : '<span class="hm-read"><cite>Odyssey</cite>, ' + esc(s.book) + "</span>";
      card.innerHTML = '<button class="hm-x" aria-label="Close">×</button><p class="hm-n">' + (s.when ? esc(s.when) : "Stop " + s.n + " of " + d.stops.length) + "</p><h2>" + esc(s.name) + (s.sub ? " <small>" + esc(s.sub) + "</small>" : "") + "</h2>" +
        '<p class="hm-sure">' + (s.sure ? "A real place" : "A rough guess: nobody knows") + "</p><p>" + esc(s.say) + "</p>" + link +
        '<div class="hm-steps"><button class="hm-prev"' + (i ? "" : " disabled") + '>‹ Back</button><button class="hm-next">' + (i < d.stops.length - 1 ? "Sail on ›" : "The whole voyage ›") + "</button></div>";
      card.querySelector(".hm-x").addEventListener("click", home);
      card.querySelector(".hm-prev").addEventListener("click", function () { go(at - 1, true); });
      card.querySelector(".hm-next").addEventListener("click", function () { if (at < d.stops.length - 1) go(at + 1, false); else home(); });
      var pad = box.clientWidth > 700 ? { left: 340, top: 20, right: 20, bottom: 20 } : { left: 10, right: 10, top: 10, bottom: Math.min(300, card.offsetHeight) };
      if (i > 0 && !jump && was === i - 1) {
        var p = path(i), b = p.reduce(function (b, q) { return b.extend(q); }, new ml.LngLatBounds(p[0], p[0]));
        map.fitBounds(b, { padding: { left: pad.left + 50, right: 70, top: 70, bottom: pad.bottom + 60 }, maxZoom: 7.6, duration: still ? 0 : 1200 });
        sail(i, function () { if (at === i) fly(s, pad); });
      } else {
        if (i > 0) { cancelAnimationFrame(frame); map.getSource("done").setData(line([].concat.apply([], d.stops.slice(1, i + 1).map(function (_, k) { return path(k + 1); })))); }
        else map.getSource("done").setData(fc([]));
        if (shipM) { shipM.remove(); shipM = null; }
        fly(s, pad);
      }
    }
    function fly(s, pad) { map.easeTo({ center: [s.lon, s.lat], zoom: s.zoom, padding: pad, duration: still ? 0 : 1800 }); }
    function home() {
      cancelAnimationFrame(frame); at = -1; box.classList.remove("hm-story"); card.innerHTML = ""; if (shipM) { shipM.remove(); shipM = null; }
      pins.forEach(function (b) { b.classList.remove("hm-now"); }); map.getSource("done").setData(fc([]));
      map.setPadding({ left: 0, right: 0, top: 0, bottom: 0 }); map.fitBounds(SEE, { padding: 24, duration: still ? 0 : 1600 });
    }

    /* ---- what to show ---- */
    var bar = el("div", "hm-bar"); box.appendChild(bar);
    var begin = el("button", "hm-go", "Sail the voyage ›"); begin.type = "button"; begin.addEventListener("click", function () { go(0, true); }); bar.appendChild(begin);
    toggle("Voyage of Ulysses", true, ["glow", "guess", "alts", "legs-case", "legs", "legs-sure", "side", "done-case", "done", "stops"], function (on) { stage.classList.toggle("hm-nopins", !on); });
    toggle("Telemachus", false, ["tel", "tel-t"]);
    toggle("Menelaus", false, ["men", "men-t"]);
    toggle("Kings and ships", inBook === "the-iliad", ["ships", "ships-t"]);
    toggle("Today’s shore", false, ["shore"]);
    function toggle(name, on, ids, also) {
      var b = el("button", "hm-t", esc(name)); b.type = "button"; bar.appendChild(b);
      function set(v) { on = v; b.setAttribute("aria-pressed", String(v)); if (also) also(v); var f = function () { ids.forEach(function (id) { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", v ? "visible" : "none"); }); }; if (ready) f(); else map.once("load", f); }
      b.addEventListener("click", function () { set(!on); }); set(on);
    }
    var pop = null;
    map.on("click", function (e) {
      var f = map.queryRenderedFeatures([[e.point.x - 8, e.point.y - 8], [e.point.x + 8, e.point.y + 8]], { layers: ["dots", "towns"].filter(function (l) { return map.getLayer(l); }) })[0];
      if (pop) pop.remove(); if (!f) return;
      var t = d.towns[f.properties.i];
      pop = new ml.Popup({ className: "hm-pop", maxWidth: "270px", offset: 8 }).setLngLat([t.lon, t.lat])
        .setHTML("<strong>" + esc(t.name) + "</strong>" + (t.approx ? "<em>Site uncertain</em>" : "") + "<p>" + esc(t.about) + "</p>").addTo(map);
    });
    map.on("mousemove", "dots", function () { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", "dots", function () { map.getCanvas().style.cursor = ""; });
    if (/^#stop-/.test(location.hash)) d.stops.forEach(function (s, i) { if (s.id === location.hash.slice(6)) map.once("load", function () { go(i, true); }); });
    document.querySelectorAll("[data-stop]").forEach(function (a) { a.addEventListener("click", function (e) { e.preventDefault(); box.scrollIntoView({ block: "nearest" }); d.stops.forEach(function (s, i) { if (s.id === a.dataset.stop) go(i, true); }); }); });
  }

  function areas(d) {
    var out = [];
    d.stops.forEach(function (s) {
      (s.area || []).forEach(function (r, i) { out.push({ type: "Feature", properties: { k: i, main: 1 }, geometry: { type: "Polygon", coordinates: [r] } }); });
      s.alt.forEach(function (a) { a.area.forEach(function (r, i) { out.push({ type: "Feature", properties: { k: i, main: 0 }, geometry: { type: "Polygon", coordinates: [r] } }); }); });
    });
    return fc(out);
  }

  function base() {
    var w = function (a, b, c) { return ["interpolate", ["exponential", 1.5], ["zoom"], 4, a, 8, b, 13, c]; };
    return [
      { id: "bg", type: "background", paint: { "background-color": C.sea } },
      { id: "sea", type: "raster", source: "sea", paint: { "raster-fade-duration": 200, "raster-resampling": "linear" } },
      { id: "foam3", type: "line", source: "v", "source-layer": "coast", minzoom: 5, paint: { "line-color": C.foam, "line-width": 0.8, "line-gap-width": w(6, 20, 34), "line-opacity": 0.16, "line-blur": .4 } },
      { id: "foam2", type: "line", source: "v", "source-layer": "coast", minzoom: 4.5, paint: { "line-color": C.foam, "line-width": 0.9, "line-gap-width": w(3, 11, 20), "line-opacity": 0.28, "line-blur": .3 } },
      { id: "foam1", type: "line", source: "v", "source-layer": "coast", paint: { "line-color": C.foam, "line-width": w(1.6, 6, 10), "line-opacity": 0.38, "line-blur": w(1, 3, 5) } },
      { id: "land", type: "fill", source: "v", "source-layer": "land", paint: { "fill-color": C.land } },
      { id: "wide", type: "raster", source: "wide", paint: { "raster-fade-duration": 200 } },
      { id: "fine", type: "raster", source: "fine", minzoom: 9, paint: { "raster-fade-duration": 200, "raster-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0, 9.6, 1] } },
      { id: "lakes", type: "fill", source: "v", "source-layer": "lakes", paint: { "fill-color": ["case", ["==", ["get", "s"], 1], "#a9c4ae", "#5d9ea3"], "fill-opacity": ["case", ["==", ["get", "s"], 1], .75, 1] } },
      { id: "lakes-line", type: "line", source: "v", "source-layer": "lakes", paint: { "line-color": "#3c6f7a", "line-width": .7, "line-opacity": .7 } },
      { id: "rivers-minor", type: "line", source: "v", "source-layer": "rivers", minzoom: 8.4, filter: ["<", ["get", "r"], 2], paint: { "line-color": "#4d8f99", "line-width": ["interpolate", ["linear"], ["zoom"], 8.4, .3, 12, 1.4], "line-opacity": .75 } },
      { id: "rivers", type: "line", source: "v", "source-layer": "rivers", minzoom: 5, filter: [">=", ["get", "r"], 2], layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#40838f", "line-width": ["interpolate", ["linear"], ["zoom"], 5, ["case", ["==", ["get", "r"], 3], .7, .35], 9, ["case", ["==", ["get", "r"], 3], 1.9, 1.1], 13, 3.4], "line-opacity": .9 } },
      { id: "coast", type: "line", source: "v", "source-layer": "coast", layout: { "line-join": "round" }, paint: { "line-color": "#3a2a2a", "line-width": w(.35, .9, 1.5), "line-opacity": .72 } },
      { id: "shore", type: "line", source: "v", "source-layer": "shore", layout: { visibility: "none", "line-join": "round" }, paint: { "line-color": C.cream, "line-width": w(.8, 1.4, 2), "line-dasharray": [2, 2] } }
    ];
  }

  function lore() {
    var caps = ["Cinzel SemiBold"], ital = ["EB Garamond Italic"], serif = ["EB Garamond Medium"], out = [];
    out.push(
      { id: "glow", type: "fill", source: "areas", paint: { "fill-color": ["case", ["==", ["get", "main"], 1], "#ffd977", "#ffe9b8"], "fill-antialias": false, "fill-opacity": ["case", ["==", ["get", "main"], 1], .034, .028] } },
      { id: "guess", type: "line", source: "areas", filter: ["==", ["get", "k"], 0], layout: { "line-join": "round" }, paint: { "line-color": "#fff0c4", "line-width": 1.1, "line-dasharray": [1, 2.4], "line-opacity": .75 } },
      { id: "legs-case", type: "line", source: "legs", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#241423", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 3.4, 9, 6], "line-opacity": .28, "line-blur": 2 } },
      { id: "side", type: "line", source: "side", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": C.gold, "line-width": 1.2, "line-dasharray": [.2, 3], "line-opacity": .8 } },
      { id: "legs", type: "line", source: "legs", filter: ["==", ["get", "sure"], 0], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": C.gold, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.5, 9, 2.8], "line-dasharray": [2.2, 2.2] } },
      { id: "legs-sure", type: "line", source: "legs", filter: ["==", ["get", "sure"], 1], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": C.gold, "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.7, 9, 3] } },
      { id: "done-case", type: "line", source: "done", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#7c2314", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 4.5, 9, 7], "line-opacity": .85 } },
      { id: "done", type: "line", source: "done", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffdf8a", "line-width": ["interpolate", ["linear"], ["zoom"], 4, 2, 9, 3.4] } });
    [["tel", "#f6efe0"], ["men", "#e9a58a"]].forEach(function (x) {
      out.push({ id: x[0], type: "line", source: x[0], layout: { visibility: "none", "line-cap": "round", "line-join": "round" }, paint: { "line-color": x[1], "line-width": 2.2, "line-dasharray": [3, 1.6] } });
    });
    /* Names of lands and seas are set letter by letter in data.py and scale with the map, as on a printed sheet. */
    var show = ["interpolate", ["linear"], ["zoom"]];
    for (var z = 3; z <= 14; z += .5) show.push(z, ["max", 0, ["min", 1, ["*", 2, ["-", z, ["get", "a"]]], ["*", 1.1, ["-", ["get", "z"], z]]]]);
    var size = ["interpolate", ["exponential", 2], ["zoom"]];
    for (z = 3; z <= 14; z++) size.push(z, ["min", 250, ["*", ["get", "s"], Math.pow(2, z)]]);
    function names(id, font, ink, halo) {
      return { id: id, type: "symbol", source: id, layout: { "text-field": ["get", "t"], "text-font": font, "text-rotate": ["get", "r"], "text-rotation-alignment": "map", "text-allow-overlap": true, "text-ignore-placement": true, "text-padding": 0,
        "text-size": size },
        paint: { "text-color": ink, "text-opacity": show, "text-halo-color": halo, "text-halo-width": 1.2, "text-halo-blur": 1 } };
    }
    out.push(names("seas", ital, "#cfe8e0", "rgba(24,38,64,.35)"), names("lands", caps, "#4a2420", "rgba(247,233,196,.5)"));
    out.push({ id: "river-names", type: "symbol", source: "v", "source-layer": "rivers", minzoom: 7.4, filter: ["has", "h"],
      layout: { "symbol-placement": "line", "symbol-spacing": 420, "text-field": ["get", "h"], "text-font": ital, "text-size": ["interpolate", ["linear"], ["zoom"], 7.4, 11.5, 12, 17], "text-letter-spacing": .06, "text-offset": [0, -.55], "text-max-angle": 40 },
      paint: { "text-color": "#1f5563", "text-halo-color": "rgba(236,226,184,.75)", "text-halo-width": 1.3 } });
    out.push({ id: "dots", type: "circle", source: "towns", minzoom: 6, filter: ["any", ["==", ["get", "major"], 1], [">=", ["zoom"], 8]],
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, ["case", ["==", ["get", "major"], 1], 2.2, 1.4], 11, ["case", ["==", ["get", "major"], 1], 5, 3.6]], "circle-color": ["case", ["==", ["get", "approx"], 1], "rgba(253,243,220,.55)", C.cream], "circle-stroke-color": C.ink, "circle-stroke-width": ["case", ["==", ["get", "approx"], 1], .8, 1.3] } });
    out.push({ id: "towns", type: "symbol", source: "towns", minzoom: 6, filter: ["any", ["==", ["get", "major"], 1], [">=", ["zoom"], 8.3]],
      layout: { "text-field": ["get", "t"], "text-font": serif, "text-size": ["interpolate", ["linear"], ["zoom"], 6, 11.5, 11, ["case", ["==", ["get", "major"], 1], 19, 15.5]], "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": .55, "text-justify": "auto", "symbol-sort-key": ["-", 2, ["get", "major"]], "text-max-width": 9 },
      paint: { "text-color": C.ink, "text-halo-color": "rgba(250,240,212,.82)", "text-halo-width": 1.5, "text-halo-blur": .4 } });
    out.push({ id: "alts", type: "symbol", source: "alts", layout: { "text-field": ["get", "t"], "text-font": ital, "text-size": ["interpolate", ["linear"], ["zoom"], 4, 10.5, 9, 16], "text-line-height": 1.05 }, minzoom: 5, paint: { "text-color": "#fff3cf", "text-halo-color": "rgba(60,26,34,.75)", "text-halo-width": 1.4 } });
    out.push({ id: "stops", type: "symbol", source: "stops", minzoom: 4.3,
      layout: { "text-field": ["get", "t"], "text-font": caps, "text-size": ["interpolate", ["linear"], ["zoom"], 4.3, 10.5, 9, 18], "text-anchor": ["get", "an"], "text-offset": ["match", ["get", "an"], "left", ["literal", [1.55, 0]], "right", ["literal", [-1.55, 0]], "top", ["literal", [0, 1.25]], "bottom", ["literal", [0, -1.25]], "top-left", ["literal", [1.1, .35]], "bottom-left", ["literal", [.85, -.85]], "bottom-right", ["literal", [-.85, -.85]], ["literal", [-.85, .85]]], "text-justify": "auto", "text-max-width": 11, "text-line-height": 1.05, "text-allow-overlap": true },
      paint: { "text-color": "#fff6df", "text-halo-color": "rgba(58,22,30,.88)", "text-halo-width": 1.7, "text-halo-blur": .3 } });
    [["tel", "#fffaf0"], ["men", "#ffe3d6"]].forEach(function (x) {
      out.push({ id: x[0] + "-t", type: "symbol", source: x[0], layout: { visibility: "none", "symbol-placement": "line-center", "text-field": ["get", "t"], "text-font": ital, "text-size": 14, "text-offset": [0, -.8], "text-max-angle": 80 }, paint: { "text-color": x[1], "text-halo-color": "rgba(40,20,40,.8)", "text-halo-width": 1.4 } });
    });
    var troy = ["==", ["get", "side"], "trojan"];
    out.push({ id: "ships", type: "circle", source: "kings", layout: { visibility: "none" }, paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["+", 2, ["/", ["sqrt", ["get", "ships"]], 2]], 9, ["+", 6, ["*", ["sqrt", ["get", "ships"]], 2.4]]], "circle-color": ["case", troy, "#5b3a78", C.clay], "circle-opacity": .5, "circle-stroke-color": C.cream, "circle-stroke-width": 1.2 } });
    out.push({ id: "ships-t", type: "symbol", source: "kings", minzoom: 5.2, layout: { visibility: "none", "text-field": ["get", "t"], "text-font": serif, "text-size": ["interpolate", ["linear"], ["zoom"], 5.2, 11, 9, 16], "text-line-height": 1.1, "text-max-width": 11, "symbol-sort-key": ["-", 0, ["get", "ships"]], "text-variable-anchor": ["center", "left", "right", "top", "bottom"], "text-radial-offset": .8 },
      paint: { "text-color": "#fff6df", "text-halo-color": ["case", troy, "rgba(52,28,76,.92)", "rgba(88,28,20,.92)"], "text-halo-width": 1.8 } });
    return out;
  }

  /* Title, compass, and the Greek key around the edge. */
  function furniture() {
    box.appendChild(el("div", "hm-title", "<strong>The World of Homer</strong><span>as it was about 1200 BCE</span>"));
    var c = '<svg viewBox="-50 -50 100 100" aria-hidden="true"><circle r="33" fill="none" stroke="currentColor" stroke-width=".8"/><circle r="30" fill="none" stroke="currentColor" stroke-width=".4"/>';
    for (var i = 0; i < 16; i++) { var a = i * 22.5, L = i % 4 === 0 ? 42 : i % 2 === 0 ? 29 : 20, w = i % 4 === 0 ? 7 : i % 2 === 0 ? 5 : 3; c = c + '<g transform="rotate(' + a + ')"><path d="M0 ' + -L + "L" + w + " " + -w + 'L0 0z" fill="currentColor"/><path d="M0 ' + -L + "L" + -w + " " + -w + 'L0 0z" fill="none" stroke="currentColor" stroke-width=".7"/></g>'; }
    box.appendChild(el("div", "hm-rose", c + "</svg>"));
    ["t", "b", "l", "r"].forEach(function (s) { var k = el("div", "hm-key hm-key-" + s); k.setAttribute("aria-hidden", "true"); box.appendChild(k); });
    var f = el("button", "hm-full", "⤢"); f.type = "button"; f.setAttribute("aria-label", "Fill the screen"); f.title = "Fill the screen";
    f.addEventListener("click", function () { var on = box.classList.toggle("hm-max"); f.setAttribute("aria-label", on ? "Leave full screen" : "Fill the screen"); setTimeout(function () { window.homerMap.resize(); }, 30); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && box.classList.contains("hm-max")) f.click(); });
    box.appendChild(f);
  }
})();
