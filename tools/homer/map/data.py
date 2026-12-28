#!/usr/bin/env python3
"""The words and lines of the map of Homer's world: voyage, stops, kingdoms, seas, towns.
Usage: data.py <the-odyssey|the-odyssey-butler|the-iliad>   writes books/<slug>/map/homer-map.json
Positions come from tools/<slug>/places.json; ancient names checked against Pleiades (CC BY)."""
import json, math, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
slug = sys.argv[1] if len(sys.argv) > 1 else "the-odyssey"


def smooth(pts, n=14):
    """Catmull-Rom through the waypoints."""
    p = [pts[0]] + pts + [pts[-1]]
    out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]
        for k in range(n):
            t = k / n
            out.append([round(.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t
                                    + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3), 4) for j in (0, 1)])
    return out + [pts[-1]]


def arc(x0, y0, x1, y1, bulge=0., n=24):
    """A gentle curve for a name to sit on. bulge > 0 arches up."""
    dx, dy = x1 - x0, y1 - y0
    c = [[round(x0 + dx * t - dy * bulge * 4 * t * (1 - t), 4), round(y0 + dy * t + dx * bulge * 4 * t * (1 - t), 4)]
         for t in (i / n for i in range(n + 1))]
    return c


def letters(text, curve, cls, font):
    """Set a name along its curve letter by letter, so that it is part of the map: it grows and turns with the land."""
    m = [(x, math.degrees(math.asinh(math.tan(math.radians(y))))) for x, y in curve]
    run = [0]
    for p, q in zip(m, m[1:]):
        run.append(run[-1] + math.hypot(q[0] - p[0], q[1] - p[1]))
    cmap, adv, em = font
    w = [adv[cmap[ord(c)]][0] / em for c in text]
    track = (.55, .42, .3)[cls - 1]
    h = run[-1] / (sum(w) + track * (len(text) - 1))         # letter size in degrees of the map
    out, pos = [], 0
    px = lambda z: h * 512 * 2 ** z / 360
    lo, hi = math.log2(9.5 / px(0)), math.log2((42, 52, 60)[cls - 1] / px(0))   # shown from 9 pixels tall to 42, 52, or 60
    for c, a in zip(text, w):
        at = pos + a * h / 2
        pos += (a + track) * h
        if c == " ":
            continue
        k = next(i for i in range(1, len(run)) if at <= run[i] + 1e-9)
        f = (at - run[k - 1]) / (run[k] - run[k - 1])
        x, y = (m[k - 1][j] + (m[k][j] - m[k - 1][j]) * f for j in (0, 1))
        r = -math.degrees(math.atan2(m[k][1] - m[k - 1][1], m[k][0] - m[k - 1][0]))
        out.append([c, round(x, 4), round(math.degrees(math.atan(math.sinh(math.radians(y)))), 4), round(r, 1), round(px(0), 5), round(lo, 2), round(hi, 2)])
    return out


def blob(lon, lat, rx, ry=None, rot=0, wob=.07, n=72):
    """A soft, slightly uneven patch: an area, not a point. Radii in km."""
    ry = ry or rx
    c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
    out = []
    for i in range(n + 1):
        a = 2 * math.pi * (i % n) / n
        k = 1 + wob * (math.sin(3 * a + lon) + .6 * math.sin(5 * a + lat * 2))
        x, y = rx * k * math.cos(a), ry * k * math.sin(a)
        out.append([round(lon + (x * c - y * s) / (111.32 * math.cos(math.radians(lat))), 4), round(lat + (x * s + y * c) / 110.6, 4)])
    return out


