#!/usr/bin/env python3
"""Bring a book that is already live up to the full set of layers, without touching its text.

Usage:
  python3 tools/queue/upgrade.py start  <slug>...   sources for the writer in tools/<slug>/ (the live notes come back as notes.json)
  python3 tools/queue/upgrade.py finish <slug>...   build the layers, pages, Rights Page and store entry, then check the book

  python3 tools/queue/upgrade.py release <slug>...  a newly converted title: everything above plus title page, front pages, price and preview (needs LIBERQ_DIR)

The writer adds people.json, timeline.json, places.json, glossary.json, plates.json (WRITER.md) and upgrade.json:
  {"abouts": {"notes": "...", "people": "...", "places": "...", "glossary": "...", "plates": "..."},
   "notes_line": "Notes on ...", "map_line": "from X to Y", "pictures_line": "...", "rights_pictures": "...",
   "more_lines": ["other lines for the store page"]}
Unlike `liberq.py finish` this edits book.json, contents and the Rights Page in place, so the dedication, the audio layer and
the ending pages of a live book stay. Licence: MIT.
"""
import datetime, fcntl, html, importlib.util, json, re, shutil, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
_s = importlib.util.spec_from_file_location("liberq", HERE / "liberq.py")
liberq = importlib.util.module_from_spec(_s)
_s.loader.exec_module(liberq)
run = liberq.run

CHECKOUT = "https://buy.stripe.com/8x214oclkaYO5nH3D5ebu05"     # the shared $0.99 payment link
ORDER = ["plates", "notes", "money", "first-edition", "analysis", "people", "timeline", "places", "glossary"]
TITLES = {"money": ("Money", None, True, False),
          "plates": ("Pictures", None, False, True), "notes": ("Notes", None, True, False),
          "people": ("Who’s who", None, True, False), "places": ("Story map", None, True, True),
          "glossary": ("Glossary", "wiki", True, False)}   # title, kind, ai, on
PAGES = [("people.html", "Characters"), ("timeline.html", "Timeline"), ("places.html", "Places"),
         ("glossary.html", "Glossary"), ("illustrations.html", "Pictures")]


def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def save(p, d, indent=1):
    Path(p).write_text(json.dumps(d, ensure_ascii=False, indent=indent) + "\n", encoding="utf-8")


def start(slug):
    book, src = Path("books") / slug, Path("tools") / slug
    src.mkdir(exist_ok=True)
    p = book / "layers/notes.json"
    if p.exists() and not (src / "notes.json").exists():
        d = load(p)
        rows = [[int(i["at"][1:4]), i["quote"], i["text"]] for i in d["items"]]
        head = {k: d[k] for k in ("id", "title", "description", "by", "ai", "licence") if k in d}
        save(src / "notes.json", {**head, "notes": rows})
    print(slug, "started")


def serial(xs):
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + ("," if len(xs) > 2 else "") + " and " + xs[-1]


def rights(book, man, up):
    """The lines of the Rights Page that depend on the layers: Edition, Made with AI, Pictures, Map, the ID line."""
    p = book / "rights.html"
    s = p.read_text(encoding="utf-8")
    d = datetime.date.fromisoformat(man["edition"])
    s = re.sub(r"(The Sideways edition), [A-Z][a-z]+ \d+, \d{4}", rf"\1, {d:%B} {d.day}, {d.year}", s)
    s = re.sub(r"(class=\"rights-id\">.*?edition )\d{4}-\d\d-\d\d", rf"\g<1>{man['edition']}", s)
    ai = [l["title"] for l in man["layers"] if l.get("ai") and l["id"] != "timeline"]
    if ai:
        line = (f"<p><strong>Made with AI.</strong> These parts were made by Claude, an AI, and are labeled where they appear: the "
                f"{html.escape(serial(ai), quote=False)} layer{'s' if len(ai) > 1 else ''}"
                + (", and the Timeline" if (book / "timeline.html").exists() else "") + ". Nothing made by AI changes the text.</p>")
        s = re.sub(r"<p><strong>Made with AI\.</strong>.*?</p>", lambda m: line, s, flags=re.S)
        assert "Made with AI." in s, f"{book}: no Made with AI line on the Rights Page"
    extra = ""
    ids = {l["id"] for l in man["layers"]}
    if "plates" in ids and up.get("rights_pictures"):
        extra += f"  <p><strong>Pictures.</strong> {up['rights_pictures']}</p>\n"
    if "places" in ids:
        extra += ("  <p><strong>Map.</strong> The story map draws OpenStreetMap data (© OpenStreetMap contributors, ODbL) via Protomaps, "
                  "over a Natural Earth coastline (public domain).</p>\n")
    if "plates" in ids and up.get("rights_pictures"):
        s = re.sub(r"  <p><strong>Pictures[^<]*</strong>.*?</p>\n", "", s, flags=re.S)
    s = re.sub(r"  <p><strong>Map\.</strong>.*?</p>\n", "", s, flags=re.S)
    assert "  <p><strong>Language.</strong>" in s, f"{book}: no Language line on the Rights Page"
    s = s.replace("  <p><strong>Language.</strong>", extra + "  <p><strong>Language.</strong>", 1)
    p.write_text(s, encoding="utf-8")


