#!/usr/bin/env python3
"""AI notes layer helper for the bulk pipeline.

Usage:
  python3 tools/bulk/notes_tool.py find  <book-folder> "<phrase>" [more phrases...]
      Print the paragraph ID, file and text of every paragraph containing the phrase
      (case-insensitive; curly quotes and dashes are matched loosely).
  python3 tools/bulk/notes_tool.py check <book-folder>
      Check layers/notes.json: every "at" is a real paragraph ID, every "quote" is an
      exact substring of that paragraph's text, notes are short, in reading order, and labelled AI.
  python3 tools/bulk/notes_tool.py install <book-folder> "<about line>"
      Add the notes layer to book.json (off by default, labelled AI).

Draft file (written by the note writer): layers/notes.json =
  {"items": [{"at": "c003-p0012", "quote": "exact words from the paragraph", "text": "the note"}]}
`install` fills in the standard header fields.
Licence: MIT. Python 3 standard library only.
"""
import json, re, sys
from html import unescape
from pathlib import Path

TAG = re.compile(r"<[^>]+>")
INLINE = re.compile(r"</?(?:i|em|b|strong|abbr|span|a|small|sup|sub|cite|q)\b[^>]*>")
BLOCK = re.compile(r'<(p|blockquote|li|td|h1)\b[^>]*\bid="(c\d{3}-[a-z0-9-]+)"[^>]*>(.*?)</\1>', re.S)
HEAD = {"liber-layer": "0.1", "kind": "notes", "id": "notes", "title": "Notes",
        "by": "Written by Claude (AI) for the Liber edition. Not yet reviewed by a person.",
        "ai": True, "licence": "CC-BY-4.0"}


def text(h):
    h = re.sub(r'<a [^>]*class="[^"]*noteref[^"]*"[^>]*>.*?</a>', "", h)
    return re.sub(r"\s+", " ", unescape(TAG.sub(" ", INLINE.sub("", h)))).replace("﻿", "").strip()


def norm(s):
    return (s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
            .replace("—", "-").replace("–", "-").replace("⁠", "").replace("﻿", "").lower())


def paragraphs(book):
    book = Path(book)
    m = json.loads((book / "book.json").read_text(encoding="utf-8"))
    order, paras = [], {}
    for c in m["chapters"]:
        if c.get("kind") == "notes":
            continue
        html = (book / c["file"]).read_text(encoding="utf-8")
        for _, pid, inner in BLOCK.findall(html):
            if pid not in paras:
                paras[pid] = (c["file"], text(inner))
                order.append(pid)
    return m, order, paras


def find(book, phrases):
    _, order, paras = paragraphs(book)
    for ph in phrases:
        n = 0
        for pid in order:
            f, t = paras[pid]
            if norm(ph) in norm(t):
                print(f"{pid}  {f}  {t[:400]}")
                n += 1
                if n >= 12:
                    print("  (more matches: use a longer phrase)")
                    break
        if not n:
            print(f"no match: {ph!r}")


def check(book):
    book = Path(book)
    _, order, paras = paragraphs(book)
    pos = {p: i for i, p in enumerate(order)}
    d = json.loads((book / "layers" / "notes.json").read_text(encoding="utf-8"))
    errs, last = [], -1
    for i, it in enumerate(d.get("items", [])):
        at, q, t = it.get("at"), it.get("quote", ""), it.get("text", "")
        if at not in paras:
            errs.append(f"#{i}: no paragraph {at}"); continue
        if q and q not in paras[at][1]:
            errs.append(f"#{i} {at}: quote not found exactly: {q!r}")
        if not t or len(t) > 600:
            errs.append(f"#{i} {at}: note empty or over 600 characters")
        if pos[at] < last:
            errs.append(f"#{i} {at}: out of reading order")
        last = pos[at]
    if d.get("ai") is not True or "AI" not in d.get("by", ""):
        errs.append("layer is not labelled as AI-written")
    n = len(d.get("items", []))
    print(("FAIL" if errs else "PASS") + f" {book.name}: {n} notes", *errs, sep="\n  ")
    return 1 if errs else 0


def install(book, about):
    book = Path(book)
    p = book / "layers" / "notes.json"
    d = json.loads(p.read_text(encoding="utf-8"))
    d = {**HEAD, "description": about, **{k: v for k, v in d.items() if k not in HEAD and k != "description"}}
    d["items"] = d.pop("items")
    p.write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    mp = book / "book.json"
    m = json.loads(mp.read_text(encoding="utf-8"))
    layers = [l for l in m.get("layers", []) if l.get("id") != "notes"]
    layers.append({"id": "notes", "file": "layers/notes.json", "title": "Notes", "about": about, "ai": True, "on": False})
    m["layers"] = layers
    mp.write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"installed notes layer in {mp}")


if __name__ == "__main__":
    cmd, book, *rest = sys.argv[1:]
    if cmd == "find":
        find(book, rest)
    elif cmd == "check":
        sys.exit(check(book))
    elif cmd == "install":
        install(book, rest[0])