# --- the voyage of Ulysses -------------------------------------------------------------------------
STOPS = [
 dict(id="troy", n=1, icon="horse", name="Troy", lon=26.239, lat=39.957, sure=True, when="Day 1", book="Book IX", at="c010-p0004", zoom=9.2,
      say="The city falls after ten years of war, and Ulysses turns twelve ships for home. A mound at Hisarlik, in Turkey, has been dug since 1870."),
 dict(id="ismarus", n=2, icon="wine", name="Ismarus", sub="the Ciconians", lon=25.51, lat=40.87, sure=True, book="Book IX", at="c010-p0004", zoom=8.6,
      say="A raid that goes wrong. His men stay too long over the wine, and the Ciconians kill six from every ship. This is the last stop that is surely on the real map."),
 dict(id="malea", n=3, icon="wind", name="Cape Malea", lon=23.2, lat=36.44, sure=True, book="Book IX", at="c010-p0006", zoom=8.2,
      say="He is almost home when the north wind catches him here and drives him past Cythera. Nine days later he is off the edge of the known world."),
 dict(id="lotus", n=4, icon="lotus", name="The Lotus-eaters", lon=10.95, lat=33.6, r=(120, 80, -35), book="Book IX", at="c010-p0006", zoom=6.6,
      say="Whoever tastes the sweet lotus forgets the way home. Ancient writers put this on the coast of North Africa, most often at the island of Djerba, in Tunisia. Homer gives only the wind and the nine days."),
 dict(id="cyclops", n=5, icon="eye", name="The Cyclops", lon=15.12, lat=37.62, r=(62, 46, 60), book="Book IX", at="c010-p0008", zoom=7.6,
      say="Polyphemus eats six men in his cave, and Ulysses puts out his one eye. By 400 BCE the Greeks had settled on the coast below Mount Etna, where rocks in the sea are still shown as the ones he threw."),
 dict(id="aeolia", n=6, icon="winds", name="The isle of Aeolus", lon=14.93, lat=38.5, r=(48, 32, 0), book="Book X", at="c011-p0002", zoom=7.8,
      say="The king of the winds ties up every wind but one in a bag. In sight of Ithaca the crew opens it, and they are blown all the way back. The Aeolian Islands took their name from the story, but Homer’s island floats."),
 dict(id="laestrygonia", n=7, icon="rock", name="The Laestrygonians", lon=9.16, lat=41.36, r=(70, 44, 20), book="Book X", at="c011-p0012", zoom=7.2,
      alt=[(13.6, 41.24, 34, "or Formia?"), (15.0, 37.28, 26, "or Leontini?")],
      say="Giants sink eleven of the twelve ships in a harbor walled by cliffs. Bonifacio, in Corsica, fits the harbor best. The Greeks said Sicily, and the Romans said Formia."),
 dict(id="aeaea", n=8, icon="cup", name="Circè’s island", sub="Aeaea", lon=13.05, lat=41.2, r=(44, 30, -20), book="Book X", at="c011-p0014", zoom=8,
      say="Circè turns his men into swine, and then he stays with her for a year. The Romans were sure it was Monte Circeo, a headland that looks like an island from the sea. Homer says that the sun rises there, which would put it in the far east."),
 dict(id="underworld", n=9, icon="shade", name="The land of the dead", lon=14.02, lat=40.84, r=(36, 26, 0), book="Book XI", at="c012-p0002", zoom=8.2,
      alt=[(20.5, 39.24, 30, "or the Acheron?"), (-5.6, 35.95, 70, "or the edge of Ocean?")],
      say="Beyond the sunless Cimmerians he calls up the dead and speaks with his mother, Achilles, and Agamemnon. The Romans showed visitors Lake Avernus, near Naples. Others said the river Acheron, in Greece, or the straits that lead to Ocean."),
 dict(id="sirens", n=10, icon="siren", name="The Sirens", lon=14.45, lat=40.52, r=(34, 22, 20), book="Book XII", at="c013-p0015", zoom=8.4,
      say="His men row past with wax in their ears, and he listens, tied to the mast. The small rocks called Li Galli, off the Amalfi coast, have been the Sirens’ islands since Roman times."),
 dict(id="scylla", n=11, icon="whirl", name="Scylla and Charybdis", lon=15.68, lat=38.25, r=(26, 18, 60), book="Book XII", at="c013-p0018", zoom=8.8,
      say="On one side is a monster with six heads, and on the other a whirlpool that swallows ships. Since ancient times readers have put them in the narrow strait between Italy and Sicily, where the tides really do spin."),
 dict(id="trinacria", n=12, icon="sun", name="The cattle of the Sun", sub="Trinacria", lon=15.36, lat=37.86, r=(40, 24, 65), book="Book XII", at="c013-p0018", zoom=8,
      say="His starving crew kill the Sun’s cattle, and a thunderbolt breaks the last ship. Only Ulysses lives. Later Greeks took Trinacria to be Sicily itself."),
 dict(id="ogygia", n=13, icon="palm", name="Calypso’s island", sub="Ogygia", lon=14.26, lat=36.06, r=(56, 38, 10), book="Book V", at="c006-p0025", zoom=7.8,
      say="He washes up at “the navel of the sea” and is kept for seven years. Gozo, beside Malta, shows a Calypso’s Cave. Plutarch put the island five days west of Britain."),
 dict(id="scheria", n=14, icon="ship", name="The Phaeacians", sub="Scheria", lon=19.8, lat=39.62, r=(52, 32, -55), book="Books VI–VIII", at="c007-p0002", zoom=8,
      say="Shipwrecked again, he is found by the princess Nausicaä, and tells the king the whole story. The people of Corfu claimed the island by the 400s BCE, and Corfu does lie one night’s sail from Ithaca."),
 dict(id="ithaca", n=15, icon="bow", name="Ithaca", lon=20.69, lat=38.4, sure=True, when="Year 20", book="Book XIII", at="c014-p0010", zoom=9.4,
      say="They set him down asleep on his own shore, twenty years after he left. Most readers since antiquity have taken it for the island called Ithaki today, though some modern scholars argue for Lefkada or for a part of Kefalonia."),
]
S = {s["id"]: s for s in STOPS}
# Which side of the name touches the picture, so that the crowded waters around Italy stay readable.
for s, side in zip(STOPS, ['left', 'bottom', 'top', 'top', 'right', 'bottom-right', 'right', 'right', 'bottom-left', 'left', 'left', 'top-left', 'top-right', 'bottom', 'top-right']):
    s["anchor"] = side
