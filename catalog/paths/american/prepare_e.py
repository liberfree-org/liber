#!/usr/bin/env python3
"""Normalize the Project Gutenberg files of the American shelf, batch e, before tools/bulk/pg_convert.py.

Usage: python3 -I catalog/paths/american/prepare_e.py <folder of PG files, named <number>.html> <out folder> [slug ...]

Every book comes out as <h2> chapters and <h3> inner headings. Headings, pictures, captions, contents,
transcriber's notes and publishers' matter are touched; the author's words are not. MIT licence.
"""
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag, Comment

SMALL = {"a", "an", "and", "the", "of", "in", "on", "to", "by", "for", "at", "or", "with", "from", "as", "but"}


# A straight apostrophe that opens a clipped dialect word, which the converter would take for an opening quote.
APOSTROPHE = re.compile(r"(?<=[\s—])'(?=(n|um|em|ll|til|most|long|bout|a'|oman|way|round|fore|cept|spect|stead|nough|uns|nuther|cause)(?![A-Za-z]))")


DIALECT = {
    "maggie-a-girl-of-the-streets": "is|im|er|ud|ill|ell|ere|cause|scuse|spectable|pol'gize",
    "the-house-behind-the-cedars": "is|im|er|ud|s|m|re|ve|d|low|lowed|cross|ten'|tater|liza|lissa|peared|pears|sturb|shamed|less'n|uz|preciates?|member|membered|rived|roun'|bused|ndeed|mongs'|sociatin'|specially|tel|mid",
    "ramona": "n'|s|d|ad|us|count|tend|tain't|pears|peared|thout|prenticed",
    "poems-by-emily-dickinson": "mong",
}


# Closing quotes the converter would turn the wrong way (after a dash or at a line break).
SLIPS = {
    "a-tramp-abroad": [("Gadsby’s\\.‘", "Gadsby’s.’")],
    "the-man-that-corrupted-hadleyburg": [("—“\\)", "—”)"), ("but—‘(\\s*</p>)", r"but—’\1"), ("‘most anything", "’most anything")],
}


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


def curl(s):
    s = re.sub(r"(^|[\s(\[—-])'", "\\1‘", s).replace("'", "’")
    s = re.sub(r'(^|[\s(\[—])"', "\\1“", s).replace('"', "”")
    return s


def title(s):
    s = curl(norm(s).strip(" .:,")).replace("‘MID ", "’MID ").replace("‘Mid ", "’Mid ")
    if any(c.islower() for c in s):
        return s
    words = s.lower().split()
    out = []
    for i, w in enumerate(words):
        core = w.strip("“”‘’().,:;!?—")
        if re.fullmatch(r"[ivxl]+", core) and (core != "i" or len(words) == 1):
            w = w.upper()
        elif not (0 < i < len(words) - 1 and core in SMALL and not words[i - 1].endswith((".", ":", "—", "!", "?"))):
            w = re.sub(r"(^[“‘’(]*|[-—])([^\W\d_])", lambda m: m.group(1) + m.group(2).upper(), w)
        out.append(w)
    return " ".join(out)


def text(el):
    return norm(el.get_text(" ")) if isinstance(el, Tag) else norm(str(el))


def load(path):
    soup = BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser")
    for c in soup.find_all(string=lambda s: isinstance(s, Comment)):
        c.extract()
    for el in soup.select(".pg-boilerplate, #pg-header, #pg-footer, div.fig, figure, p.caption, .pagenum, script, style"):
        el.extract()
    for el in soup.find_all("img"):
        el.extract()
    return soup


def flat(el):
    for c in list(el.children):
        if isinstance(c, NavigableString):
            if c.strip():
                p = BeautifulSoup("<p></p>", "html.parser").p
                p.string = str(c)
                yield p
            continue
        cls = c.get("class") or []
        if c.name in ("div", "section") and not ({"poem", "stanza"} & set(cls)):
            yield from flat(c)
        else:
            yield c


def trim_br(p):
    """Layout <br>s at the start or end of a paragraph are not verse lines."""
    for side in (0, -1):
        while p.contents:
            c = p.contents[side]
            if isinstance(c, NavigableString) and not c.strip():
                c.extract()
            elif isinstance(c, Tag) and (c.name == "br" or (c.name == "a" and not text(c))):
                c.extract()
            else:
                break


