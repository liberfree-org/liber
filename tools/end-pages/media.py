"""Media chapters for the end of a Liber book: one scrolling page per kind of media
(Text, Pictures, Audio, Sound, Video, Notes, Maps), placed after the Colophon.

Each page lists what the book has of that kind, with its source and credit, and links to the
day or chapter where it appears. Everything is read from the book's own files (book.json,
layers/, journey/route.json, journey/sites.json, the chapter pages), so a rebuild keeps them true.
Used by build.py; a page with nothing to list says so in one line.
"""
import html, json, re
from datetime import date as _date
from pathlib import Path

KINDS = [("media-text.html", "Text"), ("media-pictures.html", "Pictures"), ("media-audio.html", "Audio"),
         ("media-sound.html", "Sound"), ("media-video.html", "Video"), ("media-notes.html", "Notes"),
         ("media-maps.html", "Maps")]


def esc(s):
    return html.escape(str(s), quote=True)


def nice(d):
    """1805-07-28 -> July 28, 1805"""
    y, m, dd = (int(x) for x in d.split("-"))
    return _date(y, m, dd).strftime("%B ") + str(dd) + f", {y}"


def mmss(sec):
    sec = int(round(sec))
    return f"{sec // 3600}:{sec % 3600 // 60:02d}:{sec % 60:02d}" if sec >= 3600 else f"{sec // 60}:{sec % 60:02d}"


def load(p):
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


class Book:
    def __init__(self, root):
        self.root = root
        self.book = load(root / "book.json")
        self.layers = {L["id"]: L for L in self.book.get("layers", [])}
        self.route = load(root / "journey" / "route.json") or {}
        self.sites = load(root / "journey" / "sites.json") or {}
        self.day_ch = {d["date"]: d["ch"] for d in self.route.get("days", [])}
        self.titles = {c["file"]: c.get("title", c["file"]) for c in self.book.get("chapters", [])}

    def layer(self, lid):
        L = self.layers.get(lid)
        return load(self.root / L["file"]) if L else None

    def day(self, d, text=None):
        ch = self.day_ch.get(d)
        t = esc(text or nice(d))
        return f'<a href="ch-{ch:03d}.html#d{d}">{t}</a>' if ch else t

    def chap(self, f):
        return f'<a href="{esc(f)}">{esc(self.titles.get(f, f))}</a>'


def lede(s):
    return f'<p class="lede">{s}</p>'


def dl(rows):
    """Labeled lines, the same look as the Colophon."""
    return "\n".join(f"<p><strong>{esc(a)}.</strong> {b}</p>" for a, b in rows)


def pic(src, alt, caption):
    return (f'<figure style="margin:1.2rem 0"><img src="{esc(src)}" alt="{esc(alt)}" loading="lazy" '
            f'style="display:block;max-width:100%;max-height:14rem;width:auto;height:auto;margin:0 auto 0.4rem">'
            f'<figcaption style="font-size:0.9em">{caption}</figcaption></figure>')


# ---------- the pages ----------

def text_page(b):
    out = [lede("The words in this book, who wrote them, and where they come from.")]
    who = {}
    for f in sorted(b.root.glob("ch-*.html")):
        s = f.read_text(encoding="utf-8")
        for day, body in re.findall(r'<section class="day" id="d([\d-]+)">(.*?)</section>', s, re.S):
            for w in re.findall(r'<article class="entry" data-who="([^"]+)"', body):
                for name in w.split("-and-"):
                    e = who.setdefault(name, {"n": 0, "first": day, "last": day})
                    e["n"] += 1
                    e["first"] = min(e["first"], day)
                    e["last"] = max(e["last"], day)
    authors = b.book.get("authors", [])
    lighton = next((a["name"] for a in authors if a.get("role") == "author"), "")
    parts = b.book.get("parts", [])
    chs = b.book.get("chapters", [])
    out.append("<h2>The book</h2>")
    out.append(dl([("Author", esc(lighton)),
                   ("Published", esc(b.book.get("published", ""))),
                   ("Source", f'<a href="{esc(b.book["source"])}">{esc(b.book["source"].replace("https://www.", ""))}</a>' if b.book.get("source") else "")]))
    if parts:
        out.append("<p>Lighton’s thirteen chapters:</p><ul>" + "".join(
            f'<li><a href="{esc(chs[p["from"] - 1]["file"])}">{esc(p["title"])}</a></li>' for p in parts) + "</ul>")
    if who:
        out.append("<h2>The journals</h2>")
        days = len(b.route.get("days", []))
        out.append(f"<p>Every day of the journey has its own section, {days} days in all. "
                   "On each day, Lighton’s words come first where he describes that day, then every journal entry for it.</p>")
        names = {"clark": "William Clark", "lewis": "Meriwether Lewis", "ordway": "Sergeant John Ordway",
                 "gass": "Sergeant Patrick Gass", "whitehouse": "Private Joseph Whitehouse", "lighton": "William R. Lighton"}
        rows = []
        for k in sorted(who, key=lambda k: -who[k]["n"]):
            if k == "lighton":
                continue
            e = who[k]
            rows.append((names.get(k, k.title()), f'{e["n"]} days, from {b.day(e["first"])} to {b.day(e["last"])}'))
        if "lighton" in who:
            rows.append(("Lighton on the journey days", f'{who["lighton"]["n"]} days, from {b.day(who["lighton"]["first"])}'))
        out.append(dl(rows))
    return "\n".join(out)


