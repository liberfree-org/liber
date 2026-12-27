#!/usr/bin/env python3
"""Normalize the Project Gutenberg HTML of batch b (children's books) before pg_convert.py.

Usage: python3 catalog/paths/american/prepare_b.py <pg-dir> <out-dir> [slug...]
Writes <out-dir>/<slug>.html: one <h2> per chapter, then the author's text only.
<pg-dir> holds <n>.html as downloaded (38567 and 41127 are PG's improved editions of 2726 and 2804).
"""
import copy, re, sys
from html import escape
from pathlib import Path
from bs4 import BeautifulSoup, NavigableString, Tag

HEAD = re.compile("^h[1-6]$")
SRC = {"eight-cousins": 38567, "rose-in-bloom": 41127, "an-old-fashioned-girl": 2787, "annes-house-of-dreams": 544,
       "rainbow-valley": 5343, "rilla-of-ingleside": 3796, "rebecca-of-sunnybrook-farm": 498, "what-katy-did": 8994,
       "the-merry-adventures-of-robin-hood": 10148, "hans-brinker": 764, "daddy-long-legs": 157, "the-velveteen-rabbit": 11757}
SMALL = {"a", "an", "and", "the", "of", "in", "on", "to", "by", "for", "at", "or", "with", "from", "but", "as"}


def norm(s):
    return re.sub(r"\s+", " ", s).strip()


def curly(s):
    s = re.sub(r"(^|[\s—-])\"", "\\1“", s).replace('"', "”")
    s = re.sub(r"(^|[\s—“])'", "\\1‘", s).replace("'", "’")
    return s.replace("--", "—")


def title(t):
    t = curly(norm(t).rstrip(". ")).replace(".”", "”")
    if t != t.upper():
        words = t.split()
    else:
        words = t.lower().split()
    out = []
    for i, w in enumerate(words):
        core = w.strip("“”‘’.,;:!?")
        if 0 < i < len(words) - 1 and core.lower() in SMALL and not out[-1].endswith((":", "—", ";")):
            out.append(w.lower())
        else:   # capitalise the first letter, and after a hyphen or dash
            out.append(re.sub(r"(^[“‘(]*|[-—][“‘]?)(\w)", lambda m: m.group(1) + m.group(2).upper(), w))
    return " ".join(out).replace("O’dreams", "O’Dreams")


def load(pg, n):
    s = BeautifulSoup((pg / f"{n}.html").read_text(encoding="utf-8", errors="replace"), "html.parser")
    for t in s.select("#pg-header, #pg-footer, style, script, .pg-boilerplate, .pagenum, .figcenter, .figleft, .figright"):
        t.decompose()
    for t in s.find_all("img"):
        t.decompose()
    return s


def text_of(el):
    return norm(el.get_text(" "))


def poem(s, stanzas):
    """stanzas: [[raw line with its leading spaces as (indent, [nodes])]]"""
    div = s.new_tag("div", attrs={"class": "poem"})
    for lines in stanzas:
        if not lines:
            continue
        st = s.new_tag("div", attrs={"class": "stanza"})
        base = min(i for i, _ in lines)
        for ind, nodes in lines:
            sp = s.new_tag("span", attrs={"class": f"i{min(8, (ind - base) // 2 * 2)}"})
            sp.append(" ")   # so a quote at the start of a line curls the right way
            for n in nodes:
                sp.append(n)
            st.append(sp)
        div.append(st)
    return div


def br_lines(s, p):
    """A <p> or <div> of <br>-separated lines -> [(indent, nodes)], keeping inline markup."""
    lines, cur = [], []
    for c in list(p.children):
        if isinstance(c, Tag) and c.name == "br":
            lines.append(cur)
            cur = []
        else:
            cur.append(c.extract())
    lines.append(cur)
    out = []
    for nodes in lines:
        raw = "".join(n.get_text() if isinstance(n, Tag) else str(n) for n in nodes)
        if not raw.strip():
            continue
        raw = raw.strip("\n\r")
        ind = len(raw) - len(raw.lstrip())
        if nodes and isinstance(nodes[0], Tag) and "margin-left" in (nodes[0].get("style") or ""):
            ind = 2 + int(float(re.search(r"([\d.]+)em", nodes[0]["style"]).group(1)) * 2)
        if nodes and isinstance(nodes[0], NavigableString):
            nodes[0] = NavigableString(str(nodes[0]).lstrip())
        out.append((ind, nodes))
    return out


