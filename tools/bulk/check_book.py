#!/usr/bin/env python3
"""Automated checks for one converted Liber book (bulk pipeline gate).

Usage: python3 tools/bulk/check_book.py <book-folder> [<se-repo>]

Fails (exit 1) on: spec/package errors (same rules as liber-pack.py), a text
paragraph without an ID, internal links that don't resolve, leftover .xhtml links,
source branding in the text, lost words versus the source, or a paragraph ID that
changed or vanished since the last build (ids.lock: IDs are frozen once published).
Warns on very long or very short chapters.
Licence: MIT. Python 3 standard library only.
"""
import hashlib, importlib.util, json, re, sys
from pathlib import Path

here = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("pack", here.parent / "liber-pack.py")
pack = importlib.util.module_from_spec(spec); spec.loader.exec_module(pack)
TEXT = lambda h: re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", h)).strip()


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
            if not td.findall(X + "p"):
                n += len("".join(td.itertext()).split())
    return n


def main(folder, repo=None):
    folder = Path(folder)
    errors, warns = [], []
    r = pack.check(folder)
    if isinstance(r, list):
        print("FAIL", *r, sep="\n  "); return 1
    errs, book, nids = r
    errors += errs
    files = {c["file"] for c in book["chapters"]} | {"index.html"}
    ids_in = {}
    words = 0
    for c in book["chapters"]:
        html = (folder / c["file"]).read_text(encoding="utf-8")
        main_html = html.split("<main>", 1)[-1].split("</main>", 1)[0]
        ids_in[c["file"]] = set(re.findall(r'\bid="([^"]+)"', html))
        for m in re.finditer(r"<p(\s[^>]*)?>(.*?)</p>", main_html, re.S):
            if 'id="c' not in (m.group(1) or "") and TEXT(m.group(2)):
                errors.append(f"{c['file']}: paragraph without ID: {TEXT(m.group(2))[:50]!r}")
                break
        for m in re.finditer(r"<p[^>]*>(.*?)</p>", main_html, re.S):
            words += len(TEXT(m.group(1)).replace("↩", "").split())
        if ".xhtml" in html:
            errors.append(f"{c['file']}: leftover .xhtml link")
        if re.search(r"Standard Ebooks|Project Gutenberg", main_html, re.I):
            errors.append(f"{c['file']}: source branding in the text")
        if c.get("words", 0) > 40000:
            warns.append(f"{c['file']}: {c['words']} words in one chapter (slow paging on phones)")
        if c.get("words", 0) < 15 and c.get("kind") != "notes":
            warns.append(f"{c['file']}: only {c.get('words', 0)} words")
    for c in book["chapters"]:
        html = (folder / c["file"]).read_text(encoding="utf-8")
        for href in re.findall(r'href="([^"]+)"', html):
            if re.match(r"[a-z]+:", href) or href.endswith(".css") or href.endswith(".js"):
                continue
            f, _, frag = href.partition("#")
            f = f or c["file"]
            if f not in files:
                errors.append(f"{c['file']}: link to missing file {href}"); continue
            if frag and frag != "end" and f in ids_in and frag not in ids_in[f]:
                errors.append(f"{c['file']}: link to missing id {href}")
    if repo:
        src = source_words(repo)
        loss = (src - words) / max(src, 1)
        if abs(loss) > 0.01:
            errors.append(f"word count {words} vs source {src} ({loss:+.1%})")
    # ID freeze
    now = {}
    for c in book["chapters"]:
        html = (folder / c["file"]).read_text(encoding="utf-8")
        for i, body in re.findall(r'<p id="(c\d{3}-p\d+)"[^>]*>(.*?)</p>', html, re.S):
            now[i] = hashlib.sha1(TEXT(body).encode()).hexdigest()[:10]
        for i, body in re.findall(r'<span id="(c\d{3}-p\d+-l\d+)"[^>]*>(.*?)</span>', html, re.S):
            now[i] = hashlib.sha1(TEXT(body).encode()).hexdigest()[:10]  # poem lines
    lock = folder.parent / f"{folder.name}.ids.json"  # outside the package; commit it
    if lock.exists():
        old = json.loads(lock.read_text())
        gone = [i for i in old if i not in now]
        moved = [i for i in old if i in now and old[i] != now[i]]
        if gone: errors.append(f"{len(gone)} published IDs vanished, e.g. {gone[:3]}")
        if moved: warns.append(f"{len(moved)} paragraphs changed text under the same ID (fine for typo fixes)")
    else:
        lock.write_text(json.dumps(now, indent=0, sort_keys=True))
    status = "FAIL" if errors else "PASS"
    print(f"{status} {book['title']}: {len(book['chapters'])} files, {len(now)} paragraph IDs, {words} words")
    for e in errors[:15]: print("  error:", e)
    for w in warns[:10]: print("  warn: ", w)
    return 1 if errors else 0


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    sys.exit(main(*sys.argv[1:]))
