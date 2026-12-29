#!/usr/bin/env python3
"""Build a book's layers and extra pages from editor-friendly sources.

Usage: python3 tools/liber-layers.py <book-folder> <sources-folder>

Layers sit on top of the text, never inside it. Each one is a JSON file in
<book>/layers/ whose items point at paragraph IDs ("at": "c034-p0012"). The
sources say "chapter 34, the paragraph containing this phrase", so editors never
type IDs; this tool finds the paragraph, checks the phrase is there once, and
writes the IDs out. It fails loudly if a phrase is missing.

Sources (all optional):
  notes.json     popup notes:   [chapter, phrase, note]
  money.json     sums of money: [chapter, phrase, pounds, pounds_high|null, yearly, label] + "rates"
  plates.json    illustrations: [chapter, phrase or null, image file, slug, caption, credit, film (optional)]
                 (builds illustrations.html, a spoiler-safe gallery)
  people.json    who's who, families and marriages (also builds people.html)
  timeline.json  events:        [when, chapter, phrase or null, text]  (builds timeline.html)
  places.json    story map:     places, plus scenes [chapter, phrase or null, place],
                 routes [chapter, phrase, [places], label] and mentions
                 [chapter, phrase, place]  (builds places.html)

Images are resized with Pillow (pip install pillow): a thumbnail and a
full-size copy go to <book>/images/plates/.

Licence: MIT (see LICENSE).
"""
import html
import json
import re
import shutil
import sys
from pathlib import Path

LAYER_VERSION = "0.1"
P_RE = re.compile(r'<(p|h1)\s+id="([^"]+)"[^>]*>(.*?)</\1>', re.S)


def load_chapter(book, n):
    text = (book / f"ch-{n:03d}.html").read_text(encoding="utf-8")
    out = []
    for m in P_RE.finditer(text):
        raw = html.unescape(m.group(3))
        plain = re.sub(r"<[^>]+>", "", raw)
        segments = [html.unescape(s) for s in re.split(r"<[^>]+>", m.group(3))]
        out.append((m.group(2), plain, segments))
    return out


CACHE = {}
LABELS = {}   # chapter number -> "Chapter 3", or "Part II, Chapter I" in books with parts
FICTION = [True]   # book.json "fiction": false -> "book order", and nothing stays hidden (no spoilers to keep)


def ch_label(n):
    return LABELS.get(n, f"Chapter {n}")


def set_labels(manifest):
    """Chapter names as the book prints them. Books split into parts repeat "Chapter I",
    so those get the part in front. Files that are not ch-NNN.html (notes) are skipped."""
    part = None
    has_parts = any(c.get("title", "").startswith(("Part ", "Book ")) for c in manifest["chapters"])
    numbered = any(c.get("title", "").startswith("Chapter ") for c in manifest["chapters"])
    for c in manifest["chapters"]:
        m = re.match(r"ch-(\d{3})\.html$", c["file"])
        if not m:
            continue
        n, t = int(m.group(1)), c.get("title", "")
        if not t:
            continue
        if not has_parts:
            if numbered:   # front matter shifts the files, so ch-008.html can be "Chapter VI"
                LABELS[n] = t
            continue
        if t.startswith(("Part ", "Book ")):
            part, LABELS[n] = t, t
        elif part:
            LABELS[n] = f"{part}, {t}"


def find(book, ch, phrase, single_node=True):
    """Return the ID of the first paragraph in chapter `ch` containing `phrase`."""
    if ch not in CACHE:
        CACHE[ch] = load_chapter(book, ch)
    if phrase is None:
        return f"c{ch:03d}-h"
    variants = [phrase, phrase.replace("'", "’")]
    for pid, plain, segments in CACHE[ch]:
        for v in variants:
            if single_node and any(v in s for s in segments):
                return pid, v
            if not single_node and v in plain:
                return pid, v
    raise SystemExit(f"chapter {ch}: phrase not found{' in one piece' if single_node else ''}: {phrase!r}")


def today_basemaps(src):
    """The Then | Today | Satellite switch: "today" is a preset name from tools/travel/today-basemaps.json, or a full object."""
    t = src.get("today")
    if not t:
        return None
    if isinstance(t, str):
        presets = json.loads((Path(__file__).resolve().parent / "travel" / "today-basemaps.json").read_text(encoding="utf-8"))
        if t not in presets or t == "about":
            sys.exit(f"places.json: unknown today preset {t!r}")
        t = presets[t]
    return t


