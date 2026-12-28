#!/usr/bin/env python3
"""Make one clean text out of several Internet Archive scans of the same book.

Usage: python3 tools/bulk/ocr_vote.py <recipe.json> <out.txt> <doubts.tsv>

For public-domain books nobody has transcribed (Carter and Mace's Tut-ankh-Amen, the second volume of
Belzoni's Narrative). Every scan's OCR makes its own mistakes, so the scans are lined up word by word
and the majority reading wins. The first scan is the base: it gives the lines, pages, and paragraphs.
Places where no reading has a majority go to doubts.tsv with the page number, to be settled against
the page image and written into the recipe as "fixes". The result still has to be proofread.

Recipe:
  "scans": ["a_djvu.xml", ...]     archive.org _djvu.xml files, best first (paths relative to the recipe)
  "pages": [[20, 300], null, ...]  first and last page (scan index) to read in each scan; null = all
  "skip":  [[31, 32], ...]         scan pages to leave out (plates), per scan
  "indent": [0.02, 0.12]           a line starting this far right of the margin opens a paragraph
  "heads": ["Preface", ...]        running heads in ordinary type (close matches count; capitals are automatic)
  "min_words": 0                   pages with fewer words are captions of plates: leave them out
  "only": 3                        settle by majority among the first N scans; the rest only break ties
  "fixes": [["old", "new"], ...]   corrections read from the page images; each must match exactly once

Output: one paragraph per line, "@@ n" before the first line of scan page n. Lines printed in capitals
come out as "## HEADING".

Licence: MIT. Python 3 only.
"""
import html, json, re, sys
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path

WORD = re.compile(r'<WORD coords="([\d,]+)"[^>]*>([^<]*)</WORD>')
CORE = re.compile(r"^(\W*)(.*?)(\W*)$", re.S)


def tidy(s):
    s = html.unescape(s).replace("\u00ad", "¬").replace("“ ", "“").replace(" ”", "”")
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r" +([;:?!,.»)”])", r"\1", s)
    s = re.sub(r"([(“]) +", r"\1", s)
    s = re.sub(r" ?— ?|(?<=\w) ?-- ?(?=\w)", "—", s)
    return s.strip()


def is_head(text, heads):
    caps = re.sub(r"[^A-Za-z]", "", text)
    if any(SequenceMatcher(None, core(h), core(text)).ratio() > 0.75 for h in heads or []):
        return True
    if not caps:
        return len(text) < 12
    return sum(c.isupper() for c in caps) > 0.7 * len(caps) and len(text) < 70


