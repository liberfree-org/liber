/* The journey: a first-cut UI for The Journals of Lewis and Clark.
   Fly over the route, scrub the calendar, land on a day to read (or hear) the journals.
   Content comes from route.json (camps by date) and the book's own chapter pages (the text),
   so other UI models can reuse the same content. Plain on purpose.
   MIT licence, The Liber contributors. Map data © OpenStreetMap contributors (ODbL). */
import * as ML from "../map/lib/maplibre-gl.mjs";
const maplibregl = ML.default || ML;

const $ = (id) => document.getElementById(id);
const CELL = 44;                       // calendar cell width, px
const START = Date.UTC(1804, 4, 14);   // first journal day
const END = Date.UTC(1806, 8, 26);     // last journal day
const DAY = 86400000;
const NDAYS = Math.round((END - START) / DAY) + 1;
const Z_SKY = 5.0, Z_GROUND = 12.4;
const WHO = { clark: "Clark", lewis: "Lewis", ordway: "Ordway", gass: "Gass", whitehouse: "Whitehouse", "lewis-and-clark": "Lewis and Clark", "clark-and-whitehouse": "Clark and Whitehouse" };
const MONTHS = "January February March April May June July August September October November December".split(" ");

const iso = (i) => new Date(START + i * DAY).toISOString().slice(0, 10);
const idx = (s) => Math.round((Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) - START) / DAY);
const nice = (s) => { const d = new Date(s + "T12:00:00Z"); return d.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }) + ", " + d.getUTCDate() + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear(); };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const [route, basemap, coast] = await Promise.all([
  fetch("route.json").then((r) => r.json()),
  fetch("../map/basemap.json").then((r) => r.json()).catch(() => []),
  fetch("../map/coast.geojson").then((r) => r.json()).catch(() => null),
]);

/* ---------- content lookups ---------- */
const byDate = {}; route.all.forEach((d) => (byDate[d.date] = d));
const mapped = {}; route.days.forEach((d) => (mapped[d.date] = d));
const m0 = idx(route.range[0]), m1 = idx(route.range[1]);
const river = route.river;              // [lon,lat] every 2 km from Fort Mandan
const kmAt = (f) => {                   // river km at fractional day index f (clamped to the mapped range)
  f = clamp(f, m0, m1);
  const a = mapped[iso(Math.floor(f))], b = mapped[iso(Math.ceil(f))];
  return a.km + (b.km - a.km) * (f - Math.floor(f));
};
const posAt = (km) => {
  const t = clamp(km / 2, 0, river.length - 1), i = Math.floor(t), j = Math.min(i + 1, river.length - 1), u = t - i;
  return [river[i][0] + (river[j][0] - river[i][0]) * u, river[i][1] + (river[j][1] - river[i][1]) * u];
};
const heading = (km) => {
  const a = posAt(km - 12), b = posAt(km + 12);
  const y = (b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), x = b[1] - a[1];
  return (Math.atan2(y, x) * 180) / Math.PI;
};