class Out:
    def __init__(self):
        self.units = []

    def ch(self, t):
        self.units.append((t, []))

    def add(self, html):
        self.units[-1][1].append(str(html))

    def sub(self, t):
        self.add(f"<h3>{t}</h3>")

    def el(self, el):
        if not isinstance(el, Tag):
            return
        for p in [el] if el.name == "p" else el.find_all("p"):
            trim_br(p)
        if el.name in ("p", "blockquote") and not text(el):
            return
        if re.fullmatch(r"(THE END|The End|THE END\.|FINIS)\.?", text(el)):
            return
        self.add(el)

    def html(self):
        return ("<!doctype html><html><head><meta charset=\"utf-8\"></head><body>\n"
                + "\n".join(f"<h2>{t}</h2>\n" + "\n".join(b) for t, b in self.units) + "\n</body></html>\n")


def simple(soup, o, head, name):
    """head: tag that opens a chapter; name(text) -> chapter title or None."""
    started = False
    for el in flat(soup.body):
        if el.name == head and name(text(el)):
            o.ch(name(text(el)))
            started = True
        elif started:
            if re.fullmatch(r"h[1-6]", el.name):
                o.sub(title(text(el)))
            else:
                o.el(el)


def tom(soup, o):
    def name(t):
        m = re.match(r"CHAPTER [IVXL]+\.\s*(.+)", t)
        return title(m.group(1)) if m else None
    simple(soup, o, "h2", name)


def maggie(soup, o):
    simple(soup, o, "h3", lambda t: t if re.fullmatch(r"Chapter [IVXL]+", t) else None)


def ramona(soup, o):
    simple(soup, o, "h2", lambda t: "Chapter " + t if re.fullmatch(r"[IVXL]+", t) else None)


def cedars(soup, o):
    started = pending = False
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h3" and re.fullmatch(r"[IVXL]+", t):
            started = pending = True
        elif pending and el.name == "h3":
            o.ch(title(t))
            pending = False
        elif started:
            if el.name == "h4":
                el.name = "p"
                el.attrs = {}
                o.add(el)
            elif el.name != "pre":
                o.el(el)


def gilded(soup, o):
    started = False
    for el in flat(soup.body):
        t = text(el)
        m = re.fullmatch(r"CHAPTER ([IVXL]+)\.?", t)
        if el.name == "h2" and m:
            o.ch("Chapter " + m.group(1))
            started = True
        elif el.name == "h3" and t == "APPENDIX.":
            o.ch("Appendix")
        elif started and el.name in ("h2", "h3"):      # the newspaper headline in chapter XLVI
            el.name = "p"
            el.attrs = {}
            o.add(el)
        elif started and el.name != "pre":
            o.el(el)


