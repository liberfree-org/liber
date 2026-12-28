#!/usr/bin/env python3
"""Shared pieces for the Homer diagrams (gods.py and trees.py): names, links, and SVG boxes.

A name links to that figure's page on Wikipedia (tools/homer/wikipedia.json, checked by hand and against
Wikidata so that "Mars" goes to the god and "Ajax" to the right Ajax). The small mark beside it links to
the first place in the poem that names the figure.

Licence: MIT (see LICENSE).
"""
import html
import json
import re
import textwrap
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
WIKI = json.loads((HERE / "wikipedia.json").read_text(encoding="utf-8"))
esc = html.escape

CSS = """
.paged .flow.extra { margin: 0 max(14px, calc(50vw - 40rem)) !important; }
main { max-width: 82rem; }
.flow.extra > p, .flow.extra .fam-note, .gl { max-width: 36rem; margin-left: auto; margin-right: auto; }
.flow.extra .extras-links { font-size: 0.85em; gap: 0 1.1rem; }
.dg.lx-map { background: none; border-radius: 0; overflow: auto hidden; }   /* lx-map: sliding or tapping the drawing never turns the page */
.dg { overflow-x: auto; margin: 0.4rem 0 0.6rem; -webkit-overflow-scrolling: touch; }
.dg svg { display: block; margin: 0 auto; font-family: var(--sans); fill: var(--ink); }
.dg rect.b { fill: var(--sheet); stroke: var(--muted); stroke-width: 1; }
.dg .n { font-size: 13px; font-weight: 600; }
.dg a .n { fill: var(--accent); }
.dg .s { font-size: 10.5px; fill: var(--muted); }
.dg .p { font-size: 12px; fill: var(--accent); }
.dg a:hover .n, .dg a:focus .n, .dg a:hover .p { text-decoration: underline; }
.dg .ln { fill: none; stroke: var(--muted); stroke-width: 1.4; }
"""


BUTLER = ("the-iliad", "the-odyssey-butler")   # Samuel Butler's translations: each Book opens with an argument


class Book:
    def __init__(self, slug):
        self.dir = ROOT / "books" / slug
        man = json.loads((self.dir / "book.json").read_text(encoding="utf-8"))
        self.title, self.slug = man["title"], slug
        front = {c["file"] for c in man["chapters"] if c["title"] in ("Preface", "Prefaces", "Introduction")}
        self.paras = []
        for f in sorted(self.dir.glob("ch-*.html")):
            if f.name in front:   # link into the poem, not a translator's preface
                continue
            for m in re.finditer(r'<p([^>]*)\bid="(c\d+-p\d+)"([^>]*)>(.*?)</p>', f.read_text(encoding="utf-8"), re.S):
                # A book's argument names people before they come in.
                if "bridgehead" in m[1] + m[3] or (slug in BUTLER and m[2].endswith("-p0001")):
                    continue
                t = html.unescape(re.sub(r"<[^>]+>", " ", m[4])).replace("\u2060", "")
                self.paras.append((f.name, m[2], re.sub(r"\s+", " ", t)))
        self.missing = []
        lines = ROOT / "tools" / slug / "greek-lines.json"
        self.lines = json.loads(lines.read_text(encoding="utf-8")) if lines.exists() else {}
        gods = json.loads((HERE / "gods-diagram.json").read_text(encoding="utf-8"))["gods"]
        self.swap = {v[1]: v[0] for v in gods.values() if v[0] != v[1]} if slug in BUTLER else {}

    def say(self, text):
        """Bryant's names for the gods, turned into Butler's in his translations."""
        if not text or not self.swap:
            return text or ""
        return re.sub(r"\b(" + "|".join(map(re.escape, self.swap)) + r")\b", lambda m: self.swap[m[1]], text)

    def first(self, name):
        rx = re.compile(r"(?<!\w)" + re.escape(name) + r"(?!\w)")
        hit = next(((f, p) for f, p, t in self.paras if rx.search(t)), None)
        return f"{hit[0]}#{hit[1]}" if hit else None

    def line(self, ref):
        """"5.370" (book.line of the Greek) or a paragraph id -> a link to our paragraph."""
        if ref.startswith("c"):
            return f"ch-{ref[1:4]}.html#{ref}"
        b, n = map(int, ref.split("."))
        for pid, (book, a, z) in self.lines.items():
            num = lambda x: int(re.match(r"\d+", str(x))[0])
            if int(book) == b and num(a) <= n <= num(z):
                return f"ch-{pid[1:4]}.html#{pid}"
        return None


def wiki(name, title=None):
    t = title if title is not None else WIKI.get(name)
    return "https://en.wikipedia.org/wiki/" + quote(t.replace(" ", "_"), safe="()_,'") if t else None


def label(name):
    """"Glaucus [the elder]" shows as "Glaucus"; "[Mother not named]" shows without its brackets."""
    return name.strip("[]") if name.startswith("[") else re.sub(r" \[.*?\]", "", name)


def height(sub, width):
    return 22 + 13 * len(wrap(sub, width)) + (4 if sub else 3)


def wrap(sub, width):
    return textwrap.wrap(sub, max(10, int((width - 12) / 5.7))) if sub else []


def box(x, y, w, name, sub="", href=None, poem=None, cls=""):
    """One person. x, y is the top left corner."""
    rows, h = wrap(sub, w), height(sub, w)
    n = f'<text class="n" x="{x + 7}" y="{y + 16}">{esc(name)}</text>'
    if href:
        n = f'<a href="{esc(href)}" target="_blank" rel="noopener"><title>{esc(name)} on Wikipedia</title>{n}</a>'
    out = f'<g class="{cls}"><rect class="b" x="{x}" y="{y}" width="{w}" height="{h}" rx="6"/>{n}'
    if poem:
        py = y if 8.2 * len(name) + 24 < w or not rows else y + 14   # a long name leaves no room beside it
        out += (f'<a href="{poem}"><title>First named here in the poem</title><rect x="{x + w - 22}" y="{py}" width="22" height="22" fill="transparent"/>'
                f'<text class="p" x="{x + w - 15}" y="{py + 16}">¶</text></a>')
    for i, r in enumerate(rows):
        out += f'<text class="s" x="{x + 7}" y="{y + 30 + 13 * i}">{esc(r)}</text>'
    return out + "</g>"


def page(book, file, here, h1, lede, body, by, css="", nxt=("contents.html", "Contents")):
    (book.dir / file).write_text(f"""<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(here)} · {esc(book.title)}</title>
<link rel="stylesheet" href="style.css">
<style>{CSS}{css}</style>
<script src="liber.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Pages"><a href="contents.html">‹ Contents</a><span>{esc(here)}</span><a href="{nxt[0]}">{esc(nxt[1])} ›</a></nav>
<main>
<div class="flow extra">
<h1 class="extra-title">{esc(h1)}</h1>
<p class="lede">{lede}</p>
{body}
<p class="credit">{esc(by)}</p>
</div>
</main>
</body>
</html>
""", encoding="utf-8")
