#!/usr/bin/env python3
"""Put the author's own Greek or Latin beside a prose translation, passage by passage, as a translation layer.

    python3 tools/originals/pair.py pair  <slug> <perseus.xml>   work out which words belong to which paragraph
    python3 tools/originals/pair.py layer <slug>                 build books/<slug>/layers/<id>.json from that

How each book is laid out is in tools/originals/books.json. The pairing is saved in tools/<slug>/original.json
({"c001-p0002": "the Greek", ...}): that is the editor's copy, so a passage that starts too early or too late is put
right there by hand. `pair` starts from nothing again, so run it once.

What makes a passage certain is a number both sides print: a chapter, a letter, a section. Inside one of those, the
words are shared out sentence by sentence so that lengths keep in step, names meet the same names, and the
printed edition's own paragraphs are preferred as places to start. `pair` prints the passages worth a look.

The files are the Perseus Digital Library's (github.com/PerseusDL, CC BY-SA 4.0). Verse in Homer has its own tool,
tools/homer/greek.py. Licence: MIT.
"""
import html
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
T = "{http://www.tei-c.org/ns/1.0}"
BOOKS = json.loads((Path(__file__).parent / "books.json").read_text(encoding="utf-8"))
GREEK = dict(zip("αβγδεζηθικλμνξοπρσςτυφχψω",
                 ["a", "b", "g", "d", "e", "z", "e", "th", "i", "c", "l", "m", "n", "x", "o", "p", "r", "s", "s", "t", "y", "ph", "ch", "ps", "o"]))


VERSE = set()        # ids of the English passages set as verse


def blocks(slug, n):
    """[(tag, id, class, text)] of a chapter, a verse quotation counted once, footnote marks left out."""
    text = (ROOT / "books" / slug / f"ch-{n:03}.html").read_text(encoding="utf-8")
    main = re.search(r"<main>(.*)</main>", text, re.S)[1]
    out, end = [], 0
    for m in re.finditer(r'<(p|h1|h2|h3|blockquote)\b([^>]*)>(.*?)</\1>', main, re.S):
        if m.start() < end or 'id="' not in m[2]:
            continue
        ident, body, tag = re.search(r'id="([^"]+)"', m[2])[1], m[3], m[1]
        if tag == "blockquote":        # the reader swaps paragraphs, so the passage hangs on the first one inside
            inner = re.search(r'<p\b[^>]*id="([^"]+)"', body)
            ident, tag = (inner[1], "p") if inner else (ident, tag)
        end = m.end()
        cls = re.search(r'class="([^"]*)"', m[2])
        if '<br' in body:
            VERSE.add(ident)
        plain = re.sub(r'<a class="noteref".*?</a>', "", body, flags=re.S)
        plain = html.unescape(re.sub(r"<[^>]+>", " " if "<br" in plain else "", plain))
        out.append((tag, ident, cls[1] if cls else "", re.sub(r"\s+", " ", plain).strip()))
    return out


def fold(word):
    """A name as its first letters, without accents, so Σωκράτης, Socrates, and Socraten meet."""
    w = unicodedata.normalize("NFD", word.lower())
    rough = "\u0314" in w[:3]
    w = "".join(c for c in w if not unicodedata.combining(c))
    if w and w[0] in GREEK:
        w = ("h" if rough else "") + "".join(GREEK.get(c, c) for c in w).replace("oy", "u").replace("ai", "ae").replace("ei", "i")
    return w.replace("v", "u").replace("j", "i").replace("k", "c")[:4]


def names(text):
    """Capitalized words that do not open a sentence, folded; numbers are left to the anchors."""
    return {fold(w) for w in re.findall(r"(?<![.!?;·:“”‘’\"—] )(?<!^)(?<!\w)([^\W\d_]{4,})", text) if w[0].isupper()}


SKIP = {"note", "head", "bibl", "sic", "del", "label"}


def words(el):
    """The words of an element as the edition prints them: no notes, no headings, corrections instead of slips."""
    out = [el.text or ""]
    for c in el:
        if isinstance(c.tag, str) and c.tag.replace(T, "") not in SKIP:
            inside = words(c)
            out.append(f"\x01{inside}\x01" if c.tag == T + "l" else inside)   # a line of verse stays a line
        out.append(c.tail or "")
    return "".join(out)


def tidy(s):
    """One line of clean text: no stray footnote numbers from the file, no words left broken at a line's end."""
    s = re.sub(r"(?<=[^\W\d_])- (?=[^\W\d_])", "", re.sub(r"(?<=\s)\d+(?=\s)", "", s))
    return re.sub(r" +([,.;:·!?)\]])", r"\1", re.sub(r"\s+", " ", s)).strip()


