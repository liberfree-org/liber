#!/usr/bin/env python3
"""Build this book's layers with tools/liber-layers.py, using the book's own chapter names
(Prologue, Chapter 1 ... Epilogue) in the extra pages, then rename "Characters" to "People".

Usage: python3 tools/the-book-re-bound/layers.py      Licence: MIT.
"""
import importlib.util
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
BOOK = REPO / "books" / "the-book-re-bound"
spec = importlib.util.spec_from_file_location("liber_layers", REPO / "tools" / "liber-layers.py")
L = importlib.util.module_from_spec(spec)
spec.loader.exec_module(L)
for c in json.loads((BOOK / "book.json").read_text(encoding="utf-8"))["chapters"]:
    m = re.match(r"ch-(\d{3})\.html$", c["file"])
    if m:
        L.LABELS[int(m.group(1))] = c["title"]
(HERE / "layers" / "plates").mkdir(exist_ok=True)   # plates.json paths start from here
L.main(BOOK, HERE / "layers")
for f in ["people.html", "timeline.html", "places.html", "illustrations.html"]:
    p = BOOK / f
    if p.exists():
        s = p.read_text(encoding="utf-8")
        s = s.replace('<h1 class="extra-title">Characters</h1>', '<h1 class="extra-title">People of the book</h1>')
        s = s.replace("‹ Characters<", "‹ People<").replace(">Characters ›", ">People ›").replace("<span>Characters</span>", "<span>People</span>")
        s = s.replace("<title>Characters ·", "<title>People ·").replace("Illustrations", "Diagrams")
        p.write_text(s, encoding="utf-8")
# Hand-written layers (Wikipedia links, glossary) are copied as they are; the translation is paired by order.
import shutil, subprocess, sys
for name in ["wiki.json", "glossary.json"]:
    shutil.copy(HERE / "layers" / name, BOOK / "layers" / name)
subprocess.run([sys.executable, str(HERE / "translation.py")], check=True)
