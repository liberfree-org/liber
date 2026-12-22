#!/usr/bin/env python3
"""Build the text of The Canterbury Tales: Skeat's Middle English (Oxford, 1894, 2nd ed. 1900).

Usage: python3 tools/the-canterbury-tales/build.py <pg22120-images.html>

Source: Chaucer's Works, volume 4, ed. Walter W. Skeat, Project Gutenberg 22120.
Kept: every line of the Tales, in Skeat's order and spelling, with his headings and rubrics.
Left out: Skeat's introduction, his notes of manuscript readings under the text, page and line
numbers, the "/" and "§" reference marks in the two prose tales, his cross-references to
Tyrwhitt's edition, and the Tale of Gamelyn (his appendix; not by Chaucer).

One chapter per pilgrim: a tale keeps its prologue, introduction and epilogue with it.
Writes books/the-canterbury-tales/ch-NNN.html and the chapter list in book.json.
Licence: MIT. Needs beautifulsoup4.
"""
import html
import json
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString

SLUG = "the-canterbury-tales"
OUT = Path("books") / SLUG

# (chapter title, [start of each Skeat heading that belongs to it], modern name for each section)
CHAPTERS = [
    ("The General Prologue", [("THE CANTERBURY TALES", None)]),
    ("The Knight’s Tale", [("THE KNIGHTES TALE", None)]),
    ("The Miller’s Tale", [("THE MILLER’S PROLOGUE", "The Miller’s Prologue"), ("THE MILLERES TALE", "The Miller’s Tale")]),
    ("The Reeve’s Tale", [("THE REEVE’S PROLOGUE", "The Reeve’s Prologue"), ("THE REVES TALE", "The Reeve’s Tale")]),
    ("The Cook’s Tale", [("THE COOK’S PROLOGUE", "The Cook’s Prologue"), ("THE COKES TALE", "The Cook’s Tale")]),
    ("The Man of Law’s Tale", [("INTRODUCTION TO THE MAN", "Introduction and Prologue"), ("THE TALE OF THE MAN OF LAWE", "The Tale of the Man of Law")]),
    ("The Shipman’s Tale", [("THE SHIPMAN’S PROLOGUE", "The Shipman’s Prologue"), ("THE SHIPMANNES TALE", "The Shipman’s Tale")]),
    ("The Prioress’s Tale", [("THE PRIORESS’S PROLOGUE", "The Words of the Host to the Prioress"), ("THE PRIORESSES TALE", "The Prioress’s Prologue and Tale")]),
    ("The Tale of Sir Thopas", [("PROLOGUE TO SIR THOPAS", "The Words of the Host to Chaucer"), ("SIR THOPAS", "Sir Thopas")]),
    ("The Tale of Melibeus", [("PROLOGUE TO MELIBEUS", "The Host Stops the Tale"), ("THE TALE OF MELIBEUS", "The Tale of Melibeus")]),
    ("The Monk’s Tale", [("THE MONK’S PROLOGUE", "The Monk’s Prologue"), ("THE MONKES TALE", "The Monk’s Tale")]),
    ("The Nun’s Priest’s Tale", [("THE PROLOGUE OF THE NONNE", "The Nun’s Priest’s Prologue"), ("THE NONNE PREESTES TALE", "The Nun’s Priest’s Tale"), ("EPILOGUE TO THE NONNE", "Epilogue")]),
    ("The Physician’s Tale", [("THE PHISICIENS TALE", None)]),
    ("The Pardoner’s Tale", [("WORDS OF THE HOST", "The Words of the Host"), ("THE PROLOGUE OF THE PARDONERS", "The Pardoner’s Prologue"), ("THE PARDONERS TALE", "The Pardoner’s Tale")]),
    ("The Wife of Bath’s Tale", [("THE WIFE OF BATH’S PROLOGUE", "The Wife of Bath’s Prologue"), ("THE TALE OF THE WYF", "The Wife of Bath’s Tale")]),
    ("The Friar’s Tale", [("THE FRIAR’S PROLOGUE", "The Friar’s Prologue"), ("THE FRERES TALE", "The Friar’s Tale")]),
    ("The Summoner’s Tale", [("THE SOMNOUR’S PROLOGUE", "The Summoner’s Prologue"), ("THE SOMNOURS TALE", "The Summoner’s Tale")]),
    ("The Clerk’s Tale", [("THE CLERK’S PROLOGUE", "The Clerk’s Prologue"), ("THE CLERKES TALE", "The Clerk’s Tale")]),
    ("The Merchant’s Tale", [("THE MERCHANT’S PROLOGUE", "The Merchant’s Prologue"), ("THE MARCHANTES TALE", "The Merchant’s Tale"), ("EPILOGUE TO THE MARCHANTES", "Epilogue")]),
    ("The Squire’s Tale", [("THE SQUIERES TALE", None)]),
    ("The Franklin’s Tale", [("THE FRANKLIN’S PROLOGUE", "The Franklin’s Prologue"), ("THE FRANKELEYNS TALE", "The Franklin’s Tale")]),
    ("The Second Nun’s Tale", [("THE SECONDE NONNES TALE", None)]),
    ("The Canon’s Yeoman’s Tale", [("THE CANON’S YEOMAN’S PROLOGUE", "The Canon’s Yeoman’s Prologue"), ("THE CHANOUNS YEMANNES TALE", "The Canon’s Yeoman’s Tale")]),
    ("The Manciple’s Tale", [("THE MANCIPLE’S PROLOGUE", "The Manciple’s Prologue"), ("THE MAUNCIPLES TALE", "The Manciple’s Tale")]),
    ("The Parson’s Tale", [("THE PARSON’S PROLOGUE", "The Parson’s Prologue"), ("THE PERSONES TALE", "The Parson’s Tale and Chaucer’s Leave")]),
]
# Skeat's own cross-references, not Chaucer's text
EDITORIAL = re.compile(r"^(\*\*\*|\d+$|\(?For T\. |T\. \d+ sqq|\[This Prologue follows|\(Numbered in|\(For T|APPENDIX TO|GROUP [A-I]|\[T\. |\[For )|p\. \d+\.?[)\]]\.?$")
LANG = "enm"


