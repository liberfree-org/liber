#!/usr/bin/env python3
"""Scan Greek dactylic hexameter: which syllables are long, which are short, where the feet break.

    from scan import scan, bold
    s = scan("μῆνιν ἄειδε θεὰ Πηληϊάδεω Ἀχιλῆος")
    s.pattern      "—⏑⏑|—⏑⏑|—⏑⏑|—⏑⏑|—⏑⏑|—×"   (this line has only five dactyls: see the real output)
    s.syllables    [(text, long?, foot number), ...]   joined, the texts give the line back exactly
    bold(s)        the line with its long syllables in **bold**, the one mark every Liber reader draws

    python3 tools/homer/scan.py "μῆνιν ἄειδε θεὰ Πηληϊάδεω Ἀχιλῆος"
    python3 tools/homer/scan.py --report lines.txt      how many lines scan, and at what cost

How it works: every syllable gets a price for being long and a price for being short, from the
spelling (η ω, diphthongs, two consonants after the vowel, the accent rules, a long vowel shortened
before another vowel, a lost digamma). The cheapest way to fill six feet wins. The vowels α ι υ do
not show their length, so learn() reads a whole poem first and remembers how each word behaves.
Written by Claude (AI) for the Liber edition; no scansion was copied from another site.

Licence: MIT (see LICENSE).
"""
import re
import sys
import unicodedata as U
from collections import defaultdict, namedtuple

VOW = set("αεηιουω")
DIPH = {"αι", "αυ", "ει", "ευ", "ηυ", "οι", "ου", "υι", "ωυ"}
GREEK = set("αβγδεζηθικλμνξοπρστυφχψω")      # an apostrophe is not a letter
DOUBLE = set("ζξψ")
MUTE, LIQUID = set("πβφτδθκγχ"), set("ρλμν")
GRAVE, ACUTE, CIRC, DIAER, SUBI, ROUGH, SMOOTH, MACR, BREV = "\u0300\u0301\u0342\u0308\u0345\u0314\u0313\u0304\u0306"
# Words that once began with w (digamma): the lost sound still counts as a consonant for the line before it.
DIGAMMA = re.compile(r"^(αναξ|ανακτ|ανασσ|αστυ|αστε|επος|επε[αϊ]|επεσσ|ειπ|εειπ|οικ|οιν|οἱ$|ιδ|ειδ|ισος|ισον|ιση|ισα|εργ|ιλι|εκαστ|εκηβολ|εκα|εσπερ|ετος|ιφι|ιρις|ιριν|ηδυ|ηδε[ιϊο]|ελπ|εοικ|ερυ|ετη|ιαχ|ηχ|αλις|ελικ|ειλ|εννυ|εσσ|ειμα|ειματ|εικοσι|εξ$|ος$|ον$|ην$|ου$|οις$|ᾧ|ᾗ|ἑ$|εθεν|ἑο)")
Syl = namedtuple("Syl", "text long foot")
Scan = namedtuple("Scan", "line syllables pattern cost")
Unit = namedtuple("Unit", "start end base marks word first last wend")  # a vowel or diphthong


def _letters(line):
    """[(char as printed, base letter lower, marks, index)]"""
    out = []
    for i, ch in enumerate(line):
        d = U.normalize("NFD", ch)
        out.append((ch, d[0].lower().replace("ς", "σ") if d else "", set(d[1:]), i))
    return out


def _plain(w):
    return "".join(c for c in U.normalize("NFD", w.lower()) if not U.combining(c)).replace("ς", "σ")


def _nuclei(line):
    L = _letters(line)
    words = [(m.start(), m.end()) for m in re.finditer(r"[^\s.,;·:!?()\[\]“”\"—–]+", line)]
    units = []
    for wi, (a, b) in enumerate(words):
        i, here = a, []
        while i < b:
            ch, base, marks, _ = L[i]
            if base in VOW:
                j = i + 1
                if j < b and base + L[j][1] in DIPH and DIAER not in L[j][2] \
                        and not (marks & {ACUTE, GRAVE, CIRC, SMOOTH, ROUGH}):
                    here.append([i, j + 1, base + L[j][1], marks | L[j][2]])
                    i = j + 1
                    continue
                here.append([i, i + 1, base, marks])
            i += 1
        for k, h in enumerate(here):
            units.append(Unit(h[0], h[1], h[2], frozenset(h[3]), wi, k == 0, k == len(here) - 1, b))
    return L, words, units