/* ---------- map ---------- */
const tiles = "/tiles/world.pmtiles";
maplibregl.addProtocol("pmtiles", new window.pmtiles.Protocol().tile);
const style = {
  version: 8,
  glyphs: new URL("/tiles/fonts/", location.href).href + "{fontstack}/{range}.pbf",
  sources: {
    coast: { type: "geojson", data: coast || { type: "FeatureCollection", features: [] }, attribution: "Natural Earth" },
    protomaps: { type: "vector", url: "pmtiles://" + new URL(tiles, location.href).href,
      attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · <a href="https://protomaps.com">Protomaps</a>' },
    dem: { type: "raster-dem", tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"], encoding: "terrarium",
      tileSize: 256, maxzoom: 12, attribution: '<a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>' },
    river: { type: "geojson", data: { type: "Feature", geometry: { type: "LineString", coordinates: river } } },
    lewis: { type: "geojson", data: { type: "Feature", geometry: { type: "LineString", coordinates: route.tracks["lewis-1806"].line } } },
    trail: { type: "geojson", data: { type: "Feature", geometry: { type: "LineString", coordinates: [river[0], river[0]] } } },
    camps: { type: "geojson", data: { type: "FeatureCollection", features: route.days.map((d) => ({ type: "Feature", properties: { date: d.date }, geometry: { type: "Point", coordinates: d.camp } })) } },
    places: { type: "geojson", data: { type: "FeatureCollection", features: route.places.map((p) => ({ type: "Feature", properties: { name: p.name, from: p.from }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } })) } },
  },
  layers: [
    { id: "sea", type: "background", paint: { "background-color": "#bfd3d6" } },
    { id: "coast", type: "fill", source: "coast", paint: { "fill-color": "#f3ecdc" } },
  ],
};
basemap.forEach((l) => { if (l.id !== "background") style.layers.push(l); });
style.layers.push(
  { id: "hillshade", type: "hillshade", source: "dem", paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": "#5b4a3a" } },
  { id: "river-ahead", type: "line", source: "river", layout: { "line-cap": "round" }, paint: { "line-color": "#7a2e2a", "line-width": 2, "line-opacity": 0.35, "line-dasharray": [2, 2] } },
  { id: "lewis", type: "line", source: "lewis", layout: { "line-cap": "round", visibility: "none" }, paint: { "line-color": "#2f5d7a", "line-width": 3, "line-opacity": 0.8 } },
  { id: "trail", type: "line", source: "trail", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#7a2e2a", "line-width": ["interpolate", ["linear"], ["zoom"], 5, 3, 12, 6] } },
  { id: "camps", type: "circle", source: "camps", minzoom: 7, paint: { "circle-radius": 3, "circle-color": "#fff", "circle-stroke-color": "#7a2e2a", "circle-stroke-width": 1.5 } },
  { id: "places", type: "circle", source: "places", paint: { "circle-radius": 5, "circle-color": "#7a2e2a", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } },
  { id: "place-names", type: "symbol", source: "places", layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Medium"], "text-size": 12,
    "text-offset": [0, 1.1], "text-anchor": "top", "text-max-width": 9, "text-optional": true }, paint: { "text-color": "#4a1d1a", "text-halo-color": "#fff", "text-halo-width": 1.5 } },
);

const map = new maplibregl.Map({
  container: "map", style, center: posAt(0), zoom: Z_SKY, pitch: 30, maxPitch: 75,
  attributionControl: { compact: true }, maxBounds: [[-130, 35], [-85, 55]],
});
let terrainOn = true;
const setTerrain = () => {
  map.setTerrain(terrainOn ? { source: "dem", exaggeration: 1.6 } : null);
  map.setLayoutProperty("hillshade", "visibility", terrainOn ? "visible" : "none");
  $("b3d").setAttribute("aria-pressed", String(terrainOn));
};
map.on("load", () => { setTerrain(); try { map.setSky({ "sky-color": "#c9dbe6", "horizon-color": "#efe6d2", "sky-horizon-blend": 0.6 }); } catch (e) {} });
$("b3d").onclick = () => { terrainOn = !terrainOn; setTerrain(); };

const marker2 = new maplibregl.Marker({ element: Object.assign(document.createElement("div"), { className: "camp-marker lewis", title: "Lewis" }) }).setLngLat(posAt(0));
const L2 = route.tracks["lewis-1806"], l0 = idx(L2.from), l1 = idx(L2.to);
let lewisShown = false;
function lewisAt(f) {
  if (f < l0 || f > l1) return null;
  const a = mapped[iso(Math.floor(f))]?.lewis, b = mapped[iso(Math.ceil(f))]?.lewis || a;
  if (!a) return null;
  const u = f - Math.floor(f);
  return [a.camp[0] + (b.camp[0] - a.camp[0]) * u, a.camp[1] + (b.camp[1] - a.camp[1]) * u];
}
const marker = new maplibregl.Marker({ element: Object.assign(document.createElement("div"), { className: "camp-marker" }) }).setLngLat(posAt(0)).addTo(map);

/* ---------- calendar ribbon ---------- */
const ribbon = $("ribbon");
const beasts = route.pictures?.animals?.animals || [];
const beastDays = {};
beasts.forEach((a) => (beastDays[a.date] = (beastDays[a.date] || []).concat({ ...a,
  cap: `${a.title}. ${route.pictures.animals.credit}, plate ${a.plate}.` })));
(route.pictures?.woodcuts?.woodcuts || []).forEach((a) => (beastDays[a.date] = [{ ...a,
  cap: `“${a.title}.” ${route.pictures.woodcuts.credit}.` }].concat(beastDays[a.date] || [])));
(route.pictures?.plates?.items || []).forEach((a) => (beastDays[a.date] = (beastDays[a.date] || []).concat({ ...a,
  cap: `${a.title}. ${a.credit}.` })));
{
  const parts = ['<span class="pad"></span>'];
  for (let i = 0; i < NDAYS; i++) {
    const s = iso(i), d = new Date(START + i * DAY), j = byDate[s];
    const cls = ["day", j ? "" : "none", mapped[s] ? "" : "off", beastDays[s] ? "beast" : ""].join(" ");
    const mon = d.getUTCDate() === 1 || i === 0 ? `<span class="mon">${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}</span>` : "";
    const dots = j ? j.who.map((w) => `<i class="${esc(w.toLowerCase().split(" ")[0])}"></i>`).join("") : "";
    parts.push(`<span class="${cls}" data-i="${i}">${mon}${d.getUTCDate()}<span class="wd">${"SMTWTFS"[d.getUTCDay()]}</span><span class="dots">${dots}</span></span>`);
  }
  parts.push('<span class="pad"></span>');
  ribbon.innerHTML = parts.join("");
}
const sizePads = () => ribbon.querySelectorAll(".pad").forEach((p) => (p.style.width = ribbon.clientWidth / 2 - CELL / 2 + "px"));
sizePads();
addEventListener("resize", sizePads);
const fNow = () => ribbon.scrollLeft / CELL;
const goTo = (i, smooth) => ribbon.scrollTo({ left: i * CELL, behavior: smooth ? "smooth" : "auto" });
ribbon.addEventListener("click", (e) => {
  const c = e.target.closest(".day"); if (!c) return;
  const i = +c.dataset.i; goTo(i, true);
  setTimeout(() => land(i), 450);
});

/* ---------- following the calendar ---------- */
let landed = false, curDay = -1, raf = 0, altUser = false;
const zoomFromAlt = (v) => Z_SKY + ((Z_GROUND - Z_SKY) * v) / 100;
const pitchFromZoom = (z) => clamp(25 + ((z - Z_SKY) / (Z_GROUND - Z_SKY)) * 45, 0, 72);
function follow() {
  raf = 0;
  const f = fNow(), km = kmAt(f), p = posAt(km), z = map.getZoom();
  const n = Math.max(2, Math.floor(km / 2) + 1);
  map.getSource("trail")?.setData({ type: "Feature", geometry: { type: "LineString", coordinates: river.slice(0, n).concat([p]) } });
  marker.setLngLat(p);
  const lp = lewisAt(f);
  if (lp) marker2.setLngLat(lp);
  if (!!lp !== lewisShown) {
    lewisShown = !!lp;
    lewisShown ? marker2.addTo(map) : marker2.remove();
    if (map.getLayer("lewis")) map.setLayoutProperty("lewis", "visibility", lewisShown ? "visible" : "none");
  }
  if (!landed && !flying) {
    const w = clamp((z - 7) / 3, 0, 1);  // north up from the sky, heading up near the ground
    map.jumpTo({ center: p, bearing: w * heading(km) });
  }
  const i = Math.round(f);
  if (i !== curDay) {
    curDay = i;
    ribbon.querySelector(".day.cur")?.classList.remove("cur");
    ribbon.querySelector(`.day[data-i="${i}"]`)?.classList.add("cur");
    tabLinks(i);
    if (landed) { clearTimeout(follow.t); follow.t = setTimeout(() => land(curDay), 250); }
  }
}
ribbon.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(follow); }, { passive: true });

