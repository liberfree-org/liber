#!/usr/bin/env python3
"""Build a book's layers and extra pages from editor-friendly sources.

Usage: python3 tools/liber-layers.py <book-folder> <sources-folder>

Layers sit on top of the text, never inside it. Each one is a JSON file in
<book>/layers/ whose items point at paragraph IDs ("at": "c034-p0012"). The
sources say "chapter 34, the paragraph containing this phrase", so editors never
type IDs; this tool finds the paragraph, checks the phrase is there once, and
writes the IDs out. It fails loudly if a phrase is missing.

Sources (all optional):
  notes.json     popup notes:   [chapter, phrase, note]
  plates.json    illustrations: [chapter, phrase, image file, slug, caption]
  people.json    who's who, families and marriages (also builds people.html)
  timeline.json  events:        [when, chapter, phrase or null, text]  (builds timeline.html)

Images are resized with Pillow (pip install pillow): a thumbnail and a
full-size copy go to <book>/images/plates/.

Licence: MIT (see LICENSE).
"""
import html
import json
import re
import sys
from pathlib import Path

LAYER_VERSION = "0.1"
P_RE = re.compile(r'<(p|h1)\s+id="([^"]+)"[^>]*>(.*?)</\1>', re.S)


def load_chapter(book, n):
    text = (book / f"ch-{n:03d}.html").read_text(encoding="utf-8")
    out = []
    for m in P_RE.finditer(text):
        raw = html.unescape(m.group(3))
        plain = re.sub(r"<[^>]+>", "", raw)
        segments = [html.unescape(s) for s in re.split(r"<[^>]+>", m.group(3))]
        out.append((m.group(2), plain, segments))
    return out


CACHE = {}


def find(book, ch, phrase, single_node=True):
    """Return the ID of the first paragraph in chapter `ch` containing `phrase`."""
    if ch not in CACHE:
        CACHE[ch] = load_chapter(book, ch)
    if phrase is None:
        return f"c{ch:03d}-h"
    variants = [phrase, phrase.replace("'", "’")]
    for pid, plain, segments in CACHE[ch]:
        for v in variants:
            if single_node and any(v in s for s in segments):
                return pid, v
            if not single_node and v in plain:
                return pid, v
    raise SystemExit(f"chapter {ch}: phrase not found{' in one piece' if single_node else ''}: {phrase!r}")


def header(src, kind):
    keep = ("id", "title", "description", "by", "ai", "licence")
    h = {"liber-layer": LAYER_VERSION, "kind": kind}
    h.update({k: src[k] for k in keep if k in src})
    return h


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def build_notes(book, src):
    items = []
    for ch, phrase, text in src["notes"]:
        at, quote = find(book, ch, phrase)
        items.append({"at": at, "quote": quote, "text": text})
    data = header(src, "notes")
    data["items"] = items
    write_json(book / "layers" / "notes.json", data)
    return len(items)


def build_plates(book, src, src_dir):
    from PIL import Image  # only needed for this layer
    out_dir = book / "images" / "plates"
    out_dir.mkdir(parents=True, exist_ok=True)
    items = []
    for ch, phrase, image, slug, caption in src["plates"]:
        at, _ = find(book, ch, phrase, single_node=False)
        im = Image.open(src_dir / "plates" / image).convert("RGB")
        full = im.copy()
        full.thumbnail((1600, 1600))
        full.save(out_dir / f"{slug}.jpg", quality=82, optimize=True, progressive=True)
        thumb = im.copy()
        thumb.thumbnail((640, 640))
        thumb.save(out_dir / f"{slug}-thumb.jpg", quality=78, optimize=True)
        items.append({"at": at, "full": f"images/plates/{slug}.jpg",
                      "thumb": f"images/plates/{slug}-thumb.jpg",
                      "w": full.width, "h": full.height, "caption": caption})
    data = header(src, "plates")
    data["items"] = items
    write_json(book / "layers" / "plates.json", data)
    return len(items)


def name_regex(names):
    return re.compile(r"\b(?:" + "|".join(n.replace(".", r"\.").replace(" ", r"\s+") for n in names) + r")\b")


def first_mentions(book, chapters, people):
    first = {}
    for n in range(1, chapters + 1):
        if n not in CACHE:
            CACHE[n] = load_chapter(book, n)
        for pid, plain, _ in CACHE[n]:
            for p in people:
                if p["id"] not in first and p["_re"].search(plain):
                    first[p["id"]] = (n, pid)
    return first


def page(title, nav, body, lang="en-GB"):
    return (
        "<!doctype html>\n"
        f'<html lang="{lang}">\n<head>\n<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        f"<title>{html.escape(title)}</title>\n"
        '<link rel="stylesheet" href="style.css">\n'
        '<script src="liber.js" defer></script>\n'
        f"</head>\n<body>\n{nav}\n<main>\n<div class=\"flow extra\">\n{body}\n</div>\n</main>\n</body>\n</html>\n"
    )