def header(src, kind):
    keep = ("id", "title", "description", "by", "ai", "licence")
    h = {"liber-layer": LAYER_VERSION, "kind": kind}
    h.update({k: src[k] for k in keep if k in src})
    return h


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def build_notes(book, src):
    items = []
    for ch, phrase, text in src["notes"]:
        at, quote = find(book, ch, phrase)
        items.append({"at": at, "quote": quote, "text": text})
    data = header(src, "notes")
    data["items"] = items
    write_json(book / "layers" / "notes.json", data)
    return len(items)


def build_money(book, src):
    items = []
    for ch, phrase, low, high, yearly, label in src["money"]:
        at, quote = find(book, ch, phrase)
        it = {"at": at, "quote": quote, "gbp": low, "label": label}
        if high:
            it["gbp_high"] = high
        if yearly:
            it["yearly"] = True
        items.append(it)
    data = header(src, "money")
    data["rates"] = src["rates"]
    data["items"] = items
    write_json(book / "layers" / "money.json", data)
    return len(items)


def is_grey(im):
    small = im.resize((64, 64))
    return max(max(px) - min(px) for px in (small.get_flattened_data() if hasattr(small, "get_flattened_data") else small.getdata())) < 24


def build_plates(book, src, src_dir, book_title=""):
    from PIL import Image  # only needed for this layer
    out_dir = book / "images" / "plates"
    out_dir.mkdir(parents=True, exist_ok=True)
    items = []
    for row in src["plates"]:
        ch, phrase, image, slug, caption = row[:5]
        credit = row[5] if len(row) > 5 else src.get("by", "")
        at = find(book, ch, phrase, single_node=False)
        at = at if isinstance(at, str) else at[0]
        full_p, thumb_p = out_dir / f"{slug}.jpg", out_dir / f"{slug}-thumb.jpg"
        plate = src_dir / "plates" / image
        if not plate.exists():  # raw plates live in Cloudflare R2, not git
            sys.exit(f"{plate}: missing. Fetch the raw plates first: node tools/media.mjs pull {src_dir.as_posix()}")
        im = Image.open(plate)
        if im.mode in ("RGBA", "LA", "P"):
            bg = Image.new("RGB", im.size, (255, 255, 255))
            bg.paste(im.convert("RGBA"), mask=im.convert("RGBA").split()[3])
            im = bg
        im = im.convert("RGB")
        if is_grey(im):
            im = im.convert("L")   # line drawings: half the bytes, no visible change
        full = im.copy()
        full.thumbnail((1200, 1200))
        full.save(full_p, quality=72, optimize=True, progressive=True)
        thumb = im.copy()
        thumb.thumbnail((560, 560))
        thumb.save(thumb_p, quality=72, optimize=True, progressive=True)
        item = {"at": at, "ch": ch, "full": f"images/plates/{slug}.jpg",
                "thumb": f"images/plates/{slug}-thumb.jpg",
                "w": full.width, "h": full.height, "caption": caption, "credit": credit}
        if len(row) > 6 and row[6]:
            item["video"] = row[6]   # a film clip in the book folder; the picture is its poster
        items.append(item)
    # Reading order: the facing page shows a chapter's pictures in turn, so one listed out of order holds back the rest.
    text = {}
    def place(it):
        if it["ch"] not in text:
            text[it["ch"]] = (book / f"ch-{it['ch']:03d}.html").read_text(encoding="utf-8")
        return it["ch"], text[it["ch"]].index(f'id="{it["at"]}"')
    items.sort(key=place)
    data = header(src, "plates")
    data["items"] = items
    write_json(book / "layers" / "plates.json", data)
    # Gallery page: every picture, in story order; in fiction, later chapters stay hidden until read.
    figs = []
    for i, it in enumerate(items):
        dch = f' data-ch="{it["ch"]}"' if FICTION[0] else ""
        figs.append(f'<figure class="pic"{dch}><a href="{it["full"]}" data-plate="{i}">'
                    f'<img src="{it["thumb"]}" alt="{html.escape(it["caption"])}" loading="lazy" '
                    f'width="{it["w"]}" height="{it["h"]}"></a>'
                    f'<figcaption>{html.escape(it["caption"])}'
                    f' <a class="ch" href="ch-{it["ch"]:03d}.html#{it["at"]}">{ch_label(it["ch"])} ›</a></figcaption></figure>')
    body = ('<h1 class="extra-title">Illustrations</h1>\n'
            f'<p class="lede">Every picture in <cite>{html.escape(book_title)}</cite>, in {"story" if FICTION[0] else "book"} order. '
            + ('Tap one to see it full size, or tap its chapter to read that moment. '
               'Pictures after the furthest chapter you have read stay hidden.</p>\n' if FICTION[0] else
               'Tap one to see it full size, or tap its chapter to read that page.</p>\n')
            + '<div class="gallery">\n' + "\n".join(figs) + "\n</div>\n"
            f'<p class="credit">{html.escape(src["by"])}</p>')
    (book / "illustrations.html").write_text(
        page(f"Illustrations · {book_title}", extra_nav("Illustrations", LAST_EXTRA[0], ("index.html", "Contents")), body),
        encoding="utf-8")
    return len(items)


