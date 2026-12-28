#!/usr/bin/env python3
"""Normalize the Project Gutenberg files of the American shelf 4, batch f, before tools/bulk/pg_convert.py.

Usage: python3 -I catalog/paths/american4/prepare_f.py <folder of PG files, named <number>.html> <out folder> [slug ...]

Every book comes out as <h2> chapters and <h3> inner headings. Title pages, contents, pictures, producers' notes
and closing lines are dropped; the author's words are not. MIT licence.
"""
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, Comment, Tag

SMALL = {"a", "an", "and", "the", "of", "in", "on", "to", "by", "for", "at", "or", "with", "from", "as", "but"}
TITLES = {"FLOWERS O’ MAY": "Flowers o’ May", "THE BRIDE-TO-BE": "The Bride-to-Be"}


# An apostrophe that opens a clipped word ('at = that, 'cause, 'way), which was typed or would be read as an opening quote.
ELIDED = re.compile(
    r"(?<![^\W\d_])[‘'](?="
    r"(?:(?i:cause|tis|twas|twill|twould|twouldn|tweren|tain|taint|twasn|twixt|em|um|uz|ll|bout|normous|nouncer|nouncin|nounce"
    r"|thyou|ittle|iss|fo|plendid|stid|nuff|leven|mongs|fraid|ickle|lessen|spect|pon|quiah|nis|nishiat[a-z’]*|thout|quaintance"
    r"|nevolent|zackly|tother|scuse|course|phoned|seventies|eighties|cello)"
    r"|way|most|d|s|n|a[’']|at|At(?=[’']s|\s+(?:ole|lady|li)\b)|oo|fore|is(?= town)|Sides(?=,)|less|long|cross|count|rest|rested|sides|tall|o|sif|er|f|pen|lone|th|ny"
    r"|specially|member|entlemen|tend|tended|g|deedums|mos|ese|suede|oor|Oor(?= pitty)|tick"
    r"|\d\d(?!\d)|S(?= way| jus)|M(?= very)|Jav|Ving|Low(?= me)|G[’']way|Lo(?=[,!]))"
    r"(?![A-Za-z]))")
# slips of the same kind that need their words to be found: (as it stands, as printed)
SLIPS = {"the-story-girl": [("so—‘”", "so—’”")],
         "seventeen": [("waitin ‘,", "waitin’,")],
         "penrod-and-sam": [("sense ‘an to", "sense ’an to"), ("sense 'an to", "sense ’an to")]}


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


def title(s):
    s = norm(s).strip(" .").replace("'", "’")
    if s in TITLES:
        return TITLES[s]
    if any(c.islower() for c in s):
        return s
    words = s.lower().split()
    out = []
    for i, w in enumerate(words):
        core = w.strip("“”‘’().,:;!?—")
        if not (0 < i < len(words) - 1 and core in SMALL):
            w = re.sub(r"(^[“‘’(]*|[-—])([^\W\d_])", lambda m: m.group(1) + m.group(2).upper(), w)
        out.append(w)
    return " ".join(out)


def text(el):
    return norm(el.get_text(" "))


def blocks(el):
    """Leaf blocks in document order."""
    for c in el.children:
        if not isinstance(c, Tag):
            if norm(str(c)) not in ("", "EDITH WHARTON"):   # the title page
                raise SystemExit(f"loose text: {str(c)[:80]!r}")
            continue
        cls = c.get("class") or []
        if c.name == "div" and not ({"poem", "poetry-container"} & set(cls)):
            yield from blocks(c)
        elif c.name not in ("br", "a"):
            yield c


def load(path):
    soup = BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser")
    for c in soup.find_all(string=lambda s: isinstance(s, Comment)):
        c.extract()
    for el in soup.select(".pg-boilerplate, #pg-header, #pg-footer, div.figcenter, script, style, .pagenum, img"):
        el.extract()
    return list(blocks(soup.body))


def inner(el):
    return el.decode_contents().strip()


def h2(t):
    return f"<h2>{t}</h2>"


def p(el):
    return f"<p>{inner(el)}</p>"


