#!/usr/bin/env python3
"""Pair each layers/translation-<lang>.json with the chapters' blocks, in order, and write the book's
translation layers: Spanish (the first one) as layers/translation.json, the others as
layers/translation-<lang>.json. Each chapter's list runs: title, then every paragraph and heading in
reading order. Fails if the counts differ.

Texts are plain, with two marks the reader understands: **bold** and [a link](href). "captions" maps a
picture's file name (in images/plates/) to its caption in that language; "tryLabel" is the word for the
"Try it" boxes. Licence: MIT."""
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
BOOK = HERE.parents[1] / "books" / "the-book-re-bound"
IDS = {}
for src_file in sorted((HERE / "layers").glob("translation-*.json")):
    src = json.loads(src_file.read_text(encoding="utf-8"))
    lang = src["lang"]
    items = []
    for ch, texts in src["chapters"].items():
        if ch not in IDS:
            html = (BOOK / f"ch-{int(ch):03d}.html").read_text(encoding="utf-8")
            IDS[ch] = re.findall(r'<(?:h1|h2|p) id="([^"]+)"', html)
        ids = IDS[ch]
        if len(ids) != len(texts):
            raise SystemExit(f"{lang} chapter {ch}: {len(ids)} blocks, {len(texts)} translations")
        items += [{"at": i, "text": t} for i, t in zip(ids, texts)]
    lid = "translation" if lang == "es" else "translation-" + lang
    layer = {"liber-layer": "0.1", "kind": "translation", "id": lid, "lang": lang, "badge": src["badge"],
             "title": src["title"], "description": src.get("description", ""), "by": src["by"], "ai": True,
             "licence": "CC-BY-4.0", "note": src["note"]}
    if src.get("tryLabel"):
        layer["tryLabel"] = src["tryLabel"]
    if src.get("captions"):
        layer["captions"] = {"images/plates/" + k: v for k, v in src["captions"].items()}
    layer["items"] = items
    (BOOK / "layers" / (lid + ".json")).write_text(json.dumps(layer, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(lid + ":", len(items), "blocks,", len(src.get("captions", {})), "captions")
