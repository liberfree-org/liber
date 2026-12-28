#!/usr/bin/env python3
"""Normalize the Project Gutenberg files of the American shelf, batch h, before tools/bulk/pg_convert.py.

Usage: python3 -I catalog/paths/american4/prepare_h.py <folder of PG files, named <number>.html> <out folder> [slug ...]

Every book comes out as <h2> chapters and <h3> inner headings. Contents lists, pictures, captions, page numbers,
title pages, transcriber's notes and publishers' matter are left out; the author's words are not. MIT licence.
"""
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag, Comment

SMALL = {"a", "an", "and", "the", "of", "in", "on", "to", "by", "for", "at", "or", "with", "from", "as", "but", "into"}
# A straight apostrophe that opens a clipped word, which the converter would take for an opening quote.
APOSTROPHE = re.compile(r"(?<=[\s—\"“(-])'(?=(?:tis|twas|twere|twill|twould|em|un|cos|cause|ee|n|im|er|e)(?![A-Za-z]))", re.I)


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
        elif core == "o’" or not (0 < i < len(words) - 1 and core in SMALL and not words[i - 1].endswith((".", ":", "—", "!", "?"))):
            if core != "o’":
                w = re.sub(r"(^[“‘’(]*|[-—])([^\W\d_])", lambda m: m.group(1) + m.group(2).upper(), w)
        out.append(w)
    return " ".join(out)


def text(el):
    return norm(el.get_text(" ")) if isinstance(el, Tag) else norm(str(el))


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;")


def load(path):
    soup = BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser")
    for c in soup.find_all(string=lambda s: isinstance(s, Comment)):
        c.extract()
    for el in soup.select(".pg-boilerplate, #pg-header, #pg-footer, script, style, .pagenum"):
        el.extract()
    return soup


def nopictures(soup):
    for el in soup.select("div.figcenter, div.figleft, div.figright, div.figleft1, img"):
        el.extract()


def flat(el):
    for c in list(el.children):
        if isinstance(c, NavigableString):
            if c.strip():
                p = BeautifulSoup("<p></p>", "html.parser").p
                p.string = str(c)
                yield p
            continue
        cls = c.get("class") or []
        if c.name in ("div", "section") and not ({"poem", "stanza", "footnote"} & set(cls)):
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
        if el.name == "br":
            return
        if el.name == "p":
            while el.contents and (getattr(el.contents[-1], "name", None) == "br" or
                                   (isinstance(el.contents[-1], NavigableString) and not el.contents[-1].strip())):
                el.contents[-1].extract()
        if el.name in ("p", "blockquote", "pre") and not el.get_text().strip():
            return
        for x in el.select("span.i0 br, span.i2 br, span.i4 br"):
            x.extract()
        if el.name == "p":
            el.attrs.pop("class", None)
        self.add(el)

    def html(self):
        return ("<!doctype html><html><head><meta charset=\"utf-8\"></head><body>\n"
                + "\n".join(f"<h2>{t}</h2>\n" + "\n".join(b) for t, b in self.units) + "\n</body></html>\n")


def body_from(soup, first):
    """The blocks of the book from the first element that satisfies first()."""
    started = False
    for el in flat(soup.body):
        if not started and first(el):
            started = True
        if started:
            yield el


def otto(soup, o):
    nopictures(soup)
    for el in body_from(soup, lambda e: e.name == "h2" and text(e) == "FOREWORD."):
        if el.name == "h2":
            t = re.sub(r"^[IVXL]+\.\s*", "", text(el))
            o.ch("Foreword" if t == "FOREWORD." else title(t).replace(" For ", " for "))
        else:
            o.el(el)


