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
         ("media-maps.html", "Maps"), ("media-bookmarks.html", "Bookmarks"),
         ("media-mynotes.html", "My Notes"), ("media-glossary.html", "Glossary"),
         ("media-index.html", "Index"), ("media-learn-more.html", "Learn More")]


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
    out = [lede("Every picture in the book, in the order you meet it. Tap one to see it on its day. Note: there are sometimes multiple pictures per page.")]
    plates = b.layer("plates")
    if plates and plates.get("items"):
        out.append("<h2>Before and after the journey</h2><ul>")
        for it in plates["items"]:
            f = f'ch-{it["ch"]:03d}.html#{it["at"]}'
            cap = re.split(r", |(?<=[a-z0-9)])" + NOT_ABBR + r"[.:] ", it.get("caption", ""))[0].rstrip(".")
            out.append(f'<li><a href="{f}">{esc(cap)}</a> <small>({esc(first_sentence(it.get("credit", "")))})</small></li>')
        out.append("</ul>")
    P = b.route.get("pictures") or {}
    seen = {it.get("full") for it in (plates or {}).get("items", [])}

    def group(title, about, items, cap):
        items = [it for it in items or [] if it["file"] not in seen]
        seen.update(it["file"] for it in items)
        if not items:
            return
        out.append(f"<h2>{esc(title)}</h2>")
        out.append("<ul>")
        for it in sorted(items, key=lambda x: x.get("date") or x.get("from") or ""):
            d = it.get("date") or it.get("from")
            out.append(f'<li>{b.day(d) + ": " if d else ""}{cap(it)}</li>')
        out.append("</ul>")

    group("Portraits and paintings", (P.get("plates") or {}).get("about"), (P.get("plates") or {}).get("items"),
          lambda it: f'{esc(it["title"])} <small>({esc(first_sentence(it.get("credit", "")))})</small>')
    group("Karl Bodmer’s Missouri", P.get("about"), P.get("pictures"),
          lambda it: f'{esc(it["title"])} <small>({esc(P.get("artist", ""))}, {esc(it.get("year", ""))})</small>')
    a = P.get("animals") or {}
    group("Animals", a.get("about"), a.get("animals"),
          lambda it: f'{esc(it["title"])}{(" <small>(Audubon, plate " + esc(it["plate"]) + ")</small>") if it.get("plate") else ""}')
    w = P.get("woodcuts") or {}
    group("Patrick Gass’s woodcuts", w.get("about"), w.get("woodcuts"),
          lambda it: f'{esc(it["title"])}')
    out.append('<p>Clark’s route maps are on the <a href="media-maps.html">Maps</a> page, and the films on the <a href="media-video.html">Video</a> page.</p>')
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
               ("In step with the page", "The paragraph being read is highlighted, and the page turns with the reader. The recording is Lighton’s own text only, so on these pages it skips the journal entries.")]),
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
    out = [lede("Music the men knew, on the days the journals mention it. It never plays by itself: tap the ♪ beside the words. The music is at the end of specific paragraphs, so make sure you view all the journals."),
           f'<p style="font-size:0.9em">{esc(m.get("by", ""))} Labeled as AI-made.</p>']
    for k, t in tracks.items():
        days = used.get(k, [])
        out.append(f'<h2>{esc(t["title"])}</h2>')
        out.append(dl([("What it is", esc(t.get("about", "")[:1].upper() + t.get("about", "")[1:])),
                       ("From", esc(src.get(k, ""))),
                       ("Length", mmss(t.get("duration", 0))),
                       ("Heard on", ", ".join(b.day(i["day"]) for i in days) if days else "no day yet")]))
    return "\n".join(out)


# A full stop after an initial ("George R. Goergens") or a short title ("St. Louis", "Mt. Hood") does not
# end a sentence, so the splitters below never cut a name in half.
NOT_ABBR = r"(?<!\b[A-Z])(?<!\bSt)(?<!\bMt)(?<!\bFt)(?<!\bMr)(?<!\bMrs)(?<!\bDr)(?<!\bJr)(?<!\bSr)"


