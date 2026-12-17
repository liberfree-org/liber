"""Build Lewis and Clark (William R. Lighton, 1901) with the expedition's journals, as a Liber book.

FIRST BUILD ONLY for the chapter text: once the paragraph IDs are locked
(catalog/ids/lewis-and-clark.ids.json), edit the HTML by hand instead of re-running the text part.

  curl -sL https://www.gutenberg.org/cache/epub/26775/pg26775-images.html -o /tmp/pg26775.html
  python3 tools/lewis-and-clark/build.py /tmp/pg26775.html

Lighton's thirteen chapters are the book's chapters. In chapters IV-XII (the journey), the
narrative is cut where Lighton names a day (tools/lewis-and-clark/dates.json): each cut is a
<section class="day" id="dYYYY-MM-DD"> holding Lighton's paragraphs (<article class="entry"
data-who="lighton">) and then that day's journal entries, copied from the live Journals edition
(books/the-journals-of-lewis-and-clark) with fresh IDs. The reader's journey mode (journal picker,
map, pictures by day, calendar) then works as it does in the Journals.

Also writes journey/route.json (camps, places and pictures from the Journals, each day pointed at
the part of this book that covers it), copies the Journals' map files and pictures, and writes
tools/lewis-and-clark/chapters.json.
"""
import copy, datetime, html, json, re, shutil, sys
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag

ROOT = Path(__file__).resolve().parents[2]
SLUG = "lewis-and-clark"
BOOK = ROOT / "books" / SLUG
JOURNALS = ROOT / "books" / "the-journals-of-lewis-and-clark"
TOOLS = ROOT / "tools" / SLUG
TITLE = "Lewis and Clark"
MONTHS = "January February March April May June July August September October November December".split()
ROMAN = "I II III IV V VI VII VIII IX X XI XII XIII".split()

sys.path.insert(0, str(ROOT / "tools" / "bulk"))
from pg_convert import Smart  # noqa: E402  curly quotes and dashes, as every Gutenberg book gets


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


def inline(el, sm):
    """Paragraph content as HTML: text with <i> and <sup> kept."""
    out = []
    for c in el.children:
        if isinstance(c, NavigableString):
            out.append(html.escape(sm(norm_keep(str(c))), quote=False))
        elif isinstance(c, Tag) and c.name in ("i", "em", "sup"):
            out.append(f"<{'i' if c.name == 'em' else c.name}>{inline(c, sm)}</{'i' if c.name == 'em' else c.name}>")
        elif isinstance(c, Tag) and c.name == "br":
            out.append(" ")
        elif isinstance(c, Tag):
            out.append(inline(c, sm))
    return "".join(out)


def norm_keep(s):
    return re.sub(r"\s+", " ", s)


def tidy(h):
    h = re.sub(r"\s+", " ", h).strip()
    h = re.sub(r"\s+</(i|sup)>", r"</\1>", h)
    h = re.sub(r"<(i|sup)>\s+", r"<\1>", h)
    return h


def parse_lighton(src):
    soup = BeautifulSoup(Path(src).read_text(encoding="utf-8"), "html.parser")
    body = soup.body
    for el in body.select(".pg-boilerplate, footer, header"):
        el.decompose()
    chapters, cur = [], None
    for el in body.find_all(["p", "div", "table"], recursive=True):
        cls = el.get("class") or []
        if el.name == "p" and "chapter" in cls:
            cur = {"n": len(chapters) + 1, "title": None, "blocks": []}
            chapters.append(cur)
            continue
        if cur is None:
            continue
        if el.name == "p" and "head" in cls:
            cur["title"] = titlecase(norm(el.get_text()))
            continue
        if el.find_parent("table") or (el.name == "p" and el.find_parent("div", class_="blockquote")):
            continue
        sm = Smart(True)
        if el.name == "div" and "blockquote" in cls:
            paras = [tidy(inline(p, sm)) for p in el.find_all("p")]
            cur["blocks"].append({"kind": "quote", "paras": paras})
        elif el.name == "table":
            rows = [[tidy(inline(td, Smart(True))) for td in tr.find_all("td")] for tr in el.find_all("tr")]
            cur["blocks"].append({"kind": "table", "rows": rows})
        elif el.name == "p":
            t = tidy(inline(el, sm))
            if t:
                cur["blocks"].append({"kind": "ctr" if "ctr" in cls else "p", "html": t})
    # Stop at the end of chapter XIII (the printer's colophon follows).
    last = chapters[-1]["blocks"]
    for i, b in enumerate(last):
        if b.get("html", "").startswith("The Riverside Press") or "Electrotyped" in b.get("html", ""):
            del last[i:]
            break
    return chapters


