#!/usr/bin/env python3
"""Automated checks for one converted Liber book (bulk pipeline gate).

Usage: python3 tools/bulk/check_book.py <book-folder> [<se-repo>]

Runs libercheck (tools/libercheck: every spec rule, the same checks GitHub runs on every
pull request and Bookstream runs before publishing), with the ID lock at
<out-parent>/<slug>.ids.json (IDs are frozen once published; the lock is written on the
first run). With a Standard Ebooks repo it also fails on lost words versus the source.
Needs Node 18+. Licence: MIT. Python 3 standard library only.
"""
import json, os, re, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLI = HERE.parent / "libercheck" / "cli.mjs"


def source_words(repo):
    """Words in the source's reading text (same spine items the converter keeps)."""
    import xml.etree.ElementTree as ET
    X = "{http://www.w3.org/1999/xhtml}"
    skip = {"titlepage", "imprint", "halftitlepage", "colophon", "uncopyright", "loi", "toc"}
    n = 0
    for f in sorted((Path(repo) / "src/epub/text").glob("*.xhtml")):
        if re.sub(r"-\d+$", "", f.stem) in skip:
            continue
        root = ET.parse(f).getroot()
        for p in root.iter(X + "p"):
            n += len(re.sub(r"↩", "", "".join(p.itertext())).split())
        for td in root.iter(X + "td"):
            if td.find(".//" + X + "p") is None:   # paragraphs inside the cell are already counted
                n += len("".join(td.itertext()).split())
    return n


def main(folder, repo=None):
    folder = Path(folder)
    lock = folder.parent / f"{folder.name}.ids.json"  # outside the package; commit it
    out = subprocess.run(["node", str(CLI), str(folder), "--no-liber", "--ids", str(lock), "--json"],
                         capture_output=True, text=True)
    if out.returncode not in (0, 1):
        print(out.stderr or out.stdout); return 2
    rep = json.loads(out.stdout)
    errors = [r for r in rep["results"] if r["level"] == "fail"]
    warns = [r for r in rep["results"] if r["level"] == "warn"]
    st = rep["stats"]
    if repo:
        src = source_words(repo)
        loss = (src - st["words"]) / max(src, 1)
        # Losses over 1% fail. Gains (headings, poem titles, datelines counted in the book but not in the
        # source's paragraphs) fail over LIBER_MAX_GAIN (default 1%); the queue allows 6% for poetry and plays.
        if loss > 0.01 or -loss > float(os.environ.get("LIBER_MAX_GAIN", "0.01")):
            errors.append({"rule": "pipeline/words", "file": None,
                           "message": f"word count {st['words']} vs source {src} ({loss:+.1%})"})
    status = "FAIL" if errors else "PASS"
    title = (rep.get("book") or {}).get("title") or folder.name
    print(f"{status} {title}: {st['chapters']} chapters, {st['ids']} IDs, {st['words']} words")
    for e in errors[:15]: print(f"  error: {e['rule']} {e.get('file') or ''} {e['message']}")
    for w in warns[:10]: print(f"  warn:  {w['rule']} {w.get('file') or ''} {w['message']}")
    return 1 if errors else 0


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    sys.exit(main(*sys.argv[1:]))
