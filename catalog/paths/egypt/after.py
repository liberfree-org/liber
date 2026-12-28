#!/usr/bin/env python3
"""After pg_convert.py: say where the two texts that are not from Project Gutenberg came from.

Usage: python3 catalog/paths/egypt/after.py      (from the repo root; safe to run twice)
MIT licence. Python 3 standard library only.
"""
from pathlib import Path

SOURCES = {
    "the-tomb-of-tut-ankh-amen": ("internet-archive-in.ernet.dli.2015.77344", "the Internet Archive"),
    "a-thousand-miles-up-the-nile": ("upenn-celebration-of-women-writers", "A Celebration of Women Writers"),
}

for slug, (ident, name) in SOURCES.items():
    book = Path("books") / slug
    for path, old, new in [
        (book / "book.json", f"urn:liber:{slug}:gutenberg-0", f"urn:liber:{slug}:{ident}"),
        (book / "index.html", ">Project Gutenberg</a>", f">{name}</a>"),
    ]:
        text = path.read_text(encoding="utf-8")
        assert old in text or new in text, path
        path.write_text(text.replace(old, new), encoding="utf-8")
