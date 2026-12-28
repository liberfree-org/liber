#!/usr/bin/env python3
"""Sources of the Egypt path as HTML files that tools/bulk/pg_convert.py can read.

Usage: python3 catalog/paths/egypt/prepare.py <slug> <out.html> [<source.html>]

  the-tomb-of-tut-ankh-amen          text/the-tomb-of-tut-ankh-amen.txt
  discoveries-in-egypt-and-nubia     Project Gutenberg 77277 (volume 1, the <source.html>) and
                                     text/belzoni-volume-2.txt
  a-thousand-miles-up-the-nile       <source.html>: A Celebration of Women Writers,
                                     digital.library.upenn.edu/women/edwards/nile/nile.html

The two text files were made from Internet Archive scans with tools/bulk/ocr_vote.py (recipes in ocr/)
and then corrected against the page images. Their markup: "## " chapter, "### " heading inside a chapter,
"%%VERSE" ... "%%END" (">" indents a line), *italics*, [n] a reference to a line under "%%NOTES".

Needs beautifulsoup4 (pip install beautifulsoup4). Licence: MIT.
"""
import html, re, sys
from pathlib import Path

HERE = Path(__file__).parent


def inline(s):
    return re.sub(r"\*([^*\n]+)\*", r"<i>\1</i>", html.escape(s, quote=False))


def plain(text):
    """(body html, notes html) of one of the text files."""
    body, _, notes = text.partition("%%NOTES\n")
    out, verse = [], None
    for line in body.split("\n"):
        if line == "%%VERSE":
            verse = []
        elif line == "%%END":
            out.append('<div class="poem">' + "".join(
                f'<span class="i{4 if l.startswith(">") else 0}">{inline(l.lstrip(">"))}</span>' for l in verse) + "</div>")
            verse = None
        elif verse is not None:
            verse.append(line)
        elif line.startswith("### "):
            out.append(f"<h3>{inline(line[4:])}</h3>")
        elif line.startswith("## "):
            out.append(f"<h2>{inline(line[3:])}</h2>")
        elif line.strip():
            out.append(f"<p>{inline(line)}</p>")
    return "\n".join(out), [inline(n) for n in notes.strip().split("\n") if n]


def footnotes(notes):
    return "<h2>FOOTNOTES</h2>\n" + "\n".join(
        f'<div class="footnote"><p><span class="label">[{i}]</span> {n}</p></div>' for i, n in enumerate(notes, 1))


def carter():
    body, notes = plain((HERE / "text/the-tomb-of-tut-ankh-amen.txt").read_text(encoding="utf-8"))
    return body + "\n" + footnotes(notes)


def main():
    slug, out = sys.argv[1], Path(sys.argv[2])
    made = {"the-tomb-of-tut-ankh-amen": carter}[slug](*sys.argv[3:])
    out.write_text(f'<html><head><meta charset="utf-8"></head><body>\n{made}\n</body></html>\n', encoding="utf-8")


if __name__ == "__main__":
    main()
