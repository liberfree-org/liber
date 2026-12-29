#!/usr/bin/env python3
"""Convert any Standard Ebooks source repository into a Liber source package.

Usage: python3 tools/bulk/se_convert.py <se-repo> <out-folder> <catalog-entry.json>

The general successor to tools/se2liber.py, built for the bulk pipeline. It follows
the book's spine instead of assuming chapter-*.xhtml, and handles front matter,
parts, nested sections, poems, plays (table dialogue -> one shareable line per
speech) and endnotes (-> notes.html with working links both ways).

Rules: Standard Ebooks is CC0 but Liber uses its TEXT AND METADATA ONLY: no covers,
CSS, fonts or images (images are dropped and counted in the report).
Unknown markup never crashes the run: it is kept as plain text and reported.

Licence: MIT. Python 3 standard library only.
"""
import json, re, sys
import xml.etree.ElementTree as ET
from html import escape
from pathlib import Path

X = "{http://www.w3.org/1999/xhtml}"
T = "{http://www.idpf.org/2007/ops}type"
OPF = "{http://www.idpf.org/2007/opf}"
DC = "{http://purl.org/dc/elements/1.1/}"
SKIP = {"titlepage", "imprint", "halftitlepage", "colophon", "uncopyright", "loi", "toc", "endnotes"}
CLASS_MAP = {
    "z3998:letter": "letter", "z3998:salutation": "salutation", "z3998:valediction": "valediction",
    "z3998:signature": "signature", "z3998:postscript": "postscript", "se:letter.dateline": "dateline",
    "z3998:poem": "poem", "z3998:verse": "verse", "z3998:song": "verse", "z3998:hymn": "verse",
    "z3998:stage-direction": "direction", "z3998:persona": "persona", "noteref": "noteref",
    "epigraph": "epigraph", "z3998:drama": "drama", "se:bridgehead": "bridgehead",
}
ID_BLOCKS = {"p", "blockquote", "li", "table"}
INLINE = {"em", "i", "b", "strong", "abbr", "span", "a", "sup", "sub", "time", "q", "small",
          "code", "var", "s", "u", "dfn", "cite", "mark", "bdi", "data"}
BLOCK = {"p", "blockquote", "ul", "ol", "li", "table", "tbody", "thead", "tfoot", "tr", "td", "th",
         "footer", "dl", "dt", "dd", "pre", "address", "div"}
FRONT_TITLES = {"dedication": "Dedication", "epigraph": "Epigraph", "preface": "Preface",
                "introduction": "Introduction", "foreword": "Foreword", "prologue": "Prologue",
                "epilogue": "Epilogue", "afterword": "Afterword", "dramatis-personae": "Dramatis Personae"}


def tag(el):
    return el.tag.replace(X, "")


def types(el):
    return (el.get(T) or "").split()


def flat(el):
    """Plain text of an element, leaving out endnote marks (a heading "Inferno¹" is "Inferno")."""
    def text(e):
        if "noteref" in types(e):
            return e.tail or ""
        return (e.text or "") + "".join(text(c) for c in e) + (e.tail or "")
    inner = (el.text or "") + "".join(text(c) for c in el)
    return re.sub(r"\s+", " ", inner).strip()


class Report:
    def __init__(self):
        self.unknown, self.images, self.notes = {}, 0, []

    def add(self, what):
        self.unknown[what] = self.unknown.get(what, 0) + 1


class Unit:
    """One Liber chapter file."""
    def __init__(self, num, src, el, part):
        self.num, self.src, self.el, self.part = num, src, el, part
        self.file = f"ch-{num:03d}.html"
        self.block = 0
        self.words = 0
        self.kind = "chapter"


def heading_parts(el):
    """Return (label, title, subtitle) from a unit's own heading."""
    h = None
    for c in el:
        if tag(c) in ("header", "hgroup", "h1", "h2", "h3", "h4", "h5", "h6"):
            h = c
            break
    if h is None:
        return None, None, None, None
    if tag(h) == "header":
        inner = next((c for c in h if tag(c) in ("hgroup", "h2", "h3", "h4", "h5", "h6")), None)
        sub_p = [flat(c) for c in h if tag(c) == "p" and not types(c)]
        if inner is None:
            return None, None, None, h
        lab, tit, sub, _ = heading_parts_from(inner)
        return lab, tit, sub or (sub_p[0] if sub_p else None), h
    lab, tit, sub, _ = heading_parts_from(h)
    return lab, tit, sub, h


