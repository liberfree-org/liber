#!/usr/bin/env python3
"""Build a Liber audio layer: when each paragraph starts in a recording.

Usage: python3 tools/liber-audio-align.py <book-folder> <recording.json> <words-dir>

<words-dir> holds ch-001.json ... from tools/audio/transcribe.py (one per chapter).
When the recording's sections don't match the book's files one to one (part title pages,
notes), recording.json gives "map": {"ch-002.html": "01", ...} and the words files are named
by section (01.json ...). Chapters missing from the map get no audio.
Writes <book>/layers/audio.json (the recording, one entry per chapter) and
<book>/layers/audio/ch-NNN.json ({"items": [{"at": id, "t": seconds}], "end": s}).
Method: the transcript's words are matched to the book's words in order (difflib);
a paragraph starts at its first matched word, backed off by the words before it.
Paragraphs with no match are placed between their neighbours by word count.
MIT licence. Python 3 standard library only.
"""
import difflib
import html
import json
import re
import sys
from pathlib import Path

BLOCK = re.compile(r'<(p|h1)\b[^>]*\bid="(c\d{3}-[^"]+)"[^>]*>(.*?)</\1>', re.S)
WORD_SECONDS = 0.33


def tokens(text):
    text = html.unescape(re.sub(r"<[^>]+>", " ", text)).lower()
    text = text.replace("’", "").replace("'", "").replace("⁠", "")
    text = re.sub(r"(?<=\w)-(?=\w)", "", text)          # to-morrow -> tomorrow
    return re.findall(r"[a-z0-9]+", text)


def align(chapter_html, words):
    blocks, book, starts = [], [], []
    for _, bid, inner in BLOCK.findall(chapter_html):
        starts.append(len(book))
        blocks.append(bid)
        book += tokens(inner)
    asr, times = [], []
    for w, s, _e in words:
        for t in tokens(w):
            asr.append(t)
            times.append(s)
    sm = difflib.SequenceMatcher(None, book, asr, autojunk=False)
    hit = {}
    for a, b, n in sm.get_matching_blocks():
        for k in range(n):
            hit[a + k] = times[b + k]
    starts.append(len(book))
    out = []
    for i, bid in enumerate(blocks):
        s, e = starts[i], starts[i + 1]
        t = None
        for k in range(s, min(e, s + 12)):
            if k in hit:
                t = hit[k] - (k - s) * WORD_SECONDS
                break
        out.append([bid, t, s])
    out[0][1] = 0.0 if out and out[0][0].endswith("-h") else out[0][1]
    # keep times in order, fill gaps by word count between known neighbours
    last = 0.0
    for row in out:
        if row[1] is not None and row[1] < last:
            row[1] = None
        if row[1] is not None:
            last = row[1]
    known = [i for i, r in enumerate(out) if r[1] is not None]
    end_t = max(hit.values()) if hit else 0.0
    for i, r in enumerate(out):
        if r[1] is not None:
            continue
        before = max([k for k in known if k < i], default=None)
        after = min([k for k in known if k > i], default=None)
        t0, w0 = (out[before][1], out[before][2]) if before is not None else (0.0, 0)
        t1, w1 = (out[after][1], out[after][2]) if after is not None else (end_t, len(book))
        r[1] = t0 + (t1 - t0) * ((r[2] - w0) / max(1, w1 - w0))
    matched = len(hit) / max(1, len(book))
    return [{"at": b, "t": round(max(0.0, t), 2)} for b, t, _ in out], round(end_t + 1.0, 2), matched


def main():
    book_dir, rec_path, words_dir = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    rec = json.loads(rec_path.read_text(encoding="utf-8"))
    manifest = json.loads((book_dir / "book.json").read_text(encoding="utf-8"))
    (book_dir / "layers" / "audio").mkdir(parents=True, exist_ok=True)
    chapters, report = {}, []
    cmap = rec.get("map")
    for n, ch in enumerate(manifest["chapters"], 1):
        if cmap is not None:
            if ch["file"] not in cmap:
                continue
            nn = cmap[ch["file"]]
            wf = words_dir / f"{nn}.json"
        else:
            nn = f"{n:02d}"
            wf = words_dir / ch["file"].replace(".html", ".json")
        if not wf.exists():
            report.append(f"{ch['file']}: no transcript")
            continue
        data = json.loads(wf.read_text(encoding="utf-8"))
        items, end, matched = align((book_dir / ch["file"]).read_text(encoding="utf-8"), data["words"])
        layer_file = "layers/audio/" + ch["file"].replace(".html", ".json")
        (book_dir / layer_file).write_text(json.dumps({"items": items, "end": end}, separators=(",", ":")) + "\n", encoding="utf-8")
        chapters[ch["file"]] = {"src": rec["src"].replace("{nn}", nn), "duration": data["duration"],
                                "file": layer_file, "matched": round(matched, 3)}
        report.append(f"{ch['file']}: {len(items)} blocks, {matched:.0%} of words matched, {data['duration']/60:.1f} min")
    layer = {"liber-layer": "0.1", "id": "audio", "kind": "recording", "reader": rec["reader"],
             "title": rec["recording"], "page": rec["page"], "archive": rec["archive"], "rights": rec["rights"],
             "aligned": "Timings found by matching a faster-whisper transcript to the text (tools/liber-audio-align.py).",
             "chapters": chapters}
    (book_dir / "layers" / "audio.json").write_text(json.dumps(layer, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("\n".join(report))


if __name__ == "__main__":
    main()