def first_sentence(s):
    """The credit up to its first full stop; an initial or abbreviation ("St. Louis") is not one."""
    return re.split(NOT_ABBR + r"\. ", s)[0]


def video_page(b):
    f = ((b.route.get("pictures") or {}).get("films") or {})
    items = f.get("items") or []
    if not items:
        return lede("This book has no films.")
    out = [lede(esc(f.get("about", "Short films of the route.")) + " Each plays on the picture page of its day.")]
    for it in items:
        out.append(f'<p>{b.day(it["date"])}: {esc(it["title"])} <small>({esc(first_sentence(it.get("credit", "")))})</small></p>')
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
        out.append("<h2>Notes with the pictures</h2><ul>")
        for d, t, n in sorted(notes):
            out.append(f'<li>{b.day(d)}: {esc(t)}</li>')
        out.append("</ul>")
    out.append("<h2>Your own notes</h2>")
    out.append("<p>Select any words and choose Note to write your own. They stay on your device; "
               "Settings, under My notes, lets you export them or share them as a link.</p>")
    return "\n".join(out)


def maps_page(b):
    out = [lede("The maps in this book. Tap one to see it on its day.")]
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
        out.append("<ul>" + "".join(f'<li>{b.day(m["from"])}: Map {esc(m["number"])}, {esc(m["title"])}</li>'
                                    for m in sorted(mp, key=lambda m: m.get("from", ""))) + "</ul>")
    plates = b.layer("plates") or {}
    pm = [it for it in plates.get("items", []) if "map" in it["full"]]
    if pm:
        out.append("<h2>Maps among the pictures</h2><ul>" + "".join(
            f'<li><a href="ch-{it["ch"]:03d}.html#{it["at"]}">{esc(first_sentence(it["caption"].split(":")[0]).rstrip("."))}</a> <small>({esc(first_sentence(it.get("credit", "")).rstrip("."))})</small></li>' for it in pm) + "</ul>")
    s = b.sites.get("sites") or []
    if s:
        out.append("<h2>Places to visit today</h2>")
        out.append("<p>On the map, switch to Today to see them. List by Claude (AI).</p>")
        out.append("<ul>" + "".join(
            f'<li>{b.day(x["date"])}: {esc(x["name"])}, {esc(x.get("near", ""))}</li>'
            for x in sorted(s, key=lambda x: x["date"])) + "</ul>")
    return "\n".join(out)


def bookmarks_page(b):
    """Filled in on the reader's device by bookmarks.js from the reader's own bookmarks (localStorage,
    synced by the store account when signed in). Without the script, the fallback text stays."""
    return "\n".join([
        lede("Every place you have bookmarked in this book, in reading order."),
        '<div class="bookmarks-list" data-bookmarks>',
        "<p>You have no bookmarks yet. To add one while reading, tap Share and choose Bookmark. "
        "Bookmarks stay on this device, and follow you to your other devices when you are signed in.</p>",
        "</div>",
        '<script src="reader-lists.js" defer></script>'])


def mynotes_page(b):
    """Filled in on the reader's device by reader-lists.js from the reader's own notes (My notes)."""
    return "\n".join([
        lede("Every note you have written in this book, in reading order."),
        '<div class="mynotes-list" data-mynotes>',
        "<p>You have no notes yet. To write one while reading, tap Share and choose Note. "
        "Notes stay on this device, and follow you to your other devices when you are signed in. "
        "Settings, under My notes, lets you export them or share them as a link.</p>",
        "</div>",
        '<script src="reader-lists.js" defer></script>'])