def titlecase(t):
    small = {"of", "the", "to", "on", "in", "and", "a", "with"}
    words = t.lower().split()
    return " ".join(w if (i and w in small and not words[i - 1].endswith(":")) else w[0].upper() + w[1:] for i, w in enumerate(words))


def plain(h):
    return html.unescape(re.sub(r"<[^>]+>", "", h)).replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"').replace("—", "--")


GASS_DAY = re.compile(r"\W*(?:([A-Z][a-z]+day),?\s+)?(\d{1,2})(?:st|nd|rd|th|d)?\b")
WEEKDAYS = "Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split()


def gass_true_date(iso, first_para):
    """The Journals edition files some of Gass's entries a week or two off (his diary was cut by
    weekday names). His entries start with the day, e.g. "Tuesday 9th.": find the date within three
    weeks of where it is filed that has that day number and weekday. None when it can't be read."""
    text = re.sub(r"<[^>]+>", "", first_para)
    m = GASS_DAY.match(text)
    if not m:
        return None
    wd, n = m.group(1), int(m.group(2))
    d0 = datetime.date.fromisoformat(iso)
    hits = []
    for k in range(-21, 22):
        d = d0 + datetime.timedelta(days=k)
        if d.day == n and (wd is None or WEEKDAYS[d.weekday()] == wd):
            hits.append((abs(k), d))
    return min(hits)[1].isoformat() if hits else None


def journal_days():
    """date -> list of entries (who, h3 text, paragraph HTML list), from the live Journals edition.
    Gass's entries go on the day his own heading names; one whose day can't be read is kept only
    where the Gass entries just before and after it are filed on their right day."""
    out, gass = {}, []
    for f in sorted(JOURNALS.glob("ch-*.html")):
        soup = BeautifulSoup(f.read_text(encoding="utf-8"), "html.parser")
        for day in soup.select("section.day"):
            ents = []
            for a in day.select("article.entry"):
                e = {"who": a.get("data-who"), "name": norm(a.h3.get_text()) if a.h3 else "",
                     "paras": [p.decode_contents().strip() for p in a.find_all("p")]}
                if e["who"] == "gass":
                    gass.append((day["id"][1:], e))
                else:
                    ents.append(e)
            out[day["id"][1:]] = ents
    true = [gass_true_date(iso, e["paras"][0] if e["paras"] else "") for iso, e in gass]
    for i, (iso, e) in enumerate(gass):
        t = true[i]
        if t is None:
            before = i > 0 and true[i - 1] == gass[i - 1][0]
            after = i + 1 < len(gass) and true[i + 1] == gass[i + 1][0]
            if not (before and after):
                continue
            t = iso
        out.setdefault(t, [])
        if not any(x["who"] == "gass" for x in out[t]):
            out[t].append(e)
    return out


WHO = {"clark": "Clark", "lewis": "Lewis", "ordway": "Ordway", "gass": "Gass", "whitehouse": "Whitehouse",
       "lewis-and-clark": "Lewis and Clark", "clark-and-whitehouse": "Clark and Whitehouse"}


def day_label(iso):
    d = datetime.date.fromisoformat(iso)
    return f"{d.strftime('%A')}, {d.day} {MONTHS[d.month - 1]} {d.year}"


