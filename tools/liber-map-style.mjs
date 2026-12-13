// Builds the "paper" basemap layers for Liber story maps from @protomaps/basemaps.
// Usage: npm i @protomaps/basemaps && node tools/liber-map-style.mjs > books/<book>/map/basemap.json
// A quiet paper map: land, water, parks, then (as you zoom in) roads, railways, buildings and place
// names in muted inks, so the story's own places (drawn by the reader) stay the loudest thing.
// Labels need glyphs: the reader points MapLibre at /tiles/fonts/{fontstack}/{range}.pbf (Noto Sans, OFL).
// Left out: points of interest, road shields, one-way arrows and house numbers (they need a sprite or add noise).
import { layers, namedFlavor } from "@protomaps/basemaps";
const light = namedFlavor("light");
const ink = "#6b5d4f", road = "#fbf7ee", casing = "#d4c4a6";
const paper = {
  ...light,
  background: "#efe6d2", earth: "#f3ecdc",
  water: "#bfd3d6",
  park_a: "#e4e3c6", park_b: "#e4e3c6", wood_a: "#dfe0c0", wood_b: "#dfe0c0",
  scrub_a: "#e8e4c8", scrub_b: "#e8e4c8", glacier: "#f6f3ea", sand: "#efe3c4", beach: "#efe3c4",
  hospital: "#f3ecdc", industrial: "#ebe3d0", school: "#f3ecdc", zoo: "#f3ecdc", military: "#f3ecdc",
  pedestrian: "#f3ecdc", aerodrome: "#ebe3d0", runway: "#e2d8c4", pier: "#f3ecdc",
  landcover: { ...light.landcover,
    grassland: "#ece6cc", barren: "#efe6d2", urban_area: "#e9dfca", farmland: "#efe8d3",
    glacier: "#f6f3ea", scrub: "#e8e4c8", forest: "#dfe0c0" },
  boundaries: "#b9a98c",
  buildings: "#e3d7c1",
  tunnel_other_casing: casing, tunnel_minor_casing: casing, tunnel_link_casing: casing, tunnel_major_casing: casing, tunnel_highway_casing: casing,
  tunnel_other: "#f6f0e2", tunnel_minor: "#f6f0e2", tunnel_link: "#f6f0e2", tunnel_major: "#f6f0e2", tunnel_highway: "#efdcb4",
  minor_service_casing: casing, minor_casing: casing, link_casing: casing, major_casing_late: casing, highway_casing_late: "#c9a86f",
  major_casing_early: casing, highway_casing_early: "#c9a86f",
  other: road, minor_service: road, minor_a: road, minor_b: road, link: road, major: road, highway: "#e6c88f",
  railway: "#a8998a",
  bridges_other_casing: casing, bridges_minor_casing: casing, bridges_link_casing: casing, bridges_major_casing: casing, bridges_highway_casing: "#c9a86f",
  bridges_other: road, bridges_minor: road, bridges_link: road, bridges_major: road, bridges_highway: "#e6c88f",
  roads_label_minor: "#8a7b6b", roads_label_minor_halo: "#f8f3e8", roads_label_major: "#7a6b5b", roads_label_major_halo: "#f8f3e8",
  ocean_label: "#6f8f95", subplace_label: "#8a7b6b", subplace_label_halo: "#f8f3e8",
  city_label: ink, city_label_halo: "#f8f3e8", state_label: "#a2937f", state_label_halo: "#f8f3e8", country_label: "#9a8a74",
};
const drop = /^(pois|roads_shields|roads_oneway|address_label)$/;
const out = layers("protomaps", paper, { lang: "en" }).filter(l => !drop.test(l.id));
for (const l of out) if (l.layout) { delete l.layout["icon-image"]; delete l.layout["icon-size"]; } /* town dots need a sprite */
for (const l of out) if (l.id === "boundaries_country") l.paint = { "line-color": "#b9a98c", "line-width": 1, "line-dasharray": [3, 2] };
for (const l of out) if (l.id === "boundaries") l.paint = { "line-color": "#cbbda3", "line-width": 0.8, "line-dasharray": [2, 2] }; /* states, provinces, counties */
process.stdout.write(JSON.stringify(out));
