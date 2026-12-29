#!/usr/bin/env python3
"""Convert a Project Gutenberg HTML ebook into a Liber source package.

Usage: python3 tools/bulk/pg_convert.py <pg-book.html> <out-folder> <catalog-entry.json>

For titles Standard Ebooks has not done (The Arabian Nights, Coleridge's Ancient
Mariner...). The sister of se_convert.py: same output (ch-NNN.html, book.json,
index.html, stable IDs c012-p0003, verse lines c012-p0003-l02), so every later step
(libercheck, ID locks, notes, covers, packing) is the same.

Project Gutenberg's licence lets anyone reuse a public-domain text, but a copy that is
changed or that leaves out the licence must not carry the Project Gutenberg name or
trademark. So this tool removes PG's header, footer, licence and transcriber
boilerplate, fails if "Gutenberg" is still in the text, and the edition says only
"Text from Project Gutenberg" (a plain credit, which PG allows) on the title page.

The catalog entry says where the book starts and stops and which headings are
chapters (PG files differ book by book):

  "pg": 128,                          the ebook number (source link)
  "start": "Preface",                 first heading to keep (text match, case-insensitive)
  "start_after": false,               true: begin after that heading (it is a title, not a chapter)
  "start_tag": "h2",                  only a heading with this tag counts as the start (when the
                                      title page repeats the start heading's text in an <h1>)
  "stop": "Christabel",               first heading NOT to keep (null: to the end)
  "chapters": ["h3"],                 heading tags that open a new chapter
  "subheads": ["h5"],                 headings kept inside a chapter (get IDs c012-h01)
  "front_title": "Epigraph",          title for text before the first chapter heading
  "titles": {"PART I": "Part I"},     heading text -> chapter title (else tidied)
  "fixes": [["<i>*If", "<i>If"]],    source slips fixed before converting: [old, new], each old found once
  "footnote_refs": "drop",            footnote reference numbers are removed (the notes themselves
                                      sit after the stop heading; say what they said in "about")
  "chapter_labels": "^CHAPTER [IVXLC]+$"   a chapter heading matching this is a bare label: the chapter
                                      heading right after it (no text between) gives the title

Printed page numbers (<span class="pagenum">[pg 12]</span>) are always removed.
  "sidenotes": "gloss",               "[Sidenote: ...]" paragraphs -> <p class="gloss">
  "line_numbers": "strip",            editors' line numbers in verse (e.g. "10") are removed
  "smart_quotes": true,               straight quotes and -- become curly quotes and dashes
  "pictures": {credit...} | null      keep PG's own <img> pictures as a plates layer source
                                      (only when the entry credits a pre-1929 illustrator)

Pictures are never put inside the text: they become a plates layer (layers sit on top
of the text, keyed to paragraph IDs). Unknown markup is kept as plain text and reported.

Licence: MIT. Needs Python 3 with beautifulsoup4 (pip install beautifulsoup4).
"""
import json, re, shutil, sys
from html import escape
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag, Comment

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tables

HEADS = ("h1", "h2", "h3", "h4", "h5", "h6")
INLINE = {"i": "i", "em": "em", "b": "b", "strong": "strong", "cite": "cite", "sup": "sup", "sub": "sub",
          "small": "small", "abbr": "abbr", "q": "q", "u": "i", "var": "i", "dfn": "dfn"}
BOILER_CLASSES = ("pg-boilerplate", "pgheader", "pgfooter")
SIDENOTE = re.compile(r"^\s*\[Sidenote:\s*(.*?)\]\s*$", re.S)
ELISION = re.compile(r"(t|tis|twas|twere|twill|twould|gan|em|neath|mid|mongst|gainst|twixt|bout)\b", re.I)
DATED = re.compile(r"(\d(st|nd|rd|th)?,?|January|February|March|April|May|June|July|August|September|October|November|December|(Jan|Feb|Mar|Apr|Aug|Sept?|Oct|Nov|Dec)\.)\s+1\d{3}\W*$")  # "Oct. 26, 1892"
LINE_NO = re.compile(r"\s{2,}\d{1,4}\s*$")  # "Eftsoons his hand dropt he.      10"


