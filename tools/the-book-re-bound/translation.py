#!/usr/bin/env python3
"""Pair layers/translation-es.json with the chapters' blocks, in order, and write
books/the-book-re-bound/layers/translation.json. Each chapter's list runs: title, then every
paragraph and heading in reading order. Fails if the counts differ. Licence: MIT."""
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
BOOK = HERE.parents[1] / "books" / "the-book-re-bound"
src = json.loads((HERE / "layers" / "translation-es.json").read_text(encoding="utf-8"))
items = []
for ch, texts in src["chapters"].items():
    html = (BOOK / f"ch-{int(ch):03d}.html").read_text(encoding="utf-8")
    ids = re.findall(r'<(?:h1|h2|p) id="([^"]+)"', html)
    if len(ids) != len(texts):
        raise SystemExit(f"chapter {ch}: {len(ids)} blocks, {len(texts)} translations")
    items += [{"at": i, "text": t} for i, t in zip(ids, texts)]
layer = {"liber-layer": "0.1", "kind": "translation", "id": "translation", "lang": src["lang"], "badge": src["badge"],
         "title": src["title"], "description": src.get("description", ""), "by": src["by"], "ai": True, "licence": "CC-BY-4.0", "note": src["note"], "items": items}
(BOOK / "layers" / "translation.json").write_text(json.dumps(layer, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print("translation:", len(items))
