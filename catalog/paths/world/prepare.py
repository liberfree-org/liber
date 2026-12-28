#!/usr/bin/env python3
"""Even out Project Gutenberg's files for the world classics before tools/bulk/pg_convert.py.

Usage: python3 catalog/paths/world/prepare.py <folder of PG html files, named <slug>.html> <out folder> [slug ...]

Novels go through the Dumas shelf's tool (catalog/paths/h/prepare.py). Plays and long poems are read here: a play becomes
<p class="speech"><b class="persona">Name</b> <i class="direction">(aside)</i> words</p> (class "verse" when it is in lines).
Only headings, speaker labels, footnotes and publishers' matter are touched; no word of the text is changed. MIT licence.
"""
import re
import sys
from html import escape
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "h"))
import prepare as base  # noqa: E402

norm, tidy = base.norm, base.tidy
NOVELS = {
    "the-red-and-the-black": dict(heads=["h3", "h4"], start="^INTRODUCTION", stop=r"^THE END",
        skip=r"^THE RED AND THE BLACK$", strip=r"^$"),
    "a-hero-of-our-time": dict(heads=["h2"], start="^FOREWORD BY", stop="^FOOTNOTES", part=r"^BOOK (I|III|IV|V)\b",
        skip="^TAMAN$", strip="^$", label=r"CHAPTER ([IVXLC]+)(\. \d+\w* (May|June)\.)?",
        titles={"Book II Maksim Maksimych": "Maksim Maksimych", "Book III the First Extract from Pechorin’s Diary": "Taman",
                "Book IV the Second Extract from Pechorin’s Diary": "The Fatalist", "Foreword to Books III, IV, and V": "Foreword to Pechorin’s Diary"}),
    "therese-raquin": dict(heads=["h2"], start="^PREFACE", skip="^TH.R.SE RAQUIN$"),
    "oblomov": dict(heads=["h2"], start="^PART I$", part="^PART"),
}
# The Song of Roland has numbered stanzas and no chapters: these groups end where the story turns.
ROLAND = [(1, 26), (27, 53), (54, 79), (80, 103), (104, 127), (128, 151), (152, 176), (177, 202), (203, 234), (235, 266), (267, 291)]


HERO = [(r"BOOK I BELA\s*</h2>\s*<h3>\s*THE HEART OF A RUSSIAN\s*</h3>", "BOOK I BELA</h2>"),
        (r"<h2>\s*FOREWORD\s*</h2>", "<h2>FOREWORD BY THE TRANSLATORS</h2>"),
        (r"(BOOK III THE FIRST EXTRACT FROM PECHORIN’S DIARY\s*</h2>)", r"\1<p>The First Extract from Pechorin’s Diary</p>"),
        (r"(BOOK IV THE SECOND EXTRACT FROM PECHORIN’S DIARY\s*</h2>)\s*<p>\s*THE FATALIST\s*</p>", r"\1<p>The Second Extract from Pechorin’s Diary</p>"),
        (r"<p>\s*PRINCESS MARY <a id=\"link2HCH0011\">\s*(?:<!--.*?-->)?\s*</a>\s*</p>", ""),
        (r"<h2>\s*PREFACE TO THE SECOND EDITION\s*</h2>\s*<h3>\s*\(By the Author\)\s*</h3>", "<h2>AUTHOR’S PREFACE TO THE SECOND EDITION</h2>")]


def soup_of(f):
    s = BeautifulSoup(f.read_text(encoding="utf-8"), "html.parser")
    for x in s.select("#pg-header,#pg-footer,#pg-machine-header,.pagenum,script,style,head"):
        x.decompose()
    for c in s.find_all(string=lambda x: isinstance(x, Comment)):
        c.extract()
    return s


def esc(t):
    return escape(t, quote=False)


def mark(t, op="("):
    """Set the stage directions of a speech in italics; an unclosed one runs to the end."""
    a, b = ("(", ")") if op == "(" else ("[", "]")
    out, i = "", 0
    while (j := t.find(a, i)) >= 0:
        k = t.find(b, j)
        k = len(t) if k < 0 else k + 1
        while k < len(t) and t[k] in ".:" and (k + 1 == len(t) or t[k + 1] in " \n") and op == "(" and not t[i:j].strip():
            k += 1
        out += t[i:j] + f'<i class="direction">{t[j:k]}</i>'
        i = k
    return out + t[i:]


def speech(name, text, cls="speech"):
    return f'<p class="{cls}"><b class="persona">{esc(name)}</b> {text}</p>'


