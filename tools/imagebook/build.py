#!/usr/bin/env python3
"""Image-first books, step 2: proofread config + cropped figures -> Liber package.

  build.py <config.json> <work> <out-book-dir>

A figure is a block like a paragraph: <figure id="c004-p0002"> with <img alt> and
<figcaption>, numbered in the same sequence as the chapter's paragraphs, so shared
links, layers and the ID lock treat a plate exactly like a paragraph (Spec: Pictures
as content). Lesson headings get heading IDs (c004-h01).

Line art (handwriting, engravings) is whitened grey-scale WebP, 2400 px wide: sharp
when zoomed on a phone, about 100 KB a plate. Photographs keep their greys (1600 px).
"""
import html, json, os, re, sys
from PIL import Image

PLATE_W, PHOTO_W, Q = 2400, 1600, 70
esc = lambda s: html.escape(s, quote=True)

def words(s): return len(re.sub(r"<[^>]+>", " ", s).split())

def encode(work, out, f):
    src = Image.open(os.path.join(work, "figures", f["name"] + ".png"))
    w = PHOTO_W if f.get("photo") else PLATE_W
    if src.width > w: src = src.resize((w, round(src.height * w / src.width)), Image.LANCZOS)
    path = os.path.join(out, "images", f["name"] + ".webp")
    src.save(path, "WEBP", quality=Q + (5 if f.get("photo") else 0), method=6)
    return src.size

def page(cfg, title, body, prev, nxt, first=False):
    lang = cfg["language"]
    nav = lambda where: (f'<nav class="chapter-nav {where}" aria-label="Chapters">'
        + (f'<a href="{prev}" rel="prev">‹ Previous</a>' if prev and prev != "index.html" else "<span></span>")
        + '<a href="index.html">Contents</a>'
        + (f'<a href="{nxt}" rel="next">Next ›</a>' if nxt else '<span class="the-end">The end</span>') + "</nav>")
    return f"""<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)} · {esc(cfg["title"])}</title>
<link rel="stylesheet" href="style.css">
<link rel="prev" href="{prev}">
{f'<link rel="next" href="{nxt}">' if nxt else ""}
<script src="liber.js" defer></script>
</head>
<body>
{nav("top")}
<main>
{body}
</main>
{nav("bottom")}
</body>
</html>
"""

