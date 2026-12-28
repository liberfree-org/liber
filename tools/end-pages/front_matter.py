"""Give a book its author's own dedication, motto, or short foreword, as printed before chapter one.

Usage: python3 tools/end-pages/front_matter.py <slug> [...] | --all
The words are in tools/<slug>/front-matter.json ({"title": "Epigraph", "html": "<p>...</p>"}) or, for
several books at once, in tools/end-pages/front-matter.json ({"<slug>": {...}}). A book's own file wins.
Only text printed in the source goes there; our own dedications are dedication.py's job.
For books whose converter started at the first chapter and left these lines out. Writes front-matter.html
between the Rights Page (or our own dedication) and the Contents, so no chapter changes its number.
Safe to run again.
"""
import json, re, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from dedication import swap
from rollout import esc, front_page

FILE = "front-matter.html"
DATA = "front-matter.json"


def build(slug, title, html):
    root = Path("books") / slug
    book = json.loads((root / "book.json").read_text(encoding="utf-8"))
    ex = [x for x in book["extras"] if x["file"] != FILE]
    names = [x["file"] for x in ex]
    prev = "dedication.html" if "dedication.html" in names else "rights.html"
    body = f'<div class="flow extra book-page dedication-page">\n<h1 class="extra-title">{esc(title)}</h1>\n{html}\n</div>'
    (root / FILE).write_text(front_page(title, book, prev, "contents.html", body), encoding="utf-8")

    before, contents = root / prev, root / "contents.html"
    swap(before, r'<link rel="next" href="contents\.html">', f'<link rel="next" href="{FILE}">')
    swap(before, r'<a href="contents\.html" rel="next">', f'<a href="{FILE}" rel="next">')
    swap(contents, rf'<link rel="prev" href="{re.escape(prev)}">', f'<link rel="prev" href="{FILE}">')
    swap(contents, rf'<a href="{re.escape(prev)}" rel="prev">', f'<a href="{FILE}" rel="prev">')
    row = re.compile(rf'    <li><a href="{re.escape(prev)}"><span class="toc-title">[^<]*</span></a></li>\n')
    c = re.sub(rf'    <li><a href="{FILE}">.*?</li>\n', "", contents.read_text(encoding="utf-8"))
    if not row.search(c):
        sys.exit(f"{contents}: no row for {prev}")
    mine = f'    <li><a href="{FILE}"><span class="toc-title">{esc(title)}</span></a></li>\n'
    contents.write_text(row.sub(lambda m: m[0] + mine, c, count=1), encoding="utf-8")

    at = names.index(prev) + 1
    book["extras"] = ex[:at] + [{"file": FILE, "title": title}] + ex[at:]
    (root / "book.json").write_text(json.dumps(book, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    data = json.loads((Path(__file__).parent / DATA).read_text(encoding="utf-8"))
    data.update({p.parent.name: json.loads(p.read_text(encoding="utf-8"))
                 for p in Path("tools").glob(f"*/{DATA}") if p.parent.name != "end-pages"})
    for slug in sorted(data) if args == ["--all"] else args:
        build(slug, data[slug]["title"], data[slug]["html"])
        print(slug, data[slug]["title"])