def pieces(div):
    """[(text, starts a section, starts a printed paragraph, is a line of verse)]: a stretch of the original, cut into
    sentences and lines of verse."""
    out = []
    for sec in [d for d in div.findall(T + "div")] or [div]:
        fresh = True
        for node in [n for n in sec if isinstance(n.tag, str) and n.tag.replace(T, "") not in SKIP | {"pb", "milestone"}]:
            para = node.tag == T + "p" and "indent" in (node.get("rend") or "")
            flat = f"\x01{words(node)}\x01" if node.tag == T + "l" else words(node)
            for k, part in enumerate(flat.split("\x01")):
                verse = k % 2 == 1
                for s in [part] if verse else re.split(r"(?<=[.!?;·])\s+(?=\S)", tidy(part)):
                    if tidy(s):
                        out.append((tidy(s), fresh, para, verse))
                        fresh = para = False
    return out


def share(eng, orig, verse=()):
    """Give each English paragraph its run of pieces. Returns [(start, end)] and a doubt from 0 (sure) up."""
    E, O = len(eng), len(orig)
    if E == 1:
        return [(0, O)], [0.0]
    ratio = max(1, sum(len(p[0]) for p in orig)) / max(1, sum(len(t) for t in eng))
    tot = [0]
    for p in orig:
        tot.append(tot[-1] + len(p[0]))
    en_names, or_names = [names(t) for t in eng], [names("x " + p[0]) for p in orig]
    kind = [t in verse for t in eng]
    inf = float("inf")

    def cost(e, i, j):
        want, got = len(eng[e]) * ratio, tot[j] - tot[i]
        c = (got - want) ** 2 / (18 * (want + 12))
        have = set().union(*or_names[i:j]) if j > i else set()
        c -= 2.2 * len(have & en_names[e])
        if i < O and j > i:
            c -= 2.5 if orig[i][2] else 0
            c -= 1.0 if orig[i][1] else 0
            if orig[i][3] and i and orig[i - 1][3] and orig[i - 1][0][-1] not in ".?!;:":
                c += 2 if orig[i - 1][0][-1] == "," else 4                              # stanzas break where the sentence does
        if j > i and any(orig[k][3] for k in range(i, j)) != kind[e]:
            c += 1.5
        if j == i:
            c += 6
        return c

    best = [[inf] * (O + 1) for _ in range(E + 1)]
    back = [[0] * (O + 1) for _ in range(E + 1)]
    best[0][0] = 0
    for e in range(E):
        want = len(eng[e]) * ratio
        for i in range(O + 1):
            if best[e][i] == inf:
                continue
            for j in range(i, O + 1):
                if tot[j] - tot[i] > 3.5 * want + 260:
                    break
                c = best[e][i] + cost(e, i, j)
                if c < best[e + 1][j]:
                    best[e + 1][j], back[e + 1][j] = c, i
    if best[E][O] == inf:
        return None, None
    cuts, j = [], O
    for e in range(E, 0, -1):
        cuts.append((back[e][j], j))
        j = back[e][j]
    cuts.reverse()
    doubt = [abs((tot[b] - tot[a]) - len(eng[e]) * ratio) / (len(eng[e]) * ratio + 25) for e, (a, b) in enumerate(cuts)]
    return cuts, doubt


def cells(slug, how, xml):
    """[(name, [(id, English)], [pieces])]: stretches that a printed number ties together on both sides."""
    from lxml import etree
    divs = lambda kind: [d for d in etree.parse(xml).iter(T + "div") if d.get("subtype") == kind]
    if how["by"] == "heading":                       # every small heading is a chapter of the original
        for n, orig in zip(how["chapters"], [divs("chapter")]):
            groups = []
            for tag, ident, _, text in blocks(slug, n):
                if tag == "h2":
                    groups.append([])
                elif tag == "p" and groups:
                    groups[-1].append((ident, text))
            assert len(groups) == len(orig), f"{len(groups)} headings, {len(orig)} chapters"
            yield from ((f"{n}.{i}", g, pieces(d)) for i, (g, d) in enumerate(zip(groups, orig), 1))
    elif how["by"] == "chapter":                     # every chapter file is a book or a letter of the original
        orig = divs(how["unit"])
        assert len(orig) == how["last"] - how["first"] + 1
        for n, d in zip(range(how["first"], how["last"] + 1), orig):
            inner = d.findall(T + "div")
            ps = [p for c in inner for p in pieces(c)] if inner and inner[0].findall(T + "div") else pieces(d)
            head = d.find(T + "head")
            if how.get("salutation") and head is not None:
                ps = [p for p in ps if p[0]]
            yield f"ch-{n:03}", [(i, t) for tag, i, _, t in blocks(slug, n) if tag == "p"], ps
    elif how["by"] == "number":                      # paragraphs open with the section number
        for n, d in zip(how["chapters"], divs("book")):
            secs = {int(s.get("n")): pieces(s) for s in d.findall(T + "div")}
            group, at = [], 0
            runs = []
            for tag, ident, cls, text in blocks(slug, n):
                if tag != "p" or how["aside"] in cls.split():
                    continue
                m = re.match(r"(\d+) ", text)
                if m:
                    if group:
                        runs.append((at, group))
                    at, group = int(m[1]), []
                group.append((ident, text))
            runs.append((at, group))
            for k, (a, g) in enumerate(runs):
                stop = runs[k + 1][0] if k + 1 < len(runs) else max(secs) + 1
                yield f"{n}.{a}", g, [p for s in range(a, stop) for p in secs.get(s, [])]
    elif how["by"] == "prose-and-song":              # chapter = one prose, then the song under the small heading
        order = [s for b in divs("book") for s in b.findall(T + "div")]
        groups = []
        for n in range(how["first"], how["last"] + 1):
            if n in how["leave"]:
                continue
            cur = []
            for tag, ident, cls, text in blocks(slug, n):
                if tag == "h2":
                    groups.append((n, cur))
                    cur = []
                elif tag == "p" and how["aside"] not in cls.split():
                    cur.append((ident, text))
            groups.append((n, cur))
        groups = [g for g in groups if g[1]]
        assert len(groups) == len(order), f"{len(groups)} English, {len(order)} Latin"
        yield from ((f"{n} {d.get('n')}", g, pieces(d)) for (n, g), d in zip(groups, order))


