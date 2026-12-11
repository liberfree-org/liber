#!/usr/bin/env python3
"""Seed the bulk pipeline from the 7reads Standard Ebooks title database.

Usage:
  python3 tools/bulk/seed_7reads.py fetch <books.json> [--pg pg_catalog.csv]
      Looks every title up in three open sources and caches the answers in
      catalog/seed/enrich.json (committed, so `build` runs offline):
        Project Gutenberg catalog  author/translator/illustrator life dates, illustrated editions
        Wikidata                    first publication year, story places with coordinates,
                                    illustrators, fame (number of Wikipedia languages)
        LibriVox API                solo English recordings, recordings in the original language
  python3 tools/bulk/seed_7reads.py build <books.json>
      Writes catalog/se-seed.csv (all titles: tags, hooks, rights verdict, show-off score)
      and catalog/batches.csv (proposed batches 2 to 4, 25 titles each).

<books.json> is the 7reads database (1,536 Standard Ebooks titles; metadata CC0 from
Standard Ebooks, tags from 7reads). Titles already published (catalog/batch1/ plus the two wow
editions) are never re-picked here. Rights use tools/bulk/rights_gate.py unchanged.
Licence: MIT. Python 3 standard library only.
"""
import csv, json, math, re, sys, time, unicodedata, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "bulk"))
import rights_gate  # noqa: E402

CACHE = ROOT / "catalog" / "seed" / "enrich.json"
UA = {"User-Agent": "LiberCatalog/0.1 (https://liberfree.org; open-source book catalog)"}
LANG = {"French": "fr", "Russian": "ru", "Greek": "el", "German": "de", "Swedish": "sv",
        "Polish": "pl", "Spanish": "es", "Italian": "it", "Norwegian": "no", "Latin": "la",
        "Danish": "da", "Japanese": "ja", "Chinese": "zh", "Portuguese": "pt", "Dutch": "nl",
        "Arabic": "ar", "Persian": "fa", "Sanskrit": "sa", "Hungarian": "hu", "Czech": "cs",
        "Finnish": "fi", "Icelandic": "is", "Old Norse": "non", "Old English": "ang",
        "English": "en", "Hebrew": "he", "Yiddish": "yi", "Catalan": "ca"}


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    s = re.sub(r"^(the|a|an) ", "", s.strip())
    return re.sub(r"\s+", " ", s).strip()


def slugify(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s.replace("’", "").replace("'", "")).strip("-")


def surname(name):
    parts = [p for p in re.split(r"\s+", name or "") if p and not p.endswith(".")]
    return norm(parts[-1]) if parts else norm(name)


def get(url, data=None, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers=dict(UA, Accept="application/json"))
            return json.load(urllib.request.urlopen(req, timeout=120))
        except Exception as e:  # network hiccup: back off and retry
            if i == tries - 1:
                print("  failed:", url[:90], e, file=sys.stderr)
                return None
            time.sleep(2 * (i + 1))


# ---------- Project Gutenberg catalog ----------


def pg_people(s):
    out = []
    for chunk in (s or "").split(";"):
        chunk = chunk.strip()
        role = re.search(r"\[([^\]]+)\]", chunk)
        role = role.group(1) if role else "Author"
        bare = re.sub(r"\s*\[[^\]]+\]", "", chunk)
        m = re.search(r"(\d{3,4})?\??\s*(?:BCE)?\s*-\s*(\d{3,4})?\??\s*(?:BCE)?$", bare)
        died = int(m.group(2)) if m and m.group(2) else None
        bce = "BCE" in bare
        name = re.sub(r",?\s*(active|fl\.)?\s*[\d?]+\??\s*(BCE)?\s*-\s*[\d?]*\??\s*(BCE)?$", "", bare).strip(" ,")
        last = name.split(",")[0].strip()
        if not name:
            continue
        out.append({"name": name, "last": norm(last), "role": role, "died": (-died if bce and died else died)})
    return out