def pictures_page(b):
    out = [lede("Every picture in the book, in the order you meet it, with who made it and where it comes from. "
                "Tap a date to see the picture on its day.")]
    plates = b.layer("plates")
    if plates and plates.get("items"):
        out.append("<h2>Before and after the journey</h2>")
        for it in plates["items"]:
            f = f'ch-{it["ch"]:03d}.html#{it["at"]}'
            out.append(pic(it.get("thumb") or it["full"], it.get("caption", ""),
                           f'{esc(it.get("caption", ""))} <br><small>{esc(it.get("credit", ""))} · <a href="{f}">{esc(b.titles.get(f.split("#")[0], "See it in the book"))}</a></small>'))
    P = b.route.get("pictures") or {}
    seen = {it.get("full") for it in (plates or {}).get("items", [])}

    def group(title, about, items, cap):
        items = [it for it in items or [] if it["file"] not in seen]
        seen.update(it["file"] for it in items)
        if not items:
            return
        out.append(f"<h2>{esc(title)}</h2>")
        if about:
            out.append(f'<p style="font-size:0.9em">{esc(about)}</p>')
        for it in sorted(items, key=lambda x: x.get("date") or x.get("from") or ""):
            d = it.get("date") or it.get("from")
            out.append(pic(it["file"], it.get("title", ""), cap(it) + (f' <br><small>{b.day(d)}</small>' if d else "")))

    group("Portraits and paintings", (P.get("plates") or {}).get("about"), (P.get("plates") or {}).get("items"),
          lambda it: f'<strong>{esc(it["title"])}</strong>. {esc(it.get("note", ""))} <br><small>{esc(it.get("credit", ""))}</small>')
    group("Karl Bodmer’s Missouri", P.get("about"), P.get("pictures"),
          lambda it: f'<strong>{esc(it["title"])}</strong>, {esc(it.get("year", ""))}. <small>{esc(P.get("artist", ""))}</small>')
    a = P.get("animals") or {}
    group("Animals", a.get("about"), a.get("animals"),
          lambda it: f'<strong>{esc(it["title"])}</strong>{(", plate " + esc(it["plate"])) if it.get("plate") else ""}. {esc(it.get("note", ""))} <br><small>{esc(a.get("credit", ""))}</small>')
    w = P.get("woodcuts") or {}
    group("Patrick Gass’s woodcuts", w.get("about"), w.get("woodcuts"),
          lambda it: f'<strong>{esc(it["title"])}</strong>. {esc(it.get("note", ""))} <br><small>{esc(w.get("credit", ""))}</small>')
    out.append('<p>Clark’s own route maps are on the <a href="media-maps.html">Maps</a> page, and the films on the <a href="media-video.html">Video</a> page.</p>')
    return "\n".join(out)


def audio_page(b):
    a = b.layer("audio")
    if not a:
        return lede("This book has no recording yet. Read to me uses your device’s own voice.")
    ch = a.get("chapters", {})
    total = sum(c.get("duration", 0) for c in ch.values())
    out = [lede("The voice that reads this book to you."),
           dl([("Reader", esc(a.get("reader", ""))),
               ("Recording", f'<a href="{esc(a["page"])}">LibriVox</a>, read by volunteers and given to the public domain' if a.get("page") else ""),
               ("Length", f"{mmss(total)} over {len(ch)} pages"),
               ("In step with the page", "Each word lights up as it is read. Where the recording and this edition’s text don’t match, such as the journal entries Lighton never wrote, your device’s own voice reads instead.")]),
           "<h2>Pages with the recording</h2>",
           "<ul>" + "".join(f'<li>{b.chap(f)} · {mmss(c.get("duration", 0))}</li>' for f, c in sorted(ch.items())) + "</ul>",
           "<p>Every other page is read by your device’s voice. Choose between the two in Settings, under Read to me.</p>"]
    return "\n".join(out)


def sound_page(b):
    m = b.layer("music")
    if not m:
        return lede("This book has no music or sound.")
    tracks, src = m.get("tracks", {}), m.get("sources", {})
    used = {}
    for it in m.get("items", []):
        used.setdefault(it["track"], []).append(it)
    out = [lede("Music the men knew, on the days the journals mention it. It never plays by itself: tap the ♪ beside the words."),
           f'<p style="font-size:0.9em">{esc(m.get("by", ""))} Labeled as AI-made.</p>']
    for k, t in tracks.items():
        days = used.get(k, [])
        out.append(f'<h2>{esc(t["title"])}</h2>')
        out.append(dl([("What it is", esc(t.get("about", "")[:1].upper() + t.get("about", "")[1:])),
                       ("From", esc(src.get(k, ""))),
                       ("Length", mmss(t.get("duration", 0))),
                       ("Heard on", ", ".join(b.day(i["day"]) for i in days) if days else "no day yet")]))
    return "\n".join(out)