def pre_poem(s, txt):
    txt = re.sub(r'^(\s*)"[ \t]*\n\s*', r'\1"', txt.strip("\n"))
    stanzas = []
    for st in re.split(r"\n[ \t]*\n", txt):
        lines = []
        for ln in st.split("\n"):
            if ln.strip():
                ln = ln.replace("\t", "    ")
                lines.append((len(ln) - len(ln.lstrip()), [NavigableString(ln.strip())]))
        stanzas.append(lines)
    return poem(s, stanzas)


def para(s, text, cls=None):
    p = s.new_tag("p", attrs={"class": cls} if cls else {})
    p.string = text
    return p


def lower_opening(p, fix=None):
    """Printed small-capital openings ("IT'S time", "DEAR POLLY,") -> ordinary case."""
    nodes = [n for n in p.find_all(string=True) if n.strip()]
    if not nodes:
        return
    n = nodes[0]
    m = re.match(r"^(\s*[\"'“‘]*)((?:[A-Z][A-Z’'\-]*[,;]?(?:\s+|$))+)", str(n))
    if not m or not re.search(r"[A-Z]['’]?[A-Z]", m.group(2)):
        return
    words = re.split(r"(\s+)", m.group(2))
    first = True
    for i, w in enumerate(words):
        if not w.strip():
            continue
        if re.fullmatch(r"I([’'][A-Z]+)?[,;]?", w):
            words[i] = "I" + w[1:].lower()
        else:
            words[i] = w.capitalize() if first else w.lower()
            if fix and words[i].rstrip(",;").capitalize() in fix:
                words[i] = words[i][:1].upper() + words[i][1:]   # a name
        first = False
    n.replace_with(NavigableString(m.group(1) + "".join(words) + str(n)[m.end():]))


def flat(el):
    """Blocks in order, unwrapping layout wrappers."""
    for c in el.children:
        if not isinstance(c, Tag):
            continue
        cls = c.get("class") or []
        if c.name in ("div", "section", "article") and not {"poem", "cap", "chaptertitle", "sig", "blockquot", "unindent"} & set(cls):
            if any(isinstance(x, NavigableString) and x.strip() for x in c.children):
                c.name = "p"
                yield c
            else:
                yield from flat(c)
        else:
            yield c


class Chapters:
    def __init__(self):
        self.list = []

    def new(self, t):
        self.list.append((t, []))

    def add(self, el):
        if not self.list:
            raise SystemExit(f"text before the first chapter: {text_of(el)[:80]!r}")
        self.list[-1][1].append(el)


def generic(s, slug, el, ch):
    """Ordinary blocks shared by every book."""
    cls = set(el.get("class") or [])
    if el.name in ("br", "a"):
        return
    if el.name == "hr":
        if ch.list and ch.list[-1][1]:
            ch.add(el)
        return
    if el.name == "pre":
        if el.get_text().strip():
            ch.add(pre_poem(s, el.get_text()))
        return
    if not text_of(el):
        return
    if el.name == "p" and "poem" in cls:
        ch.add(poem(s, [br_lines(s, el)]))
        return
    if el.name == "div" and "poem" in cls:
        if not el.find(class_=re.compile(r"^(stanza|i\d+)$")):
            el = poem(s, [br_lines(s, el)])
        ch.add(el)
        return
    if el.name == "div" and cls & {"cap", "unindent", "sig"}:
        el.name = "p"
        del el["class"]
    if el.name == "div" and "blockquot" in cls:
        el.name = "blockquote"
        for sig in el.find_all("div", class_="sig"):
            sig.name = "p"
    ch.add(el)


def blocks(s):
    return list(flat(s.body))


def from_heading(els, pred):
    for i, el in enumerate(els):
        if pred(el):
            return els[i:]
    raise SystemExit("start not found")


