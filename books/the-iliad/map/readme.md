# Story map

- `liber-map.js` (MIT): draws `../layers/places.json` with MapLibre. Loaded by `liber.js` only when a reader opens a map.
- `basemap.json`: the Bronze Age style of the small map (land, lakes, rivers), from `tools/homer/map/basemap.json`. It draws `/tiles/homer-vector.pmtiles`.
- `homer-map.json`: stops, routes, towns, and names for The World of Homer (`../homer-map.html`), made by `tools/homer/map/data.py`. CC BY 4.0.
- `cinzel.woff2`, `garamond.woff2`, `garamond-italic.woff2`: Cinzel and EB Garamond, SIL Open Font License 1.1.
- `coast.geojson`: world coastline from Natural Earth 1:50m land, rounded to 0.01° (public domain). Drawn first, so a map still shows if the tiles can't load (offline, blocked).
- Tiles: `/tiles/homer-*.pmtiles`, sources in `books/tiles/readme.md`. Coasts and rivers are © OpenStreetMap contributors, ODbL. The tile file is set in `places.json` under `basemap.pmtiles`.

Licences are kept apart on purpose: the places layer (positions and notes) is CC BY 4.0 and does not use OpenStreetMap data, so it is not share-alike. Only the tiles are ODbL, and they carry their own attribution on the map.
