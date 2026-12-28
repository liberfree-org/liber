#!/usr/bin/env python3
"""Thirty-One Days, the reading plan in Begin Again: plan.json -> pages/reading-plan.html.

Usage: python3 tools/begin-again/plan.py     (from the repo root, after build.py; then run build.py again)

Each day is [chapter, first words of the reading or null for the chapter's start, what it is, something to try,
an extra chapter to read (optional)]. A day's reading runs to where the next one starts. Stops if the plan misses any
part of the book or a phrase isn't found once. MIT licence.
"""
import json
import re
from html import escape, unescape
from pathlib import Path

HERE = Path(__file__).resolve().parent
CONF = json.loads((HERE / "selections.json").read_text(encoding="utf-8"))
BOOK = HERE.parents[1] / "books" / CONF["slug"]
PLAN = json.loads((HERE / "plan.json").read_text(encoding="utf-8"))


def paragraphs(n):
    s = (BOOK / f"ch-{n:03d}.html").read_text(encoding="utf-8")
    s = s.split("<main>")[1].split("</main>")[0]
    marks = [(m.group(1), m.start()) for m in re.finditer(r'<(?:p|h1)[^>]* id="([^"]+)"', s)]
    ends = [b for _, b in marks[1:]] + [len(s)]
    return [(i, unescape(re.sub(r"<[^>]+>", "", s[a:b]))) for (i, a), b in zip(marks, ends)]


def main():
    flat = [(n, i, t) for n in range(1, sum(len(s["chapters"]) for s in CONF["selections"]) + 1) for i, t in paragraphs(n)]
    starts, extra = [], {}
    for k, day in enumerate(PLAN["days"]):
        ch, phrase = day[0], day[1]
        hits = [j for j, (n, i, t) in enumerate(flat) if n == ch and (i.endswith("-h") if phrase is None else phrase in t)]
        assert len(hits) == 1, (k + 1, phrase, len(hits))
        starts.append(hits[0])
        if len(day) > 4:
            extra[k] = day[4]
    assert starts == sorted(starts)
    out, total = [], 0
    for title, a, b in PLAN["parts"]:
        out.append(f"  <h2>{escape(title, quote=False)}</h2>")
        for d in range(a, b + 1):
            k = d - 1
            _, _, what, todo = PLAN["days"][k][:4]
            end = starts[k + 1] if k + 1 < len(starts) else len(flat)
            part = [x for x in flat[starts[k]:end] if x[0] not in extra.values() or x[0] == PLAN["days"][k][0]]
            if k in extra:
                part += [x for x in flat if x[0] == extra[k]]
            n = sum(len(t.split()) for _, _, t in part)
            total += n
            ch, pid, _ = flat[starts[k]]
            what = f'<a href="ch-{ch:03d}.html#{pid}">{escape(what, quote=False)}</a>'
            if k in extra:
                what += f' (<a href="ch-{extra[k]:03d}.html">the preface</a>)'
            out.append(f'  <p id="day-{d:02d}"><strong>Day {d}.</strong> {what}. <em>Try it:</em> {escape(todo, quote=False)}</p>')
    assert total == sum(len(t.split()) for _, _, t in flat), "the plan leaves something out"
    nav = '<a href="introduction.html" rel="prev">‹ Back</a><a href="index.html">Contents</a><a href="ch-001.html" rel="next">Next ›</a>'
    (HERE / "pages/reading-plan.html").write_text(f"""<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Thirty-One Days · {CONF['title']}</title>
<link rel="stylesheet" href="style.css">
<link rel="prev" href="introduction.html">
<link rel="next" href="ch-001.html">
<script src="liber.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Chapters">{nav}</nav>
<main>
<section class="chapter extra" id="plan">
  <h1 id="plan-h">Thirty-One Days</h1>
  <p class="ai-label"><strong>Written by Claude (AI) for the Sideways edition, and labeled as such. Not yet reviewed by a person.</strong></p>
  <p>The whole book in a month, a few pages at a time, with one small thing to try each day. Tap a reading to open it at the right line, and stop where the next day’s reading starts. If you miss a day, take Franklin’s advice: mark it, and carry on.</p>
{chr(10).join(out)}
</section>
</main>
<nav class="chapter-nav bottom" aria-label="Chapters">{nav}</nav>
</body>
</html>
""", encoding="utf-8")
    print(len(PLAN["days"]), "days,", total, "words")


if __name__ == "__main__":
    main()
