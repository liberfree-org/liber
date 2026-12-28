#!/usr/bin/env python3
"""Normalize the Project Gutenberg files of the American shelf (4), batch g, before tools/bulk/pg_convert.py.

Usage: python3 -I catalog/paths/american4/prepare_g.py <folder of PG files, named <number>.html> <out folder> [slug ...]

Every book comes out as <h2> chapters. Headings, pictures, captions, contents, page numbers, transcriber's
notes, publishers' matter and drop-cap typography are touched; the author's words are not. MIT licence.
"""
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag, Comment

SMALL = {"a", "an", "and", "the", "of", "in", "on", "to", "by", "for", "at", "or", "with", "from", "as", "but"}


# Straight apostrophes that open a clipped word, which the converter would take for opening quotes.
CLIPPED = {
    "monsieur-beaucaire": "Od|Ware",
    "dear-enemy": "cross",
    "five-little-peppers": "leven|tisn|Tisn|twon|Twon|twan|twasn|twouldn|xcept|Tain|cause|Cause",
    "the-sea-fairies": "Cause|Course|n|round|a|cause|Pears|fraid|splore|tain|cept|zac|ere|spect|sociate|shamed|r|nother|zactly|specially|m",
    "sky-island": "ndeed|sides|Fraid|sperience|cause|round|nough|most|member|a|n|scuse|poligized|fraid|r|e|scape|er|risticratic|specially|spect|Sizzle|Scuse|Sides|cordin",
    "the-master-key": "ll|Is|Ouse|im|is|ot|Twasn|pon|n",
    "john-dough-and-the-cherub": "Course|lectricity",
    "men-of-iron": "r|stablished",
}


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


def text(el):
    return norm(el.get_text(" "))


def title(s):
    s = norm(s).strip(" .:,").replace("'", "’")
    if any(c.islower() for c in s):
        return s
    words = s.lower().split()
    out = []
    for i, w in enumerate(words):
        if not (0 < i < len(words) - 1 and w.strip(",") in SMALL):
            w = re.sub(r"(^[“‘(]*|-)([^\W\d_])", lambda m: m.group(1) + m.group(2).upper(), w)
        out.append(w)
    return " ".join(out)


def load(path):
    soup = BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser")
    for c in soup.find_all(string=lambda s: isinstance(s, Comment)):
        c.extract()
    for el in soup.select(".pg-boilerplate, #pg-header, #pg-footer, .pagenum, script, style"):
        el.extract()
    return soup


def flat(el):
    """The body as a stream of blocks; layout <div>s are opened up."""
    for c in list(el.children):
        if isinstance(c, NavigableString):
            continue
        cls = set(c.get("class") or [])
        if c.name in ("div", "section", "center") and not (cls & {"poem", "stanza", "sidenote", "caption", "fig",
                                                                  "figcenter", "figleft", "figright"}):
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

    def p(self, html, cls=""):
        self.add(f"<p>{html}</p>")

    def el(self, el):
        for i in el.find_all("img"):
            i.extract()
        if el.name == "br" or (el.name in ("p", "blockquote", "div") and not text(el)):
            return
        if set(el.get("class") or []) & {"fig", "figcenter", "figleft", "figright", "caption"} and el.name == "div":
            return
        self.add(el)

    def html(self):
        return ("<!doctype html><html><head><meta charset=\"utf-8\"></head><body>\n"
                + "\n".join(f"<h2>{t}</h2>\n" + "\n".join(b) for t, b in self.units) + "\n</body></html>\n")


def beaucaire(soup, o):
    started = False
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and t.startswith("Chapter "):
            o.ch(t)
            started = True
        elif started and el.name != "pre":
            o.el(el)


DATE = (r"(?:(?:January|February|March|April|May|June|July|August|September|October|November|December) \d+(?:th)?"
        r"|(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)[^.!]{0,25})")


