#!/usr/bin/env python3
"""The page that holds the map of Homer's world. Usage: page.py <slug> (after data.py). Then run tools/end-pages/build.py <slug>."""
import html, json, re, shutil, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
slug = sys.argv[1]
book = ROOT / "books" / slug
esc = lambda s: html.escape(s, quote=True)
meta = json.loads((book / "book.json").read_text(encoding="utf-8"))
d = json.loads((book / "map/homer-map.json").read_text(encoding="utf-8"))
for f in ("homer-map.js", "homer-map.css"):
    shutil.copy(HERE / f, book / f)
for f in ("cinzel.woff2", "garamond.woff2", "garamond-italic.woff2"):
    shutil.copy(HERE / "fonts" / f, book / "map" / f)
shutil.copy(HERE / "basemap.json", book / "map/basemap.json")   # the reader's small map, on the same old coast
has = (book / "images/homer-map.webp").exists()
own = slug.startswith("the-odyssey")
items = []
for s in d["stops"]:
    where = f'<a href="ch-{s["at"][1:4]}.html#{s["at"]}">{esc(s["book"])}</a>' if own else f'<cite>Odyssey</cite>, {esc(s["book"])}'
    items.append(f'<li><strong><a href="#homer-map" data-stop="{s["id"]}">{esc(s["name"])}</a></strong>. {esc(s["say"])} <small>{where}. {"A real place." if s.get("sure") else "A rough guess."}</small></li>')
body = f"""<h1 class="extra-title">The World of Homer</h1>
<div class="hm" id="homer-map" data-book="{slug}" role="region" aria-label="Map of Homer’s world">
{'<img src="images/homer-map.webp" alt="A painted map of the Mediterranean, with the voyage of Ulysses drawn from Troy to Ithaca" width="2000" height="1125">' if has else ''}
</div>
<p class="lede">The lands and seas of both poems, as they were about 1200 BCE. {"The whole voyage is drawn here, from Troy to Ithaca, so it gives the story away." if own else "The ships and their kings are here, and so is the voyage home that the <cite>Odyssey</cite> tells."}</p>
<h2>Where is it real?</h2>
<p>Greece and Troy are real, and most of Homer’s towns can still be visited. After Cape Malea the voyage of Ulysses leaves the real map. Readers have argued for 2,500 years about where it went, and the Greek scholar Eratosthenes said that you will find the places when you find the cobbler who sewed up the bag of the winds. The gold patches show where tradition puts each stop. They are rough estimates, not positions, and so are the dashed lines between them. Solid gold is where Homer’s own directions fit the sea.</p>
<h2>The stops</h2>
<ol>
{chr(10).join(items)}
</ol>
<h2>The old shoreline</h2>
<p>Rivers have pushed the coast out a long way since the Bronze Age. This map takes the new land away again in thirteen places. The bay of Troy is open, Miletus stands at the mouth of a gulf, Thermopylae is a narrow pass beside the sea, and Pharos is an island. Tap <strong>Today’s shore</strong> to see how far the land has grown. The old shores are estimates, drawn from the shape of the ground and from published studies of cores drilled in the plains. Modern harbor walls can still show when you zoom right in.</p>
<h2>How it was made</h2>
<p><span class="lx-ai">AI-made</span> Claude designed this map and wrote its words (CC BY 4.0). Coasts, rivers, and lakes are © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors (ODbL), with modern roads, borders, cities, canals, and reservoirs left out. The land is the Copernicus GLO-30 elevation model, 30 meters to a point around Greece, Troy, and southern Italy: © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA; all rights reserved. Sea depths come from the <a href="https://emodnet.ec.europa.eu/en/bathymetry">EMODnet Bathymetry Consortium</a> (CC BY 4.0). Ancient sites were checked against <a href="https://pleiades.stoa.org/">Pleiades</a> (CC BY 3.0). The lettering is Cinzel and EB Garamond (SIL Open Font License).</p>"""
page = f"""<!doctype html>
<html lang="{meta.get("language", "en-US")}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The World of Homer · {esc(meta["title"])}</title>
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="homer-map.css">
<link rel="prev" href="contents.html">
<link rel="next" href="contents.html">
<script src="liber.js" defer></script>
<script src="homer-map.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Pages"><a href="contents.html" rel="prev">‹ Back</a><a href="contents.html">Contents</a><a href="contents.html" rel="next">Next ›</a></nav>
<main>
<div class="flow extra media-page end-page">
{body}
</div>
</main>
<nav class="chapter-nav bottom" aria-label="Pages"><a href="contents.html" rel="prev">‹ Back</a><a href="contents.html">Contents</a><a href="contents.html" rel="next">Next ›</a></nav>
</body>
</html>
"""
(book / "homer-map.html").write_text(page, encoding="utf-8")
ex = meta.setdefault("extras", [])
if not any(x["file"] == "homer-map.html" for x in ex):
    i = next((k for k, x in enumerate(ex) if x["file"] == "places.html"), len(ex))
    ex.insert(i, {"file": "homer-map.html", "title": "The World of Homer"})
    (book / "book.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(book / "homer-map.html")
