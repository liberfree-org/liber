#!/usr/bin/env python3
"""Put back text that our source file or our converter dropped from a book that is already live.

    python3 catalog/text-check/apply.py [--check] [slug ...]

Each fixes/<slug>.json is a list. An item is either
    [paragraph ID, text now, text as printed]     a change inside that one block
    ["+" + paragraph ID, HTML]                    new blocks after that one; every id="NEW" gets
                                                  the chapter's next free ID
    ["-" + paragraph ID, text now]                a block our source printed twice goes; the fix that
                                                  follows keeps its ID on a <span> in the right words
Published IDs never move, so recordings, notes, and translations stay with their paragraphs.
A fix already in place is left alone. See README.md.
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def number_lines(stanza):
    """Each line of a poem gets an ID inside its stanza's: c012-p0003-l02."""
    parts = stanza[0].split('<span class="line')
    return parts[0] + "".join(f'<span id="{stanza[1]}-l{n:02d}" class="line{part}' for n, part in enumerate(parts[1:], 1))


def block(text, pid):
    """Start and end of the element with this ID, its own closing tag included."""
    m = re.search(rf'<(\w+)\b[^>]*\bid="{pid}"[^>]*>', text)
    if not m:
        return None
    depth, end = 0, None
    for t in re.finditer(rf"<(/?){m[1]}\b[^>]*>", text[m.start():]):
        depth += -1 if t[1] else 1
        if depth == 0:
            end = m.start() + t.end()
            break
    return (m.start(), end) if end else None


def page_of(book, pid):
    page = book / f"ch-{pid[1:4]}.html"
    if page.exists() and f'id="{pid}"' in page.read_text(encoding="utf-8"):
        return page
    return next((p for p in sorted(book.glob("*.html")) if f'id="{pid}"' in p.read_text(encoding="utf-8")), None)


def bare(html):
    html = re.sub(r' id="[^"]*-l\d+"', "", html)   # the line IDs are ours
    return re.sub(r'id="[^"]*"', 'id=""', html).strip()


def fix(slug, check):
    book = ROOT / "books" / slug
    lock = ROOT / "catalog" / "ids" / f"{slug}.ids.json"
    locked = set(json.loads(lock.read_text(encoding="utf-8"))) if lock.exists() else set()
    applied = present = 0
    missing = []
    for item in json.loads((HERE / "fixes" / f"{slug}.json").read_text(encoding="utf-8")):
        pid = item[0].lstrip("+-")
        page = page_of(book, pid)
        if not page:
            missing.append(pid)
            continue
        text = page.read_text(encoding="utf-8")
        start, end = block(text, pid)
        if item[0].startswith("-"):
            if item[1] not in text[start:end]:
                present += 1
                continue
            if check or not text[start:].startswith("<p"):
                missing.append(pid)
                continue
            text = text[:start].rstrip() + "\n  " + text[end:].lstrip()
        elif item[0].startswith("+"):
            new = item[1]
            if bare(new) in bare(text[end:]):
                present += 1
                continue
            if check:
                missing.append(pid)
                continue
            used = [int(n) for n in re.findall(rf"{pid[:4]}-p(\d+)", text + " ".join(locked))]
            free = max(used) + 1
            for _ in range(new.count('id="NEW"')):
                new = new.replace('id="NEW"', f'id="{pid[:4]}-p{free:04d}"', 1)
                free += 1
            new = re.sub(r'<p id="([^"]+)"[^>]*>.*?</p>', number_lines, new, flags=re.S)
            text = text[:end] + "\n  " + new + text[end:]
        else:
            old, new = item[1:]
            here = text[start:end]
            if new in here and (old not in here or old in new):
                present += 1
                continue
            if check or here.count(old) != 1:
                missing.append(f"{pid} ({here.count(old)} times)")
                continue
            text = text[:start] + here.replace(old, new) + text[end:]
        page.write_text(text, encoding="utf-8")
        applied += 1
    print(f"{slug}: {present} in place, {applied} applied" + (f", NOT FOUND {missing}" if missing else ""))
    return not missing


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--check"]
    slugs = args or sorted(p.stem for p in (HERE / "fixes").glob("*.json"))
    sys.exit(0 if all([fix(s, "--check" in sys.argv) for s in slugs]) else 1)
