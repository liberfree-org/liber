#!/usr/bin/env python3
"""Take Peter Simple out of Project Gutenberg's 13148 (Peter Simple; and, The Three Cutters), for prepare.py.

Gutenberg has two texts. 21577 is cut by about 30,000 words; 13148 is the whole novel, so this edition uses it.
Usage: python3 catalog/paths/adventure/peter_simple.py <pg13148 html> <out html>. No word of the text is changed. MIT licence.
"""
import re
import sys
from pathlib import Path

text = Path(sys.argv[1]).read_text(encoding="utf-8")
text = text.replace("Tri_o_ junct_o_", "Trio juncto").replace("swith [sic]", "with").replace("partiqularly [sic]", "particularly").replace("differents [sic]", "different")

# Marryat's own three footnotes stay; the 1895 editor's go.
notes = [re.search(p, text, re.S)[1] for p in (r"FOOTNOTES:\s*\[1\] (This celebrated.*?)</p>", r"\[B\] (Widows' men.*?)</p>", r"\[Footnote 1: (This is fact.—AUTHOR.)\]")]
text = re.sub(r"<p[^>]*>(?:FOOTNOTES:\s*\[1\]|\[B\]|\[Footnote 1:)(?:(?!</p>).)*</p>", "", text, flags=re.S)
for n, (a, b) in enumerate((('"Cheeks [1]', '"Cheeks'), ("man.</i>[2]", "man.</i>"), ('gratitude."[1]', 'gratitude."')), 1):
    assert text.count(a) == 1, a
    text = text.replace(a, f'{b}<a class="fnanchor">[{n}]</a>')
head, text = text[:66000], text[66000:]
text = re.sub(r"(?<=[\w.,\"])\[1\]", "", text)
flat = lambda s: re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", s)).strip()
heads = list(re.finditer(r"<h2[^>]*>\s*Chapter ([IVXL]+)\s*</h2>", text))[:65]
SMALL = {"a", "an", "the", "of", "and", "to", "in", "on", "at", "for", "with", "by", "or", "from", "as", "but", "en", "de"}
ONES = "One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split()
TENS = "Twenty Thirty Forty Fifty Sixty".split()


def number(n):
    return ONES[n - 1] if n < 20 else TENS[n // 10 - 2] + (f"-{ONES[n % 10 - 1]}" if n % 10 else "")


FOREIGN = ("con strepito", "pari passu", "en attendant", "versus")


def title(s):
    s = re.sub(r"\s*—\s*", "—", s).replace("Sound The Captain", "Sound—The Captain")
    out = []
    for part in s.rstrip(".").split("—"):
        w = part.split(" ")
        out.append(" ".join(x if x.lower() in SMALL and i not in (0, len(w) - 1) and x == x.lower() else x[:1].upper() + x[1:] for i, x in enumerate(w)))
    s = "—".join(out)
    return re.sub(r"<i>(.*?)</i>", lambda m: m[0].lower() if m[1].lower() in FOREIGN else f"<i>{m[1][:1].upper() + m[1][1:]}</i>", s)


out = ["<html><body>"]
for i, h in enumerate(heads):
    end = heads[i + 1].start() if i + 1 < len(heads) else text.index("THE END.", h.end())
    body = re.split(r"<h4[^>]*>END OF VOL|<h3[^>]*>|<h5[^>]*>THE END", text[h.end():end])[0]
    out.append(f"<h3>Chapter {number(i + 1)}.</h3>")
    blocks = re.findall(r"<(p|h5)\b([^>]*)>(.*?)</\1>", body, re.S)
    for n, (tag, attrs, inner) in enumerate(blocks):
        if not flat(inner):
            continue
        lines = [x for x in (re.sub(r"\s+", " ", l).strip() for l in re.split(r"<br\s*/?>", inner)) if x]
        if n == 0:
            out.append(f"<h4>{title(' '.join(lines))}</h4>")
        elif len(lines) > 2 and max(len(flat(l)) for l in lines) < 56:
            out.append("<pre>\n" + "\n".join(lines) + "\n</pre>")
        else:
            out.append("<p>" + " ".join(lines).replace("— ", "—") + "</p>")
out.append("<h2>FOOTNOTES:</h2>")
out += [f'<div class="footnote"><span class="label">[{n}]</span> <p>{re.sub(chr(10), " ", x)}</p></div>' for n, x in enumerate(notes, 1)]
Path(sys.argv[2]).write_text("\n".join(out) + "\n</body></html>\n", encoding="utf-8")
print(len(heads), "chapters")