def enemy(soup, o):
    """One run of letters with no chapters. Where the transcription ran a signature or a date into the next line
    of a letter's head, the two are set apart again."""
    o.ch("The Letters")
    started = False
    split = 0
    for el in flat(soup.body):
        if el.name == "hr":
            started = True
            continue
        if not started or el.name == "pre":
            continue
        if el.name == "p" and not el.get("class") and not el.find(True):
            t = norm(el.get_text())
            parts = [t]
            m = re.fullmatch(r"(.*?(?:SALLIE\.|^S\.))\s+((?:THE JOHN GRIER HOME|J\. G\. H\.|P\.S\.).*)", t)
            if m:
                parts = [m.group(1), m.group(2)]
            m = re.fullmatch(r"(%s\.|CHEZ THE PENDLETONS, New York\.|Wednesday, June 24, 10 A\.M\.)\s+"
                             r"((?:Dear|My dear|My dearest|Dearest|Good morning|MRS\.).*)" % DATE, t)
            if m:
                parts = [m.group(1), m.group(2)]
            if len(parts) > 1:
                split += 1
                for x in parts:
                    o.p(x.replace("&", "&amp;"))
                continue
        for x in el.find_all(string=re.compile(r"[{}]")):
            x.replace_with(str(x).replace("{aneamic}{anaemic}", "—aneamic—anaemic").replace("{aenemic}", "aenemic"))
        o.el(el)
    print(f"   dear-enemy: {split} merged lines set apart")


def peppers(soup, o):
    pre = [p for p in soup.body.find_all("pre") if "To the Memory" in p.get_text()][0]
    o.ch("Dedication")
    o.p("<br>".join(norm(l) for l in pre.get_text().split("\n") if l.strip()))
    started = False
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and t == "A HOME VIEW":
            started = True
        if not started or el.name == "pre":
            continue
        if el.name == "h2":
            o.ch(title(t))
        else:
            o.el(el)


def chapter_list(soup):
    """Chapter titles from the contents table of the Sea Fairies and Sky Island files."""
    table = [h for h in soup.find_all("h2") if "LIST OF CHAPTERS" in h.get_text()][0].find_next("table")
    found = {}
    for tr in table.find_all("tr"):
        a = tr.find("a", href=re.compile(r"(?i)^#chap"))
        sc = tr.find("span", class_="smcap")
        if a and sc:
            found[int(re.search(r"\d+", a["href"]).group())] = norm(sc.get_text()).replace("'", "’")
    assert sorted(found) == list(range(1, len(found) + 1)), sorted(found)
    return found


def fairies(soup, o):
    names = chapter_list(soup)
    o.ch("Dedication")
    o.p("To Judith of Randolph, Massachusetts")          # lettered in the dedication picture
    o.ch("Preface")
    note = [b for b in soup.body.find_all("blockquote") if "oceans are big" in b.get_text()][0]
    for p in note.find_all("p"):
        d = p.find("span", class_="drop")
        if d:
            d.replace_with(d.get_text() + d.next_sibling[:2].lower())
            p.smooth()
        o.add(p)
    fix = o.units[-1][1]
    fix[0] = fix[0].replace("TheHE", "The").replace("Thehe", "The")
    n = 0
    for el in flat(soup.body):
        a = el if el.name == "a" else el.find("a", id=re.compile(r"^Chap_\d+$"))
        if a is not None and re.fullmatch(r"Chap_\d+", a.get("id") or ""):
            n += 1
            assert a["id"] == f"Chap_{n}", (a["id"], n)
            o.ch(names[n])
            continue
        if not n:
            continue
        t = text(el)
        if el.name == "h3" and t.startswith("Transcriber"):
            break
        if el.name in ("hr", "a") or (el.name in ("div", "p") and re.fullmatch(r"(\[ ?See larger version ?\]|\[|\]|See larger version)?", t)):
            continue
        o.el(el)
    assert n == len(names), n