def pair(slug, xml):
    out, look, total = {}, [], 0
    for name, eng, orig in cells(slug, BOOKS[slug], xml):
        if not eng or not orig:
            look.append(f"{name}: {len(eng)} paragraphs, {len(orig)} pieces")
            continue
        cuts, doubt = share([t for _, t in eng], orig, {t for i, t in eng if i in VERSE})
        if cuts is None:
            look.append(f"{name}: could not be shared out")
            continue
        for (ident, text), (a, b), d in zip(eng, cuts, doubt):
            total += 1
            run = ""
            for k in range(a, b):
                run += ("\n" if run and (orig[k][3] or orig[k - 1][3]) else " " if run else "") + orig[k][0]
            if run:
                out[ident] = run
            if d > 0.6 and len(text) > 90 or not run:
                look.append(f"{ident} ({d:.1f}): {text[:60]!r} = {run[:60]!r}")
    (ROOT / "tools" / slug / "original.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{slug}: {len(out)} of {total} paragraphs paired, {len(look)} to look at")
    print("\n".join("  " + x for x in look))


def layer(slug):
    how, book = BOOKS[slug], ROOT / "books" / slug
    rows = json.loads((ROOT / "tools" / slug / "original.json").read_text(encoding="utf-8"))
    ids = {i for f in book.glob("ch-*.html") for i in re.findall(r'id="([^"]+)"', f.read_text(encoding="utf-8"))}
    lost = [i for i in rows if i not in ids]
    if lost:
        sys.exit(f"{slug}: not in the book: {lost[:5]}")
    lang = {"grc": "Greek", "la": "Latin"}[how["lang"]]
    title = how.get("title") or f"The {lang}"
    data = {"liber-layer": "0.1", "kind": "translation", "lang": how["lang"], "ai": False, "licence": "CC-BY-SA-4.0",
            "id": "original", "badge": lang, "title": title, "description": how["about"],
            "by": f"{lang} text: {how['edition']}, public domain, from the Perseus Digital Library, Tufts University "
                  f"(https://www.perseus.tufts.edu/, file {how['file']}), CC BY-SA 4.0. Matched to the English by Claude (AI) for the Liber "
                  "edition; not yet reviewed by a person.",
            "items": [{"at": i, "text": t} for i, t in sorted(rows.items())]}
    (book / "layers/original.json").write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    man = json.loads((book / "book.json").read_text(encoding="utf-8"))
    entry = {"id": "original", "file": "layers/original.json", "title": title, "badge": lang, "lang": how["lang"], "kind": "translation",
             "about": how["about"], "ai": False, "on": False}
    man["layers"] = [l for l in man["layers"] if l["id"] != "original"]
    at = next((i for i, l in enumerate(man["layers"]) if l.get("kind") == "audio"), len(man["layers"]))
    man["layers"].insert(at, entry)
    (book / "book.json").write_text(json.dumps(man, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{slug}: {title}, {len(rows)} passages")


if __name__ == "__main__":
    if len(sys.argv) == 4 and sys.argv[1] == "pair":
        pair(*sys.argv[2:])
    elif len(sys.argv) == 3 and sys.argv[1] == "layer":
        layer(sys.argv[2])
    else:
        sys.exit(__doc__)
