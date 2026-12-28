#!/usr/bin/env python3
"""Put Homer's Greek beside an English translation, paragraph by paragraph, as two translation layers.

    python3 tools/homer/greek.py pair <book-slug> <greek.xml> <english-with-line-numbers.xml>
    python3 tools/homer/greek.py layers <book-slug> <greek.xml>

pair    finds which Greek lines each English paragraph covers and writes tools/<slug>/greek-lines.json
        ({"c001-p0002": [1, 1, 7], ...}: Greek book, first line, last line). That file is the editor's copy:
        fix a pairing there by hand, never in the layers.
layers  writes books/<slug>/layers/greek.json (the Greek) and greek-beat.json (long syllables in bold).

The Greek is Monro and Allen's Homeri Opera (Oxford, 1908-1920), from the Perseus Digital Library's file
tlg0012.tlg00N.perseus-grc2.xml, https://github.com/PerseusDL/canonical-greekLit (CC BY-SA 4.0).
The English file is only used to look up line numbers: Perseus prints the same translation with one every
five lines. Its words are matched to ours, and each paragraph then starts at the nearest Greek line that
opens a speech, a paragraph, or a sentence.

Licence: MIT (see LICENSE).
"""
import bisect
import difflib
import html
import json
import re
import sys
from pathlib import Path

from lxml import etree

sys.path.insert(0, str(Path(__file__).parent))
from scan import bold, learn, scan  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
T = "{http://www.tei-c.org/ns/1.0}"
SOURCE = ("Greek text: Homeri Opera, edited by D. B. Monro and T. W. Allen (Oxford, 1908–1920), public domain, "
          "from the Perseus Digital Library, Tufts University (https://www.perseus.tufts.edu/), CC BY-SA 4.0.")


def greek(xml):
    """{book: [(line name, text, opens a speech, opens a paragraph, follows a speech)]} in printed order."""
    out = {}
    for div in etree.parse(xml).iter(T + "div"):
        if (div.get("subtype") or "").lower() != "book":
            continue
        rows, state = [], {"q": False, "after": False, "para": False}

        def walk(e):
            if e.tag == T + "l":
                t = re.sub(r"\s+", " ", "".join(e.itertext())).strip()
                para = state["para"] or any((m.get("unit") or "").lower() == "para" for m in e.iter(T + "milestone"))
                # a paragraph mark after the first word belongs to the next line, but Perseus always puts it first
                rows.append((e.get("n"), t, state["q"], para, state["after"]))
                state.update(q=False, after=False, para=False)
                return
            if e.tag == T + "milestone" and (e.get("unit") or "").lower() == "para":
                state["para"] = True
            if e.tag == T + "q":
                state["q"] = True
            for c in e:
                if isinstance(c.tag, str):
                    walk(c)
            if e.tag == T + "q":
                state["after"] = True
        walk(div)
        out[int(div.get("n"))] = rows
    return out


def words(t):
    return re.findall(r"[a-z]+", t.lower().replace("’", "").replace("'", ""))


def numbered(xml):
    """{book: [(word, line number)]}: every English word with its place between two line numbers."""
    out = {}
    for div in etree.parse(xml).iter(T + "div"):
        if (div.get("subtype") or "").lower() != "book":
            continue
        seq = []                                        # words and marks in order

        def walk(e):
            if e.tag == T + "milestone" and e.get("unit") == "line":
                seq.append(int(re.match(r"\d+", e.get("n")).group()))
            elif e.tag not in (T + "term", T + "head", T + "note"):
                seq.extend(words(e.text or ""))
                for c in e:
                    if isinstance(c.tag, str):
                        walk(c)
                    seq.extend(words(c.tail or ""))
        walk(div)
        rows, marks = [], [(i, x) for i, x in enumerate(seq) if isinstance(x, int)]
        for (i, a), (j, b) in zip(marks, marks[1:] + [(len(seq), marks[-1][1] + 5)]):
            n = max(1, j - i - 1)
            rows += [(w, a + (b - a) * k / n) for k, w in enumerate(seq[i + 1:j])]
        out[int(div.get("n"))] = rows
    return out


