#!/usr/bin/env python3
"""Convert a Standard Ebooks source repository into a Liber source package.

Usage: python3 tools/se2liber.py <standard-ebooks-repo> <output-folder> <book-config.json>

Standard Ebooks texts are CC0. Per the Liber converter rule, only the text and
metadata are used: never Standard Ebooks covers, CSS or images.

This is a one-time bootstrap. Once a book is converted, the Liber folder is the
source of truth: paragraph IDs are permanent, so edit the folder, not the input.

Licence: MIT (see LICENSE). Python 3 standard library only.
"""
import json
import re
import sys
import xml.etree.ElementTree as ET
from html import escape
from pathlib import Path

XHTML = "{http://www.w3.org/1999/xhtml}"
EPUB_TYPE = "{http://www.idpf.org/2007/ops}type"

# Standard Ebooks semantics -> plain Liber class names
CLASS_MAP = {
    "z3998:letter": "letter",
    "z3998:salutation": "salutation",
    "z3998:valediction": "valediction",
    "z3998:signature": "signature",
    "z3998:postscript": "postscript",
    "se:letter.dateline": "dateline",
}
# Elements that are highlightable blocks and get a paragraph ID
ID_BLOCKS = {"p", "blockquote", "li", "table", "figure"}
KEEP_INLINE = {"em", "i", "b", "strong", "abbr", "span", "br", "a", "sup", "sub", "time", "td", "th"}
KEEP_BLOCK = {"hr", "p", "blockquote", "header", "footer", "ul", "ol", "li", "table", "tbody", "thead", "tr"}


def classes_for(el):
    types = (el.get(EPUB_TYPE) or "").split()
    return sorted({CLASS_MAP[t] for t in types if t in CLASS_MAP})