def header_text(el):
    """What a section's <header> holds besides its title and one plain subtitle line (those go in the <h1>)."""
    _, _, sub, h = heading_parts(el)
    if h is None or tag(h) != "header":
        return []
    return [c for c in h if tag(c) not in ("hgroup", "h1", "h2", "h3", "h4", "h5", "h6")
            and not (tag(c) == "p" and not types(c) and sub and flat(c) == sub)]


def heading_parts_from(h):
    if tag(h) == "hgroup":
        hs = [c for c in h]
        lab, tit, _, _ = heading_parts_from(hs[0])
        sub = " ".join(flat(c) for c in hs[1:]) or None
        if tit and not lab:
            return None, tit, sub, h
        return lab, tit, sub, h
    label = " ".join(flat(c) for c in h.iter() if "se:label" in types(c)) or None
    ordinal = " ".join(flat(c) for c in h.iter() if {"z3998:ordinal", "ordinal"} & set(types(c))) or None
    title_bits = [flat(c) for c in h if "title" in types(c) or "z3998:roman" not in types(c)
                  and "se:label" not in types(c) and "z3998:ordinal" not in types(c) and tag(c) == "span"]
    whole = flat(h)
    if label or ordinal:
        rest = whole
        for b in (label, ordinal):
            if b:
                rest = rest.replace(b, "", 1)
        rest = rest.strip(" :.—")
        return label, ordinal, rest or None, h
    return None, whole, None, h


