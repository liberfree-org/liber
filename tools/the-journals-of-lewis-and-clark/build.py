"""Build The Journals of Lewis and Clark (Liber edition) from Project Gutenberg eBook 8419.

FIRST BUILD ONLY for the chapter text: once the book's paragraph IDs are locked
(catalog/ids/<slug>.ids.json), edit the HTML by hand instead of re-running the text part.

  python3 tools/the-journals-of-lewis-and-clark/build.py pg8419.txt

Writes one chapter per half month (ch-001 = 14-15 May 1804 ... last = 16-26 September 1806).
Each day is a <section class="day" id="dYYYY-MM-DD">; each journal-keeper's entry an
<article class="entry"> with an <h3> naming the writer. Spelling is the writers' own.
"""
import datetime, html, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BOOK = ROOT / "books" / "the-journals-of-lewis-and-clark"
TITLE = "The Journals of Lewis and Clark"
MONTHS = "January February March April May June July August September October November December".split()
FULL = {"Clark": "William Clark", "Lewis": "Meriwether Lewis", "Ordway": "John Ordway",
        "Whitehouse": "Joseph Whitehouse", "Gass": "Patrick Gass", "Lewis and Clark": "Lewis and Clark",
        "Clark and Whitehouse": "Clark and Whitehouse"}
HEAD = re.compile(r"^\[([A-Za-z ]+), ([A-Z][a-z]+) (\d{1,2})(?:st|nd|rd|th)?, (18\d\d)\]\s*$")


def parse(text):
    body = text.split("*** START OF", 1)[1].split("\n", 1)[1].split("*** END OF", 1)[0]
    lines = body.replace("\r", "").split("\n")
    entries, cur = [], None
    for ln in lines:
        m = HEAD.match(ln.strip())
        if m:
            who, mon, day, yr = m.groups()
            cur = {"who": who.strip(), "date": datetime.date(int(yr), MONTHS.index(mon) + 1, int(day)), "lines": []}
            entries.append(cur)
        elif cur is not None:
            cur["lines"].append(ln.rstrip())
    for e in entries:
        paras, buf = [], []
        for ln in e["lines"] + [""]:
            if ln.strip():
                buf.append(ln.strip())
            elif buf:
                paras.append(" ".join(buf)); buf = []
        e["paras"] = [p for p in paras if not re.fullmatch(r"[-*_ ]+", p)]
        del e["lines"]
    # 3 Jul - 12 Aug 1806 the captains split up; the source prints Clark's route after Lewis's.
    # A stable sort by date puts both voices on the same day.
    return sorted([e for e in entries if e["paras"]], key=lambda e: e["date"])


def page(title, n, total, body):
    prev = f'<link rel="prev" href="ch-{n-1:03d}.html">' if n > 1 else '<link rel="prev" href="index.html">'
    nxt = f'<link rel="next" href="ch-{n+1:03d}.html">' if n < total else ""
    pa = f'<a href="ch-{n-1:03d}.html" rel="prev">‹ Previous</a>' if n > 1 else '<a href="index.html" rel="prev">‹ Previous</a>'
    na = f'<a href="ch-{n+1:03d}.html" rel="next">Next ›</a>' if n < total else "<span></span>"
    return f"""<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · {TITLE}</title>
<link rel="stylesheet" href="style.css">
{prev}
{nxt}
<script src="liber.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Chapters">{pa}<a href="index.html">Contents</a>{na}</nav>
<main>
{body}
</main>
<nav class="chapter-nav bottom" aria-label="Chapters">{pa}<a href="index.html">Contents</a>{na}</nav>
</body>
</html>
"""


VOICES = {"ordway": "Ordway", "gass": "Gass"}  # voices/<file>.json from voices.py


def main(src):
    entries = parse(Path(src).read_text(encoding="utf-8"))
    # Sergeants' diaries go after the captains' entries for the same day.
    for f, who in VOICES.items():
        p = Path(__file__).resolve().parent / "voices" / f"{f}.json"
        if p.exists():
            for v in json.loads(p.read_text(encoding="utf-8")):
                entries.append({"who": who, "date": datetime.date.fromisoformat(v["date"]), "paras": v["paras"]})
    order = {"Clark": 0, "Lewis": 0, "Lewis and Clark": 0, "Clark and Whitehouse": 0, "Ordway": 1, "Gass": 2}
    entries.sort(key=lambda e: (e["date"], order.get(e["who"], 3)))
    months = []
    for e in entries:
        key = (e["date"].year, e["date"].month, e["date"].day > 15)  # half a month per chapter keeps pages fast on phones
        if not months or months[-1]["key"] != key:
            months.append({"key": key, "days": []})
        days = months[-1]["days"]
        if not days or days[-1]["date"] != e["date"]:
            days.append({"date": e["date"], "entries": []})
        days[-1]["entries"].append(e)
    total = len(months)
    index_days = []
    chapters = []
    for n, mo in enumerate(months, 1):
        c = f"c{n:03d}"
        y, m, late = mo["key"]
        first, last = mo["days"][0]["date"].day, mo["days"][-1]["date"].day
        title = f"{first}–{last} {MONTHS[m-1]} {y}" if first != last else f"{first} {MONTHS[m-1]} {y}"
        out = [f'<section class="chapter month" id="{c}">',
               f'  <h1 id="{c}-h">{title}</h1>']
        pn = 0
        words = 0
        for d in mo["days"]:
            iso = d["date"].isoformat()
            day_label = f'{d["date"].strftime("%A")}, {d["date"].day} {MONTHS[m-1]} {y}'
            out.append(f'  <section class="day" id="d{iso}">')
            pn += 1
            out.append(f'    <h2 id="{c}-p{pn:04d}">{day_label}</h2>')
            rec = {"date": iso, "ch": n, "h": f"{c}-p{pn:04d}", "entries": []}
            for e in d["entries"]:
                pn += 1
                who = FULL.get(e["who"], e["who"])
                ids = []
                out.append(f'    <article class="entry" data-who="{html.escape(e["who"].lower().replace(" ", "-"))}">')
                out.append(f'      <h3 id="{c}-p{pn:04d}">{html.escape(who)}</h3>')
                for p in e["paras"]:
                    pn += 1
                    ids.append(f"{c}-p{pn:04d}")
                    words += len(p.split())
                    out.append(f'      <p id="{c}-p{pn:04d}">{html.escape(p, quote=False)}</p>')
                out.append("    </article>")
                rec["entries"].append({"who": e["who"], "first": ids[0], "last": ids[-1],
                                       "words": sum(len(p.split()) for p in e["paras"])})
            out.append("  </section>")
            index_days.append(rec)
        out.append("</section>")
        (BOOK / f"ch-{n:03d}.html").write_text(page(title, n, total, "\n".join(out)), encoding="utf-8")
        chapters.append({"file": f"ch-{n:03d}.html", "title": title, "words": words})
    (ROOT / "tools/the-journals-of-lewis-and-clark/days.json").write_text(json.dumps(index_days, indent=1), encoding="utf-8")
    (ROOT / "tools/the-journals-of-lewis-and-clark/chapters.json").write_text(json.dumps(chapters, indent=1), encoding="utf-8")
    print(len(entries), "entries", len(index_days), "days", total, "months")


if __name__ == "__main__":
    main(sys.argv[1])
