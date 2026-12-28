#!/usr/bin/env python3
"""Put back words that a Project Gutenberg file dropped.

    python3 catalog/paths/english/fix_text.py [--check] [slug ...]

Each fixes/<slug>.json lists [paragraph ID, text as Gutenberg has it, text as printed].
Every restored word was read in archive.org scans of printed copies. Paragraph IDs stay.
Run it again after a book is reconverted; a fix already in place is left alone.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BOOKS = HERE.parents[2] / "books"


def fix(slug, check):
    applied = present = 0
    missing = []
    for pid, old, new in json.loads((HERE / "fixes" / f"{slug}.json").read_text(encoding="utf-8")):
        page = BOOKS / slug / f"ch-{pid[1:4]}.html"
        text = page.read_text(encoding="utf-8")
        start = text.find(f'id="{pid}"')
        if new in text[start:]:
            present += 1
        elif not check and start >= 0 and text.count(old, start) >= 1:
            page.write_text(text[:start] + text[start:].replace(old, new, 1), encoding="utf-8")
            applied += 1
        else:
            missing.append(pid)
    print(f"{slug}: {present} in place, {applied} applied" + (f", NOT FOUND {missing}" if missing else ""))
    return not missing


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--check"]
    slugs = args or sorted(p.stem for p in (HERE / "fixes").glob("*.json"))
    sys.exit(0 if all([fix(s, "--check" in sys.argv) for s in slugs]) else 1)
