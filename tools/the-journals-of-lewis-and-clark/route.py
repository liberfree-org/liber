"""Place every day of the journey on the map, and write books/<slug>/journey/route.json.

  python3 -I tools/the-journals-of-lewis-and-clark/route.py <ne_10m_rivers_lake_centerlines.geojson>

Inputs (this folder): anchors.json (Apr-Jul 1805) and anchors-more.json (the rest): known camps and
landmarks with dates. Between two anchors the route follows the river when both sit on one of the big
rivers in Natural Earth's 1:10m rivers (public domain), else a straight line; the days between are
spaced evenly along it, so they are approximate. Two tracks: "main" (the main party; from 3 July to
12 August 1806 that is Clark's) and "lewis-1806" (Lewis's route while the captains were apart).
"""
import bisect, datetime, heapq, json, math, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BOOK = HERE.parents[1] / "books" / "the-journals-of-lewis-and-clark"
RIVERS = {"Missouri", "Yellowstone", "Columbia", "Snake", "Mississippi"}
D = datetime.date.fromisoformat


def km(a, b):
    la = math.radians((a[1] + b[1]) / 2)
    return math.hypot((a[0] - b[0]) * math.cos(la), a[1] - b[1]) * 111.2


def graph(path):
    G = {}
    key = lambda p: (round(p[0], 4), round(p[1], 4))
    for f in json.load(open(path))["features"]:
        if f["properties"].get("name") not in RIVERS: continue
        g = f["geometry"]
        for l in (g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]):
            for a, b in zip(l, l[1:]):
                ka, kb = key(a), key(b); w = km(a, b)
                G.setdefault(ka, {})[kb] = w; G.setdefault(kb, {})[ka] = w
    nodes = list(G)
    for a in [n for n in nodes if len(G[n]) == 1]:  # join confluences and gaps between pieces
        for b in nodes:
            if a != b and b not in G[a] and km(a, b) < 8:
                G[a][b] = G[b][a] = km(a, b)
    return G


def river_path(G, p, q):
    def near(x):
        n = min(G, key=lambda k: km(k, x)); return n, km(n, x)
    (s, ds), (t, dt) = near(p), near(q)
    if ds > 25 or dt > 25 or s == t: return None
    dist, prev, h = {s: 0}, {}, [(0, s)]
    while h:
        c, u = heapq.heappop(h)
        if u == t: break
        if c > dist[u]: continue
        for v, w in G[u].items():
            if c + w < dist.get(v, 1e18): dist[v] = c + w; prev[v] = u; heapq.heappush(h, (c + w, v))
    if t not in dist or dist[t] > 4 * km(p, q) + 20: return None
    out = [t]
    while out[-1] != s: out.append(prev[out[-1]])
    return [list(p)] + [list(x) for x in reversed(out)] + [list(q)]


def build_track(G, anchors):
    keys = []
    for a in anchors:
        d0 = D(a.get("from") or a["date"]); d1 = D(a.get("to") or a.get("date") or a["from"])
        keys.append((d0, (a["lon"], a["lat"]), a))
        if d1 != d0: keys.append((d1, (a["lon"], a["lat"]), a))
    keys.sort(key=lambda k: k[0])
    line, cum, at_key = [list(keys[0][1])], [0.0], [0.0]
    for (d0, p, _), (d1, q, _) in zip(keys, keys[1:]):
        if p == q:
            at_key.append(cum[-1]); continue
        seg = river_path(G, p, q) or [list(p), list(q)]
        for x in seg[1:]:
            cum.append(cum[-1] + km(line[-1], x)); line.append(x)
        at_key.append(cum[-1])

    def pos(s):
        for i in range(len(cum) - 1):
            if cum[i + 1] >= s:
                t = (s - cum[i]) / max(cum[i + 1] - cum[i], 1e-9); a, b = line[i], line[i + 1]
                return [round(a[0] + (b[0] - a[0]) * t, 4), round(a[1] + (b[1] - a[1]) * t, 4)]
        return [round(line[-1][0], 4), round(line[-1][1], 4)]

    kd = [k[0] for k in keys]
    days = {}
    d, end = keys[0][0], keys[-1][0]
    while d <= end:
        lo = bisect.bisect_right(kd, d) - 1
        hi = bisect.bisect_left(kd, d)
        span = (keys[hi][0] - keys[lo][0]).days
        s = at_key[lo] if span == 0 else at_key[lo] + (at_key[hi] - at_key[lo]) * (d - keys[lo][0]).days / span
        exact = [a for (k0, _, a) in keys if D(a.get("from") or a["date"]) <= d <= D(a.get("to") or a.get("date") or a["from"])]
        days[d.isoformat()] = {"camp": pos(s), "km": round(s, 1), "place": exact[0].get("id") if exact else None,
                               "label": exact[0]["name"] if exact else None, "approx": not exact}
        d += datetime.timedelta(days=1)
    samples = [pos(k * 2.0) for k in range(int(cum[-1] / 2) + 2)]
    return days, samples, round(cum[-1])


