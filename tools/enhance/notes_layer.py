#!/usr/bin/env python3
"""One more notes layer for a book: a closer look at key moments, what changed between editions, the book it was built on.

Usage: python3 tools/enhance/notes_layer.py <slug> <id>

Source: tools/<slug>/<id>.json, in the shape of notes.json plus the line readers see in Settings:
    {"title": "Analysis", "about": "...", "by": "...", "ai": true, "licence": "CC-BY-4.0",
     "notes": [[chapter number, "phrase from one paragraph", "what the note says"], ...]}
Writes books/<slug>/layers/<id>.json and puts the layer in book.json, after the notes. Each phrase has to be in
its chapter exactly once: this fails and names the ones that aren't. Run it before tools/queue/upgrade.py finish.
Licence: MIT.
"""
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
_s = importlib.util.spec_from_file_location("layers", ROOT / "tools/liber-layers.py")
layers = importlib.util.module_from_spec(_s)
_s.loader.exec_module(layers)


def main(slug, lid):
    book = ROOT / "books" / slug
    src = json.loads((ROOT / "tools" / slug / f"{lid}.json").read_text(encoding="utf-8"))
    items, bad = [], []
    for n, phrase, text in src["notes"]:
        hits = [pid for pid, _, parts in layers.load_chapter(book, n) for part in parts for _ in range(part.count(phrase))]
        if len(hits) == 1:
            items.append({"at": hits[0], "quote": phrase, "text": text})
        else:
            bad.append(f"chapter {n}: {phrase!r} is there {len(hits)} times")
    if bad:
        sys.exit("\n".join(bad))
    items.sort(key=lambda i: i["at"])
    head = {k: src[k] for k in ("title", "by", "ai", "licence")}
    out = {"liber-layer": "0.1", "kind": "notes", "id": lid, **head, "description": src["about"], "items": items}
    (book / "layers" / f"{lid}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    man = json.loads((book / "book.json").read_text(encoding="utf-8"))
    entry = {"id": lid, "file": f"layers/{lid}.json", "title": src["title"], "kind": "notes", "about": src["about"], "ai": src["ai"], "on": False}
    at = next((i for i, l in enumerate(man["layers"]) if l["id"] == lid), None)
    if at is None:
        after = max((i for i, l in enumerate(man["layers"]) if l["id"] == "notes" or l.get("kind") == "notes"), default=-1)
        man["layers"].insert(after + 1, entry)
    else:
        man["layers"][at] = entry
    (book / "book.json").write_text(json.dumps(man, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{slug}: {src['title']}, {len(items)} notes")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
