#!/usr/bin/env python3
"""First build of The Book, Re-bound: an original Liber book about Liber.

Usage: python3 tools/the-book-re-bound/build.py

Turns text/NN.md (one file per chapter, a tiny Markdown subset) into
books/the-book-re-bound/: chapters with paragraph IDs, index.html and book.json.
Then run tools/liber-layers.py for the layers and extra pages.

Like every Liber converter, this is for the first build only. Once the book is
published its paragraph IDs are frozen (catalog/ids/the-book-re-bound.ids.json):
after that, edit the HTML in books/the-book-re-bound/ directly, or make sure a
rebuild keeps every ID (libercheck fails if one vanishes).

Markup: "# Label | Title" first line; "## Heading"; blank lines between
paragraphs; ``` fenced code; "::try text" a Try-it paragraph; *em*, **strong**,
`code`, [text](href).

Licence: MIT (see LICENSE). The text it builds is CC BY 4.0.
"""
import html
import json
import re
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
BOOK = REPO / "books" / "the-book-re-bound"
CONF = json.loads((HERE / "book.config.json").read_text(encoding="utf-8"))
TITLE = CONF["title"]
LANG = CONF["language"]


def smart(s):
    """Curly quotes and apostrophes outside code."""
    s = re.sub(r'(^|[\s(\[—])"', r"\1“", s)
    s = s.replace('"', "”")
    s = re.sub(r"(^|[\s(\[—])'", r"\1‘", s)
    return s.replace("'", "’")


def inline(s):
    out, pos = [], 0
    for m in re.finditer(r"`([^`]+)`", s):
        out.append(inline_text(s[pos:m.start()]))
        out.append("<code>" + html.escape(m.group(1), quote=False) + "</code>")
        pos = m.end()
    out.append(inline_text(s[pos:]))
    return "".join(out)


def inline_text(s):
    links = []

    def keep(m):
        links.append((m.group(1), m.group(2)))
        return f"\x00{len(links) - 1}\x00"
    s = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", keep, s)
    s = smart(html.escape(s, quote=False))
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"\*(.+?)\*", r"<em>\1</em>", s)

    def back(m):
        text, href = links[int(m.group(1))]
        ext = href.startswith("http")
        attrs = f' href="{html.escape(href)}"' + (' rel="noopener"' if ext else "")
        return f"<a{attrs}>{smart(html.escape(text, quote=False))}</a>"
    return re.sub(r"\x00(\d+)\x00", back, s)


def words(s):
    return len(re.findall(r"[\w’'-]+", re.sub(r"<[^>]+>", " ", s)))


def parse(path, n):
    lines = path.read_text(encoding="utf-8").split("\n")
    head = lines[0][2:]
    label, title = [x.strip() for x in head.split("|")]
    blocks, buf, code, in_code = [], [], [], False
    for line in lines[1:]:
        if line.startswith("```"):
            if in_code:
                blocks.append(("pre", "\n".join(code)))
                code, in_code = [], False
            else:
                in_code = True
            continue
        if in_code:
            code.append(line)
            continue
        if not line.strip():
            if buf:
                blocks.append(("p", " ".join(buf)))
                buf = []
            continue
        if line.startswith("## "):
            blocks.append(("h2", line[3:].strip()))
        elif line.startswith("::try "):
            blocks.append(("try", line[6:].strip()))
        else:
            buf.append(line.strip())
    if buf:
        blocks.append(("p", " ".join(buf)))
    return label, title, blocks


def chapter_html(n, label, title, blocks, prev, nxt, last):
    c = f"c{n:03d}"
    body, p, h, wc = [], 0, 1, words(title)
    for kind, text in blocks:
        if kind == "h2":
            h += 1
            body.append(f'  <h2 id="{c}-h{h}">{inline(text)}</h2>')
            continue
        p += 1
        pid = f"{c}-p{p:04d}"
        if kind == "pre":
            body.append(f'  <pre id="{pid}"><code>{html.escape(text, quote=False)}</code></pre>')
        elif kind == "try":
            body.append(f'  <p id="{pid}" class="try"><span class="try-label">Try it</span> {inline(text)}</p>')
            wc += words(inline(text)) + 2
            continue
        else:
            body.append(f'  <p id="{pid}">{inline(text)}</p>')
        wc += words(inline(text)) if kind == "p" else words(text)
    prev_a = f'<a href="{prev}" rel="prev">‹ Previous</a>'
    top_prev = f'<a href="{prev}" rel="prev">‹ Previous</a>' if prev != "index.html" else "<span></span>"
    next_a = f'<a href="{nxt}" rel="next">Next ›</a>' if not last else '<span class="the-end">The end</span>'
    top_next = f'<a href="{nxt}" rel="next">Next ›</a>' if not last else "<span></span>"
    links = f'<link rel="prev" href="{prev}">\n' + (f'<link rel="next" href="{nxt}">\n' if not last else "")
    doc = f"""<!doctype html>
<html lang="{LANG}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(label)}: {html.escape(title)} · {html.escape(TITLE)}</title>
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="book.css">
{links}<script src="liber.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Chapters">{top_prev}<a href="index.html">Contents</a>{top_next}</nav>
<main>
<section class="chapter" id="{c}">
  <h1 id="{c}-h"><span class="label">{html.escape(label)}</span> <span class="sub">{inline(title)}</span></h1>
{chr(10).join(body)}
</section>
</main>
<nav class="chapter-nav bottom" aria-label="Chapters">{prev_a}<a href="index.html">Contents</a>{next_a}</nav>
</body>
</html>
"""
    return doc, wc