def sky(soup, o):
    names = chapter_list(soup)
    n, state = 0, None
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and t == "A LITTLE TALK TO MY READERS":
            o.ch("A Little Talk to My Readers")
            state = "talk"
            continue
        if el.name == "h2" and t == "LIST OF CHAPTERS":
            state = None
            continue
        if el.name == "p" and "figchap" in (el.get("class") or []):
            n += 1
            o.ch(names[n])
            state = "start"
            continue
        if not state or el.name in ("hr", "pre"):
            continue
        if el.name == "p" and t == "THE END.":
            break
        for i in el.find_all("img"):
            i.extract()
        if state == "start" and el.name == "p" and text(el):
            first = el.find(string=re.compile(r"[A-Za-z]"))
            fixed = re.sub(r"^(\W*)([A-Z][A-Z’'-]+)\b", lambda m: m.group(1) + m.group(2).capitalize(), str(first), count=1)
            first.replace_with(fixed)
            state = "text"
        if el.name == "table":
            lines = []
            for td in el.find_all("td"):
                sp = td.find("span", style=True)
                m = re.search(r"margin-left:\s*([\d.]+)em", sp.get("style", "")) if sp else None
                ind = ' class="i4"' if m and float(m.group(1)) >= 1 else ""
                if text(td):
                    lines.append(f"<p{ind}>{(sp or td).decode_contents().strip()}</p>")
            o.add('<div class="poem"><div class="stanza">' + "".join(lines) + "</div></div>")
            continue
        o.el(el)
    assert n == len(names), n


def dropcaps(el):
    for d in el.select("span.dropcap, span.dropcapq"):
        d.unwrap()
        sc = el.find("span", class_="smcap")
        if sc is not None:
            sc.unwrap()
    el.smooth()


def master(soup, o):
    o.ch("Dedication")
    o.p("To my son<br>Robert Stanton Baum")
    state, n = None, 0
    for el in flat(soup.body):
        t = text(el)
        cls = el.get("class") or []
        if el.name == "h2" and t == "WHO KNOWS?":
            o.ch("Who Knows?")
            state = "front"
            continue
        if state == "front" and "poem" in cls:
            o.ch("Epigraph")
            by = [p.extract() for p in el.find_all("p")]
            o.add(el)
            for p in by:
                o.add(p)
            continue
        if el.name == "h2" and t.startswith("TRANSCRIBER"):
            break
        if not state:
            continue
        if el.name == "p" and re.fullmatch(r"CHAPTER [A-Z-]+", t):
            state = "chapter"
            continue
        if state == "chapter" and (el.name == "h3" or (el.name == "p" and "ph3" in cls)):
            o.ch(title(t))
            n += 1
            state = "body"
            continue
        if "ph2" in cls or "center" in cls or el.name in ("a", "img") or (el.name == "hr" and "tb" not in cls):
            continue
        dropcaps(el)
        o.el(el)
    assert n == 20, n


def dough(soup, o):
    o.ch("Dedication")          # lettered in the dedication picture
    o.p("To my young friend John Randolph Reilly this book is affectionately dedicated")
    o.p("L. F. B.")
    started = False
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and "no-break" in (el.get("class") or []):
            started = True
            o.ch(title(t))
            continue
        if not started:
            continue
        if el.name == "p" and t == "THE END":
            break
        if el.name in ("a", "img") or (el.name == "hr" and "tb" not in (el.get("class") or [])):
            continue
        o.el(el)


def men(soup, o):
    started = False
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and t == "INTRODUCTION":
            started = True
        if not started or el.name in ("pre", "br"):
            continue
        if el.name == "h2":
            o.ch(title(t) if not t.startswith("CHAPTER") else "Chapter " + t.split()[1])
            continue
        if el.name == "h3":          # the first sentence of chapter 7, mistagged as a heading
            el.name = "p"
            el.attrs = {}
        o.el(el)


def decap(p):
    """A raised initial and a first word in capitals -> an ordinary word."""
    letra = p.find("span", class_="letra")
    if letra is None:
        return
    first = letra.get_text()
    nxt = letra.next_sibling
    while isinstance(nxt, Tag):
        nxt = nxt.contents[0]
    rest = str(nxt)
    m = re.match(r"[A-Za-z]*", rest)
    word = m.group(0)
    if word.isupper():
        word = word.lower()
    nxt.replace_with(first + word + rest[m.end():])
    letra.extract()
    p.smooth()


