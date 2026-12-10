# Period maps

The story map's **1796** view: John Cary, *Reduction of his Large Map of England and Wales*
(London, 1796). Public domain. Scan by Geographicus Rare Antique Maps, released to Wikimedia Commons:
https://commons.wikimedia.org/wiki/File:1796_Cary_Folding_Case_Map_of_England_%5E_Wales_-_Geographicus_-_EnglandWales-cary-1793.jpg

- `request.json` + `commons.py` + `.github/workflows/period-maps.yml`: search and fetch from Commons on
  GitHub's runners (public-domain files only). The fetched scan and its metadata are in `src/`.
- County sheets, shown in 1796 mode from zoom 8: Hertfordshire (John Cary, 1787), Kent and Derbyshire
  (John Stockdale, *from the Best Authorities*, 1805; Princeton University Library scans). All on Commons, public domain.
- `sheets.json`: each sheet's scan, neatline (printed border, in scan pixels), output width and control points.
- `control-points.json` (and `-herts`, `-kent`, `-derbys`): towns and headlands, `[name, x, y, lat, lon]` in scan pixels.
- `fit.py`: second-order polynomial fit to Web Mercator (about 40 px RMS on the scan, a few miles).
- `render.py [sheet-id ...]`: warps scans to `books/pride-and-prejudice/map/period-<id>*.webp` and writes
  `bounds.json` (copy the bounds into tools/pride-and-prejudice/places.json). The country map gets three sizes:
  WebGL draws one big image without mipmaps, so smaller copies are used when zoomed out.
- Avoid Commons files marked "IA dr" (David Rumsey collection, which claims CC BY-NC-SA on its scans).

Only use maps that are verifiably public domain (pre-1929) and scans released as public domain or CC0.
