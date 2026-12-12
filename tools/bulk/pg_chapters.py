#!/usr/bin/env python3
"""Convert a simple Project Gutenberg HTML book into Liber chapters.

Usage: python3 tools/bulk/pg_chapters.py <pg.html> <book-folder> <config.json>

For Gutenberg's newer HTML: each chapter a <div class="chapter"> with an <h2> heading and
plain <p> paragraphs (an optional <p class="intro"> becomes the chapter's summary). Writes
ch-NNN.html and index.html into <book-folder>, and the chapter list into its book.json,
keeping every other field. Paragraph IDs follow the spec (c003-p0012). The Gutenberg
licence header and footer are left out; the text is public domain.
config: {"label": "Book", "roman": true, "lang": "en-US", "about": "<html for About this edition>"}
MIT licence. Python 3 standard library only.
"""
import html
import json
import re
import sys
from pathlib import Path

ROMAN = re.compile(r"^(?:BOOK|CHAPTER|PART)\s+([IVXLC]+)\.?$", re.I)

TEMPLATE = """<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · {book}</title>
<link rel="stylesheet" href="style.css">
{links}<script src="liber.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Chapters">{nav}</nav>
<main>
<section class="chapter" id="c{n:03d}">
{body}
</section>
</main>
<nav class="chapter-nav bottom" aria-label="Chapters">{nav}</nav>
</body>
</html>
"""


def clean(t):
    t = re.sub(r"\s+", " ", t).strip()
    return t.replace("--", "—")


def main():
    src, out, cfg = Path(sys.argv[1]), Path(sys.argv[2]), json.loads(Path(sys.argv[3]).read_text())
    s = src.read_text(encoding="utf-8")
    s = s[s.index("<body"):]
    s = re.sub(r'<header class="pg-boilerplate.*?</header>', "", s, flags=re.S)
    s = re.sub(r'<footer class="pg-boilerplate.*?</footer>', "", s, flags=re.S)
    divs = re.findall(r'<div class="chapter">(.*?)</div>', s, re.S)
    manifest = json.loads((out / "book.json").read_text(encoding="utf-8"))
    book, lang = manifest["title"], cfg.get("lang", "en-US")
    for old in out.glob("ch-*.html"):
        old.unlink()
    chapters = []
    for n, d in enumerate(divs, 1):
        head = clean(re.sub(r"<[^>]+>", "", re.search(r"<h2>(.*?)</h2>", d, re.S).group(1)))
        m = ROMAN.match(head)
        num = m.group(1).upper() if m else head
        title = f"{cfg.get('label', 'Chapter')} {num}" if m else head.title()
        parts = [f'  <h1 id="c{n:03d}-h"><span class="label">{cfg.get("label", "Chapter")}</span> {num}</h1>' if m
                 else f'  <h1 id="c{n:03d}-h">{html.escape(title)}</h1>']
        words = 0
        for k, (cls, inner) in enumerate(re.findall(r'<p( class="intro")?>(.*?)</p>', d, re.S), 1):
            text = clean(inner)
            words += len(re.findall(r"\w+", re.sub(r"<[^>]+>", "", text)))
            parts.append(f'  <p id="c{n:03d}-p{k:04d}"{" class=\"bridgehead\"" if cls else ""}>{text}</p>')
        f = f"ch-{n:03d}.html"
        prev = f"ch-{n - 1:03d}.html" if n > 1 else "index.html"
        nxt = f"ch-{n + 1:03d}.html" if n < len(divs) else None
        links = f'<link rel="prev" href="{prev}">\n' + (f'<link rel="next" href="{nxt}">\n' if nxt else "")
        nav = f'<a href="{prev}" rel="prev">‹ Previous</a><a href="index.html">Contents</a>' + (f'<a href="{nxt}" rel="next">Next ›</a>' if nxt else "")
        (out / f).write_text(TEMPLATE.format(lang=lang, title=title, book=html.escape(book), links=links, nav=nav, n=n,
                                             body="\n".join(parts)), encoding="utf-8")
        chapters.append({"file": f, "title": title, "words": words})
    manifest["chapters"] = chapters
    (out / "book.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    # Contents page: keep the title-page header, rebuild the list and the About note.
    idx = (out / "index.html").read_text(encoding="utf-8")
    items = "\n".join(f'    <li><a href="{c["file"]}"><span class="toc-title">{html.escape(c["title"])}</span></a></li>' for c in chapters)
    idx = re.sub(r'(<ol class="toc-list">\n).*?(\n  </ol>)', lambda m: m.group(1) + items + m.group(2), idx, flags=re.S)
    if cfg.get("about"):
        idx = re.sub(r'(<h2>About this edition</h2>\n  <p>).*?(</p>)', lambda m: m.group(1) + cfg["about"] + m.group(2), idx, flags=re.S)
    (out / "index.html").write_text(idx, encoding="utf-8")
    print(f"{len(chapters)} chapters, {sum(c['words'] for c in chapters)} words")


if __name__ == "__main__":
    main()
