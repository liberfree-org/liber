"""Search and fetch public-domain map scans from Wikimedia Commons (run inside GitHub Actions).
Reads tools/period-maps/request.json:
  {"search": ["query", ...], "fetch": [{"title": "File:...", "width": 6000, "as": "name.jpg"}]}
Writes search-results.json (candidates with size, date, licence) and src/<as> + src/<as>.json (metadata).
Optional: commons.py <request.json> uses another request file and writes next to it (<its folder>/src/)."""
import json, os, sys, time, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else __file__))
REQ = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "request.json")
API = "https://commons.wikimedia.org/w/api.php"
UA = {"User-Agent": "LiberPeriodMaps/0.1 (https://github.com/liberfree-org/liber)"}

def api(**p):
    p.update(format="json", formatversion="2")
    req = urllib.request.Request(API + "?" + urllib.parse.urlencode(p), headers=UA)
    return json.load(urllib.request.urlopen(req, timeout=60))

def meta(ii):
    em = ii.get("extmetadata", {})
    g = lambda k: (em.get(k) or {}).get("value", "")
    return {"width": ii.get("width"), "height": ii.get("height"), "bytes": ii.get("size"),
            "licence": g("LicenseShortName"), "date": g("DateTimeOriginal")[:200],
            "artist": g("Artist")[:300], "credit": g("Credit")[:300], "desc": g("ImageDescription")[:400],
            "page": ii.get("descriptionurl")}

req = json.load(open(REQ))
if req.get("search") and not os.path.exists(os.path.join(HERE, "search-results.json")):
    out = {}
    for q in req["search"]:
        r = api(action="query", generator="search", gsrsearch=q, gsrnamespace=6, gsrlimit=25,
                prop="imageinfo", iiprop="url|size|extmetadata")
        out[q] = [dict(title=p["title"], **meta(p["imageinfo"][0])) for p in r.get("query", {}).get("pages", []) if p.get("imageinfo")]
    json.dump(out, open(os.path.join(HERE, "search-results.json"), "w"), indent=1, ensure_ascii=False)
os.makedirs(os.path.join(HERE, "src"), exist_ok=True)
for f in req.get("fetch", []):
    if os.path.exists(os.path.join(HERE, "src", f["as"])):
        continue  # already fetched: keeps re-runs light on Commons (it rate-limits bots)
    time.sleep(2)
    r = api(action="query", titles=f["title"], prop="imageinfo", iiprop="url|size|extmetadata", iiurlwidth=f.get("width", 6000))
    ii = r["query"]["pages"][0]["imageinfo"][0]
    m = meta(ii); m["title"] = f["title"]
    if "public domain" not in m["licence"].lower() and m["licence"].upper() not in ("PD", "CC0", "PUBLIC DOMAIN"):
        print("SKIP, licence not public domain:", f["title"], m["licence"]); continue
    url = ii.get("thumburl") or ii["url"]
    data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300).read()
    if len(data) > 40e6: sys.exit("too big: %s" % f["title"])
    open(os.path.join(HERE, "src", f["as"]), "wb").write(data)
    m["fetched"] = url
    json.dump(m, open(os.path.join(HERE, "src", f["as"] + ".json"), "w"), indent=1, ensure_ascii=False)
    print("fetched", f["as"], len(data))
