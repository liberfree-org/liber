#!/usr/bin/env python3
"""Build and check the Liber extensions library.

Usage: python3 tools/liber-extensions.py [books-folder]      (default: books)

Every extension is one folder, books/extensions/<id>/, holding extension.json:

  {
    "liber-extension": "0.1",
    "id": "<id>",                         same as the folder name: a-z, 0-9 and hyphens
    "title": "...", "description": "one line", "by": "who made it",
    "ai": true | false,                   true if any of it was written by an AI
    "licence": "CC-BY-4.0" | "CC0-1.0" | "public-domain",
    "book": "<the book's id from its book.json>",  "bookFolder": "<folder under books/>",
    "kind": "notes" | "translation",
    "notes": [[chapter, "phrase from the paragraph", "your note"], ...]          (kind notes)
    "lang": "es", "badge": "Español",                                             (kind translation)
    "translation": [[chapter, "phrase from the paragraph" or null, "text"], ...]  (null = chapter title)
  }

This tool finds each phrase in the book (so contributors never type paragraph IDs),
writes books/extensions/<id>/layer.json, and rebuilds books/extensions/index.json (read
by the reader's "Find extensions") and books/extensions/index.html (for people).
It fails loudly on anything wrong, so GitHub can check a pull request before review.

Extensions are data, never code. MIT licence.
"""
import html
import importlib.util
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("layers", HERE / "liber-layers.py")
layers = importlib.util.module_from_spec(spec)
spec.loader.exec_module(layers)

KINDS = {"notes", "translation"}
LICENCES = {"CC-BY-4.0", "CC0-1.0", "public-domain"}
REQUIRED = ("id", "title", "description", "by", "ai", "licence", "book", "bookFolder", "kind")


def fail(where, msg):
    raise SystemExit(f"{where}: {msg}")


def build(books, folder):
    src = json.loads((folder / "extension.json").read_text(encoding="utf-8"))
    where = f"extensions/{folder.name}"
    for k in REQUIRED:
        if k not in src:
            fail(where, f"missing \"{k}\"")
    if src["id"] != folder.name or not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", src["id"]):
        fail(where, "\"id\" must match the folder name and use only a-z, 0-9 and hyphens")
    if src["kind"] not in KINDS:
        fail(where, f"\"kind\" must be one of {sorted(KINDS)}")
    if src["licence"] not in LICENCES:
        fail(where, f"\"licence\" must be one of {sorted(LICENCES)}")
    if len(src["description"]) > 200:
        fail(where, "\"description\" is one line: 200 characters at most")
    book = books / src["bookFolder"]
    manifest = json.loads((book / "book.json").read_text(encoding="utf-8"))
    if manifest.get("id") != src["book"]:
        fail(where, f"\"book\" is {src['book']!r} but {src['bookFolder']}/book.json has id {manifest.get('id')!r}")
    layers.CACHE.clear()
    items = []
    try:
        if src["kind"] == "notes":
            for ch, phrase, text in src["notes"]:
                at, quote = layers.find(book, ch, phrase)
                items.append({"at": at, "quote": quote, "text": text})
        else:
            for ch, phrase, text in src["translation"]:
                at = layers.find(book, ch, phrase, single_node=False)
                items.append({"at": at if isinstance(at, str) else at[0], "text": text})
    except SystemExit as e:
        fail(where, str(e))
    if not items:
        fail(where, "no items")
    layer = {"liber-layer": layers.LAYER_VERSION, "kind": src["kind"], "id": src["id"], "title": src["title"],
             "description": src["description"], "by": src["by"], "ai": src["ai"], "licence": src["licence"],
             "items": items}
    for k in ("lang", "badge"):
        if src.get(k):
            layer[k] = src[k]
    layers.write_json(folder / "layer.json", layer)
    entry = {k: src[k] for k in ("id", "title", "description", "by", "ai", "licence", "book", "kind")}
    entry.update({k: src[k] for k in ("lang", "badge") if src.get(k)})
    entry.update({"file": f"{src['id']}/layer.json", "items": len(items), "bookTitle": manifest["title"],
                  "bookFolder": src["bookFolder"],
                  "source": f"https://github.com/liberfree-org/liber/tree/main/books/extensions/{src['id']}"})
    return entry


def main(books="books"):
    books = Path(books)
    root = books / "extensions"
    entries = [build(books, f) for f in sorted(root.iterdir()) if (f / "extension.json").exists()]
    (root / "index.json").write_text(json.dumps({"liber-extensions": "0.1", "extensions": entries},
                                                ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    rows = "\n".join(
        f'<li><strong>{html.escape(e["title"])}</strong> <span class="kind">{html.escape(e["kind"])}</span>'
        f'<br><small>{html.escape(e["description"])}</small>'
        f'<br><small>For <a href="../{html.escape(e["bookFolder"])}/index.html"><cite>{html.escape(e["bookTitle"])}</cite></a>'
        f' · by {html.escape(e["by"])}{" · AI-written" if e["ai"] else ""} · {e["items"]} items'
        f' · <a href="{html.escape(e["source"])}">source</a></small></li>' for e in entries)
    (root / "index.html").write_text(f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Liber extensions</title>
<style>
  :root {{ color-scheme: light dark; }}
  body {{ margin: 0; font-family: "Iowan Old Style", Palatino, Georgia, serif; background: #fbf8f2; color: #1f1b16; line-height: 1.55; }}
  @media (prefers-color-scheme: dark) {{ body {{ background: #141210; color: #e8e1d6; }} a {{ color: #d99a84; }} }}
  main {{ max-width: 36rem; margin: 0 auto; padding: 2.5rem 1.25rem; }}
  a {{ color: #7a2e2a; }} ul {{ list-style: none; padding: 0; }} li {{ padding: 0.8rem 0; border-bottom: 1px solid #e2d9cb; }}
  small {{ font-family: system-ui, sans-serif; color: #6b6257; }} .kind {{ font: 0.75rem system-ui, sans-serif; color: #6b6257; }}
</style>
<script defer src="/_vercel/insights/script.js"></script>
</head>
<body>
<main>
  <p><a href="../index.html">‹ Liber books</a></p>
  <h1>Extensions</h1>
  <p>Layers made by readers and contributors: extra notes, reading guides, other languages. They sit on top of a book and never change it.
  In any book, open settings and tap <strong>Find extensions</strong> to add one.</p>
  <p><a href="https://github.com/liberfree-org/liber/blob/main/EXTENSIONS.md">Make your own extension ›</a></p>
  <ul>
{rows}
  </ul>
</main>
</body>
</html>
""", encoding="utf-8")
    print(f"{len(entries)} extensions -> {root / 'index.json'}")


if __name__ == "__main__":
    main(*sys.argv[1:])
