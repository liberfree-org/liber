#!/usr/bin/env python3
"""Even out Project Gutenberg's files for batch a (Baum and Alcott) before tools/bulk/pg_convert.py.

Usage: python3 -I catalog/paths/american/prepare_a.py <folder of PG files, named <number>.html> <out folder>

One <h2> per front section or chapter. Title pages, contents, pictures, captions, page numbers, "THE END",
publishers' book lists and transcriber's notes are dropped; no word of the text is changed. MIT licence.
"""
import re
import sys
from html import escape
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString, Tag

SLUGS = {"the-patchwork-girl-of-oz": 955, "tik-tok-of-oz": 956, "the-scarecrow-of-oz": 957, "rinkitink-in-oz": 958,
         "the-lost-princess-of-oz": 959, "the-tin-woodman-of-oz": 960, "the-magic-of-oz": 419, "glinda-of-oz": 961,
         "queen-zixi-of-ix": 55737, "the-life-and-adventures-of-santa-claus": 520, "little-men": 2788, "jos-boys": 3499}
SMALL = {"a", "an", "and", "the", "of", "in", "on", "to", "by", "for", "at", "or", "with", "from"}
LEAF = re.compile(r"^(h[1-6]|p|pre|blockquote|table|ul|ol|dl|hr)$")


def norm(s):
    return " ".join(s.split())


def text(el):
    return norm(el.get_text(" "))


def title(t):
    t = norm(t).rstrip(".")
    caps = t.isupper()
    if caps:
        t = t.lower()
    words = t.split()
    out = []
    for i, w in enumerate(words):
        if 0 < i < len(words) - 1 and w.lower() in SMALL:
            out.append(w.lower())
        else:
            out.append("-".join(re.sub(r"[A-Za-z]", lambda m: m.group().upper(), p, count=1) for p in (w.split("-") if caps else [w])))
    t = " ".join(out).replace("-The-", "-the-").replace("'", "’")
    return re.sub(r'"(.*)"', r"“\1”", t)


def apostrophes(page, n):
    """Straight apostrophes that open a clipped word, which the converter would read as opening quotes."""
    words = "most" if n == 3499 else ("cept|[Cc]ause|[Mm]ost|round|spose|fraid|nough|Tain|Tisn|preciate|cantation|"
                                      "mounted|mount|ud|ere|specially|special|ems|bus|tend|Course" + ("|way" if n == 961 else ""))
    page = re.sub(rf"'(?=(?:{words})\b)", "’", page)
    if n == 958:   # quotes inside a song, at the start of a verse line
        page = re.sub(r"'(?=(?:Alas, poor|How did you lose|Instead of dying|If I had only))", "‘", page)
    if n == 960:
        page = re.sub(r'"(?=To cut me)', "“", page)
    return page


def blocks(el):
    for c in el.children:
        if isinstance(c, Comment):
            continue
        if isinstance(c, NavigableString):
            continue
        cls = c.get("class") or []
        if c.name == "div" and ({"img", "pb"} & set(cls)):
            continue
        if LEAF.match(c.name) or (c.name == "div" and ({"h2", "h3", "h4", "verse"} & set(cls))):
            yield c
        else:
            yield from blocks(c)


def lines_of(p):
    """The lines of a <br>-broken block, with their source indentation."""
    raw = p.decode_contents().replace("\r", "")
    out = []
    for part in re.split(r"<br\s*/?>", raw):
        part = part.strip("\n")
        if not part.strip():
            continue
        first = part.lstrip("\n")
        out.append((len(first) - len(first.lstrip(" ")), " ".join(part.split())))
    return out


def poem(lines):
    base = min(i for i, _ in lines)
    return ('<div class="poem"><div class="stanza">' +
            "".join(f'<p class="i{min(8, (i - base))}">{h}</p>' for i, h in lines) + "</div></div>")


def pre(el):
    """A <pre>: indented runs stay verse, flush runs are ordinary prose paragraphs."""
    out = []
    for chunk in re.split(r"\n\s*\n", el.get_text().replace("\r", "").strip("\n")):
        runs = []
        for ln in chunk.split("\n"):
            if not ln.strip():
                continue
            ind = ln.startswith("  ")
            if runs and runs[-1][0] == ind:
                runs[-1][1].append(ln)
            else:
                runs.append((ind, [ln]))
        for ind, ls in runs:
            if ind:
                out.append("<pre>" + escape("\n".join(ls), quote=False) + "</pre>")
            else:
                out.append("<p>" + escape(norm(" ".join(ls)), quote=False) + "</p>")
    return out