def paragraphs(slug, n):
    """The paragraphs of Book n: chapter n, or the next one along in an edition that opens with a preface."""
    folder = ROOT / "books" / slug
    chs = json.loads((folder / "book.json").read_text(encoding="utf-8"))["chapters"]
    first = next(i for i, c in enumerate(chs) if c["title"] in ("Book I", "Book 1"))
    s = (folder / chs[first + n - 1]["file"]).read_text(encoding="utf-8")
    return [(pid, html.unescape(re.sub("<[^>]+>", "", p))) for pid, a, p in
            re.findall(r'<p id="([^"]+)"([^>]*)>(.*?)</p>', s, re.S) if "bridgehead" not in a]


def pair(slug, gxml, exml):
    G, E, out, report = greek(gxml), numbered(exml), {}, []
    for n, rows in G.items():
        paras, eng = paragraphs(slug, n), E[n]
        ours, starts = [], []
        for _, t in paras:
            starts.append(len(ours))
            ours += words(t)
        sm = difflib.SequenceMatcher(None, ours, [w for w, _ in eng], autojunk=False)
        pts = [(a + k, eng[b + k][1]) for a, b, size in sm.get_matching_blocks() for k in range(size) if size > 2]
        xs = [p[0] for p in pts]

        def where(i):
            j = bisect.bisect_left(xs, i)
            if j < len(xs) and xs[j] == i:
                return pts[j][1]
            lo, hi = pts[max(0, j - 1)], pts[min(j, len(pts) - 1)]
            return lo[1] if hi[0] == lo[0] else lo[1] + (hi[1] - lo[1]) * (i - lo[0]) / (hi[0] - lo[0])
        num = [int(re.match(r"\d+", r[0]).group()) for r in rows]
        # Choose one Greek line for every paragraph start, in order, at the least total cost.
        want = [where(i) for i in starts]
        speech = [t.lstrip()[:1] == "“" for _, t in paras]

        def price(k, i):
            name, text, q, para, after = rows[i]
            prev = rows[i - 1][1] if i else "."
            c = abs(num[i] - want[k]) * .55
            c += 0 if (q or para or after) else .8 if re.search(r"[.·;]”?$", prev) else 2.6
            c += 0 if q or not speech[k] else 1.2
            c += .9 if q and not speech[k] else 0
            return c
        N, K = len(rows), len(paras)
        INF = float("inf")
        cost = [[INF] * N for _ in range(K)]
        back = [[0] * N for _ in range(K)]
        cost[0][0] = 0
        for k in range(1, K):
            best, arg = INF, 0
            for i in range(N):
                if i and cost[k - 1][i - 1] < best:
                    best, arg = cost[k - 1][i - 1], i - 1
                if best < INF and abs(num[i] - want[k]) < 40:
                    cost[k][i], back[k][i] = best + price(k, i), arg
        i = min(range(N), key=lambda j: cost[K - 1][j])
        at = [i]
        for k in range(K - 1, 0, -1):
            i = back[k][i]
            at.append(i)
        at.reverse()
        # “Idomeneus,” answered Meriones: the Greek says who speaks in the line before the speech.
        for k in range(1, K):
            i = at[k]
            if rows[i][2] and i - 1 > at[k - 1] and FORMULA.search(rows[i - 1][1]) and SAID.match(paras[k][1]):
                at[k] = i - 1
        for k, (pid, t) in enumerate(paras):
            a, b = at[k], (at[k + 1] - 1 if k + 1 < K else N - 1)
            out[pid] = [n, rows[a][0], rows[b][0]]
            off = num[a] - want[k]
            if abs(off) > 3 and k:
                report.append(f"{pid} starts at {n}.{rows[a][0]}, {off:+.1f} lines from the estimate: {t[:60]!r}")
            wpl = len(words(t)) / (b - a + 1)
            if not 4.5 < wpl < 19:
                report.append(f"{pid} {n}.{rows[a][0]}-{rows[b][0]}: {wpl:.1f} English words to a Greek line")
    p = ROOT / "tools" / slug / "greek-lines.json"
    p.write_text("{\n" + ",\n".join(f' "{k}": {json.dumps(v)}' for k, v in out.items()) + "\n}\n", encoding="utf-8")
    print(len(out), "paragraphs paired;", len(report), "to look at")
    print("\n".join(report))