class Report:
    def __init__(self):
        self.unknown, self.pictures, self.removed = {}, 0, []

    def add(self, what):
        self.unknown[what] = self.unknown.get(what, 0) + 1


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


def heading_text(el):
    for br in el.find_all("br"):
        br.replace_with(" ")
    return norm(el.get_text(" "))


def tidy_title(t):
    """"THE STORY OF THE FISHERMAN." -> "The Story of the Fisherman"; mixed case is left alone."""
    t = norm(t).strip(" .:")
    if t.isupper():
        small = {"a", "an", "and", "the", "of", "in", "on", "to", "by", "for", "at", "or", "with", "who", "was"}
        words = t.lower().split()
        out = []
        for i, w in enumerate(words):
            roman = re.fullmatch(r"[ivxlc]+\.?", w) and w not in ("i",) or (w == "i" and i > 0 and words[i - 1] in ("part", "book", "chapter"))
            if roman:
                out.append(w.upper())
            elif i and w in small:
                out.append(w)
            else:
                out.append(w[:1].upper() + w[1:])
        t = " ".join(out)
    return t


class Smart:
    """Curly quotes, apostrophes and dashes, one paragraph at a time (context carries over
    inline tags, so <i>"Arise,"</i> still gets the right quote)."""
    def __init__(self, on):
        self.on, self.prev = on, " "

    def __call__(self, s):
        if not self.on or not s:
            if s:
                self.prev = s[-1]
            return s
        s = s.replace("---", "—").replace("--", "—")
        out = []
        for i, ch in enumerate(s):
            p = self.prev
            nxt = s[i + 1] if i + 1 < len(s) else " "
            if ch == '"':
                if p.isspace() or p in "([{‘“/":
                    ch = "“"
                elif p in "—–-":
                    ch = "“" if nxt.isalnum() or nxt in "‘'" else "”"
                else:
                    ch = "”"
            elif ch == "'":
                if p.isalnum() or p in ".,!?;:’”)]":
                    ch = "’"
                elif p in "—–-" and not nxt.isalnum():
                    ch = "’"
                elif ELISION.match(s[i + 1:]):
                    ch = "’"   # 't was, 'gan, 'em, 'tis
                else:
                    ch = "‘"
            out.append(ch)
            self.prev = ch
        return "".join(out)


class Unit:
    def __init__(self, num, title, head=None):
        self.num, self.title, self.head = num, title, head
        self.file = f"ch-{num:03d}.html"
        self.blocks, self.block, self.heads, self.words = [], 0, 0, 0
        self.subtitle = None
        self.label = False