def _price(L, words, units, k, lex, line):
    """(price of long, price of short) for syllable k, and whether its end is closed."""
    u = units[k]
    nxt = units[k + 1] if k + 1 < len(units) else None
    stop = nxt.start if nxt else len(line)
    cons = [(L[i][1], i) for i in range(u.end, stop) if L[i][1] in GREEK]
    n = sum(2 if c in DOUBLE else 1 for c, _ in cons)
    wa, wb = words[u.word]
    crosses = nxt is not None and nxt.word != u.word
    by_nature = None                                  # True long, False short, None not shown
    if len(u.base) == 2 or u.base in "ηω" or CIRC in u.marks or SUBI in u.marks:
        by_nature = True
    elif u.base in "εο":
        by_nature = False
    long_, short = (0.0, 9.0) if by_nature else (9.0, 0.0) if by_nature is False else (0.6, 0.6)
    if by_nature is None:
        # The accent sometimes gives the length away.
        mine = [x for x in units if x.word == u.word]
        pos = len(mine) - 1 - mine.index(u)           # 0 = last syllable of the word
        if pos == 0 and len(mine) > 1:
            if CIRC in mine[-2].marks or (len(mine) > 2 and ACUTE in mine[-3].marks and not (crosses and False)):
                long_, short = 3.0, 0.0
        if pos == 1 and ACUTE in u.marks and mine[-1].base in ("ε", "ο", "α", "ι", "υ") and mine[-1].base in "εο":
            long_, short = 3.0, 0.0
        if lex is not None:
            key = (_plain(line[wa:wb]), u.start - wa)
            a, b = lex.get(key, (0, 0))
            if a + b:
                p = (a + .3) / (a + b + .6)
                long_, short = long_ + 1.6 * (1 - p), short + 1.6 * p
            else:                                     # fall back on the ending or the stem
                for kk in ((_plain(line[u.start:wb]), "end"), (_plain(line[wa:u.end]), "stem")):
                    a, b = lex.get(kk, (0, 0))
                    if a + b > 3:
                        p = (a + .5) / (a + b + 1)
                        long_, short = long_ + .8 * (1 - p), short + .8 * p
    if n >= 2:                                        # long by position
        first = cons[0][0], cons[1][0] if len(cons) > 1 else ""
        soft = len(cons) == 2 and first[0] in MUTE and first[1] in LIQUID and n == 2
        if soft:
            if by_nature is not True:
                starts_word = crosses and cons[0][1] >= words[units[k + 1].word][0]
                long_ = min(long_, .25)
                short = .7 if not starts_word else .45
        else:
            long_ = 0.0
            short = 9.0 if by_nature else 5.0
            if crosses and cons[0][1] >= words[nxt.word][0]:
                w = _plain(line[slice(*words[nxt.word])])
                if w.startswith(("σκαμ", "ζακ", "ζελ", "σκεπ")):   # Scamander, Zacynthus, Zeleia must follow a short
                    short = .3
    elif crosses:
        w = _plain(line[slice(*words[nxt.word])])
        dig = bool(DIGAMMA.match(w))
        if n == 0 and u.last:                         # hiatus: a long vowel usually shortens
            if by_nature:
                short = .15 if not dig else .5
                long_ = .5 if not dig else .15
            elif by_nature is False:
                long_ = 3.5
        elif n == 1:
            c, at = cons[0]
            if at >= words[nxt.word][0]:              # open end before one consonant
                if by_nature is not True:
                    long_ = min(long_, 1.3 if c in "ρλμνσδ" else 3.2)
            elif by_nature is not True:               # closed end before a vowel
                long_ = min(long_, 1.1 if dig else 2.2)
    elif n == 0 and nxt is not None and not crosses and by_nature:
        short = 2.6                                   # οἷος, υἱός, ἔμπαιος: short inside a word, now and then
        if u.base in ("οι", "υι", "ει", "αι"):
            short = 1.6
    if nxt is None:
        long_ = short = 0.0
    return long_, short


MERGE = {"εα": .9, "εω": .5, "εο": .8, "εη": 1.2, "εου": .6, "εῳ": .8, "ηο": 1.6, "εοι": .7, "εαι": .9, "εει": 1.2, "ια": 2.4, "ιη": 2.4,
         "υω": 2.6, "υο": 2.6, "ιω": 2.6, "ιου": 2.6, "υοι": 2.4, "ηω": 2.2, "ηι": 2.0, "οω": 2.6, "αο": 2.6, "ιαι": 2.6, "ιε": 2.6}