def main(rivers):
    G = graph(rivers)
    first = [a for a in json.loads((HERE / "anchors.json").read_text())["anchors"] if a.get("id") != "fort-mandan" or a.get("from") != "1805-04-01"]
    more = json.loads((HERE / "anchors-more.json").read_text())
    main_anchors = [a for a in more["main"] if "lat" in a] + first
    # Fort Mandan: one place, winter to departure, with the fuller note
    fm = [a for a in main_anchors if a.get("id") == "fort-mandan"]
    note = next((a["about"] for a in json.loads((HERE / "anchors.json").read_text())["anchors"] if a.get("id") == "fort-mandan"), "")
    for a in fm: a["about"] = note
    tracks = {}
    for name, anchors in (("main", main_anchors), ("lewis-1806", more["lewis-1806"])):
        days, samples, total = build_track(G, anchors)
        tracks[name] = {"days": days, "line": [[round(x, 3), round(y, 3)] for x, y in samples], "km": total}
        print(name, len(days), "days,", total, "km")
    places, seen = [], set()
    for a in main_anchors + more["lewis-1806"]:
        if not a.get("about"): continue
        k = a.get("id") or a["name"]
        if k in seen: continue
        seen.add(k)
        places.append({"id": k, "name": a["name"], "about": a["about"], "lat": a["lat"], "lon": a["lon"],
                       "from": a.get("from") or a["date"], "to": a.get("to") or a.get("date") or a["from"],
                       "track": "lewis-1806" if a in more["lewis-1806"] else "main"})
    jdays = {d["date"]: d for d in json.loads((HERE / "days.json").read_text())}
    out = []
    for date, m in sorted(tracks["main"]["days"].items()):
        rec = {"date": date, **m}
        l = tracks["lewis-1806"]["days"].get(date)
        if l: rec["lewis"] = {"camp": l["camp"], "km": l["km"], "label": l["label"]}
        j = jdays.get(date)
        if j: rec |= {"ch": j["ch"], "h": j["h"], "entries": j["entries"]}
        out.append(rec)
    alldays = [{"date": x["date"], "ch": x["ch"], "h": x["h"], "who": sorted({e["who"] for e in x["entries"]})} for x in jdays.values()]
    res = {
        "liber-journey": "0.2",
        "title": "The route, day by day",
        "by": "Camp positions chosen by Claude (AI) for the Liber edition from general historical reference, not yet reviewed by a person. Days between known camps are spaced evenly along the river or a straight line, so they are approximate. River lines: Natural Earth (public domain). Not OpenStreetMap data.",
        "ai": True,
        "licence": "CC-BY-4.0",
        "range": [out[0]["date"], out[-1]["date"]],
        "river": tracks["main"]["line"],
        "tracks": {"lewis-1806": {"line": tracks["lewis-1806"]["line"], "from": "1806-07-03", "to": "1806-08-12", "label": "Lewis"}},
        "places": places,
        "days": out,
        "all": alldays,
        "pictures": json.loads((HERE / "pictures.json").read_text()),
    }
    (BOOK / "journey").mkdir(exist_ok=True)
    (BOOK / "journey" / "route.json").write_text(json.dumps(res, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(out), "days placed,", len(places), "places with notes")


if __name__ == "__main__":
    main(sys.argv[1])
