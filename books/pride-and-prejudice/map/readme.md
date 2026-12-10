# Story map

- `liber-map.js` (MIT): draws `../layers/places.json` with MapLibre. Loaded by `liber.js` only when a reader opens a map.
- `basemap.json`: the "paper" map style (no labels, no modern roads), built by `tools/liber-map-style.mjs` from `@protomaps/basemaps` (BSD-3-Clause).
- `coast.geojson`: coastline of Great Britain and nearby coasts from Natural Earth 1:10m land (public domain). Drawn first, so a map still shows if the tiles can't load (offline, blocked).
- Tiles: OpenStreetMap data via Protomaps, © OpenStreetMap contributors, ODbL. The tile file is set in `places.json` under `basemap.pmtiles`.

Licences are kept apart on purpose: the places layer (positions and notes) is CC BY 4.0 and does not use OpenStreetMap data, so it is not share-alike. Only the tiles are ODbL, and they carry their own attribution on the map.
