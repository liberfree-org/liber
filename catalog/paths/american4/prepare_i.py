#!/usr/bin/env python3
"""Normalize the Project Gutenberg files of the American shelf 4, batch i, before tools/bulk/pg_convert.py.

Usage: python3 -I catalog/paths/american4/prepare_i.py <folder of PG files, named <number>.html> <out folder> [slug ...]

Every book comes out as <h2> chapters and <h3> inner headings. Headings, pictures, captions, contents,
producers' notes and publishers' matter are touched; the author's words are not. MIT licence.
"""
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag, Comment

SMALL = {"a", "an", "and", "the", "of", "in", "on", "to", "by", "for", "at", "or", "with", "from", "as", "but"}


# A straight apostrophe that opens a clipped word, which the converter would take for an opening quote.
APOSTROPHE = re.compile(r"""(?<=[\s—“"(-])'(?=(?:m|re|s|ll|n|a'|cause|Cause|most|round|fore|nother|way|lasses|cept|pears|tend|xpect|Change|bus|fraid|Fraid|leven|side|course|Course|specially|Specially|Melia|rithmetic|ostler|Tisn)(?![A-Za-z]))""")


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


def text(el):
    return norm(el.get_text(" ")) if isinstance(el, Tag) else norm(str(el))


def title(s):
    words = norm(s).strip(" .:,").replace("'", "’").lower().split()
    out = []
    for i, w in enumerate(words):
        core = w.strip("“”‘’().,:;!?—")
        if not (0 < i < len(words) - 1 and core in SMALL and not words[i - 1].endswith((".", ":", "—", "!", "?"))
                and not words[i - 1] == "or,") or (i and words[i - 1].endswith((".", ":")) and core == "the"):
            w = re.sub(r"(^[“‘’(]*|[-—])([^\W\d_])", lambda m: m.group(1) + m.group(2).upper(), w)
        if words[max(i - 1, 0)].endswith(("mr.", "dr.", "mrs.")) and core in SMALL:
            w = w.lower()
        out.append(w)
    return " ".join(out).replace("-Of-", "-of-")


