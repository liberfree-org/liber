# Period maps

The story map's **1796** view: John Cary, *Reduction of his Large Map of England and Wales*
(London, 1796). Public domain. Scan by Geographicus Rare Antique Maps, released to Wikimedia Commons:
https://commons.wikimedia.org/wiki/File:1796_Cary_Folding_Case_Map_of_England_%5E_Wales_-_Geographicus_-_EnglandWales-cary-1793.jpg

- `request.json` + `commons.py` + `.github/workflows/period-maps.yml`: search and fetch from Commons on
  GitHub's runners (public-domain files only). The fetched scan and its metadata are in `src/`.
- `control-points.json`: 48 towns and headlands, `[name, x, y, lat, lon]` in scan pixels.
- `fit.py`: second-order polynomial fit to Web Mercator (about 40 px RMS on the scan, a few miles).
- `render.py`: warps the scan to `books/pride-and-prejudice/map/period-cary-1796*.webp` (three sizes;
  WebGL draws one big image without mipmaps, so smaller copies are used when zoomed out).

Only use maps that are verifiably public domain (pre-1929) and scans released as public domain or CC0.
