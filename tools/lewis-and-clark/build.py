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


WEEKDAYS = "Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split()
GASS_MONTHS = "january february march april may june july august september october november december".split()
GASS_HEAD = re.compile(r"\W*([A-Za-z]+day)[\s,.]+(\S{1,6}?)(?:st|nd|rd|th|tb|d|/)?[\s,.;]+(?:of\s+)?([A-Za-z]+)?", re.I)
GASS_PINS = {"Four men set out early with tne horses": "1805-02-14"}  # Clark: robbed by Sioux that day
RAW_GASS = ROOT / "tools/the-journals-of-lewis-and-clark/voices/gass.json"
# The Gass text is OCR: day numbers come out as "iSth" (18th), "iyd" (13d), "iind" (22nd), "2$th".
OCR = {"i": "12", "l": "1", "I": "1", "|": "1", "]": "1", "J": "1", "!": "1", "n": "1", "S": "8", "s": "8",
       "g": "9", "y": "37", "o": "0", "O": "0", "z": "2", "Z": "2", "$": "58"}


def gass_head(first_para):
    """(weekday index, possible day numbers, month or None) from the head of a Gass entry."""
    m = GASS_HEAD.match(re.sub(r"<[^>]+>", "", first_para))
    if not m or m.group(1).capitalize() not in WEEKDAYS:
        return None, set(), None
    opts = [""]
    for ch in m.group(2):
        alts = ch if ch.isdigit() else OCR.get(ch)
        if not alts:
            opts = []
            break
        opts = [o + x for o in opts for x in alts] if ch not in "n" else [o + "11" for o in opts] + [o + "12" for o in opts]
    nums = {int(o) for o in opts if o and 1 <= int(o) <= 31}
    mon = (m.group(3) or "").lower()
    mon = next((i + 1 for i, x in enumerate(GASS_MONTHS) if len(mon) >= 3 and x.startswith(mon)), None)
    if mon:  # he names the month only on the 1st ("SUNDAY 15/ Sept." is the OCR of "1st")
        nums = {1}
    return WEEKDAYS.index(m.group(1).capitalize()), nums, mon


def gass_dates(heads, start="1804-05-14", end="1806-09-26"):
    """Date Gass's entries from their order (his diary runs day by day), the weekday each one
    names (reliable) and its day number and month (OCR, often garbled). The Journals edition
    stepped from weekday to weekday, so one missed entry slipped every later one by a week
    (the last entry, Friday 12 September 1806, was filed on the 26th). Here a best path is
    chosen: dates always go forward, each on its own weekday, a readable day number or month
    that fits scores, and skipped days cost a little."""
    D0, D1 = datetime.date.fromisoformat(start), datetime.date.fromisoformat(end)
    days = [D0 + datetime.timedelta(days=k) for k in range((D1 - D0).days + 1)]
    NEG = -1e9
    prev = [{} for _ in heads]  # entry i: {day index: (score, previous day index)}
    for i, (wd, nums, mon) in enumerate(heads):
        for k, d in enumerate(days):
            if wd is not None and d.weekday() != wd:
                continue
            gain = (4 if d.day in nums else 0) + (4 if mon and d.month == mon else 0)
            if i == 0:
                prev[i][k] = (gain - 0.2 * k, None)
                continue
            best = (NEG, None)
            for j in range(max(0, k - 45), k):  # he skipped March 1805 entirely
                if j in prev[i - 1]:
                    sc = prev[i - 1][j][0] - 0.6 * (k - j - 1) + gain
                    if sc > best[0]:
                        best = (sc, j)
            if best[1] is not None:
                prev[i][k] = best
    k = max(prev[-1], key=lambda x: prev[-1][x][0])
    out = []
    for i in range(len(heads) - 1, -1, -1):
        out.append(days[k].isoformat())
        k = prev[i][k][1]
    return out[::-1]