def roman(n):
    out = ""
    for v, r in ((50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")):
        while n >= v:
            out, n = out + r, n - v
    return out


def tramp(soup, o):
    started, n, letter = False, 0, None
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and t.startswith("CHAPTER "):
            n += 1
            o.ch("Chapter " + roman(n))
            started = True
        elif started and el.name == "h2" and re.fullmatch(r"APPENDIX [A-F]\.", t):
            letter = t[9]
        elif started and el.name == "h3" and letter:
            o.ch(f"Appendix {letter}: {title(t)}")
            letter = None
        elif started and el.name == "h2" and t == "APPENDIX":
            o.ch("Appendix")
        elif started and el.name == "h3":
            t = norm(re.sub(r"\[.*?\]", "", t))
            if t:
                o.sub(title(t))
        elif started:
            if "Transcriber’s Note" in t:
                continue
            for s in el.find_all(string=re.compile(r"\[Figure\s+\d+\]")):
                s.replace_with(re.sub(r"\s*\[Figure\s+\d+\]", "", s))
            o.el(el)
    assert n == 50, n


def twice(soup, o):
    notes = {}
    for p in soup.select("p.footnote"):
        a = p.find_all("a")
        key = a[0].get("id")
        for x in a:
            x.extract()
        p.extract()
        notes[key] = p.decode_contents().strip()
    started, group, late = False, False, []
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and t == "Twice-Told Tales":
            started = True
            continue
        if not started:
            continue
        refs = []
        for a in el.find_all("a", href=re.compile(r"^#fn\d")):
            refs.append(a["href"][1:])
            a.replace_with("*")
        if el.name == "h2":
            for x in late:
                o.add(x)
            late = []
            if t == "Legends of the Province-House":
                group = True
                continue
            t = text(el).replace("*", "").strip()
            m = re.match(r"(?:IV|I{1,3})\.\s+(.+)", t)
            o.ch(("Legends of the Province-House: " if m else "") + title(m.group(1) if m else t))
            late = [f"<p>[* {notes.pop(r)}]</p>" for r in refs]
        elif el.name == "h4":
            o.add(f"<p><i>{title(text(el).replace('*', ''))}{'*' if refs else ''}</i></p>")
            late += [f"<p>[* {notes.pop(r)}]</p>" for r in refs]
        elif t.rstrip(":") != "Footnotes" and (el.name != "hr" or o.units[-1][1]):
            o.el(el)
            for r in refs:
                o.add(f"<p>[* {notes.pop(r)}]</p>")
    for x in late:
        o.add(x)
    assert not notes, notes


def pre_blocks(pre):
    """Twain's tables and side-by-side columns in the Hadleyburg file, set one after the other."""
    lines = [l.rstrip() for l in pre.get_text().strip("\n").split("\n")]
    esc = lambda s: s.replace("&", "&amp;").replace("<", "&lt;")
    first = lines[0].strip()
    if first.startswith("1. ‘What plague spot"):
        cols = [[], []]
        for l in lines:
            parts = re.split(r"(?<=\S)\s{2,}(?=\S)", l.strip(), maxsplit=1)
            if len(parts) == 2:
                cols[0].append(parts[0]); cols[1].append(parts[1])
            elif l.strip():
                cols[1 if len(l) - len(l.lstrip()) > 20 else 0].append(l.strip())
        out = []
        for c in cols:
            s = norm(" ".join(c))
            s = re.sub(r"(\w)- (\w)", r"\1-\2", s)
            out.append(f"<p>{esc(s)}</p>")
        return out
    if first.startswith("The Atheist"):
        cols = [[], []]
        for l in lines:
            parts = re.split(r"(?<=\S)\s{2,}(?=\S)", l.strip(), maxsplit=1)
            if len(parts) == 2:
                cols[0].append(parts[0]); cols[1].append(parts[1])
            elif l.strip():
                cols[1 if len(l) - len(l.lstrip()) > 20 else 0].append(l.strip())
        return ["<p>" + "<br>\n".join(esc(x) for x in c) + "</p>" for c in cols]
    if first.startswith("City"):
        rows = [re.split(r"\s{2,}", l.strip()) for l in lines if l.strip()]
        rows = [[r[0] + ". " + r[1]] + r[2:] if r[0] == "St" else r for r in rows]
        rows = [r if len(r) != 2 or r[0] != "American" else ["\u00a0"] + r for r in rows]
        rows = [["St. Petersburg"] + r[2:] if r[:2] == ["St.", "Petersburg"] else r for r in rows]
        return ["<table>" + "".join("<tr>" + "".join(f"<td>{esc(c)}</td>" for c in r) + "</tr>" for r in rows) + "</table>"]
    if first.startswith("MR. STEPHENSON"):
        cols = [[], []]
        for l in lines:
            parts = re.split(r"\s{2,}", l.strip())
            cols[0].append(parts[0]); cols[1] += parts[1:]
        return ["<p>" + "<br>\n".join(esc(x) for x in cols[0] + cols[1]) + "</p>"]
    return ["<p>" + "<br>\n".join(esc(l.strip()) for l in lines if l.strip()) + "</p>"]


def hadley(soup, o):
    heads = [text(p) for p in soup.select("p.toc")]
    stories = {h.strip(" .") for h in heads}
    for h2 in soup.find_all("h2"):
        pass
    started = False
    inner = re.compile(r"^(\(Translation|\(My Retranslation|ACT )")
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2" and not inner.match(t) and (started or t == "THE MAN THAT CORRUPTED HADLEYBURG"):
            o.ch(title(t))
            started = True
        elif started:
            if re.fullmatch(r"h[1-6]", el.name):
                o.sub(title(re.sub(r"\s*\(1\)", "", t)) + (" (1)" if "(1)" in t else ""))
            elif el.name == "pre":
                for x in pre_blocks(el):
                    o.add(x)
            else:
                o.el(el)


def hiawatha(soup, o):
    started = False
    for el in flat(soup.body):
        t = text(el)
        if el.name == "h2":
            if t == "Introduction":
                started = True
            if started:
                o.ch("Vocabulary" if t == "VOCABULARY" else re.sub(r"^[IVXL]+\s+", "", t))
        elif started:
            if o.units[-1][0] == "Vocabulary" and "poem" in (el.get("class") or []):
                entries = []
                for p in el.find_all("p"):
                    if p.get("class") and entries:
                        entries[-1] += " " + p.decode_contents().strip()
                    else:
                        entries.append(p.decode_contents().strip())
                for x in entries:
                    o.add(f"<p>{x}</p>")
            elif "center" not in (el.get("class") or []):
                o.add(el)


def dickinson(soup, o):
    series = None
    poem, stanza, blanks, note, pending_no = [], [], 0, None, None

    def close_stanza():
        if stanza:
            poem.append('<div class="stanza">' + "".join(stanza) + "</div>")
            stanza.clear()

    def close_poem():
        close_stanza()
        if poem:
            o.add('<div class="poem">' + "\n".join(poem) + "</div>")
            poem.clear()

    def number():
        nonlocal pending_no
        if pending_no:
            o.sub(pending_no)
            pending_no = None

    def line(raw):
        raw = raw.strip("\n").replace("\n", " ").rstrip()
        lead = len(raw) - len(raw.lstrip(" \u00a0"))
        cls = "" if lead < 3 else ' class="i2"' if lead < 6 else ' class="i4"'
        raw = re.sub(r"(?<=\s)'(?=(ll|m|s|d|re|ve)\b)", "’", raw)
        return f"<p{cls}> {raw.strip()}</p>"

    for el in soup.body.children:
        if not isinstance(el, Tag):
            continue
        t = text(el)
        if el.name == "h2":
            close_poem()
            if t.startswith("Index"):
                break
            if t.endswith("Series"):
                series = t
                o.ch(f"{series}: Preface")
            continue
        if series is None:
            continue
        if el.name == "p":
            close_poem()
            if not t or t.startswith(("Edited by", "MABEL LOOMIS TODD and")) or t == "MABEL LOOMIS TODD" and series == "Third Series" and len(o.units[-1][1]) == 0 or t.rstrip(".") == "PREFACE":
                continue
            if el.find("br"):
                stanzas = re.split(r"\n?<br/?>\s*<br/?>\n?", el.decode_contents().strip())
                for st in stanzas:
                    st = [x for x in re.split(r"<br/?>", re.sub(r"<a [^>]*></a>\n?", "", st)) if x.strip()]
                    if st:
                        stanza.extend(line(x) for x in st)
                        close_stanza()
                close_poem()
            else:
                s = el.decode_contents().strip().replace("—-", "—").replace("October , 1896", "October, 1896")
                if "indent" in (el.get("class") or []) and t.startswith(("MY DEAR", "If such", "Truly", "HELEN")):
                    o.add(f"<blockquote><p>{s}</p></blockquote>")
                else:
                    o.add(f"<p>{s}</p>")
            continue
        if el.name == "hr":
            close_poem()
            continue
        if el.name != "div":
            continue
        if not t:
            if not el.find("br"):
                continue
            blanks += 1
            continue
        raw = el.decode_contents()
        if el.find("i") and t == "Belles lettres":
            raw = str(el.find("i"))
        m = re.match(r"\s*(I|II|III|IV)\. (LIFE|LOVE|NATURE|TIME AND ETERNITY)\.\s*$", t)
        if m:
            close_poem()
            o.ch(f"{series}: {title(m.group(2))}")
        elif re.fullmatch(r"[IVXL]+\.", t):
            close_poem()
            number()
            pending_no = t
        elif pending_no and not poem and not stanza and t == t.upper() and re.search(r"[A-Z]{2}", t):
            pending_no = f"{pending_no} {title(t)}"
        elif t.startswith("[") or note is not None:
            number()
            note = (note or []) + [raw.strip()]
            if "]" in t:
                o.add("<p>" + " ".join(note) + "</p>")
                note = None
        else:
            number()
            if blanks >= 2:
                close_stanza()
            stanza.append(line(raw))
        blanks = 0
    close_poem()


BOOKS = {
    "twice-told-tales": (13707, twice),
    "the-gilded-age": (3178, gilded),
    "tom-sawyer-abroad": (91, tom),
    "tom-sawyer-detective": (93, tom),
    "a-tramp-abroad": (119, tramp),
    "the-man-that-corrupted-hadleyburg": (3251, hadley),
    "maggie-a-girl-of-the-streets": (447, maggie),
    "the-house-behind-the-cedars": (472, cedars),
    "ramona": (2802, ramona),
    "the-song-of-hiawatha": (19, hiawatha),
    "poems-by-emily-dickinson": (12242, dickinson),
}


def main(src, out, *slugs):
    src, out = Path(src), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for slug in slugs or BOOKS:
        n, fn = BOOKS[slug]
        o = Out()
        fn(load(src / f"{n}.html"), o)
        page = o.html().replace("—-", "——").replace("_I_", "<i>I</i>")
        page = APOSTROPHE.sub("’", page)
        if slug in DIALECT:
            page = re.sub(r"(?<=[\s—“\"-])'(?=(?:%s)(?![A-Za-z]))" % DIALECT[slug], "’", page, flags=re.I)
        for old, new in SLIPS.get(slug, []):
            page, hits = re.subn(old, new, page)
            assert hits, (slug, old)
        (out / f"{slug}.html").write_text(page, encoding="utf-8")
        t = [u[0] for u in o.units]
        print(f"== {slug}: {len(t)}: " + " | ".join(t if len(t) <= 12 or n in (13707, 3251, 472, 12242, 19) else t[:4] + ["…"] + t[-8:]))


if __name__ == "__main__":
    main(*sys.argv[1:])
