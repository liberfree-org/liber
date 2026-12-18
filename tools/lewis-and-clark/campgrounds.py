#!/usr/bin/env python3
"""Nearest campground today to each camp of the expedition, for the "Today" map.

Two sources, names and positions only:
- RIDB, the Recreation Information Database behind Recreation.gov: federal campgrounds (Corps of Engineers,
  Forest Service, BLM, Park Service, Reclamation). US government data. Reservable ones get a Recreation.gov link.
- Overture Maps places (category campground; CDLA-Permissive-2.0 / Apache-2.0): state parks, county and private
  campgrounds, which RIDB lacks. Kept only at confidence >= 0.8 and not within 400 m of a RIDB campground.
  Their websites are often wrong (a KOA link on a state park), so none is kept.

  curl -o /tmp/ridb.zip https://ridb.recreation.gov/downloads/RIDBFullExport_V1_CSV.zip && unzip /tmp/ridb.zip -d /tmp/ridb
  pip install duckdb
  python3 tools/lewis-and-clark/campgrounds.py /tmp/ridb /tmp/overture-campgrounds.parquet
  (the Overture extract is fetched on the first run if the file is missing; set OVERTURE_RELEASE to change release)

Writes books/lewis-and-clark/journey/campgrounds.json: one entry per campground that is the
nearest to at least one camp, with the camps (dates) it serves and the distance from each.
"""
import csv, json, math, re, sys, datetime
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BOOK = ROOT / "books/lewis-and-clark/journey"


def km(a, b):
    (lon1, lat1), (lon2, lat2) = a, b
    p1, p2 = math.radians(lat1), math.radians(lat2)
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


# RIDB files some cabins, lookouts, pavilions and day-use areas as "Campground": not a place to pitch a tent.
NOT_CAMPING = re.compile(r"day use|pavilion|cabin|lookout|picnic|shelter|boat ramp|guard station|yurt|house|lodge|permit|bunkhouse|ranch|tower", re.I)


# Overture "campground" also holds summer camps, church camps and retreats: not open to a passing traveller.
PRIVATE_CAMP = re.compile(r"^camp |christian|bible|retreat|church|ministr|scout|4-h|youth|summer camp|baptist|lutheran|methodist|catholic|ymca|ywca|kiwanis camp|girl|boys|salvation army| camps?$"
                          r"|mobile|estates|manufactured|communit|leased|parking|department|commission|rentals|\binn$|motel", re.I)


def title(s):
    s = " ".join(s.split()).strip(" ,*")
    if s.lower() in ("kampgrounds of america", "koa (kampgrounds of america)"):
        return "KOA campground"
    if s.isupper() or s.islower():
        s = " ".join(w if w in ("COE", "BLM", "USFS", "RV") else w.capitalize() for w in s.split())
    return s


OVERTURE_RELEASE = "2026-12-16.0"


def overture(path, box):
    """Campgrounds from Overture Maps places inside box (lo_lon, lo_lat, hi_lon, hi_lat), cached at path."""
    import os
    import duckdb
    c = duckdb.connect()
    if not Path(path).exists():
        c.sql("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;")
        c.sql("CREATE SECRET anon (TYPE s3, KEY_ID '', SECRET '', REGION 'us-west-2')")
        rel = os.environ.get("OVERTURE_RELEASE", OVERTURE_RELEASE)
        c.sql(f"""copy (select id, names.primary as name, taxonomy.primary as cat, confidence, operating_status,
              sources[1].dataset as ds, st_x(geometry) as lon, st_y(geometry) as lat
            from read_parquet('s3://overturemaps-us-west-2/release/{rel}/theme=places/type=place/*', hive_partitioning=1)
            where bbox.xmin between {box[0]} and {box[2]} and bbox.ymin between {box[1]} and {box[3]}
              and taxonomy.primary in ('campground', 'rv_park')) to '{path}'""")
    rows = c.sql(f"select id, name, cat, confidence, operating_status, lon, lat from '{path}'").fetchall()
    return [{"id": "ov-" + r[0][:12], "name": title(r[1]), "lat": round(r[6], 5), "lon": round(r[5], 5), "by": "", "src": "overture"}
            for r in rows if r[1] and r[2] == "campground" and (r[3] or 0) >= 0.8 and r[4] in (None, "open")
            and not NOT_CAMPING.search(r[1]) and not PRIVATE_CAMP.search(r[1])]


