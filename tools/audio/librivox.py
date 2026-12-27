#!/usr/bin/env python3
"""Describe a LibriVox recording for a Liber book: who reads it and where each section's MP3 lives.

Usage: python3 tools/audio/librivox.py <slug> <librivox-id>[,<id>...] [reader credit] [--sections 3,4] [--add] [--list]
Several ids (comma-separated, in order) join a recording LibriVox split into volumes.
An anthology is read by several people from several recordings: write the first story's with
--sections (the LibriVox section numbers that hold it), then --add each next one, in book order.
The sections join one stream, each tagged with its recording ("rec"), and align.py credits each
chapter's own reader. --list prints a recording's sections and writes nothing.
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


def flag(args, name, value=False):
    if name not in args:
        return None
    i = args.index(name)
    out = args[i + 1] if value else True
    del args[i:i + (2 if value else 1)]
    return out


def credit_of(readers):
    if not readers:
        return "LibriVox volunteers"
    return readers[0] if len(readers) == 1 else ", ".join(readers[:-1]) + " and " + readers[-1] if len(readers) <= 3 else f"{len(readers)} LibriVox volunteers"


def main():
    args = sys.argv[1:]
    add, listing, pick = flag(args, "--add"), flag(args, "--list"), flag(args, "--sections", True)
    slug, ids = args[0], args[1].split(",")
    vols = [get(API.format(i))["books"][0] for i in ids]
    b = vols[0]
    b["sections"] = [s for v in vols for s in v["sections"]]
    if listing:
        for i, s in enumerate(b["sections"], 1):
            who = ", ".join(r["display_name"] for r in s.get("readers", []))
            print(f"{i:3d}  {s['title'].strip()}  ({who}, {int(s.get('playtime') or 0) // 60} min)")
        return
    keep = {int(x) for x in pick.split(",")} if pick else None
    if keep:
        b["sections"] = [s for i, s in enumerate(b["sections"], 1) if i in keep]
    readers = []
    for s in b["sections"]:
        for r in s.get("readers", []):
            if r["display_name"] not in readers:
                readers.append(r["display_name"])
    credit = args[2] if len(args) > 2 else credit_of(readers)
    out = Path("tools") / slug / "audio.json"
    old = json.loads(out.read_text(encoding="utf-8")) if add and out.exists() else None
    first = max((x["n"] for x in old["sections"]), default=0) + 1 if old else 1
    sections = []
    for i, s in enumerate(b["sections"], first):
        src = (s.get("listen_url") or "").replace("http://", "https://").replace("www.archive.org", "archive.org")
        sections.append({"n": i, "title": (s["title"] or f"Section {i}").strip(), "src": src, "duration": int(s.get("playtime") or 0)})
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
    if keep:
        rec["sections_used"] = sorted(keep)
    if old:   # one more recording for an anthology: join the streams, credit each reader
        if "recordings" not in old:
            first_rec = {k: v for k, v in old.items() if k not in ("sections", "prompt")}
            old = {"recordings": [first_rec], "prompt": old.get("prompt", ""),
                   "sections": [dict(x, rec=0) for x in old["sections"]]}
        k = len(old["recordings"])
        old["recordings"].append({k2: v for k2, v in rec.items() if k2 not in ("sections", "prompt")})
        old["sections"] += [dict(x, rec=k) for x in sections]
        all_readers = []
        for r in old["recordings"]:
            for n in r.get("readers") or [r["reader"]]:
                if n not in all_readers:
                    all_readers.append(n)
        rec = {"reader": credit_of(all_readers), "readers": all_readers, "recording": "Several LibriVox recordings",
               "page": old["recordings"][0]["page"], "archive": old["recordings"][0]["archive"], "rights": "public-domain",
               "prompt": old["prompt"], "recordings": old["recordings"], "sections": old["sections"]}
        sections = rec["sections"]
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(rec, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    hours = sum(s["duration"] for s in sections) / 3600
    print(f"{slug}: {credit}, {len(sections)} sections, {hours:.1f} h, missing src: {sum(1 for s in sections if not s['src'])}")


if __name__ == "__main__":
    main()