def journal_days():
    """date -> list of entries (who, name, paragraph HTML list), every day of the Journals edition,
    with Sergeant Gass's entries re-dated by gass_dates()."""
    out, gass = {}, []
    for f in sorted(JOURNALS.glob("ch-*.html")):
        soup = BeautifulSoup(f.read_text(encoding="utf-8"), "html.parser")
        for day in soup.select("section.day"):
            ents = []
            for a in day.select("article.entry"):
                paras = [p.decode_contents().strip() for p in a.find_all("p")]
                # Ordway's last entry (23 Sep 1806) in the Journals edition runs on into the printed
                # index of its source book ("INDEX", then ~1,350 lines like "Arlington (Ore.), site, 346.").
                # Stop at that heading: everything after it is the old book's index, not journal text.
                cut = next((i for i, h in enumerate(paras) if plain(h).strip().upper() == "INDEX"), None)
                if cut is not None:
                    paras = paras[:cut]
                e = {"who": a.get("data-who"), "name": norm(a.h3.get_text()) if a.h3 else "",
                     "paras": paras}
                if e["who"] == "gass":
                    gass.append((day["id"][1:], e))
                else:
                    ents.append(e)
            out[day["id"][1:]] = ents
    gass.sort(key=lambda x: x[0])
    # date from the raw OCR heads: the Journals edition rewrote garbled day numbers to fit
    # the (slipped) dates it filed them on (fix_ordinals.py), so its own text can't be trusted
    raw = json.loads(RAW_GASS.read_text(encoding="utf-8"))
    assert len(raw) == len(gass) and all(r["date"] == iso for r, (iso, _) in zip(raw, gass))
    dates = gass_dates([gass_head(r["paras"][0]) for r in raw])
    for i, r in enumerate(raw):  # unreadable day numbers the order alone can't settle
        for key, iso in GASS_PINS.items():
            if key in r["paras"][0]:
                dates[i] = iso
    for (iso, e), t in zip(gass, dates):
        n = datetime.date.fromisoformat(t).day
        fixed = f"{n}{'th' if 10 <= n <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"
        if e["paras"]:
            e["paras"][0] = re.sub(r"^(\W*[A-Za-z]+day[\s,.]+)\S+?(?:\s+st\b)?(?=[.,]?\s)", lambda m: m.group(1) + fixed, e["paras"][0], count=1, flags=re.I)
        out.setdefault(t, []).append(e)
    moved = sum(1 for (iso, _), t in zip(gass, dates) if iso != t)
    print("Gass:", len(gass), "entries,", moved, "re-dated; last", dates[-1])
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


def half(iso):
    d = datetime.date.fromisoformat(iso)
    return (d.year, d.month, d.day > 15)


def range_title(first, last):
    a, b = datetime.date.fromisoformat(first), datetime.date.fromisoformat(last)
    if (a.year, a.month) == (b.year, b.month):
        return f"{a.day}–{b.day} {MONTHS[a.month-1]} {a.year}" if a != b else f"{a.day} {MONTHS[a.month-1]} {a.year}"
    return f"{a.day} {MONTHS[a.month-1]}{' ' + str(a.year) if a.year != b.year else ''} – {b.day} {MONTHS[b.month-1]} {b.year}"


class Writer:
    """One chapter file: IDs, word count, HTML lines."""

    def __init__(self, n):
        self.n, self.c, self.pn, self.words, self.out = n, f"c{n:03d}", 0, 0, []

    def nid(self):
        self.pn += 1
        return f"{self.c}-p{self.pn:04d}"

    def count(self, h):
        self.words += len(plain(h).split())

    def block(self, b, ind):
        if b["kind"] in ("p", "ctr"):
            self.count(b["html"])
            cls = ' class="center"' if b["kind"] == "ctr" else ""
            return f'{ind}<p{cls} id="{self.nid()}">{b["html"]}</p>'
        if b["kind"] == "quote":
            inner = []
            for p in b["paras"]:
                self.count(p)
                inner.append(f'{ind}  <p id="{self.nid()}">{p}</p>')
            return f"{ind}<blockquote>\n" + "\n".join(inner) + f"\n{ind}</blockquote>"
        if b["kind"] == "table":
            rows = []
            for r in b["rows"]:
                for x in r:
                    self.count(x)
                cells = "".join(f'<td{" class=\"num\"" if i else ""}>{x}</td>' for i, x in enumerate(r))
                rows.append(f'{ind}  <tr id="{self.nid()}">{cells}</tr>')
            return f'{ind}<table class="estimate">\n' + "\n".join(rows) + f"\n{ind}</table>"
        raise ValueError(b)