def lines(el):
    """A <pre> or heading used as front matter: one <p>, its lines kept."""
    if el.name == "pre":
        return "<pre>" + el.decode_contents() + "</pre>"
    return p(el)


def find(bl, name, pattern, start=0):
    for i in range(start, len(bl)):
        if bl[i].name == name and re.search(pattern, text(bl[i])):
            return i
    raise SystemExit(f"not found: {name} {pattern}")


def body(bl, out, head=lambda el, t: None):
    """The chapters. head() answers for a heading: the HTML to put out."""
    for i, el in enumerate(bl):
        t = text(el)
        if el.name in ("h1", "h2", "h3", "h4", "h5"):
            out.append(head(el, t))
        elif el.name == "hr":
            continue
        elif not t:
            # an empty paragraph with one line break between two text paragraphs is a section break
            if (el.name == "p" and len(el.find_all("br")) == 1 and i and i + 1 < len(bl)
                    and bl[i - 1].name == "p" and text(bl[i - 1]) and bl[i + 1].name == "p" and text(bl[i + 1])):
                out.append("<hr>")
        elif t in ("THE END", "END OF VOL. I"):
            continue
        else:
            while el.contents and (getattr(el.contents[0], "name", None) == "br" or not str(el.contents[0]).strip()):
                el.contents[0].extract()
            out.append(str(el))


def bostonians(pg, out):
    part = [None]

    def head(el, t):
        if t.startswith("BOOK "):
            part[0] = title(t)
            return ""
        if t == "( Continued )":
            part[0] = None
            return ""
        if not re.fullmatch(r"[IVXL]+", t):
            raise SystemExit(f"heading {t}")
        name = (f"{part[0]}: " if part[0] else "") + "Chapter " + t
        part[0] = None
        return h2(name)

    for n in (19717, 19718):
        bl = load(pg / f"{n}.html")
        i = find(bl, "h2", "^BOOK ")
        body(bl[i:], out, head)


def parted(n, part_pattern, chapter_tag):
    def go(pg, out, bl=None):
        bl = load(pg / f"{n}.html")
        e = next(el for el in bl if "poetry-container" in (el.get("class") or []))
        out += [h2("Epigraph"), str(e)]
        i = find(bl, chapter_tag, part_pattern)
        part = [None]

        def head(el, t):
            if re.search(part_pattern, t):
                part[0] = title(t) if n == 65636 else "Book " + t.split()[1]
                return ""
            if not re.fullmatch(r"[IVXL]+", t):
                raise SystemExit(f"heading {t}")
            name = (f"{part[0]}: " if part[0] else "") + "Chapter " + t
            part[0] = None
            return h2(name)

        body(bl[i:], out, head)
    return go


def chapter_heads(el, t):
    if el.name == "h2":
        m = re.match(r"(?:CHAPTER )?[IVXL]+\. (.+)", t)
        return h2(title(m.group(1)) if m else title(t))
    if t == "THE END.":
        return ""
    if t.endswith("LETTER"):
        return f"<h3>{title(t)}</h3>"
    return p(el)


def story_girl(pg, out):
    bl = load(pg / "5342.html")
    out += [h2("Epigraph"), lines(bl[find(bl, "pre", "form of life and light")]),
            h2("Dedication"), p(bl[find(bl, "h4", "^TO MY COUSIN")])]
    body(bl[find(bl, "h2", "^CHAPTER I\\."):], out, chapter_heads)


def golden_road(pg, out):
    bl = load(pg / "316.html")
    out += [h2("Epigraph"), p(bl[find(bl, "p", "rose-lipped comrade")]),
            h2("Dedication"), p(bl[find(bl, "p", "THE MEMORY OF Aunt Mary")])]
    rest = [el for el in bl[find(bl, "h2", "^FOREWORD"):]
            if not (el.name == "p" and text(el) == "THE GOLDEN ROAD")]
    note = rest.pop(find(rest, "p", r"^1 \( return \)"))
    note = norm(note.get_text(" ").split("return )")[1] if "return )" in note.get_text(" ") else note.get_text(" ").split(")", 1)[1])
    ref = next(el for el in rest if el.find("a", id="linknoteref-1"))
    ref.find("a", id="linknoteref-1").decompose()
    rest.insert(rest.index(ref) + 1, BeautifulSoup(f"<p>{note}</p>", "html.parser").p)
    body(rest, out, chapter_heads)