class Book:
    def __init__(self, src, out, entry):
        self.src, self.out, self.entry = Path(src), Path(out), entry
        self.epub = self.src / "src" / "epub"
        self.r = Report()
        self.units, self.parts = [], []
        self.idmap = {}  # "file.xhtml#id" or "file.xhtml" -> liber file

    # ---- pass 1: structure
    def spine(self):
        for old, new in self.entry.get("fixes", []):   # slips and editors' asides in the source, each found once
            hits = [f for f in sorted((self.epub / "text").glob("*.xhtml")) if old in f.read_text(encoding="utf-8")]
            if len(hits) != 1 or hits[0].read_text(encoding="utf-8").count(old) != 1:
                sys.exit(f"fix not found exactly once: {old[:80]}")
            hits[0].write_text(hits[0].read_text(encoding="utf-8").replace(old, new), encoding="utf-8")
        opf = ET.parse(self.epub / "content.opf").getroot()
        items = {i.get("id"): i.get("href") for i in opf.iter(OPF + "item")}
        self.meta = opf.find(OPF + "metadata")
        return [items[i.get("idref")] for i in opf.iter(OPF + "itemref")]

    def collect(self, fname, el, part):
        kids = [c for c in el if tag(c) in ("section", "article")]
        is_part = any(t in types(el) for t in ("part", "volume", "z3998:volume", "z3998:part", "division"))
        if self.entry.get("flat_parts"):    # numbered sections of a few lines (Beyond Good and Evil): one page per part
            is_part = False
        if self.entry.get("split_chapters") and kids and part is None:   # a "chapter" that is a whole book of chapters
            is_part = True                  # (Epictetus' Discourses): one page per section, grouped under it
        content = [c for c in el if tag(c) not in ("section", "article", "header", "hgroup", "h2", "h3", "h4", "h5", "h6")]
        if is_part and kids:
            lab, tit, sub, _ = heading_parts(el)
            title = " ".join(x for x in (lab, tit) if x) or "Part"
            if sub:
                title += f": {sub}"
            self.parts.append({"title": title, "from": len(self.units) + 1})
            self.idmap.setdefault(f"{fname}#{el.get('id')}", None)
            self._pending.append(f"{fname}#{el.get('id')}")
            if not content:   # no page of its own: the part's summary or epigraph opens its first chapter
                self._opening += header_text(el)
            if content:
                self.r.add("part-intro-text")
                self.units.append(Unit(len(self.units) + 1, fname, el, title))
                self.units[-1].intro = True   # the part's own opening text; its chapters follow as units
            for k in kids:
                self.collect(fname, k, title)
            return
        u = Unit(len(self.units) + 1, fname, el, part)
        u.opening, self._opening = self._opening, []
        self.units.append(u)
        for p in self._pending:
            self.idmap[p] = u.file
        self._pending = []
        for d in el.iter():
            if d.get("id"):
                self.idmap[f"{fname}#{d.get('id')}"] = u.file
        self.idmap.setdefault(fname, u.file)

    def structure(self):
        self._pending = []
        self._opening = []
        self.endnotes = None
        for href in self.spine():
            name = Path(href).stem
            base = re.sub(r"-\d+$", "", name)
            fname = Path(href).name
            if base == "endnotes":
                # Long books split endnotes over endnotes-1..N.xhtml (note IDs stay unique): merge into one list.
                root = ET.parse(self.epub / href).getroot()
                if self.endnotes is None:
                    self.endnotes = root
                else:
                    first = next(self.endnotes.iter(X + "ol"))
                    for ol in root.iter(X + "ol"):
                        first.extend(list(ol))
                        break
                continue
            # skip_files: a page that only held a picture. A frontispiece without "images" is the same.
            if base in SKIP or fname in self.entry.get("skip_files", []) or (base == "frontispiece" and not self.entry.get("images")):
                continue
            body = ET.parse(self.epub / href).getroot().find(X + "body")
            tops = [c for c in body if tag(c) in ("section", "article")]
            if len(tops) > 1 or (tops and tag(tops[0]) == "section" and "part" in types(tops[0])):
                for t in tops:
                    self.collect(fname, t, None)
            elif tops:
                self.collect(fname, tops[0], None)
        if self.endnotes is not None:
            u = Unit(len(self.units) + 1, "endnotes.xhtml", self.endnotes.find(X + "body"), None)
            u.kind = "notes"
            u.file = "notes.html"
            self.units.append(u)
            for d in self.endnotes.iter():
                if d.get("id"):
                    self.idmap[f"endnotes.xhtml#{d.get('id')}"] = u.file
                    for k in range(1, 10):
                        self.idmap[f"endnotes-{k}.xhtml#{d.get('id')}"] = u.file

    # ---- pass 2: render
    def link(self, href):
        if re.match(r"[a-z]+:", href):
            return href
        f, _, frag = href.partition("#")
        if re.fullmatch(r"endnotes(-\d+)?\.xhtml", f) and frag in self.note_ids:
            return f"notes.html#{self.note_ids[frag]}"
        target = self.idmap.get(href) or self.idmap.get(f)
        if not target:
            self.r.add(f"broken-link:{f}")
            return None
        return f"{target}#{frag}" if frag else target

    def render(self, u, el, drama=False):
        t = tag(el)
        cls = sorted({CLASS_MAP[x] for x in types(el) if x in CLASS_MAP})
        if t == "span" and re.fullmatch(r"i\d", el.get("class") or ""):
            cls.append(el.get("class"))
        if t == "img":
            return self.picture(el, "inline-art") if self.entry.get("images") else self.drop()
        if t == "figure" and self.entry.get("images") and el.find(f".//{X}img") is not None:
            # Pictures the story itself prints (a plan, a note in someone's hand, a bar of music): content with its own ID.
            pid = self.nid(u)
            cap = el.find(f".//{X}figcaption")
            text = "" if cap is None else f"<figcaption>{self.inner(u, cap)}</figcaption>"
            return f'<figure id="{pid}" class="photo">{"".join(self.picture(i) for i in el.iter(X + "img"))}{text}</figure>'
        if t == "figure":
            self.r.images += 1
            cap = el.find(f".//{X}figcaption")
            if cap is None:
                return ""
            if any(tag(c) in BLOCK for c in cap):
                # A caption of several paragraphs (Just So Stories, She): a <p> can't hold <p>s,
                # so wrap them in a blockquote that keeps the caption's ID; inner paragraphs get their own.
                return f"<blockquote id=\"{self.nid(u)}\" class=\"caption\">{self.inner(u, cap)}</blockquote>"
            return f"<p id=\"{self.nid(u)}\" class=\"caption\">{self.inner(u, cap)}</p>"
        if t == "br":
            return "<br>"
        if t == "hr":
            return '<hr class="break">'
        if t == "table" and (drama or self.is_drama(el)):
            return self.drama_table(u, el)
        if t in ("section", "article", "header", "hgroup") or t in ("h2", "h3", "h4", "h5", "h6"):
            if t in ("h2", "h3", "h4", "h5", "h6") or t == "hgroup":
                # Headings inside a chapter get their own IDs (c012-h01, c012-h02...), apart from
                # the paragraph counter so paragraph IDs never move.
                u.heads = getattr(u, "heads", 0) + 1
                return f'<h2 id="c{u.num:03d}-h{u.heads:02d}">{escape(flat(el), quote=False)}</h2>'
            if t == "header":
                return "\n".join(self.render(u, c, drama) for c in el)
            return (f'<section class="{" ".join(cls + ["sub"])}">\n'
                    + "\n".join("  " + self.render(u, c, drama) for c in el) + "\n</section>")
        if t == "caption":  # table caption (Les Misérables' household accounts)
            return f"<caption>{self.inner(u, el, drama).strip()}</caption>"
        if t not in INLINE | BLOCK:
            self.r.add(f"element:{t}")
            return escape(flat(el), quote=False)
        attrs = []
        if t in ID_BLOCKS:
            attrs.append(("id", self.nid(u)))
        if t == "p" and self.is_verse(el):
            # Verse: every line gets its own ID (c012-p0003-l02), so one line of a poem can be shared.
            pid = attrs[0][1]
            spans = [c for c in el if tag(c) == "span"]
            self.lines.update({id(c): f"{pid}-l{n:02d}" for n, c in enumerate(spans, 1)})
        if t == "span" and id(el) in self.lines:
            attrs.append(("id", self.lines.pop(id(el))))
            cls.append("line")
        if cls:
            attrs.append(("class", " ".join(cls)))
        if t == "a" and el.get("href"):
            h = self.link(el.get("href"))
            if h:
                attrs.append(("href", h))
            if "noteref" in types(el) and el.get("id"):
                attrs.append(("id", el.get("id")))
        if t == "li" and el.get("id") and u.kind == "notes":
            self.note_ids[el.get("id")] = attrs[0][1]  # note-12 -> c034-p0021
        if t == "time" and el.get("datetime"):
            attrs.append(("datetime", el.get("datetime")))
        if t in ("td", "th"):  # a cell across several columns or down several rows
            attrs += [(k, el.get(k)) for k in ("colspan", "rowspan") if (el.get(k) or "1") != "1"]
        open_tag = "<" + t + "".join(f' {k}="{escape(v)}"' for k, v in attrs) + ">"
        if t in BLOCK and t not in ("p", "li", "td", "th", "dt", "dd") and any(tag(c) in BLOCK | {"section", "figure", "header"} for c in el):
            inner = "".join("\n  " + self.render(u, c, drama) for c in el)
            return f"{open_tag}{inner}\n</{t}>"
        s = self.inner(u, el, drama)
        if t == "p":
            s = s.strip()
            u.words += len(re.sub(r"<[^>]+>", " ", s).split())
        return f"{open_tag}{s}</{t}>"

    def drop(self):
        self.r.images += 1
        return ""

    def picture(self, img, cls=""):
        """Copy a picture from the EPUB (the 2x file if there is one), on white so it shows on any page colour."""
        from PIL import Image  # only books with pictures need Pillow
        src = (self.epub / "text" / img.get("src")).resolve()
        big = src.with_name(f"{src.stem}-2x{src.suffix}")
        pic = Image.open(big if big.exists() else src).convert("RGBA")
        flat_pic = Image.new("RGB", pic.size, "white")
        flat_pic.paste(pic, mask=pic.getchannel("A"))
        name = f"images/{src.stem}.jpg" if src.suffix.lower() in (".jpg", ".jpeg") else f"images/{src.stem}.png"
        (self.out / "images").mkdir(parents=True, exist_ok=True)
        flat_pic.save(self.out / name, quality=85) if name.endswith("jpg") else flat_pic.quantize(32).save(self.out / name)
        w, h = Image.open(src).size
        c = f' class="{cls}"' if cls else ""
        return f'<img{c} src="{name}" alt="{escape(img.get("alt") or "")}" width="{w}" height="{h}">'

    def inner(self, u, el, drama=False):
        s = escape(re.sub(r"\s+", " ", el.text or ""), quote=False)
        for c in el:
            s += self.render(u, c, drama) + escape(re.sub(r"\s+", " ", c.tail or ""), quote=False)
        return s

    def nid(self, u):
        u.block += 1
        return f"c{u.num:03d}-p{u.block:04d}"

    @staticmethod
    def is_verse(p):
        kids = [c for c in p]
        return (any(tag(c) == "br" for c in kids)
                and all(tag(c) in ("span", "br") for c in kids)
                and not (p.text or "").strip())

    def is_drama(self, el):
        return any("z3998:persona" in types(td) for td in el.iter(X + "td"))

    def drama_table(self, u, table):
        """Play dialogue: one <p class="speech"> per speech, so every line is shareable."""
        out = []
        for tr in table.iter(X + "tr"):
            tds = [c for c in tr if tag(c) in ("td", "th")]
            who = next((td for td in tds if "z3998:persona" in types(td)), None)
            body = [td for td in tds if td is not who]
            text_td = body[-1] if body else None
            if text_td is None:
                continue
            labels = set()

            def speech_blocks(el):  # <td><div epub:type="z3998:verse"><p>...</p></div></td> too
                for c in el:
                    if tag(c) in ("div", "blockquote", "header", "footer"):  # a header holds a chorus label ("Strophe 1"), a footer a letter's signature
                        labels.update(id(p) for p in c if tag(c) == "header")
                        yield from speech_blocks(c)
                    elif tag(c) in ("p", "table"):
                        yield c
            blocks = list(speech_blocks(text_td))
            persona = (f'<b class="persona">{escape(flat(who), quote=False)}</b> ' if who is not None and flat(who) else "")
            if not blocks:
                s = self.inner(u, text_td, True).strip()
                if not s:
                    continue
                kind = "speech" if persona else "direction"
                u.words += len(re.sub(r"<[^>]+>", " ", s).split())
                out.append(f'<p id="{self.nid(u)}" class="{kind}">{persona}{s}</p>')
            else:
                first = True
                for b in blocks:
                    if tag(b) == "table":
                        out.append(self.drama_table(u, b))
                        continue
                    pid = self.nid(u)
                    if self.is_verse(b):  # verse speech: one ID per line, as in poems (c012-p0022-l01)
                        spans = [c for c in b if tag(c) == "span"]
                        self.lines.update({id(c): f"{pid}-l{n:02d}" for n, c in enumerate(spans, 1)})
                    s = self.inner(u, b, True).strip()
                    u.words += len(re.sub(r"<[^>]+>", " ", s).split())
                    if id(b) in labels:
                        s = f'<span class="direction">{s}</span>'
                    cls = "speech" if first and persona else "speech cont"
                    out.append(f'<p id="{pid}" class="{cls}">{persona if first else ""}{s}</p>')
                    first = False
        return "\n  ".join(out)

    def unit_html(self, u, prev_f, next_f):
        lab, tit, sub, h = heading_parts(u.el)
        if u.kind == "notes":
            lab, tit, sub, h = None, "Notes", None, None
        if not lab and tit and re.fullmatch(r"[IVXLCDM]+|\d+", tit) and ("chapter" in types(u.el) or self.entry.get("split_chapters")):
            lab = "Chapter"
        if not (lab or tit):
            base = re.sub(r"-\d+$", "", Path(u.src).stem)
            tit = FRONT_TITLES.get(base) or (u.el.get("id") or base).replace("-", " ").title()
        u.title = " ".join(x for x in (lab, tit) if x)
        u.subtitle = sub
        head = (f'<h1 id="c{u.num:03d}-h">' + (f'<span class="label">{escape(lab)}</span> ' if lab else "")
                + escape(tit or "", quote=False)
                + (f' <span class="sub">{escape(sub, quote=False)}</span>' if sub else "") + "</h1>")
        drama = "z3998:drama" in types(u.el) or "z3998:scene" in types(u.el)
        if u.kind == "notes":
            ol = u.el.find(f".//{X}ol")
            blocks = [self.render(u, ol)] if ol is not None else []
        else:
            # Everything else a chapter's header holds is reading text: a summary (bridgehead), an epigraph,
            # a letter's date line and salutation, a newspaper's headline. Keep each as a shareable block
            # under the heading. Only the title, and one plain subtitle line, are already in the <h1>.
            bridge = getattr(u, "opening", []) + header_text(u.el)
            blocks = [self.render(u, c, drama) for c in bridge] + [self.render(u, c, drama) for c in u.el if c is not h
                                                                             and not (getattr(u, "intro", False) and tag(c) in ("section", "article"))]
        kind_cls = {"notes": "chapter notes"}.get(u.kind, "chapter")
        extra_cls = " ".join(CLASS_MAP[x] for x in types(u.el) if x in CLASS_MAP)
        body = (nav(prev_f, next_f, "top") + "\n<main>\n"
                f'<section class="{kind_cls}{" " + extra_cls if extra_cls else ""}" id="c{u.num:03d}">\n  {head}\n  '
                + "\n  ".join(b for b in blocks if b) + "\n</section>\n</main>\n" + nav(prev_f, next_f, "bottom"))
        links = ""
        links += f'<link rel="prev" href="{prev_f or "index.html"}">\n'
        if next_f:
            links += f'<link rel="next" href="{next_f}">\n'
        return page(self.entry["language"], f'{u.title} · {self.entry["title"]}', body, links)

    def fix_links(self, files):
        """Second pass over the written pages: notes that point forward to later notes get their
        final IDs, and a link whose anchor did not survive (e.g. a note mark inside a heading)
        falls back to the top of its page, so every link resolves."""
        ids = {}
        for f in files:
            ids[f] = set(re.findall(r' id="([^"]+)"', (self.out / f).read_text(encoding="utf-8")))
        def fix(m):
            f, frag = m.group(1), m.group(2)
            if f == "notes.html" and frag in self.note_ids:
                frag = self.note_ids[frag]
            if frag not in ids.get(f, ()):
                self.r.add("link-to-page-top")
                return f'href="{f}"'
            return f'href="{f}#{frag}"'
        for f in files:
            p = self.out / f
            h = p.read_text(encoding="utf-8")
            h2 = re.sub(r'href="([a-z0-9-]+\.html)#([^"]+)"', fix, h)
            if h2 != h:
                p.write_text(h2, encoding="utf-8")

    SPLIT_NOTES_OVER = 40000  # words: one notes page that long pages slowly on phones

    def split_notes(self, chapters):
        """Very long endnotes (Longfellow's Dante: 200,000 words) become one notes page per chapter
        that cites them: notes-ch-003.html and so on. notes.html stays as their contents page, and
        every note keeps its ID, so published links still find it."""
        nc = next((c for c in chapters if c.get("kind") == "notes"), None)
        if not nc or nc["words"] <= self.SPLIT_NOTES_OVER:
            return chapters
        src = (self.out / "notes.html").read_text(encoding="utf-8")
        head_html, rest = src.split("<ol>", 1)
        body, tail_html = rest.rsplit("</ol>", 1)
        tops = sorted(set(self.note_ids.values()))
        starts = [m.start() for m in re.finditer(r'\n  <li id="(c\d{3}-p\d{4})"', body) if m.group(1) in tops]
        chunks = [body[a:b] for a, b in zip(starts, starts[1:] + [len(body)])]
        titles = {c["file"]: c["title"] for c in chapters}
        groups, where, owner = {}, {}, None
        for ch in chunks:
            m = re.search(r'href="(ch-\d+\.html)#', ch)
            owner = m.group(1) if m else owner or "ch-001.html"
            groups.setdefault(owner, []).append(ch)
        order = [c["file"] for c in chapters if c["file"] in groups]
        names = {f: f"notes-{Path(f).stem}.html" for f in order}
        for f in order:
            for i in re.findall(r' id="([^"]+)"', "".join(groups[f])):
                where[i] = names[f]
        def relink(h):
            return re.sub(r'href="notes\.html#([^"]+)"', lambda m: f'href="{where.get(m.group(1), "notes.html")}#{m.group(1)}"', h)
        for c in chapters:
            if c.get("kind") != "notes":
                p = self.out / c["file"]
                p.write_text(relink(p.read_text(encoding="utf-8")), encoding="utf-8")
        out, files = [], [names[f] for f in order]
        num = re.search(r'id="(c\d{3})"', head_html).group(1)
        for k, f in enumerate(order):
            fn, title = names[f], f"Notes: {titles[f]}"
            prev_f = files[k - 1] if k else "notes.html"
            next_f = files[k + 1] if k + 1 < len(files) else None
            html_ = relink("\n<ol>" + "".join(groups[f]) + "\n</ol>")
            words = len(re.sub(r"<[^>]+>", " ", " ".join(re.findall(r"<p[^>]*>(.*?)</p>", html_, re.S))).replace("↩", "").split())
            body_ = (nav(prev_f, next_f, "top") + f'\n<main>\n<section class="chapter notes" id="{num}-n{k + 1:03d}">\n'
                     f'  <h1 id="{num}-n{k + 1:03d}-h">{escape(title, quote=False)}</h1>{html_}\n</section>\n</main>\n'
                     + nav(prev_f, next_f, "bottom"))
            links = f'<link rel="prev" href="{prev_f}">\n' + (f'<link rel="next" href="{next_f}">\n' if next_f else "")
            (self.out / fn).write_text(page(self.entry["language"], f'{title} · {self.entry["title"]}', body_, links), encoding="utf-8")
            out.append({"file": fn, "title": title, "kind": "notes", "words": words})
        toc = "".join(f'\n  <li><a href="{names[f]}">{escape(titles[f], quote=False)}</a></li>' for f in order)
        head_html = head_html.replace('<span class="the-end">The end</span>', f'<a href="{files[0]}" rel="next">Next ›</a>')
        head_html = head_html.replace('<link rel="prev"', f'<link rel="next" href="{files[0]}">\n<link rel="prev"', 1)
        tail_html = tail_html.replace('<span class="the-end">The end</span>', f'<a href="{files[0]}" rel="next">Next ›</a>')
        intro = "\n  <div class=\"notes-intro\">The notes are on one page per chapter:</div>"
        (self.out / "notes.html").write_text(head_html + intro + '\n  <ul class="notes-toc">' + toc + "\n  </ul>" + tail_html.lstrip("\n"), encoding="utf-8")
        self.r.add(f"notes-split-into-{len(files)}-pages")
        return [c if c.get("kind") != "notes" else {**c, "words": 0} for c in chapters] + out

    def build(self):
        self.structure()
        self.out.mkdir(parents=True, exist_ok=True)
        files = [u.file for u in self.units]
        self.note_ids = {}
        self.lines = {}
        order = sorted(range(len(self.units)), key=lambda i: self.units[i].kind != "notes")  # notes first: links need their IDs
        for i in order:
            u = self.units[i]
            html = self.unit_html(u, files[i - 1] if i else None, files[i + 1] if i + 1 < len(files) else None)
            (self.out / u.file).write_text(html, encoding="utf-8")
        self.fix_links(files)
        e = self.entry
        manifest = {
            "liber": "0.1", "id": f"urn:liber:{e['slug']}:standard-ebooks", "title": e["title"],
            "authors": e["authors"], "language": e["language"], "published": str(e["published"]),
            "edition": e.get("edition", "bulk-proof"), "rights": "public-domain",
            "source": e["source"], "rights_check": e.get("rights_check"),
            "chapters": [{"file": u.file, "title": u.title, **({"subtitle": u.subtitle} if u.subtitle else {}),
                          **({"kind": u.kind} if u.kind != "chapter" else {}), "words": u.words}
                         for u in self.units],
        }
        for k in ("rightsRegion", "rightsNote"):   # post-1930 US books whose copyright was never renewed
            if e.get(k):
                manifest[k] = e[k]
        manifest["chapters"] = self.split_notes(manifest["chapters"])
        if self.parts:
            manifest["parts"] = self.parts
        (self.out / "book.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        (self.out / "index.html").write_text(index_page(manifest, self.parts), encoding="utf-8")
        rep = {"chapters": len(self.units), "words": sum(u.words for u in self.units),
               "ids": sum(u.block for u in self.units), "images_dropped": self.r.images,
               "unknown": self.r.unknown, "parts": len(self.parts)}
        (self.out.parent / f"{self.out.name}.report.json").write_text(json.dumps(rep, indent=2))
        return rep


def page(lang, title, body, extra_head=""):
    return ("<!doctype html>\n" f'<html lang="{lang}">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            f"<title>{escape(title)}</title>\n" '<link rel="stylesheet" href="style.css">\n'
            f"{extra_head}" '<script src="liber.js" defer></script>\n'
            f"</head>\n<body>\n{body}\n</body>\n</html>\n")


def nav(prev_file, next_file, where):
    p = f'<a href="{prev_file}" rel="prev">‹ Previous</a>' if prev_file else "<span></span>"
    n = (f'<a href="{next_file}" rel="next">Next ›</a>' if next_file
         else '<span class="the-end">The end</span>' if where == "bottom" else "<span></span>")
    return f'<nav class="chapter-nav {where}" aria-label="Chapters">{p}<a href="index.html">Contents</a>{n}</nav>'


def index_page(m, parts):
    authors = " and ".join(a["name"] for a in m["authors"] if a.get("role", "author") == "author")
    trans = " and ".join(a["name"] for a in m["authors"] if a.get("role") == "translator")
    chs = m["chapters"]
    starts = {p["from"]: p["title"] for p in parts}
    items = []
    for n, c in enumerate(chs, 1):
        if n in starts:
            items.append(f'    <li class="toc-part">{escape(starts[n])}</li>')
        items.append(f'    <li><a href="{c["file"]}"><span class="toc-title">{escape(c["title"])}</span>'
                     + (f' <span class="toc-sub">{escape(c["subtitle"])}</span>' if c.get("subtitle") else "")
                     + "</a></li>")
    first = next(c["file"] for c in chs if c.get("kind") != "notes")
    body = ('<main class="title-page">\n<div class="flow">\n<header class="book-head">\n'
            f'  <h1 class="book-title">{escape(m["title"])}</h1>\n'
            f'  <p class="book-author">{escape(authors)}</p>\n'
            + (f'  <p class="book-meta">Translated by {escape(trans)}</p>\n' if trans else "")
            + f'  <p class="book-meta">First published {m["published"]}</p>\n'
            f'  <p><a class="start" href="{first}">Start reading</a></p>\n</header>\n'
            '<nav class="toc" aria-label="Contents">\n  <h2>Contents</h2>\n  <ol class="toc-list">\n'
            + "\n".join(items) + "\n  </ol>\n</nav>\n"
            '<section class="about">\n  <h2>About this edition</h2>\n'
            f'  <p>A free Liber edition. Text from <a href="{m["source"]}">Standard Ebooks</a> (CC0), '
            'converted automatically. Public domain.</p>\n</section>\n</div>\n</main>')
    return page(m["language"], m["title"], body, f'<link rel="next" href="{first}">\n')


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    entry = json.loads(Path(sys.argv[3]).read_text(encoding="utf-8"))
    print(json.dumps(Book(sys.argv[1], sys.argv[2], entry).build()))
