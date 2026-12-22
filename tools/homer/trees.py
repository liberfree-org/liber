#!/usr/bin/env python3
"""Draw family trees for a Homer book: books/<slug>/family-trees.html.

    python3 tools/homer/trees.py <slug> <trees.json> [<trees.json> ...]

Each file is {"lede", "by", "trees": [{"id", "title", "place", "note", "roots": [node, ...]}]}.
Later files add trees after earlier ones; a tree with an id already seen is skipped, so both
Homer books can share tools/homer/gods.json. The first file that has a lede or a "by" sets it.

A node is {"n": name, "g": Greek or other name, "t": a few words, "find": text to look for,
"kids": [node, ...], "with": [{"m": mate, "kids": [node, ...]}, ...]}. "kids" have no named
other parent. The name links to the first paragraph that has "find" (or the name itself);
"find": false makes no link. A name that is missing from the book gets no link and is printed.

The page is nested lists in the reader's own tree style, so it works on a phone, with any
theme, and with no script.
"""
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def paragraphs(book):
    out = []
    for f in sorted(book.glob("ch-*.html")):
        for m in re.finditer(r'<p([^>]*)\bid="(c\d+-p\d+)"([^>]*)>(.*?)</p>', f.read_text(encoding="utf-8"), re.S):
            if "bridgehead" in m[1] + m[3]:   # a book's argument names people before they come in
                continue
            text = html.unescape(re.sub(r"<[^>]+>", " ", m[4])).replace("\u2060", "")
            out.append((f.name, m[2], re.sub(r"\s+", " ", text)))
    return out


def main(slug, files):
    book = ROOT / "books" / slug
    title = json.loads((book / "book.json").read_text(encoding="utf-8"))["title"]
    paras, missing = paragraphs(book), []
    # Link into the poem, not a translator's preface.
    front = {c["file"] for c in json.loads((book / "book.json").read_text(encoding="utf-8"))["chapters"]
             if c["title"] in ("Preface", "Introduction")}
    paras = [p for p in paras if p[0] not in front]

    def link(node):
        name = html.escape(node["n"])
        find = node.get("find", node["n"])
        if find is not False:
            rx = re.compile(r"(?<!\w)" + re.escape(find) + r"(?!\w)")
            hit = next(((f, p) for f, p, t in paras if rx.search(t)), None)
            if hit:
                name = f'<a href="{hit[0]}#{hit[1]}">{name}</a>'
            else:
                missing.append(node["n"])
        other = f' ({html.escape(node["g"])})' if node.get("g") else ""
        about = f'<small>{html.escape(node["t"])}</small>' if node.get("t") else ""
        return f'<span class="person">{name}{other}{about}</span>'

    def draw(node):
        out = link(node)
        if node.get("kids"):
            out += branch(node["kids"])
        for w in node.get("with", []):
            mate = w["m"] if isinstance(w["m"], dict) else {"n": w["m"]}
            out += f'<div class="mate"><span class="amp">═</span> {link(mate)}</div>'
            if w.get("kids"):
                out += branch(w["kids"])
        return out

    def branch(nodes):
        return '<ul class="tree">' + "".join(f"<li>{draw(n)}</li>" for n in nodes) + "</ul>"

    lede = by = ""
    seen, sections = set(), []
    for f in files:
        d = json.loads(Path(f).read_text(encoding="utf-8"))
        lede, by = lede or d.get("lede", ""), by or d.get("by", "")
        for t in d["trees"]:
            if t["id"] in seen:
                continue
            seen.add(t["id"])
            s = [f'<section class="family" id="tree-{t["id"]}">', f'<h2>{html.escape(t["title"])}</h2>']
            if t.get("place"):
                s.append(f'<p class="place">{html.escape(t["place"])}</p>')
            s.append('<ul class="tree flat">' + "".join(f"<li>{draw(n)}</li>" for n in t["roots"]) + "</ul>")
            if t.get("note"):
                s.append(f'<p class="fam-note">{html.escape(t["note"])}</p>')
            sections.append("\n".join(s + ["</section>"]))
    page = f"""<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Family trees · {html.escape(title)}</title>
<link rel="stylesheet" href="style.css">
<script src="liber.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Pages"><a href="index.html">‹ Contents</a><span>Family trees</span><a href="people.html">Characters ›</a></nav>
<main>
<div class="flow extra">
<h1 class="extra-title">Family trees</h1>
<p class="lede">{html.escape(lede)}</p>
{chr(10).join(sections)}
<p class="credit">{html.escape(by)}</p>
</div>
</main>
</body>
</html>
"""
    (book / "family-trees.html").write_text(page, encoding="utf-8")
    print(f"{slug}: {len(sections)} trees" + (f"; no link for: {', '.join(missing)}" if missing else ""))


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2:])