def name_regex(names):
    return re.compile(r"\b(?:" + "|".join(n.replace(".", r"\.").replace(" ", r"\s+") for n in names) + r")\b")


def first_mentions(book, chapters, people, start=1):
    first = {}
    for n in range(start, chapters + 1):
        if n not in CACHE:
            CACHE[n] = load_chapter(book, n)
        for pid, plain, _ in CACHE[n]:
            for p in people:
                if p.get("in") and f"ch-{n:03d}.html" not in p["in"]:     # a collection: this person's own story only
                    continue
                if p["id"] not in first and p["_re"].search(plain):
                    first[p["id"]] = (n, pid)
    return first


def page(title, nav, body, lang="en-GB"):
    return (
        "<!doctype html>\n"
        f'<html lang="{lang}">\n<head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        f"<title>{html.escape(title)}</title>\n"
        '<link rel="stylesheet" href="style.css">\n'
        '<script src="liber.js" defer></script>\n'
        f"</head>\n<body>\n{nav}\n<main>\n<div class=\"flow extra\">\n{body}\n</div>\n</main>\n</body>\n</html>\n"
    )


def extra_nav(here, prev, nxt):
    return (f'<nav class="chapter-nav top" aria-label="Pages"><a href="{prev[0]}">‹ {prev[1]}</a>'
            f'<span>{here}</span><a href="{nxt[0]}">{nxt[1]} ›</a></nav>')


def build_people(book, src, chapters, book_title):
    people = src["people"]
    for p in people:
        p["_re"] = name_regex(p["names"])
    # "first_from": 2 in people.json skips a printed list of characters that opens the book
    first = first_mentions(book, chapters, people, src.get("first_from", 1))
    by_id = {p["id"]: p for p in people}
    for p in people:
        if p["id"] in first:
            p["first"] = first[p["id"]][1]
    married = {}
    for m in src.get("marriages", []):
        married.setdefault(m["a"], []).append((m["b"], m["ch"]))
        married.setdefault(m["b"], []).append((m["a"], m["ch"]))

    def card(pid):
        p = by_id[pid]
        href = f'ch-{first[pid][0]:03d}.html#{first[pid][1]}' if pid in first else "#"
        wed = "".join(
            f' <span class="wed" data-ch="{ch}">m. <a href="#{o}">{html.escape(by_id[o]["name"])}</a></span>'
            for o, ch in married.get(pid, []))
        return (f'<span class="person" id="{pid}"><a href="{href}">{html.escape(p["name"])}</a>{wed}'
                f'<small>{html.escape(p["about"])}</small></span>')

    out = ['<h1 class="extra-title">Characters</h1>',
           (f'<p class="lede">{html.escape(src["lede"])}</p>' if src.get("lede") else
            f'<p class="lede">The characters of <cite>{html.escape(book_title)}</cite>, family by family. '
            'Tap a name to read the paragraph where that person first appears. '
            'Marriages stay hidden until you have read that far.</p>')]
    for fam in src["families"]:
        out.append(f'<section class="family" id="fam-{fam["id"]}">')
        out.append(f'<h2>{html.escape(fam["title"])}</h2>')
        if fam.get("place"):
            out.append(f'<p class="place">{html.escape(fam["place"])}</p>')
        parents = fam.get("parents", [])
        if parents:
            out.append('<div class="couple">' + '<span class="amp">═</span>'.join(card(p) for p in parents) + "</div>")
        if fam.get("children"):
            cls = "tree" if parents else "tree flat"
            out.append(f'<ul class="{cls}">' + "".join(f"<li>{card(c)}</li>" for c in fam["children"]) + "</ul>")
        if fam.get("also"):
            out.append('<p class="also">Also: ' + "".join(card(a) for a in fam["also"]) + "</p>")
        if fam.get("note"):
            out.append(f'<p class="fam-note">{html.escape(fam["note"])}</p>')
        out.append("</section>")
    out.append(f'<p class="credit">{html.escape(src["by"])}</p>')
    (book / "people.html").write_text(
        page(f"Characters · {book_title}", extra_nav("Characters", ("index.html", "Contents"), AFTER_PEOPLE[0]),
             "\n".join(out)), encoding="utf-8")

    data = header(src, "people")
    data["items"] = [{k: v for k, v in p.items() if not k.startswith("_")} for p in people]
    data["families"] = src["families"]
    data["marriages"] = src.get("marriages", [])
    write_json(book / "layers" / "people.json", data)
    return len(people)