# Sea legs: (from, to, way points). Real water all the way, but only the first two legs follow Homer's own geography.
LEGS = [
 ("troy", "ismarus", [[26.2, 40.0], [26.13, 40.03], [26.03, 40.12], [25.98, 40.42], [25.78, 40.7], [25.53, 40.84]], True),
 ("ismarus", "malea", [[25.5, 40.83], [25.22, 40.6], [24.8, 40.05], [24.72, 39.45], [24.82, 38.6], [24.66, 38.07], [24.42, 37.84], [24.12, 37.52], [23.75, 36.95], [23.3, 36.42]], True),
 ("malea", "lotus", [[23.3, 36.42], [23.12, 36.18], [22.6, 35.75], [20.2, 34.75], [16.2, 33.9], [12.9, 33.75], [11.15, 33.85]], False),
 ("lotus", "cyclops", [[11.15, 33.85], [12.2, 34.6], [14.2, 35.35], [15.5, 36.2], [15.62, 37.0], [15.3, 37.52]], False),
 ("cyclops", "aeolia", [[15.3, 37.52], [15.72, 36.95], [15.2, 36.35], [13.7, 36.75], [12.0, 37.4], [11.95, 38.15], [13.4, 38.55], [14.7, 38.42]], False),
 ("aeolia", "laestrygonia", [[14.7, 38.44], [14.42, 38.68], [13.4, 39.3], [11.2, 40.5], [9.75, 41.2], [9.22, 41.34]], False),
 ("laestrygonia", "aeaea", [[9.22, 41.34], [9.9, 41.32], [11.5, 41.1], [12.85, 41.12]], False),
 ("aeaea", "underworld", [[12.85, 41.12], [13.2, 41.05], [13.65, 40.97], [14.0, 40.85]], False),
 ("aeaea", "sirens", [[12.85, 41.12], [13.08, 40.98], [13.3, 40.65], [13.8, 40.48], [14.4, 40.52]], False),
 ("sirens", "scylla", [[14.4, 40.52], [14.75, 40.05], [15.3, 39.1], [15.58, 38.5], [15.68, 38.28]], False),
 ("scylla", "trinacria", [[15.68, 38.28], [15.62, 38.2], [15.605, 38.12], [15.52, 37.98], [15.38, 37.84]], False),
 ("trinacria", "ogygia", [[15.38, 37.84], [15.85, 37.3], [15.75, 36.6], [15.0, 36.3], [14.36, 36.12]], False),
 ("ogygia", "scheria", [[14.36, 36.12], [15.2, 36.42], [17.0, 37.0], [18.6, 38.3], [19.3, 39.3], [19.66, 39.64]], False),
 ("scheria", "ithaca", [[19.66, 39.6], [19.7, 39.35], [20.05, 39.0], [20.42, 38.72], [20.52, 38.54], [20.62, 38.44]], True),
]
SIDE = [("aeolia", "ithaca", [[14.98, 38.5], [15.4, 38.42], [15.61, 38.3], [15.645, 38.255], [15.61, 38.15], [15.9, 37.75], [17.8, 37.75], [19.6, 38.05], [20.25, 38.55]], "In sight of home, and blown back")]
TELEM = [dict(name="Telemachus sails to Pylos", at="c004-p0001", line=smooth([[20.735, 38.34], [20.83, 38.22], [21.03, 37.98], [21.05, 37.7], [21.3, 37.33], [21.46, 37.08], [21.6, 36.95]])),
         dict(name="By chariot over the mountains to Sparta", at="c004-p0037", line=smooth([[21.7, 37.03], [21.9, 37.06], [22.11, 37.04], [22.28, 37.08], [22.43, 37.08]]))]