/* ---------- layer buttons: open the book on the calendar's day ---------- */
const dayPlace = (i) => {             // the book page for day i: its entries, its camp, else the nearest day before that has one
  for (let k = clamp(i, 0, NDAYS - 1); k >= 0; k--) { const d = byDate[iso(k)] || mapped[iso(k)]; if (d && d.ch) return d; }
  return null;
};
function tabLinks(i) {
  const d = dayPlace(i);
  document.querySelectorAll(".tabs .tab:not([data-tab=map])").forEach((a) => {
    const t = a.dataset.tab;
    a.href = d ? `../ch-${String(d.ch).padStart(3, "0")}.html${t === "text" ? "" : "?tab=" + t}#d${d.date}` : "../contents.html";
  });
}
document.querySelector('.tabs [data-tab="map"]').addEventListener("click", (e) => { e.preventDefault(); if (landed) takeOff(false); });

/* ---------- altitude ---------- */
let flying = false;
$("alt").addEventListener("input", (e) => {
  const z = zoomFromAlt(+e.target.value);
  altUser = true;
  map.jumpTo({ zoom: z, pitch: pitchFromZoom(z) });
  if (z > Z_GROUND - 0.3 && !landed) land(curDay);
  if (z < Z_GROUND - 2 && landed) takeOff(true);
});
map.on("zoomend", () => { if (!altUser) $("alt").value = Math.round(((map.getZoom() - Z_SKY) / (Z_GROUND - Z_SKY)) * 100); altUser = false; });