BOOKMARKS_JS = r"""(function () {
  /* The Bookmarks and My Notes pages: list the reader's own bookmarks and notes for this book (the lists
     the reader keeps under "liber:<book folder>bookmarks" and "...mynotes"). Plain text only (textContent),
     links only to this book's own pages. */
  var dir = "liber:" + location.pathname.replace(/[^\/]*$/, "");
  function load(k) { try { var v = JSON.parse(localStorage.getItem(dir + k) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function pageOf(x) {
    if (typeof x.file === "string" && /^[\w.-]+\.html$/.test(x.file)) return x.file;
    var m = /^c(\d+)-/.exec(x.at || "");   /* notes carry only the paragraph ID: c012-p0003 is in ch-012.html */
    return m ? "ch-" + ("00" + (+m[1])).slice(-3) + ".html" : null;
  }
  function when(t) { return t ? " (" + new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) + ")" : ""; }
  function el(tag, text) { var e = document.createElement(tag); if (text) e.textContent = text; return e; }
  function draw(box, key, item) {
    var empty = box.innerHTML;
    function render() {
      var all = load(key).filter(function (x) { return x && typeof x.at === "string" && pageOf(x); });
      if (!all.length) { box.innerHTML = empty; return; }
      all.sort(function (a, b) { var fa = pageOf(a), fb = pageOf(b); return fa < fb ? -1 : fa > fb ? 1 : a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
      var ul = el("ul");
      all.forEach(function (x) { ul.appendChild(item(x, pageOf(x) + "#" + encodeURIComponent(x.at))); });
      box.textContent = ""; box.appendChild(ul);
      window.dispatchEvent(new Event("resize"));
    }
    render();
    /* The account can bring them in a moment later, or another tab can change them. */
    window.addEventListener("storage", function (e) { if (e.key === dir + key) render(); });
    window.addEventListener("focus", render);
    setTimeout(render, 2500);
  }
  var bm = document.querySelector("[data-bookmarks]");
  if (bm) draw(bm, "bookmarks", function (b, href) {
    var li = el("li"), a = el("a");
    a.href = href; a.appendChild(el("strong", String(b.label || b.file || "")));
    if (b.text) a.appendChild(document.createTextNode(": " + String(b.text)));
    li.appendChild(a); li.appendChild(el("small", when(b.t)));
    return li;
  });
  var mn = document.querySelector("[data-mynotes]");
  if (mn) draw(mn, "mynotes", function (n, href) {
    var li = el("li"), a = el("a", "“" + String(n.quote || "…") + "”");
    a.href = href; li.appendChild(a);
    if (n.text) { var p = el("p", String(n.text)); p.style.margin = "0.2rem 0 0.8rem"; li.appendChild(p); }
    li.appendChild(el("small", when(n.t)));
    return li;
  });
})();
"""


def index_data(b):
    p = Path(__file__).parent / "books" / f"{b.root.name}-index.json"
    return load(p)


def paragraphs(b):
    """(file, page title, paragraph id, text) for every chapter paragraph, in reading order, leaving out
    the ranges named in the index file's "skip" (text that is not the book's, such as a stray printed index)."""
    skip = [tuple(r) for r in (index_data(b) or {}).get("skip", [])]
    out = []
    for c in b.book.get("chapters", []):
        f = c["file"]
        src = (b.root / f).read_text(encoding="utf-8")
        for pid, body in re.findall(r'<p id="([^"]+)"[^>]*>(.*?)</p>', src, re.S):
            if any(lo <= pid <= hi for lo, hi in skip):
                continue
            out.append((f, c.get("title", f), pid, re.sub(r"\s+", " ", html.unescape(re.sub("<[^>]+>", "", body)))))
    return out


def pages_using(paras, names, not_=()):
    """One link per page: the first paragraph there that names any of names (whole words, as the reader matches)."""
    rx = re.compile(r"\b(?:" + "|".join(re.escape(n).replace(r"\ ", r"\s+") for n in names) + r")\b")
    seen, links = set(), []
    for f, t, pid, text in paras:
        for n in not_:
            text = text.replace(n, " ")
        if f not in seen and rx.search(text):
            seen.add(f)
            links.append(f'<a href="{esc(f)}#{esc(pid)}">{esc(t)}</a>')
    return links