def build_timeline(book, src, book_title):
    items = []
    for ev in src["events"]:
        when, ch, phrase, text = ev[:4]
        at = find(book, ch, phrase, single_node=False)
        at = at if isinstance(at, str) else at[0]
        item = {"when": when, "ch": ch, "at": at, "text": text}
        if len(ev) > 4 and ev[4] is not None:
            item["day"] = ev[4]   # for a running day count ("clock")
        items.append(item)
    rows = []
    for e in items:
        dch = f' data-ch="{e["ch"]}"' if FICTION[0] else ""
        rows.append(f'<li{dch}><time>{html.escape(e["when"])}</time>'
                    f'<a href="ch-{e["ch"]:03d}.html#{e["at"]}">{html.escape(e["text"])}</a>'
                    f'<span class="ch">{ch_label(e["ch"])}</span></li>')
    body = ('<h1 class="extra-title">Timeline</h1>\n'
            f'<p class="lede">{html.escape(src.get("lede", "What happens when, over about fifteen months."))} Tap an event to read it.'
            + (' Events after the furthest chapter you have read stay hidden.' if FICTION[0] else '') + '</p>\n'
            '<ol class="timeline">\n' + "\n".join(rows) + "\n</ol>\n"
            f'<p class="credit">{html.escape(src["by"])}</p>')
    (book / "timeline.html").write_text(
        page(f"Timeline · {book_title}", extra_nav("Timeline", ("people.html", "Characters"), NEXT_AFTER_TIMELINE[0]), body),
        encoding="utf-8")
    data = header(src, "timeline")
    if src.get("clock"):
        data["clock"] = src["clock"]
    data["items"] = items
    write_json(book / "layers" / "timeline.json", data)
    return len(items)


NEXT_AFTER_TIMELINE = [("index.html", "Contents")]
LAST_EXTRA = [("index.html", "Contents")]   # page before illustrations.html
AFTER_PLACES = [("index.html", "Contents")]

PLACE_GROUPS = [
    ("Hertfordshire", "Home: Longbourn and its neighbours", ("Hertfordshire",)),
    ("London", "London", ("London",)),
    ("Kent", "Kent: Hunsford and Rosings", ("Kent",)),
    ("Derbyshire", "Derbyshire and the road north", ("Oxfordshire", "Warwickshire", "Derbyshire")),
    ("Elsewhere", "Elsewhere", None),
]