function fly(opts) {
  flying = true;
  map.flyTo({ ...opts, essential: true, duration: opts.duration || 2200 });
  map.once("moveend", () => { flying = false; });
}
function land(i) {
  landed = true;
  $("land").hidden = true;
  const s = iso(i);
  showScene(i);
  if (mapped[s]) {
    // keep the camp in the strip of map left above the journal sheet
    const km = kmAt(i), top = innerHeight - $("scene").getBoundingClientRect().top;
    fly({ center: posAt(km), zoom: Z_GROUND - 0.4, pitch: 62, bearing: heading(km), padding: { top: 40, bottom: Math.max(0, top - 40), left: 0, right: 0 } });
  }
}
function takeOff(fromSlider) {
  landed = false; stopReading();
  $("scene").hidden = true; $("land").hidden = false;
  if (fromSlider) map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
  if (!fromSlider) fly({ center: posAt(kmAt(fNow())), zoom: 6.2, pitch: 35, bearing: 0, duration: 1800, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
}
$("land").onclick = () => land(Math.round(fNow()));
$("up").onclick = () => takeOff(false);
$("prev").onclick = () => { goTo(curDay - 1, true); };
$("next").onclick = () => { goTo(curDay + 1, true); };

/* ---------- the ground scene: journals for one day ---------- */
const chapters = {};
function chapter(n) {
  if (!chapters[n]) chapters[n] = fetch(`../ch-${String(n).padStart(3, "0")}.html`).then((r) => r.text()).then((t) => new DOMParser().parseFromString(t, "text/html"));
  return chapters[n];
}
let entries = [], voice = 0, sceneDay = -1, pics = [], picAt = 0;
function showPic() {
  const fig = $("spic"), p = pics[picAt];
  fig.hidden = !p; if (!p) return;
  fig.classList.remove("big");
  fig.querySelector("img").src = "../" + p.file;
  fig.querySelector("img").alt = p.alt;
  $("spcap").textContent = p.cap;
  $("spnote").hidden = !p.note;
  if (p.note) $("spnote").innerHTML = esc(p.note) + ' <span class="ai">Note by Claude (AI).</span>';
  $("spnext").hidden = pics.length < 2;
  $("spnext").textContent = `Picture ${picAt + 1} of ${pics.length} ›`;
}
async function showScene(i) {
  const s = iso(i), j = byDate[s], m = mapped[s];
  sceneDay = i; stopReading();
  $("scene").hidden = false;
  $("sdate").textContent = nice(s);
  let pl = m ? (m.label || "Approximate camp") : "";
  if (m && m.lewis) pl = "Clark: " + (m.label || "approximate camp") + " · Lewis: " + (m.lewis.label || "approximate camp");
  $("splace").textContent = pl;
  // pictures for the day: the animals first described today, then a Bodmer plate for the stretch
  pics = (beastDays[s] || []).map((a) => ({ file: a.file, alt: a.title, cap: a.cap, note: a.note }));
  const bp = (route.pictures?.pictures || []).find((x) => x.from <= s && s <= x.to);
  if (bp) pics.push({ file: bp.file, alt: bp.title, cap: `${bp.title}. ${route.pictures.artist}, ${bp.year}, some thirty years after the Corps passed.` });
  picAt = 0; showPic();
  const cm = (route.pictures?.maps?.maps || []).find((x) => !x.number.startsWith("14") && x.from <= s && s <= x.to)
    || (route.pictures?.maps?.maps || []).find((x) => x.from <= s && s <= x.to);
  $("cmap").hidden = !cm;
  $("cmap").onclick = () => {
    $("mvtitle").textContent = `Clark’s map ${cm.number}: ${cm.title}`;
    $("mvimg").src = "../" + cm.file; $("mvimg").alt = cm.title;
    $("mvcredit").textContent = cm.credit || `William Clark, ${cm.year || 1805}, from Thwaites’s Atlas (1905). Public domain.`;
    $("mapview").classList.remove("zoom"); $("mapview").hidden = false;
  };
  const place = (m && m.place ? route.places.find((p) => p.id === m.place) : null)
    || route.places.find((p) => p.track === "lewis-1806" && p.from === s);
  const note = $("snote");
  if (place && place.from === s) {
    note.hidden = false;
    note.innerHTML = esc(place.about) + '<span class="ai">Note by Claude (AI), not yet reviewed.</span>';
  } else note.hidden = true;
  $("voices").innerHTML = ""; $("stext").innerHTML = "";
  if (!j) { $("stext").innerHTML = '<p class="empty">No one wrote in the journals today.</p>'; $("inbook").hidden = true; entries = []; return; }
  $("inbook").hidden = false;
  $("inbook").href = `../ch-${String(j.ch).padStart(3, "0")}.html#${j.h}`;
  const doc = await chapter(j.ch);
  if (sceneDay !== i) return;
  const sec = doc.getElementById("d" + s);
  entries = sec ? [...sec.querySelectorAll("article.entry")] : [];
  const count = {};
  entries.forEach((a) => (count[a.dataset.who] = (count[a.dataset.who] || 0) + 1));
  const seen = {};
  $("voices").innerHTML = entries.map((a, k) => {
    const w = a.dataset.who; seen[w] = (seen[w] || 0) + 1;
    const label = (WHO[w] || w) + (count[w] > 1 ? " " + seen[w] : "");
    return `<button type="button" role="tab" data-k="${k}" aria-pressed="${k === 0}">${esc(label)}</button>`;
  }).join("");
  voice = 0; renderEntry();
}
function renderEntry() {
  const a = entries[voice];
  $("stext").innerHTML = a ? [...a.querySelectorAll("p")].map((p) => `<p data-id="${p.id}">${p.innerHTML}</p>`).join("") : "";
  $("stext").scrollTop = 0;
  $("voices").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.k === voice)));
}
$("mvclose").onclick = () => ($("mapview").hidden = true);
$("mvzoom").onclick = () => $("mapview").classList.toggle("zoom");
$("spic").querySelector("img").addEventListener("click", () => $("spic").classList.toggle("big"));
$("spnext").onclick = () => { picAt = (picAt + 1) % pics.length; showPic(); };
$("voices").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; stopReading(); voice = +b.dataset.k; renderEntry(); });