def to_roman(n):
    vals = [(1000, "M"), (900, "CM"), (500, "D"), (400, "CD"), (100, "C"), (90, "XC"),
            (50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")]
    out = ""
    for v, s in vals:
        while n >= v:
            out += s
            n -= v
    return out


class ChapterWriter:
    def __init__(self, num):
        self.num = num
        self.block = 0
        self.words = 0

    def next_id(self):
        self.block += 1
        return f"c{self.num:03d}-p{self.block:04d}"

    def text(self, s):
        if s is None:
            return ""
        return escape(re.sub(r"\s+", " ", s), quote=False)

    def render(self, el, depth):
        tag = el.tag.replace(XHTML, "")
        attrs = []
        if tag in ID_BLOCKS:
            attrs.append(("id", self.next_id()))
        cls = classes_for(el)
        if cls:
            attrs.append(("class", " ".join(cls)))
        if tag == "time" and el.get("datetime"):
            attrs.append(("datetime", el.get("datetime")))
        if tag == "a" and el.get("href"):
            attrs.append(("href", el.get("href")))
        if tag not in KEEP_INLINE | KEEP_BLOCK:
            raise ValueError(f"chapter {self.num}: unhandled element <{tag}>")
        open_tag = "<" + tag + "".join(f' {k}="{escape(v)}"' for k, v in attrs) + ">"
        if tag == "br":
            return "<br>"
        if tag == "hr":
            return '<hr class="break">'
        if tag in KEEP_BLOCK and tag != "p" and tag != "li":
            # container block: children on their own lines
            pad = "  " * depth
            inner = "".join(
                f"\n{pad}  " + self.render(c, depth + 1) for c in el
            )
            return f"{open_tag}{inner}\n{pad}</{tag}>"
        # leaf block or inline: mixed content
        s = self.text(el.text)
        for c in el:
            s += self.render(c, depth) + self.text(c.tail)
        if tag in ("td", "th"):
            s = s.strip()
        if tag == "p":
            s = s.strip()
            self.words += len(re.sub(r"<[^>]+>", "", s).split())
        return f"{open_tag}{s}</{tag}>"


def page(lang, title, body, extra_head=""):
    return (
        "<!doctype html>\n"
        f'<html lang="{lang}">\n'
        "<head>\n"
        '<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        f"<title>{escape(title)}</title>\n"
        '<link rel="stylesheet" href="style.css">\n'
        f"{extra_head}"
        '<script src="liber.js" defer></script>\n'
        "</head>\n"
        f"<body>\n{body}\n</body>\n</html>\n"
    )


def nav(prev_file, next_file, where):
    prev_link = (f'<a href="{prev_file}" rel="prev">‹ Previous</a>' if prev_file
                 else '<span></span>')
    next_link = (f'<a href="{next_file}" rel="next">Next ›</a>' if next_file
                 else '<span class="the-end">The end</span>' if where == "bottom" else '<span></span>')
    return (f'<nav class="chapter-nav {where}" aria-label="Chapters">'
            f'{prev_link}<a href="index.html">Contents</a>{next_link}</nav>')


def index_page(cfg, chapters):
    """Cover + working table of contents + about this edition."""
    authors = " and ".join(a["name"] for a in cfg["authors"] if a.get("role", "author") == "author")
    translators = " and ".join(a["name"] for a in cfg["authors"] if a.get("role") == "translator")
    parts = cfg.get("_parts") or [{"title": None, "from": 1, "to": len(chapters)}]
    toc = []
    for part in parts:
        items = []
        for n in range(part["from"], part["to"] + 1):
            c = chapters[n - 1]
            items.append(
                f'      <li><a href="{c["file"]}"><span class="toc-title">{c["title"]}</span>'
                + (f' <span class="toc-sub">{escape(c["subtitle"], quote=False)}</span>' if c.get("subtitle") else "")
                + '</a></li>')
        heading = f'    <h3>{escape(part["title"])}</h3>\n' if part["title"] else ""
        toc.append(f'  <section class="part">\n{heading}    <ol start="{part["from"]}">\n'
                   + "\n".join(items) + "\n    </ol>\n  </section>")
    cover = (f'  <img class="cover" src="{cfg["cover"]}" alt="{escape(cfg["title"])}, '
             f'by {escape(authors)}">\n' if cfg.get("cover") else "")
    trans_line = (f'  <p class="book-meta">Translated by {escape(translators)}</p>\n'
                  if translators else "")
    about = "\n".join(f"    <p>{p}</p>" for p in cfg.get("_about", []))
    extras = ("  <p class=\"extras-links\">" + "".join(
        f'<a href="{x["file"]}">{escape(x["title"])}</a>' for x in cfg["extras"]) + "</p>\n"
              if cfg.get("extras") else "")
    body = (
        '<main class="title-page">\n<div class="flow">\n'
        '<header class="book-head">\n'
        f"{cover}"
        f'  <h1 class="book-title">{escape(cfg["title"])}</h1>\n'
        f'  <p class="book-author">{escape(authors)}</p>\n'
        f"{trans_line}"
        f'  <p class="book-meta">First published {cfg.get("published", "")} · '
        f'{len(chapters)} chapters</p>\n'
        f'  <p><a class="start" href="{chapters[0]["file"]}">Start reading</a></p>\n'
        f"{extras}"
        "</header>\n"
        '<nav class="toc" aria-label="Contents">\n  <h2>Contents</h2>\n'
        + "\n".join(toc) + "\n</nav>\n"
        '<section class="about">\n  <h2>About this edition</h2>\n'
        f"{about}\n</section>\n</div>\n</main>"
    )
    return page(cfg["language"], cfg["title"], body,
                f'<link rel="next" href="{chapters[0]["file"]}">\n')


def main(src, out, config_path):
    src, out = Path(src), Path(out)
    cfg = json.loads(Path(config_path).read_text(encoding="utf-8"))
    text_dir = src / "src" / "epub" / "text"
    files = sorted(text_dir.glob("chapter-*.xhtml"),
                   key=lambda p: int(re.search(r"(\d+)", p.stem).group(1)))
    out.mkdir(parents=True, exist_ok=True)
    lang = cfg["language"]
    chapters = []
    for i, f in enumerate(files, start=1):
        tree = ET.parse(f)
        section = tree.getroot().find(f"{XHTML}body/{XHTML}section")
        w = ChapterWriter(i)
        blocks = []
        sub = None
        for el in section:
            tag = el.tag.replace(XHTML, "")
            if tag in ("h2", "h3"):
                continue  # replaced by our own heading
            if tag == "header":
                # <header><h2>I</h2><p epub:type="se:bridgehead">In which…</p></header>
                for c in el:
                    if "se:bridgehead" in (c.get(EPUB_TYPE) or ""):
                        sub = re.sub(r"\s+", " ", "".join(c.itertext())).strip()
                continue
            blocks.append("  " + w.render(el, 1))
        title = f"Chapter {i}"
        fname = f"ch-{i:03d}.html"
        ch = {"file": fname, "title": title, "words": w.words,
              "_blocks": blocks, "_roman": to_roman(i)}
        if sub:
            ch["subtitle"] = sub
        chapters.append(ch)
    for idx, ch in enumerate(chapters):
        i = idx + 1
        prev_file = chapters[idx - 1]["file"] if idx > 0 else None
        next_file = chapters[idx + 1]["file"] if idx + 1 < len(chapters) else None
        sub = (f' <span class="sub">{escape(ch["subtitle"], quote=False)}</span>'
               if ch.get("subtitle") else "")
        heading = (f'  <h1 id="c{i:03d}-h"><span class="label">Chapter</span> '
                   f'{ch["_roman"]}{sub}</h1>')
        body = (nav(prev_file, next_file, "top") + "\n"
                f'<main>\n<section class="chapter" id="c{i:03d}">\n'
                + heading + "\n" + "\n".join(ch["_blocks"]) +
                "\n</section>\n</main>\n" + nav(prev_file, next_file, "bottom"))
        extra = "" if prev_file else '<link rel="prev" href="index.html">\n'
        if prev_file:
            extra += f'<link rel="prev" href="{prev_file}">\n'
        if next_file:
            extra += f'<link rel="next" href="{next_file}">\n'
        title = f'{ch["title"]} · {cfg["title"]}'
        (out / ch["file"]).write_text(page(lang, title, body, extra), encoding="utf-8")

    manifest = {k: v for k, v in cfg.items() if not k.startswith("_")}
    manifest["chapters"] = [{k: v for k, v in c.items() if not k.startswith("_")}
                            for c in chapters]
    (out / "book.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
                                   encoding="utf-8")
    (out / "index.html").write_text(index_page(cfg, chapters), encoding="utf-8")
    total = sum(c["words"] for c in chapters)
    print(f"{len(chapters)} chapters, {total} words -> {out}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