class Book:
    def __init__(self, src, out, entry):
        self.src, self.out, self.e = Path(src), Path(out), entry
        self.r = Report()
        self.units = []
        self.pictures = []  # (unit, after_block_index, img_src, caption)

    # ---------- cleaning
    def load(self):
        raw = self.src.read_text(encoding="utf-8", errors="replace")
        for old, new in self.e.get("fixes", []):   # transcription slips, each must match exactly once
            if raw.count(old) != 1:
                raise SystemExit(f"fix {old!r} matches {raw.count(old)} times, not once")
            raw = raw.replace(old, new)
        soup = BeautifulSoup(raw, "html.parser")
        for c in soup.find_all(string=lambda s: isinstance(s, Comment)):
            c.extract()
        for el in soup.find_all(["header", "footer", "section", "div", "pre", "p"]):
            if el.decomposed:
                continue
            cls = " ".join(el.get("class") or [])
            if any(b in cls for b in BOILER_CLASSES) or el.get("id") in ("pg-header", "pg-footer", "pg-machine-header"):
                self.r.removed.append(el.name + "#" + (el.get("id") or cls))
                el.decompose()
        for el in soup.find_all(["script", "style", "head"]):
            el.decompose()
        body = soup.body or soup
        # Old-style files: everything outside "*** START ... ***" / "*** END ... ***".
        text = body.get_text(" ")
        if "*** START OF" in text or "***START OF" in text:
            self.r.add("old-style-start-marker")
        return body

    # ---------- flatten to a stream of blocks
    def stream(self, el):
        for c in el.children:
            if isinstance(c, NavigableString):
                if norm(str(c)):
                    self.r.add("loose-text")
                    yield ("p", c)
                continue
            if not isinstance(c, Tag):
                continue
            n = c.name
            cls = " ".join(c.get("class") or [])
            if "pagenum" in cls:
                continue
            if n in HEADS:
                yield ("h", c)
            elif n == "img" or (n in ("div", "figure") and c.find("img") and len(norm(c.get_text())) < 400):
                yield ("img", c)
            elif n in ("p", "pre", "blockquote", "table", "ul", "ol", "dl", "hr"):
                if n == "p" and c.find("img") and not norm(c.get_text()):
                    yield ("img", c)
                else:
                    yield (n, c)
            elif n in ("div", "section", "article", "main", "center", "span", "font", "a"):
                if n == "div" and ("poem" in cls or "stanza" in cls) and not c.find(HEADS):
                    yield ("poem", c)
                else:
                    yield from self.stream(c)
            elif n == "br":
                continue
            else:
                self.r.add(f"element:{n}")
                yield ("p", c)

    def structure(self, body):
        e = self.e
        start = (e.get("start") or "").lower()
        stop = (e.get("stop") or "").lower()
        chapter_tags = set(e.get("chapters", ["h2"]))
        started = not start
        cur = None
        for kind, el in self.stream(body):
            if kind == "h":
                t = heading_text(el)
                if not started:
                    if t.lower().strip(" .") == start.strip(" .") and e.get("start_tag", el.name) == el.name:
                        started = True
                        if e.get("start_after"):
                            continue
                    else:
                        continue
                if stop and t.lower().strip(" .") == stop.strip(" ."):
                    break
                if el.name in chapter_tags:
                    title = e.get("titles", {}).get(t) or tidy_title(t)
                    if cur is not None and cur.label and not cur.blocks:
                        cur.title, cur.label = title, False   # "CHAPTER I" then "THE AIM": one chapter
                        continue
                    cur = Unit(len(self.units) + 1, title, el)
                    cur.label = bool(e.get("chapter_labels") and re.search(e["chapter_labels"], t, re.I))
                    self.units.append(cur)
                    continue
                if cur is None:
                    cur = Unit(len(self.units) + 1, e.get("front_title", "Opening"))
                    self.units.append(cur)
                if el.name in e.get("subheads", []):
                    cur.blocks.append(("sub", el))
                else:
                    self.r.add(f"heading-dropped:{el.name}:{t[:40]}")
                continue
            if not started:
                continue
            if cur is None:
                if kind == "hr" or (kind == "p" and not norm(el.get_text() if isinstance(el, Tag) else str(el))):
                    continue
                cur = Unit(len(self.units) + 1, e.get("front_title", "Opening"))
                self.units.append(cur)
            cur.blocks.append((kind, el))
        if not started:
            raise SystemExit(f"start heading not found: {e.get('start')!r}")

    # ---------- render
    def inline(self, el, sm, verse=False):
        out = ""
        for c in el.children:
            if isinstance(c, NavigableString):
                s = str(c)
                if verse and self.e.get("line_numbers", "strip") == "strip":
                    s = re.sub(r"[ \t\u00a0]{2,}\d{1,4}[ \t]*(?=\n|$)", "", s)
                s = re.sub(r"\s+", " ", s)
                out += escape(sm(s), quote=False)
            elif isinstance(c, Tag):
                n = c.name
                cls = " ".join(c.get("class") or [])
                if n == "br":
                    sm.prev = " "   # a quotation mark that opens a line of verse
                    out += "<br>"
                elif n == "img":
                    alt = (c.get("alt") or "").strip()
                    if re.fullmatch(r"[“\"‘']?[^\W\d_]", alt):   # a decorated initial: the letter belongs to the text
                        out += escape(sm(alt), quote=False)
                    else:
                        self.r.add("inline-image-dropped")
                elif n in ("b", "i") and cls in ("persona", "direction"):   # a play marked up by a prepare step
                    out += f'<{n} class="{cls}">{self.inline(c, sm, verse)}</{n}>'
                elif n in INLINE:
                    inner = self.inline(c, sm, verse)
                    out += f"<{INLINE[n]}>{inner}</{INLINE[n]}>" if norm(re.sub(r"<[^>]+>", "", inner)) else inner
                elif n == "span" and ("smcap" in cls or "sc" == cls or "small-caps" in (c.get("style") or "")):
                    out += f'<span class="smcap">{self.inline(c, sm, verse)}</span>'
                elif n == "span" and ("linenum" in cls or "lineno" in cls or "pagenum" in cls):
                    continue
                elif n == "a":
                    if (self.e.get("footnote_refs") == "drop" and re.search(r"note", c.get("href", ""), re.I)
                            and re.fullmatch(r"\[?\d{1,3}\]?", norm(c.get_text()))):
                        self.r.add("footnote-ref-removed")
                        continue
                    if c.get("href", "").startswith("#") and re.match(r"#?(fn|footnote|note)", c.get("href", "")[1:], re.I):
                        self.r.add("footnote-link-dropped")
                    out += self.inline(c, sm, verse)
                else:
                    if n not in ("span", "font"):
                        self.r.add(f"inline:{n}")
                    out += self.inline(c, sm, verse)
        return out if verse else re.sub(r"(?<=\S) {2,}(?=\S)", " ", out)   # a removed page number leaves two spaces

    def nid(self, u):
        u.block += 1
        return f"c{u.num:03d}-p{u.block:04d}"

    def words(self, u, html_):
        u.words += len(re.sub(r"<[^>]+>", " ", html_).split())

    def play_html(self, u, el, sm):
        """<p class="speech"> or "direction" from a prepare step: the speaker's name, then prose or (class "verse") lines."""
        cls = [c for c in el.get("class") if c != "verse"]
        if "verse" not in el["class"]:
            s = norm(self.inline(el, sm))
            self.words(u, s)
            return f'<p id="{self.nid(u)}" class="{" ".join(cls)}">{s}</p>'
        lead, rest = re.split(r"\s*<br>", self.inline(el, sm, True), maxsplit=1)
        self.words(u, lead)
        h = self.verse_html(u, self.split_lines(rest), " ".join(cls))
        return h.replace(">", f">{norm(lead)} ", 1) if norm(lead) else h

    def verse_html(self, u, lines, extra_cls=""):
        """One stanza: <p id> with a <span id=...-lNN class="line"> per line, so a single line can be shared."""
        pid = self.nid(u)
        spans = []
        for n, (ind, html_) in enumerate(lines, 1):
            cls = "line" + (f" i{ind}" if ind else "")
            spans.append(f'<span id="{pid}-l{n:02d}" class="{cls}">{html_}</span>')
            self.words(u, html_)
        c = f' class="{extra_cls}"' if extra_cls else ""
        return f'<p id="{pid}"{c}>' + " <br> ".join(spans) + "</p>"

    def split_lines(self, html_):
        """Split rendered stanza HTML at <br>: [(indent, line_html)]; editors' line numbers removed."""
        out = []
        for part in re.split(r"\s*<br>\s*", html_):
            raw = part
            if not norm(re.sub(r"<[^>]+>", "", raw)):
                continue
            if self.e.get("line_numbers", "strip") == "strip":
                raw = LINE_NO.sub("", raw.rstrip())
                raw = re.sub(r"\s+\d{1,4}\s*$", "", raw) if not DATED.search(raw) and re.search(r"[A-Za-z,;:.!?’”—-]\s+\d{1,4}\s*$", raw) else raw
            lead = len(raw) - len(raw.lstrip("  "))
            out.append((min(4, lead // 2) if lead > 2 else 0, raw.strip("  ")))
        return out

    def is_verse(self, p):
        if self.e.get("verse") is False:
            return False
        brs = p.find_all("br")
        if not brs:
            return False
        txt = [norm(x) for x in p.get_text("\n").split("\n") if norm(x)]
        return len(txt) >= 2 and max(len(t) for t in txt) < 90

    def render_block(self, u, kind, el, sm):
        if kind == "hr":
            return '<hr class="break">'
        if kind == "sub":
            u.heads += 1
            return f'<h2 id="c{u.num:03d}-h{u.heads:02d}">{escape(tidy_title(heading_text(el)), quote=False)}</h2>'
        if kind == "img":
            img = el if el.name == "img" else el.find("img")
            cap = norm(el.get_text(" ")) if el.name != "img" else norm(img.get("alt") or "")
            self.pictures.append((u, u.block, img.get("src"), cap))
            self.r.pictures += 1
            return ""
        if kind == "pre":
            # Plain-text verse: stanzas split by blank lines, lines by newlines.
            txt = el.get_text()
            out = []
            for stanza in re.split(r"\n\s*\n", txt.strip("\n")):
                lines = []
                for ln in stanza.split("\n"):
                    if not ln.strip():
                        continue
                    if self.e.get("line_numbers", "strip") == "strip":
                        ln = LINE_NO.sub("", ln)
                    lines.append(escape(sm(ln), quote=False))
                base = min(len(l) - len(l.lstrip()) for l in lines) if lines else 0
                lines2 = [((len(l) - len(l.lstrip()) - base) // 2, l.strip()) for l in lines]
                if lines2:
                    out.append(self.verse_html(u, [(min(i, 4), l) for i, l in lines2]))
            return "\n  ".join(out)
        if kind == "poem":
            out = []
            stanzas = el.find_all("div", class_=re.compile("stanza")) or [el]
            for st in stanzas:
                lines = []
                kids = st.find_all(["span", "div", "p"], class_=re.compile(r"^(i\d+|line)"), recursive=True)
                if st.find_all("p", recursive=False):   # one <p> per line, indented ones classed i2...
                    kids = st.find_all("p", recursive=False)
                own = [k for k in st.find_all(["span", "div", "p"], recursive=False) if norm(k.get_text())]
                if kids and len(own) > len(kids) and norm(" ".join(k.get_text(" ") for k in kids)) != norm(st.get_text(" ")):
                    kids = own   # lines at the margin have no class: "<span>line</span><span class=i2>line</span>"
                if kids:
                    for k in kids:
                        m = re.search(r"i(\d+)", " ".join(k.get("class") or []))
                        lines.append((min(4, int(m.group(1)) // 2) if m else 0, self.inline(k, sm, True).strip()))
                else:
                    lines = self.split_lines(self.inline(st, sm, True))
                if lines:
                    out.append(self.verse_html(u, lines))
            return "\n  ".join(out)
        if kind == "p":
            if isinstance(el, NavigableString):
                s = escape(sm(norm(str(el))), quote=False)
                if not s:
                    return ""
                self.words(u, s)
                return f'<p id="{self.nid(u)}">{s}</p>'
            plain = norm(el.get_text(" "))
            if not plain:
                return ""
            m = SIDENOTE.match(el.get_text(" ")) if self.e.get("sidenotes") else None
            if m:
                s = escape(sm(norm(m.group(1))), quote=False)
                self.words(u, s)
                return f'<p id="{self.nid(u)}" class="{self.e["sidenotes"]}">{s}</p>'
            if {"speech", "direction"} & set(el.get("class") or []):
                return self.play_html(u, el, sm)
            if self.is_verse(el):
                lines = self.split_lines(self.inline(el, sm, True))
                return self.verse_html(u, lines)
            s = self.inline(el, sm).strip()
            s = re.sub(r"\s*<br>\s*$", "", s)
            if not norm(re.sub(r"<[^>]+>", "", s)):
                return ""
            self.words(u, s)
            return f'<p id="{self.nid(u)}">{s}</p>'
        if kind == "blockquote":
            inner = []
            for k2, c in self.stream(el):
                h = self.render_block(u, k2 if k2 != "h" else "sub", c, Smart(self.e.get("smart_quotes", True)))
                if h:
                    inner.append(h)
            return "<blockquote>\n  " + "\n  ".join(inner) + "\n</blockquote>" if inner else ""
        if kind in ("ul", "ol"):
            items = []
            for li in el.find_all("li", recursive=False):
                s = self.inline(li, Smart(self.e.get("smart_quotes", True))).strip()
                self.words(u, s)
                items.append(f'<li id="{self.nid(u)}">{s}</li>')
            return f"<{kind}>" + "".join(items) + f"</{kind}>"
        if kind == "table":
            source = []
            for tr in el.find_all("tr"):
                row = []
                for td in tr.find_all(["td", "th"]):
                    c = self.inline(td, Smart(self.e.get("smart_quotes", True))).strip()
                    row.append((c if norm(re.sub(r"<[^>]+>", "", c)) else None, tables.span(td, "colspan"), tables.span(td, "rowspan")))
                source.append(row)
            rows = []
            for row in tables.layout(source):  # blank cells and spans stay, so figures keep their columns
                self.words(u, " ".join(c for c, _, _ in row if c))
                rows.append("<tr>" + "".join(f"<td{tables.attrs(cs, rs)}>{c or ''}</td>" for c, cs, rs in row) + "</tr>")
            return f'<table id="{self.nid(u)}">' + "".join(rows) + "</table>" if rows else ""
        self.r.add(f"block:{kind}")
        s = escape(norm(el.get_text(" ")), quote=False)
        self.words(u, s)
        return f'<p id="{self.nid(u)}">{s}</p>' if s else ""

    def unit_html(self, u, prev_f, next_f):
        blocks = []
        for kind, el in u.blocks:
            h = self.render_block(u, kind, el, Smart(self.e.get("smart_quotes", True)))
            if h:
                blocks.append(h)
        # a lone <hr> at the start or end of a chapter is PG layout, not a scene break
        while blocks and blocks[0].startswith("<hr"):
            blocks.pop(0)
        while blocks and blocks[-1].startswith("<hr"):
            blocks.pop()
        poem = any('class="line' in b for b in blocks) and sum('class="line' in b for b in blocks) * 2 >= len(blocks)
        shape = " drama" if any('class="speech' in b for b in blocks) else " poem" if poem else ""
        head = f'<h1 id="c{u.num:03d}-h">{escape(u.title, quote=False)}</h1>'
        body = (nav(prev_f, next_f, "top") + "\n<main>\n"
                f'<section class="chapter{shape}" id="c{u.num:03d}">\n  {head}\n  '
                + "\n  ".join(blocks) + "\n</section>\n</main>\n" + nav(prev_f, next_f, "bottom"))
        links = f'<link rel="prev" href="{prev_f or "index.html"}">\n' + (f'<link rel="next" href="{next_f}">\n' if next_f else "")
        return page(self.e["language"], f'{u.title} · {self.e["title"]}', body, links)

    def pictures_source(self):
        """PG's own pictures -> a plates source for tools/liber-layers.py (only with a credit)."""
        pic = self.e.get("pictures")
        if not self.pictures:
            return None
        if not pic:
            self.r.add(f"pictures-dropped-no-credit:{len(self.pictures)}")
            return None
        src_dir = self.out.parent / f"{self.out.name}.layers-src"
        (src_dir / "plates").mkdir(parents=True, exist_ok=True)
        rows = []
        for k, (u, after, img, cap) in enumerate(self.pictures, 1):
            f = (self.src.parent / img).resolve()
            if not f.exists():
                self.r.add("picture-file-missing")
                continue
            name = f"pg-{k:03d}{f.suffix.lower()}"
            shutil.copy(f, src_dir / "plates" / name)
            at = f"c{u.num:03d}-p{max(after, 1):04d}" if u.block else f"c{u.num:03d}-h"
            rows.append({"ch": u.num, "at": at, "image": name, "slug": f"pg-{k:03d}", "caption": cap or pic.get("default_caption", "Illustration")})
        data = {"id": "plates", "title": "Illustrations", "by": pic["by"], "ai": False, "licence": "public-domain",
                "description": pic.get("description", "The pictures from the first illustrated edition. The picture button lights up when a page has one."),
                "plates_at": rows}
        (src_dir / "plates-pg.json").write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        return str(src_dir)

    def check_trademark(self, files):
        bad = []
        for f in files:
            if re.search(r"gutenberg", (self.out / f).read_text(encoding="utf-8"), re.I):
                bad.append(f)
        if bad:
            raise SystemExit(f"'Gutenberg' is still in the text of {bad}: add the passage to the entry's stop/start, "
                             "or remove it (PG's trademark must not appear in a changed copy).")

    def build(self):
        body = self.load()
        self.structure(body)
        if not self.units:
            raise SystemExit("no chapters found: check 'chapters', 'start' and 'stop' in the entry")
        self.out.mkdir(parents=True, exist_ok=True)
        files = [u.file for u in self.units]
        for i, u in enumerate(self.units):
            (self.out / u.file).write_text(
                self.unit_html(u, files[i - 1] if i else None, files[i + 1] if i + 1 < len(files) else None), encoding="utf-8")
        self.check_trademark(files)
        e = self.e
        manifest = {
            "liber": "0.1", "id": f"urn:liber:{e['slug']}:gutenberg-{e['pg']}", "title": e["title"],
            "authors": e["authors"], "language": e["language"], "published": str(e["published"]),
            "edition": e.get("edition", "bulk-proof"), "rights": "public-domain",
            "source": e.get("source", f"https://www.gutenberg.org/ebooks/{e['pg']}"),
            "rights_check": e.get("rights_check"),
            "chapters": [{"file": u.file, "title": u.title, "words": u.words} for u in self.units],
        }
        if e.get("subtitle"):
            manifest["subtitle"] = e["subtitle"]
        (self.out / "book.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        (self.out / "index.html").write_text(index_page(manifest, e), encoding="utf-8")
        layers_src = self.pictures_source()
        rep = {"chapters": len(self.units), "words": sum(u.words for u in self.units),
               "ids": sum(u.block for u in self.units), "pictures": self.r.pictures, "pictures_source": layers_src,
               "boilerplate_removed": self.r.removed, "unknown": self.r.unknown}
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


def index_page(m, e):
    authors = " and ".join(a["name"] for a in m["authors"] if a.get("role", "author") == "author")
    others = [(a["role"], a["name"]) for a in m["authors"] if a.get("role", "author") != "author"]
    items = [f'    <li><a href="{c["file"]}"><span class="toc-title">{escape(c["title"])}</span></a></li>' for c in m["chapters"]]
    first = m["chapters"][0]["file"]
    role_words = {"editor": "Edited by", "translator": "Translated by", "illustrator": "Illustrated by"}
    meta = "".join(f'  <p class="book-meta">{role_words.get(r, r.title())} {escape(n)}</p>\n' for r, n in others)
    about = e.get("about") or ""
    body = ('<main class="title-page">\n<div class="flow">\n<header class="book-head">\n'
            f'  <h1 class="book-title">{escape(m["title"])}</h1>\n'
            f'  <p class="book-author">{escape(authors)}</p>\n' + meta
            + f'  <p class="book-meta">First published {m["published"]}</p>\n'
            f'  <p><a class="start" href="{first}">Start reading</a></p>\n</header>\n'
            '<nav class="toc" aria-label="Contents">\n  <h2>Contents</h2>\n  <ol class="toc-list">\n'
            + "\n".join(items) + "\n  </ol>\n</nav>\n"
            '<section class="about">\n  <h2>About this edition</h2>\n'
            f'  <p>A free Liber edition. Text from <a href="{m["source"]}">Project Gutenberg</a>, '
            f'converted automatically and checked by hand. Public domain.{(" " + about) if about else ""}</p>\n</section>\n</div>\n</main>')
    return page(m["language"], m["title"], body, f'<link rel="next" href="{first}">\n')


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    entry = json.loads(Path(sys.argv[3]).read_text(encoding="utf-8"))
    print(json.dumps(Book(sys.argv[1], sys.argv[2], entry).build(), ensure_ascii=False))