def eight_cousins(s):
    ch = Chapters()
    els = from_heading(blocks(s), lambda e: e.name == "h2" and text_of(e) == "PREFACE.")
    skip = False
    for el in els:
        cls = set(el.get("class") or [])
        t = text_of(el)
        if el.name == "h3" or "tnote" in cls or "adtitle" in cls or t.startswith("END OF PART FIRST"):
            break
        if el.name == "h2":
            skip = t in ("CONTENTS.", "EIGHT COUSINS.")
            if t == "PREFACE.":
                ch.new("Preface")
        elif "chaptertitle" in cls:
            skip = False
            x = title(norm(el.get_text()))
            ch.new(x.replace("And what Came of It", "And What Came of It"))
        elif not skip:
            if "cap" in cls:
                lower_opening(el, fix={"Alec", "Rose", "Phebe", "Mac"})
            generic(s, "ec", el, ch)
    return ch


def rose_in_bloom(s):
    ch = Chapters()
    els = from_heading(blocks(s), lambda e: e.name == "h2" and text_of(e) == "PREFACE.")
    skip = False
    for el in els:
        cls = set(el.get("class") or [])
        t = text_of(el)
        if "tn" in cls or t.startswith(("Transcriber", "Cambridge: Press")):
            break
        if el.name == "h2":
            skip = t in ("CONTENTS.", "ROSE IN BLOOM.") or t.startswith("CHAPTER")
            if t == "PREFACE.":
                ch.new("Preface")
        elif el.name == "h3":
            ch.new(title(t))
            skip = False
        elif not skip:
            generic(s, "rb", el, ch)
    return ch


def old_fashioned(s):
    ch = Chapters()
    els = from_heading(blocks(s), lambda e: e.name == "h2" and text_of(e) == "Preface")
    skip, opening = False, False
    for el in els:
        t = text_of(el)
        if HEAD.match(el.name):
            m = re.match(r"CHAPTER [IVXL]+\. (.*)", t)
            if m:
                ch.new(title(m.group(1)))
                skip, opening = False, True
            elif t == "Preface":
                ch.new("Preface")
                opening = True
            else:
                skip = True
        elif not skip and el.name != "table":
            if opening and t:
                lower_opening(el, fix={"Polly"})
                opening = False
            generic(s, "of", el, ch)
    return ch


def montgomery_h3(s, slug):
    """Anne's House and Rilla: <h3>number</h3> <h3>title</h3> pairs."""
    ch = Chapters()
    els = blocks(s)
    if slug == "ah":
        ch.new("Dedication")
        ch.add(para(s, "“To Laura, in memory of the olden time.”"))
        assert any(text_of(e) == "“To Laura, in memory of the olden time.”" for e in els)
    started = number = False
    for el in els:
        t = text_of(el)
        if el.name == "h3":
            if re.fullmatch(r"CHAPTER [IVXL0-9]+", t):
                started, number = True, True
            elif number:
                ch.new(title(t))
                number = False
        elif started:
            generic(s, slug, el, ch)
    return ch


def rainbow(s):
    ch = Chapters()
    els = blocks(s)
    ch.new("Dedication")
    for el in els:
        if text_of(el).startswith("“The thoughts of youth") or text_of(el).startswith("TO THE MEMORY"):
            ch.add(para(s, text_of(el)))
    assert len(ch.list[0][1]) == 2
    started = False
    for el in els:
        t = text_of(el)
        if el.name == "h3" and t == "THE END":
            break
        if el.name == "h2" and t.startswith("CHAPTER"):
            started = True
            ch.new(title(re.match(r"CHAPTER [IVXL]+\. (.*)", t).group(1)))
        elif started:
            generic(s, "rv", el, ch)
    return ch


def rebecca(s):
    ch = Chapters()
    started = number = front = False
    for el in blocks(s):
        t = text_of(el)
        if el.name == "h3" and t == "TO MY MOTHER":
            ch.new("To My Mother")
            front = True
        elif el.name == "h2":
            front = False
        elif el.name == "h3":
            if re.fullmatch(r"[IVXL]+", t):
                started, number = True, True
            elif number:
                ch.new(title(t))
                number = False
        elif el.name == "pre" and "might have been" in el.get_text():
            cols = [re.split(r"\s{3,}", ln.strip()) for ln in el.get_text().split("\n") if ln.strip()]
            ch.add(poem(s, [[(0, [NavigableString(c[i])]) for c in cols] for i in (0, 1)]))
        elif started or front:
            generic(s, "rb", el, ch)
    return ch


