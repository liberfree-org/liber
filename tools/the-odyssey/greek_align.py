#!/usr/bin/env python3
"""Pair each paragraph of Bryant's Odyssey with the Greek lines it translates.

    python3 tools/the-odyssey/greek_align.py <perseus-folder>

<perseus-folder> holds three files of github.com/PerseusDL/canonical-greekLit, data/tlg0012/tlg002:
the Greek (perseus-grc2) and the English of Murray (eng3) and Butler (eng4), whose line numbers say
which Greek lines an English passage covers. The English is used only to find line numbers; none of
it goes in the book. Writes tools/the-odyssey/greek-lines.json: {paragraph id: [book, first, last]}.

For each book, the best monotone split of the Greek lines among Bryant's paragraphs is found by
dynamic programming: words shared with Murray and Butler at those lines, plus a bonus when a
boundary falls where the Greek starts or ends a speech, a paragraph or a sentence. Licence: MIT."""
import html
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
BOOK = HERE.parents[1] / "books" / "the-odyssey"
LATIN = {"ulysses": "odysseus", "jupiter": "zeus", "jove": "zeus", "minerva": "athena", "pallas": "athena",
         "athene": "athena", "neptune": "poseidon", "mercury": "hermes", "vulcan": "hephaestus", "venus": "aphrodite",
         "mars": "ares", "juno": "hera", "diana": "artemis", "phoebus": "apollo", "pluto": "hades", "proserpine": "persephone",
         "ceres": "demeter", "aurora": "dawn", "morning": "dawn", "latona": "leto", "greek": "achaean", "trojan": "trojan",
         "sun": "helios", "laertiad": "laertes", "grecian": "achaean", "argive": "achaean", "danaan": "achaean", "hyacinthine": "locks",
         "phaeacian": "phaeacian", "swineherd": "swineherd", "eumaeus": "eumaeus", "herdsman": "neatherd"}
STOP = set("the a an and of to in that he his him i my me thou thee thy they them their it is was be for with on as at by but not so from this all we our us you your she her had have has were are who whom which what when then there now no nor or if one upon out up shall will would may might did do does o yet thus these those said spake spoke when while where into".split())

# Starts checked by hand, where the best split was a line or two off.
FIXED = {
    "c003-p0003": 25, "c004-p0038": 491, "c005-p0052": 625, "c005-p0063": 707, "c006-p0024": 243, "c007-p0009": 110,
    "c008-p0009": 133, "c008-p0014": 178, "c009-p0005": 24, "c009-p0008": 72, "c009-p0012": 131, "c009-p0023": 202,
    "c010-p0003": 12, "c010-p0010": 172, "c010-p0011": 193, "c011-p0012": 80, "c011-p0013": 97, "c011-p0015": 144,
    "c011-p0032": 281, "c011-p0033": 302, "c013-p0023": 271, "c013-p0034": 371, "c014-p0012": 96, "c014-p0022": 172,
    "c015-p0016": 199, "c016-p0049": 440, "c017-p0009": 44, "c018-p0006": 41, "c018-p0014": 124, "c018-p0025": 217,
    "c018-p0037": 345, "c019-p0011": 52, "c019-p0027": 164, "c019-p0053": 394, "c020-p0024": 172, "c020-p0029": 253,
    "c020-p0031": 308, "c021-p0003": 18, "c021-p0005": 33, "c021-p0009": 61, "c022-p0023": 207, "c022-p0040": 362,
    "c022-p0046": 397, "c023-p0005": 27, "c023-p0042": 287, "c023-p0055": 381, "c023-p0060": 411, "c023-p0064": 437,
}


def words(s):
    s = html.unescape(s).lower().replace("æ", "ae").replace("ë", "e").replace("ï", "i").replace("ü", "u").replace("ä", "a").replace("è", "e").replace("é", "e")
    out = []
    for w in re.findall(r"[a-z]+", s.replace("’s", "")):
        if w in STOP or len(w) < 3:
            continue
        w = re.sub(r"(ing|ed|es|s|eth|est|ly)$", "", w) if len(w) > 4 and w not in LATIN and w + "" not in ("ulysses",) else w
        out.append(LATIN.get(w, w))
    return out


def english(path):
    """{book: {line: [words]}} with each stretch of words spread evenly between line milestones."""
    t = path.read_text(encoding="utf-8")
    t = t[t.index("<body"):]
    t = re.sub(r"<note.*?</note>|<term.*?</term>|<head>.*?</head>", " ", t, flags=re.S)
    books = {}
    for m in re.finditer(r'<div(?=[^>]*subtype="book")[^>]*\bn="(\d+)"[^>]*>(.*?)(?=<div(?=[^>]*subtype="book")|\Z)', t, re.S):
        parts = re.split(r'<milestone(?=[^>]*unit="line")[^>]*\bn="(\d+)"[^>]*/>', m.group(2))
        books[int(m.group(1))] = [(int(parts[i]), words(re.sub(r"<[^>]+>", " ", parts[i + 1]))) for i in range(1, len(parts), 2)]
    return books


def spread(marks, last):
    lines = [[] for _ in range(last + 1)]
    for k, (n, ws) in enumerate(marks):
        end = marks[k + 1][0] if k + 1 < len(marks) else last + 1
        span = max(1, end - n)
        for j, w in enumerate(ws):
            lines[min(last, n + int(j * span / max(1, len(ws))))].append(w)
    return lines


