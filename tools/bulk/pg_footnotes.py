#!/usr/bin/env python3
"""Keep an author's own Project Gutenberg footnotes as a Notes page (run after pg_convert.py).

Usage: python3 tools/bulk/pg_footnotes.py <pg-book.html> <book-folder> [--label-re REGEX]

pg_convert.py leaves footnote markers such as "[I.]" or "[12]" in the text (its "footnote_refs":
"drop" only removes them). When the notes are the author's own words (MacGregor's canoeing hints,
for example), this tool keeps them the way se_convert.py keeps Standard Ebooks endnotes:

- every <div class="footnote"> in the PG file becomes one item on notes.html
  (section.chapter.notes, IDs cNNN-pXXXX, a ↩︎ link back to the marker);
- each marker in ch-*.html becomes <a class="noteref" href="notes.html#cNNN-pXXXX" id="noteref-N">;
- book.json gets the page as the last chapter ("kind": "notes"), the old last chapter links to it,
  and index.html's contents list gets it too.

Markers are matched in book order against the notes' labels; the tool fails if a count differs.
Licence: MIT. Needs Python 3 with beautifulsoup4.
"""
import json, re, sys
from html import escape
from pathlib import Path

from bs4 import BeautifulSoup, Tag

sys.path.insert(0, str(Path(__file__).parent))
from pg_convert import Smart, nav, page  # noqa: E402

INLINE = {"i": "i", "em": "i", "b": "b", "strong": "b", "sup": "sup", "sub": "sub", "cite": "cite"}


def inline(el, sm):
    out = ""
    for c in el.children:
        if isinstance(c, Tag):
            cls = " ".join(c.get("class") or [])
            if c.name == "span" and ("pagenum" in cls or "label" in cls):
                continue
            if c.name == "a" and c.get("id", "").lower().startswith("footnote") and not c.get_text(strip=True):
                continue
            if c.name == "a" and "Footnote" in c.get("id", "") or (c.name == "a" and c.get("href", "").startswith("#FNanchor")):
                continue
            if c.name == "br":
                out += " "
                continue
            inner = inline(c, sm)
            if c.name in INLINE and inner.strip():
                out += f"<{INLINE[c.name]}>{inner}</{INLINE[c.name]}>"
            elif c.name == "span" and "smcap" in cls:
                out += f'<span class="smcap">{inner}</span>'
            else:
                out += inner
        else:
            out += sm(escape(str(c), quote=False)) if callable(sm) else escape(str(c), quote=False)
    return out


def main():
    args = sys.argv[1:]
    if len(args) < 2:
        sys.exit(__doc__)
    src, book = Path(args[0]), Path(args[1])
    soup = BeautifulSoup(src.read_text(encoding="utf-8"), "html.parser")
    sm = Smart(True)
    smart = sm
    notes = []
    for div in soup.select("div.footnote"):
        label = div.select_one("span.label")
        lab = re.sub(r"[\[\]\s]", "", label.get_text()) if label else str(len(notes) + 1)
        paras = [re.sub(r"\s+", " ", inline(p, smart)).strip() for p in div.find_all("p")]
        notes.append((lab, [p for p in paras if p]))
    m = json.loads((book / "book.json").read_text(encoding="utf-8"))
    chs = [c for c in m["chapters"] if c.get("kind") != "notes"]
    num = len(chs) + 1
    marker = re.compile(r"\[(" + "|".join(re.escape(l) for l, _ in notes) + r")\]")
    refs, k, pid = [], 0, 0
    items = []
    for c in chs:
        f = book / c["file"]
        html = f.read_text(encoding="utf-8")

        def sub(mo):
            nonlocal k
            if k >= len(notes) or mo.group(1) != notes[k][0]:
                sys.exit(f"marker [{mo.group(1)}] in {c['file']} out of order (expected [{notes[k][0] if k < len(notes) else '-'}])")
            k += 1
            refs.append(c["file"])
            target = f"c{num:03d}-p{2 * k - 1:04d}"
            return f'<a class="noteref" href="notes.html#{target}" id="noteref-{k}">{escape(mo.group(1).rstrip("."))}</a>'
        html = marker.sub(sub, html)
        f.write_text(html, encoding="utf-8")
    if k != len(notes):
        sys.exit(f"{k} markers for {len(notes)} notes")
    words = 0
    for i, (lab, paras) in enumerate(notes, 1):
        li_id = f"c{num:03d}-p{2 * i - 1:04d}"
        body = " ".join(paras).replace('href="#APPENDIX"', "")
        body = re.sub(r"\s+", " ", body)
        words += len(re.sub(r"<[^>]+>", " ", body).split())
        items.append(f'  <li id="{li_id}"> <p id="c{num:03d}-p{2 * i:04d}">{body} <a href="{refs[i - 1]}#noteref-{i}">↩︎</a></p> </li>')
    last = chs[-1]["file"]
    bodyhtml = (nav(last, None, "top") + "\n<main>\n"
                f'<section class="chapter notes" id="c{num:03d}">\n  <h1 id="c{num:03d}-h">Notes</h1>\n  <ol>\n'
                + "\n".join(items) + "\n</ol>\n</section>\n</main>\n" + nav(last, None, "bottom"))
    (book / "notes.html").write_text(page(m["language"], f'Notes · {m["title"]}', bodyhtml, f'<link rel="prev" href="{last}">\n'), encoding="utf-8")
    # old last chapter now leads to the notes
    lf = book / last
    h = lf.read_text(encoding="utf-8")
    h = h.replace(f'<link rel="prev"', f'<link rel="next" href="notes.html">\n<link rel="prev"', 1) if 'rel="next"' not in h.split("</head>")[0] else h
    h = re.sub(r'<span class="the-end">The end</span>', '<a href="notes.html" rel="next">Next ›</a>', h)
    h = re.sub(r'(<nav class="chapter-nav (?:top|bottom)"[^>]*>.*?<a href="index.html">Contents</a>)<span></span>', r'\1<a href="notes.html" rel="next">Next ›</a>', h)
    lf.write_text(h, encoding="utf-8")
    m["chapters"] = chs + [{"file": "notes.html", "title": "Notes", "kind": "notes", "words": words}]
    (book / "book.json").write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    idx = book / "index.html"
    if idx.exists():
        t = idx.read_text(encoding="utf-8")
        if "notes.html" not in t:
            t = t.replace("\n  </ol>\n</nav>", '\n    <li><a href="notes.html"><span class="toc-title">Notes</span></a></li>\n  </ol>\n</nav>', 1)
            idx.write_text(t, encoding="utf-8")
    print(json.dumps({"notes": len(notes), "markers": k, "page": f"c{num:03d}", "words": words}))


if __name__ == "__main__":
    main()
