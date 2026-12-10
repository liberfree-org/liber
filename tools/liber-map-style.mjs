// Builds the "paper" basemap layers for Liber story maps from @protomaps/basemaps.
// Usage: npm i @protomaps/basemaps && node tools/liber-map-style.mjs > books/<book>/map/basemap.json
// No labels (story places are drawn by the reader), no modern roads, rail, airports or buildings.
import { layers, namedFlavor } from "@protomaps/basemaps";
const paper = {
  ...namedFlavor("light"),
  background: "#efe6d2", earth: "#f3ecdc",
  water: "#bfd3d6",
  park_a: "#e4e3c6", park_b: "#e4e3c6", wood_a: "#dfe0c0", wood_b: "#dfe0c0",
  scrub_a: "#e8e4c8", scrub_b: "#e8e4c8", glacier: "#f6f3ea", sand: "#efe3c4", beach: "#efe3c4",
  hospital: "#f3ecdc", industrial: "#ebe3d0", school: "#f3ecdc", zoo: "#f3ecdc", military: "#f3ecdc",
  pedestrian: "#f3ecdc", aerodrome: "#f3ecdc",
  landcover: { ...namedFlavor("light").landcover,
    grassland: "#ece6cc", barren: "#efe6d2", urban_area: "#e9dfca", farmland: "#efe8d3",
    glacier: "#f6f3ea", scrub: "#e8e4c8", forest: "#dfe0c0" },
  boundaries: "#b9a98c",
};
const drop = /^(roads_|landuse_(runway|aerodrome|hospital|school|industrial|pier|pedestrian|zoo)|buildings|boundaries$)/;
const out = layers("protomaps", paper).filter(l => !drop.test(l.id));
for (const l of out) if (l.id === "boundaries_country") l.paint = { "line-color": "#b9a98c", "line-width": 1, "line-dasharray": [3, 2] };
process.stdout.write(JSON.stringify(out));