def extra_nav(here, prev, nxt):
    return (f'<nav class="chapter-nav top" aria-label="Pages"><a href="{prev[0]}">‹ {prev[1]}</a>'
            f'<span>{here}</span><a href="{nxt[0]}">{nxt[1]} ›</a></nav>')


def build_people(book, src, chapters, book_title):
    people = src["people"]
    for p in people:
        p["_re"] = name_regex(p["names"])
    first = first_mentions(book, chapters, people)
    by_id = {p["id"]: p for p in people}
    for p in people:
        if p["id"] in first:
            p["first"] = first[p["id"]][1]
    married = {}
    for m in src.get("marriages", []):
        married.setdefault(m["a"], []).append((m["b"], m["ch"]))
        married.setdefault(m["b"], []).append((m["a"], m["ch"]))

    def card(pid):
        p = by_id[pid]
        href = f'ch-{first[pid][0]:03d}.html#{first[pid][1]}' if pid in first else "#"
        wed = "".join(
            f' <span class="wed" data-ch="{ch}">m. <a href="#{o}">{html.escape(by_id[o]["name"])}</a></span>'
            for o, ch in married.get(pid, []))
        return (f'<span class="person" id="{pid}"><a href="{href}">{html.escape(p["name"])}</a>{wed}'
                f'<small>{html.escape(p["about"])}</small></span>')

    out = ['<h1 class="extra-title">Characters</h1>',
           f'<p class="lede">The characters of <cite>{html.escape(book_title)}</cite>, family by family. '
           'Tap a name to read the paragraph where that person first appears. '
           'Marriages stay hidden until you have read that far.</p>']
    for fam in src["families"]:
        out.append(f'<section class="family" id="fam-{fam["id"]}">')
        out.append(f'<h2>{html.escape(fam["title"])}</h2>')
        if fam.get("place"):
            out.append(f'<p class="place">{html.escape(fam["place"])}</p>')
        parents = fam.get("parents", [])
        if parents:
            out.append('<div class="couple">' + '<span class="amp">═</span>'.join(card(p) for p in parents) + "</div>")
        if fam.get("children"):
            cls = "tree" if parents else "tree flat"
            out.append(f'<ul class="{cls}">' + "".join(f"<li>{card(c)}</li>" for c in fam["children"]) + "</ul>")
        if fam.get("also"):
            out.append('<p class="also">Also: ' + "".join(card(a) for a in fam["also"]) + "</p>")
        if fam.get("note"):
            out.append(f'<p class="fam-note">{html.escape(fam["note"])}</p>')
        out.append("</section>")
    out.append(f'<p class="credit">{html.escape(src["by"])}</p>')
    (book / "people.html").write_text(
        page(f"Characters · {book_title}", extra_nav("Characters", ("index.html", "Contents"), ("timeline.html", "Timeline")),
             "\n".join(out)), encoding="utf-8")

    data = header(src, "people")
    data["items"] = [{k: v for k, v in p.items() if not k.startswith("_")} for p in people]
    data["families"] = src["families"]
    data["marriages"] = src.get("marriages", [])
    write_json(book / "layers" / "people.json", data)
    return len(people)


def build_timeline(book, src, book_title):
    items = []
    for when, ch, phrase, text in src["events"]:
        at = find(book, ch, phrase, single_node=False)
        at = at if isinstance(at, str) else at[0]
        items.append({"when": when, "ch": ch, "at": at, "text": text})
    rows = []
    for e in items:
        rows.append(f'<li data-ch="{e["ch"]}"><time>{html.escape(e["when"])}</time>'
                    f'<a href="ch-{e["ch"]:03d}.html#{e["at"]}">{html.escape(e["text"])}</a>'
                    f'<span class="ch">Chapter {e["ch"]}</span></li>')
    body = ('<h1 class="extra-title">Timeline</h1>\n'
            f'<p class="lede">What happens when, over about fifteen months. Tap an event to read it. '
            'Events after the furthest chapter you have read stay hidden.</p>\n'
            '<ol class="timeline">\n' + "\n".join(rows) + "\n</ol>\n"
            f'<p class="credit">{html.escape(src["by"])}</p>')
    (book / "timeline.html").write_text(
        page(f"Timeline · {book_title}", extra_nav("Timeline", ("people.html", "Characters"), ("index.html", "Contents")), body),
        encoding="utf-8")
    data = header(src, "timeline")
    data["items"] = items
    write_json(book / "layers" / "timeline.json", data)
    return len(items)


def main(book, src_dir):
    book, src_dir = Path(book), Path(src_dir)
    manifest = json.loads((book / "book.json").read_text(encoding="utf-8"))
    chapters = len(manifest["chapters"])
    title = manifest["title"]

    def src(name):
        p = src_dir / name
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None

    if (s := src("notes.json")):
        print("notes:", build_notes(book, s))
    if (s := src("plates.json")):
        print("plates:", build_plates(book, s, src_dir))
    if (s := src("people.json")):
        print("people:", build_people(book, s, chapters, title))
    if (s := src("timeline.json")):
        print("timeline events:", build_timeline(book, s, title))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
