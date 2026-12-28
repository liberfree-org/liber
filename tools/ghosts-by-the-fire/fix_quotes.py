#!/usr/bin/env python3
"""Quotation-mark fixes for Ghosts by the Christmas Fire (run after build.py; safe to rerun).

1. ch-002 (Dickens, "The Goblins Who Stole a Sexton"): in Pickwick the tale is told aloud by
   Mr. Wardle, so every paragraph opens with a frame quote and the dialogue nests in single
   quotes. The anthology prints the tale without Wardle's lead-in, which left 62 frame quotes
   nobody speaks (and the converter had turned SE's hair space between the two marks into a
   normal space, so a lone mark could wrap to the end of a line). Drop the frame quotes and
   promote the dialogue to double quotes.
2. ch-006 (Gaskell): the Gutenberg edition prints dialogue in single quotes; every other story
   uses double quotes. Promote to double quotes for one house style.
3. ch-008 (Edwards): Gutenberg's straight quote after an em dash was curled the wrong way.
"""
import re, sys
from pathlib import Path

BOOK = Path(__file__).resolve().parents[2] / "books" / "ghosts-by-the-fire"
TAG = re.compile(r"(<[^>]+>)")
PARA = re.compile(r'(<p id="(c\d{3}-p\d{4})"[^>]*>)(.*?)(</p>)', re.S)


def promote(text, pid, report):
    """Single quotes become double, inner doubles become single. Works on text outside tags."""
    parts = TAG.split(text)
    chars = []  # (part index, char index) of every text char, to look across tags
    for i, p in enumerate(parts):
        if not p.startswith("<"):
            chars += [(i, j) for j in range(len(p))]
    flat = "".join(parts[i][j] for i, j in chars)
    out = list(flat)
    depth = 0
    for k, ch in enumerate(flat):
        prev = flat[k - 1] if k else " "
        nxt = flat[k + 1] if k + 1 < len(flat) else " "
        if ch == "‘":
            out[k] = "“"; depth += 1
        elif ch == "’":
            if nxt.isalpha():
                continue  # apostrophe inside or before a word (don’t, ’em)
            if depth == 0:
                continue  # plural possessive or elision (ghosts’, singin’)
            if prev.isalpha():
                report.append(f"{pid}: closing quote after a letter, check: …{flat[max(0,k-30):k+20]}…")
            out[k] = "”"; depth -= 1
        elif ch == "“":
            out[k] = "‘"
        elif ch == "”":
            out[k] = "’"
    res = [list(p) if not p.startswith("<") else p for p in parts]
    for (i, j), c in zip(chars, out):
        res[i][j] = c
    return "".join(p if isinstance(p, str) else "".join(p) for p in res)


def fix_goblins(html, report):
    def one(m):
        open_, pid, body, close = m.groups()
        if not body.startswith("“"):
            return m.group(0)
        body = re.sub(r"^“[\s\u200a\u2060]*", "", body)
        body = re.sub(r"”$", "", body)  # the frame quote that closes the tale
        return open_ + promote(body, pid, report) + close
    return PARA.sub(one, html)


def fix_old_nurse(html, report):
    return PARA.sub(lambda m: m.group(1) + promote(m.group(3), m.group(2), report) + m.group(4), html)


def main():
    report = []
    f = BOOK / "ch-002.html"; h = f.read_text(encoding="utf-8")
    if "<p id=\"c002-p0001\">“" in h:
        f.write_text(fix_goblins(h, report), encoding="utf-8")
    f = BOOK / "ch-006.html"; h = f.read_text(encoding="utf-8")
    if "‘" in h:
        f.write_text(fix_old_nurse(h, report), encoding="utf-8")
    f = BOOK / "ch-008.html"; h = f.read_text(encoding="utf-8")
    f.write_text(h.replace("whisper—”<i>because", "whisper—“<i>because"), encoding="utf-8")
    print("\n".join(report) or "no doubtful closing quotes")


if __name__ == "__main__":
    main()
