# Map libraries (third-party, unmodified except source-map comments removed)

- `maplibre-gl.mjs`, `maplibre-gl-worker.mjs`, `maplibre-gl.css`: MapLibre GL JS 6.22.0, BSD-3-Clause, see `license-maplibre-gl.txt`. https://maplibre.org
- `pmtiles.js`: PMTiles 4.5.0, BSD-3-Clause, Copyright Protomaps LLC. https://github.com/protomaps/PMTiles

They load only when a reader opens a map. Update with:

```
npm i maplibre-gl pmtiles
cp node_modules/maplibre-gl/dist/{maplibre-gl.mjs,maplibre-gl-worker.mjs,maplibre-gl.css} node_modules/pmtiles/dist/pmtiles.js books/<book>/map/lib/
```