FORMULA = re.compile("προσέειπ|προσέφη|μείβετ|ηὔδα|ἀντίον|μετέειπ|φώνησ|προσεφώνεε|μετέφη|ἔειπ|ἐκέκλετ|ἄϋσε|μετηύδα|φάτο|φάσκε")
SAID = re.compile(r"“[^”]{0,160}[,?!]” (?:\w+ ){0,3}?(?:answered|replied|said|cried|exclaimed|rejoined|shouted|quoth)\b")


NUMERAL = "ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ"


def layers(slug, gxml):
    G = greek(gxml)
    lines = json.loads((ROOT / "tools" / slug / "greek-lines.json").read_text(encoding="utf-8"))
    title = json.loads((ROOT / "books" / slug / "book.json").read_text(encoding="utf-8"))["title"]
    lex = learn([r[1] for rows in G.values() for r in rows])
    plain, beat, seen, miss = [], [], set(), 0
    of = "Ἰλιάδος" if "Iliad" in title else "Ὀδυσσείας"
    for pid, (n, a, b) in lines.items():
        names = [r[0] for r in G[n]]
        if n not in seen:
            seen.add(n)
            head = re.search(r'<p id="([^"]+)" class="bridgehead"',
                             (ROOT / "books" / slug / f"{'ch-' + pid[1:4]}.html").read_text(encoding="utf-8"))
            if head:
                for L in (plain, beat):
                    L.append({"at": head[1], "text": f"{of} {NUMERAL[n - 1]}"})
        rows = [r[1] for r in G[n][names.index(a):names.index(b) + 1]]
        scans = [scan(r, lex) for r in rows]
        miss += sum(s is None for s in scans)
        plain.append({"at": pid, "text": "\n".join(rows)})
        beat.append({"at": pid, "text": "\n".join(bold(s) if s else r for s, r in zip(scans, rows))})
    base = {"liber-layer": "0.1", "kind": "translation", "lang": "grc", "ai": False, "licence": "CC-BY-SA-4.0"}
    paired = " Matched to the English by Claude (AI) for the Liber edition; not yet reviewed by a person."
    write(slug, "greek", {**base, "id": "greek", "badge": "Greek", "title": "The Greek",
                          "description": f"Homer’s Greek, matched to the English paragraph by paragraph.",
                          "by": SOURCE + paired, "items": plain})
    write(slug, "greek-beat", {**base, "id": "greek-beat", "badge": "Greek, with the beat", "title": "The Greek, with the beat",
                               "ai": True,
                               "description": "Homer’s Greek with every long syllable in bold, so you can see the meter. "
                                              "Six beats to a line; each beat opens on a long syllable.",
                               "by": SOURCE + " Long syllables marked by a scansion program written by Claude (AI) for the Liber edition." + paired,
                               "items": beat})
    print(len(plain), "items;", miss, "lines without a scansion (left plain)")


def write(slug, name, data):
    p = ROOT / "books" / slug / "layers" / f"{name}.json"
    p.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) == 5 and sys.argv[1] == "pair":
        pair(*sys.argv[2:])
    elif len(sys.argv) == 4 and sys.argv[1] == "layers":
        layers(*sys.argv[2:])
    else:
        sys.exit(__doc__)