def build_places(book, src, chapters, book_title):
    """Story map: scene changes, routes and mentions keyed to paragraph IDs.

    Positions are plain latitude/longitude written by the editor. They are not taken
    from OpenStreetMap, so this layer is not ODbL; the map tiles drawn under it are."""
    places = src["places"]
    by_id = {p["id"]: p for p in places}
    items = []

    def add(kind, ch, phrase, **extra):
        at = find(book, ch, phrase, single_node=False)
        at = at if isinstance(at, str) else at[0]
        items.append(dict({"at": at, "kind": kind}, **extra))

    for ch, phrase, place in src.get("scenes", []):
        assert place in by_id, place
        add("scene", ch, phrase, place=place)
    for ch, phrase, route, label in src.get("routes", []):
        for r in route:
            assert r in by_id, r
        add("route", ch, phrase, route=route, label=label)
    for ch, phrase, place in src.get("mentions", []):
        assert place in by_id, place
        add("mention", ch, phrase, place=place)
    order = {"scene": 0, "route": 1, "mention": 2}
    items = [x for _, x in sorted(enumerate(items), key=lambda t: (t[1]["at"], order[t[1]["kind"]], t[0]))]

    # Where each place is named, for the gazetteer.
    for p in places:
        p["_re"] = name_regex(p.get("names", [p["name"]]))
    named = {p["id"]: [] for p in places}
    for n in range(1, chapters + 1):
        if n not in CACHE:
            CACHE[n] = load_chapter(book, n)
        for pid, plain, _ in CACHE[n]:
            for p in places:
                if p["_re"].search(plain) and (not named[p["id"]] or named[p["id"]][-1][0] != n):
                    named[p["id"]].append((n, pid))
    first_item = {}
    for it in items:
        for pl in ([it["place"]] if "place" in it else it["route"]):
            first_item.setdefault(pl, it["at"])
    out_places = []
    for p in places:
        q = {k: v for k, v in p.items() if not k.startswith("_") and k != "names"}
        q["named"] = [pid for _, pid in named[p["id"]]]
        first = min([x for x in (first_item.get(p["id"]), q["named"][0] if q["named"] else None) if x], default=None)
        if first:
            q["first"] = first
        out_places.append(q)

    data = header(src, "places")
    data["start"] = src.get("start")
    if src.get("trail") is False:   # no line joining the scenes, for a story that goes back and forth
        data["trail"] = False
    for k in ("author", "view"):
        if src.get(k):
            data[k] = src[k]
    if src.get("basemap"):
        data["basemap"] = dict(src["basemap"])
        if data["basemap"].get("pmtiles", "").endswith("/homer-vector.pmtiles"):
            # The ancient coast has its own tile layers, so it needs its own style. It can't go in map/basemap.json:
            # that file is shared, and publishing replaces it with the modern map's style.
            data["basemap"] = {"pmtiles": src["basemap"]["pmtiles"], "style": "map/homer-basemap.json", **src["basemap"]}
            shutil.copy(Path(__file__).resolve().parent / "homer/map/basemap.json", book / "map/homer-basemap.json")
    if src.get("period"):
        data["period"] = src["period"]
    today = today_basemaps(src)
    if today:
        data["today"] = today
    data["places"] = out_places
    data["items"] = items
    write_json(book / "layers" / "places.json", data)

    # places.html: the gazetteer. Works with no script; liber.js adds the map on top.
    def ch_of(pid):
        return int(pid[1:4])
    groups = [tuple(g) for g in src["groups"]] if src.get("groups") else PLACE_GROUPS
    inventor = src.get("author", "Austen")
    rows = {g[0]: [] for g in groups}
    rows.setdefault("Elsewhere", [])
    for p in out_places:
        group = next((g[0] for g in groups if g[2] and p["region"] in g[2]), "Elsewhere")
        rows[group].append(p)
    out = ['<h1 class="extra-title">Places</h1>',
           (f'<p class="lede">Where <cite>{html.escape(book_title)}</cite> happens. '
            'Tap a place to read where it first comes into the story. '
            'Places you have not reached yet stay hidden.</p>' if FICTION[0] else
            f'<p class="lede">The places <cite>{html.escape(book_title)}</cite> visits. '
            'Tap a place to read where the book first names it.</p>'),
           '<div class="lx-map-slot" id="story-map" aria-label="Map of the story"></div>']
    if "Elsewhere" not in [g[0] for g in groups]:
        groups = groups + [("Elsewhere", "Elsewhere", None)]
    for key, title, _ in groups:
        if not rows[key]:
            continue
        out.append(f'<section class="places" id="pl-{key.lower()}"><h2>{html.escape(title)}</h2><ul class="gazetteer">')
        for p in sorted(rows[key], key=lambda p: p.get("first", "z")):
            tag = (' <span class="tag">invented by ' + html.escape(inventor) + ', placed roughly</span>' if p.get("fictional") else
                   ' <span class="tag">position uncertain</span>' if p.get("approx") else "")
            first = p.get("first")
            name = (f'<a href="ch-{ch_of(first):03d}.html#{first}">{html.escape(p["name"])}</a>' if first
                    else html.escape(p["name"]))
            chs = sorted({ch_of(x) for x in p["named"]})
            front = [c for c in chs if not ch_label(c).startswith("Chapter ")]
            nums = [c for c in chs if c not in front]
            link = lambda cs: ", ".join(f'<a href="ch-{c:03d}.html">{ch_label(c).removeprefix("Chapter ")}</a>' for c in cs)
            named = [link(front)] if front else []
            if nums:
                named.append(f'chapter{"s" if len(nums) > 1 else ""} {link(nums)}')
            where = f'<span class="named">Named in {", ".join(named)}</span>' if chs else ""
            dch = f' data-ch="{ch_of(first)}"' if first and FICTION[0] else ""
            out.append(f'<li id="place-{p["id"]}" data-place="{p["id"]}"{dch}><strong>{name}</strong>{tag}'
                       f'<small>{html.escape(p["about"])}</small>{where}</li>')
        out.append("</ul></section>")
    out.append(f'<p class="credit">{html.escape(src["by"])} '
               'Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL), '
               'tiles by <a href="https://protomaps.com">Protomaps</a>; coastline from '
               '<a href="https://www.naturalearthdata.com">Natural Earth</a> (public domain).'
               + (f' The {html.escape(src["period"]["label"])} view is {html.escape(src["period"]["title"])} '
                  f'(public domain; <a href="{html.escape(src["period"]["source"])}">scan</a> {html.escape(src["period"].get("scan", "by Geographicus via Wikimedia Commons"))})'
                  + ('. Zoomed in, county maps take over: ' + '; '.join(
                      f'{html.escape(sh["title"])} (public domain; <a href="{html.escape(sh["source"])}">scan</a>)'
                      for sh in src["period"]["sheets"]) if src["period"].get("sheets") else '')
                  + '. All are fitted to modern positions by hand, so places can sit a mile or two off.' if src.get("period") else "")
               + (' Today view: ' + '; satellite view: '.join(
                   today_basemaps(src)["basemaps"][k]["attribution"] for k in ("map", "satellite")
                   if k in today_basemaps(src)["basemaps"]) + '.' if today_basemaps(src) else "")
               + '</p>')
    (book / "places.html").write_text(
        page(f"Places · {book_title}", extra_nav("Places", BEFORE_PLACES[0], AFTER_PLACES[0]),
             "\n".join(out)), encoding="utf-8")
    return len(out_places), len(items)


