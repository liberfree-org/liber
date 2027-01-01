#!/usr/bin/env python3
"""The production queue: every Standard Ebooks title with a solo LibriVox reading, made into
an enhanced Liber book, about ten an hour. See tools/queue/README.md.

Usage:
  python3 tools/queue/liberq.py build              # catalog/se-seed.csv -> catalog/queue/queue.csv (ranked)
  python3 tools/queue/liberq.py next N RUN         # claim the next N queued titles for run RUN, print slugs
  python3 tools/queue/liberq.py prep SLUG...       # fetch SE EPUB, convert, style, word check, recording
  python3 tools/queue/liberq.py set SLUG STATUS [REASON]   # queued|building|live|parked|held|audio
  python3 tools/queue/liberq.py feature SLUG F...  # record shipped features (notes people timeline map pictures audio)
  python3 tools/queue/liberq.py status             # counts, and the parked list
  python3 tools/queue/liberq.py log RUN "text"     # append a line to catalog/queue/LOG.md

State lives in catalog/queue/state.json, so any session (or a person) can pick up where the
last one stopped. MIT licence. Python 3 standard library only.
"""
import csv
import os
import datetime
import json
import re
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

# LIBERQ_DIR lets a second worker keep its own queue.csv/state.json (e.g. catalog/paths/a) so two
# branches never edit the same state file.
Q = Path(os.environ.get("LIBERQ_DIR", "catalog/queue"))
STATE = Q / "state.json"
WORK = Path("/tmp/liber-queue")
UA = {"User-Agent": "liber-queue-bot (+https://liberfree.org)"}
# Owned by other work: Holmes (its own thread), and anything already in books/ or batches.csv batch 4.
HOLMES = re.compile(r"sherlock|holmes|valley-of-fear|his-last-bow|hound-of-the-baskervilles|sign-of-the-four|study-in-scarlet")


# Books whose own text prints a plan, a map, a scrawl or a bar of music: the converter keeps those pictures.
PICTURES_IN_TEXT = {"the-hollow-needle", "erewhon", "flatland", "in-search-of-the-castaways", "phantastes", "the-food-of-the-gods", "the-fur-country",
                    "the-narrative-of-arthur-gordon-pym-of-nantucket", "the-wheels-of-chance", "tono-bungay", "topsy-turvy",
                    "when-the-world-shook",  # adventure shelf, 26 Dec 2026
                    "elizabeth-and-her-german-garden", "the-octopus", "mr-britling-sees-it-through", "the-box-office-murders",
                    "the-nebuly-coat", "the-man-in-the-queue", "hand-and-ring", "driven-back-to-eden", "the-charing-cross-mystery",
                    "ashton-kirk-investigator", "the-man-in-lower-ten", "the-ponson-case",
                    "the-tale-of-peter-rabbit-and-other-stories", "nonsense-books", "melville-short-stories", "the-swiss-family-robinson", "hardings-luck",
                    "lord-peter-views-the-body", "melmoth-the-wanderer", "sinister-street",
                    "beauvallet", "mystery-at-lynden-sands", "the-footsteps-at-the-lock",
                    "lost-mans-lane", "monsieur-lecoq", "erewhon-revisited",
                    "the-bishop-murder-case", "the-scarab-murder-case", "the-french-powder-mystery", "as-a-thief-in-the-night",
                    "ben-hur", "cimarron", "jibby-jones", "the-sound-and-the-fury",
                    "as-i-lay-dying", "smoky-the-cowhorse"}
# Modern matter Standard Ebooks prints that is not cleared for us: cut before converting.
LEAVE_OUT = {"winesburg-ohio": ["introduction"],   # Irving Howe’s introduction (Howe d. 1993, cites his own 1951 book)
             "jeeves-stories": ["editors-preface"]}   # the Standard Ebooks editor’s own preface (2019), not Wodehouse


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M")


def load_state():
    return json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}