def video_page(b):
    f = ((b.route.get("pictures") or {}).get("films") or {})
    items = f.get("items") or []
    if not items:
        return lede("This book has no films.")
    out = [lede(esc(f.get("about", "Short films of the route.")) + " Each plays on the picture page of its day.")]
    for it in items:
        out.append(f'<h2>{esc(it["title"])}</h2>')
        out.append(pic(it["file"], it["title"], f'{esc(it.get("note", ""))}. <br><small>{esc(it.get("credit", ""))}</small>'))
        out.append(f'<p>Play it on {b.day(it["date"])}.</p>')
    return "\n".join(out)


def notes_page(b):
    P = b.route.get("pictures") or {}
    out = [lede("Short notes that explain what you are looking at. Each was written by Claude (AI) for this edition and is labeled.")]
    notes = []
    for grp, key in (("plates", "items"), ("animals", "animals"), ("woodcuts", "woodcuts")):
        for it in (P.get(grp) or {}).get(key) or []:
            if it.get("note") and it.get("date"):
                notes.append((it["date"], it["title"], it["note"]))
    for it in (P.get("films") or {}).get("items") or []:
        if it.get("note"):
            notes.append((it["date"], it["title"], it["note"]))
    if notes:
        out.append("<h2>Notes with the pictures</h2>")
        for d, t, n in sorted(notes):
            out.append(f'<p><strong>{b.day(d)}.</strong> <em>{esc(t)}.</em> {esc(n.rstrip("."))}.</p>')
    out.append("<h2>Your own notes</h2>")
    out.append("<p>Select any words and choose Note to write your own. They stay on your device; "
               "Settings, under My notes, lets you export them or share them as a link.</p>")
    return "\n".join(out)


def maps_page(b):
    out = [lede("The maps in this book: the one that follows you day by day, the ones the captains drew, and the places you can visit today.")]
    r = b.route
    if r.get("days"):
        exact = sum(1 for d in r["days"] if not d.get("approx"))
        out.append("<h2>The journey map</h2>")
        out.append(dl([("What it shows", f'The camp for each of the {len(r["days"])} days, the river, and the party’s track. Turn a page and the map moves with you.'),
                       ("How it was made", esc(r.get("by", ""))),
                       ("Named camps", f"{exact} days sit at a named camp; the rest are spaced between them."),
                       ("Open it", '<a href="journey/index.html">The whole route on one map</a>')]))
    P = r.get("pictures") or {}
    mp = (P.get("maps") or {}).get("maps") or []
    if mp:
        out.append("<h2>Clark’s maps</h2>")
        out.append(f'<p style="font-size:0.9em">{esc(P["maps"].get("about", ""))}</p>')
        for m in sorted(mp, key=lambda m: m.get("from", "")):
            out.append(pic(m["file"], f'Clark’s map {m["number"]}: {m["title"]}',
                           f'<strong>Map {esc(m["number"])}</strong>. {esc(m["title"])}. <br><small>{b.day(m["from"])}</small>'))
    plates = b.layer("plates") or {}
    pm = [it for it in plates.get("items", []) if "map" in it["full"]]
    if pm:
        out.append("<h2>Maps among the pictures</h2><ul>" + "".join(
            f'<li><a href="ch-{it["ch"]:03d}.html#{it["at"]}">{esc(it["caption"].split(":")[0].split(".")[0])}</a> <small>({esc(it.get("credit", "").split(".")[0])})</small></li>' for it in pm) + "</ul>")
    s = b.sites.get("sites") or []
    if s:
        out.append("<h2>Places to visit today</h2>")
        out.append(f'<p style="font-size:0.9em">{esc(b.sites.get("by", ""))} On the map, switch to Today to see them.</p>')
        out.append("<ul>" + "".join(
            f'<li>{b.day(x["date"])}: <strong>{esc(x["name"])}</strong>, {esc(x.get("near", ""))}. {esc(x.get("about", ""))}</li>'
            for x in sorted(s, key=lambda x: x["date"])) + "</ul>")
    return "\n".join(out)


BUILDERS = {"Text": text_page, "Pictures": pictures_page, "Audio": audio_page, "Sound": sound_page,
            "Video": video_page, "Notes": notes_page, "Maps": maps_page}


def media_pages(root):
    """[(file, title, body_html)] for the seven media chapters."""
    b = Book(root)
    return [(f, t, BUILDERS[t](b)) for f, t in KINDS]
