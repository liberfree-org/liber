#!/usr/bin/env python3
"""Turn a Greek voice of a Homer book into a second recording for the reader's own "Read to me".

    python3 tools/homer/voice_layer.py <slug> <voice id>

Reads tools/<slug>/voices/<voice id>.json (see hear.py; it also needs "len", the seconds each file runs, one per
file, in each Book) and tools/<slug>/greek-lines.json. Writes layers/audio-<voice id>.json and
layers/audio-<voice id>/ch-NNN.json, in the same shape as layers/audio.json, and lists the voice in
layers/audio.json under "voices" [{"id", "label", "lang", "file"}]. A reader that doesn't know "voices" ignores it.

Licence: MIT (see LICENSE).
"""
import json
import re
import sys

from diagram import ROOT


def main(slug, vid):
    layers = ROOT / "books" / slug / "layers"
    own = ROOT / "tools" / slug / "voices" / f"{vid}.json"   # a second Odyssey uses the voices of the first
    voice = json.loads((own if own.exists() else ROOT / "tools" / "the-odyssey" / "voices" / f"{vid}.json").read_text(encoding="utf-8"))
    lines = json.loads((ROOT / "tools" / slug / "greek-lines.json").read_text(encoding="utf-8"))
    name = f"audio-{vid}"
    (layers / name).mkdir(exist_ok=True)
    chapters = {}
    for b, v in sorted(voice["books"].items(), key=lambda x: int(x[0])):
        starts = [sum(v["len"][:i]) for i in range(len(v["len"]))]
        times = [(int(re.match(r"\d+", str(line))[0]), starts[f] + s) for line, f, s in v["t"]]
        items = []
        for pid, (book, first, last) in lines.items():
            if str(book) != b:
                continue
            a, z = (int(re.match(r"\d+", str(x))[0]) for x in (first, last))
            inside = [t for n, t in times if a <= n <= z]
            if inside:
                items.append({"at": pid, "t": round(min(inside), 2)})
        items.sort(key=lambda x: x["at"])
        for one, two in zip(items, items[1:]):
            if two["t"] < one["t"]:
                print(f"Book {b}: {two['at']} starts before {one['at']}")
        ch = f"ch-{items[0]['at'][1:4]}"
        end = round(sum(v["len"]), 2)
        (layers / name / f"{ch}.json").write_text(json.dumps({"items": items, "end": end}, separators=(",", ":")) + "\n", encoding="utf-8")
        chapters[f"{ch}.html"] = {
            "src": v["files"][0],
            "segments": [{"src": u, "from": 0.0, "to": n} for u, n in zip(v["files"], v["len"])],
            "duration": end, "file": f"layers/{name}/{ch}.json"}
    out = {"liber-layer": "0.1", "id": name, "kind": "recording", "reader": voice["reader"], "lang": voice["lang"],
           "title": voice["label"], "page": voice["page"], "source": "", "licence": voice["licence"].replace("CC-BY-4.0", "CC BY 4.0"),
           "aligned": voice.get("timed", ""), "chapters": chapters}
    (layers / f"{name}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{slug}: {len(chapters)} chapters for {voice['label']}")
    main_p = layers / "audio.json"
    if not main_p.exists():
        print("No layers/audio.json, so the voice is listed nowhere: copy the first voice's file there to make it the main recording.")
        return
    d = json.loads(main_p.read_text(encoding="utf-8"))
    rest = [x for x in d.get("voices", []) if x["id"] != vid]
    d["voices"] = rest + [{"id": vid, "label": voice["label"], "lang": voice["lang"], "file": f"layers/{name}.json"}]
    main_p.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
