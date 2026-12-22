#!/usr/bin/env python3
"""Write this book's Music layer.

    python3 tools/a-connecticut-yankee/extras.py

The song is rendered by music.py into books/a-connecticut-yankee/music/. Run this again after any
new render, because the file's address changes with its contents.
"""
import hashlib
import json
import subprocess
from pathlib import Path

BOOK = Path("books/a-connecticut-yankee")
TRACK = "sweet-by-and-by"
STOPS = [("c019-p0002", "Sweet Bye and Bye")]


def main():
    f = BOOK / "music" / f"{TRACK}.mp3"
    h = hashlib.sha256(f.read_bytes()).hexdigest()
    seconds = round(float(subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)],
        capture_output=True, text=True, check=True).stdout))
    page = (BOOK / "ch-019.html").read_text(encoding="utf-8")
    for at, _ in STOPS:
        assert f'id="{at}"' in page, at
    d = {"liber-layer": "0.1", "id": "music", "kind": "music", "title": "Music",
         "by": "“The Sweet By and By,” words by S. Fillmore Bennett and music by Joseph P. Webster, 1868 (public domain), "
               "read from an 1885 printing and played by Claude (AI) for Sideways on sampled violin and piano. "
               "Samples: VSCO 2 Community Edition, Versilian Studios (CC0).",
         "description": "A ♪ where Morgan le Fay’s band strikes up “In the Sweet Bye and Bye.” Tap it to hear the tune; "
                        "it never plays by itself, and the narration always comes first.",
         "ai": True, "licence": "CC0-1.0",
         "sources": {TRACK: "Gift edition of 1885; scan: https://archive.org/details/sweetbyandby00bennrich"},
         "tracks": {TRACK: {"title": "The Sweet By and By",
                            "about": "the hymn the queen’s band plays; words by S. Fillmore Bennett, music by Joseph P. Webster, 1868",
                            "duration": seconds,
                            "src": f"https://media.bookstream.cloud/sha256/{h[:2]}/{h}.mp3"}},
         "items": [{"at": at, "quote": quote, "track": TRACK} for at, quote in STOPS]}
    (BOOK / "layers" / "music.json").write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


main()