def katy(s):
    ch = Chapters()
    started = front = False
    for el in blocks(s):
        t = text_of(el)
        cls = set(el.get("class") or [])
        if t == "TO FIVE.":
            ch.new("To Five")
            front = True
        elif t == "CONTENTS":
            front = False
        elif el.name == "h4":
            ch.new(title(t))
            started = True
        elif HEAD.match(el.name):
            continue
        elif started or front:
            generic(s, "wk", el, ch)
    return ch


ROBIN_NAMES = {"Robin", "Hood", "John", "Little", "Sheriff", "Nottingham", "Will", "Stutely", "Richard", "Sir", "King",
               "Allan", "Dale", "Midge", "Eleanor", "Queen", "England", "Sherwood"}


def robin(s):
    ch = Chapters()
    for tb in s.find_all("table"):
        pre = tb.find("pre")
        if not pre:
            tb.decompose()   # table of contents
            continue
        txt = pre.get_text()
        if re.match(r"\s*\d+\s", txt):   # the author's footnote, set in brackets where it stands
            tb.replace_with(para(s, "[" + curly(norm(re.sub(r"^\s*\d+", "", txt))) + "]"))
        else:
            tb.replace_with(pre.extract())
    for a in s.find_all("a", href=re.compile("^#note-")):
        a.decompose()
    els = from_heading(blocks(s), lambda e: e.name == "h2" and text_of(e) == "PREFACE")
    skip, opening = False, False
    for el in els:
        t = text_of(el)
        if el.name == "h2":
            skip = t == "Contents"
            if not skip:
                ch.new(title(t))
                opening = True
        elif not skip and t:
            if opening and t == "FROM THE AUTHOR TO THE READER":
                sub = s.new_tag("h3")
                sub.string = t
                ch.add(sub)
                continue
            if opening and el.name == "p" and re.match(r"[\"“]?[A-Z]+ [A-Z]+", t):
                lower_opening(el, fix=ROBIN_NAMES)
                opening = False
            generic(s, "rh", el, ch)
    return ch


def hans(s):
    for sp in s.find_all(string=re.compile(r"\*\{")):
        if not sp.find_parent("pre"):
            sp.replace_with(NavigableString(str(sp).replace("*{", "[")))
    for p in s.find_all("p"):
        if "[" in p.get_text():
            for x in p.find_all(string=re.compile(r"\}")):
                x.replace_with(NavigableString(str(x).replace("}", "]")))
    for pre in s.find_all("pre"):
        txt = pre.get_text()
        if "Tulip Mania" in txt:
            paras = [norm(x) for x in re.split(r"\n[ \t]*\n", txt.replace("*{", "[").replace("}", "]").strip())]
            for x in paras:
                pre.insert_before(para(s, x))
            pre.decompose()
        elif "*{" in txt:
            pre.string = txt.replace("*{", "[").replace("}", "]")
    ch = Chapters()
    ch.new("Dedication")
    ch.add(para(s, "To my father James J. Mapes this book is dedicated in gratitude and love"))
    els = from_heading(blocks(s), lambda e: e.name == "h2" and text_of(e) == "Preface")
    skip = False
    for el in els:
        t = text_of(el)
        if el.name == "h2":
            ch.new("A Letter from Holland" if t == "A LETTER FROM HOLLAND" else title(t))
            skip = False
        elif "toc" in (el.get("class") or []) or el.name == "blockquote" and "CONTENTS" in t:
            continue
        elif not skip:
            generic(s, "hb", el, ch)
    return ch


def daddy(s):
    ch = Chapters()
    els = from_heading(blocks(s), lambda e: e.name == "h2" and text_of(e) == "TO YOU")
    ch.new("Dedication")
    ch.add(para(s, "To You"))
    for el in els[1:]:
        t = text_of(el)
        if t == "Blue Wednesday" and len(ch.list) == 1:
            ch.new("Blue Wednesday")
        elif t == "The Letters of" and len(ch.list) == 2:
            ch.new("The Letters of Miss Jerusha Abbott to Mr. Daddy-Long-Legs Smith")
        elif len(ch.list) == 3 and not ch.list[-1][1] and t in ("Miss Jerusha Abbott", "to", "Mr. Daddy-Long-Legs Smith"):
            continue
        elif el.name == "h5":
            ch.add(para(s, t))
        else:
            generic(s, "dl", el, ch)
    return ch