/* ---------- read aloud (device voice) ---------- */
const synth = window.speechSynthesis;
let reading = false;
function speakEntry(done) {
  if (!synth) return done && done();
  const ps = [...$("stext").querySelectorAll("p")];
  let k = 0; reading = true; $("read").textContent = "■ Stop";
  const next = () => {
    ps.forEach((p) => p.classList.remove("reading"));
    if (!reading || k >= ps.length) { reading = false; $("read").textContent = "▶ Read to me"; return done && done(); }
    const p = ps[k++]; p.classList.add("reading"); p.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const u = new SpeechSynthesisUtterance(p.textContent); u.lang = "en-US"; u.rate = 0.95;
    u.onend = next; u.onerror = next; synth.speak(u);
  };
  next();
}
function stopReading() { reading = false; if (synth) synth.cancel(); $("read").textContent = "▶ Read to me"; }
$("read").onclick = () => (reading ? stopReading() : speakEntry());

/* ---------- travel: play through the days ---------- */
let playing = false, voiceOn = false;
$("bvoice").onclick = () => { voiceOn = !voiceOn; $("bvoice").setAttribute("aria-pressed", String(voiceOn)); };
function step() {
  if (!playing) return;
  const i = Math.round(fNow()) + 1;
  if (i >= NDAYS) return stopPlay();
  // glide one day along the ribbon; the map follows
  const from = ribbon.scrollLeft, to = i * CELL, t0 = performance.now(), dur = voiceOn ? 1200 : 1600;
  const anim = (t) => {
    if (!playing) return;
    const u = Math.min(1, (t - t0) / dur);
    ribbon.scrollLeft = from + (to - from) * u;
    if (u < 1) return requestAnimationFrame(anim);
    if (voiceOn && byDate[iso(i)]) {
      landed = false;
      showScene(i).then(() => speakEntry(() => setTimeout(step, 400)));
    } else setTimeout(step, voiceOn ? 500 : 60);
  };
  requestAnimationFrame(anim);
}
function stopPlay() { playing = false; $("play").textContent = "▶"; stopReading(); }
$("play").onclick = () => {
  if (playing) return stopPlay();
  playing = true; $("play").textContent = "❚❚";
  if (!voiceOn) { $("scene").hidden = true; landed = false; $("land").hidden = false; }
  if (map.getZoom() > 9) fly({ zoom: 7.6, pitch: 55, duration: 1200 });
  step();
};

