#!/usr/bin/env python3
"""Pair a book's paragraphs with the paragraphs of another-language edition.

Usage: python3 tools/liber-align-translation.py <book-folder> <other.html> <out-layer.json> <lang> <title> <credit>

<other.html> must mark chapters with <h2 id="ch-N"> (as Project Gutenberg's French
editions do). Within each chapter, paragraphs are paired by dynamic programming over
their lengths (Gale & Church, 1993), helped by the names and numbers both sides share.
A paragraph may pair with one, two or no paragraphs on the other side. The result is
a "translation" layer: for each paragraph ID, the matching text of the other edition.
Pairings are automatic, so a few may be off by a paragraph; the layer says so.

MIT licence. Python 3 standard library only.
"""
import html
import json
import math
import re
import sys
from pathlib import Path

BLOCK = re.compile(r'<(p|table)\b[^>]*\bid="(c\d{3}-p\d+)"[^>]*>(.*?)</\1>', re.S)


def plain(s):
    s = re.sub(r'<span class="pagenum".*?</span>', " ", s, flags=re.S)
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def other_chapters(path):
    s = Path(path).read_text(encoding="utf-8")
    parts = re.split(r'<h2 id="ch-(\d+)"[^>]*>', s)
    # Words written with a capital in the middle of a sentence: names, to keep in titles.
    common = {"Ce", "Cet", "Cette", "Sa", "Son", "Ses", "Le", "La", "Les", "Un", "Une", "Nouvelle", "Il", "Elle", "Et", "Mais", "Ou", "Où", "Que", "Qui"}
    names = {w for w in re.findall(r"(?<=[a-zé,;] )([A-ZÉ][a-zéèêàç]+)", plain(s)) if w not in common}
    out, titles = {}, {}
    for i in range(1, len(parts), 2):
        body = parts[i + 1]
        head, _, body = body.partition("</h2>")
        t = plain(re.split(r"<br\s*/?>", head, maxsplit=1)[-1]) if "<br" in head else ""
        if t:
            t = " ".join(w if w.capitalize() in names or w in ("I", "II") else w.lower() for w in t.split())
            t = re.sub(r"\b(\w+)", lambda m: m.group(1).capitalize() if m.group(1).capitalize() in names else m.group(1), t)
            # Capitals in the source drop their accents: put back the few that recur in titles.
            t = re.sub(r"^ou ", "où ", t)
            t = re.sub(r"(?<!il )(?<!n')\ba\b", "à", t)
            for x, y in (("couter", "coûter"), ("negligeable", "négligeable"), ("etre", "être"), ("ou l'on", "où l'on"),
                         ("Fort de", "fort de"), ("de Nouveau", "de nouveau"), ("Tour du Monde", "tour du monde"),
                         ("San-francisco", "San-Francisco"), ("Hong-kong", "Hong-Kong"), ("l'union", "l'Union")):
                t = t.replace(x, y)
            titles[int(parts[i])] = t[0].upper() + t[1:]
        paras = []
        for m in re.finditer(r'<p( [^>]*)?>(.*?)</p>', body, re.S):
            attrs = m.group(1) or ""
            if re.search(r'class="(caption|center|left|right)', attrs):
                continue
            t = plain(m.group(2))
            if t and not re.fullmatch(r"[\dIVXLC .—-]+", t):
                paras.append(t)
        # Verne's chapter heading and "In which…" title come first: drop the title line.
        out[int(parts[i])] = paras
    return out, titles


def keys(t):
    return set(re.findall(r"\b[A-Z][a-zA-Z]{3,}\b", t)) | set(re.findall(r"\d+", t))


def align(a, b, ratio):
    """a, b: lists of strings. Returns list of (ia_list, ib_list)."""
    la = [len(x) * ratio for x in a]
    lb = [len(x) for x in b]
    ka = [keys(x) for x in a]
    kb = [keys(x) for x in b]
    INF = float("inf")
    n, m = len(a), len(b)
    cost = [[INF] * (m + 1) for _ in range(n + 1)]
    back = [[None] * (m + 1) for _ in range(n + 1)]
    cost[0][0] = 0

    def c(i0, i1, j0, j1):
        A = sum(la[i0:i1]); B = sum(lb[j0:j1])
        if A == 0 and B == 0:
            return 0
        d = abs(A - B) / math.sqrt(max(A + B, 1) * 6.8)
        sa = set().union(*ka[i0:i1]) if i1 > i0 else set()
        sb = set().union(*kb[j0:j1]) if j1 > j0 else set()
        bonus = 0.6 * len(sa & sb)
        pen = {(1, 1): 0, (1, 2): 1.2, (2, 1): 1.2, (1, 0): 3.5, (0, 1): 3.5, (2, 2): 2.6, (1, 3): 2.6, (3, 1): 2.6}[(i1 - i0, j1 - j0)]
        return d + pen - bonus

    moves = [(1, 1), (1, 2), (2, 1), (1, 0), (0, 1), (2, 2), (1, 3), (3, 1)]
    for i in range(n + 1):
        for j in range(m + 1):
            if cost[i][j] == INF:
                continue
            for di, dj in moves:
                ii, jj = i + di, j + dj
                if ii > n or jj > m:
                    continue
                v = cost[i][j] + c(i, ii, j, jj)
                if v < cost[ii][jj]:
                    cost[ii][jj] = v; back[ii][jj] = (i, j)
    out, i, j = [], n, m
    while (i, j) != (0, 0):
        pi, pj = back[i][j]
        out.append((list(range(pi, i)), list(range(pj, j))))
        i, j = pi, pj
    return out[::-1]


def main(book, other, out, lang, title, credit):
    book = Path(book)
    fr, titles = other_chapters(other)
    chapters = sorted(int(p.stem[3:]) for p in book.glob("ch-*.html"))
    # Overall length ratio, to put both sides on one scale.
    en_all = {}
    for n in chapters:
        en_all[n] = [(bid, plain(inner)) for _, bid, inner in BLOCK.findall((book / f"ch-{n:03d}.html").read_text(encoding="utf-8"))]
    ratio = sum(len(t) for n in fr for t in fr[n]) / max(1, sum(len(t) for n in en_all for _, t in en_all[n]))
    items, merged = [], 0
    for n in chapters:
        en = en_all[n]
        other_p = fr.get(n, [])
        # The first French paragraph is the chapter's "Dans lequel…" title: keep it for the heading.
        if titles.get(n):
            items.append({"at": f"c{n:03d}-h", "text": titles[n]})
        for ia, ib in align([t for _, t in en], other_p, ratio):
            if not ia or not ib:
                continue
            text = "\n".join(other_p[j] for j in ib)
            if len(ia) > 1:
                merged += 1
            items.append({"at": en[ia[0]][0], "text": text, **({"span": [en[k][0] for k in ia]} if len(ia) > 1 else {})})
    data = {"liber-layer": "0.1", "kind": "translation", "id": "translation", "lang": lang, "title": title,
            "by": credit, "ai": False, "licence": "public-domain",
            "note": "Paragraphs are paired automatically by length and shared names, so a few may be off by one.",
            "items": items}
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_text(json.dumps(data, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    print(f"{len(items)} paired paragraphs ({merged} merged groups), length ratio {ratio:.2f} -> {out}")


if __name__ == "__main__":
    if len(sys.argv) != 7:
        sys.exit(__doc__)
    main(*sys.argv[1:])
