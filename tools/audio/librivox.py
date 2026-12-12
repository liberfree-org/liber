#!/usr/bin/env python3
"""Describe a LibriVox recording for a Liber book: who reads it and where each section's MP3 lives.

Usage: python3 tools/audio/librivox.py <slug> <librivox-id>[,<id>...] [reader credit]
Several ids (comma-separated, in order) join a recording LibriVox split into volumes.
Writes tools/<slug>/audio.json. LibriVox recordings are in the public domain; the reader
streams the 64 kb MP3s from archive.org, so no audio is committed. The "prompt" (names
from the book) helps the speech model spell them, and is only used to find timings.
MIT licence. Python 3 standard library only.
"""
import collections
import html
import json
import re
import sys
import urllib.request
from pathlib import Path

API = "https://librivox.org/api/feed/audiobooks/?id={}&format=json&extended=1"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "liber-audio-bot (+https://liberfree.org)"})
    return json.load(urllib.request.urlopen(req, timeout=120))


def names(book_dir, n=24):
    """Frequent capitalised words that are rarely lower-case: the book's people and places."""
    text = ""
    for f in sorted(book_dir.glob("ch-*.html")):
        text += html.unescape(re.sub(r"<[^>]+>", " ", f.read_text(encoding="utf-8")))
    caps = collections.Counter(re.findall(r"(?<=[a-z,;] )([A-Z][a-z]{2,})", text))
    lower = collections.Counter(w.capitalize() for w in re.findall(r"\b([a-z]{3,})\b", text))
    keep = [w for w, c in caps.most_common(200) if c >= 5 and lower[w] < c * 0.1]
    return ", ".join(keep[:n]) + "."


def main():
    slug, ids = sys.argv[1], sys.argv[2].split(",")
    vols = [get(API.format(i))["books"][0] for i in ids]
    b = vols[0]
    b["sections"] = [s for v in vols for s in v["sections"]]
    readers = []
    for s in b["sections"]:
        for r in s.get("readers", []):
            if r["display_name"] not in readers:
                readers.append(r["display_name"])
    credit = sys.argv[3] if len(sys.argv) > 3 else (readers[0] if len(readers) == 1 else f"{len(readers)} LibriVox volunteers")
    sections = []
    for i, s in enumerate(b["sections"], 1):
        src = (s.get("listen_url") or "").replace("http://", "https://").replace("www.archive.org", "archive.org")
        sections.append({"n": i, "title": s["title"].strip(), "src": src, "duration": int(s.get("playtime") or 0)})
    rec = {
        "reader": credit,
        "readers": readers,
        "recording": html.unescape(b["title"]).strip() + ", LibriVox",
        "page": b["url_librivox"].replace("http://", "https://"),
        **({"volumes": [v["url_librivox"].replace("http://", "https://") for v in vols]} if len(vols) > 1 else {}),
        "archive": (b.get("url_iarchive") or "").replace("http://", "https://").replace("www.archive.org", "archive.org"),
        "librivox_id": int(ids[0]) if len(ids) == 1 else [int(i) for i in ids],
        "rights": "public-domain",
        "text_source": b.get("url_text_source") or "",
        "prompt": names(Path("books") / slug),
        "sections": sections,
    }
    out = Path("tools") / slug / "audio.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(rec, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    hours = sum(s["duration"] for s in sections) / 3600
    print(f"{slug}: {credit}, {len(sections)} sections, {hours:.1f} h, missing src: {sum(1 for s in sections if not s['src'])}")


if __name__ == "__main__":
    main()