def arthur(soup, o):
    book, part, started, skipping, prologues = "The Book of King Arthur", "", False, False, 0
    for el in flat(soup.body):
        t = text(el)
        ident = el.find("a", id=True) if re.fullmatch(r"h[1-6]", el.name) else None
        ident = ident["id"] if ident else ""
        alt = el.find("img").get("alt", "") if re.fullmatch(r"h[1-6]", el.name) and el.find("img") else ""
        if ident == "Foreword":
            o.ch("Foreword")
            started, skipping = True, False
            continue
        if ident == "CONTENTS":
            skipping = True
            continue
        if ident == "THE_BOOK_OF_KING_ARTHUR":
            skipping = True
            continue
        if ident == "PROLOGUE":
            o.ch(f"{book}: Prologue")
            skipping = False
            continue
        if ident == "The_BOOK_of_THREE_WORTHIES":
            book = "The Book of Three Worthies"
            continue
        if alt == "Foreword.":
            o.ch(f"{book}: Foreword")
            continue
        if ident == "Sorcery_Prologue":
            o.ch(f"{book}: Prologue")
            continue
        if not started or skipping:
            continue
        if el.name == "h3":
            m = re.match(r"PART ([IVX]+)\s+(.+)", t)
            o.ch(f"Part {m.group(1)}: {m.group(2)}")
            continue
        if el.name == "h4":
            if t:
                o.ch(title(t) if t == "CONCLUSION" else t.rstrip("."))
            continue
        if el.name == "h2":
            raise SystemExit(f"unexpected heading {t!r}")
        if el.name == "div" and "sidenote" in (el.get("class") or []):
            o.p(f"[Sidenote: {t}]".replace("&", "&amp;"))
            continue
        if el.name in ("hr", "table"):
            continue
        for s in el.select("span.eng"):
            s.unwrap()
        decap(el)
        o.el(el)


# Chapter openings set in capitals, put back into ordinary letters.
OPENINGS = {
    "sky-island": [("A LOW, fierce", "A low, fierce"), ("Cap'n BILL", "Cap'n Bill"), ("Cap’n BILL", "Cap’n Bill")],
    "men-of-iron": [("WHAT MYLES", "What Myles"), ("THE EARL of", "The Earl of"), ("THE TWO friends", "The two friends")],
}

BOOKS = {
    "monsieur-beaucaire": (1983, beaucaire),
    "dear-enemy": (238, enemy),
    "five-little-peppers": (2770, peppers),
    "the-sea-fairies": (48778, fairies),
    "sky-island": (39159, sky),
    "the-master-key": (45347, master),
    "john-dough-and-the-cherub": (47166, dough),
    "men-of-iron": (1557, men),
    "the-story-of-king-arthur-and-his-knights": (60184, arthur),
}


def main(src, out, *slugs):
    src, out = Path(src), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for slug in slugs or BOOKS:
        n, fn = BOOKS[slug]
        o = Out()
        soup = load(src / f"{n}.html")
        if slug in CLIPPED:
            clipped = re.compile(r"(?<![A-Za-z.,!?;:])'(?=(?:%s)(?![A-Za-z]))" % CLIPPED[slug])
            for x in soup.body.find_all(string=clipped):
                x.replace_with(clipped.sub("’", str(x)))
            soup.smooth()
        fn(soup, o)
        page = o.html().replace("-–", "—").replace("—-", "——")
        hits = 0
        for old, new in OPENINGS.get(slug, []):
            hits += page.count(old)
            page = page.replace(old, new)
        assert hits or slug not in OPENINGS, slug
        (out / f"{slug}.html").write_text(page, encoding="utf-8")
        t = [u[0] for u in o.units]
        print(f"== {slug}: {len(t)}: " + " | ".join(t))


if __name__ == "__main__":
    main(*sys.argv[1:])