def direction(t):
    return f'<p class="direction">{t}</p>'


def heading(t):
    return f"<h2>{esc(t)}</h2>"


# ---------- the plays in prose
CAST = {"Dr. Stockmann", "Hovstad", "Peter Stockmann", "Mrs. Stockmann", "Aslaksen", "Petra", "Billing", "Morten Kiil", "Horster", "Morten",
        "Ejlif", "Horsier", "Others", "Another", "Hovstad and Billing", "Ejlif and Morten"}
PEOPLE = re.compile(r"Citizen|Man\b|Men\b|Voice|voices|[Cc]rowd|Shouts|Workman|Boys")


def enemy(s):
    out, prev = [], None
    names = ["Mrs. Stockmann", "Dr. Stockmann", "Peter Stockmann"]
    kids = s.body.find_all(["h3", "h2", "p"])
    for el in kids:
        t = norm(el.get_text(" ") if el.name != "p" else el.get_text())
        if el.name == "h3" and re.fullmatch(r"ACT [IV]+", t):
            out.append(heading("Act " + t[4:]))
            continue
        if el.name in ("h2", "h3"):
            if t == "Translated by R. Farquharson Sharp":
                out.append(heading("Characters"))
            continue
        if not t or t == "DRAMATIS PERSONAE" or not out or el.find_parent("table"):
            continue
        if not any("<h2>Act" in x for x in out):      # the list of characters
            if el.find("br"):
                rows = re.sub(r"Mayor of the\s+Town", "Mayor of the Town", el.get_text())
                out.append("<ul>" + "".join(f"<li>{esc(norm(r))}</li>" for r in rows.split("\n") if r.strip()) + "</ul>")
            else:
                out.append(f"<p>{esc(t)}</p>")
            continue
        m = (re.match(r"(Another Man, beside him|Aslaksen(?= Good))()\.?\s*(.*)$", t, re.S)
             or re.match(r"(Dr\. Stockmann) (\([^)]*\.\))\s*(.*)$", t, re.S)
             or re.match(r"((?:(?:Mrs|Dr|Mr)\. )?[A-Z\d][^.,(!?—:;\[]{1,44}?)\s*(\([^)]*\))?[.,]\s*(.*)$", t, re.S))
        if "dialog" in (el.get("class") or []) and m and (m[1] in CAST or PEOPLE.search(m[1])):
            d = f'<i class="direction">{esc(m[2])}</i> ' if m[2] else ""
            out.append(speech(m[1].replace("Horsier", "Horster"), d + mark(esc(m[3]))))
            names.append(m[1])
        elif t.startswith("("):
            out.append(direction(esc(t)))
        else:
            print("  odd:", el.get("class"), t[:110])
            out.append(f'<p class="speech">{mark(esc(t))}</p>' if "dialog" in (el.get("class") or []) else f"<p>{esc(t)}</p>")
    from collections import Counter
    print("  names:", Counter(names).most_common(60))
    return out