def load_pg(path):
    rows = {}
    with open(path, encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["Type"] != "Text":
                continue
            rows[r["Text#"]] = {"title": r["Title"].split("\n")[0], "lang": r["Language"],
                                "people": pg_people(r["Authors"])}
    by_title = {}
    for k, r in rows.items():
        by_title.setdefault(norm(re.split(r"[:;]", r["title"])[0]), []).append(k)
    return rows, by_title


def pg_enrich(b, rows, by_title):
    au = {surname(a) for a in b["authors"]}
    tr = {surname(t) for t in b["translators"]}
    ids = [i for i in b.get("gutenberg_ids") or [] if i in rows]
    same = [k for k in by_title.get(norm(re.split(r"[:;]", b["title"])[0]), [])
            if any(p["last"] in au for p in rows[k]["people"])]
    deaths, tdeaths, ills = {}, {}, {}
    for k in ids + same:
        for p in rows[k]["people"]:
            if p["role"] in ("Author", "Creator") and p["last"] in au and p["died"]:
                deaths[p["last"]] = p["died"]
            if p["role"] == "Translator" and p["last"] in tr and p["died"]:
                tdeaths[p["last"]] = p["died"]
            if p["role"] == "Illustrator" and k in same + ids:
                ills.setdefault(p["name"], {"died": p["died"], "pg": []})["pg"].append(k)
    return {"pg_ids": sorted(set(ids + same), key=int), "author_died": deaths,
            "translator_died": tdeaths, "illustrators": ills}


# ---------- Wikidata ----------
WD = """SELECT ?article ?links (MIN(YEAR(?pub)) AS ?py) (MAX(YEAR(?ad)) AS ?adied)
 (GROUP_CONCAT(DISTINCT ?illL;separator="|") AS ?ills) (GROUP_CONCAT(DISTINCT ?locL;separator="|") AS ?locs) WHERE {
 VALUES ?article {%s} ?article schema:about ?item. ?item wikibase:sitelinks ?links.
 OPTIONAL{?item wdt:P577 ?pub}
 OPTIONAL{?item wdt:P50 ?a. ?a wdt:P570 ?ad}
 OPTIONAL{?item wdt:P110 ?i. ?i rdfs:label ?illL FILTER(lang(?illL)='en')}
 OPTIONAL{?item wdt:P840 ?loc. ?loc wdt:P625 ?c. ?loc rdfs:label ?locL FILTER(lang(?locL)='en')}
} GROUP BY ?article ?links"""
WD_PEOPLE = """SELECT ?name (MAX(?s) AS ?links) (SAMPLE(YEAR(?d)) AS ?died) WHERE {
 VALUES ?name {%s} ?p rdfs:label ?name; wdt:P31 wd:Q5; wdt:P570 ?d; wikibase:sitelinks ?s.
} GROUP BY ?name"""


def sparql(q):
    data = urllib.parse.urlencode({"query": q, "format": "json"}).encode()
    r = get("https://query.wikidata.org/sparql", data)
    return [] if r is None else [{k: v["value"] for k, v in b.items()} for b in r["results"]["bindings"]]


def wd_books(urls):
    out = {}
    for i in range(0, len(urls), 120):
        chunk = urls[i:i + 120]
        vals = " ".join("<%s>" % u.replace(">", "%3E") for u in chunk)
        for b in sparql(WD % vals):
            out[b["article"]] = {"links": int(b["links"]), "pub": int(b["py"]) if b.get("py") else None,
                                 "author_died": int(b["adied"]) if b.get("adied") else None,
                                 "illustrators": [x for x in b.get("ills", "").split("|") if x],
                                 "places": [x for x in b.get("locs", "").split("|") if x]}
        print(f"  wikidata {min(i + 120, len(urls))}/{len(urls)}", file=sys.stderr)
        time.sleep(1)
    return out


def wd_people(names):
    """Death year by exact English label; picks the best-known person of that name."""
    out = {}
    names = sorted(names)
    for i in range(0, len(names), 80):
        vals = " ".join(json.dumps(n) + "@en" for n in names[i:i + 80])
        for b in sparql(WD_PEOPLE % vals):
            out[b["name"]] = int(b["died"]) if b.get("died") else None
        time.sleep(1)
    return out


# ---------- LibriVox ----------
def lv_title(t):
    t = re.split(r"[:;]", t)[0]
    return re.sub(r"^(The|A|An) ", "", t.strip())


def lv_lookup(b):
    q = urllib.parse.quote("^" + lv_title(b["title"]))
    url = (f"https://librivox.org/api/feed/audiobooks/?title={q}&format=json&extended=1&limit=50"
           "&fields=%7Bid,title,authors,language,url_librivox,sections,totaltime%7D")
    r = get(url) or {}
    au = {surname(a) for a in b["authors"]}
    want = norm(lv_title(b["title"]))
    solo, en, other = [], 0, set()
    for x in r.get("books") or []:
        if not any(norm(a.get("last_name")) in au for a in x.get("authors") or []):
            continue
        tnorm = norm(re.sub(r"\((Version|Dramatic).*?\)|\bversion \d+\b", "", x["title"], flags=re.I))
        if not tnorm.startswith(want) or len(tnorm) > len(want) + 12:
            continue
        readers = {rd["display_name"] for s in x.get("sections") or [] for rd in s.get("readers") or []}
        if x["language"] == "English":
            en += 1
            if len(readers) == 1 and "dramatic" not in x["title"].lower():
                solo.append(f"{readers.pop()} {x['url_librivox']}")
        else:
            other.add(x["language"])
    return {"lv_english": en, "lv_solo": solo, "lv_other": sorted(other)}


def fetch(books_path, pg_path):
    books = json.load(open(books_path, encoding="utf-8"))
    cache = json.load(open(CACHE)) if CACHE.exists() else {}
    if pg_path is None:
        pg_path = "/tmp/pg_catalog.csv"
        if not Path(pg_path).exists():
            print("downloading the Gutenberg catalog", file=sys.stderr)
            urllib.request.urlretrieve("https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv", pg_path)
    rows, by_title = load_pg(pg_path)
    wd = wd_books(sorted({b["wikipedia"] for b in books if b.get("wikipedia")}))
    with ThreadPoolExecutor(6) as ex:
        lv = dict(zip([b["id"] for b in books], ex.map(lv_lookup, books)))
    for b in books:
        e = pg_enrich(b, rows, by_title)
        e["wd"] = wd.get(b.get("wikipedia") or "")
        e.update(lv[b["id"]])
        cache[b["id"]] = e
    # people the Gutenberg catalog did not date: exact-name Wikidata lookup
    missing = set()
    for b in books:
        e = cache[b["id"]]
        missing |= {a for a in b["authors"] if surname(a) not in e["author_died"]}
        missing |= {t for t in b["translators"] if surname(t) not in e["translator_died"]}
    people = wd_people(missing)
    for b in books:
        e = cache[b["id"]]
        e["wd_people"] = {n: people.get(n) for n in b["authors"] + b["translators"] if n in people}
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    json.dump(cache, open(CACHE, "w"), ensure_ascii=False, indent=0, sort_keys=True)
    print(f"cached {len(cache)} titles -> {CACHE.relative_to(ROOT)}", file=sys.stderr)


# ---------- build ----------
REAL_PLACES = {"London", "Russia", "France", "English countryside", "New York City", "Paris",
               "American West", "Ireland", "Scotland", "New England", "Ancient Greece", "Italy",
               "Africa", "American South", "Chicago", "India", "Germany", "Ancient Rome", "China",
               "Spain", "Japan", "At sea", "Islands"}
COLLECTION = re.compile(r"^(Short Fiction|Poetry|Essays|Plays|Short Stories|Stories|Collected|Selected|The Poems|Poems)\b", re.I)


def died_all(b, e):
    """Latest death year among the authors, or why it is unknown."""
    ys = []
    for a in b["authors"]:
        if a.lower() in ("anonymous", "unknown"):
            ys.append("anon"); continue
        y = e["author_died"].get(surname(a)) or (e.get("wd_people") or {}).get(a)
        if y is None and len(b["authors"]) == 1 and e.get("wd"):
            y = e["wd"].get("author_died")
        if y is None:
            return ""
        ys.append(y)
    nums = [y for y in ys if isinstance(y, int)]
    return str(max(nums)) if nums else ("anon" if ys else "")


def build(books_path):
    books = json.load(open(books_path, encoding="utf-8"))
    cache = json.load(open(CACHE))
    top = list(csv.DictReader(open(ROOT / "catalog" / "top100.csv", encoding="utf-8")))
    cand = {r["se_repo"]: r for r in csv.DictReader(open(ROOT / "catalog" / "candidates.csv", encoding="utf-8")) if r["se_repo"]}
    slug_of = {r["se_repo"]: r["slug"] for r in cand.values()}
    t1 = lambda t: norm(t).replace("center", "centre")
    # already published: batch 1 configs (source of truth) plus the two wow editions
    batch1 = {f.stem for f in (ROOT / "catalog" / "batch1").glob("*.json")} | \
        {"pride-and-prejudice", "around-the-world-in-eighty-days"}
    title_of = {r["slug"]: r["title"] for r in top} | {r["slug"]: r["title"] for r in cand.values()}
    batch1_titles = {t1(title_of.get(s, s.replace("-", " "))) for s in batch1}
    top_rank = {r["slug"]: int(r["rank"]) for r in top}
    max_links = max((cache[b["id"]]["wd"] or {}).get("links", 0) for b in books) or 1

    out = []
    for b in books:
        e = cache[b["id"]]
        wd = e.get("wd") or {}
        c = cand.get(b["id"])
        slug = slug_of.get(b["id"]) or slugify(b["title"])
        # ---- rights inputs (hand-checked candidates.csv wins where it exists)
        pubs = [y for y in (b.get("year"), wd.get("pub")) if isinstance(y, int) and y > 0]
        pub = str(min(pubs)) if pubs else ""
        tr = "; ".join(b["translators"])
        tdied = ""
        if tr:
            ys = [e["translator_died"].get(surname(t)) or (e.get("wd_people") or {}).get(t) for t in b["translators"]]
            tdied = "" if None in ys else str(max(ys))
        ill_name, ill_died, ill_year = "", "", ""
        pg_ills = {n: v for n, v in e["illustrators"].items() if v.get("died")}
        if pg_ills:  # prefer the earliest-dying illustrator: most likely clear under life+70
            ill_name, v = min(pg_ills.items(), key=lambda kv: kv[1]["died"])
            ill_died = str(v["died"])
            ill_year = ill_died if v["died"] < 1929 else ""  # died before 1929 => pictures before 1929
        row = {"slug": slug, "title": b["title"], "author": "; ".join(b["authors"]),
               "died": died_all(b, e), "pub": pub, "translator": tr, "t_died": tdied, "t_pub": "",
               "illustrator": ill_name, "ill_year": ill_year, "ill_died": ill_died, "special": ""}
        if c:
            row.update({k: c[k] for k in ("slug", "died", "pub", "translator", "t_died", "t_pub",
                                           "illustrator", "ill_year", "ill_died", "special")})
        if not row["pub"]:  # SE publishes only US public-domain books, so 1930 is a safe upper bound
            row["pub"] = "1930"
            row["special"] = (row["special"] + "; " if row["special"] else "") + "first-publication year not found (Standard Ebooks edition: US public domain)"
        elif int(row["pub"]) > 1930:
            row["special"] = (row["special"] + "; " if row["special"] else "") + \
                f"date sources disagree (SE editions are US public domain; found {row['pub']}): check"
            row["pub"] = "1930"
        verdict, why, ill_ok = rights_gate.judge(row, 2026)
        if ill_name and not ill_year and ill_ok == "no" and "dates missing" in why:
            why = why.replace("illustrator dates missing", f"{ill_name} (died {ill_died}): confirm the pictures predate 1929")
        # ---- show-off hooks
        places = wd.get("places") or []
        real = [s for s in b["settings"] if s in REAL_PLACES]
        map_hook = (c and c["map"] == "1") or len(places) >= 2 or ("Travel" in b["genres"] and real) \
            or (len(real) >= 1 and "Adventure" in b["genres"])
        pic_hook = ill_ok == "yes"
        solo = e["lv_solo"]
        if c and c.get("lv_solo_example"):
            solo = [c["lv_solo_example"]] + solo
        audio_hook = bool(solo) and not tr  # a translation needs a recording of *our* translator
        if solo and tr:
            audio_hook = any(surname(t) in norm(" ".join(solo)) for t in b["translators"])  # rarely true
            audio_note = "solo recording exists; check it reads the same translation"
        else:
            audio_note = ""
        orig = b.get("original_language") or "English"
        lang_hook = orig != "English" and b.get("original_language") is not None
        hooks = [h for h, on in (("map", map_hook), ("pictures", pic_hook), ("audio", audio_hook),
                                 ("original-language", lang_hook)) if on]
        # ---- fame: Wikipedia languages (0-6) + 7reads list score (0-4)
        links = wd.get("links", 0)
        fame = 6 * math.log1p(links) / math.log1p(max_links) + 4 * (b["quality_score"] or 0) / 100
        shape_pen = 1.5 if COLLECTION.match(b["title"]) else 0
        shape_pen += 1 if (b["word_count"] or 0) > 400000 else 0
        score = round(len(hooks) * 10 + fame - shape_pen, 2)
        out.append({
            "slug": slug, "se_repo": b["id"], "title": b["title"], "author": row["author"],
            "translator": tr, "orig_language": orig, "fiction": b["fiction"],
            "genres": "; ".join(b["genres"]), "settings": "; ".join(b["settings"]),
            "themes": "; ".join(b["themes"]), "era": b["era"], "tradition": b["tradition"],
            "length": b["length"], "words": b["word_count"], "difficulty": b["difficulty"],
            "series": "; ".join(f"{s['name']} #{s['pos']}" for s in b.get("series") or []),
            "best_lists": "; ".join(b["best_lists"]), "list_score": b["quality_score"],
            "wikipedia_languages": links, "story_places": "; ".join(places[:12]),
            "pub": row["pub"], "died": row["died"], "t_died": row["t_died"],
            "illustrator": row["illustrator"], "ill_died": row["ill_died"],
            "pg_ids": " ".join(e["pg_ids"][:6]),
            "lv_english": e["lv_english"], "lv_solo": solo[0] if solo else "", "lv_note": audio_note,
            "lv_original_language": "; ".join(e["lv_other"]),
            "hooks": "+".join(hooks), "hook_count": len(hooks), "fame": round(fame, 2),
            "score": score, "rights": verdict, "illustrations": ill_ok, "rights_note": why,
            "top100_rank": top_rank.get(slug, ""), "published": "yes" if slug in batch1 or t1(b["title"]) in batch1_titles else "",
            "abstract": b.get("abstract") or "", "source_url": b["source_url"],
            "wikipedia": b.get("wikipedia") or "",
        })
    seen = {}
    for r in out:
        seen[r["slug"]] = seen.get(r["slug"], 0) + 1
    for r in out:  # "poetry", "short-fiction"...: add the author to keep slugs unique
        if seen[r["slug"]] > 1:
            r["slug"] = r["slug"] + "-" + slugify(r["author"].split(";")[0])
    out.sort(key=lambda r: -r["score"])
    for i, r in enumerate(out, 1):
        r["seed_rank"] = i
    cols = ["seed_rank"] + [k for k in out[0] if k != "seed_rank"]
    with open(ROOT / "catalog" / "se-seed.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, cols); w.writeheader(); w.writerows(out)

    # ---- batches 2-4: rights-clear, not batch 1, at most one title per author per batch,
    #      at most 3 per author overall, no two volumes of one series in a batch.
    pool = [r for r in out if r["rights"] in ("WORLD", "US-ONLY") and not r["published"] and r["hook_count"] >= 2]
    # Gutenberg-only titles already ranked in top100 (not in the SE database) join the pool
    have = {norm(r["title"]) for r in out}
    for t in top:
        if t["source"] == "gutenberg" and t["rights"] in ("WORLD", "US-ONLY") and norm(t["title"]) not in have \
                and t["slug"] not in batch1 and t1(t["title"]) not in batch1_titles:
            pool.append({"slug": t["slug"], "title": t["title"], "author": t["author"], "hooks": t["hooks"],
                         "hook_count": len(t["hooks"].split("+")), "score": len(t["hooks"].split("+")) * 10 + 3,
                         "rights": t["rights"], "rights_note": t["rights_note"], "lv_solo": t["librivox_solo"],
                         "series": "", "top100_rank": t["rank"], "genres": "", "source_url": "gutenberg"})
    pool.sort(key=lambda r: -r["score"])
    # hand picks (catalog/seed/extra.csv) go to the front of batch 2, through the same rights gate
    picks = []
    for x in csv.DictReader(open(ROOT / "catalog" / "seed" / "extra.csv", encoding="utf-8")):
        v, why, _ = rights_gate.judge(x, 2026)
        if v in ("WORLD", "US-ONLY"):
            picks.append({"slug": x["slug"], "title": x["title"], "author": x["author"], "hooks": x["hooks"],
                          "score": "pick", "rights": v, "rights_note": why, "lv_solo": x["lv_solo_example"],
                          "top100_rank": "", "series": "", "source_url": x["source"], "_used": True})
    batches, per_author = {2: list(picks), 3: [], 4: []}, {}
    for n in (2, 3, 4):
        seen_auth, seen_series = {r["author"] for r in batches[n]}, set()
        for r in pool:
            if len(batches[n]) == 25:
                break
            a, s = r["author"], r["series"].split(" #")[0]
            if r.get("_used") or a in seen_auth or per_author.get(a, 0) >= 3 or (s and s in seen_series):
                continue
            r["_used"] = True; seen_auth.add(a); per_author[a] = per_author.get(a, 0) + 1
            if s:
                seen_series.add(s)
            batches[n].append(r)
    with open(ROOT / "catalog" / "batches.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["batch", "pos", "slug", "title", "author", "hooks", "score", "rights", "rights_note",
                    "librivox_solo", "top100_rank", "source"])
        for n, rs in batches.items():
            for i, r in enumerate(rs, 1):
                w.writerow([n, i, r["slug"], r["title"], r["author"], r["hooks"], r["score"], r["rights"],
                            r["rights_note"], r["lv_solo"], r["top100_rank"],
                            r["source_url"] if r["source_url"] in ("gutenberg", "archive.org") else "standard-ebooks"])
    print(f"se-seed.csv: {len(out)} titles; batches.csv: " + ", ".join(f"batch {n} = {len(v)}" for n, v in batches.items()),
          file=sys.stderr)


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) < 2 or a[0] not in ("fetch", "build"):
        sys.exit(__doc__)
    if a[0] == "fetch":
        fetch(a[1], a[a.index("--pg") + 1] if "--pg" in a else None)
    else:
        build(a[1])
