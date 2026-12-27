#!/usr/bin/env python3
"""Even out Project Gutenberg's files for batch d of the American shelf before tools/bulk/pg_convert.py.

Usage: python3 -I catalog/paths/american/prepare_d.py <folder of PG HTML files named <n>.html> <out folder>

Writes <slug>.html with one <h2> per chapter. Front and end matter that is not the author's is dropped,
footnotes become bracketed paragraphs, and word-initial apostrophes of dialect elisions are curled.
No other word of the text is changed. MIT licence.
"""
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString

SMALL = {"a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "nor", "of", "on", "or", "the", "to", "with"}


def title_case(t):
    t = re.sub(r"\s+", " ", t).strip().rstrip(" .")
    t = t.replace(" .", ".").replace(".— ", ".—")
    words = t.split(" ")
    out, start = [], True
    for i, w in enumerate(words):
        parts = re.split(r"(-|—)", w.lower())
        for j in range(0, len(parts), 2):
            p = parts[j]
            if not p:
                continue
            core = re.sub(r"[^a-z’']", "", p)
            first = (j == 0 and (start or i == len(words) - 1)) or (j and parts[j - 1] == "—")
            if re.fullmatch(r"[ivxl]{2,}", core):
                p = p.upper()
            elif first or core not in SMALL:
                p = re.sub(r"[a-z]", lambda m: m.group(0).upper(), p, count=1)
            parts[j] = p
        out.append("".join(parts))
        start = bool(re.search(r"([:;?!—]|(?<!\bMr)(?<!\bMrs)(?<!\bSt)\.)[”’\"]?$", out[-1], re.I))
    return "".join(x + " " for x in out).strip()


# Elisions the converter does not know (it has 't, 'tis, 'twas, 'em, 'gan ...).
ELIDE = {
    "what-maisie-knew": "er ipocrite ome buses",
    "the-deerslayer": "arth arned arnest arnestly arthly arn arly arliest Arth Tisn tisn Twon Twouldn coon till til ey ve re bating other self",
    "the-pathfinder": "arth atween fraid camped e ey",
    "the-pioneers": "Duke Lizzy arth intments un an e member ealth rase ine appen ome twa ither hecan larum twil Twouldn broad seventy fifty ere Sopus 83",
}


def load(folder, n):
    s = BeautifulSoup((folder / f"{n}.html").read_text(encoding="utf-8", errors="replace"), "html.parser")
    for x in s.find_all(["header", "footer", "section", "div"], class_=re.compile("pg-boilerplate|pgheader|pgfooter")):
        x.decompose()
    for x in s.find_all(id=re.compile("^pg-(header|footer|machine)")):
        x.decompose()
    return s


def text(el):
    return re.sub(r"\s+", " ", el.get_text(" ")).strip()


def cut_before(el):
    node = el
    while node.name != "body":
        for x in list(node.previous_siblings):
            x.extract()
        node = node.parent


def cut_from(el):
    node = el
    while node.name != "body":
        for x in list(node.next_siblings):
            x.extract()
        node = node.parent
    el.extract()


def head(s, el, title):
    el.name = "h2"
    el.attrs = {}
    el.clear()
    el.append(title)


def new(s, name, string):
    t = s.new_tag(name)
    t.append(string)
    return t


def find(s, tag, pattern):
    for h in s.find_all(tag):
        if re.search(pattern, text(h)):
            return h
    raise SystemExit(f"not found: {tag} {pattern}")


def footnotes(s):
    """<p class="footnote"> (linked from the text) -> a bracketed paragraph after the paragraph that cites it."""
    n = 0
    for note in s.find_all("p", class_="footnote"):
        ident = note.find("a", id=True)["id"]
        for a in note.find_all("a"):
            if re.match(r"#\w*ref", a.get("href", "")) or not a.get_text().strip():
                a.decompose()
        ref = s.find("a", href="#" + ident)
        if ref is None:
            raise SystemExit(f"no reference to {ident}: {text(note)[:80]}")
        para = ref.find_parent(["p", "pre", "table"])
        sup = ref.parent if ref.parent.name == "sup" else ref
        before = sup.previous_sibling
        if isinstance(before, NavigableString):
            before.replace_with(str(before).rstrip())
        sup.decompose()
        note.attrs = {}
        first = next(x for x in note.strings if x.strip())
        first.replace_with("[" + str(first).lstrip())
        last = [x for x in note.strings if x.strip()][-1]
        last.replace_with(str(last).rstrip() + "]")
        para.insert_after(note.extract())
        n += 1
    return n


def star_notes(s):
    """The Pioneers: the author's notes are <pre> blocks "* ..." after the paragraph marked "*"."""
    n = 0
    for pre in s.find_all("pre"):
        t = pre.get_text().strip()
        if not t.startswith("*"):
            continue
        prev = pre.find_previous_sibling(["p", "pre"])
        stars = [x for x in prev.find_all(string=re.compile(r"\*"))]
        if stars:
            x = stars[-1]
            x.replace_with(re.sub(r"\s?\*(?=[^*]*$)", "", str(x)))
        else:
            print("   no mark for note:", t[:60])
        t = re.sub(r"(?<=\w)-\n\s*", "-", t[1:])
        pre.replace_with(new(s, "p", "[" + re.sub(r"\s+", " ", t).strip() + "]"))
        n += 1
    return n


def chapters(s, pattern=r"^CHAPTER\s+([IVXLC]+)\b\.?\s*", bare="Chapter "):
    for h in s.find_all(["h2", "h3"]):
        t = text(h)
        m = re.match(pattern, t, re.I)
        if m:
            rest = t[m.end():]
            head(s, h, title_case(rest) if rest else bare + m.group(1))


def main(src, out):
    src, out = Path(src), Path(out)
    out.mkdir(parents=True, exist_ok=True)

    def write(slug, *soups):
        html = "".join(s.body.decode_contents() if s.body else str(s) for s in soups)
        if slug in ELIDE:
            html = re.sub(r"(?<![\w.,!?;:’])'(?=(?:%s)\b)" % "|".join(ELIDE[slug].split()), "’", html)
        (out / f"{slug}.html").write_text(f"<html><body>{html}</body></html>", encoding="utf-8")
        print(slug, len(BeautifulSoup(html, "html.parser").find_all("h2")))

    s = load(src, 208)
    h = find(s, "h2", "^PART I$")
    cut_before(h)
    head(s, h, "Part I")
    head(s, find(s, "h2", "^PART II$"), "Part II")
    write("daisy-miller", s)

    s = load(src, 211)
    cut_before(find(s, "h2", "^I$"))
    write("the-aspern-papers", s)

    s = load(src, 7118)
    p = find(s, "p", "^The litigation")
    cut_before(p)
    p.insert_before(new(s, "h2", "Prologue"))
    for h in s.find_all("h3"):
        h.name = "h2"
    write("what-maisie-knew", s)

    s = load(src, 4045)
    cut_before(find(s, "h2", r"^CHAPTER I\. "))
    find(s, "h2", "^PART II$").decompose()
    chapters(s)
    write("omoo", s)

    s = load(src, 8118)
    cut_before(find(s, "h2", r"^CHAPTER I\. "))
    print("   notes", footnotes(s))
    chapters(s)
    write("redburn", s)

    s = load(src, 10712)
    p = find(s, "p", "^“Conceive him now")
    cut_before(p)
    p.insert_before(new(s, "h2", "Note"))
    a = find(s, "h2", "^Contents$")
    b = find(s, "h2", r"^CHAPTER I\. ")
    for x in list(a.find_all_next()):
        if x is b:
            break
        if not x.find(lambda y: y is b):
            x.extract()
    a.decompose()
    for h in s.find_all("h5"):
        h.decompose()
    print("   notes", footnotes(s))
    chapters(s)
    write("white-jacket", s)

    s = load(src, 21816)
    cut_before(find(s, "h2", r"^CHAPTER I\. "))
    cut_from(find(s, "h2", "^Transcriber"))
    chapters(s, r"^CHAPTER\s+([IVXL]+)\b\.?\s*")
    write("the-confidence-man", s)

    s = load(src, 3285)
    cut_before(find(s, "h2", r"^Chapter I\.$"))
    chapters(s)
    write("the-deerslayer", s)

    s = load(src, 1880)
    h = find(s, "h2", "^PREFACE")
    cut_before(h)
    head(s, h, "Preface")
    find(s, "h1", "THE PATHFINDER").decompose()
    chapters(s)
    write("the-pathfinder", s)

    s = load(src, 2275)
    h = find(s, "h2", "^INTRODUCTION$")
    cut_before(h)
    head(s, h, "Introduction")
    print("   notes", star_notes(s))
    chapters(s)
    write("the-pioneers", s)

    s = load(src, 6450)
    h = find(s, "h2", "^AUTHOR.S INTRODUCTION$")
    cut_before(h)
    head(s, h, "Author’s Introduction")
    find(s, "h1", "^THE PRAIRIE$").decompose()
    print("   notes", footnotes(s))
    chapters(s)
    write("the-prairie", s)

    vols = []
    for n, first in ((2181, "^CHAPTER I$"), (2182, "^CHAPTER XXIV$")):
        s = load(src, n)
        cut_before(find(s, "h2", first))
        for h in s.find_all("h2"):
            if text(h) == "CONCLUSION":
                head(s, h, "Conclusion")
                continue
            sub = h.find_next_sibling()
            while sub.name not in ("p", "h3") or not text(sub):
                sub = sub.find_next_sibling()
            if text(sub) != text(sub).upper():
                raise SystemExit(f"not a chapter title: {text(sub)[:60]}")
            head(s, h, title_case(text(sub)))
            sub.decompose()
        vols.append(s)
    write("the-marble-faun", *vols)


if __name__ == "__main__":
    main(*sys.argv[1:])