def store(slug, book, up, counts):
    cat = load("store/catalog.json")
    e = next(b for b in cat["books"] if b["slug"] == slug)
    had = e["features"]
    e["features"] = [f for f in ("pictures", "map", "audio") if f in had or (f == "pictures" and counts.get("plates")) or (f == "map" and counts.get("places"))]
    # The notes line the book already has says what they are about: keep its words unless upgrade.json has new ones.
    told = next((m.group(1) for h in e["highlights"] if (m := re.match(r"(Notes on .+?), one tap away", h))), "Notes")
    more = up.get("more_lines") or []
    keep = [h for h in e["highlights"] if h not in more and not re.search(
        r"^\d+ .*(illustrations|pictures|drawings|etchings|plates)|^Notes on|^Notes, one tap|^\d+ notes|story map|Story map|^A map |Who’s who|who’s who|[Gg]lossary|^Characters, timeline", h)]
    new = []
    if counts.get("plates"):
        new.append(up.get("pictures_line") or f"{counts['plates']} pictures beside the moments they show")
    # The same for the map line, for books that already have a map.
    drawn = next((h for h in e["highlights"] if re.match(r"A (story )?map ", h)), None)
    if counts.get("places"):
        new.append(drawn if drawn and not up.get("map_line") else "A story map that follows the book as you read" + (f", {up['map_line']}" if up.get("map_line") else "") + " (written by AI and labeled)")
    if counts.get("notes"):
        new.append(f"{up.get('notes_line') or told}, one tap away ({counts['notes']} notes, written by AI and labeled)")
    g = f"A glossary of {counts['glossary']} old words, a who’s who" if counts.get("glossary") else "A who’s who"
    if counts.get("people"):
        new.append(g + (", and a timeline" if counts.get("timeline") and counts.get("glossary") else " and a timeline" if counts.get("timeline") else "")
                   + ", spoiler-safe: nothing past the page you have reached")
    # "25 1837–39 illustrations by X, ..." reads better as "25 illustrations by X (1837–39), ..."
    new = [re.sub(r"^(\d+) (\d{4}(?:–\d+)?) (\w+) by ([^,]+)", r"\1 \3 by \4 (\2)", h) for h in new]
    e["highlights"] = new + more + keep
    save("store/catalog.json", cat, 2)


