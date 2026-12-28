#!/usr/bin/env python3
"""Sources of the Egypt path as HTML files that tools/bulk/pg_convert.py can read.

Usage: python3 catalog/paths/egypt/prepare.py <slug> <out.html> [<source.html>]

  the-tomb-of-tut-ankh-amen          text/the-tomb-of-tut-ankh-amen.txt
  discoveries-in-egypt-and-nubia     Project Gutenberg 77277 (volume 1, the <source.html>) and
                                     text/belzoni-volume-2.txt
  a-thousand-miles-up-the-nile       <source.html>: A Celebration of Women Writers,
                                     digital.library.upenn.edu/women/edwards/nile/nile.html

The two text files were made from Internet Archive scans with tools/bulk/ocr_vote.py (recipes in ocr/)
and then corrected against the page images. Their markup: "## " chapter, "### " heading inside a chapter,
"%%VERSE" ... "%%END" (">" indents a line), *italics*, [n] a reference to a line under "%%NOTES".

Needs beautifulsoup4 and lxml. Licence: MIT.
"""
import html, re, sys
from pathlib import Path

HERE = Path(__file__).parent


def inline(s):
    return re.sub(r"\*([^*\n]+)\*", r"<i>\1</i>", html.escape(s, quote=False))


def plain(text):
    """(body html, notes html) of one of the text files."""
    body, _, notes = text.partition("%%NOTES\n")
    out, verse = [], None
    for line in body.split("\n"):
        if line == "%%VERSE":
            verse = []
        elif line == "%%END":
            out.append('<div class="poem">' + "".join(
                f'<span class="i{4 if l.startswith(">") else 0}">{inline(l.lstrip(">"))}</span>' for l in verse) + "</div>")
            verse = None
        elif verse is not None:
            verse.append(line)
        elif line.startswith("### "):
            out.append(f"<h3>{inline(line[4:])}</h3>")
        elif line.startswith("## "):
            out.append(f"<h2>{inline(line[3:])}</h2>")
        elif line.strip():
            out.append(f"<p>{inline(line)}</p>")
    return "\n".join(out), [inline(n) for n in notes.strip().split("\n") if n]


def footnotes(notes):
    return "<h2>FOOTNOTES</h2>\n" + "\n".join(
        f'<div class="footnote"><p><span class="label">[{i}]</span> {n}</p></div>' for i, n in enumerate(notes, 1))


def carter():
    body, notes = plain((HERE / "text/the-tomb-of-tut-ankh-amen.txt").read_text(encoding="utf-8"))
    return body + "\n" + footnotes(notes)


def belzoni(src):
    """Volume 1 from Project Gutenberg, volume 2 from the scans, the notes of both numbered in one row."""
    from bs4 import BeautifulSoup
    soup = BeautifulSoup(Path(src).read_text(encoding="utf-8"), "lxml")
    for el in soup.select(".pageno"):
        el.decompose()
    notes = []
    for i, el in enumerate(soup.select("div.footnote"), 1):
        assert el["id"] == f"f{i}"
        el.find("a").extract()
        notes.append(re.sub(r"^\.\s*", "", re.sub(r"\s+", " ", "".join(str(c) for c in el.find("p").contents))).strip())
        el.decompose()
    for a in soup.select('a[href^="#f"]'):
        a.replace_with(a.get_text())
    keep, on = [], False
    names = {"PREFACE.": "Preface", "PREFACE TO THE SECOND EDITION.": "Preface to the Second Edition",
             "FIRST JOURNEY.": "First Journey", "SECOND JOURNEY.": "Second Journey"}
    for el in soup.body.find_all(["h2", "h3", "p", "div"]):
        if el.name == "h2":
            name = " ".join(el.get_text(" ").split())
            on = name in names                                  # the contents and the licence stay out
            if on:
                keep.append(f"<h2>{names[name]}</h2>")
        elif not on or el.find_parent(["p", "table"]):
            continue
        elif el.name == "div" and "lg-container-b" in (el.get("class") or []):
            keep.append('<div class="poem">' + "".join(
                f"<span class=\"i{4 if 'in2' in l.get('class') else 0}\">{l.decode_contents().strip()}</span>"
                for l in el.select(".line")) + "</div>")
        elif el.name == "div" and "figcenter" in (el.get("class") or []):
            if "ill_pg_166" in str(el):                         # the Latin inscription on the column
                keep.append('<div class="figcenter"><img src="images/ill_pg_166.jpg" alt="A column with a Latin inscription, in the quarries of Assouan"></div>')
        elif el.name in ("h3", "p") and not el.find_parent(class_="lg-container-b") and el.get_text(strip=True):
            keep.append(f"<{el.name}>{el.decode_contents().strip()}</{el.name}>")
    body, more = plain((HERE / "text/belzoni-volume-2.txt").read_text(encoding="utf-8"))
    n = len(notes)
    body = re.sub(r"(?<=[\w,.])\[(\d)\]", lambda m: f"[{int(m.group(1)) + n}]", body)
    return "\n".join(keep) + "\n" + body + "\n" + footnotes(notes + more)