def lighton_segments(ch, dates):
    """{date: [blocks]} for a journey chapter, cut where Lighton names a day."""
    n = ch["n"]
    starts = {}
    for _, phrase, iso in [d for d in dates["days"] if d[0] == n]:
        if phrase is None:
            starts[0] = iso
            continue
        hit = [i for i, b in enumerate(ch["blocks"]) if phrase in plain(b.get("html", "") + " ".join(b.get("paras", [])))]
        if len(hit) != 1:
            raise SystemExit(f"chapter {n}: phrase {phrase!r} found {len(hit)} times")
        starts[hit[0]] = iso
    order = sorted(starts)
    assert [starts[i] for i in order] == sorted(starts[i] for i in order), f"chapter {n}: days out of order"
    return {starts[i0]: ch["blocks"][i0:(order[k + 1] if k + 1 < len(order) else len(ch["blocks"]))] for k, i0 in enumerate(order)}


def main(src):
    chapters = parse_lighton(src)
    assert len(chapters) == 13, len(chapters)
    dates = json.loads((TOOLS / "dates.json").read_text(encoding="utf-8"))
    jdays = journal_days()
    all_dates = sorted(jdays)
    BOOK.mkdir(parents=True, exist_ok=True)
    for f in BOOK.glob("ch-*.html"):
        f.unlink()
    starts = sorted((v, int(k)) for k, v in dates["ranges"].items())
    # Files: (part, title, kind, payload). Journey parts are cut at half months.
    files = []
    for ch in chapters:
        n = ch["n"]
        if str(n) not in dates["ranges"]:
            files.append({"part": n, "lighton": ch, "days": []})
            continue
        lo = dates["ranges"][str(n)]
        nxt = [v for v, k in starts if k == n + 1]
        hi = nxt[0] if nxt else "9999"
        seg = lighton_segments(ch, dates)
        days = [d for d in all_dates if lo <= d < hi]
        assert set(seg) <= set(days), set(seg) - set(days)
        group = []
        for d in days:
            if group and half(d) != half(group[-1]):
                files.append({"part": n, "lighton": ch if not any(f["part"] == n for f in files) else None, "days": group, "seg": seg})
                group = []
            group.append(d)
        files.append({"part": n, "lighton": ch if not any(f["part"] == n for f in files) else None, "days": group, "seg": seg})
    total = len(files)
    toc, parts, book_days = [], [], []
    for i, f in enumerate(files, 1):
        w = Writer(i)
        ch = chapters[f["part"] - 1]
        head = f'<span class="ch-no">Chapter {ROMAN[ch["n"]-1]}{" · " + html.escape(ch["title"]) if f["days"] else ""}</span>'
        if not f["days"]:
            title = ch["title"]
            w.out += [f'<section class="chapter" id="{w.c}">', f'  <h1 id="{w.c}-h">{head} {html.escape(title)}</h1>']
            for b in ch["blocks"]:
                w.out.append(w.block(b, "  "))
        else:
            title = range_title(f["days"][0], f["days"][-1])
            w.out += [f'<section class="chapter month" id="{w.c}">', f'  <h1 id="{w.c}-h">{head if f["lighton"] else ""}{" " if f["lighton"] else ""}{title}</h1>']
            for iso in f["days"]:
                w.out.append(f'  <section class="day" id="d{iso}">')
                h = w.nid()
                w.out.append(f'    <h2 id="{h}">{day_label(iso)}</h2>')
                who = []
                if iso in f["seg"]:
                    who.append("Lighton")
                    w.out.append('    <article class="entry narrative" data-who="lighton">')
                    for b in f["seg"][iso]:
                        w.out.append(w.block(b, "      "))
                    w.out.append("    </article>")
                    if jdays.get(iso):
                        w.out.append(f'    <p class="from-journals" id="{w.nid()}">From the journals</p>')
                for e in jdays.get(iso, []):
                    w.out.append(f'    <article class="entry" data-who="{html.escape(e["who"])}">')
                    w.out.append(f'      <h3 id="{w.nid()}">{html.escape(e["name"])}</h3>')
                    for p in e["paras"]:
                        w.count(p)
                        w.out.append(f'      <p id="{w.nid()}">{p}</p>')
                    w.out.append("    </article>")
                    k = WHO.get(e["who"], e["who"].title())
                    if k not in who:
                        who.append(k)
                w.out.append("  </section>")
                book_days.append({"date": iso, "ch": i, "h": h, "who": who})
        w.out.append("</section>")
        (BOOK / f"ch-{i:03d}.html").write_text(page(title, i, total, "\n".join(w.out)), encoding="utf-8")
        toc.append({"file": f"ch-{i:03d}.html", "title": title, "words": w.words})
        if not parts or parts[-1]["n"] != f["part"]:
            parts.append({"n": f["part"], "title": f"{ROMAN[f['part']-1]}. {ch['title']}", "from": i})
    (TOOLS / "chapters.json").write_text(json.dumps(toc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    route(book_days)
    package(toc, [{"title": p["title"], "from": p["from"]} for p in parts])
    print(sum(c["words"] for c in toc), "words,", total, "pages,", len(book_days), "days")


def route(book_days):
    """journey/route.json: the Journals' camps and pictures, each day pointed at its page here."""
    src = json.loads((JOURNALS / "journey" / "route.json").read_text(encoding="utf-8"))
    r = copy.deepcopy(src)
    by_date = {d["date"]: d for d in book_days}
    days, last = [], None
    for d in src["days"]:
        b = by_date.get(d["date"]) or last
        last = b
        nd = {k: v for k, v in d.items() if k != "entries"}
        nd["ch"], nd["h"] = b["ch"], b["h"]
        days.append(nd)
    r["days"] = days
    films = Path(__file__).with_name("films.json")   # silent film clips of the route (kept by hand; media in films/ and images/films/)
    if films.exists():
        r["pictures"]["films"] = json.loads(films.read_text(encoding="utf-8"))
    r["sites"] = "sites.json"   # "Today" map: sites to visit now (journey/sites.json, kept by hand)
    r["campgrounds"] = "campgrounds.json"   # nearest campground today to each camp (tools/lewis-and-clark/campgrounds.py)
    # Calendar letters: one per writer, in this order (Lighton is W, for William, since L is Lewis).
    r["writers"] = [{"name": "Clark", "initial": "C"}, {"name": "Lewis", "initial": "L"}, {"name": "Ordway", "initial": "O"},
                    {"name": "Gass", "initial": "G"}, {"name": "Lighton", "initial": "W", "full": "William Lighton"},
                    {"name": "Whitehouse", "initial": "Wh"}]
    r["all"] = [{"date": d["date"], "ch": d["ch"], "h": d["h"], "who": by_date[d["date"]]["who"] if d["date"] in by_date else []} for d in days]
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
    "  <p><strong>The journals.</strong> Every day of the journey is here, from 14 May 1804 to 26 September 1806, with all the "
    "entries kept that day: Meriwether Lewis and William Clark as edited by Reuben Gold Thwaites in <cite>Original Journals of the "
    "Lewis and Clark Expedition</cite> (1904–1905), from the transcription by Bob Webster and David Widger; Sergeant John Ordway’s "
    "diary from Milo M. Quaife’s edition (1916); and Sergeant Patrick Gass’s journal from the 1811 text as reprinted in 1904. "
    "Ordway and Gass were read from scans at the Internet Archive, so a few scanning slips may remain; the editors’ footnotes are "
    "left out, and so are most courses, distances and celestial observations. The spelling, punctuation and capitals are the writers’ own. "
    "Gass’s entries are dated from their order in his book and the weekday at the head of each; where the scan garbled his day "
    "number, it is mended to match.</p>\n"
    "  <p><strong>Lighton and the days.</strong> Lighton’s chapters about the journey are cut at the days he names, and each part "
    "goes on the day it tells. The days were matched to his text by Claude, an AI; dates he gives out of order are left as he wrote them. "
    "Use the Text tab to read Lighton alone or one journal at a time.</p>\n"
    "  <p><strong>The journey.</strong> The map follows the camps of the day you are reading. "
    "The camps were placed by Claude (AI) from general historical reference and are approximate; the notes are by Claude and labeled. "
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
    ("c002-p0001", 2, "images/plates/trip-map.jpg", 2000, 1250, "The whole journey: up the Missouri from Camp River Dubois near St. Louis in May 1804, over the Rockies to Fort Clatsop on the Pacific, and home again by September 1806. Route and camps drawn by Claude (AI) from the journals; approximate.",
     "Map by Claude (AI) for this edition, CC BY 4.0. Basemap © OpenStreetMap contributors (ODbL), Protomaps; Natural Earth"),
    ("c003-p0001", 3, "images/plates/king-map-1803.jpg", 1280, 862, "The map the captains took west: Nicholas King’s 1803 map for the War Department, with notes in Lewis’s hand. Between the Mandan villages and the Pacific it is nearly blank, and the dotted line across the middle is marked “Conjectural.”",
     "Nicholas King, 1803, annotated by Meriwether Lewis. Library of Congress, Geography and Map Division. Public domain"),
    ("c003-p0002", 3, "images/plates/jefferson-peale.jpg", 1280, 1527, "Thomas Jefferson, painted by Rembrandt Peale in 1800, the year before he became president and three years before he wrote Lewis’s instructions.",
     "Rembrandt Peale, 1800. White House Historical Association. Public domain"),
    ("c003-p0003", 3, "images/plates/peace-medal-1801.jpg", 850, 930, "A silver peace medal of 1801 with Jefferson’s portrait. Lewis and Clark carried medals like this one to give to the chiefs they met; this one was given to an Osage chief.",
     "Medal 1801, National Museum of American History. Photograph by Daderot, CC0"),
    ("LAST-p0004", 13, "images/plates/st-louis.jpg", 1600, 1136, "St. Louis from the River Below. Lewis was appointed governor of the Louisiana Territory, with its seat at St. Louis, in 1807. George Catlin painted the town in 1832–33.",
     "George Catlin, 1832–33. Smithsonian American Art Museum, gift of Mrs. Joseph Harrison, Jr. Public domain"),
]


def plates_layer(last):
    (BOOK / "layers").mkdir(exist_ok=True)
    lay = {"liber-layer": "0.1", "kind": "plates", "id": "plates", "title": "Pictures",
           "description": "Portraits of the two captains and of Jefferson, a map of the whole journey, a peace medal, and St. Louis, for the chapters before and after the journey. The journey chapters show the pictures for the day being read. The map is AI-made and labeled.",
           "by": "Charles Willson Peale, Rembrandt Peale, George Catlin; map by Claude (AI). Credits under each picture.",
           "ai": True, "licence": "CC-BY-4.0",
           "items": [{"at": at.replace("LAST", f"c{last:03d}"), "ch": last if at.startswith("LAST") else ch, "full": f, "thumb": f, "w": w, "h": h, "caption": cap, "credit": cr} for at, ch, f, w, h, cap, cr in PLATES]}
    (BOOK / "layers" / "plates.json").write_text(json.dumps(lay, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    return [{"id": "plates", "file": "layers/plates.json", "title": "Pictures", "about": "Portraits of the captains and of Jefferson, a map of the whole journey (AI-made, labeled), the 1803 map they carried, a peace medal, and St. Louis.", "ai": True, "on": True}]


def package(toc, parts):
    """Reader, styles, map and journey files from the Journals; book.json, contents page, media manifest."""
    shutil.copy(JOURNALS / "mimetype", BOOK / "mimetype")
    shutil.copy(JOURNALS.parent / "read" / "liber.js", BOOK / "liber.js")   # the one source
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
        "layers": plates_layer(len(toc)) + [l for l in keep.get("layers", []) if l["id"] != "plates"],
        "extras": [],
        "chapters": [{"file": c["file"], "title": c["title"], "words": c["words"]} for c in toc],
        "parts": parts,
        "tabs": True,
        "layout": "facing",
    }
    for k in ("sale", "features"):
        if k in keep:
            m[k] = keep[k]
    bj.write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    items = []
    for k, pt in enumerate(parts):
        end = parts[k + 1]["from"] - 1 if k + 1 < len(parts) else len(toc)
        cs = toc[pt["from"] - 1:end]
        if len(cs) == 1 and cs[0]["title"] in pt["title"]:
            items.append(f'    <li><a href="{cs[0]["file"]}"><span class="toc-title">{html.escape(pt["title"])}</span></a></li>')
        else:
            sub = "\n".join(f'      <li><a href="{c["file"]}"><span class="toc-title">{html.escape(c["title"])}</span></a></li>' for c in cs)
            items.append(f'    <li><a href="{cs[0]["file"]}"><span class="toc-title">{html.escape(pt["title"])}</span></a>\n     <ol>\n{sub}\n     </ol></li>')
    items = "\n".join(items)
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
  <p class="book-meta">With every day of the journals of Lewis, Clark, Sergeant Ordway and Sergeant Gass · first published 1901</p>
  <p><a class="start" href="ch-001.html">Start reading</a></p>
  <p>Lighton tells the whole story in thirteen short chapters. From the start of the journey, every day has its own place: the men’s own journal entries for the day, and Lighton’s story wherever he reaches it. The tabs at the bottom of each page let you read Lighton alone or one journal at a time, follow the camps on the map, see the pictures for the day, or jump to a date on the calendar.</p>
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