def english(soup, o):
    nopictures(soup)
    for el in body_from(soup, lambda e: e.name == "h2" and text(e).startswith("HOW TO GET")):
        t = text(el)
        if el.name == "h2":
            o.ch(title(t).replace("Cap O’", "Cap o’"))
        elif el.name == "p" and (t == "CONTENTS" or "toc" in (el.get("class") or [])):
            continue
        elif el.name == "h3" and o.units[-1][0] == "Notes and References":
            o.sub(title(t).replace("Cap O’", "Cap o’"))
        elif el.name == "h3":
            if t.startswith("TO MY DEAR"):
                o.add("<p><i>To my dear little May</i></p>")
            elif t == "JOSEPH JACOBS.":
                o.add("<p>Joseph Jacobs.</p>")
            else:
                el.name = "p"
                el.attrs = {}
                o.el(el)
        else:
            if el.name == "p":
                for s in el.find_all(string=re.compile("Footnote:")):
                    s.replace_with(re.sub(r"\[Footnote:\s*", "[", str(s)))
            o.el(el)


DROPCAPS = {   # chapter -> the letter the picture of a decorated initial stands for
    "celtic": "L C T O A C T U A T T O O S O T A T W K A P T M I I L",
}


def initial(o, el, letter):
    """Put the decorated initial back in front of the first paragraph."""
    s = next(x for x in el.strings if x.strip())
    # "  rich woman": the initial is a word of its own ("A rich woman")
    gap = " " if str(s).lstrip("\n")[:1].isspace() else ""
    s.replace_with(letter + gap + str(s).lstrip())


def celtic(soup, o):
    notes = {}
    for d in soup.select("div.footnote"):
        for p in d.find_all("p"):
            a = p.find("a")
            key = a["id"]
            a.extract()
            p.find("a").extract()   # the printed [1] label
            notes[key] = p.decode_contents().strip()
        d.extract()
    gaelic = "Mothuighim boladh an Eireannaigh bhinn bhreugaigh faoi m’fhoidin dúthaigh."
    nopictures(soup)
    o.ch("Epigraph")
    o.add("<p><i>Say this</i><br>\n<i>Three times, with your eyes shut</i></p>")
    o.add(f"<p>{gaelic}</p>")
    o.add("<p><i>And you will see</i><br>\n<i>What you will see.</i></p>")
    o.add("<p>To Alfred Nutt</p>")
    mode, initials = None, iter(DROPCAPS["celtic"].split())
    need = False
    for el in body_from(soup, lambda e: e.name == "h2" and text(e) == "Preface"):
        t = text(el)
        if el.name == "h2":
            if t in ("Contents", "Full-Page Illustrations", "CELTIC FAIRY TALES"):
                mode = "skip"
                continue
            if t.startswith("Folk and Fairy Tales from Many"):
                break
            mode = "notes" if t == "Notes and References" else "tale"
            o.ch(curl(t))
            need = mode == "tale"
        elif mode == "skip":
            continue
        elif mode == "notes" and el.name == "p" and "center" in (el.get("class") or []) and re.match(r"[IVXL]+\.\s", t):
            ref = el.find("a", class_="fnanchor")
            if ref:
                ref.extract()
                o.sub(title(text(el)) + "*")
                o.add(f"<p>[* {notes.pop(ref['href'][1:])}]</p>")
            else:
                o.sub(title(t))
        elif el.name == "h5":
            el.name = "p"
            el.attrs = {}
            o.el(el)
        else:
            if need and el.name == "p" and t and not re.fullmatch(r"\[\w+\]", t):
                initial(o, el, next(initials))
                need = False
            refs = []
            for a in el.find_all("a", class_="fnanchor"):
                refs.append(a["href"][1:] if a.get("href") else None)
                a.replace_with("*")
            for a in el.find_all("a", id=re.compile("^FNanchor")):
                a.unwrap()
            if text(el) == "JOSEPH JACOBS.":
                el.string = "Joseph Jacobs."
            o.el(el)
            for r in refs:
                key = r or next(iter(notes))
                o.add(f"<p>[* {notes.pop(key)}]</p>")
    assert not notes, notes
    assert next(initials, None) is None


