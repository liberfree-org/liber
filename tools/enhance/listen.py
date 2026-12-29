#!/usr/bin/env python3
"""Does the recording say what the page says? Plays a few seconds of a book's recording at the times its
paragraphs are supposed to start, writes down what it hears, and compares that with the paragraph.

Usage: python3 tools/enhance/listen.py <slug> [--samples 8]

Samples are spread over the whole book. Each passes when the paragraph's opening words are heard within a
few seconds of its time. Exits 0 when all pass, 1 when any fails, 3 when it could not listen (no recording
to reach, or no faster-whisper: pip install faster-whisper). Needs ffmpeg. English recordings only.
Licence: MIT.
"""
import difflib
import importlib.util
import json
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
_s = importlib.util.spec_from_file_location("align", ROOT / "tools/audio/align.py")
align = importlib.util.module_from_spec(_s)
_s.loader.exec_module(align)

BEFORE, SECONDS, OPENING = 1.5, 16, 10   # start a breath early, listen this long, for this many opening words
LATE = 5.0                               # the opening may be heard this many seconds from its time


def place(chapter, t):
    """A time in a chapter -> (file, seconds into that file)."""
    parts = chapter.get("segments") or [{"src": chapter["src"], "from": 0, "to": None}]
    for s in parts:
        long = float("inf") if s["to"] is None else s["to"] - s["from"]
        if t < long or s is parts[-1]:
            return s["src"], s["from"] + t
        t -= long


def samples(book, audio, want):
    """Paragraphs of twelve words or more, spread evenly over the recorded chapters."""
    names = json.loads((ROOT / "tools" / book.name / "audio.json").read_text()).get("speaker_names", True) \
        if (ROOT / "tools" / book.name / "audio.json").exists() else True
    every = []
    for file, chapter in sorted(audio["chapters"].items()):
        words = dict(align.chapter_blocks(book / file, names))
        items = json.loads((book / chapter["file"]).read_text())["items"]
        for i, item in enumerate(items):
            after = items[i + 1] if i + 1 < len(items) else None
            item["next"] = after and (after["t"] - item["t"], words.get(after["at"], []))
            text = words.get(item["at"], [])
            if "-p" in item["at"] and len(text) >= 12:
                every.append((file, chapter, item, text))
    if len(every) <= want:
        return every
    return [every[int((i + 0.5) * len(every) / want)] for i in range(want)]


def fetch(row, folder):
    file, chapter, item, _ = row
    src, at = place(chapter, item["t"])
    start = max(0, at - BEFORE)
    out = Path(folder) / f"{item['at']}.pcm"
    for _try in range(3):
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{start:.2f}", "-t", str(SECONDS), "-i", src, "-ac", "1", "-ar", "16000", "-f", "s16le", str(out)],
                           capture_output=True, text=True, timeout=150)
        if r.returncode == 0 and out.exists() and out.stat().st_size > 16000:
            return out, at - start
    return None, (r.stderr.strip().splitlines() or ["no sound came back"])[-1]


def match(text, heard, due):
    """How much of a paragraph's opening is heard, and how many seconds from its time."""
    opening = text[:OPENING]
    blocks = [b for b in difflib.SequenceMatcher(None, opening, [w for w, _ in heard], autojunk=False).get_matching_blocks() if b.size]
    share = sum(b.size for b in blocks) / max(1, len(opening))
    return share, heard[blocks[0].b][1] - due - blocks[0].a * 0.35 if blocks else None    # words missed before the first match


def main():
    args = sys.argv[1:]
    want = 8
    if "--samples" in args:
        i = args.index("--samples")
        want = int(args[i + 1])
        del args[i:i + 2]
    if len(args) != 1:
        sys.exit(__doc__)
    book = ROOT / "books" / args[0]
    audio = json.loads((book / "layers/audio.json").read_text())
    try:
        import numpy as np
        from faster_whisper import WhisperModel
        model = WhisperModel("base.en", device="cpu", compute_type="int8")
    except Exception as e:                       # not installed, or the model could not be fetched
        print(f"could not listen: {str(e).splitlines()[0]}")
        return 3
    rows = samples(book, audio, want)
    bad = lost = 0
    with tempfile.TemporaryDirectory() as folder:
        with ThreadPoolExecutor(4) as pool:
            clips = list(pool.map(lambda r: fetch(r, folder), rows))
        for (file, _, item, text), (clip, due) in zip(rows, clips):
            if clip is None:
                lost += 1
                print(f"??   {item['at']}: {due}")
                continue
            heard = [(w, x.start) for s in model.transcribe(np.fromfile(clip, dtype=np.int16).astype(np.float32) / 32768, language="en", word_timestamps=True, beam_size=1)[0]
                     for x in s.words or [] for w in align.tokens(x.word)]
            share, off = match(text, heard, due)
            good = share >= 0.5 and abs(off) <= LATE
            gap, following = item["next"] or (SECONDS, [])
            if not good and gap <= SECONDS / 2 and following:     # a summary line many readers leave out: is the next paragraph on time?
                s, o = match(following, heard, due + gap)
                if s >= 0.7 and abs(o) <= LATE / 2:
                    print(f"ok   {item['at']}: not read aloud, and the next paragraph is on time")
                    continue
            bad += not good
            where = "not heard" if off is None else f"{abs(off):.1f} s {'late' if off > 0 else 'early'}"
            print(f"{'ok  ' if good else 'FAIL'} {item['at']}: {share:.0%} of its opening heard, {where}")
            if not good:
                print(f"       page:  {' '.join(text[:OPENING])}\n       voice: {' '.join(w for w, _ in heard[:16])}")
    print(f"{len(rows) - bad - lost} of {len(rows)} places in the recording match the page")
    return 1 if bad else 3 if lost or not rows else 0


if __name__ == "__main__":
    sys.exit(main())