def roman(n):
    out = ""
    for v, r in ((10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")):
        while n >= v:
            out, n = out + r, n - v
    return out


def load(path):
    soup = BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser")
    for c in soup.find_all(string=lambda s: isinstance(s, Comment)):
        c.extract()
    for el in soup.select(".pg-boilerplate, #pg-header, #pg-footer, div.figcenter, figure, p.caption, .pagenum, script, style, img"):
        el.extract()
    return soup


def flat(el):
    for c in list(el.children):
        if isinstance(c, NavigableString):
            if c.strip():
                print(f"   loose text skipped: {norm(str(c))[:80]!r}", file=sys.stderr)
            continue
        cls = c.get("class") or []
        if c.name in ("div", "section") and "blockquot" not in cls:
            yield from flat(c)
        else:
            yield c


class Out:
    def __init__(self):
        self.units = []

    def ch(self, t):
        self.units.append((t, []))

    def add(self, html):
        self.units[-1][1].append(str(html))

    def el(self, el):
        if el.name in ("hr", "pre") and not (el.name == "hr" or text(el)):
            return
        if el.name in ("p", "blockquote", "div", "pre") and not text(el):
            return
        if re.fullmatch(r"(THE END|FINIS)\.?", text(el), re.I):
            return
        if el.name == "div" and "blockquot" in (el.get("class") or []):
            el.name = "blockquote"
            el.attrs = {}
        self.add(el)

    def html(self):
        return ('<!doctype html><html><head><meta charset="utf-8"></head><body>\n'
                + "\n".join(f"<h2>{t}</h2>\n" + "\n".join(b) for t, b in self.units) + "\n</body></html>\n")


def lines_p(lines):
    return "<p>" + "<br>\n".join(lines) + "</p>"


def rootabaga(soup, o):
    groups, started = [], False
    for el in flat(soup.body):
        t = text(el)
        if not started:
            if t == "SPINK AND SKABOOTCH":
                o.ch("Dedication")
                o.add(lines_p(["To", "Spink and Skabootch"]))
            # The group pages follow the list of full-page pictures; each comes before its first story.
            if el.name == "p" and t.startswith("1. Three Stories") and soup.body.find(string=re.compile("FULL-PAGE")) and el.find_previous("table", attrs={"data-summary": "Illustrations"}):
                started = True
            else:
                continue
        if el.name == "h2":
            o.ch(t)
            for g in groups:
                o.add(g)
            groups = []
        elif el.name == "p" and re.match(r"[1-8]\. ", t):
            groups.append(f"<p>{t}</p>")
        elif el.name == "table" and el.get("data-summary") == "Contents":
            stanza = []
            for tr in el.find_all("tr") + [None]:
                cells = [text(td) for td in tr.find_all("td")] if tr else []
                if not any(cells):
                    if stanza:
                        groups.append(lines_p(stanza))
                    stanza = []
                    continue
                if cells[0]:
                    stanza.append(f"<i>{cells[0].rstrip(' :')}</i>:")
                stanza += [c for c in cells[1:] if c]
        elif el.name == "table":      # the two songs
            o.add(lines_p([p.decode_contents().strip() for p in el.find_all("p")]))
        elif el.name != "pre" and not groups or el.name == "p":
            if groups and t:
                raise SystemExit(f"text between a group page and its story: {t[:80]}")
            o.el(el)


def jack(soup, o):
    pres = soup.body.find_all("pre")
    o.ch("Dedication")
    front = [p for p in pres if "ELLSWORTH DEVENS" in p.get_text() or "came tumbling after" in p.get_text()]
    assert len(front) == 2
    for p in front:
        o.add(p)
    started = False
    for el in flat(soup.body):
        t = text(el)
        m = re.match(r"Chapter [IVXL]+\.\s*(.+)", t)
        if el.name == "h2" and m:
            o.ch(m.group(1).strip(" .").replace('"', "“").replace("'", "’"))
            started = True
        elif started:
            o.el(el)


def lilacs(soup, o):
    started = number = False
    for el in flat(soup.body):
        t = text(el)
        if t.startswith("TO EMMA"):
            o.ch("Dedication")
            o.add(lines_p([norm(x) for x in el.get_text().split("\n") if norm(x)]))
        elif el.name == "h3" and re.fullmatch(r"CHAPTER [IVXL]+", t):
            number = started = True
        elif el.name == "h3" and number:
            o.ch(title(t))
            number = False
        elif started:
            if "footnote" in (el.get("class") or []):
                o.add("<p>[* " + norm(el.decode_contents()).removeprefix("(1)").strip() + "]</p>")
            else:
                o.el(el)


def toby(soup, o):
    started = False
    for el in flat(soup.body):
        m = re.match(r"[IVXL]+\.\s+(.+)", text(el))
        if el.name == "h2" and m:
            o.ch(title(m.group(1).replace("MR STUBBS", "MR. STUBBS")))
            started = True
        elif started:
            o.el(el)


def israel(soup, o):
    started = front = False
    for el in flat(soup.body):
        t = text(el)
        m = re.match(r"CHAPTER [IVXL]+\.\s*(.+)", t)
        if t == "DEDICATION":
            o.ch("Dedication")
            front = True
        elif t == "CONTENTS":
            front = False
        elif el.name == "h2" and m:
            o.ch(title(m.group(1)))
            started, front = True, False
        elif front:
            if el.name == "h3":
                o.add(f"<p>{t}</p>")
            else:
                o.el(el)
        elif started:
            if "footnote" in (el.get("class") or []):
                for a in el.find_all("a"):
                    a.extract()
                note = re.sub(r"^\[1\]\s*", "", norm(el.decode_contents()).replace("<sup></sup>", ""))
                o.add(f"<p>[* {note.strip()}]</p>")
            elif el.name == "h3" and "THE END" in t:
                pass
            elif el.name == "h3":
                o.add(f"<p>{el.decode_contents().strip()}</p>")
            else:
                for sup in el.find_all("sup"):
                    (sup.find_parent("a") or sup).replace_with("*")
                o.el(el)


def pierre(soup, o):
    started = front = False
    for el in flat(soup.body):
        t = text(el)
        m = re.match(r"BOOK [IVXL]+\.\s*(.+)", t)
        if t.startswith("TO Greylock"):
            o.ch("Dedication")
            o.add(el)
            front = True
        elif t == "TABLE OF CONTENTS.":
            front = False
        elif el.name == "h2" and m:
            o.ch(title(m.group(1)))
            started = True
        elif el.name == "h4" and started:
            o.add(f"<h3>{t.rstrip('.')}</h3>")
        elif started or front:
            if el.name == "table":       # verse quotations set as tables
                lines = [norm(td.get_text()) for td in el.find_all("td")]
                o.add(lines_p(lines))
            else:
                o.el(el)


def mosses(soup, o):
    names = {norm(a.get_text()).upper(): norm(a.get_text()) for a in soup.select("table a")}
    started = False
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and t in names:
            o.ch(names[t])
            started = True
        elif started:
            if el.name == "h3":
                o.add(f"<h3>{title(t)}</h3>")
            elif el.name == "h4":
                o.add(f"<p><i>{t}</i></p>")
            else:
                o.el(el)
    assert len(o.units) == len(names) == 26, (len(o.units), len(names))


def spoils(soup, o):
    started = False
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and re.fullmatch(r"[IVXL]+", t):
            o.ch("Chapter " + t)
            started = True
        elif el.name == "h2" and t.startswith("Henry James"):
            break
        elif started:
            o.el(el)


def alexander(soup, o):
    started = False
    for el in flat(soup.body):
        t = text(el)
        m = re.fullmatch(r"CHAPTER ([IVXL]+)", t)
        if el.name == "h2" and (m or t == "EPILOGUE"):
            o.ch("Chapter " + m.group(1) if m else "Epilogue")
            started = True
        elif el.name == "h2" and t.startswith("THE BARREL ORGAN"):
            break      # Alfred Noyes's poem, added by the file's producer
        elif started and not t.startswith("[See “The Barrel Organ"):
            o.el(el)


BOOKS = {
    "rootabaga-stories": (27085, rootabaga),
    "jack-and-jill": (2786, jack),
    "under-the-lilacs": (3795, lilacs),
    "toby-tyler": (7478, toby),
    "israel-potter": (15422, israel),
    "pierre": (34970, pierre),
    "mosses-from-an-old-manse": (512, mosses),
    "the-spoils-of-poynton": (33325, spoils),
    "alexanders-bridge": (94, alexander),
}


# Slips certain from the sense; straight apostrophes as the file has them.
SLIPS = {
    "under-the-lilacs": [("following poem: (1)", "following poem: *"), ("I 'in surprised", "I ’m surprised")],
    "toby-tyler": [("'earlier", "earlier")],
}


def main(src, out, *slugs):
    src, out = Path(src), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for slug in slugs or BOOKS:
        n, fn = BOOKS[slug]
        o = Out()
        fn(load(src / f"{n}.html"), o)
        page = APOSTROPHE.sub("’", o.html())
        for old, new in SLIPS.get(slug, []):
            assert page.count(old) == 1, (slug, old, page.count(old))
            page = page.replace(old, new)
        if slug == "mosses-from-an-old-manse":
            page, hits = re.subn(r"_([^_<>]{2,80})_", r"<i>\1</i>", page)
        if slug == "rootabaga-stories":
            page = page.replace("--", "—")
        (out / f"{slug}.html").write_text(page, encoding="utf-8")
        print(f"== {slug}: {len(o.units)}: " + " | ".join(u[0] for u in o.units))


if __name__ == "__main__":
    main(*sys.argv[1:])
