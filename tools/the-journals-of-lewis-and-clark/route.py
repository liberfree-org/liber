"""Place every day of the first cut on the river, and write books/<slug>/journey/route.json.

  python3 tools/the-journals-of-lewis-and-clark/route.py missouri.json

missouri.json: the Missouri from Fort Mandan to above Canyon Ferry as [[lon,lat],...],
cut from Natural Earth 1:10m rivers and lake centrelines (public domain).
"""
import datetime, json, math, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BOOK = HERE.parents[1] / "books" / "the-journals-of-lewis-and-clark"


def km(a, b):
    la = math.radians((a[1] + b[1]) / 2)
    return math.hypot((a[0] - b[0]) * math.cos(la), a[1] - b[1]) * 111.2


def main(river_file):
    A = json.loads((HERE / "anchors.json").read_text())
    line = [list(p) for p in json.load(open(river_file))] + A["tail"][1:] + A["jefferson"][1:]
    line = [[round(p[0], 4), round(p[1], 4)] for p in line]
    cum = [0.0]
    for a, b in zip(line, line[1:]):
        cum.append(cum[-1] + km(a, b))

    def snap(lon, lat):
        best = (1e9, 0)
        for i, (a, b) in enumerate(zip(line, line[1:])):
            for t in (k / 10 for k in range(11)):
                p = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
                d = km(p, (lon, lat))
                if d < best[0]:
                    best = (d, cum[i] + (cum[i + 1] - cum[i]) * t)
        return best[1]

    def at(s):
        for i in range(len(cum) - 1):
            if cum[i + 1] >= s:
                t = (s - cum[i]) / max(cum[i + 1] - cum[i], 1e-9)
                a, b = line[i], line[i + 1]
                return [round(a[0] + (b[0] - a[0]) * t, 4), round(a[1] + (b[1] - a[1]) * t, 4)]
        return line[-1]

    D = lambda s: datetime.date.fromisoformat(s)
    keys = []  # (date, s, anchor)
    places = []
    for a in A["anchors"]:
        s = snap(a["lon"], a["lat"])
        d0, d1 = D(a.get("from") or a["date"]), D(a.get("to") or a.get("date") or a["from"])
        keys.append((d0, s, a)); keys.append((d1, s, a))
        places.append({k: a[k] for k in ("id", "name", "about", "lat", "lon") if k in a} | {"from": d0.isoformat(), "to": d1.isoformat()})
    keys.sort(key=lambda k: k[0])
    days = json.loads((HERE / "days.json").read_text())
    have = {d["date"]: d for d in days}
    out = []
    d, end = keys[0][0], keys[-1][0]
    while d <= end:
        # river distance on this day, interpolated between the anchors either side
        lo = max((k for k in keys if k[0] <= d), key=lambda k: k[0])
        hi = min((k for k in keys if k[0] >= d), key=lambda k: k[0])
        span = (hi[0] - lo[0]).days
        s = lo[1] if span == 0 else lo[1] + (hi[1] - lo[1]) * (d - lo[0]).days / span
        camp = at(s)
        exact = [p for p in places if p["from"] <= d.isoformat() <= p["to"]]
        rec = {"date": d.isoformat(), "camp": camp, "km": round(s, 1),
               "place": exact[0]["id"] if exact and "id" in exact[0] else None,
               "label": exact[0]["name"] if exact else None,
               "approx": not exact}
        j = have.get(d.isoformat())
        if j:
            rec |= {"ch": j["ch"], "h": j["h"], "entries": j["entries"]}
        out.append(rec)
        d += datetime.timedelta(days=1)
    # Full-trip day list (text only) so the calendar and "today in 1805" can reach any day.
    alldays = [{"date": x["date"], "ch": x["ch"], "h": x["h"], "who": sorted({e["who"] for e in x["entries"]})} for x in days]
    trail = [at(s) for s in [i * 2.0 for i in range(int(cum[-1] / 2) + 1)]]
    res = {
        "liber-journey": "0.1",
        "title": "The route, day by day",
        "by": "Camp positions chosen by Claude (AI) for the Liber edition from general historical reference, not yet reviewed by a person. Days between known camps are spaced evenly along the river, so they are approximate. River line: Natural Earth (public domain). Not OpenStreetMap data.",
        "ai": True,
        "licence": "CC-BY-4.0",
        "range": [out[0]["date"], out[-1]["date"]],
        "river": [[round(p[0], 3), round(p[1], 3)] for p in trail],
        "places": places,
        "days": out,
        "all": alldays,
        "pictures": json.loads((HERE / "pictures.json").read_text()),
    }
    (BOOK / "journey").mkdir(exist_ok=True)
    (BOOK / "journey" / "route.json").write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(out), "days placed;", round(cum[-1]), "km of river")


if __name__ == "__main__":
    main(sys.argv[1])
