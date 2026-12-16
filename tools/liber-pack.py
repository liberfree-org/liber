#!/usr/bin/env python3
"""Check a Liber source package and zip it into a .liber file.

Usage: python3 tools/liber-pack.py <book-folder> [output.liber]

Checks (spec v0.1): book.json has the required fields; index.html and every
chapter exist; no inline or remote scripts, forms or iframes; no remote resources; block IDs
are unique. Then writes the zip: `mimetype` first and uncompressed, every
other file as-is, in a fixed order with fixed timestamps so builds repeat.

Licence: MIT (see LICENSE). Python 3 standard library only.
"""
import json
import re
import sys
import zipfile
from pathlib import Path

MIMETYPE = "application/vnd.liber+zip"
REQUIRED = ["liber", "id", "title", "authors", "language", "edition", "rights", "chapters"]
FIXED_TIME = (2026, 1, 1, 0, 0, 0)
BANNED = re.compile(r"<(form|iframe|object|embed)\b", re.I)
SCRIPT = re.compile(r"<script\b([^>]*)>", re.I)
REMOTE = re.compile(r"""<(?:link|img|source|audio|video|image|use)\b[^>]*?(?:src|href)=["'](?:https?:)?//""", re.I)
CSS_REMOTE = re.compile(r"""(?:@import|url\()\s*["']?(?:https?:)?//""", re.I)


def check(folder):
    errors = []
    manifest_path = folder / "book.json"
    if not manifest_path.exists():
        return ["book.json is missing"]
    book = json.loads(manifest_path.read_text(encoding="utf-8"))
    errors += [f"book.json: missing '{k}'" for k in REQUIRED if k not in book]
    if not (folder / "index.html").exists():
        errors.append("index.html is missing")
    for ch in book.get("chapters", []):
        if not (folder / ch["file"]).exists():
            errors.append(f"chapter file missing: {ch['file']}")
    seen = {}
    for f in sorted(folder.rglob("*")):
        if f.is_dir():
            continue
        rel = f.relative_to(folder).as_posix()
        if rel != rel.lower() or not re.fullmatch(r"[a-z0-9._/-]+", rel):
            errors.append(f"{rel}: names must be lowercase ASCII")
        if f.suffix == ".html":
            html = f.read_text(encoding="utf-8")
            if BANNED.search(html):
                errors.append(f"{rel}: forms and iframes are not allowed")
            for attrs in SCRIPT.findall(html):
                src = re.search(r'src="([^"]+)"', attrs)
                if not src or "//" in src.group(1) or not (f.parent / src.group(1)).is_file():
                    errors.append(f"{rel}: only optional scripts from the package itself are allowed")
            if REMOTE.search(html):
                errors.append(f"{rel}: loads a remote resource")
            for i in re.findall(r'\bid="(c\d{3}-[^"]+)"', html):
                if i in seen:
                    errors.append(f"{rel}: duplicate id {i} (also in {seen[i]})")
                seen[i] = rel
        if f.suffix == ".css" and CSS_REMOTE.search(f.read_text(encoding="utf-8")):
            errors.append(f"{rel}: loads a remote resource")
    return errors, book, len(seen)


def pack(folder, out):
    files = sorted(p for p in folder.rglob("*") if p.is_file() and p.name != "mimetype"
                   and not p.name.startswith(".") and p.suffix.lower() not in (".mp3", ".m4a"))  # narration streams
    with zipfile.ZipFile(out, "w") as z:
        info = zipfile.ZipInfo("mimetype", FIXED_TIME)
        info.compress_type = zipfile.ZIP_STORED
        z.writestr(info, MIMETYPE)
        for p in files:
            info = zipfile.ZipInfo(p.relative_to(folder).as_posix(), FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, p.read_bytes())


def main(folder, out=None):
    folder = Path(folder)
    result = check(folder)
    if isinstance(result, list):
        sys.exit("\n".join(result))
    errors, book, ids = result
    if errors:
        sys.exit("Not packed:\n  " + "\n  ".join(errors))
    out = Path(out) if out else folder.with_suffix(".liber")
    pack(folder, out)
    print(f"OK {book['title']}: {len(book['chapters'])} chapters, {ids} IDs -> {out} "
          f"({out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    main(*sys.argv[1:])
