#!/usr/bin/env python3
"""Switch on read-to-me for a book once tools/audio/align.py has written its audio layer.

Usage: python3 tools/audio/install.py <slug> [<slug> ...]
Adds the "audio" layer to books/<slug>/book.json and, in store/catalog.json, the "audio"
feature and a "Read to me" highlight crediting the reader (and the source, when not LibriVox). Safe to run twice.
MIT licence. Python 3 standard library only.
"""
import json
import sys
from pathlib import Path

CAT = Path("store/catalog.json")


def main():
    cat = json.loads(CAT.read_text(encoding="utf-8"))
    for slug in sys.argv[1:]:
        book = Path("books") / slug
        layer = json.loads((book / "layers" / "audio.json").read_text(encoding="utf-8"))
        reader, many = layer["reader"], len(layer.get("readers", [])) > 1 or len(layer.get("recordings", [])) > 1
        if reader.startswith("A full cast"):     # a play; mid-sentence here, on its own in the player
            reader = "a" + reader[1:]
        # Left out = LibriVox when the page or archive is LibriVox's, else none ("" = none, say the author reading)
        source = layer.get("source", "LibriVox" if "librivox" in (layer.get("page", "") + layer.get("archive", "")).lower() else "")
        if source.lower() != "librivox":
            many = True   # "Read by …" wording, no LibriVox
        about = (f"Read by {reader}, in step with the page." if many else
                 f"{reader}’s LibriVox recording, in step with the page.") + " Your device’s voice where there is none."
        mpath = book / "book.json"
        m = json.loads(mpath.read_text(encoding="utf-8"))
        m["layers"] = [l for l in m.get("layers", []) if l.get("id") != "audio"] + [
            {"id": "audio", "file": "layers/audio.json", "title": "Read to me", "about": about, "kind": "audio"}]
        mpath.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        for b in cat["books"]:
            if b["slug"] != slug:
                continue
            if "audio" not in b.get("features", []):
                b["features"] = b.get("features", []) + ["audio"]
            line = (f"Read to me: {reader}’s reading{' for ' + source if source else ''}, in step with the text"
                    if source.lower() != "librivox" else
                    f"Read to me: a LibriVox reading by {reader}, in step with the text" if many else
                    f"Read to me: {reader}’s LibriVox reading, in step with the text")
            hl = [h for h in b.get("highlights", []) if not h.startswith("Read to me")]
            hl.insert(min(2, len(hl)), line)
            b["highlights"] = hl
        print(slug, "->", reader)
    CAT.write_text(json.dumps(cat, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