def builder(s):
    out, name, body, notes = [], None, s.body, []
    on = False
    def walk(el):
        for c in el.children:
            if isinstance(c, NavigableString):
                if norm(str(c)):
                    yield "text", norm(str(c))
            elif c.name in ("h1", "h2", "h3", "p", "pre", "table"):
                yield c.name, c
            elif c.name not in ("br", "hr"):
                yield from walk(c)
    for kind, el in walk(body):
        if kind == "pre":          # a word divided at the end of a typed line
            for x in el.find_all(string=re.compile(r"\w-\s*\n")):
                x.replace_with(re.sub(r"(\w-)\s*\n\s*", r"\1", str(x)))
        t = el if kind == "text" else norm(el.get_text())
        if kind == "h2" and t.startswith("INTRODUCTION"):
            on = True
            out.append(heading("Introduction by William Archer"))
            continue
        if not on or not t or kind == "table":
            continue
        if kind in ("h1", "h3"):
            if t.startswith("THE MASTER BUILDER"):
                out.append(heading("Characters"))
            continue
        if kind == "h2":
            out.append(heading({"ACT FIRST.": "Act First", "ACT SECOND.": "Act Second", "ACT THIRD.": "Act Third"}[t]))
            continue
        stage = sum(x.startswith("<h2>") for x in out)
        if stage == 1:                                    # Archer's introduction, footnotes in it
            if kind == "pre" and "(1)" in t:
                notes += [norm(x) for x in re.split(r"(?m)^ \(\d\)", el.decode_contents()) if norm(x)]
                continue
            h = esc(t) if kind == "text" else el.decode_contents().replace("*FOOTNOTES.", "")
            out.append("<p>" + re.sub(r"\(([1-5])\)", r"[\1]", h) + "</p>")
        elif stage == 2:
            if kind == "pre":
                for r in re.split(r"\n(?=\S| {1,6}\S)", el.get_text().strip("\n")):
                    if norm(r):
                        out.append(f"<p>{esc(norm(r))}</p>")
            else:
                out.append(f"<p>{esc(t)}</p>")
        elif kind == "text":
            if name:
                print("  name without words:", name)
            name = t.rstrip(".")
            if len(t) > 40:
                print("  odd name:", t)
        elif name:
            inner = norm(el.decode_contents())
            out.append(speech(tidy(name), mark(inner, "[").replace("Orangia,*", "Orangia,[6]")))
            name = None
        elif t.startswith("["):
            for r in re.split(r"\n\s*\n", el.get_text().strip()) if kind == "pre" else [t]:
                out.append(direction(esc(norm(r))))
        else:
            m = re.match(r"((?:DR\. |MRS\. )?[A-Z]+)\. (—.*)$", t)
            if t.startswith("*In the original"):
                notes.append(esc(t[1:]))
                continue
            if m:
                out.append(speech(tidy(m[1]), mark(esc(m[2]), "[")))
            elif kind == "pre":
                out.append(direction(esc(t)))
            else:
                print("  odd:", kind, t[:120])
                out.append(f'<p class="speech">{mark(esc(t), "[")}</p>')
    out.append(heading("FOOTNOTES:"))
    return out + [f'<div class="footnote"><span class="label">[{i}]</span> <p>{x}</p></div>' for i, x in enumerate(notes, 1)]


# ---------- the plays and poems in lines
def lines_of(el):
    """The lines of a paragraph, as HTML with only <i> kept."""
    for x in el.find_all("span"):
        x.unwrap()
    for x in el.find_all("a"):
        x.unwrap()
    h = el.decode_contents()
    h = re.sub(r"\s*\n\s*", " ", h)
    return [x.strip() for x in re.split(r"<br\s*/?>", h)]


def plain(h):
    return norm(re.sub(r"<[^>]+>", "", h))


def cyrano(s):
    out, stats = [], [0, 0]
    act = None
    for el in s.body.find_all(["h2", "h3", "p"]):
        t = norm(el.get_text())
        if el.name in ("h2", "h3"):
            if t.lower().startswith("dramatis"):
                out.append(heading("Characters"))
            elif m := re.match(r"act ([ivx]+)\.", t, re.I):
                act = m[1].upper()
                out.append(heading(f"Act {act}"))
            elif m := re.match(r"Scene \d\.([IVX]+)\.", t):
                out.append(f"<h3>Scene {m[1]}</h3>")
            continue
        if not out or not t or "drama" not in (el.get("class") or []):
            if out and t:
                print("  other:", el.get("class"), t[:80])
            continue
        L = [x for x in lines_of(el) if plain(x)]
        if act is None:
            out.append("<ul>" + "".join(f"<li>{x}</li>" for x in L) + "</ul>" if len(L) > 1 else f"<p>{L[0]}</p>")
            continue
        while len(L) > 1 and re.match(r"[A-Z][A-Z’' ,\-]{2,40}\(", plain(L[0])) and L[0].count("(") > L[0].count(")"):
            L[:2] = [L[0] + " " + L[1]]        # a stage direction that runs over the end of a line
        if len(L) > 2 and L[0] == "(She leaves the balcony.)":
            out.append(direction(L.pop(0)))
        if L[0] == "THE FRIAR":
            L[0] += ":"
        if re.fullmatch(r"[A-Z][a-z]+( [A-Z][a-z]+)?:", L[0]) and len(L) > 1:
            L[0] = L[0].upper()
        m = re.fullmatch(r"([A-Z][A-ZÀ-Ý’'\-]*(?:[ ,]+(?:and |[A-ZÀ-Ýa-z’'\-]+))*?)\s*(\(.*\))?:", L[0], re.S) if len(L) > 1 or L[0].endswith(":") else None
        if m and m[1].split()[0].isupper() and sum(c.isupper() for c in m[1]) > 1:
            name, d, rest = m[1], m[2], L[1:]
        else:
            name, d, rest = None, None, L
        # A line broken only because the transcriber's page was full is prose: join it again.
        joined, wraps, breaks = rest[:1], 0, 0
        for a, b in zip(rest, rest[1:]):
            if len(plain(a)) + 1 + len(plain(b).split()[0]) > 73:
                joined[-1] += " " + b
                wraps += 1
            else:
                joined.append(b)
                breaks += 1
        stats[0] += wraps
        stats[1] += breaks
        joined = [mark(x) for x in joined]
        lead = f'<b class="persona">{tidy(name) if name.isupper() else name.title()}</b>' + (f' <i class="direction">{d}</i>' if d else "") if name else ""
        if not name and all(plain(x).startswith("(") for x in joined) or not name and len(joined) == 1:
            out += [direction(re.sub(r"</?i[^>]*>", "", x)) for x in joined]
        elif len(joined) > 1:
            out.append(f'<p class="speech verse">{lead}<br/>' + "<br/>".join(joined) + "</p>")
        else:
            out.append(f'<p class="speech">{lead} {joined[0] if joined else ""}</p>')
    print("  wrapped joins, line breaks:", stats)
    return out