AFTER_PEOPLE = [("timeline.html", "Timeline")]   # books without a timeline skip straight on
BEFORE_PLACES = [("timeline.html", "Timeline")]


def main(book, src_dir):
    book, src_dir = Path(book), Path(src_dir)
    if not (src_dir / "timeline.json").exists():
        AFTER_PEOPLE[0] = (("places.html", "Places") if (src_dir / "places.json").exists()
                           else ("illustrations.html", "Illustrations") if (src_dir / "plates.json").exists()
                           else ("index.html", "Contents"))
        BEFORE_PLACES[0] = ("people.html", "Characters") if (src_dir / "people.json").exists() else ("index.html", "Contents")
    manifest = json.loads((book / "book.json").read_text(encoding="utf-8"))
    chapters = sum(1 for c in manifest["chapters"] if re.match(r"ch-\d{3}\.html$", c["file"]))
    set_labels(manifest)
    FICTION[0] = manifest.get("fiction", True) is not False
    title = manifest["title"]

    def src(name):
        p = src_dir / name
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None

    if (s := src("notes.json")):
        print("notes:", build_notes(book, s))
    if (s := src("money.json")):
        print("money:", build_money(book, s))
    if (src_dir / "plates.json").exists():
        LAST_EXTRA[0] = (("places.html", "Places") if (src_dir / "places.json").exists()
                         else ("timeline.html", "Timeline") if (src_dir / "timeline.json").exists()
                         else ("index.html", "Contents"))   # a book with pictures only
        AFTER_PLACES[0] = ("illustrations.html", "Illustrations")
        NEXT_AFTER_TIMELINE[0] = ("places.html", "Places") if (src_dir / "places.json").exists() else ("illustrations.html", "Illustrations")
    if (s := src("plates.json")):
        print("plates:", build_plates(book, s, src_dir, title))
    if (s := src("people.json")):
        print("people:", build_people(book, s, chapters, title))
    if (s := src("timeline.json")):
        print("timeline events:", build_timeline(book, s, title))
    if (s := src("places.json")):
        print("places, map items:", build_places(book, s, chapters, title))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