MENEL = [dict(name="Menelaus: seven years to Egypt and home", at="c005-p0012",
              line=smooth([[26.12, 40.02], [25.9, 39.85], [25.85, 39.6], [25.6, 39.3], [24.9, 38.6], [24.66, 38.07], [24.42, 37.84], [24.1, 37.5], [23.6, 36.8], [23.3, 36.3], [23.25, 35.7], [23.45, 34.95], [24.4, 34.4], [26.5, 33.2], [29.4, 31.4], [29.87, 31.28]])),
         dict(name="Cyprus, Phoenicia, and the Sidonians", at="c005-p0012",
              line=smooth([[29.9, 31.3], [30.4, 31.75], [31.2, 32.1], [32.2, 33.4], [32.25, 34.6], [33.2, 34.35], [34.4, 33.95], [35.3, 33.6]]))]

# --- names on the land and the water: (text, curve, size class) ----------------------------------------
LANDS = [
 ("Thrace", arc(23.9, 41.5, 27.6, 41.7, .07), 1), ("Paeonia", arc(21.75, 41.25, 22.75, 41.3, .05), 2),
 ("Pieria", arc(22.12, 40.18, 22.5, 40.42, .05), 3), ("Thessaly", arc(21.7, 39.55, 22.55, 39.55, .05), 2),
 ("Phthia", arc(22.15, 39.08, 22.65, 39.05, .06), 3), ("Aetolia", arc(21.45, 38.68, 21.98, 38.6, .06), 3),
 ("Boeotia", arc(22.95, 38.33, 23.5, 38.3, .06), 3), ("Attica", arc(23.62, 38.12, 23.95, 37.86, .02), 3),
 ("Euboea", arc(23.42, 38.78, 24.12, 38.42, .03), 3), ("Elis", arc(21.4, 37.82, 21.72, 37.7, .05), 3),
 ("Arcadia", arc(22.02, 37.58, 22.48, 37.52, .05), 3), ("Argos", arc(22.72, 37.78, 23.05, 37.66, .05), 3),
 ("Lacedaemon", arc(22.3, 37.2, 22.62, 36.88, .02), 3), ("Land of the Achaeans", arc(20.4, 39.6, 23.0, 37.1, .06), 1),
 ("Thesprotia", arc(20.32, 39.52, 20.68, 39.32, .04), 3), ("Epirus", arc(20.4, 39.95, 21.0, 39.72, .05), 3),
 ("Crete", arc(24.3, 35.24, 25.45, 35.16, .05), 2), ("Dardania", arc(26.5, 40.02, 26.95, 40.12, .05), 3),
 ("Mysia", arc(27.4, 39.72, 28.6, 39.75, .05), 2), ("Maeonia", arc(27.7, 38.62, 28.6, 38.56, .06), 2),
 ("Caria", arc(27.8, 37.4, 28.7, 37.35, .05), 2), ("Lycia", arc(29.3, 36.62, 30.2, 36.6, .08), 2),
 ("Phrygia", arc(28.6, 39.25, 32.6, 39.05, .06), 1), ("Paphlagonia", arc(32.3, 41.25, 34.6, 41.4, .05), 2),
 ("Cyprus", arc(32.65, 34.92, 33.5, 35.12, .04), 2), ("Phoenicia", arc(35.72, 34.6, 35.42, 33.2, 0), 2),
 ("Egypt", arc(29.4, 30.3, 32.3, 30.3, .06), 1), ("Libya", arc(20.8, 31.6, 23.6, 31.4, .05), 1),
 ("Sicania", arc(13.3, 37.55, 14.75, 37.5, .06), 2),
]
SEAS = [
 ("The wine-dark sea", arc(15.7, 35.4, 22.7, 33.5, -.07), 1), ("Thracian Sea", arc(24.7, 40.55, 25.4, 40.62, .03), 3),
 ("Icarian Sea", arc(26.0, 37.48, 26.85, 37.42, -.05), 3), ("Hellespont", arc(26.28, 40.1, 26.72, 40.42, -.03), 3),
 ("Beyond the known world", arc(2.9, 38.3, 8.0, 39.8, .05), 2), ("Océanus", arc(-6.6, 34.4, -6.55, 36.6, 0), 2),
]
RIVERS = "Names on the rivers come with the tiles (property h)."