def roman(t):
    v = [dict(I=1, V=5, X=10, L=50, C=100)[c] for c in t]
    return sum(-a if a < b else a for a, b in zip(v, v[1:] + [0]))


def roland(s):
    out, stanza, seen, starts = [], None, 0, {a: b for a, b in ROLAND}
    for el in s.body.find_all(["h3", "h4", "h5", "p"]):
        t = norm(el.get_text())
        if el.name != "p":
            if re.fullmatch(r"[IVXLC]+", t):
                stanza, seen = t, seen + 1
                if roman(t) != seen:
                    print("  numeral", t, "is stanza", seen)
                if seen in starts:
                    out.append(heading(f"Stanzas {seen} to {starts[seen]}"))
            elif t.startswith("SO ENDS"):
                out.append(f'<p class="direction">{t}</p>')
            continue
        if not stanza:
            continue
        L = [x for x in lines_of(el) if plain(x)]
        if L[0] == "LXXVIII":       # one numeral stands as a line of verse in the file
            stanza, seen, L = L[0], seen + 1, L[1:]
        out.append(f"<h3>{seen}</h3>")
        out.append("<p>" + "<br/>".join(L) + "</p>")
    return out


FAUST_SLIPS = [("wherefore tums my gaze", "wherefore turns my gaze"), ("CHORUS OF ANGELS.32", "CHORUS OF ANGELS"), ("DOST thou not wish", "Dost thou not wish")]
FAUST_PLACES = {"AUERBACH’S CELLAR IN LEIPZIG", "CAROUSAL OF JOLLY COMPANIONS", "THE HARTZ MOUNTAINS.", "INTERMEZZO", "A FIELD"}