def blue(soup, o):
    nopictures(soup)
    for el in body_from(soup, lambda e: e.name == "h2" and text(e) == "THE BRONZE RING"):
        t = text(el)
        if el.name == "h2" and t.startswith("CHAPTER "):
            o.sub("Chapter " + t.split()[1])
        elif el.name == "h2":
            o.ch(title(t))
        else:
            if el.name == "p":   # a small-capital first word left over from the printed initial
                first = next((x for x in el.strings if x.strip()), "")
                new = re.sub(r"^(\s*)(THERE|ONCE)(?=\s)", lambda m: m.group(1) + m.group(2).title(), str(first))
                if new != str(first):
                    first.replace_with(new)
            o.el(el)


def golden(soup, o):
    nopictures(soup)
    quote = text(soup.body.find("blockquote"))
    assert quote.startswith("“'T IS OPPORTUNE") and "THOMAS BROWNE" in quote, quote
    o.ch("Epigraph")   # set in capitals on the title page
    o.add("<blockquote><p>“’T is opportune to look back upon old times, and contemplate our forefathers. Great examples "
          "grow thin, and to be fetched from the passed world. Simplicity flies away, and iniquity comes at long strides "
          "upon us.”</p><p>—Sir Thomas Browne</p></blockquote>")
    for el in body_from(soup, lambda e: e.name == "h2" and text(e).startswith("PROLOGUE")):
        t = text(el)
        if el.name == "h2":
            o.ch(title(t))
        elif el.name == "pre" and "s. d." in el.get_text():
            rows, words = [], []
            for line in el.get_text().split("\n"):
                line = line.strip()
                if not line or line == "——":
                    continue
                if line == "s. d.":
                    rows.append(("", "s.", "d."))
                    continue
                m = re.fullmatch(r"(.*?)\s+(\d+)\s+(\d+)", line)
                words.append(m.group(1) if m else line)
                if m:
                    s = re.sub(r"(\s*\.){2,}$", "", norm(" ".join(words)))
                    rows.append((s, m.group(2), m.group(3)))
                    words = []
            assert not words, words
            o.add("<table>" + "".join("<tr>" + "".join(f"<td>{esc(c)}</td>" for c in r) + "</tr>" for r in rows) + "</table>")
        else:
            if el.name == "p":
                for s in el.find_all(string=True):
                    new = re.sub(r"^(\s*[“‘']?)(NO|ALL|IT)(?=\s)", lambda m: m.group(1) + m.group(2).title(), str(s))
                    if new != str(s):
                        s.replace_with(new)
                    break
            o.el(el)


def dream(soup, o):
    nopictures(soup)
    for el in body_from(soup, lambda e: e.name == "h2" and text(e).startswith("THE TWENTY")):
        if el.name == "h2":
            o.ch(title(text(el)).replace("Twenty-first", "Twenty-First"))
        else:
            o.el(el)


def rewards(soup, o):
    nopictures(soup)
    for el in body_from(soup, lambda e: e.name == "h2" and text(e) == "A Charm"):
        t = text(el)
        if el.name == "h2" and (t in ("A Charm", "Introduction") or (t == t.upper() and t != "IF—")):
            o.ch(title(t))
        elif el.name in ("h2", "h3"):
            o.sub(title(t) if t != "IF—" else "If—")
        elif el.name == "pre" and "*Earl Godwin" in el.get_text():
            o.add("<p>[* Earl Godwin of the Goodwin Sands(?)]</p>")
        elif el.name == "pre" and "The Archbishop caught his breath" in el.get_text():
            verse, prose = el.get_text().split("The Archbishop", 1)
            o.add(f"<pre>{esc(verse.rstrip())}</pre>")
            o.add(f"<p>The Archbishop{esc(prose.rstrip())}</p>")
        else:
            o.el(el)


