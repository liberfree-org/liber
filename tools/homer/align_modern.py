#!/usr/bin/env python3
"""Find when each Greek line starts in a recording read as Modern Greek prose (the LibriVox Odyssey).

    python3 tools/homer/align_modern.py <slug> <voice>.json <folder of letter scores>

There is no beat to lean on here, so the words do the work. The scores come from a speech model that hears
letters (wav2vec2 base 960h, torchaudio, 50 frames a second, one .npy per recording: log probabilities of
its 29 letters). It knows English, but Greek sounds spelled in Latin letters are close enough: every line is
spelled the way a Modern Greek reader says it, and the whole Book is laid along the whole recording at once
(Viterbi), so a misheard word can't shift the rest. Speech before the first line and after the last is skipped.

The voice file names the recordings of each Book in "books"; this fills in "t" (line, file, second) and "len".

Licence: MIT (see LICENSE).
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np
from numba import njit

ROOT = Path(__file__).resolve().parents[2]
LETTERS = "-|ETAONIHSRDLUMWCFGYPBVK'XJQZ"
ONE = dict(zip("αβγδεζηθικλμνξοπρστυφχψως", ["A", "V", "G", "TH", "E", "Z", "I", "TH", "I", "K", "L", "M", "N", "X", "O", "P", "R", "S", "T", "I", "F", "H", "PS", "O", "S"]))
TWO = {"αι": "E", "ει": "I", "οι": "I", "υι": "I", "ου": "U", "αυ": "AF", "ευ": "EF", "ηυ": "IF", "γγ": "NG", "γκ": "G", "μπ": "B", "ντ": "ND", "γχ": "NH"}


def spell(line):
    """Greek to the Latin letters a Modern Greek reading sounds like. A dieresis keeps two vowels apart."""
    out = []
    for word in re.findall(r"[\w'’\u0300-\u036f]+", unicodedata.normalize("NFD", line.lower())):
        base = []                                     # [letter, has a dieresis, has an acute on it]
        for ch in word:
            if ch == "\u0308" and base:
                base[-1][1] = True
            elif ch in ONE:
                base.append([ch, False])
        s, i = "", 0
        while i < len(base):
            pair = base[i][0] + (base[i + 1][0] if i + 1 < len(base) and not base[i + 1][1] else "")
            if pair in TWO:
                s += TWO[pair]
                i += 2
            else:
                s += ONE[base[i][0]]
                i += 1
        s = re.sub(r"(.)\1+", r"\1", s)
        if s:
            out.append(s)
    return "|".join(out)


@njit(cache=True)
def lay(p, tok, band, slack):
    """Best path of the letters `tok` along the frames `p`. Returns the frame where each letter starts."""
    n, m = p.shape[0], len(tok)
    w = min(2 * band, m + 2)
    back = np.zeros((n, w), np.uint8)
    base = np.zeros(n, np.int64)
    best = np.full(m + 2, -1e30)                      # 0: speech before; 1..m: letters; m+1: speech after
    best[0] = 0
    for t in range(n):
        lo = max(0, min(m + 2 - w, int((m + 2) * t / n) - w // 2))
        base[t] = lo
        top = p[t].max() - slack
        for i in range(min(m + 1, lo + w - 1), lo - 1, -1):
            if i == 0:
                best[0] += top
                continue
            stay = best[i] + (top if i == m + 1 else max(p[t, 0], p[t, tok[i - 1]], p[t, 1] - 1.0))
            come = best[i - 1] + (top if i == m + 1 else p[t, tok[i - 1]])
            skip = best[i - 2] + p[t, tok[i - 1]] - 4.0 if 2 <= i <= m else -1e30
            v, k = stay, 0
            if come > v:
                v, k = come, 1
            if skip > v:
                v, k = skip, 2
            best[i] = v
            back[t, i - lo] = k
        for i in range(max(0, lo - 60), lo):
            best[i] = -1e30
    at = np.full(m, -1, np.int64)
    i = m + 1 if best[m + 1] > best[m] else m
    score = best[i]
    for t in range(n - 1, -1, -1):
        if i == 0:
            break
        k = back[t, i - base[t]]
        if k and i <= m:
            at[i - 1] = t
        i -= k
    return at, score


def main(slug, voice, folder):
    beat = json.loads((ROOT / "books" / slug / "layers" / "greek-beat.json").read_text(encoding="utf-8"))
    where = json.loads((ROOT / "tools" / slug / "greek-lines.json").read_text(encoding="utf-8"))
    path = ROOT / "tools" / slug / "voices" / voice
    v = json.loads(path.read_text(encoding="utf-8"))
    books = {}
    for it in beat["items"]:
        if it["at"] in where:
            b, a, _ = where[it["at"]]
            n = int(re.match(r"\d+", str(a))[0])
            books.setdefault(int(b), []).extend((str(n + i), spell(t)) for i, t in enumerate(it["text"].split("\n")))
    for b, x in v["books"].items():
        files = [Path(folder) / (re.search(r"odyssey(\d+_\d+)", u.split("/")[-1])[1] + ".npy") for u in x["files"]]
        if not all(f.exists() for f in files):
            print(f"Book {b}: no scores yet")
            continue
        p = [np.load(f).astype(np.float32) for f in files]
        ends = np.cumsum([len(q) for q in p]) / 50
        p = np.concatenate(p)
        lines = books[int(b)]
        text = "|".join(s for _, s in lines)
        at, score = lay(p, np.array([LETTERS.index(c) for c in text]), 3000, .35)
        t, k, out = 0, 0, []
        for label, s in lines:
            f = at[k:k + len(s)]
            f = f[f >= 0]
            t = max(t, f[0] / 50 if len(f) else t)
            i = int(np.searchsorted(ends, t, side="right"))
            i = min(i, len(ends) - 1)
            out.append([label, i, round(max(0, t - (ends[i - 1] if i else 0) - .1), 2)])
            k += len(s) + 1
        if out[0][1] == out[1][1]:                    # the first letters can catch on the end of the introduction
            line = float(np.median(np.diff([o[2] for o in out if o[1] == out[0][1]])))
            out[0][2] = round(max(out[0][2], out[1][2] - 1.25 * line), 2)
        x["t"], x["len"] = out, [round(float(e), 1) for e in np.diff([0, *ends])]
        s = np.array([o[2] + (ends[o[1] - 1] if o[1] else 0) for o in out])
        d = np.diff(s)
        print(f"Book {b}: {len(lines)} lines, first at {s[0]:.1f} s, last at {s[-1]:.0f} of {ends[-1]:.0f} s, a line takes {np.median(d):.1f} s "
              f"({np.percentile(d, 1):.1f} to {np.percentile(d, 99):.1f}), fit {score / len(p):.2f}")
    path.write_text(json.dumps(v, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