def finish(slug):
    book, src = Path("books") / slug, Path("tools") / slug
    up = load(src / "upgrade.json")
    run(["node", "tools/media.mjs", "pull", str(book)])
    liberq.fix_people(src / "people.json")
    liberq.fix_places(src / "places.json")
    old = {l["id"]: l for l in load(book / "book.json")["layers"]}
    run(["python3", "tools/liber-layers.py", str(book), str(src)])
    if (src / "glossary.json").exists():
        run(["python3", "tools/glossary/build.py", slug])
    if (book / "layers/places.json").exists():
        (book / "map").mkdir(exist_ok=True)
        for f in liberq.MAP_FILES:
            a = Path("books/read/map" if f == "liber-map.js" else "books/around-the-world-in-eighty-days/map") / f
            (shutil.copytree(a, book / "map" / f, dirs_exist_ok=True) if a.is_dir() else shutil.copy(a, book / "map" / f))
    man = load(book / "book.json")
    layers = []
    for i in ORDER:
        f = book / "layers" / f"{i}.json"
        l = old.get(i)
        if i in TITLES and f.exists():
            t, kind, ai, on = TITLES[i]
            l = l or {"id": i, "file": f"layers/{i}.json", "title": t, **({"kind": kind} if kind else {}), "about": "", "ai": ai, "on": on}
            l["about"] = up.get("abouts", {}).get(i) or l["about"] or ("Tap a name to see who they are." if i == "people" else "")
            assert l["about"], f"{slug}: upgrade.json needs abouts.{i}"
        if l:
            layers.append(l)
    layers += [l for i, l in old.items() if i not in ORDER]
    man["layers"] = layers
    if any(l["id"] == "plates" for l in layers):
        man.setdefault("layout", "facing")
    man["edition"] = datetime.date.today().isoformat()
    ref = {f for f, _ in PAGES}
    # A book of history says "Who’s who" where a novel says "Characters": keep the name each page already has.
    named = {e["file"]: e["title"] for e in man["extras"]}
    pages = [{"file": f, "title": named.get(f, t)} for f, t in PAGES if (book / f).exists()]
    man["extras"] = [e for e in man["extras"] if e["file"] not in ref] + pages
    save(book / "book.json", man, 2)
    rights(book, man, up)
    run(["python3", "tools/end-pages/build.py", slug])
    run(["node", "tools/toc-numbers.mjs", slug])
    save(src / "book.json", {"layers": layers, "extras": pages})
    n = lambda i, k="items": len(load(book / f"layers/{i}.json")[k]) if (book / f"layers/{i}.json").exists() else 0
    counts = {"plates": n("plates"), "notes": n("notes"), "people": n("people"), "timeline": n("timeline"),
              "places": n("places", "places"), "glossary": n("glossary")}
    run(["python3", "tools/liber-pack.py", str(book)])
    run(["node", "tools/libercheck/cli.mjs", str(book), "--ids", f"catalog/ids/{slug}.ids.json"])
    Path("/tmp/liber-queue").mkdir(exist_ok=True)
    run(["node", "tools/epub/cli.mjs", str(book), "-o", f"/tmp/liber-queue/{slug}.epub"])
    if Path("/tmp/epubcheck/epubcheck.jar").exists():
        run(["java", "-jar", "/tmp/epubcheck/epubcheck.jar", "--failonwarnings", "-q", f"/tmp/liber-queue/{slug}.epub"])
    with open("/tmp/liber-queue/catalog.lock", "w") as lock:   # several books can finish at once
        fcntl.flock(lock, fcntl.LOCK_EX)
        store(slug, book, up, counts)
    print(slug, "READY", counts)


def release(slug):
    """A newly converted title, all the way: config, liberq finish, front and end pages, upgrade finish, price and preview.
    Run with LIBERQ_DIR set to the queue that holds the book."""
    book, src = Path("books") / slug, Path("tools") / slug
    up = load(src / "upgrade.json")
    man = load(book / "book.json")
    man["edition"] = datetime.date.today().isoformat()
    row = {r["slug"]: r for r in liberq.rows()}[slug]
    if row["rights"] == "US-ONLY" and "rightsNote" not in man:      # the reader-facing line
        man["rightsNote"] = liberq.us_only_note(man["published"], row)
    save(book / "book.json", man, 2)
    if not (book / "rights.html").exists():
        layers = []
        for i, (t, kind, ai, on) in TITLES.items():
            if (src / f"{i}.json").exists():
                layers.append({"id": i, "file": f"layers/{i}.json", "title": t, **({"kind": kind} if kind else {}),
                               "about": up["abouts"].get(i) or "Tap a name to see who they are.", "ai": ai, "on": on})
        save(src / "book.json", {"layers": layers, "extras": [{"file": f, "title": t} for f, t in PAGES]})
        with open("/tmp/liber-queue/catalog.lock", "w") as lock:       # liberq writes shared files (state, catalog)
            fcntl.flock(lock, fcntl.LOCK_EX)
            liberq.finish([slug])
        assert liberq.load_state()[slug]["status"] == "ready", liberq.load_state()[slug].get("reason")
        run(["python3", "tools/end-pages/rollout.py", slug])
    finish(slug)
    man = load(book / "book.json")
    words = [(c["file"], c.get("words", 0)) for c in man["chapters"]]
    total, got, preview = sum(w for _, w in words), 0, []
    for f, w in words[:5]:                       # the first chapters, about a tenth of the book
        if got + w > total * 0.12 and got:
            break
        preview.append(f)
        got += w
    with open("/tmp/liber-queue/catalog.lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        cat = load("store/catalog.json")
        e = next(b for b in cat["books"] if b["slug"] == slug)
        e.update(price=99, checkoutUrl=CHECKOUT, preview=preview)
        save("store/catalog.json", cat, 2)
    print(slug, "RELEASED preview", preview, f"{got * 100 // total}%")


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in ("start", "finish", "release"):
        sys.exit(__doc__)
    bad = 0
    for s in sys.argv[2:]:
        try:
            {"start": start, "finish": finish, "release": release}[sys.argv[1]](s)
        except Exception as e:
            bad = 1
            print(s, "FAILED", str(e)[-600:])
    sys.exit(bad)