def faust(s):
    """Taylor numbers the scenes; their names stand only in his table of contents."""
    import json
    names = [norm(a.get_text()) for a in s.find("table").find_all("a")]
    scenes = {}
    for n in names:
        if m := re.match(r"(?:SCENE )?([IVXL]+)\. ([^(]+?)(?: \((.*)\))?$", n):
            scenes[m[1]] = tidy(m[2]) + (f": {m[3]}" if m[3] else "")
    notes, refs, pics, out = [], 0, [], []
    units = []
    cur = None

    def flat(el):
        """A chapter as lines (HTML with <i>), None for a blank line, and "\f" between paragraphs."""
        for c in el.children:
            if isinstance(c, NavigableString):
                yield ("t", re.sub(r"\s+", " ", esc(str(c))))
            elif c.name == "br":
                yield ("br", "")
            elif c.name == "h2":
                yield ("h2", norm(c.get_text()))
            elif c.name == "img":
                yield ("img", c["src"] + "|" + norm(c.parent.get_text()))
            elif c.name == "div" and "footnote" in (c.get("class") or []):
                yield ("note", c)
            elif c.name in ("table", "h1", "h3") or "caption" in (c.get("class") or []):
                continue
            elif c.name == "i":
                yield ("t", "<i>")
                yield from flat(c)
                yield ("t", "</i>")
            elif c.name in ("p", "div", "hr"):
                yield ("par", "")
                yield from flat(c)
                yield ("par", "")
            elif c.name == "sup":         # numbers of notes that this edition does not print
                continue
            elif c.name == "a" and "fnanchor" in (c.get("class") or []):
                yield ("fn", "")
            else:
                yield from flat(c)

    buf = ""
    def push(end):
        nonlocal buf
        t = re.sub(r"\s+", " ", buf).strip()
        t = re.sub(r"<i>\s*</i>|</i>\s*<i>(?=\s*$)", " ", t).strip()
        if cur is not None:
            line = ("<i>" if push.open else "") + t
            push.open = line.count("<i>") > line.count("</i>")
            line += "</i>" if push.open else ""
            cur["lines"].append(line if plain(line) else None)
            if end == "par":
                cur["lines"].append(None)
        buf = ""
    push.open = False
    for kind, v in flat(s.body):
        if kind == "t":
            for a, b in FAUST_SLIPS:
                v = v.replace(a, b)
        if kind == "t":
            buf += v
        elif kind == "fn":
            refs += 1
            buf += f"[{refs}]"
        elif kind in ("br", "par"):
            if kind == "br" or plain(buf):
                push(kind)
            elif cur is not None and cur["lines"] and cur["lines"][-1] is not None:
                cur["lines"].append(None)
        elif kind == "h2":
            if v == "CONTENTS" or cur is None and v != "Preface":
                continue
            if v == "FIRST PART OF THE TRAGEDY":
                continue
            cur = dict(title=f"{v}. {scenes[v]}" if v in scenes else {"AN GOETHE": "An Goethe", "Preface": "Preface"}.get(v) or tidy(v), lines=[])
            units.append(cur)
        elif kind == "img":
            pics.append(dict(image=v.split("|")[0], caption=v.split("|")[1], chapter=len(units), after_line=sum(x is not None for x in cur["lines"]) if cur else 0,
                             last=next((plain(x) for x in reversed(cur["lines"]) if x), "") if cur else ""))
        elif kind == "note":
            for a in v.find_all("a"):
                a.decompose()
            body = []
            for p in v.find_all("p"):
                L = [x for x in lines_of(p) if plain(x)]
                body.append("<p>" + "<br/>".join(L) + "</p>")
            notes.append(re.sub(r"^<p>\s*", "<p>", "".join(body)))
    from collections import Counter

    def cast(lead):
        return re.sub(r"(Faust|Margaret|Mephistopheles) (?=Faust|Mephistopheles|Margaret)", r"\1. ", re.sub(r"</?[bi][^>]*>", "", lead)).rstrip(".") + "."

    def stage(x):
        t = plain(x)
        return f'<i class="direction">{esc(t)}</i>' if re.fullmatch(r"\([^()]*\)[.:]?", t) and re.search(r"<i>", x) else x

    who = Counter()
    for n, u in enumerate(units):
        out.append(heading(u["title"]))
        groups, g = [], []
        for x in u["lines"] + [None]:
            if x is None:
                if g:
                    groups.append(g)
                g = []
            else:
                g.append(x)
        if n < 3:       # preface, An Goethe, dedication
            for g in groups:
                g = [x for x in g if plain(x)]
                out.append("<p>" + ("<br/>".join(g) if n else " ".join(g)) + "</p>")
            continue
        lead, first = None, True
        for g in groups:
            if n > 3 and (x := re.match(r"(FAUST|FROSCH|MARTHA) (?=[A-Z][a-z])", plain(g[0]))) and lead is None:
                g = [x[1], g[0].replace(x[1] + " ", "", 1), *g[1:]]
            if plain(g[0]).strip(".") in {x.strip(".") for x in FAUST_PLACES}:
                out.append(direction(esc(" ".join([tidy(plain(g[0])) + ".", *(plain(x) for x in g[1:])]))))
                continue
            if re.fullmatch(r"District of Schierke and Elend\.|MARGARET and LISBETH With pitchers\.|SERVICE, ORGAN and ANTHEM\.", plain(" ".join(g))):
                out.append(direction(esc(plain(" ".join(g)))))
                continue
            m = re.fullmatch(r"([A-ZÀ-Þ][A-ZÀ-Þ’' ,.\-—]+?)\s*(\(.*\))?:?", plain(g[0]))
            if "===" in g[0] or first and len(groups) > 1 and m and len(g) == 1 and plain(g[0]).upper() in u["title"].upper():
                if "===" in g[0]:
                    out.append(direction(re.sub(r"\s*=+\s*", ". ", " ".join(plain(x) for x in g))))
                first = False
                continue
            if m and lead:             # names that no words follow: who is on the stage
                out.append(direction(cast(lead)))
                lead = None
            if m:
                who[m[1]] += 1
                d = re.match(r"[^(]*(\(.*\))", re.sub(r"</?i>", "", g[0]))
                lead = f'<b class="persona">{tidy(m[1])}</b>' + (f' <i class="direction">{d[1]}</i>' if d else "")
                g = g[1:]
                if not g:
                    continue
            txt = " ".join(plain(x) for x in g)
            if re.fullmatch(r"[(\[][^()]*[)\]]?\.?", txt):
                if lead:
                    lead += f' <i class="direction">{esc(txt)}</i>'
                else:
                    out.append(direction(esc(txt)))
                continue
            prose = "Dreary Day" in u["title"] and len(g) > 1 or len(g) == 1 and len(txt) > 90
            cls = "speech" if lead else "speech"
            g = [stage(x) for x in g]
            if prose:
                out.append(f'<p class="{cls}">{lead or ""} {" ".join(g)}</p>')
            else:
                out.append(f'<p class="{cls} verse">{lead or ""}<br/>' + "<br/>".join(g) + "</p>")
            lead = None
        if lead:
            out.append(direction(cast(lead)))
    print("  speakers:", who.most_common(90))
    print("  notes", len(notes), "refs", refs, "pictures", len(pics))
    Path("/tmp/w/faust-pics.json").write_text(json.dumps(pics, indent=1, ensure_ascii=False))
    out.append(heading("FOOTNOTES:"))
    out += [f'<div class="footnote"><span class="label">[{i}]</span> {x}</div>' for i, x in enumerate(notes, 1)]
    return out


