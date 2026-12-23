#!/usr/bin/env python3
"""Draw family trees for a Homer book: books/<slug>/family-trees.html.

    python3 tools/homer/trees.py <slug> <trees.json> [<trees.json> ...]

Each file is {"lede", "by", "trees": [{"id", "title", "place", "note", "roots": [node, ...]}]}.
Later files add trees after earlier ones; a tree with an id already seen is skipped, so both Homer
books can share families.json. The first file that has a lede or a "by" sets it.

A node is {"n": name, "g": Greek or other name, "t": a few words, "find": text to look for,
"w": Wikipedia title or false, "kids": [node, ...], "with": [{"m": mate, "kids": [node, ...]}, ...]}.
"kids" have no named other parent. The name links to Wikipedia (see diagram.py) and the small mark to
the first paragraph that has "find" (or the name itself); "find": false makes no mark.

Each tree reads left to right, a generation to a column, with ═ joining a couple. It is plain SVG:
no script, any theme, and it scrolls sideways on a phone.

Licence: MIT (see LICENSE).
"""
import json
import sys
from pathlib import Path

from diagram import WIKI, Book, box, esc, height, label, page, wiki, wrap

W, COL, GAP = 146, 178, 9


def blank_box(x, y, text):
    rows = wrap(text, W)
    return (f'<rect class="b" x="{x}" y="{y}" width="{W}" height="{13 * len(rows) + 10}" rx="6" stroke-dasharray="4 3"/>'
            + "".join(f'<text class="s" x="{x + 7}" y="{y + 16 + 13 * i}">{esc(r)}</text>' for i, r in enumerate(rows)))


def find_wiki(tree, node, name):
    if "w" in node:
        return wiki(name, node["w"])
    if f"{tree}:{node['n']}" in WIKI:   # another person of the same name
        return wiki(f"{tree}:{node['n']}")
    return wiki(node["n"]) or wiki(name)


def draw(tree, book):
    lines, boxes, size = [], [], [0, 0]

    def put(node, x, y, mate=False):
        name, find = node["n"], node.get("find", label(node["n"]))
        blank = name.startswith("[")
        sub = " · ".join(s for s in (node.get("g"), node.get("t")) if s)
        name = book.say(name)
        if find and not blank:
            find = book.say(find)
            if not (poem := book.first(find)):
                book.missing.append(name)
        else:
            poem = None
        href = None if node.get("w") is False or blank else wiki(name, node.get("w")) or wiki(node["n"])
        if not href and not blank:
            book.nowiki = getattr(book, "nowiki", []) + [name]
        sub = book.say(sub)
        if blank:   # nobody Homer names: small print in place of a name
            boxes.append(blank_box(x, y, label(name)))
            size[0], size[1] = max(size[0], x + W), max(size[1], y + 13 * len(wrap(label(name), W)) + 10)
            return y + 13 * len(wrap(label(name), W)) + 10
        boxes.append(box(x, y, W, label(name), sub, href, poem, "mate" if mate else ""))
        size[0], size[1] = max(size[0], x + W), max(size[1], y + height(sub, W))
        return y + height(sub, W)

    def kids(nodes, x, y, py):
        """Children in the next column, from height y; py is where the parent's line leaves."""
        for k in nodes:
            top = y
            y = place(k, x + COL, y) + GAP
            lines.append(f'M{x + W},{py} h{(COL - W) // 2} V{top + 12} h{(COL - W) // 2}')
        return y - GAP

    def place(node, x, y):
        end = put(node, x, y)
        low = end
        if node.get("kids"):
            low = max(low, kids(node["kids"], x, y, y + 12))
        for w in node.get("with", []):
            m = w["m"] if isinstance(w["m"], dict) else {"n": w["m"]}
            top = end + 13 if not w.get("kids") or low <= end else max(end + 13, low + GAP)
            for dx in (14, 18):
                lines.append(f"M{x + dx},{end} V{top}")
            end = put(m, x, top, True)
            low = max(low, end)
            if w.get("kids"):
                low = max(low, kids(w["kids"], x, top, top + 12))
        return low

    y = 4
    for r in tree["roots"]:
        y = place(r, 2, y) + 22
    w, h = size[0] + 3, size[1] + 5
    return (f'<div class="dg lx-map" tabindex="0"><svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="group" aria-label="{esc(tree["title"])}">'
            f'<path class="ln" d="{" ".join(lines)}"/>{"".join(boxes)}</svg></div>')


def main(slug, files):
    book, lede, by = Book(slug), "", ""
    seen, sections, jump = set(), [], []
    for f in files:
        d = json.loads(Path(f).read_text(encoding="utf-8"))
        lede, by = lede or d.get("lede", ""), by or d.get("by", "")
        for t in d["trees"]:
            if t["id"] in seen or t["id"] == "gods":   # the gods have their own page (gods.py)
                continue
            seen.add(t["id"])
            jump.append(f'<a href="#tree-{t["id"]}">{esc(t["title"])}</a>')
            s = [f'<section class="family" id="tree-{t["id"]}">', f'<h2>{esc(t["title"])}</h2>']
            if t.get("place"):
                s.append(f'<p class="place">{esc(t["place"])}</p>')
            s.append(draw(t, book))
            if t.get("note"):
                s.append(f'<p class="fam-note">{esc(book.say(t["note"]))}</p>')
            sections.append("\n".join(s + ["</section>"]))
    body = '<p class="extras-links">' + " ".join(jump) + "</p>\n" + "\n".join(sections)
    page(book, "family-trees.html", "Family trees", "Family trees", esc(lede), body, by, nxt=("gods.html", "The gods"))
    print(f"{slug}: {len(sections)} trees; not in the poem's text: {', '.join(book.missing) or 'none'}"
          f"; no Wikipedia page: {', '.join(getattr(book, 'nowiki', [])) or 'none'}")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2:])