def glossary_page(b):
    """Every word of the Glossary layer (kind "wiki"), A to Z, with its meaning and a link to each page
    that uses it: the first paragraph on that page with any of its spellings, as the reader underlines it."""
    g = b.layer("glossary") or {}
    items = g.get("items") or []
    out = [lede("Unusual words in this book, A to Z, with the pages where they appear. "
                "Turn on the Glossary in Settings to see them underlined as you read."),
           f'<p><span class="lx-ai">AI-written</span> {esc(g.get("by", ""))}</p>']
    paras = paragraphs(b)
    for it in sorted(items, key=lambda x: x["name"].lower()):
        links = pages_using(paras, it.get("names") or [it["name"]])
        spell = list({n.lower(): n for n in reversed(it.get("names", [])) if n.lower() != it["name"].lower()}.values())[::-1]
        out.append(f'<h3 id="g-{esc(it["id"])}">{esc(it["name"])}</h3>')
        out.append(f'<p>{esc(it["about"])}</p>')
        if spell:
            out.append(f'<p><small>Also spelled or called: {esc(", ".join(spell))}</small></p>')
        if links:
            out.append(f'<p><small>{len(links)} {"page" if len(links) == 1 else "pages"}: ' + ", ".join(links) + "</small></p>")
    return "\n".join(out)


def index_page(b):
    """A short index: people, places and nations A to Z, each with a link to every page that names them,
    then the main events by date. Entries live in tools/end-pages/books/<slug>-index.json."""
    d = index_data(b) or {}
    paras = paragraphs(b)
    out = [lede("People, places and nations, A to Z, with the pages where they appear; then the main events. It’s a web page, so you can always use CTRL F to find a word."),
           f'<p><span class="lx-ai">AI-made</span> {esc(d.get("about", ""))}</p>']
    entries = [(it["name"], kind, it) for kind, items in d.get("groups", []) for it in items]
    letter = None
    for name, kind, it in sorted(entries, key=lambda x: x[0].lower()):
        if name[0].upper() != letter:
            letter = name[0].upper()
            out.append(f'<h2 id="i-{letter.lower()}">{letter}</h2>')
        links = pages_using(paras, it["names"], it.get("not", []))
        about = f', {esc(it["about"])}' if it.get("about") else ""
        tag = " (nation)" if kind == "Nations" else ""
        out.append(f'<p><strong>{esc(name)}</strong>{tag}{about}.' + (f' <small>{", ".join(links)}</small>' if links else "") + "</p>")
    if d.get("events"):
        out.append('<h2 id="i-events">Events</h2>\n<ul>')
        out += [f"<li>{b.day(dt)}: {esc(t)}</li>" for dt, t in d["events"]]
        out.append("</ul>")
    return "\n".join(out)


def learn_file(b):
    return Path("sideways/learn") / f"{b.root.name}.json"


def learn_page(b):
    """Learn More: curated links for readers who want to go further. The list lives on sideways.com
    (sideways/learn/<slug>.json); the page carries a built-in copy and swaps in the live one when online,
    so a dead link can be fixed in every copy without a rebuild."""
    from build import live
    return live(f"https://sideways.com/learn/{b.root.name}.json", str(learn_file(b)), b.root.name)


BUILDERS = {"Text": text_page, "Pictures": pictures_page, "Audio": audio_page, "Sound": sound_page,
            "Video": video_page, "Notes": notes_page, "Maps": maps_page,
            "Bookmarks": bookmarks_page, "My Notes": mynotes_page, "Glossary": glossary_page, "Index": index_page,
            "Learn More": learn_page}


def media_pages(root):
    """[(file, title, body_html)] for the seven media chapters."""
    b = Book(root)
    return [(f, t, BUILDERS[t](b)) for f, t in KINDS if (t != "Glossary" or "glossary" in b.layers) and (t != "Index" or index_data(b))
            and (t != "Learn More" or learn_file(b).exists())]


# ---------- media pages for every other book ----------
# Lewis and Clark's pages above read its journey files. These read only what every Liber book has
# (book.json and its layers), so any book gets a Text page, and a Pictures, Audio or Maps page when
# it has that media.

ROLE_LABEL = {"translator": "Translated by", "editor": "Edited by", "illustrator": "Illustrated by",
              "introduction": "Introduction by", "contributor": "With"}


