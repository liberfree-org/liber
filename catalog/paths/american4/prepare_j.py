#!/usr/bin/env python3
"""Normalize the Project Gutenberg files of the American shelf, batch j, before tools/bulk/pg_convert.py.

Usage: python3 -I catalog/paths/american4/prepare_j.py <folder of PG files, named <number>.html> <out folder> [slug ...]

Every book comes out as <h2> chapters and <h3> inner headings. Headings, pictures, captions, contents,
page numbers, transcriber's notes and publishers' matter are touched; the author's words are not. MIT licence.
"""
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag, Comment

SMALL = {"a", "an", "and", "the", "of", "in", "on", "to", "by", "for", "at", "or", "with", "from", "as", "but"}
# A straight apostrophe that opens a clipped word, which the converter would take for an opening quote.
APOSTROPHE = re.compile(r"(?<=[\s—\"(-])'(?=(n|n'|em|im|er|ud|ll|til|most|long|bout|a'|way|round|fore|cept|spect|stead|nough|nother|cause|s|d|uns|lowed|low|tain|cellos?|cellist|ar|fraid|cross|bus|till|twant|stid|specially)(?![A-Za-z]))")


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


def curl(s):
    s = re.sub(r"(^|[\s(\[—-])'", "\\1‘", s).replace("'", "’")
    return re.sub(r'(^|[\s(\[—])"', "\\1“", s).replace('"', "”")


def title(s):
    s = curl(norm(s).strip(" .:,"))
    if any(c.islower() for c in s):
        return s
    words = s.lower().split()
    out = []
    for i, w in enumerate(words):
        core = w.strip("“”‘’().,:;!?—")
        if re.fullmatch(r"[ivxl]+", core) and (core != "i" or len(words) == 1):
            w = w.upper()
        elif not (0 < i < len(words) - 1 and core in SMALL and not words[i - 1].endswith((".", ":", ";", "—", "!", "?"))):
            w = re.sub(r"(^[“‘’(]*|[-—][“‘]?)([^\W\d_])", lambda m: m.group(1) + m.group(2).upper(), w)
        out.append(w)
    return " ".join(out)


def text(el):
    return norm(el.get_text(" ")) if isinstance(el, Tag) else norm(str(el))


def tag(html):
    return BeautifulSoup(html, "html.parser").find()