def norm(s):
    return re.sub(r"\s+", " ", s).strip()


def inline(el):
    out = ""
    for c in el.children:
        if isinstance(c, Comment):
            continue
        if isinstance(c, NavigableString):
            out += html.escape(re.sub(r"\s+", " ", str(c)), quote=False)
            continue
        cls = " ".join(c.get("class") or [])
        if "pagenum" in cls or "linenum" in cls or cls == "inline":
            continue
        body = inline(c)
        if c.name in ("i", "em") and norm(re.sub("<[^>]+>", "", body)):
            out += f"<i>{body}</i>"
        elif c.name == "span" and cls == "sc":
            out += f'<span class="smcap">{body}</span>'
        else:                      # links to pages, bold rubrics: the words only
            out += body
    return out


def prose(s):
    s = re.sub(r"§ ?\d+\.\s*", "", s)
    s = re.sub(r"\s*/(?=\s|$)", "", s)     # Skeat's line-end marks
    s = re.sub(r"(?<=[^\s<])/(?=\S)", " ", s)   # not the slash of a closing tag
    return norm(s)


class Chapter:
    def __init__(self, n, title):
        self.n, self.title, self.p, self.h, self.html, self.words, self.lines = n, title, 0, 0, [], 0, 0

    def pid(self):
        self.p += 1
        return f"c{self.n:03d}-p{self.p:04d}"

    def count(self, s):
        self.words += len(re.sub(r"<[^>]+>", " ", s).split())

    def head(self, name):
        self.h += 1
        self.html.append(f'<h2 id="c{self.n:03d}-h{self.h:02d}">{html.escape(name, quote=False)}</h2>')

    def para(self, s, cls=""):
        if not norm(re.sub("<[^>]+>", "", s)):
            return
        self.count(s)
        self.html.append(f'<p id="{self.pid()}"{f" class={chr(34)}{cls}{chr(34)}" if cls else ""}>{norm(s)}</p>')

    def verse(self, lines):
        pid = self.pid()
        spans = []
        for k, (ind, s) in enumerate(lines, 1):
            self.count(s)
            self.lines += 1
            spans.append(f'<span id="{pid}-l{k:02d}" class="line{f" i{ind}" if ind else ""}">{norm(s)}</span>')
        self.html.append(f'<p id="{pid}">' + " <br> ".join(spans) + "</p>")