def velveteen(s):
    ch = Chapters()
    ch.new("Dedication")
    els = blocks(s)
    ded = [e for e in els if text_of(e).startswith("To Francesco Bianco")]
    ch.add(ded[0])
    ch.new("The Velveteen Rabbit")
    els = from_heading(els, lambda e: text_of(e).startswith("HERE was once"))
    first = els[0].find(string=re.compile("HERE was"))
    first.replace_with(NavigableString(str(first).replace("HERE was", "There was")))   # the drop capital T was a picture
    for el in els:
        if "xhtml_p_align" in (el.get("class") or []):
            continue   # captions of the pictures
        generic(s, "vr", el, ch)
    return ch


BOOKS = {"eight-cousins": eight_cousins, "rose-in-bloom": rose_in_bloom, "an-old-fashioned-girl": old_fashioned,
         "annes-house-of-dreams": lambda s: montgomery_h3(s, "ah"), "rainbow-valley": rainbow,
         "rilla-of-ingleside": lambda s: montgomery_h3(s, "ri"), "rebecca-of-sunnybrook-farm": rebecca,
         "what-katy-did": katy, "the-merry-adventures-of-robin-hood": robin, "hans-brinker": hans,
         "daddy-long-legs": daddy, "the-velveteen-rabbit": velveteen}


# dropped first letters ("'phone", "'cept"), which the source or the converter turns into an opening quote
ELIDED = re.compile(r"(?<![A-Za-z])['‘](?=(cause|most|way|fore|em|n|Bijah|twas|dopt|specially|tause|shamed|pears|Tennyrate|phone|phoned|"
                    r"cept|sif|thout|Tisn|Sides|tention|normous|Course|zackly|fraid|nough|spected|lt|prise|uns|"
                    r"appy|Tis|cross(?=\s+country)|Evening(?=, girl)|a(?= did)|Dopt)\b(?!['’])|(Tisn|T|Tain)(?=['’](t|ain)))")
SPACED = re.compile(r"(?<=\s)'(?=(ll|s|m|re|ve|d|t|n)\b(?!['’]))")   # "he 'll", "it is n't", as printed


def tidy(el):
    """Small repairs so quotes and apostrophes turn the right way."""
    for t in list(el.find_all(string=True)):
        x = SPACED.sub("’", ELIDED.sub("’", str(t)))
        x = re.sub(r"(?<![A-Za-z])['‘]n['’](?![A-Za-z])", "’n’", x)   # Mirandy ’n’ Jane
        x = x.replace("burden, ' 'will", "burden,' 'will")
        x = re.sub(r"(to—|now!)\s+\"", r'\1"', x)
        if x != str(t):
            t.replace_with(NavigableString(x))
    for sp in el.find_all("span", class_=re.compile(r"^i\d+$")):
        sp.insert(0, " ")
    for p in ([el] if el.name == "p" else []) + el.find_all("p"):   # a trailing <br> is not verse
        while p.contents:
            last = p.contents[-1]
            if isinstance(last, NavigableString) and not last.strip() or isinstance(last, Tag) and last.name == "br":
                last.extract()
            else:
                break
    # "now!</i> \"" : a space between the last word and the closing quote
    for i in el.find_all("i"):
        n = i.next_sibling
        if i.get_text().endswith("!") and isinstance(n, NavigableString) and re.match(r'\s+"\s*$', str(n)):
            n.replace_with(NavigableString(str(n).lstrip()))


def main():
    pg, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for slug in sys.argv[3:] or BOOKS:
        s = load(pg, SRC[slug])
        ch = BOOKS[slug](s)
        for _, els in ch.list:
            for el in els:
                tidy(el)
        html = ["<html><head><meta charset=\"utf-8\"></head><body>"]
        for t, els in ch.list:
            html.append(f"<h2>{escape(t, quote=False)}</h2>")
            for el in els:
                x = str(el)
                if slug == "an-old-fashioned-girl":
                    x = x.replace("[Page] ", "").replace("[Page]\n      ", "")
                html.append(x)
        (out / f"{slug}.html").write_text("\n".join(html) + "\n</body></html>\n", encoding="utf-8")
        print(slug, len(ch.list), [t for t, _ in ch.list])


if __name__ == "__main__":
    main()
