#!/usr/bin/env python3
"""Run tools/bulk/pg_convert.py for Hans Brinker.

The author names Johannes Gutenberg, the printer, which pg_convert's trademark check
rejects. This allows that one phrase of Dodge's and still fails on any other "Gutenberg".

Usage: python3 catalog/paths/american/convert_hans_b.py <prepared.html>
"""
import re, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "tools" / "bulk"))
import pg_convert

AUTHORS_OWN = re.compile(r"Johannes\s+Gutenberg\s+of\s+Mayence")


def check_trademark(self, files):
    for f in files:
        text = (self.out / f).read_text(encoding="utf-8")
        if re.search("gutenberg", AUTHORS_OWN.sub("", text), re.I):
            raise SystemExit(f"'Gutenberg' is still in the text of {f}")


pg_convert.Book.check_trademark = check_trademark
import json
entry = json.loads(Path("catalog/gutenberg/hans-brinker.json").read_text(encoding="utf-8"))
print(json.dumps(pg_convert.Book(sys.argv[1], "books/hans-brinker", entry).build(), ensure_ascii=False))