def build(cfgfile, work, out):
    cfg = json.load(open(cfgfile))
    os.makedirs(os.path.join(out, "images"), exist_ok=True)
    chapters, toc = [], []
    nch = len(cfg["chapters"])
    first_fig = None
    for i, ch in enumerate(cfg["chapters"], 1):
        c = f"c{i:03d}"
        parts = [f'<section class="chapter" id="{c}">', f'  <h1 id="{c}-h">{esc(ch["title"])}</h1>']
        p = h = 0; figs = 0; w = 0; lazy = False
        for it in ch["items"]:
            if "h" in it or "h2" in it:
                h += 1
                parts.append(f'  <h2 id="{c}-h{h:02d}">{esc(it.get("h") or it.get("h2"))}</h2>')
            elif "p" in it:
                p += 1; w += words(it["p"])
                parts.append(f'  <p id="{c}-p{p:04d}">{esc(it["p"])}</p>')
            elif "note" in it:   # editor's note: says so, and is a paragraph like any other (shareable, locked)
                p += 1; w += words(it["note"])
                parts.append(f'  <p class="ed-note" id="{c}-p{p:04d}"><span class="ed-label">Editor’s note.</span> {esc(it["note"])}</p>')
            elif "figure" in it:
                f = it["figure"]; p += 1; figs += 1
                width, height = encode(work, out, f)
                first_fig = first_fig or f["name"]
                kind = "photo" if f.get("photo") else "plate lineart"
                parts.append(f'  <figure class="{kind}" id="{c}-p{p:04d}">'
                             f'<img src="images/{f["name"]}.webp" width="{width}" height="{height}" alt="{esc(f["alt"])}"'
                             f'>'
                             f'<figcaption>{esc(f["caption"])}</figcaption></figure>')
                lazy = True
        # A lesson heading stays on the same page as its plate (break-after alone is not kept in columns).
        joined = []
        for x in parts:
            if x.startswith("  <figure") and joined and joined[-1].startswith("  <h2"):
                joined[-1] = '  <div class="keep">' + joined[-1].strip() + x.strip() + "</div>"
            else: joined.append(x)
        parts = joined
        parts.append("</section>")
        fn = f"ch-{i:03d}.html"
        prev = "index.html" if i == 1 else f"ch-{i-1:03d}.html"
        nxt = f"ch-{i+1:03d}.html" if i < nch else None
        open(os.path.join(out, fn), "w").write(page(cfg, ch["title"], "\n".join(parts), prev, nxt))
        entry = {"file": fn, "title": ch["title"], "words": w}
        if figs: entry["figures"] = figs
        chapters.append(entry)
        sub = f'<span class="toc-sub">{esc(ch["sub"])}</span>' if ch.get("sub") else ""
        toc.append(f'    <li><a href="{fn}"><span class="toc-title">{esc(ch["title"])}</span>{sub}</a></li>')

    a = cfg["authors"][0]
    book = {
        "liber": "0.1",
        "id": f"urn:liber:{cfg['slug']}:{cfg.get('archive', cfg['slug'])}",
        "title": cfg["title"], "subtitle": cfg.get("subtitle"),
        "authors": [{"name": x["name"], "role": x["role"]} for x in cfg["authors"]],
        "language": cfg["language"], "published": cfg["published"],
        "publisher": cfg.get("publisher"),
        "edition": cfg.get("edition", "2026-12-11"),
        "rights": "public-domain", "source": cfg["source"],
        "rights_check": cfg["rights_check"],
        "kind": "image-first",
        "descriptions": cfg.get("descriptions"),
        "chapters": chapters,
    }
    old = os.path.join(out, "book.json")
    if os.path.exists(old):   # keep what other tools added (cover, coverArt, layers)
        prev_book = json.load(open(old))
        for k in ("cover", "coverArt", "layers"):
            if k in prev_book: book[k] = prev_book[k]
    book = {k: v for k, v in book.items() if v is not None}
    json.dump(book, open(old, "w"), indent=2, ensure_ascii=False)

    cover = (f'  <img class="cover" src="{book["cover"]}" width="1200" height="1800" alt="{esc(cfg["title"])}, by {esc(a["name"])}">\n'
             if book.get("cover") else "")
    d = cfg.get("descriptions") or {}
    index = f"""<!doctype html>
<html lang="{cfg["language"]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(cfg["title"])}</title>
<link rel="stylesheet" href="style.css">
<link rel="next" href="ch-001.html">
<script src="liber.js" defer></script>
</head>
<body>
<main class="title-page">
<div class="flow">
<header class="book-head">
{cover}  <h1 class="book-title">{esc(cfg["title"])}</h1>
{f'  <p class="book-subtitle">{esc(cfg["subtitle"])}</p>' if cfg.get("subtitle") else ""}
  <p class="book-author">{esc(a["name"])}</p>
  <p class="book-meta">First published {esc(cfg["published"])}{f" by {esc(cfg['publisher'])}" if cfg.get("publisher") else ""}</p>
  <p><a class="start" href="ch-001.html">Start reading</a></p>
</header>
<nav class="toc" aria-label="Contents">
  <h2>Contents</h2>
  <ol class="toc-list">
{chr(10).join(toc)}
  </ol>
</nav>
<section class="about">
  <h2>About this edition</h2>
  <p>A free Liber edition, made from <a href="{esc(cfg["source"])}">the scan on the Internet Archive</a>. {esc(cfg.get("sourceNote", ""))} Public domain.</p>
  <p>Every plate is a picture with its own link: tap one to see it full size, or share it like a paragraph. The text was read from the scan by machine and checked by eye; chapter groupings are this edition’s, the lessons and their numbers are the author’s.</p>
{f'  <p class="ai-label">{esc(d["by"])}</p>' if d.get("by") else ""}
</section>
</div>
</main>
</body>
</html>
"""
    open(os.path.join(out, "index.html"), "w").write(index)
    print(f"{out}: {nch} chapters, {sum(c.get('figures', 0) for c in chapters)} figures, {sum(c['words'] for c in chapters)} words", file=sys.stderr)

if __name__ == "__main__":
    if len(sys.argv) != 4: sys.exit(__doc__)
    build(*sys.argv[1:])