/* ---------- open: deep link, or "Today in 1805" ---------- */
function start(i, open) {
  goTo(i); curDay = -1; follow();
  if (open) land(i);
}
const hash = location.hash.slice(1);
if (/^\d{4}-\d\d-\d\d$/.test(hash) && idx(hash) >= 0 && idx(hash) < NDAYS) start(idx(hash), true);
else {
  start(idx(`1805-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`), false);
  const now = new Date(), y = 1805, s = `${y}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const j = byDate[s];
  if (j) {
    $("tyear").textContent = y + " · " + (now.getFullYear() - y) + " years ago";
    $("tdate").textContent = nice(s);
    $("twho").textContent = "Written by " + (j.who.length > 1 ? j.who.slice(0, -1).join(", ") + " and " + j.who.at(-1) : j.who[0]);
    $("tnote").textContent = mapped[s] && mapped[s].label ? "They were at " + mapped[s].label + "." : "";
    $("today").hidden = false;
    chapter(j.ch).then((doc) => {
      const p = doc.getElementById("d" + s)?.querySelector("article.entry p");
      const words = p ? p.textContent.split(/\s+/) : [];
      $("tquote").textContent = words.slice(0, 60).join(" ") + (words.length > 60 ? " …" : "");
    });
    $("tread").onclick = () => { $("today").hidden = true; start(idx(s), true); };
    $("tgo").onclick = () => { $("today").hidden = true; start(0, false); fly({ center: posAt(0), zoom: Z_SKY + 0.6, pitch: 40 }); };
  }
}