def read(path, span, skip, indent, heads, least):
    """[(token, page, opens a paragraph)] of one scan."""
    out = []
    src = path.read_text(encoding="utf-8", errors="replace")
    for n, page in enumerate(re.findall(r"<OBJECT.*?</OBJECT>", src, re.S)):
        if span and not span[0] <= n <= span[1] or any(a <= n <= b for a, b in skip or []):
            continue
        width = int(re.search(r'width="(\d+)"', page).group(1))
        lines = []
        for ln in re.findall(r"<LINE>(.*?)</LINE>", page, re.S):
            ws = [([int(x) for x in c.split(",")], w) for c, w in WORD.findall(ln)]
            text = tidy(" ".join(w for _, w in ws))
            if text:
                lines.append((ws[0][0][0], min(w[0][3] for w in ws), text))
        if sum(len(l[2].split()) for l in lines) < least:
            continue
        for _ in range(3):                      # the running head, page number, and specks above them
            if lines and not re.match(r"^(CHAPTER|INTRODUCTION|APPENDIX|PREFACE)\b", lines[0][2]) \
                    and (len(lines[0][2]) < 4 or is_head(lines[0][2], heads)):
                lines.pop(0)
        while lines and (len(re.sub(r"[^A-Za-z]", "", lines[-1][2])) < 3):
            lines.pop()
        if not lines:
            continue
        for i, (x, y, text) in enumerate(lines):
            near = sorted(l[0] for l in lines[max(0, i - 4):i + 5])   # the margin nearby: scans are skewed
            left = near[len(near) // 4]
            opens = indent[0] < (x - left) / width < indent[1]
            head = is_head(text, None) and len(re.sub(r"[^A-Z]", "", text)) > 3
            for k, tok in enumerate(text.replace("—", " — ").split()):
                out.append([tok, n, (2 if head else 1) if k == 0 and (opens or head) else 0, k == 0])
    # words split over two lines
    joined, i = [], 0
    while i < len(out):
        t = out[i]
        if re.search(r"\w[-¬]$", t[0]) and i + 1 < len(out) and out[i + 1][3] and re.match(r"[a-zà-ÿ]", out[i + 1][0]):
            t = [t[0][:-1] + "\u00ac" + out[i + 1][0], t[1], t[2], t[3]]
            i += 1
        joined.append(t)
        i += 1
    return joined


def core(t):
    return re.sub(r"[\W_]", "", t).lower()


def align(a, b):
    """[(a0, a1, b0, b1)] blocks covering both lists; found between runs of words that occur once in each."""
    n = 4
    def grams(x):
        c = Counter(tuple(x[i:i + n]) for i in range(len(x) - n + 1))
        return {g: i for i in range(len(x) - n + 1) for g in [tuple(x[i:i + n])] if c[g] == 1}
    ga, gb = grams(a), grams(b)
    pairs = sorted((i, gb[g]) for g, i in ga.items() if g in gb)
    best, back = [], {}                         # longest increasing run of anchors
    from bisect import bisect_left
    tails = []
    for i, j in pairs:
        k = bisect_left(tails, j)
        back[(i, j)] = best[k - 1] if k else None
        if k == len(tails):
            tails.append(j); best.append((i, j))
        else:
            tails[k] = j; best[k] = (i, j)
    chain, cur = [], best[-1] if best else None
    while cur:
        chain.append(cur); cur = back[cur]
    chain = chain[::-1] + [(len(a), len(b))]
    ops, pa, pb = [], 0, 0
    for i, j in chain:
        if i < pa or j < pb:
            continue
        for tag, a0, a1, b0, b1 in SequenceMatcher(None, a[pa:i], b[pb:j], autojunk=False).get_opcodes():
            ops.append((pa + a0, pa + a1, pb + b0, pb + b1))
        pa, pb = i, j
    return ops


def vote(cands, only):
    """(winner, sure)"""
    c = Counter(cands[:only]).most_common()
    if c[0][1] * 2 > len(cands[:only]):
        return c[0][0], True
    c = Counter(cands).most_common()
    if len(c) == 1 or c[0][1] > c[1][1] and c[0][1] > 1:
        return c[0][0], c[0][1] * 2 > len(cands)
    return cands[0], False


def parts(cands, only):
    """Vote on the word, then on the punctuation before and after it."""
    split = [CORE.match(c).groups() for c in cands]
    joined = Counter(m[1].replace("¬", "") for m in split)
    hyph = Counter(m[1].replace("¬", "-") for m in split if "¬" in m[1])
    known = Counter(m[1] for m in split if "¬" not in m[1])
    mids = []
    for m in split:                             # a line-end hyphen: does another scan print the word whole?
        w = m[1]
        if "¬" in w:
            w = w.replace("¬", "-") if known[w.replace("¬", "-")] > known[w.replace("¬", "")] else w.replace("¬", "")
        mids.append(w)
    (mid, ok) = vote(mids, only)
    same = [m for m, w in zip(split, mids) if core(w) == core(mid)]
    pre, ok1 = vote([m[0] for m in same], len(same))
    post, ok2 = vote([m[2] for m in same], len(same))
    return pre + mid + post, ok and ok1 and ok2


def main():
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    rp = Path(sys.argv[1])
    r = json.loads(rp.read_text(encoding="utf-8"))
    n = len(r["scans"])
    texts = [read(rp.parent / s, (r.get("pages") or [None] * n)[i], (r.get("skip") or [None] * n)[i],
                  r.get("indent", [0.02, 0.12]), r.get("heads"), r.get("min_words", 0)) for i, s in enumerate(r["scans"])]
    only = r.get("only", n)
    base = texts[0]
    ac = [core(t[0]) or t[0] for t in base]
    cut = [True] * (len(base) + 1)              # places in the base where every scan can be split
    maps = []
    for t in texts[1:]:
        m, bc = {}, [core(x[0]) or x[0] for x in t]
        for a0, a1, b0, b1 in align(ac, bc):
            m.setdefault(a0, b0); m[a1] = b1
            if a1 - a0 == b1 - b0:
                for k in range(a1 - a0):
                    m[a0 + k] = b0 + k
            else:
                for k in range(a0 + 1, a1):
                    cut[k] = False
        maps.append(m)
        print(f"{len(t)} words; {sum(1 for x in range(len(ac)) if x in m and m[x] < len(bc) and bc[m[x]] == ac[x]) / len(ac):.1%} of the base lines up")
    out, doubts, i = [], [], 0
    while i < len(base):
        j = i + 1
        while not cut[j]:
            j += 1
        phr = [[x[0] for x in base[i:j]]]
        for t, m in zip(texts[1:], maps):
            if i in m and j in m:
                phr.append([x[0] for x in t[m[i]:m[j]]])
        if all(len(p) == j - i for p in phr):
            got = [parts([p[k] for p in phr], only) for k in range(j - i)]
        else:
            w, ok = vote([" ".join(p) for p in phr], only)
            got = [(w.replace("¬", ""), ok)]
        text = " ".join(g[0] for g in got).strip()
        if not all(g[1] for g in got):
            doubts.append((len(out), base[i][1], text, " | ".join(dict.fromkeys(" ".join(p) for p in phr))))
        out.append([text, base[i][1], base[i][2]])
        i = j
    res, page = [], None
    for k, (text, pg, opens) in enumerate(out):
        if opens or not res:
            res.append("\n" + ("## " if opens == 2 else ""))
        if pg != page:
            res.append(f"@@{pg}@@ ")
            page = pg
        res.append(text + " ")
    s = tidy_lines("".join(res))
    for old, new in r.get("fixes", []):
        if s.count(old) != 1:
            print(f"fix {old!r} matches {s.count(old)} times, not once")
        s = s.replace(old, new, 1)
    Path(sys.argv[2]).write_text(s, encoding="utf-8")
    with open(sys.argv[3], "w", encoding="utf-8") as f:
        for k, pg, text, c in doubts:
            ctx = " ".join(x[0] for x in out[max(0, k - 5):k]), " ".join(x[0] for x in out[k + 1:k + 5])
            f.write(f"{pg}\t{ctx[0]} [[{text}]] {ctx[1]}\t{c}\n")
    print(f"{len(s.split())} words, {len(doubts)} doubts")


def tidy_lines(s):
    s = re.sub(r" ?— ?", "—", s)
    s = re.sub(r"[ \t]+", " ", s)
    return "\n".join(l.strip() for l in s.split("\n") if l.strip()) + "\n"


if __name__ == "__main__":
    main()
