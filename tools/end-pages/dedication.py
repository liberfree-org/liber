"""Give a book a Dedication page: ours, from the Sideways edition, never the author's own.

Usage: python3 tools/end-pages/dedication.py <slug> [...] | --all
The names are in tools/end-pages/dedications.json ({"<slug>": "Laura"}). Only Charlie adds one: we never
invent a dedication for a public-domain book, and an author's own dedication stays a chapter of the text.
Writes dedication.html and puts it between the Rights Page and the Contents: page links, book.json
"extras" and the Contents list. Safe to run again.
"""
import json, re, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from rollout import esc, front_page

FILE = "dedication.html"
NAMES = Path(__file__).parent / "dedications.json"


def swap(path, pattern, new):
    """Replace pattern everywhere in path; stop if it is not there (unless new already is)."""
    s = path.read_text(encoding="utf-8")
    t, n = re.subn(pattern, lambda m: new, s)
    if not n and new not in s:
        sys.exit(f"{path}: nothing matches {pattern}")
    path.write_text(t, encoding="utf-8")


def build(slug, name):
    root = Path("books") / slug
    book = json.loads((root / "book.json").read_text(encoding="utf-8"))
    body = f'<div class="flow extra book-page dedication-page">\n<h1 class="extra-title">For {esc(name)}</h1>\n<p class="lede">Dedication of the Sideways edition</p>\n</div>'
    s = front_page("Our Dedication", book, "rights.html", "contents.html", body)
    (root / FILE).write_text(s, encoding="utf-8")

    rights, contents = root / "rights.html", root / "contents.html"
    swap(rights, r'<link rel="next" href="contents\.html">', f'<link rel="next" href="{FILE}">')
    swap(rights, r'<a href="contents\.html" rel="next">', f'<a href="{FILE}" rel="next">')
    swap(contents, r'<link rel="prev" href="rights\.html">', f'<link rel="prev" href="{FILE}">')
    swap(contents, r'<a href="rights\.html" rel="prev">', f'<a href="{FILE}" rel="prev">')
    row = '    <li><a href="rights.html"><span class="toc-title">Rights Page</span></a></li>\n'
    # "Our Dedication" tells it apart from an author's own Dedication lower in the list (Frankenstein).
    mine = f'    <li><a href="{FILE}"><span class="toc-title">Our Dedication</span></a></li>\n'
    c = contents.read_text(encoding="utf-8").replace(mine, "")
    if row not in c:
        sys.exit(f"{contents}: no Rights Page row")
    contents.write_text(c.replace(row, row + mine, 1), encoding="utf-8")

    ex = [x for x in book["extras"] if x["file"] != FILE]
    at = [x["file"] for x in ex].index("rights.html") + 1
    book["extras"] = ex[:at] + [{"file": FILE, "title": "Our Dedication"}] + ex[at:]
    (root / "book.json").write_text(json.dumps(book, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    names = json.loads(NAMES.read_text(encoding="utf-8"))
    for slug in names if sys.argv[1:] == ["--all"] else sys.argv[1:]:
        build(slug, names[slug])
        print(slug, "For", names[slug])
