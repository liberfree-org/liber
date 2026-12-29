#!/usr/bin/env python3
"""Lay out the two tables in Franklin's plan (the week's chart and the day's schedule) so that they read on a phone or e-ink screen.
The converter had dropped the schedule's row spans, and the shared stylesheet makes every row its own block, so spans would not work anyway:
each part of the day becomes one row, with its hours stacked beside its text, as Franklin drew it. Words and paragraph ids stay the same.
python3 tools/begin-again/franklin_tables.py books/<slug>/ch-NNN.html ..."""
import re, sys
from collections import Counter

CELL = r"<td>(.*?)</td>"
words = lambda h: Counter(re.sub(r"<[^>]+>", " ", h).split())


def schedule(t):
    parts = []
    for r in re.findall(r"<tr>(.*?)</tr>", t, re.S):
        c = [x.strip() for x in re.findall(CELL, r, re.S)]
        if len(c) == 3:
            parts.append([c[0], [c[1]], c[2]])
        else:
            assert len(c) == 1 and c[0].startswith("<time"), c
            parts[-1][1].append(c[0])
    assert [len(p[1]) for p in parts] == [3, 4, 2, 4, 4, 7]
    flat = lambda h: h.replace("<p id", '<p style="text-indent:0;margin:0" id')
    rows = "".join(f'  <tr style="flex-wrap:nowrap;gap:0 .8em">\n  <td style="flex:0 0 32%;min-width:0">{flat(a)}</td>\n'
                   f'  <td style="flex:0 0 1.4em;min-width:0;text-align:right">{"<br> ".join(h)}</td>\n'
                   f'  <td style="flex:1 1 0;min-width:0">{flat(b)}</td>\n</tr>\n' for a, h, b in parts)
    return re.sub(r"<tbody>.*</tbody>", lambda m: "<tbody>\n" + rows + "</tbody>", t, flags=re.S)


def chart(t):
    def row(m):
        if len(re.findall(r"<t[dh]>", m[0])) != 8:
            return m[0]
        return re.sub(r"<(t[dh])>", r'<\1 style="flex:1 1 0;min-width:0;text-align:center">', m[0])
    return re.sub(r"<tr>.*?</tr>", row, t, flags=re.S)


for path in sys.argv[1:]:
    s = open(path, encoding="utf-8").read()
    def one(m):
        t = m[0]
        return t if "style=" in t else schedule(t) if "05:00" in t else chart(t) if "Temperance" in t else t
    n = re.sub(r"<table.*?</table>", one, s, flags=re.S)
    assert words(n) == words(s) and re.findall(r' id="[^"]+"', n) == re.findall(r' id="[^"]+"', s)
    open(path, "w", encoding="utf-8").write(n)
    print(path, "changed" if n != s else "already done")
