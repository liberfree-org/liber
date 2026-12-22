#!/usr/bin/env python3
"""Glossary for any Liber book: a "wiki" layer plus an A-to-Z Glossary page.

Source: tools/<slug>/glossary.json
    {"description": "...", "items": [["Headword", ["spelling", ...], "meaning"], ...]}

Writes books/<slug>/layers/glossary.json (the reader underlines the first use of each word
on a page; tap it for the meaning) and books/<slug>/glossary.html (every word A to Z, with a
link to its first use). Every spelling must occur in the book's paragraphs: the script adds
the capitalized form when the book uses it, drops spellings it can't find, and leaves out
(and reports) words with no hits at all.

Then add the layer and the page to tools/<slug>/book.json and run liber-book-config:
    {"id": "glossary", "kind": "wiki", "file": "layers/glossary.json", "title": "Glossary",
     "about": "...", "ai": true, "on": false}
    {"file": "glossary.html", "title": "Glossary"}

    python3 tools/glossary/build.py <slug>
"""
import glob, html, json, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))


def paragraphs(book):
    out = []
    for f in sorted(glob.glob(os.path.join(book, "ch-*.html"))):
        s = open(f, encoding="utf-8").read()
        for pid, p in re.findall(r'<p id="([^"]+)"[^>]*>(.*?)</p>', s, re.S):
            out.append((os.path.basename(f), pid, re.sub(r"\s+", " ", html.unescape(re.sub("<[^>]+>", "", p)))))
    return out


def rx(n):  # the same pattern the reader builds (liber.js applyWiki)
    return re.compile(r"\b" + re.escape(n).replace(r"\ ", r"\s+") + r"\b")


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def main(name):
    book = os.path.join(ROOT, "books", name)
    src = json.load(open(os.path.join(ROOT, "tools", name, "glossary.json"), encoding="utf-8"))
    man = json.load(open(os.path.join(book, "book.json"), encoding="utf-8"))
    paras = paragraphs(book)
    text = "\n".join(t for _, _, t in paras)
    items, missing, first = [], [], {}
    for head, spells, about in src["items"]:
        names = []
        for s in spells:
            for v in (s, s[0].upper() + s[1:]):
                if v not in names and rx(v).search(text):
                    names.append(v)
        if not names:
            missing.append(head)
            continue
        pats = [rx(v) for v in names]
        first[slug(head)] = next(((f, pid) for f, pid, t in paras if any(p.search(t) for p in pats)), None)
        n = sum(len(p.findall(text)) for p in pats)
        print(f"{head:26} {n:5}  {', '.join(names)}")
        items.append({"id": slug(head), "name": head, "names": names, "about": about})
    if missing:
        print("No hits, left out:", ", ".join(missing), file=sys.stderr)
    by = "Glossary written by Claude (AI) for Sideways."
    layer = {"liber-layer": "0.1", "kind": "wiki", "id": "glossary", "title": "Glossary",
             "description": src["description"], "by": by, "ai": True, "licence": "CC-BY-4.0", "items": items}
    os.makedirs(os.path.join(book, "layers"), exist_ok=True)
    with open(os.path.join(book, "layers", "glossary.json"), "w", encoding="utf-8") as f:
        json.dump(layer, f, ensure_ascii=False, indent=1)
        f.write("\n")

    e = lambda s: html.escape(str(s), quote=True)
    rows = []
    for it in sorted(items, key=lambda i: i["name"].lower()):
        at = first.get(it["id"])
        word = f'<a href="{at[0]}#{at[1]}">{e(it["name"])}</a>' if at else e(it["name"])
        rows.append(f'<dt id="g-{it["id"]}">{word}</dt><dd>{e(it["about"])}</dd>')
    title = man.get("title", name)
    page = f"""<!doctype html>
<html lang="{e(man.get('language', 'en'))}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Glossary · {e(title)}</title>
<link rel="stylesheet" href="style.css">
<script src="liber.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Pages"><a href="index.html">‹ Contents</a><span>Glossary</span><span></span></nav>
<main>
<div class="flow extra">
<h1 class="extra-title">Glossary</h1>
<p class="lede">{e(src['description'])} Tap a word to read where it first appears. Turn on the Glossary in Settings to see these words underlined as you read.</p>
<dl class="glossary">
{chr(10).join(rows)}
</dl>
<p class="credit">Written by Claude (AI) for the Liber edition. Not yet reviewed by a person.</p>
</div>
</main>
</body>
</html>
"""
    with open(os.path.join(book, "glossary.html"), "w", encoding="utf-8") as f:
        f.write(page)
    print(f"{len(items)} words -> books/{name}/layers/glossary.json, books/{name}/glossary.html")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