def load(path):
    soup = BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser")
    for c in soup.find_all(string=lambda s: isinstance(s, Comment)):
        c.extract()
    for el in soup.select(".pg-boilerplate, #pg-header, #pg-footer, .pagenum, .tnote, div.figcenter, div.fig, figure, "
                          "div.caption, p.caption, script, style"):
        el.extract()
    for el in soup.find_all("img"):
        el.extract()
    # A <div> that holds its words itself (a subtitle, a signature) is one paragraph, not loose pieces.
    for d in soup.find_all("div"):
        if "pre" not in (d.get("class") or []) and text(d) and not d.find(["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "pre", "table", "blockquote", "hr", "ul"]):
            d.name = "p"
    for p in soup.find_all("p"):
        while p.contents:
            c = p.contents[-1]
            if (isinstance(c, NavigableString) and not c.strip()) or getattr(c, "name", None) == "br":
                c.extract()
            else:
                break
    return soup


def flat(el):
    for c in list(el.children):
        if isinstance(c, NavigableString):
            if c.strip():
                p = tag("<p></p>")
                p.string = norm(str(c))
                yield p
            continue
        cls = set(c.get("class") or [])
        if c.name in ("div", "section") and not ({"poem", "stanza", "poetry", "poetry-container", "blockquoter9", "lgc",
                                                   "footnote", "footnotes"} & cls):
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

    def sub(self, t):
        self.add(f"<h3>{t}</h3>")

    def el(self, el):
        t = text(el)
        if el.name == "hr" or re.fullmatch(r"(\* ?){3,}", t):
            self.add("<hr>")
        elif t and not re.fullmatch(r"(THE END|The End|FINIS)\.?", t):
            for a in el.find_all("a"):
                if not text(a):
                    a.extract()
            self.add(el)

    def html(self):
        return ("<!doctype html><html><head><meta charset=\"utf-8\"></head><body>\n"
                + "\n".join(f"<h2>{t}</h2>\n" + "\n".join(b) for t, b in self.units) + "\n</body></html>\n")


ROMAN = r"[IVXL]+"


def youth(soup, o):
    stories = {"Coming, Aphrodite!": None, "The Diamond Mine": None, "A Gold Slipper": None, "Scandal": None,
               "Paul's Case": "Paul’s Case", "A Wagner Matinee": "A Wagner Matinée",
               "The Sculptor's Funeral": "The Sculptor’s Funeral", '"A Death in the Desert"': "“A Death in the Desert”"}
    mode = None
    for el in flat(soup.body):
        t = text(el)
        flatt = re.sub(r'"\s*(.*?)\s*"', r'"\1"', re.sub(r"\s+([,.!])", r"\1", t))
        if el.name == "p" and t == "1920":
            o.ch("Epigraph")
            mode = "front"
        elif el.name == "h2" and t == "CONTENTS":
            mode = "contents"
        elif mode == "contents" and el.name == "p":
            mode = "front"
            o.el(el)
        elif el.name == "p" and flatt in stories and mode != "contents":
            o.ch(stories[flatt] or flatt)
            mode = "story"
        elif mode == "story" and re.fullmatch(r"h[1-6]", el.name) and re.fullmatch(ROMAN, t):
            o.sub(t)
        elif mode in ("front", "story"):
            o.el(el)
    assert len(o.units) == 9, [u[0] for u in o.units]


def glimpses(soup, o):
    part = None
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and re.fullmatch(r"PART " + ROMAN, t):
            part = "Part " + t[5:]
        elif el.name == "h3" and re.fullmatch(ROMAN + r"\.", t):
            o.ch("Chapter " + t[:-1])
            if part:
                o.sub(part)
                part = None
        elif o.units:
            o.el(el)
    assert len(o.units) == 30, len(o.units)


def numbered(soup, o, pattern, n):
    for el in flat(soup.body):
        t = text(el)
        m = re.fullmatch(pattern, t) if el.name == "h2" else None
        if m:
            o.ch("Chapter " + m.group(1))
        elif o.units and el.name != "pre":
            o.el(el)
    assert len(o.units) == n, len(o.units)


def jennie(soup, o):
    numbered(soup, o, r"CHAPTER ([IVXL]+)", 62)
    # One sentence is broken in two in the file (chapter XXIII).
    body = o.units[22][1]
    i = next(k for k, p in enumerate(body) if re.search(r"Jennie\?” said\s*</p>$", p))
    assert re.sub(r"<p[^>]*>", "", body[i + 1]).lstrip().startswith("Lester, looking")
    body[i:i + 2] = [body[i].rsplit("</p>", 1)[0].rstrip() + " " + re.sub(r"^\s*<p[^>]*>", "", body[i + 1])]


def luck(soup, o):
    names = {"MUCK-A-MUCK": "Muck-a-Muck", "THE IDYL OF BED GULCH": "The Idyl of Red Gulch",
             "MARY McGILLUP": "Mary McGillup", "“LA FEMME”": "“La Femme”", "N N.": "N N",
             "GUY HEAVYSTONE; OR, “ENTIRE”": "Guy Heavystone; or, “Entire”"}
    # Text set off as preformatted: half titles of the volume's sections, verse, quotations.
    section = None
    for el in soup.select("div.pre"):
        t = norm(el.get_text(" "))
        if t.startswith("THE LUCK OF ROARING CAMP, AND"):
            el.extract()
        elif t in ("CONDENSED NOVELS", "EARLIER SKETCHES", "SPANISH AND AMERICAN LEGENDS"):
            el.name = "h4"
        elif re.match(r"“(O Arrah|Lord Lovel|He carries|I’m proud|‘I’m proud)", t.replace("\n", " ")):
            raw = el.decode_contents().strip()
            if "proud to live" in t:
                raw = norm(raw).replace("Lord, ", "Lord,\n")
            el.name = "p"
            el.clear()
            el.append(BeautifulSoup("<br>".join(x.strip() for x in raw.split("\n") if x.strip()), "html.parser"))
        else:
            el.name = "p"
            raw = norm(el.decode_contents())
            el.clear()
            el.append(BeautifulSoup(raw, "html.parser"))
        el.attrs = {}
    started = note = False
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and t == "GENERAL INTRODUCTION":
            started = True
        if not started:
            continue
        if el.name == "h4":
            section = title(t)
        elif el.name == "p" and t.startswith("[Pagenote:"):    # the editor's note on the two forms of M'liss
            note = True
        elif note:
            note = not t.endswith("EDITOR.]")
        elif el.name == "h2" or (el.name == "h3" and t == "LOTHAW"):
            o.ch(names.get(t) or title(t))
            if section:
                o.sub(section)
                section = None
        elif el.name == "h3":
            o.sub(title(t).replace(" And Last", " and Last"))
        elif el.name != "pre":
            o.el(el)


def showboat(soup, o):
    for s in soup.select("span.it"):
        s.name = "i"
        s.attrs = {}
    for s in soup.select("span.lead-in, span.dropcap"):
        s.unwrap()
    soup.body.smooth()

    def line(p):
        raw = p.get_text().replace("\xa0", " ")
        lead = len(raw) - len(raw.lstrip(" "))
        return lead, p.decode_contents().strip()

    def poem(el):
        stanzas = el.select("div.stanza-outer") or [el]
        out = ""
        for st in stanzas:
            rows = ""
            for p in st.find_all("p"):
                if not text(p) or text(p) == "[Lyrics]":
                    continue
                lead, inner = line(p)
                rows += f'<p class="i{min(8, lead // 2 * 2)}">{inner}</p>' if lead >= 2 else f"<p>{inner}</p>"
            if rows:
                out += f'<div class="stanza">{rows}</div>'
        return tag(f'<div class="poem">{out}</div>')

    mode = None
    for el in flat(soup.body):
        t, cls = text(el), set(el.get("class") or [])
        if el.name == "div" and "lgc" in cls and t.startswith("To Winthrop"):
            o.ch("Dedication")
            o.el(tag("<p>" + "<br>".join(norm(p.decode_contents()) for p in el.find_all("p")) + "</p>"))
        elif el.name == "p" and t == "INTRODUCTION":
            o.ch("Introduction")
            mode = "front"
        elif el.name == "h1" and re.fullmatch(ROMAN, t):
            o.ch("Chapter " + t)
            mode = "story"
        elif mode == "story" and t == "THE END":
            break
        elif mode:
            if mode == "front" and t == "SHOW BOAT":
                continue
            if "blockquoter9" in cls:
                ps = "".join(f"<p>{p.decode_contents().strip()}</p>" for p in el.find_all("p") if text(p))
                o.add(f"<blockquote>{ps}</blockquote>")
            elif {"poetry-container", "lgc"} & cls:
                o.add(poem(el))
            else:
                assert el.name != "div" or not t, (el.name, cls, t[:80])
                o.el(el)
    assert len(o.units) == 21, len(o.units)


def trail(soup, o):
    started = False
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h3" and t == "To F. S.":
            o.ch("Dedication")
            o.add("<p>To F. S.</p>")
        elif el.name == "h2" and re.fullmatch(ROMAN, t):
            o.ch("Chapter " + t)
            started = True
        elif started and el.name == "pre":
            raw = el.decode_contents()
            for block in re.split(r"\n[ \t\r]*\n", raw):
                if norm(block):
                    o.el(tag(f"<p>{norm(block)}</p>"))
        elif started:
            o.el(el)
    assert len(o.units) == 36, len(o.units)


def barbara(soup, o):
    mode, number = None, False
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h1" and t == "ACKNOWLEDGMENT":
            o.ch("Acknowledgment")
            mode = "front"
        elif el.name == "h2" and t == "CONTENTS":
            mode = None
        elif el.name == "h2" and re.fullmatch(r"CHAPTER " + ROMAN + r"\.", t):
            number, mode = True, "story"
        elif number and el.name == "h5":
            o.ch(re.sub(r"\.”$", "”", title(t)))
            number = False
        elif mode:
            if t.startswith("[Illustration") or t.startswith("End of Project") or (el.name == "h5" and t == "THE END."):
                continue
            if el.name == "h5":
                el.name = "p"
            o.el(el)
    assert len(o.units) == 39, len(o.units)


def wooing(soup, o):
    note = soup.select_one("div.footnote")
    assert text(note) == "[A] A fact."
    for d in soup.select("div.footnotes, div.footnote"):
        d.extract()
    for h in soup.find_all("h3"):
        assert text(h) == "FOOTNOTE:", text(h)
        h.extract()
    for a in soup.select("a.fnanchor"):
        a.replace_with(" [A fact.]")
    for v in soup.select("div.verse"):
        v.name = "p"
        indented = v.find("span", style=re.compile("margin-left"))
        v.attrs = {"class": "i2"} if indented else {}
    for d in soup.select("div.poetry"):
        d["class"] = ["poem"]
    for d in soup.select("div.poetry-container"):
        d.unwrap()
    soup.body.smooth()
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and t == "INTRODUCTION.":
            o.ch("Introduction")
            continue
        m = re.fullmatch(r"CHAPTER ([IVXL]+)\.(?: (.+))?", t) if el.name == "h2" else None
        if m:
            o.ch(title(m.group(2)) if m.group(2) else "Chapter " + m.group(1))
        elif o.units and el.name == "hr":
            if "tb" in (el.get("class") or []):
                o.add("<hr>")
        elif o.units and el.name != "h2":
            if o.units[-1][0] == "Introduction" and re.fullmatch(r"\[\d+\]", t):
                continue
            if "LONDON: PRINTED BY" in t:
                break
            o.el(el)
    assert len(o.units) == 43, len(o.units)


BOOKS = {
    "youth-and-the-bright-medusa": (13555, youth), "the-glimpses-of-the-moon": (1263, glimpses),
    "jennie-gerhardt": (28988, jennie), "the-luck-of-roaring-camp": (6373, luck), "show-boat": (67123, showboat),
    "the-trail-of-the-lonesome-pine": (5122, trail), "the-winning-of-barbara-worth": (6997, barbara),
    "the-ministers-wooing": (47958, wooing),
}


def main():
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for slug in sys.argv[3:] or BOOKS:
        pg, fn = BOOKS[slug]
        o = Out()
        fn(load(src / f"{pg}.html"), o)
        html = APOSTROPHE.sub("’", o.html())
        (out / f"{slug}.html").write_text(html, encoding="utf-8")
        print(slug, len(o.units))


if __name__ == "__main__":
    main()