def greek(path):
    """{book: [[n, text, opens, closes, para]]}: a speech opens or closes with the line; it starts a paragraph."""
    t = path.read_text(encoding="utf-8")
    t = t[t.index("<body"):]
    books = {}
    for m in re.finditer(r'<div(?=[^>]*subtype="book")[^>]*\bn="(\d+)"[^>]*>(.*?)</div>', t, re.S):
        rows, pre = [], ""
        for piece in re.finditer(r'(.*?)<l\b[^>]*\bn="(\w+)"[^>]*>(.*?)</l>|(.+)\Z', m.group(2), re.S):
            if piece.group(2) is None:
                if rows and "</q" in piece.group(4):
                    rows[-1][3] = True
                continue
            before, n, body = piece.group(1), piece.group(2), piece.group(3)
            if rows and "</q" in before:
                rows[-1][3] = True
            text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", body)).strip()
            rows.append([n, text, "<q" in before + body.split(text[:3])[0], "</q" in body, 'unit="para"' in body])
        books[int(m.group(1))] = rows
    return books


def main(src):
    g = greek(src / "tlg0012.tlg002.perseus-grc2.xml")
    eng = [english(src / f"tlg0012.tlg002.perseus-eng{k}.xml") for k in (3, 4)]
    out, report = {}, []
    for b in range(1, 25):
        rows = g[b]
        L = len(rows)
        nums = [int(re.match(r"\d+", r[0]).group()) for r in rows]
        page = (BOOK / f"ch-{b + 1:03d}.html").read_text(encoding="utf-8")
        ps = [(i, re.sub(r"<[^>]+>", " ", x)) for i, a, x in re.findall(r'<p id="([^"]+)"([^>]*)>(.*?)</p>', page, re.S) if "bridgehead" not in a]
        P = len(ps)
        bags = [Counter(words(x)) for _, x in ps]
        size = np.array([x.count("\n") + len(x.split()) for _, x in ps], float)
        want = size / size.sum() * L
        texts = [spread(e[b], max(nums)) for e in eng]
        df = Counter(w for bag in bags for w in bag)
        S = np.zeros((P, L))
        for li, n in enumerate(nums):
            for t in texts:
                for w in t[n]:
                    if w in df:
                        idf = math.log((P + 1) / df[w]) + .1
                        for p in range(P):
                            if w in bags[p]:
                                S[p, li] += idf
        S = S - S.mean(axis=0, keepdims=True)
        # edge[0]: Bryant's new paragraph is a speech led in by "he said:—"; edge[1]: any other new paragraph.
        edge = np.zeros((2, L + 1))
        leads = [int(p > 0 and re.search(r":\W*$", html.unescape(ps[p - 1][1])) is not None and html.unescape(ps[p][1]).strip()[0] == "“") for p in range(P)] + [0]
        for i in range(1, L):
            stop = 1.0 if rows[i - 1][1][-1] in ".·;:" else -2.0
            edge[1, i] = 7 * rows[i][2] - 1.5 * rows[i][4] + stop
            edge[0, i] = (4 if rows[i - 1][3] else -3 * rows[i][2]) + 2.5 * rows[i][4] + stop
            if re.match(r"ὣς |ὥς |τὸν δ|τὴν δ|τοὺς δ|τοῖσι|αὐτὰρ|ἦμος", rows[i][1]):
                edge[0, i] += .8
        C = np.concatenate([np.zeros((P, 1)), S.cumsum(axis=1)], axis=1)
        best = np.full((P + 1, L + 1), -1e9)
        back = np.zeros((P + 1, L + 1), int)
        best[0, 0] = 0
        for p in range(P):
            for e in range(p + 1, L + 1):
                s = np.arange(p, e)
                pen = 3.0 * np.abs(np.log((e - s) / max(.6, want[p])))
                v = best[p, p:e] + C[p, e] - C[p, p:e] - pen + edge[leads[p + 1], e]
                k = int(v.argmax())
                best[p + 1, e], back[p + 1, e] = v[k], p + k
        e = L
        cuts = []
        for p in range(P, 0, -1):
            s = back[p, e]
            cuts.append((s, e))
            e = s
        for (pid, x), (s, e), w in zip(ps, reversed(cuts), want):
            out[pid] = [b, rows[s][0], rows[e - 1][0]]
            report.append((pid, rows[s][0], rows[e - 1][0], round((e - s) / w, 2)))
    ids = list(out)
    for pid, n in FIXED.items():
        prev = ids[ids.index(pid) - 1]
        b = out[pid][0]
        names = [r[0] for r in g[b]]
        k = names.index(str(n))
        out[pid][1], out[prev][2] = names[k], names[k - 1]
    for a, z in zip(ids, ids[1:]):   # every Greek line once, in order
        names = [r[0] for r in g[out[a][0]]]
        assert names.index(out[a][1]) <= names.index(out[a][2]), a
        assert out[a][0] != out[z][0] or names.index(out[z][1]) == names.index(out[a][2]) + 1, (a, z)
    (HERE / "greek-lines.json").write_text("{\n" + ",\n".join(f' "{k}": {json.dumps(v)}' for k, v in out.items()) + "\n}\n", encoding="utf-8")
    odd = [r for r in report if not .6 < r[3] < 1.7]
    print(len(out), "paragraphs;", len(odd), "with an unusual length ratio")
    for r in odd:
        print("  ", *r)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