def main():
    BOOK.mkdir(parents=True, exist_ok=True)
    files = sorted((HERE / "text").glob("*.md"))
    chapters, toc = [], []
    parts = {p["from"]: p["title"] for p in CONF["parts"]}
    for i, f in enumerate(files, 1):
        label, title, blocks = parse(f, i)
        prev = "index.html" if i == 1 else f"ch-{i - 1:03d}.html"
        nxt = f"ch-{i + 1:03d}.html"
        doc, wc = chapter_html(i, label, title, blocks, prev, nxt, i == len(files))
        (BOOK / f"ch-{i:03d}.html").write_text(doc, encoding="utf-8")
        chapters.append({"file": f"ch-{i:03d}.html", "title": label, "subtitle": re.sub(r"[*`]", "", title), "words": wc})
        if i in parts:
            toc.append(f'    <li class="toc-part">{html.escape(parts[i])}</li>')
        toc.append(f'    <li><a href="ch-{i:03d}.html"><span class="toc-title">{html.escape(label)}</span> '
                   f'<span class="toc-sub">{inline(title)}</span></a></li>')

    manifest = {k: CONF[k] for k in ["liber", "id", "title", "subtitle", "authors", "language", "published"]}
    manifest["edition"] = CONF["edition"]
    for k in ["fiction", "rights", "rightsNote", "ai", "aiNote", "source", "cover", "coverArt", "parts", "layers", "extras"]:
        if k in CONF:
            manifest[k] = CONF[k]
    manifest["chapters"] = chapters
    (BOOK / "book.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    extras = "".join(f'<a href="{e["file"]}">{html.escape(e["title"])}</a>' for e in CONF["extras"])
    about = "\n".join(f"    <p>{p}</p>" for p in CONF["about"])
    index = f"""<!doctype html>
<html lang="{LANG}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(TITLE)}</title>
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="book.css">
<link rel="next" href="ch-001.html">
<script src="liber.js" defer></script>
</head>
<body>
<main class="title-page">
<div class="flow">
<header class="book-head">
  <img class="cover" src="images/cover.jpg" width="1200" height="1800" alt="{html.escape(TITLE)}: {html.escape(CONF['subtitle'])}">
  <h1 class="book-title">{html.escape(TITLE)}</h1>
  <p class="book-subtitle">{html.escape(CONF['subtitle'])}</p>
  <p class="book-author">Designed by Charles Stack, written by Claude (AI) for the Liber project</p>
  <p class="book-meta">First published {CONF['published']} · {len(files)} chapters · <span class="ai-flag">AI-written</span></p>
  <p><a class="start" href="ch-001.html">Start reading</a></p>
  <p class="extras-links">{extras}</p>
</header>
<nav class="toc" aria-label="Contents">
  <h2>Contents</h2>
  <ol class="toc-list">
{chr(10).join(toc)}
  </ol>
</nav>
<section class="about">
  <h2>About this edition</h2>
{about}
</section>
</div>
</main>
</body>
</html>
"""
    (BOOK / "index.html").write_text(index, encoding="utf-8")
    (BOOK / "mimetype").write_text("application/vnd.liber+zip", encoding="utf-8")
    shutil.copy(REPO / "books/pride-and-prejudice/liber.js", BOOK / "liber.js")
    shutil.copy(REPO / "books/night-and-day/style.css", BOOK / "style.css")
    shutil.copy(HERE / "book.css", BOOK / "book.css")
    if not (BOOK / "map").exists():
        shutil.copytree(REPO / "books/around-the-world-in-eighty-days/map", BOOK / "map")
    print(f"{len(files)} chapters, {sum(c['words'] for c in chapters)} words")


if __name__ == "__main__":
    main()