def chronicles(pg, out):
    bl = load(pg / "1354.html")
    out += [h2("Dedication"), lines(bl[find(bl, "pre", "THE MEMORY OF")]),
            h2("Epigraph"), lines(bl[find(bl, "pre", "unsung beauty")])]
    body(bl[find(bl, "h2", r"^I\. "):], out, chapter_heads)


def kilmeny(pg, out):
    bl = load(pg / "5341.html")
    out += [h2("Dedication"), p(bl[find(bl, "h4", "^TO MY COUSIN")]),
            h2("Epigraph"), lines(bl[find(bl, "pre", "lovely grace")])]
    rest = bl[find(bl, "h2", r"^CHAPTER I\."):]
    sig = rest[find(rest, "pre", "^“KILMENY\\.”$")]
    sig.name = "p"
    sig.string = text(sig)
    body(rest, out, chapter_heads)


def seventeen(pg, out):
    bl = load(pg / "1611.html")
    out += [h2("Dedication"), p(bl[find(bl, "h4", "^TO S")])]
    num = [None]

    def head(el, t):
        if el.name == "h2":
            num[0] = t
            return ""
        assert num[0] and el.name == "h3", t
        num[0] = None
        return h2(title(t))

    body(bl[find(bl, "h2", "^I$"):], out, head)


def penrod(pg, out):
    bl = load(pg / "1158.html")
    rest = bl[find(bl, "h2", r"^CHAPTER I\."):]
    card = rest[find(rest, "pre", "Amy Rennsdale")]
    rows = [norm(x.strip(" |")) for x in card.get_text().split("\n")]
    rows = [x for x in rows if x and not re.fullmatch(r"[_—|]+", x)]
    card.name = "p"
    card.clear()
    card.append(BeautifulSoup("<br/>".join(re.sub(r"\s*\|\s*", " ", x) for x in rows), "html.parser"))
    body(rest, out, chapter_heads)
    # the two handwritten notices, transcribed by the producers in one run with the text
    for k, s in enumerate(out):
        if "handwritten illustration" in s:
            t = norm(BeautifulSoup(s, "html.parser").get_text())
            m = re.fullmatch(r"(.*?\(See Fig\. II\.\)) —+\[Transcribed from handwritten illustration for Project \w+:\] (FIG\. I\..*)", t)
            out[k] = f"<p>{m.group(1)}</p>\n<p>{m.group(2)}</p>"
        elif s.startswith("<p>") and norm(BeautifulSoup(s, "html.parser").get_text()).startswith("FIG II."):
            out[k] = re.sub(r"\s*—{3,}", "", s)


BOOKS = {"the-bostonians": bostonians, "a-lost-lady": parted(65636, "^PART ", "h4"),
         "twilight-sleep": parted(70844, "^BOOK ", "h2"), "the-story-girl": story_girl,
         "the-golden-road": golden_road, "chronicles-of-avonlea": chronicles,
         "kilmeny-of-the-orchard": kilmeny, "seventeen": seventeen, "penrod-and-sam": penrod}

if __name__ == "__main__":
    pg, dest = Path(sys.argv[1]), Path(sys.argv[2])
    dest.mkdir(parents=True, exist_ok=True)
    for slug in sys.argv[3:] or BOOKS:
        out = []
        BOOKS[slug](pg, out)
        page = "\n".join(x for x in out if x)
        for old, new in SLIPS.get(slug, []):
            page = page.replace(old, new)
        page = ELIDED.sub("’", page)
        (dest / f"{slug}.html").write_text(
            '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>\n' + page + "\n</body></html>\n",
            encoding="utf-8")
        print(slug, sum(x.startswith("<h2>") for x in out), "chapters")
