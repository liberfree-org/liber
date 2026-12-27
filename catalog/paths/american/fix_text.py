#!/usr/bin/env python3
"""Put right scanning and typing slips in a new book's text, before its paragraph IDs are locked.

Usage: python3 catalog/paths/american/fix_text.py SLUG

Reads fixes/<slug>.json beside this file: [["ch-007.html", "text as it stands", "text as printed", "how we know"], ...].
Each "text as it stands" must occur exactly once in the chapter's HTML (a fix already made is skipped). MIT licence.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).parent
slug = sys.argv[1]
bad = done = had = 0
for ch, old, new, _why in json.loads((HERE / "fixes" / f"{slug}.json").read_text(encoding="utf-8")):
    p = Path("books") / slug / ch
    s = p.read_text(encoding="utf-8")
    if s.count(old) == 1 and not (new in s and old in new):
        p.write_text(s.replace(old, new), encoding="utf-8")
        done += 1
    elif new in s:
        had += 1
    else:
        bad += 1
        print(f"{slug} {ch}: found {s.count(old)} times: {old!r}")
print(f"{slug}: {done} fixed, {had} already right, {bad} not found")
sys.exit(1 if bad else 0)