def edwards(src):
    """The Celebration of Women Writers file; slips.json holds its typing slips, checked against scans."""
    import json
    from bs4 import BeautifulSoup, Comment, Tag
    raw = re.sub(r"&(?!amp;|lt;|gt;)[#\w]+;", lambda m: html.unescape(m.group(0)), Path(src).read_text(encoding="utf-8"))
    for old, new, count in json.loads((HERE / "edwards-slips.json").read_text(encoding="utf-8")):
        assert raw.count(old) == count, (old, raw.count(old))
        raw = raw.replace(old, new)
    # small capitals: a large capital followed by small ones
    raw = re.sub(r"<!--.*?-->", "", raw, flags=re.S)
    soup = BeautifulSoup(raw, "lxml")
    for el in soup.select("hr.pagination, .pagecounter, .pageroman"):
        el.decompose()
    for sp in soup.find_all("span", style=re.compile("font-size")):
        t = sp.get_text()
        prev = sp.find_previous(string=True)
        if "small" in sp["style"] and t.isupper() and prev and prev[-1:].isalpha() and not sp.find(True):
            sp.string = t.lower()
    first = {p for p in soup.select("p.left")}
    for p in first:                                             # "A VERY important addition"
        sp = p.find("span", style=re.compile("small"))
        if sp and sp.get_text().isupper():
            sp.string = sp.get_text().lower()
    for sp in soup.find_all("span"):
        sp.unwrap()
    # the notes, in the order of their references
    refs = [a["href"][1:] for a in soup.select('sup a[href^="#"]')]
    texts = {}
    for p in soup.find_all(id=re.compile(r"^(\d+f?|[xvi]+)-\d+$")):
        got, el = [], p.find_next_sibling()
        while el is not None and not el.get("id") and el.name != "h3":
            nxt = el.find_next_sibling()
            if el.name == "p" and el.get_text(strip=True):
                got.append(re.sub(r"^\s*<sup>\s*\d+\s*</sup>\s*", "", el.decode_contents()).strip())
                el.extract()
            elif el.name == "table":
                got.append(json.loads((HERE / "edwards-tables.json").read_text(encoding="utf-8"))["263"])
                el.extract()
            elif el.name == "hr" and "pagination" not in (el.get("class") or []):
                break
            el = nxt
        texts[p["id"]] = " ".join(got)
        p.extract()
    assert len(refs) == len(set(refs)) == len(texts), (len(refs), len(texts), set(refs) ^ set(texts))
    for k, a in enumerate(soup.select('sup a[href^="#"]'), 1):
        a.find_parent("sup").replace_with(f"[{k}]")
    for a in soup.find_all("a"):
        a.unwrap()
    tables = json.loads((HERE / "edwards-tables.json").read_text(encoding="utf-8"))
    out, on, carry = [], False, ""
    top = [c for sec in (soup.find(id="frontmatter"), soup.find(id="main")) for c in sec.children if isinstance(c, Tag)]
    pics = 0
    for el in top:
        cls = " ".join(el.get("class") or [])
        if el.name == "h3":
            name = " ".join(el.get_text(" ").split())
            on = not re.match(r"CONTENTS|LIST OF", name)
            if on:
                if "TO THE" in name and name.startswith("PREFACE"):
                    out.append(f"<h2>{'Preface to the Second Edition' if 'SECOND' in name else 'Preface to the First Edition'}</h2>")
                else:
                    m = re.match(r"(CHAPTER|APPENDIX) ([IVXL]+)\. (.*)", name)
                    kind, num, rest = m.groups()
                    note = re.search(r"\[\d+\]", rest)
                    out.append(f"<h2>{kind.title()} {num}: {tables['titles'][kind[0] + num]}</h2>")
                    carry = note.group(0) if note else ""        # a heading holds no link: the first paragraph takes the note
            continue
        if not on or el.name == "hr":
            continue
        imgs = [el] if el.name == "img" else el.find_all("img")
        if imgs:
            text = " ".join(el.get_text(" ").split())
            prose = el.name == "p" and re.search(r"[a-z]{3}", text)     # a picture set into the paragraph itself
            for im in imgs:
                cap = text if len(imgs) == 1 and not prose and "1. Wall" not in text else ""
                out.append(f'<div class="figcenter"><img src="{im["src"]}" alt="{html.escape(cap or im.get("alt", ""))}"></div>')
                pics += 1
                im.extract()
            if text.startswith("1. Wall"):
                out.append(tables["starts"]["1. Wall"])
            elif "reads according" in text and el.name != "p":
                out.append(tables["344"])
            if not prose:
                continue
        if el.name == "table":
            said = " ".join(el.get_text(" ").split())
            key = next((k for k in tables["starts"] if said.startswith(k)), "")
            if tables["starts"].get(key):
                out.append(tables["starts"][key])
                continue
            rows = [[c.decode_contents().strip() for c in tr.find_all("td", recursive=False) if c.get_text(strip=True)] for tr in el.find_all("tr")]
            out += [f"<p>{c}</p>" for r in rows for c in r] if key != "B.C. B" else [
                "<table>" + "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows) + "</table>"]
            continue
        if el.name in ("blockquote", "div"):
            out += [str(p) for p in el.find_all("p")] or [f"<p>{el.decode_contents()}</p>"]
            continue
        if "left" in cls.split() and out and "figcenter" in out[-1]:    # the paragraph goes on after its picture
            k = max(i for i, o in enumerate(out) if o.startswith("<p>"))
            out[k] = out[k][:-4] + " " + el.decode_contents().strip() + "</p>"
            continue
        if el.get_text(strip=True) and not re.match(r"(THE END|Printed by)", el.get_text(strip=True)):
            out.append(f"<p>{el.decode_contents().strip()}{carry}</p>")
            carry = ""
    body = "\n".join(out)
    notes = [texts[r] for r in refs]
    def neat(s):
        s = s.replace("\u00a0", " ").replace("&nbsp;", " ")
        s = re.sub(r"\s+", " ", s) if "\n" not in s else re.sub(r"[ \t\r\n]*\n[ \t\r]*(?!<)", " ", s)
        s = re.sub(r" ?— ?", "—", s)
        return re.sub(r" +(?=[;:!?](?:[\s—<\"']|$))", "", s)
    print(f"{pics} pictures, {len(notes)} notes")
    return neat(body) + "\n" + footnotes([neat(re.sub(r"\s+", " ", n)) for n in notes])


def main():
    slug, out = sys.argv[1], Path(sys.argv[2])
    made = {"the-tomb-of-tut-ankh-amen": carter, "discoveries-in-egypt-and-nubia": belzoni,
            "a-thousand-miles-up-the-nile": edwards}[slug](*sys.argv[3:])
    out.write_text(f'<html><head><meta charset="utf-8"></head><body>\n{made}\n</body></html>\n', encoding="utf-8")


if __name__ == "__main__":
    main()