def dragons(soup, o):
    for el in soup.select("div.tnote"):
        el.extract()
    ded = next(i for i in soup.find_all("i") if text(i).startswith("To Rosamund"))
    nopictures(soup)
    for x in ded.find_all("br"):
        x.replace_with(" ")
    o.ch("Dedication")
    o.add(f"<p><i>{esc(text(ded))}</i></p>")
    for el in body_from(soup, lambda e: e.name == "h2" and text(e).startswith("I. ")):
        if el.name == "h2":
            o.ch(curl(re.sub(r"^[IVXL]+\.\s*", "", text(el))))
        else:
            o.el(el)


def peterkin(soup, o):
    nopictures(soup)
    letters = None
    o.ch("Preface to the Second Edition")
    o.add("<p><i>Dedicated to Meggie</i><br>\n<i>(the daughter of the Lady from Philadelphia)</i><br>\n"
          "<i>to whom these stories were first told</i></p>")
    need, mode = False, "front"
    for el in body_from(soup, lambda e: e.name == "h2" and text(e).startswith("PREFACE")):
        t = text(el)
        if el.name == "h2":
            if t.startswith("PREFACE"):
                continue
            if t in ("CONTENTS.", "THE PETERKIN PAPERS."):
                mode = "skip"
                continue
            mode = "tale"
            o.ch(title(t))
            need = "EXHIBITION" not in t
        elif mode == "skip":
            continue
        elif el.name == "h3":
            o.sub(title(t))
        else:
            if need and el.name == "p" and t:
                s = next(x for x in el.strings if x.strip())
                head = str(s).lstrip()
                word = re.match(r"\S*", head).group(0).rstrip(".,")
                letter = PETERKIN_WORDS[word]
                s.replace_with(letter + head)
                need = False
            for x in el.find_all(string=re.compile(r"^\s*other, the exhibition is over")):   # its M is a picture
                x.replace_with("M" + x.lstrip())
            o.el(el)


# The first word of each story as the file has it, without its decorated initial -> the initial.
PETERKIN_WORDS = {"his": "T", "lizabeth": "E", "hey": "T", "ne": "O", "nother": "A", "he": "T", "fact": "In ", "rs": "M",
                  "ot": "N", "arly": "E", "was": "It ", "here": "T", "ver": "E", "gamemnon": "A", "ertainly": "C",
                  "es": "Y"}


# Clipped words of one book's dialect, after a straight apostrophe.
DIALECT = {"celtic-fairy-tales": "ud|lt|s", "dream-days": "is|ed", "the-book-of-dragons": "ums"}

BOOKS = {
    "otto-of-the-silver-hand": (2865, otto),
    "english-fairy-tales": (7439, english),
    "celtic-fairy-tales": (35862, celtic),
    "the-blue-fairy-book": (503, blue),
    "the-golden-age": (291, golden),
    "dream-days": (270, dream),
    "rewards-and-fairies": (556, rewards),
    "the-book-of-dragons": (23661, dragons),
    "the-peterkin-papers": (25648, peterkin),
}

# Where the file marks an apostrophe with an opening quote.
BACKWARD = re.compile(r"‘(?=(?:tis|twas|twere|twill|twould|em|ee|ll|gainst|neath|twixt)(?![A-Za-z]))", re.I)


def main(src, out, *slugs):
    src, out = Path(src), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for slug in slugs or BOOKS:
        n, fn = BOOKS[slug]
        o = Out()
        fn(load(src / f"{n}.html"), o)
        page = APOSTROPHE.sub("’", BACKWARD.sub("’", o.html()))
        if slug in DIALECT:
            page = re.sub(r"(?<=[\s—\"“(-])'(?=(?:%s)(?![A-Za-z]))" % DIALECT[slug], "’", page)
        (out / f"{slug}.html").write_text(page, encoding="utf-8")
        t = [u[0] for u in o.units]
        print(f"== {slug}: {len(t)}: " + " | ".join(t))


if __name__ == "__main__":
    main(*sys.argv[1:])