def main(ridb, ov=None):
    ridb = Path(ridb)
    route = json.loads((BOOK / "route.json").read_text())
    names = {"FS": "Forest Service", "USACE": "Army Corps of Engineers", "BLM": "Bureau of Land Management",
             "NPS": "National Park Service", "BOR": "Bureau of Reclamation", "FWS": "Fish and Wildlife Service"}
    orgs = {r["OrgID"]: names.get(r["OrgAbbrevName"], r["OrgName"]) for r in csv.DictReader(open(ridb / "Organizations_API_v1.csv", encoding="utf-8"))}
    org_of = {r["EntityID"]: orgs.get(r["OrgID"], "") for r in csv.DictReader(open(ridb / "OrgEntities_API_v1.csv", encoding="utf-8"))
              if r["EntityType"] in ("Facility", "Campground")}

    camps = [d for d in route["days"] if d.get("camp")]
    lo_lon = min(d["camp"][0] for d in camps) - 3; hi_lon = max(d["camp"][0] for d in camps) + 3
    lo_lat = min(d["camp"][1] for d in camps) - 3; hi_lat = max(d["camp"][1] for d in camps) + 3

    grounds = []
    for r in csv.DictReader(open(ridb / "Facilities_API_v1.csv", encoding="utf-8")):
        if r["FacilityTypeDescription"] != "Campground" or r["Enabled"] != "true":
            continue
        try:
            lat, lon = float(r["FacilityLatitude"]), float(r["FacilityLongitude"])
        except ValueError:
            continue
        if NOT_CAMPING.search(r["FacilityName"]):
            continue
        if not (lo_lat <= lat <= hi_lat and lo_lon <= lon <= hi_lon) or (lat == 0 and lon == 0):
            continue
        grounds.append({"id": r["FacilityID"], "name": title(r["FacilityName"]), "lat": round(lat, 5), "lon": round(lon, 5),
                        "by": org_of.get(r["FacilityID"], ""), "src": "ridb"})
        if r["Reservable"] == "true":
            grounds[-1]["url"] = "https://www.recreation.gov/camping/campgrounds/" + r["FacilityID"]

    if ov:
        fed = list(grounds)
        box = (lo_lon, lo_lat, hi_lon, hi_lat)
        seen = set()
        for g in overture(ov, box):
            key = (g["name"].lower(), round(g["lat"] * 2) / 2, round(g["lon"] * 2) / 2)
            if key in seen or any(abs(f["lat"] - g["lat"]) < 0.01 and km((f["lon"], f["lat"]), (g["lon"], g["lat"])) < 0.4 for f in fed):
                continue
            seen.add(key)
            grounds.append(g)

    best = {}
    for d in camps:
        g, dist = min(((g, km(d["camp"], (g["lon"], g["lat"]))) for g in grounds), key=lambda x: x[1])
        e = best.setdefault(g["id"], dict(g, camps=[]))
        e["camps"].append({"date": d["date"], "km": round(dist, 1)})

    out = sorted(best.values(), key=lambda g: g["camps"][0]["date"])
    doc = {
        "liber-campgrounds": "0.1",
        "title": "Nearest campground today to each camp of the expedition",
        "by": "Federal campgrounds from RIDB (Recreation.gov); state, county and private ones from Overture Maps places. "
              "Matched to the camps by straight-line distance by a script (tools/lewis-and-clark/campgrounds.py), "
              "not checked by a person; camp positions are the book's own and many are approximate.",
        "credit": "Campgrounds: Recreation.gov (RIDB); Overture Maps Foundation (CDLA-Permissive-2.0), Foursquare (Apache-2.0)",
        "source": ["https://ridb.recreation.gov/", "https://overturemaps.org/"],
        "fetched": datetime.date.today().isoformat(),
        "campgrounds": out,
    }
    (BOOK / "campgrounds.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    far = [c for g in out for c in g["camps"] if c["km"] > 50]
    print(Counter(g["src"] for g in out))
    print(f"{len(grounds)} campgrounds in range, {len(camps)} camps -> {len(out)} nearest campgrounds; "
          f"median {sorted(c['km'] for g in out for c in g['camps'])[len(camps)//2]} km; {len(far)} camps over 50 km")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/tmp/ridb", sys.argv[2] if len(sys.argv) > 2 else None)
