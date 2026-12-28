#!/usr/bin/env python3
"""Correct scanning errors in converted books: fixes/<slug>.txt holds "cNNN-pNNNN | as scanned | right" lines.

Run after pg_convert.py, before the layers are built. "*" as the paragraph means every chapter. A correction already in the
text is left alone; one that is not found, or found more than once in the chapter outside its paragraph, is reported.
"""
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
for slug in sys.argv[1:] or [p.stem for p in sorted((HERE / "fixes").glob("*.txt"))]:
    pages = {p: p.read_text(encoding="utf-8") for p in sorted((ROOT / "books" / slug).glob("ch-*.html"))}
    done = missed = 0
    for line in (HERE / "fixes" / f"{slug}.txt").read_text(encoding="utf-8").splitlines():
        where, bad, good = re.split(r" ?\| ?", line) if not line.startswith("*") else line.split(" | ")
        good = good.replace("\\n", "\n")    # "\\n" in a correction starts a new paragraph
        if line.startswith("*") or where.endswith("*"):
            hits = 0
            for p in pages:
                if where in ("*",) or p.stem == f"ch-{where[1:4]}":
                    hits += pages[p].count(bad)
                    pages[p] = pages[p].replace(bad, good)
        else:
            p = ROOT / "books" / slug / f"ch-{where[1:4]}.html"
            m = re.search(rf'<(\w+)[^>]*\bid="{where}"[^>]*>.*?</\1>', pages[p], re.S)
            text = m[0] if m else ""
            word = lambda s: (r"(?<!\w)" if s[0].isalnum() else "") + re.escape(s) + (r"(?!\w)" if s[-1].isalnum() else "")
            pat = word(bad)
            if good.startswith(bad):
                pat += "(?!" + re.escape(good[len(bad):]) + ")"
            hits = len(re.findall(pat, text))
            if hits:
                pages[p] = pages[p][:m.start()] + re.sub(pat, lambda _: good, text) + pages[p][m.end():]
            else:
                hits = len(re.findall(pat, pages[p]))
                if hits == 1:
                    pages[p] = re.sub(pat, lambda _: good, pages[p])
                elif hits:
                    hits = 0
        done += bool(hits)
        if not hits and good not in text:
            missed += 1
            print(f"   not found: {slug}: {line}")
    for p, t in pages.items():
        p.write_text(t, encoding="utf-8")
    print(f"{slug}: {done} corrected, {missed} not found")