def scan(line, lex=None):
    line = U.normalize("NFC", line)
    L, words, units = _nuclei(line)
    N = len(units)
    if N < 11:
        return None
    price = [_price(L, words, units, k, lex, line) for k in range(N)]
    # Steps: one unit, or two vowels said as one long syllable (synizesis).
    def longs(k):
        yield k + 1, price[k][0]
        if k + 1 < N and units[k].end == units[k + 1].start:
            a, b = units[k], units[k + 1]
            if a.word == b.word:
                m = MERGE.get(a.base + b.base)
                if m is not None and DIAER not in b.marks:
                    yield k + 2, m + .6
        elif k + 1 < N and units[k].last and units[k + 1].first and not any(L[i][1] in GREEK for i in range(units[k].end, units[k + 1].start)):
            if units[k].base in ("η", "ω", "ει", "ου") :     # ἢ οὐ, μὴ ἄλλοι, ἐπεὶ οὐ said together
                yield k + 2, 1.6
    ends = {u_i + 1 for u_i, u in enumerate(units) if u.last}
    best = {}                                          # (foot, unit) -> (cost, path)
    layer = {0: (0.0, [])}
    for foot in range(1, 7):
        new = {}
        for k, (c, path) in layer.items():
            for k1, c1 in longs(k) if k < N else ():
                if foot == 6:
                    if k1 == N - 1:
                        opts = [(N, 0.0, [(k1, N)])]
                    elif k1 == N - 2:                  # the last two vowels said as one
                        m = MERGE.get(units[-2].base + units[-1].base)
                        opts = [(N, m + .6, [(k1, N)])] if m and units[-2].end == units[-1].start and units[-2].word == units[-1].word else []
                    else:
                        opts = []
                else:
                    opts = [(k2, c2 + (.9 if foot == 5 else 0), [(k1, k2)]) for k2, c2 in (longs(k1) if k1 < N else ())]
                    if k1 + 2 <= N:
                        opts.append((k1 + 2, price[k1][1] + price[k1 + 1][1], [(k1, k1 + 1), (k1 + 1, k1 + 2)]))
                for k2, c2, rest in opts:
                    extra = 0.0
                    if foot == 3:                      # the pause: after the 1st or 2nd syllable of foot 3
                        cut = {k1} | ({rest[0][1]} if len(rest) == 2 else set())
                        if not cut & ends:
                            extra += .7
                    if foot == 4 and len(rest) == 2 and rest[0][1] in ends:
                        extra += .35                   # Hermann's bridge
                    t = c + c1 + c2 + extra
                    if k2 not in new or t < new[k2][0]:
                        new[k2] = (t, path + [((k, k1), True, foot)] + [(r, len(rest) == 1 and foot < 6, foot) for r in rest])
        layer = new
    if N not in layer:
        return None
    cost, path = layer[N]
    # Cut the printed line at the syllable breaks: one consonant goes with the vowel after it, of two or more the first stays.
    cuts = [0]
    for (span, _, _), (span2, _, _) in zip(path, path[1:]):
        u, v = units[span[1] - 1], units[span2[0]]
        cons = [i for i in range(u.end, v.start) if L[i][1] in GREEK]
        if u.word != v.word:
            cut = words[v.word][0]                     # words stay whole
        elif len(cons) <= 1:
            cut = cons[0] if cons else v.start
        else:
            pair = L[cons[-2]][1] in MUTE and L[cons[-1]][1] in LIQUID
            cut = cons[-2] if pair and len(cons) > 2 else cons[-1] if not (pair and not path[len(cuts) - 1][1]) else cons[-2]
        cuts.append(cut)
    cuts.append(len(line))
    syl, pat, prev = [], "", 1
    for i, (span, long_, foot) in enumerate(path):
        last = i == len(path) - 1
        if foot != prev:
            pat += "|"
            prev = foot
        pat += "×" if last else "—" if long_ else "⏑"
        syl.append(Syl(line[cuts[i]:cuts[i + 1]], None if last else long_, foot))
    s = Scan(line, syl, pat, round(cost, 2))
    s_units = (units, words, path)
    scan.last = s_units
    return s


def learn(lines, rounds=2):
    """Read a whole poem and note, word by word, how its α ι υ behave where the line leaves no doubt."""
    lex = None
    for _ in range(rounds):
        got = defaultdict(lambda: [0, 0])
        for line in lines:
            s = scan(line, lex)
            if not s or s.cost > 2.5:
                continue
            units, words, path = scan.last
            for (a, b), long_, foot in path[:-1]:
                u = units[a]
                if b - a != 1 or u.base not in ("α", "ι", "υ") or CIRC in u.marks:
                    continue
                nxt = units[a + 1]
                n = sum(2 if U.normalize("NFD", c)[0].lower() in DOUBLE else 1 for c in s.line[u.end:nxt.start] if U.normalize("NFD", c)[0].lower() in GREEK)
                if n > 1:
                    continue                           # long by position tells us nothing
                wa, wb = words[u.word]
                w = s.line
                for key in ((_plain(w[wa:wb]), u.start - wa), (_plain(w[u.start:wb]), "end"), (_plain(w[wa:u.end]), "stem")):
                    got[key][0 if long_ else 1] += 1
        lex = {k: tuple(v) for k, v in got.items()}
    return lex


def bold(s):
    """Long syllables in **bold**. The free last syllable is left plain."""
    out = ""
    for t, long_, _ in s.syllables:
        body = t.rstrip()
        out += f"**{body}**{t[len(body):]}" if long_ and body else t
    return out.replace("****", "")


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--report":
        lines = [x.strip() for x in open(sys.argv[2], encoding="utf-8") if x.strip()]
        lex = learn(lines)
        res = [scan(x, lex) for x in lines]
        bad = [x for x, r in zip(lines, res) if r is None]
        print(len(lines), "lines;", len(bad), "do not scan;", sum(1 for r in res if r and r.cost > 3), "cost more than 3")
        print("\n".join(bad[:20]))
    elif len(sys.argv) == 2:
        s = scan(sys.argv[1])
        print(s.pattern, s.cost, bold(s), sep="\n") if s else print("does not scan")
    else:
        sys.exit(__doc__)