def render(el):
    cls = set(el.get("class") or [])
    if "caption" in cls or text(el).upper().strip(" .") == "THE END":
        return []
    if el.name == "pre":
        return pre(el)
    if "poem" in cls:
        return [poem(lines_of(el))]
    if "verse" in cls:
        return ['<div class="poem"><div class="stanza">' +
                "".join(f"<p>{p.decode_contents().strip()}</p>" for p in el.find_all("p")) + "</div></div>"]
    if "footnote" in cls:
        return ["<p>[" + norm(el.decode_contents().replace("<br/>", " ")).lstrip("* ") + "]</p>"]
    if el.name == "hr":
        return ["<hr>"]
    if not text(el):
        return []
    if el.name in ("p", "blockquote", "table", "ul", "ol"):
        return (["<hr>"] if "tb" in cls else []) + [str(el)]
    return [f"<p>{el.decode_contents().strip()}</p>"]   # a painted sign set as a heading


def main(src, out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for slug, n in SLUGS.items():
        soup = BeautifulSoup((Path(src) / f"{n}.html").read_text(encoding="utf-8"), "html.parser")
        for x in soup.select(".pg-boilerplate, script, style, head, div.img, div.pb, p.caption"):
            x.decompose()
        bl = list(blocks(soup.body))

        def find(pattern, after=0):
            return next(i for i in range(after, len(bl)) if re.match(pattern, text(bl[i]), re.I))

        def span(a, b):   # blocks from the one matching a (after it) up to the one matching b
            i = find(a)
            return [h for x in bl[i + 1:find(b, i + 1)] for h in render(x)]

        # ---- chapters: (index of first body block, index of heading, title)
        heads = []
        for i, el in enumerate(bl):
            t = text(el)
            if n in (955, 956, 957, 958, 960, 961):
                if el.name == "h3" and re.fullmatch(r"Chapter [A-Za-z]+([- ][A-Za-z]+)?", t):
                    heads.append((i + 2, i, text(bl[i + 1])))
            elif n == 959:
                m = re.match(r"CHAPTER \d+ (.+)", t)
                if el.name == "h2" and m:
                    heads.append((i + 1, i, m.group(1)))
            elif n == 419:
                m = re.match(r"\d+\.\s+(.+)", t)
                if el.name == "h3" and m:
                    heads.append((i + 1, i, m.group(1)))
            elif n == 55737:
                m = re.match(r"Chapter [IVXL]+\. (.+)", t, re.I)
                if el.name == "h2" and m:
                    heads.append((i + 1, i, m.group(1)))
            elif n == 520:
                m = re.match(r"\d+\. (.+)", t)
                if el.name == "h3" and m:
                    heads.append((i + 1, i, m.group(1)))
                elif t in ("YOUTH", "MANHOOD", "OLD AGE") and i + 1 < len(bl) and bl[i + 1].name != "pre":
                    heads.append((i + 1, i, t))
            else:
                m = re.match(r"(?:CHAPTER [IVXL]+|Chapter \d+)\. (.+)", t)
                if el.name == "h2" and m:
                    heads.append((i + 1, i, m.group(1)))
        end = len(bl)
        for i in range(heads[-1][0], len(bl)):
            if bl[i].name.startswith("h") and re.search(r"Oz Books|Transcriber", text(bl[i]), re.I):
                end = i
                break

        front = []
        P = lambda el: [f"<p>{el.decode_contents().strip()}</p>"]
        if n == 955:
            front = [("Dedication", P(bl[find("Affectionately")])), ("Prologue", span("Prologue$", "LIST OF"))]
        elif n == 956:
            front = [("Dedication", P(bl[find("To Louis")])), ("To My Readers", span("To My Readers$", "LIST OF"))]
        elif n == 957:
            front = [("Dedication", P(bl[find("Dedicated to")])), ("’Twixt You and Me", span(".TWIXT", "LIST OF"))]
        elif n == 958:
            front = [("Introducing This Story", span("Introducing this", "LIST OF"))]
        elif n == 959:
            front = [("Dedication", P(bl[find("This Book is Dedicated")])), ("To My Readers", span("To My Readers$", "LIST OF"))]
        elif n == 960:
            raw = bl[find("A Faithful Story")].decode_contents()
            front = [("Dedication", ["<p>" + raw[raw.index("This Book"):].strip() + "</p>"]),
                     ("To My Readers", span("TO MY READERS$", "LIST OF"))]
        elif n == 419:
            front = [("To My Readers", span("To My Readers$", r"1\. "))]
        elif n == 961:
            front = [("Dedication", P(bl[find("This Book is Dedicated")]))]
        elif n == 55737:
            front = [("Dedication", P(bl[find("TO MY SON")]))]
        elif n == 2788:
            front = [("Dedication", P(bl[find("TO FREDDY")]))]

        page = ["<!DOCTYPE html><html><body>"]
        for name, body in front:
            page += [f"<h2>{escape(name)}</h2>"] + body
        for k, (a, _, name) in enumerate(heads):
            b = heads[k + 1][1] if k + 1 < len(heads) else end
            body = [h for x in bl[a:b] for h in render(x)]
            page += [f"<h2>{escape(title(name), quote=False)}</h2>"] + body
        (out / f"{slug}.html").write_text(apostrophes("\n".join(page + ["</body></html>"]), n), encoding="utf-8")
        print(slug, len(front), len(heads))


if __name__ == "__main__":
    main(*sys.argv[1:])