def main(src, out, *slugs):
    src, out = Path(src), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    tmp = out / "raw"
    tmp.mkdir(exist_ok=True)
    plays = {"an-enemy-of-the-people": enemy, "the-master-builder": builder, "cyrano-de-bergerac": cyrano, "the-song-of-roland": roland, "faust": faust}
    for slug in slugs or [*NOVELS, *plays]:
        print("==", slug)
        if slug in plays:
            blocks = plays[slug](soup_of(src / f"{slug}.html"))
            (out / f"{slug}.html").write_text("<html><body>\n" + "\n".join(blocks) + "\n</body></html>\n", encoding="utf-8")
            print("  ", sum(b.startswith("<h2>") for b in blocks), "chapters,", len(blocks), "blocks")
            continue
        raw = (src / f"{slug}.html").read_text(encoding="utf-8").replace(' class="pginternal"', "")
        if slug == "a-hero-of-our-time":       # five stories, each with its own name; the names stand in different places in the file
            for a, b in HERO:
                assert len(re.findall(a, raw)) == 1, a
                raw = re.sub(a, b, raw)
        raw = re.sub(r"—‘s\b", "—’s", raw)          # "Major S——'s": the mark was turned the wrong way
        raw = re.sub(r'<a (?=[^>]*href="#linknote-\d+")', '<a class="fnanchor" ', raw)
        # The note on a chapter heading moves to the chapter's first words, where a reader can open it.
        raw = re.sub(r'(<h4>(?:(?!</h4>).)*?)(<a [^>]*class="fnanchor[^>]*>\[1\]</a>)(.*?</h4>.*?)</p>', r"\1\3 \2</p>", raw, count=1, flags=re.S) if slug.startswith("the-red") else raw
        raw = re.sub(r'<p>\s*<a id="linknote-\d+">\s*(?:<!--.*?-->)?\s*</a>\s*</p>\s*<p class="foot">\s*\d+ \(<a[^>]*>return</a>\)\s*<br>\s*(.*?)</p>',
                     r'<div class="footnote"><p>\1</p></div>', raw, flags=re.S)
        (tmp / f"{slug}.html").write_text(raw, encoding="utf-8")
        p = base.Prep(NOVELS[slug])
        p.run([tmp / f"{slug}.html"])
        if slug == "a-hero-of-our-time":
            for u in p.units:
                if u.get("label") and u.get("pname"):
                    u["pname"] = "Bela" if u["pname"].startswith("BOOK I ") else "Princess Mary"
            days = re.findall(r"CHAPTER ([IVXLC]+)\. (\d+)\w* (May|June)\.\s*</h2>", raw)
            assert len(days) == 18, days
            p.c["titles"].update({f"Princess Mary: Chapter {n}": f"Princess Mary: Chapter {n}, {m} {d}" for n, d, m in days})
        refs = p.write(out, slug)
        t = [u["final"] for u in p.units]
        print(f"   {len(t)} ch, {len(p.notes)} notes, {refs} refs, dropped {p.dropped[:9]} {len(p.dropped)}")
        print("   " + " | ".join(t))


if __name__ == "__main__":
    main(*sys.argv[1:])
