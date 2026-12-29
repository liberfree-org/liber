#!/usr/bin/env python3
"""The shape of a table: which cells are blank, and which run across several columns (colspan) or down several rows (rowspan).

A blank cell matters: without it a total slides under the wrong heading. pg_convert.py used to drop blank cells and both converters
dropped spans; both now keep them. `restore` gives live books their shape back from the Project Gutenberg page they came from:
only blank cells and colspan/rowspan attributes are added, never a word or an ID.

python3 tools/bulk/tables.py restore <slug> <source.html>     # rewrites books/<slug>/*.html where the table's cells match the source
python3 tools/bulk/tables.py spans [slug ...]                 # puts in the merged cells listed in table-spans.json (Standard Ebooks books)
"""
import json, re, sys
from pathlib import Path


def layout(rows):
    """rows of (item, colspan, rowspan), item None when blank -> the same, without empty rows, spacer columns or needless spans."""
    spots, taken = [], {}                       # spots: [row, col, height, width, item]
    for r, row in enumerate(rows):
        c = 0
        for item, cs, rs in row:
            while (r, c) in taken:
                c += 1
            rs = min(rs or len(rows) - r, len(rows) - r)
            for y in range(rs):
                for x in range(cs):
                    taken[r + y, c + x] = item
            spots.append([r, c, rs, cs, item])
            c += cs
    if not spots:
        return []
    width = 1 + max(c for _, c in taken)
    keep_r = [r for r in range(len(rows)) if any(s[0] == r and s[4] is not None for s in spots)]
    # a column stays when some words begin in it; the rest only spaced the page
    keep_c = [c for c in range(width) if any(s[1] == c and s[4] is not None for s in spots)]
    out = []
    for r in keep_r:
        line = {}
        for s in spots:
            if s[4] is not None and s[0] == r:
                line[s[1]] = (s[4], sum(s[1] <= c < s[1] + s[3] for c in keep_c), sum(r <= y < r + s[2] for y in keep_r))
        cells, c = [], 0
        cols = {c: i for i, c in enumerate(keep_c)}
        covered = {c for s in spots if s[4] is not None and s[0] < r < s[0] + s[2] for c in range(s[1], s[1] + s[3])}
        while c < len(keep_c):
            at = keep_c[c]
            if at in line:
                cells.append(line[at])
                c += line[at][1]
            else:
                if at not in covered:
                    cells.append((None, 1, 1))
                c += 1
        # a line of words with nothing beside it (a heading, a sentence) runs the full width
        if cells[0][0] is not None and len(cells) > 1 and all(x[0] is None for x in cells[1:]) and not covered:
            cells = [(cells[0][0], len(cols), cells[0][2])]
        out.append(cells)
    return out


def span(cell, name):
    m = re.match(r"\s*(\d+)", str(cell.get(name) or ""))
    return int(m[1]) if m else 1


def attrs(cs, rs):
    return (f' colspan="{cs}"' if cs > 1 else "") + (f' rowspan="{rs}"' if rs > 1 else "")


ROW, CELL = re.compile(r"<tr>(.*?)</tr>", re.S), re.compile(r"<(t[dh])>(.*?)</\1>", re.S)
key = lambda h: re.sub(r"[\W_]+", "", re.sub(r"<[^>]+>", "", h)).lower()


loose = lambda h: key(re.sub(r"<sup\b.*?</sup>|<a class=\"noteref\".*?</a>|\[\d+\]", "", h, flags=re.S))  # without footnote numbers, which differ


def source_tables(page):
    from bs4 import BeautifulSoup
    for t in BeautifulSoup(page, "html.parser").find_all("table"):
        if t.find("table"):
            continue
        rows = []
        for tr in t.find_all("tr"):
            row = []
            for td in tr.find_all(["td", "th"]):
                for x in td.select(".pagenum, .pageno, .pb"):
                    x.decompose()
                text = td.get_text(" ")
                row.append((text if text.strip() else None, span(td, "colspan"), span(td, "rowspan")))
            rows.append(row)
        yield layout(rows)