def save_state(s):
    STATE.write_text(json.dumps(s, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def us_only_note(published, r):
    """The reader-facing line of a US-ONLY book. It names whoever's life+70 term still runs: the author, else the translator.
    Never the author's own term once it has ended (a Verne book said "in copyright until 1 January 1976")."""
    note = f"US public domain: first published {published}, more than 95 years ago."
    for who, col in (("author", "died"), ("translator", "t_died")):
        years = [int(y) for y in re.findall(r"\d{4}", r.get(col) or "")]
        if years and max(years) + 71 > datetime.date.today().year:
            return (f"{note} The {who} died in {max(years)}, so it is still in copyright in countries with a life+70 term"
                    f" until 1 January {max(years) + 71}.")
    if (r.get("translator") or "").strip() and not (r.get("t_died") or "").strip():
        return f"{note} The translator’s dates are not known, so the translation may still be in copyright in other countries."
    return f"{note} It may still be in copyright in other countries: check before you download it there."


def rows():
    return list(csv.DictReader(open(Q / "queue.csv", encoding="utf-8")))


def build():
    seed = list(csv.DictReader(open("catalog/se-seed.csv", encoding="utf-8")))
    live = {p.name for p in Path("books").iterdir() if p.is_dir()}
    b4 = {r["slug"] for r in csv.DictReader(open("catalog/batches.csv", encoding="utf-8")) if r["batch"] == "4"}
    state = load_state()
    out = []
    for r in seed:
        if not r["lv_solo"].strip() or HOLMES.search(r["slug"]):
            continue
        hooks = set(filter(None, r["hooks"].split("+")))
        audio = "audio" in hooks                         # solo reading of OUR translation
        pics = "pictures" in hooks and r["illustrations"] == "yes"
        mapp = "map" in hooks
        out.append({**{k: r[k] for k in ("slug", "se_repo", "title", "author", "translator", "rights", "rights_note",
                                           "died", "t_died", "illustrator", "ill_died", "pg_ids", "lv_solo", "source_url",
                                           "story_places", "settings", "genres", "abstract", "words")},
                    "audio": int(audio), "pictures": int(pics), "map": int(mapp), "score": r["score"],
                    "skip": "live" if r["slug"] in live else "batch4" if r["slug"] in b4 else ""})
    out.sort(key=lambda x: (-x["audio"], -x["pictures"], -x["map"], -float(x["score"] or 0)))
    for i, x in enumerate(out, 1):
        x["rank"] = i
        st = state.get(x["slug"])
        if st and st.get("status") in ("building", "ready", "live", "parked") and st.get("run"):
            continue                                   # queue work wins over the live/batch flags
        if x["skip"]:
            state[x["slug"]] = {**(st or {}), "status": "skip", "reason": x["skip"]}
        elif x["rights"] == "HOLD":
            state[x["slug"]] = {**(st or {}), "status": "held", "reason": x["rights_note"]}
        elif x["rights"] not in ("WORLD", "US-ONLY"):
            state[x["slug"]] = {**(st or {}), "status": "parked", "reason": f"rights {x['rights']}: {x['rights_note']}"}
        elif not st or st.get("status") in ("skip",):
            state[x["slug"]] = {"status": "queued"}
    cols = ["rank", "slug", "title", "author", "translator", "audio", "pictures", "map", "score", "rights", "rights_note",
            "skip", "died", "t_died", "illustrator", "ill_died", "pg_ids", "lv_solo", "se_repo", "source_url",
            "story_places", "settings", "genres", "words", "abstract"]
    Q.mkdir(parents=True, exist_ok=True)
    with open(Q / "queue.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(out)
    save_state(state)
    status()


def nxt(n, run):
    state = load_state()
    picked = []
    for r in rows():
        if len(picked) >= int(n):
            break
        if state.get(r["slug"], {}).get("status") == "queued":
            state[r["slug"]] = {"status": "building", "run": run, "updated": now()}
            picked.append(r["slug"])
    save_state(state)
    print(" ".join(picked))


def get(url, binary=False):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=180) as r:
        return r.read() if binary else r.read().decode("utf-8", "replace")


def fetch_epub(row, dest):
    """Standard Ebooks hands out the EPUB after a short-lived token (meta refresh on the download page)."""
    path = urllib.parse.urlparse(row["source_url"]).path.rstrip("/")
    tries = [(path, row["se_repo"])]            # single author, or author/title/illustrator
    parts = path.split("/")                     # /ebooks/<author>[/<author2>…]/<title>
    if len(parts) > 4:                          # several authors: SE joins them with "_" in the path, "-" in the file
        authors = parts[2:-1]
        tries.append(("/ebooks/" + "_".join(authors) + "/" + parts[-1], "-".join(authors) + "_" + parts[-1]))
    if len(parts) > 5:                          # several translators: "_" in the path, "-" in the file name
        two = "/".join(parts[:4])
        tries.append((two + "/" + "_".join(parts[4:]), f"{parts[2]}_{parts[3]}_" + "-".join(parts[4:])))
    for i, (p, name) in enumerate(tries):
        try:
            page = get(f"https://standardebooks.org{p}/downloads/{name}.epub")
            break
        except urllib.error.HTTPError:
            if i == len(tries) - 1:
                raise
    m = re.search(r'url=([^"\']+download-token[^"\']+)', page)
    data = get("https://standardebooks.org" + m.group(1).replace("&amp;", "&"), binary=True) if m else page.encode()
    if not data.startswith(b"PK"):
        raise RuntimeError("no EPUB from Standard Ebooks")
    if dest.exists():
        shutil.rmtree(dest)
    (dest / "src").mkdir(parents=True)
    ep = dest / "book.epub"
    ep.write_bytes(data)
    zipfile.ZipFile(ep).extractall(dest / "src")
    return dest


def librivox_id(row):
    """lv_solo is 'Reader https://librivox.org/<page>/'; find the recording's id by title search."""
    url = row["lv_solo"].split()[-1].rstrip("/")
    last = row["author"].split()[-1]
    queries = [("title", row["title"]), ("title", row["title"].split(":")[0]), ("author", last)]
    for field, q in queries:
        api = ("https://librivox.org/api/feed/audiobooks/?format=json&limit=500&fields=%7Bid,url_librivox%7D&"
               + field + "=" + urllib.parse.quote(q))
        try:
            books = json.loads(get(api)).get("books", [])
        except Exception:
            books = []
        for b in books:
            if b.get("url_librivox", "").replace("http://", "https://").rstrip("/") == url.replace("http://", "https://"):
                return b["id"]
    return None


def prep(slugs):
    by = {r["slug"]: r for r in rows()}
    state = load_state()
    for slug in slugs:
        r = by[slug]
        try:
            d = fetch_epub(r, WORK / slug)
            for name in LEAVE_OUT.get(slug, []):
                opf_p = next(d.glob("src/**/content.opf"))
                t = opf_p.read_text(encoding="utf-8")
                opf_p.write_text(re.sub(rf'<item(ref)? [^>]*"(text/)?{name}\.xhtml"[^>]*/>', "", t), encoding="utf-8")
                (opf_p.parent / "text" / f"{name}.xhtml").unlink()
            opf = next(d.glob("src/**/content.opf")).read_text(encoding="utf-8")
            lang = (re.search(r"<dc:language>([^<]+)", opf) or [None, "en-GB"])[1]
            authors = [{"name": a.strip(), "role": "author"} for a in r["author"].split(";")]
            if r["translator"].strip():
                authors += [{"name": t.strip(), "role": "translator"} for t in r["translator"].split(";")]
            seeds = list(csv.DictReader(open("catalog/se-seed.csv", encoding="utf-8")))
            seed = next((x for x in seeds if r.get("se_repo") and x["se_repo"] == r["se_repo"]), None) or {x["slug"]: x for x in seeds}.get(slug, {"pub": ""})   # a title newer than the seed: its queue row says the year
            if r.get("published", "").lstrip("-").isdigit():   # a hand-checked year wins over the seed
                seed = {**seed, "pub": r["published"]}
            cfg = {"slug": slug, "repo": f"se/{slug}", "title": r["title"], "authors": authors, "language": lang,
                   "published": int(seed["pub"]) if seed["pub"].lstrip("-").isdigit() else seed["pub"],
                   "edition": datetime.date.today().isoformat(), "source": r["source_url"],
                   "rights_check": f"{r['rights']} (rights_gate.py, {datetime.date.today():%d %b %Y})"
                   + (f"; flagged UK/EU risk: {r['rights_note']}" if r["rights"] == "US-ONLY" else "")}
            if r["slug"] in PICTURES_IN_TEXT:
                cfg["images"] = True
            pub = cfg["published"] if isinstance(cfg["published"], int) else 0
            if pub > datetime.date.today().year - 96:   # after the 95-year line: US public domain only because the copyright was never renewed (Charlie, 12 Dec 2026)
                cfg["rightsRegion"] = "US"
                cfg["rightsNote"] = (f"US public domain: first published {pub}, copyright not renewed "
                                     "(Standard Ebooks' US research). Still in copyright in the UK and EU.")
            elif r["rights"] == "US-ONLY":   # US public domain by date, but the author's life+70 term still runs elsewhere
                cfg["rightsRegion"] = "US"
                cfg["rightsNote"] = us_only_note(pub or cfg["published"], r)
            opts = Path("tools") / slug / "convert.json"   # this book's converter options ("fixes", "flat_parts", "split_chapters")
            if opts.exists():
                cfg.update(json.loads(opts.read_text(encoding="utf-8")))
            (Q / "configs").mkdir(parents=True, exist_ok=True)
            (Q / "configs" / f"{slug}.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            book = Path("books") / slug
            if book.exists():
                shutil.rmtree(book)
            run(["python3", "tools/bulk/se_convert.py", str(d), str(book), str(Q / "configs" / f"{slug}.json")])
            shutil.copy("books/read/liber.js", book / "liber.js")
            (book / "style.css").write_text(Path("books/pride-and-prejudice/style.css").read_text(encoding="utf-8")
                                            + Path("tools/bulk/shapes.css").read_text(encoding="utf-8"), encoding="utf-8")
            if cfg.get("images"):
                with open(book / "style.css", "a", encoding="utf-8") as f:
                    f.write(Path("tools/imagebook/figures.css").read_text(encoding="utf-8"))
                    f.write("/* ---- This book only ---- */\n.chapter img.inline-art { display: inline-block; vertical-align: middle; max-width: 100%; height: auto; }\n")
            gain = "0.06" if any(g in r["genres"] for g in ("Poetry", "Drama", "Plays")) or int(r["words"] or 0) < 40000 else "0.03"
            run(["python3", "tools/bulk/check_book.py", str(book), str(d)], env={"LIBER_MAX_GAIN": gain})
            msg = "converted"
            if r["audio"] == "1":
                lid = librivox_id(r)
                if lid:
                    run(["python3", "tools/audio/librivox.py", slug, str(lid)])
                    msg += f", recording {lid}"
                else:
                    msg += ", recording not found"
            state[slug] = {**state.get(slug, {}), "status": "building", "updated": now(), "note": msg}
            print(slug, "->", msg)
        except Exception as e:
            state[slug] = {**state.get(slug, {}), "status": "parked", "reason": f"prep: {str(e)[-300:]}", "updated": now()}
            print(slug, "PARKED", str(e)[-300:])
        save_state(state)


MAP_FILES = ["basemap.json", "coast.geojson", "lib", "liber-map.js", "readme.md"]


def about(slug, man, src, layers):
    """The 'About this edition' paragraphs, from what the book actually has."""
    a = [x["name"] for x in man["authors"] if x.get("role") == "author"]
    t = [x["name"] for x in man["authors"] if x.get("role") == "translator"]
    text = (f"<strong>Text.</strong> {', '.join(a)}, <cite>{man['title']}</cite>, first published {man['published']}"
            + (f", translated by {' and '.join(t)}" if t else "") + f". The transcription comes from "
            f"<a href=\"{man['source']}\">Standard Ebooks</a>, who dedicate their work to the public domain (CC0). "
            + ("Only the text, the figures printed in it, and the metadata were used." if slug in PICTURES_IN_TEXT
               else "Only the text and metadata were used."))
    if "gutenberg.org" in man.get("source", ""):   # pg_convert books: plain credit, no PG trademark beyond it
        pg = Path("catalog/gutenberg") / f"{slug}.json"
        extra = json.loads(pg.read_text(encoding="utf-8")).get("about", "") if pg.exists() else ""
        text = (f"<strong>Text.</strong> {', '.join(a)}, <cite>{man['title']}</cite>, first published {man['published']}"
                + (f", translated by {' and '.join(t)}" if t else "") + f". Text from <a href=\"{man['source']}\">Project Gutenberg</a>. "
                "Only the public-domain text was used: the transcribers’ header, licence and added matter are left out."
                + (f" {extra}" if extra else ""))
    elif "standardebooks.org" not in man.get("source", "") and (pg := Path("catalog/gutenberg") / f"{slug}.json").exists():
        # read from library scans or another transcription: the config's own words say where the text comes from
        host = "the Internet Archive" if "archive.org" in man["source"] else "the source"
        text = (f"<strong>Text.</strong> {' and '.join(a)}, <cite>{man['title']}</cite>, first published {man['published']}"
                + (f", translated by {' and '.join(t)}" if t else "")
                + f". {json.loads(pg.read_text(encoding='utf-8')).get('about', '')} <a href=\"{man['source']}\">See it at {host}</a>.").replace("  ", " ")
    st = Path("tools") / slug / "store.json"          # "text_note": a word on the edition (a split, a joined volume)
    if st.exists() and (note := json.loads(st.read_text(encoding="utf-8")).get("text_note")):
        text += f" {note}"
    made = [n for n, k in (("the notes", "notes"), ("who’s who", "people"), ("timeline", "timeline"), ("story map", "places"))
            if k in layers]
    lay = "<strong>Layers.</strong> Everything extra sits on top of the text in separate files and never changes it. Turn layers on and off with the settings button."
    if "plates" in layers:
        lay += f" The illustrations: {src.get('plates_by', '')}"
    if made:
        lay += f" {', '.join(made[:-1]) + ' and ' + made[-1] if len(made) > 1 else made[0]} were written by Claude, an AI, and are labelled as such (CC BY 4.0)."
        lay = lay.replace(" the notes", " The notes", 1) if made[0] == "the notes" else lay
    if "audio" in layers:
        lay += f" Read to me plays {layers['audio']}’s LibriVox recording (public domain), streamed from the Internet Archive."
    if "places" in layers:
        lay += " The story map draws OpenStreetMap data (© OpenStreetMap contributors, ODbL) via Protomaps, over a Natural Earth coastline (public domain)."
    return ["This is a Liber book: plain web pages you can read in any browser, keep forever, and share freely. No app, no account, no DRM.",
            text, lay,
            "<strong>Rights.</strong> The text is in the public domain" + (" in the United States; check before you download it elsewhere" if "US-ONLY" in man.get("rights_check", "") else "")
            + ". The cover, layout and styling of this edition are by the Liber contributors, licensed <a href=\"https://creativecommons.org/licenses/by/4.0/\">CC BY 4.0</a>.",
            "<strong>Share.</strong> Every paragraph has a permanent address. Tap <strong>Share</strong> while reading, or select a few words, to send a link that opens the book at that exact line, or a picture of the quote. Learn more at <a href=\"https://liberfree.org\">liberfree.org</a>."]


def store_entry(slug, man, st, r, counts):
    cat_p = Path("store/catalog.json")
    cat = json.loads(cat_p.read_text(encoding="utf-8"))
    t = [x["name"] for x in man["authors"] if x.get("role") == "translator"]
    hl = []
    feats = []
    if counts.get("plates"):
        who = re.sub(r"^made\b:? ?(\d+ )?(by )?", "", st.get("illustrator") or "the first illustrators").strip()   # a whole "made: 12 engravings by X" can land here
        sep = " by" if who[:1].isupper() or who.startswith("the ") else ":" if who else ""
        hl.append(f"{counts['plates']} illustrations{sep}{' ' + who if who else ''}, beside the moments they show")
        feats.append("pictures")
    hl.append("Send any line as a link that opens at that exact sentence, or as a picture")
    if counts.get("notes"):
        hl.append(f"{st.get('notes_line', 'Notes')}, one tap away ({counts['notes']} notes, written by AI and labelled)")
    if counts.get("places"):
        hl.append("A story map that follows the book as you read (written by AI and labelled)")
        feats.append("map")
    if counts.get("people"):
        hl.append("Who’s who and a timeline, spoiler-safe: nothing past the page you have reached")
    hl.append("Keep the whole book on your phone: it opens offline, at your page")
    if t:
        hl.append(f"Translated by {' and '.join(t)}")
    entry = {"slug": slug, "title": man["title"], "author": " and ".join(a.strip() for a in r["author"].split(";")), "year": int(str(man["published"])[:4]) if str(man["published"])[:4].isdigit() else man["published"],
             "edition": "The Liber edition", "price": 0, "stripePriceId": None, "blurb": st["blurb"], "features": feats,
             "genres": st.get("genres", [])[:2], "lang": man["language"][:2], "highlights": hl}
    if r["rights"] == "US-ONLY":
        entry["rights"] = "US-ONLY"
        if man.get("rightsNote"):   # the reader-facing note; rights_note in the queue is working notes, not copy
            entry["highlights"].append(man["rightsNote"])
        else:
            entry["highlights"].append(f"Public domain in the United States. {r['rights_note']}: check before you download it in the UK or EU")
    cat["books"] = [b for b in cat["books"] if b["slug"] != slug] + [entry]
    cat_p.write_text(json.dumps(cat, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def fix_people(p):
    """Every person must sit in a family, or the who's-who page links to a card that is not there."""
    if not p.exists():
        return
    d = json.loads(p.read_text(encoding="utf-8"))
    ids = {x["id"] for x in d.get("people", [])}
    d["families"] = [f for f in d.get("families", []) if f["id"] != "others"]
    placed = {i for f in d["families"] for i in f.get("parents", []) + f.get("children", []) + f.get("also", [])}
    seen = set()
    for f in d.get("families", []):        # a person listed in two families makes a duplicate card ID
        for k in ("parents", "children", "also"):
            f[k] = [i for i in f.get(k, []) if not (i in seen or seen.add(i))]
    loose = [i for i in ids if i not in placed]
    d["marriages"] = [m for m in d.get("marriages", []) if m.get("a") in ids and m.get("b") in ids]
    if loose:
        d["families"].append({"id": "others", "title": "Others", "parents": [], "children": sorted(loose)})
    p.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def fix_places(p):
    """Map group IDs become HTML IDs: no spaces."""
    if not p.exists():
        return
    d = json.loads(p.read_text(encoding="utf-8"))
    for g in d.get("groups", []):
        g[0] = re.sub(r"[^a-z0-9-]+", "-", g[0].lower()).strip("-")
    p.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def finish(slugs):
    by = {r["slug"]: r for r in rows()}
    state = load_state()
    for slug in slugs:
        r, book, src = by[slug], Path("books") / slug, Path("tools") / slug
        try:
            # Pictures live in R2 (tools/media.mjs): fetch any this book already has (a re-finish).
            run(["node", "tools/media.mjs", "pull", str(book), "store/site/covers"])
            fix_people(src / "people.json")
            fix_places(src / "places.json")
            out = run(["python3", "tools/liber-layers.py", str(book), str(src)])
            counts = {k.split()[0].rstrip(":").replace("events", ""): int(v) for k, v in
                      (l.rsplit(":", 1) for l in out.splitlines() if ":" in l and l.rsplit(":", 1)[1].strip().isdigit())}
            counts = {("places" if k.startswith("places") else k): v for k, v in counts.items()}
            if (book / "layers/places.json").exists():
                counts["places"] = len(json.loads((book / "layers/places.json").read_text(encoding="utf-8")).get("places", [])) or 1
                (book / "map").mkdir(exist_ok=True)
                for f in MAP_FILES:
                    s_ = Path("books/read/map" if f == "liber-map.js" else "books/around-the-world-in-eighty-days/map") / f
                    (shutil.copytree(s_, book / "map" / f, dirs_exist_ok=True) if s_.is_dir() else shutil.copy(s_, book / "map" / f))
            man = json.loads((book / "book.json").read_text(encoding="utf-8"))
            cfg = json.loads((src / "book.json").read_text(encoding="utf-8"))
            st = json.loads((src / "store.json").read_text(encoding="utf-8"))
            plates = json.loads((src / "plates.json").read_text(encoding="utf-8")) if (src / "plates.json").exists() else {}
            st["illustrator"] = st.get("illustrator") or (re.sub(r"^made: \d+ by ", "", st.get("pictures", "")) if st.get("pictures", "").startswith("made") else "")
            layers = {l["id"]: True for l in cfg.get("layers", []) if (book / l["file"]).exists()}
            reader = None
            if (book / "layers/audio.json").exists():
                reader = json.loads((book / "layers/audio.json").read_text(encoding="utf-8"))["reader"]
                layers["audio"] = reader
            if (book / "timeline.html").exists():
                layers["timeline"] = True
            cfg["_about"] = about(slug, man, {"plates_by": plates.get("by", "")}, layers)
            (src / "book.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            run(["python3", "tools/liber-book-config.py", str(book), str(src)])
            feats = [k for k in ("notes", "people", "timeline", "places", "plates") if k in layers or counts.get(k)]
            # The store entry goes in only after every gate passes (a catalog entry with no book
            # folder breaks the Bookstream build); install.py needs the entry, so it comes after.
            pending_audio = bool(reader)
            lock = Path("books") / f"{slug}.ids.json"
            if lock.exists():
                shutil.move(str(lock), f"catalog/ids/{slug}.ids.json")
            run(["node", "tools/covers/make-covers.mjs", slug])
            run(["python3", "tools/liber-pack.py", str(book)])
            run(["node", "tools/libercheck/cli.mjs", str(book), "--ids", f"catalog/ids/{slug}.ids.json"])
            run(["node", "tools/epub/cli.mjs", str(book), "-o", f"/tmp/liber-queue/{slug}.epub"])
            if Path("/tmp/epubcheck/epubcheck.jar").exists():
                run(["java", "-jar", "/tmp/epubcheck/epubcheck.jar", "--failonwarnings", "-q", f"/tmp/liber-queue/{slug}.epub"])
            store_entry(slug, man, st, r, counts)
            if pending_audio:
                run(["python3", "tools/audio/install.py", slug])
                run(["python3", "tools/liber-pack.py", str(book)])
                run(["node", "tools/libercheck/cli.mjs", str(book), "--ids", f"catalog/ids/{slug}.ids.json"])
                feats.append("audio")
            state[slug] = {**state.get(slug, {}), "status": "ready", "features": feats, "updated": now(), "counts": counts}
            state[slug].pop("reason", None)
            print(slug, "READY", feats, counts)
        except Exception as e:
            state[slug] = {**state.get(slug, {}), "status": "parked", "reason": f"finish: {str(e)[-400:]}", "updated": now()}
            print(slug, "PARKED", str(e)[-400:])
        save_state(state)


def run(cmd, env=None):
    import os
    p = subprocess.run(cmd, capture_output=True, text=True, env={**os.environ, **(env or {})})
    if p.returncode:
        raise RuntimeError(f"{' '.join(cmd[:2])}: {(p.stdout + p.stderr).strip()[-400:]}")
    return p.stdout


def set_status(slug, status, reason=""):
    s = load_state()
    s[slug] = {**s.get(slug, {}), "status": status, "updated": now()}
    if reason:
        s[slug]["reason"] = reason
    elif status == "live":
        s[slug].pop("reason", None)
    save_state(s)


def feature(slug, feats):
    s = load_state()
    s[slug] = {**s.get(slug, {}), "features": sorted(set(s.get(slug, {}).get("features", [])) | set(feats))}
    save_state(s)


def status():
    s = load_state()
    from collections import Counter
    print(dict(Counter(v["status"] for v in s.values())))
    for k, v in sorted(s.items()):
        if v["status"] == "parked":
            print("parked:", k, "-", v.get("reason", "")[:160])


def log(run_id, text):
    p = Q / "LOG.md"
    if not p.exists():
        p.write_text("# Production queue log\n\nNewest last. One block per run.\n", encoding="utf-8")
    with open(p, "a", encoding="utf-8") as f:
        f.write(f"\n## Run {run_id} ({now()} UTC)\n{text.strip()}\n")


if __name__ == "__main__":
    a = sys.argv[1:]
    {"build": lambda: build(), "next": lambda: nxt(a[1], a[2]), "prep": lambda: prep(a[1:]), "finish": lambda: finish(a[1:]),
     "set": lambda: set_status(a[1], a[2], " ".join(a[3:])), "feature": lambda: feature(a[1], a[2:]),
     "status": lambda: status(), "log": lambda: log(a[1], a[2])}[a[0]]()