def stanza(ch, st):
    kids = st.find_all("p", recursive=False)
    rows = []
    for k in kids:
        m = re.search(r"i(\d+)", " ".join(k.get("class") or []))
        rows.append((int(m.group(1)) if m else 0, inline(k), k))
    rows = [r for r in rows if norm(re.sub("<[^>]+>", "", r[1])) and not EDITORIAL.search(norm(r[2].get_text()))]
    if not rows:
        return
    if all(r[2].find("b") for r in rows):                     # "Here biginneth ..."
        ch.para(" ".join(r[1] for r in rows), "rubric")
    elif len(rows) == 1 and (rows[0][0] >= 6 or rows[0][1].startswith(("<i>", '<span class="smcap">'))):
        ch.para(rows[0][1], "rubric")
    else:
        ch.verse([(min(4, ind // 2), s) for ind, s, _ in rows])


def main(src):
    soup = BeautifulSoup(Path(src).read_text(encoding="utf-8"), "html.parser")
    starts = {}
    for c, (title, secs) in enumerate(CHAPTERS):
        for key, name in secs:
            starts[key] = (c, name)
    chapters = [Chapter(i + 1, t) for i, (t, _) in enumerate(CHAPTERS)]
    first = next(h for h in soup.find_all("h3") if norm(h.get_text(" ")).startswith("THE CANTERBURY TALES"))
    cur, seen, node = None, [], first
    while node is not None:
        if getattr(node, "name", None) == "h3":
            t = norm(node.get_text(" "))
            if "GAMELYN" in t:
                break
            key = max((k for k in starts if t.startswith(k)), key=len, default=None)
            if not key:
                raise SystemExit(f"heading not placed: {t}")
            c, name = starts[key]
            seen.append(key)
            cur = chapters[c]
            if name:
                cur.head(name)
        elif getattr(node, "name", None):
            cls = " ".join(node.get("class") or [])
            if node.name == "div" and "poem" in cls:
                for st in node.select(".stanza"):
                    stanza(cur, st)
            elif node.name == "div":           # the only one: the Knight's Tale epigraph
                epigraph = [norm(x) for x in node.get_text("\n").split("\n")]
                epigraph = [x for x in epigraph if x.startswith(("Iamque", "Prelia"))]
                if len(epigraph) != 2:
                    raise SystemExit(f"unread block: {norm(node.get_text())[:120]}")
                cur.verse([(0, f"<i>{html.escape(x, quote=False)}</i>") for x in epigraph])   # Statius, before the Knight's Tale
            elif node.name == "p":
                t = norm(node.get_text())
                if t and not EDITORIAL.search(t) and not re.fullmatch(r"\[[^\]]*\]", t):
                    s = prose(inline(node))
                    cur.para(s, "rubric" if "cenhead" in cls or re.match(r"(Here |Explicit)", t) else "")
        node = node.next_sibling
    missing = set(starts) - set(seen)
    if missing:
        raise SystemExit(f"headings not found: {missing}")
    OUT.mkdir(parents=True, exist_ok=True)
    files = [f"ch-{c.n:03d}.html" for c in chapters]
    for i, c in enumerate(chapters):
        prev, nxt = files[i - 1] if i else None, files[i + 1] if i + 1 < len(files) else None
        nav = lambda where: (f'<nav class="chapter-nav {where}" aria-label="Chapters">'
                             + (f'<a href="{prev}" rel="prev">‹ Previous</a>' if prev else "<span></span>")
                             + '<a href="contents.html">Contents</a>'
                             + (f'<a href="{nxt}" rel="next">Next ›</a>' if nxt else
                                '<a class="the-end" href="end-authors.html">The end</a>' if where == "bottom" else "<span></span>") + "</nav>")
        poem = c.lines * 12 > c.words
        (OUT / files[i]).write_text(
            f'<!doctype html>\n<html lang="{LANG}">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            f"<title>{html.escape(c.title)} · The Canterbury Tales</title>\n"
            '<link rel="stylesheet" href="style.css">\n'
            f'<link rel="prev" href="{prev or "contents.html"}">\n' + (f'<link rel="next" href="{nxt}">\n' if nxt else "")
            + '<script src="liber.js" defer></script>\n</head>\n<body>\n' + nav("top") + "\n<main>\n"
            f'<section class="chapter{" poem" if poem else ""}" id="c{c.n:03d}">\n'
            f'  <h1 id="c{c.n:03d}-h" lang="en">{html.escape(c.title, quote=False)}</h1>\n  '
            + "\n  ".join(h.replace("<h2 ", '<h2 lang="en" ') for h in c.html) + "\n</section>\n</main>\n" + nav("bottom") + "\n</body>\n</html>\n", encoding="utf-8")
    path = OUT / "book.json"
    man = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    man["chapters"] = [{"file": f, "title": c.title, "words": c.words} for f, c in zip(files, chapters)]
    path.write_text(json.dumps(man, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    for c in chapters:
        print(c.n, c.title, "words", c.words, "lines", c.lines, "blocks", c.p)
    print("total words", sum(c.words for c in chapters), "verse lines", sum(c.lines for c in chapters))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