def _ids(b):
    """Element id -> chapter file, read once from the chapter pages."""
    if not hasattr(b, "_idmap"):
        b._idmap = {}
        for c in b.book.get("chapters", []):
            p = b.root / c["file"]
            if p.exists():
                for i in re.findall(r'\bid="([^"]+)"', p.read_text(encoding="utf-8")):
                    b._idmap.setdefault(i, c["file"])
    return b._idmap


def _at(b, at, ch=None, tab=None):
    """Link target for a paragraph id, opening a reader tab when asked."""
    f = _ids(b).get(at) or (f"ch-{int(ch):03d}.html" if ch else None)
    if not f:
        return None
    return f + (f"?tab={tab}" if tab else "") + f"#{at}"


def _host(u):
    return re.sub(r"^https?://(www\.)?", "", u).split("/")[0]


def _count(data):
    for k in ("items", "places", "people", "entries", "notes", "terms"):
        if isinstance((data or {}).get(k), list):
            return len(data[k])
    return 0


def generic_text_page(b):
    bk = b.book
    authors = [a for a in bk.get("authors", []) if a.get("role", "author") == "author"]
    rows = []
    if authors:
        who = esc(", ".join(a["name"] for a in authors))
        if (b.root / "end-authors.html").exists():
            who += ' <small>(<a href="end-authors.html">' + ("About the Author" if len(authors) == 1 else "About the Authors") + "</a>)</small>"
        rows.append(("Written by", who))
    for a in bk.get("authors", []):
        if a.get("role", "author") != "author":
            rows.append((ROLE_LABEL.get(a["role"], a["role"].title()), esc(a["name"])))
    if bk.get("published"):
        rows.append(("First published", esc(bk["published"])))
    if bk.get("source"):
        rows.append(("This text from", f'<a href="{esc(bk["source"])}">{esc(_host(bk["source"]))}</a>'))
    n = len(bk.get("chapters", []))
    rows.append(("Chapters", f'{n}, listed on the <a href="contents.html">Contents</a> page' if (b.root / "contents.html").exists() else str(n)))
    if (b.root / "rights.html").exists():
        rows.append(("Rights", 'See the <a href="rights.html">Rights Page</a>'))
    out = [lede("The words in this book, who wrote them, and where they come from."), "<h2>The book</h2>", dl(rows)]
    extra = []
    for L in bk.get("layers", []):
        kind = L.get("kind") or L["id"]
        if L["id"] in ("audio", "plates", "places") or kind in ("recording", "music", "plates", "places"):
            continue
        n = _count(b.layer(L["id"])) if kind not in ("translation",) and not L["id"].startswith("translation") else 0
        bits = [esc(L.get("about", ""))]
        if n:
            bits.append(f"{n} entries.")
        if L.get("ai"):
            bits.append("Made by Claude (AI) and labeled.")
        extra.append(f'<p><strong>{esc(L.get("title", L["id"]))}.</strong> {" ".join(x for x in bits if x)}</p>')
    if extra:
        out.append("<h2>Words added for this edition</h2>")
        out.append("<p>These sit beside the text and never change it. Switch them on or off in Settings.</p>")
        out += extra
    return "\n".join(out)


def generic_pictures_page(b):
    plates = b.layer("plates") or {}
    items = plates.get("items") or []
    out = [lede("Every picture in the book, in the order you meet it. Tap one to see it beside its page.")]
    if plates.get("by"):
        out.append(f'<p style="font-size:0.9em">{esc(plates["by"])}</p>')
    cur = None
    for it in items:
        href = _at(b, it.get("at", ""), it.get("ch"), "pictures")
        f = (href or "").split("?")[0].split("#")[0]
        if f != cur:
            if cur is not None:
                out.append("</ul>")
            out.append(f"<h2>{esc(b.titles.get(f, f) or 'Pictures')}</h2><ul>")
            cur = f
        cap = first_sentence(it.get("caption", "") or "Picture").rstrip(".")
        credit = first_sentence(it.get("credit", "")).rstrip(".")
        link = f'<a href="{esc(href)}">{esc(cap)}</a>' if href else esc(cap)
        out.append(f'<li>{link}{(" <small>(" + esc(credit) + ")</small>") if credit else ""}</li>')
    if cur is not None:
        out.append("</ul>")
    ca = b.book.get("coverArt") or {}
    if ca.get("title") or ca.get("artist"):
        out.append("<h2>The cover</h2>")
        out.append(dl([("Picture", esc(", ".join(x for x in (ca.get("title"), ca.get("artist"), ca.get("year")) if x))),
                       ("Rights", esc(ca.get("note") or ca.get("licence", "")))]))
    return "\n".join(out)


