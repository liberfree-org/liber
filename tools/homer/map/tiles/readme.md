# How the tiles of Homer's world are made

These scripts cut the four `homer-*.pmtiles` files in `books/tiles/`. They read the data below, take the land that has
silted up since the Bronze Age away again, and paint the relief. Work in an empty folder with about 60 GB free, and call
each script from there. Allow about two hours on four cores, most of it downloads.

Needs Python with numpy, scipy, shapely, rasterio, pyogrio, Pillow, and pmtiles; `tippecanoe`; Node with pmtiles, pbf,
and @mapbox/vector-tile.

1. `dem.sh` fetches the Copernicus elevation model (30 m around Greece, Troy, and southern Italy, 90 m elsewhere).
2. `sea.sh` fetches EMODnet sea depths.
3. Save https://osmdata.openstreetmap.de/download/land-polygons-split-4326.zip as `osm/land.zip`, then run `land.py`.
4. `node water.mjs 9 -7 29.4 38 47 osm/w9.ndjson` and `node water.mjs 11 19 34.6 31 41.8 osm/w11.ndjson` read rivers and
   lakes from the Protomaps daily build. Change the date in the file: old builds are taken down.
5. `ancient.py` opens the thirteen old bays and gulfs (heights and outlines are at the top of the file) and writes
   `osm/oldland.pkl` and `osm/ancientsea.pkl`.
6. `vector.sh` writes `out/homer-vector.pmtiles`: land, coast, lakes, rivers, and today's shore.
7. `warp_wide.py` and `warp_fine.py` line everything up on the tile grid.
8. `bake.py sea`, `bake.py wide`, and `bake.py fine:aegean` (then `italy`, `malta`, `bonifacio`, `djerba`) paint the tiles.
   After a change to an old bay, keep the earlier `ancientsea.pkl` as `ancientsea_old.pkl` and run with `PATCH=1` to repaint
   only the blocks that changed.
9. `pack.py out/wide.db homer-relief.pmtiles "Homer's world: relief" "<credit>"`, and the same for `fine.db` and `sea.db`.

The old shores are estimates. Troy's follows Kraft and others (GSA 2001), who put the shore about 1 km northwest of the city
at the time of the poem. The rest come from ground height and the outlines of the river plains.

Licence: MIT (see LICENSE). The data keep their own licences: see `books/tiles/readme.md`.
