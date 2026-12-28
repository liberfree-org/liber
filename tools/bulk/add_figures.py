#!/usr/bin/env python3
"""Put back the pictures a story prints in its own text (a plan, a map, a note in someone's hand, a bar of music)
in a book that was converted from Standard Ebooks without them.

Usage: python3 tools/bulk/add_figures.py <unpacked-epub-folder> <book-folder> [--dry]

For a new title, add the slug to PICTURES_IN_TEXT in tools/queue/liberq.py before converting instead. This script is
for books whose IDs are already locked: it changes no existing block. Pictures inside a sentence
or an endnote, or with no single place in our text, are listed at the end ("by hand"). Each picture goes in after the block it follows in
the source (or right above its caption), as <figure id="cNNN-pNNNN" class="photo"> with the chapter's next free ID. Safe to run again.
Then run tools/liber-pack.mjs and libercheck. Licence: MIT.
"""
import html, re, sys
from pathlib import Path

from PIL import Image

STYLE = "/* ---- Pictures in the text ---- */\n"
SKIP = re.compile(r"(titlepage|imprint|colophon|uncopyright|loi|halftitlepage)\.xhtml$")


def key(s):
    """Letters and digits only, so that quotes, spaces, and markup never matter."""
    return re.sub(r"[\W_]+", "", html.unescape(re.sub(r"<[^>]*>", "", s)))


def picture(src, out):
    """Copy a picture (the 2x file if there is one) on white; the same treatment as se_convert.py."""
    big = src.with_name(f"{src.stem}-2x{src.suffix}")
    pic = Image.open(big if big.exists() else src).convert("RGBA")
    flat = Image.new("RGB", pic.size, "white")
    flat.paste(pic, mask=pic.getchannel("A"))
    jpg = src.suffix.lower() in (".jpg", ".jpeg")
    name = f"images/{src.stem}.{'jpg' if jpg else 'png'}"
    (out / "images").mkdir(exist_ok=True)
    flat.save(out / name, quality=85) if jpg else flat.quantize(32).save(out / name)
    return name, *Image.open(src).size


def main(epub, book, dry=False):
    chapters = {p: p.read_text(encoding="utf-8") for p in sorted(book.glob("ch-*.html"))}
    added = 0
    for f in sorted((epub / "text").glob("*.xhtml")):
        if SKIP.search(f.name):
            continue
        body = f.read_text(encoding="utf-8").split("<body", 1)[1]
        whole = set(re.findall(r"<img\b[^>]*>", "".join(re.findall(r"<figure\b.*?</figure>|<p\b[^>]*>\s*<img[^>]*>\s*</p>", body, re.S))))
        for i in re.findall(r"<img\b[^>]*>", body):
            if i not in whole or "endnotes" in f.name:
                print(f"{book.name}: by hand: {f.name}: {i[:110]}")
        if "endnotes" in f.name:
            continue
        for m in re.finditer(r"<figure\b.*?</figure>|<p\b[^>]*>\s*<img[^>]*>\s*</p>", body, re.S):
            imgs = re.findall(r"<img\b[^>]*>", m[0])
            if not imgs:
                continue
            before = re.sub(r"<figure\b.*?</figure>", "", body[: m.start()].split(">", 1)[1], flags=re.S)
            tail = key(before)[-90:]
            hits = []
            if not tail:    # a frontispiece: the first thing in the first chapter of the story
                p = next(p for p, x in chapters.items() if re.search(r'id="c\d+-p\d+"', x)
                         and not re.search(r"<h1[^>]*>(Dedication|Epigraph|Preface|Foreword)", x))
                first = next(n for n, x in enumerate(chapters[p].split("\n")) if re.search(r'id="c\d+-p\d+"', x))
                hits.append((p, first - 1))
            for p, s in chapters.items():
                lines, seen = s.split("\n"), ""
                for n, line in enumerate(lines if tail else []):
                    if "<h1" in line or "<h2" in line or re.search(r'id="c\d+-p\d+"', line):
                        seen += key(line)
                        if key(line) and seen.endswith(tail):
                            hits.append((p, n))
            if len(hits) != 1:
                print(f"{book.name}: by hand: {f.name}: {len(hits)} places for {imgs[0][:90]}")
                continue
            p, n = hits[0]
            lines = chapters[p].split("\n")
            parts = []
            for i in imgs:
                src = (epub / "text" / re.search(r'src="([^"]*)"', i)[1]).resolve()
                alt = re.search(r'alt="([^"]*)"', i)
                name, w, h = picture(src, book) if not dry else (f"images/{src.name}", 0, 0)
                parts.append(f'<img src="{name}" alt="{alt[1] if alt else ""}" width="{w}" height="{h}">')
            if parts[0].split(" alt=")[0] in chapters[p]:
                continue
            while n + 1 < len(lines) and lines[n + 1].lstrip().startswith("<figure"):
                n += 1      # two pictures after the same block keep their order
            c = re.search(r"\d+", p.name)[0]
            free = max((int(x) for x in re.findall(rf'id="c{c}-p(\d+)"', chapters[p])), default=0) + 1
            if "<figcaption" in m[0]:   # the converter kept the caption as a block: the picture goes right above it
                n = next((k - 1 for k in range(n + 1, min(n + 4, len(lines))) if 'class="caption"' in lines[k]), n)
            lines.insert(n + 1, f'  <figure id="c{c}-p{free:04d}" class="photo">{"".join(parts)}</figure>')
            chapters[p] = "\n".join(lines)
            added += 1
            print(f"{book.name}: {p.name} c{c}-p{free:04d} after: …{re.sub('<[^>]*>', '', lines[n])[-70:]}")
    if added and not dry:
        for p, s in chapters.items():
            p.write_text(s, encoding="utf-8")
        css = book / "style.css"
        if "figure.photo" not in css.read_text(encoding="utf-8"):
            with open(css, "a", encoding="utf-8") as o:
                o.write(STYLE + Path("tools/imagebook/figures.css").read_text(encoding="utf-8"))
    print(f"{book.name}: {added} pictures")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), "--dry" in sys.argv)