def generic_audio_page(b):
    a = b.layer("audio") or {}
    ch = a.get("chapters", {})
    total = sum(c.get("duration", 0) for c in ch.values())
    rec = []
    if a.get("page"):
        rec.append(f'<a href="{esc(a["page"])}">LibriVox</a>, read by volunteers and given to the public domain')
    if a.get("archive"):
        rec.append(f'files at <a href="{esc(a["archive"])}">the Internet Archive</a>')
    out = [lede("The voice that reads this book to you."),
           dl([("Reader", esc(a.get("reader", "") or "LibriVox volunteers")),
               ("Recording", "; ".join(rec)),
               ("Length", f"{mmss(total)} over {len(ch)} pages"),
               ("In step with the page", "The paragraph being read is highlighted, and the page turns with the reader.")]),
           "<h2>Pages with the recording</h2>",
           "<ul>" + "".join(f'<li>{b.chap(f)} · {mmss(c.get("duration", 0))}</li>'
                            for f, c in sorted(ch.items(), key=lambda x: [c["file"] for c in b.book["chapters"]].index(x[0])
                                               if x[0] in b.titles else 9999)) + "</ul>",
           "<p>Any other page is read by your device’s own voice. Choose between the two in Settings, under Read to me.</p>"]
    return "\n".join(out)


def generic_maps_page(b):
    p = b.layer("places") or {}
    places = p.get("places") or []
    out = [lede("The places in this book, in the order the story reaches them. Tap one to open the story map there.")]
    rows = [("What it shows", esc(p.get("description", "")))]
    if p.get("by"):
        rows.append(("How it was made", esc(p["by"])))
    if (p.get("basemap") or {}).get("note"):
        rows.append(("Map data", esc(re.sub(r"^.*?(?=Data ©)", "", p["basemap"]["note"]))))
    out.append(dl(rows))
    order = {c["file"]: i for i, c in enumerate(b.book.get("chapters", []))}

    def key(x):
        at = x.get("first") or (x.get("named") or [""])[0]
        f = _ids(b).get(at, "")
        return (order.get(f, 9999), at)
    out.append("<h2>Places</h2><ul>")
    for x in sorted(places, key=key):
        at = x.get("first") or (x.get("named") or [None])[0]
        href = _at(b, at, tab="map") if at else None
        name = esc(x.get("name", ""))
        where = f' <small>({esc(x["region"])})</small>' if x.get("region") and x.get("region") != x.get("name") else ""
        out.append(f'<li>{"<a href=" + chr(34) + esc(href) + chr(34) + ">" + name + "</a>" if href else name}{where}</li>')
    out.append("</ul>")
    return "\n".join(out)


def generic_media_pages(root):
    """[(file, title, body_html)]: Text always; Pictures, Audio and Maps when the book has them;
    then the reader's own Bookmarks and My Notes."""
    b = Book(root)
    out = [("media-text.html", "Text", generic_text_page(b))]
    if (b.layer("plates") or {}).get("items"):
        out.append(("media-pictures.html", "Pictures", generic_pictures_page(b)))
    if (b.layer("audio") or {}).get("chapters"):
        out.append(("media-audio.html", "Audio", generic_audio_page(b)))
    if (b.layer("places") or {}).get("places"):
        out.append(("media-maps.html", "Maps", generic_maps_page(b)))
    return out + [("media-bookmarks.html", "Bookmarks", bookmarks_page(b)), ("media-mynotes.html", "My Notes", mynotes_page(b))]