def page(title, n, total, body):
    prev = f'<link rel="prev" href="ch-{n-1:03d}.html">' if n > 1 else '<link rel="prev" href="index.html">'
    nxt = f'<link rel="next" href="ch-{n+1:03d}.html">\n' if n < total else ""
    pa = f'<a href="ch-{n-1:03d}.html" rel="prev">‹ Previous</a>' if n > 1 else '<a href="index.html" rel="prev">‹ Previous</a>'
    na = f'<a href="ch-{n+1:03d}.html" rel="next">Next ›</a>' if n < total else '<span class="the-end">The end</span>'
    nat = f'<a href="ch-{n+1:03d}.html" rel="next">Next ›</a>' if n < total else "<span></span>"
    return f"""<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)} · {TITLE}</title>
<link rel="stylesheet" href="style.css">
{prev}
{nxt}<script src="liber.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Chapters">{pa}<a href="index.html">Contents</a>{nat}</nav>
<main>
{body}
</main>
<nav class="chapter-nav bottom" aria-label="Chapters">{pa}<a href="index.html">Contents</a>{na}</nav>
</body>
</html>
"""


def main(src):
    chapters = parse_lighton(src)
    assert len(chapters) == 13, len(chapters)
    dates = json.loads((TOOLS / "dates.json").read_text(encoding="utf-8"))
    jdays = journal_days()
    BOOK.mkdir(parents=True, exist_ok=True)
    total = len(chapters)
    toc, book_days = [], []          # book_days: {date, ch, h, who:[...]}
    for ch in chapters:
        n = ch["n"]
        c = f"c{n:03d}"
        title = ch["title"]
        pn = 0
        words = 0

        def nid():
            nonlocal pn
            pn += 1
            return f"{c}-p{pn:04d}"

        def block_html(b, ind):
            nonlocal words
            if b["kind"] == "p":
                words += len(plain(b["html"]).split())
                return f'{ind}<p id="{nid()}">{b["html"]}</p>'
            if b["kind"] == "ctr":
                words += len(plain(b["html"]).split())
                return f'{ind}<p class="center" id="{nid()}">{b["html"]}</p>'
            if b["kind"] == "quote":
                inner = []
                for p in b["paras"]:
                    words += len(plain(p).split())
                    inner.append(f'{ind}  <p id="{nid()}">{p}</p>')
                return f"{ind}<blockquote>\n" + "\n".join(inner) + f"\n{ind}</blockquote>"
            if b["kind"] == "table":
                rows = []
                for r in b["rows"]:
                    words += sum(len(plain(x).split()) for x in r)
                    cells = "".join(f'<td{" class=\"num\"" if i else ""}>{x}</td>' for i, x in enumerate(r))
                    rows.append(f'{ind}  <tr id="{nid()}">{cells}</tr>')
                return f'{ind}<table class="estimate">\n' + "\n".join(rows) + f"\n{ind}</table>"
            raise ValueError(b)

        out = [f'<section class="chapter" id="{c}">', f'  <h1 id="{c}-h"><span class="ch-no">Chapter {ROMAN[n-1]}</span> {html.escape(title)}</h1>']
        cuts = [d for d in dates["days"] if d[0] == n]
        if not cuts:
            for b in ch["blocks"]:
                out.append(block_html(b, "  "))
        else:
            # Which block starts each day.
            starts = {}
            for _, phrase, iso in cuts:
                if phrase is None:
                    starts[0] = iso
                    continue
                hit = [i for i, b in enumerate(ch["blocks"]) if phrase in plain(b.get("html", "") + " ".join(b.get("paras", [])))]
                if len(hit) != 1:
                    raise SystemExit(f"chapter {n}: phrase {phrase!r} found {len(hit)} times")
                starts[hit[0]] = iso
            order = sorted(starts)
            assert [starts[i] for i in order] == sorted(starts[i] for i in order), f"chapter {n}: days out of order"
            for k, i0 in enumerate(order):
                i1 = order[k + 1] if k + 1 < len(order) else len(ch["blocks"])
                iso = starts[i0]
                out.append(f'  <section class="day" id="d{iso}">')
                h = nid()
                out.append(f'    <h2 id="{h}">{day_label(iso)}</h2>')
                out.append('    <article class="entry narrative" data-who="lighton">')
                for b in ch["blocks"][i0:i1]:
                    out.append(block_html(b, "      "))
                out.append("    </article>")
                who = ["Lighton"]
                ents = jdays.get(iso, [])
                if ents:
                    out.append(f'    <p class="from-journals" id="{nid()}">From the journals, {day_label(iso)}</p>')
                for e in ents:
                    out.append(f'    <article class="entry" data-who="{html.escape(e["who"])}">')
                    out.append(f'      <h3 id="{nid()}">{html.escape(e["name"])}</h3>')
                    for p in e["paras"]:
                        words += len(plain(p).split())
                        out.append(f'      <p id="{nid()}">{p}</p>')
                    out.append("    </article>")
                    w = WHO.get(e["who"], e["who"].title())
                    if w not in who:
                        who.append(w)
                out.append("  </section>")
                book_days.append({"date": iso, "ch": n, "h": h, "who": who})
        out.append("</section>")
        (BOOK / f"ch-{n:03d}.html").write_text(page(title, n, total, "\n".join(out)), encoding="utf-8")
        toc.append({"file": f"ch-{n:03d}.html", "title": title, "words": words})
    (TOOLS / "chapters.json").write_text(json.dumps(toc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    route(book_days, dates)
    package(toc)
    print(sum(c["words"] for c in toc), "words,", len(book_days), "days with journals")


def route(book_days, dates):
    """journey/route.json: the Journals' camps and pictures, each day pointed at this book's part for it."""
    src = json.loads((JOURNALS / "journey" / "route.json").read_text(encoding="utf-8"))
    r = copy.deepcopy(src)
    ranges = sorted((v, int(k)) for k, v in dates["ranges"].items())
    by_date = {d["date"]: d for d in book_days}
    days = []
    for d in src["days"]:
        ch = [n for start, n in ranges if start <= d["date"]][-1]
        here = [b for b in book_days if b["ch"] == ch and b["date"] <= d["date"]]
        cur = here[-1]
        nd = {k: v for k, v in d.items() if k not in ("entries",)}
        nd["ch"], nd["h"] = ch, cur["h"]
        days.append(nd)
    r["days"] = days
    r["all"] = [{"date": d["date"], "ch": d["ch"], "h": d["h"], "who": by_date[d["date"]]["who"] if d["date"] in by_date else []}
                for d in days]
    missing = [b["date"] for b in book_days if b["date"] not in {d["date"] for d in days}]
    assert not missing, missing
    r["title"] = "The route, day by day"
    (BOOK / "journey").mkdir(exist_ok=True)
    (BOOK / "journey" / "route.json").write_text(json.dumps(r, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


CSS = """
/* Lewis and Clark (Lighton, with the journals): the narrative and the journals on one page. */
.chapter h1 .ch-no { display: block; font-size: 0.55em; font-weight: 400; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); margin-bottom: 0.4em; }
.chapter section.day > h2 { font-size: 0.8rem; font-weight: 400; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); text-align: center; margin: 2.2em 0 1em; }
.chapter .from-journals { font-size: 0.8rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent); text-indent: 0; margin: 1.8em 0 0.6em; padding-top: 0.8em; border-top: 1px solid var(--rule, rgba(128,128,128,.35)); }
.chapter article.entry:not(.narrative) { font-size: 0.94em; border-left: 2px solid var(--rule, rgba(128,128,128,.35)); padding-left: 0.9em; margin: 0 0 1em; }
.chapter article.entry:not(.narrative) h3 { font-size: 0.85rem; font-weight: 600; margin: 0.8em 0 0.3em; }
.chapter p.center { text-align: center; text-indent: 0; }
.chapter table.estimate { margin: 1em auto; border-collapse: collapse; }
.chapter table.estimate td { padding: 0.1em 0.6em; }
.chapter table.estimate td.num { text-align: right; font-variant-numeric: tabular-nums; }
"""

ABOUT_TEXT = (
    "<p>This is a Liber book: plain web pages you can read in any browser, keep forever, and share freely. No app, no account, no DRM.</p>\n"
    "  <p><strong>Text.</strong> William R. Lighton, <cite>Lewis and Clark: Meriwether Lewis and William Clark</cite> "
    "(Boston: Houghton, Mifflin, 1901, Riverside Biographical Series), from the Houghton Mifflin printing of 1905 as transcribed for "
    "<a href=\"https://www.gutenberg.org/ebooks/26775\">Project Gutenberg</a>. Lighton (1866–1923) quotes the journals in Nicholas "
    "Biddle’s 1814 retelling and Elliott Coues’s 1893 edition; his spelling and punctuation are kept.</p>\n"
    "  <p><strong>The journals.</strong> Wherever Lighton names a day of the journey, that day’s entries follow his text: "
    "Lewis and Clark as edited by Reuben Gold Thwaites (1904–1905), Sergeant John Ordway (Quaife, 1916) and Sergeant Patrick Gass (1811), "
    "in the writers’ own spelling, from the Liber edition of <a href=\"https://bookstream.global/the-journals-of-lewis-and-clark/\">The Journals of Lewis and Clark</a>. "
    "The days were matched to Lighton’s text by Claude, an AI; dates he gives out of order are left as he wrote them, without entries. "
    "Sergeant Gass’s entries are placed by the day he names at the head of each one; a few whose day could not be read are left out. "
    "Use the Text tab to read Lighton alone or one journal at a time.</p>\n"
    "  <p><strong>The journey.</strong> The map follows the camps of the day you are reading; between the days Lighton names, "
    "it stays on the last one. The camps were placed by Claude (AI) from general historical reference and are approximate. "
    "The river line is from Natural Earth (public domain). The map draws OpenStreetMap data (© OpenStreetMap contributors, ODbL) "
    "via Protomaps, and land relief from the open Terrain Tiles dataset.</p>\n"
    "  <p><strong>Pictures.</strong> Karl Bodmer’s plates from Maximilian of Wied’s <cite>Reise in das innere Nord-America</cite> "
    "(1839–1841), Audubon and Bachman’s <cite>Quadrupeds of North America</cite> (1851–1854), the woodcuts from Patrick Gass’s journal "
    "(1810–1812), George Catlin’s and other early plates, and William Clark’s own route maps from Thwaites’s <cite>Atlas</cite> (1905). "
    "All public domain; each picture carries its own credit.</p>\n"
    "  <p><strong>Rights.</strong> The text is in the public domain everywhere (Lighton died in 1923). "
    "The layout and styling of this edition are by the Liber contributors, licensed "
    "<a href=\"https://creativecommons.org/licenses/by/4.0/\">CC BY 4.0</a>.</p>")


PLATES = [  # the chapters off the trail (I-III, XIII) show these; journey chapters use the day's pictures
    ("c001-p0004", 1, "images/plates/peale-lewis.jpg", 960, 1193, "Meriwether Lewis, painted from life by Charles Willson Peale in 1807, the year after the Corps came home.",
     "Charles Willson Peale, 1807. Independence National Historical Park. Public domain"),
    ("c001-p0012", 1, "images/plates/peale-clark.jpg", 1265, 1600, "William Clark, painted from life by Charles Willson Peale about 1807–08.",
     "Charles Willson Peale, about 1807–08. Independence National Historical Park. Public domain"),
    ("c013-p0004", 13, "images/plates/st-louis.jpg", 1600, 1136, "St. Louis from the River Below. Lewis was appointed governor of the Louisiana Territory, with its seat at St. Louis, in 1807. George Catlin painted the town in 1832–33.",
     "George Catlin, 1832–33. Smithsonian American Art Museum, gift of Mrs. Joseph Harrison, Jr. Public domain"),
]


def plates_layer():
    (BOOK / "layers").mkdir(exist_ok=True)
    lay = {"liber-layer": "0.1", "kind": "plates", "id": "plates", "title": "Pictures",
           "description": "Portraits of the two captains, and St. Louis, for the chapters before and after the journey. The journey chapters show the pictures for the day being read.",
           "by": "Charles Willson Peale (1807–08) and George Catlin (1832–33). Public domain; credits under each picture.",
           "ai": False, "licence": "public-domain",
           "items": [{"at": at, "ch": ch, "full": f, "thumb": f, "w": w, "h": h, "caption": cap, "credit": cr} for at, ch, f, w, h, cap, cr in PLATES]}
    (BOOK / "layers" / "plates.json").write_text(json.dumps(lay, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    return [{"id": "plates", "file": "layers/plates.json", "title": "Pictures", "about": "Portraits of the two captains, and St. Louis, for the chapters before and after the journey.", "on": True}]


def package(toc):
    """Reader, styles, map and journey files from the Journals; book.json, contents page, media manifest."""
    for f in ("liber.js", "mimetype"):
        shutil.copy(JOURNALS / f, BOOK / f)
    (BOOK / "style.css").write_text((JOURNALS / "style.css").read_text(encoding="utf-8") + CSS, encoding="utf-8")
    shutil.copytree(JOURNALS / "map", BOOK / "map", dirs_exist_ok=True)
    for f in ("index.html", "journey.css", "journey.js"):
        t = (JOURNALS / "journey" / f).read_text(encoding="utf-8")
        if f == "index.html":
            t = t.replace("The journey · The Journals of Lewis and Clark", "The journey · Lewis and Clark")
        (BOOK / "journey" / f).write_text(t, encoding="utf-8")
    media = json.loads((JOURNALS / ".media.json").read_text(encoding="utf-8"))
    media["about"] = media["about"].replace("the-journals-of-lewis-and-clark", SLUG)
    media["files"] = {k: v for k, v in media["files"].items() if k != "images/cover.jpg"}
    mp = BOOK / ".media.json"
    if mp.exists():  # keep this book's own cover once it has one
        old = json.loads(mp.read_text(encoding="utf-8"))["files"]
        if "images/cover.jpg" in old:
            media["files"]["images/cover.jpg"] = old["images/cover.jpg"]
    mp.write_text(json.dumps(media, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    bj = BOOK / "book.json"
    keep = json.loads(bj.read_text(encoding="utf-8")) if bj.exists() else {}
    m = {
        "liber": "0.1",
        "id": f"urn:liber:{SLUG}:lighton",
        "title": TITLE,
        "subtitle": "Meriwether Lewis and William Clark, with their journals",
        "authors": [{"name": "William R. Lighton", "role": "author"},
                    {"name": "Meriwether Lewis", "role": "contributor"},
                    {"name": "William Clark", "role": "contributor"},
                    {"name": "John Ordway", "role": "contributor"},
                    {"name": "Patrick Gass", "role": "contributor"},
                    {"name": "Reuben Gold Thwaites", "role": "editor"}],
        "language": "en-US",
        "published": "1901",
        "edition": keep.get("edition", datetime.date.today().isoformat()),
        "rights": "public-domain",
        "source": "https://www.gutenberg.org/ebooks/26775",
        "cover": "images/cover.jpg",
        "coverArt": keep.get("coverArt"),
        "layers": plates_layer() + [l for l in keep.get("layers", []) if l["id"] != "plates"],
        "extras": [],
        "chapters": [{"file": c["file"], "title": c["title"], "words": c["words"]} for c in toc],
        "tabs": True,
        "layout": "facing",
    }
    for k in ("sale", "features"):
        if k in keep:
            m[k] = keep[k]
    bj.write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    items = "\n".join(f'    <li><a href="{c["file"]}"><span class="toc-title">{ROMAN[i]}. {html.escape(c["title"])}</span></a></li>'
                      for i, c in enumerate(toc))
    (BOOK / "index.html").write_text(f"""<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{TITLE}</title>
<link rel="stylesheet" href="style.css">
<link rel="next" href="ch-001.html">
<script src="liber.js" defer></script>
</head>
<body>
<main class="title-page">
<div class="flow">
<header class="book-head">
  <img class="cover" src="images/cover.jpg" width="1200" height="1800" alt="Lewis and Clark, by William R. Lighton">
  <h1 class="book-title">{TITLE}</h1>
  <p class="book-author">William R. Lighton</p>
  <p class="book-meta">With the journals of Lewis, Clark, Sergeant Ordway and Sergeant Gass for the days he names · first published 1901</p>
  <p><a class="start" href="ch-001.html">Start reading</a></p>
  <p>Lighton tells the whole story in thirteen short chapters. Wherever he reaches a day of the journey, the men’s own journal entries for that day follow. The tabs at the bottom of each page let you read Lighton alone or one journal at a time, follow the camps on the map, see the pictures for the day, or jump to a date on the calendar.</p>
  <p><a href="journey/">Flyover map (experiment)</a></p>
</header>
<nav class="toc" aria-label="Contents">
  <h2>Contents</h2>
  <ol class="toc-list">
{items}
  </ol>
</nav>
<section class="about">
  <h2>About this edition</h2>
  {ABOUT_TEXT}
</section>
</div>
</main>
</body>
</html>
""", encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1])