def restore(slug, page):
    import html
    known = {}
    for t in source_tables(page):
        for k in (key, loose):
            known.setdefault("|".join(k(c[0]) for row in t for c in row if c[0] is not None), t)
    done, missed = [], []
    for f in sorted(Path("books", slug).glob("*.html")):
        old = f.read_text(encoding="utf-8")

        def one(m):
            cells = [c for r in ROW.findall(m[0]) for c in CELL.findall(r)]
            if len(set(len(CELL.findall(r)) for r in ROW.findall(m[0]))) < 2 or "span=" in m[0] or "style=" in m[0]:
                return m[0]
            t = next((known[k] for k in ("|".join(f(html.unescape(c[1])) for c in cells) for f in (key, loose)) if k in known), None)
            if not t or len(t) != len(ROW.findall(m[0])):
                missed.append((f.name, m[1]))
                return m[0]
            it = iter(cells)
            rows = []
            for row in t:
                line = ""
                for item, cs, rs in row:
                    tag, body = ("td", "") if item is None else next(it)
                    line += f"<{tag}{attrs(cs, rs)}>{body}</{tag}>"
                rows.append(f"<tr>{line}</tr>")
            done.append((f.name, m[1]))
            rows = iter(rows)
            return ROW.sub(lambda _: next(rows), m[0])
        new = re.sub(r'<table id="([^"]+)">.*?</table>', one, old, flags=re.S)
        strip = lambda h: re.sub(r"<td></td>| (?:col|row)span=\"\d+\"", "", h)
        assert strip(new) == strip(old), f
        if new != old:
            f.write_text(new, encoding="utf-8")
    return done, missed


def spans(slug, tables):
    """Add the listed merged cells, and check that no cell overlaps another or runs outside the table."""
    for f in sorted(Path("books", slug).glob("*.html")):
        text = old = f.read_text(encoding="utf-8")
        for pid, spec in tables.items():
            m = re.search(rf'<table id="{pid}">.*?</table>', text, re.S)
            if not m or "span=" in m[0]:
                continue
            rows = [list(CELL.findall(r)) for r in ROW.findall(m[0])]
            shape = {}
            for part in spec.split():
                if part.startswith("HEADS="):       # every row of one cell is a heading across the table
                    shape.update({(r, 0): (int(part[6:]), 1) for r, row in enumerate(rows) if len(row) == 1})
                elif part.startswith("BLANKS="):    # a five-cell row: one blank cell stands for three columns (pounds, shillings, pence)
                    for r, row in enumerate(rows):
                        if len(row) == int(part[7:]) - 2:
                            shape[r, 1 if not row[1][1].strip() else 4] = (3, 1)
                elif part == "PRICES":              # Smith's wheat prices: several prices in one year, and totals under the last column
                    for r, row in enumerate(rows):
                        n = 1
                        while len(row) == 10 and r + n < len(rows) and len(rows[r + n]) == 3:
                            n += 1
                        if n > 1:
                            shape.update({(r, c): (1, n) for c in (0, 4, 5, 6, 7, 8, 9)})
                        if r and len(row) == 4:
                            shape[r, 0] = (7, 1)
                else:
                    a, cs, rs = re.fullmatch(r"(.+)=(\d+)x(\d+)", part).groups()
                    rr, c = a.split(".")
                    lo, _, hi = rr.partition("-")
                    shape.update({(r, int(c)): (int(cs), int(rs)) for r in range(int(lo), int(hi or lo) + 1)})
            width = max(sum(shape.get((r, c), (1, 1))[0] for c in range(len(row))) for r, row in enumerate(rows))
            taken = set()
            for r, row in enumerate(rows):
                c = 0
                for i in range(len(row)):
                    while (r, c) in taken:
                        c += 1
                    cs, rs = shape.get((r, i), (1, 1))
                    new = {(r + y, c + x) for y in range(rs) for x in range(cs)}
                    assert not new & taken and c + cs <= width and r + rs <= len(rows), (slug, pid, r, i, "overlaps or runs outside")
                    taken |= new
                    c += cs
            short = [r for r in range(len(rows)) if any((r, c) not in taken for c in range(width))]
            # keep the file's own line breaks between cells
            def put(m2, r=iter(range(len(rows)))):
                r = next(r)
                i = iter(range(len(rows[r])))
                return re.sub(r"<(t[dh])>", lambda x: f"<{x[1]}{attrs(*shape.get((r, next(i)), (1, 1)))}>", m2[0])
            new = ROW.sub(put, m[0])
            text = text.replace(m[0], new)
            print(slug, pid, f"{width} columns", f"rows ending early: {short}" if short else "")
        strip = lambda h: re.sub(r" (?:col|row)span=\"\d+\"", "", h)
        assert strip(text) == strip(old)
        if text != old:
            f.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    if sys.argv[1:2] == ["spans"]:
        todo = json.loads(Path(__file__).with_name("table-spans.json").read_text(encoding="utf-8"))
        for slug in sys.argv[2:] or [s for s in todo if s != "_about"]:
            spans(slug, todo[slug])
        sys.exit()
    if len(sys.argv) != 4 or sys.argv[1] != "restore":
        sys.exit(__doc__)
    done, missed = restore(sys.argv[2], Path(sys.argv[3]).read_text(encoding="utf-8", errors="replace"))
    print(f"{sys.argv[2]}: {len(done)} tables restored" + (f"; no match in the source for {missed}" if missed else ""))