def rings(ring, lon, lat, k=22):
    """The same patch shrunk k times: stacked at low opacity they make a soft glow that stays soft at any zoom."""
    return [[[round(lon + (x - lon) * j / k, 4), round(lat + (y - lat) * j / k, 4)] for x, y in ring] for j in range(k, 0, -1)]


def face(name):
    from fontTools.ttLib import TTFont
    f = TTFont(Path(__file__).resolve().parent / "fonts" / f"{name}.woff2")
    return f.getBestCmap(), f["hmtx"], f["head"].unitsPerEm


def towns():
    out, seen = [], set()
    skip = set(S) | {"egypt", "libya", "cyprus", "crete", "phthia", "thesprotia", "elis", "euboea", "argos", "messene", "hypereia", "cythera"}
    for book in ("the-odyssey", "the-iliad"):
        f = ROOT / "tools" / book / "places.json"
        if not f.exists():
            continue
        d = json.loads(f.read_text(encoding="utf-8"))
        for p in d["places"]:
            key = p["name"].split(" (")[0].split(",")[0].replace("The ", "").lower()
            near = any(abs(o["lon"] - p["lon"]) < .03 and abs(o["lat"] - p["lat"]) < .03 for o in out)
            if p["lat"] < 29.8 or p["id"] in skip or key in seen or near or key in ("troy", "lacedaemon", "greek ships", "scamander"):
                continue
            seen.add(key)
            out.append(dict(id=p["id"], name=p["name"].split(" (")[0].split(",")[0], lon=p["lon"], lat=p["lat"], about=p["about"], major=int(bool(p.get("major"))),
                            approx=int(bool(p.get("approx"))), book=book))
    return out


def kings():
    """One mark for each force in the catalogue (Iliad, Book II), in the middle of its towns, sized by its ships."""
    f = ROOT / "tools/the-iliad/places.json"
    if not f.exists():
        return []
    d, out = json.loads(f.read_text(encoding="utf-8")), []
    for c in d.get("contingents", []):
        at = [p for p in d["places"] if p.get("contingent") == c["id"] and p["lat"] > 29.8]
        if at:
            mid = [sorted(p[k] for p in at)[len(at) // 2] for k in ("lon", "lat")]
            best = min(at, key=lambda p: math.hypot(p["lon"] - mid[0], p["lat"] - mid[1]))   # a real town, so never in the sea
            out.append(dict(name=c["name"], leader=c["leader"], ships=c.get("ships") or 0, side=c.get("side", ""), lon=best["lon"], lat=best["lat"]))
    return out


if __name__ == "__main__":
    for s in STOPS:
        if s.get("r"):
            s["area"] = rings(blob(s["lon"], s["lat"], *s["r"]), s["lon"], s["lat"])
        s["alt"] = [dict(lon=a, lat=b, name=n, area=rings(blob(a, b, r), a, b)) for a, b, r, n in s.get("alt", [])]
        s.pop("r", None)
    if slug == "the-odyssey-butler":   # the stops as Butler spells them, each at the paragraph of its scene in his text
        layer = json.loads((ROOT / "books" / slug / "layers/places.json").read_text(encoding="utf-8"))
        scene = {}
        for it in layer["items"]:
            if it["kind"] == "scene":
                scene.setdefault(it["place"], []).append(it["at"])
        for s in STOPS:
            ch = s["at"][:4]
            s["at"] = next((a for a in scene.get(s["id"], scene["ismarus"]) if a.startswith(ch)), None) or sys.exit(f"no scene for {s['id']}")
            for k in ("name", "sub", "say"):
                if k in s:
                    for a, b in (("Circè", "Circe"), ("Nausicaä", "Nausicaa"), ("Ciconians", "Cicons"), ("Trinacria", "Thrinacia")):
                        s[k] = s[k].replace(a, b)
    data = dict(title="The World of Homer", stops=STOPS,
                legs=[dict(a=a, b=b, line=smooth(w), sure=sure) for a, b, w, sure in LEGS],
                side=[dict(a=a, b=b, line=smooth(w), name=n) for a, b, w, n in SIDE], telemachus=TELEM, menelaus=MENEL,
                lands=[k for t, l, c in LANDS for k in letters(t.upper(), l, c, face("cinzel"))],
                seas=[k for t, l, c in SEAS for k in letters(t, l, c, face("garamond-italic"))], towns=towns(), kings=kings())
    out = ROOT / "books" / slug / "map" / "homer-map.json"
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(out, out.stat().st_size, len(data["towns"]), "towns")
