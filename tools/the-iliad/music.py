#!/usr/bin/env python3
"""The Song of Seikilos on a plucked string, and this book's Music layer.

    python3 tools/the-iliad/music.py

The tune is cut in Greek letter notation on a gravestone of the 1st or 2nd century AD from Tralles, now in the
National Museum of Denmark. It is the oldest song that survives whole. Pitches and lengths follow the usual modern
reading of the stone (two sharps, 6/8). The sound is made here from nothing: a plucked string worked out with the
Karplus-Strong method, so there are no samples and no other rights. Writes books/the-iliad/music/seikilos.mp3 and
layers/music.json; run it again after any change, because the file's address changes with its contents.
"""
import hashlib
import json
import re
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
BOOK = ROOT / "books" / "the-iliad"
SR = 44100
EIGHTH = 0.37
N = {"e": 52, "f#": 54, "g": 55, "a": 57, "b": 59, "c#": 61, "d": 62, "E": 64}   # low e to high E, as MIDI
TUNE = """a:1 E:2 E:3 | c#:1 d:1 E:1 d:3 |
          c#:2 d:1 E:1 d:1 c#:1 | b:1 a:2 b:1 g:2 |
          a:1 c#:1 E:1 d:1 c#:1 d:1 | c#:1 a:2 b:1 g:2 |
          a:1 c#:1 b:1 d:1 E:1 c#:1 | a:1 a:2 a:1 f#:1 e:1"""
AT, QUOTE = "c009-p0014", "playing on a lyre"


def pluck(midi, seconds, rng):
    """A gut string: noise going round a delay line that loses its highs on every trip."""
    f = 440 * 2 ** ((midi - 69) / 12)
    period = SR / f - 0.5
    n = int(period)
    frac = period - n
    line = rng.uniform(-1, 1, n)
    line = np.convolve(np.r_[line[-6:], line], np.ones(7) / 7, "valid")   # a soft finger, not a hard pick
    out = np.zeros(int(seconds * SR))
    buf, last, k = line - line.mean(), 0.0, 0
    loss = 0.5 ** (1 / (f * 1.1))                                        # about a second to fall by half
    for i in range(len(out)):
        x = buf[k]
        out[i] = x
        nxt = buf[(k + 1) % n]
        y = (1 - frac) * x + frac * last
        last = x
        buf[k] = loss * 0.5 * (y + nxt)
        k = (k + 1) % n
    return out / (np.abs(out).max() + 1e-9)


def main():
    bars = [[(p, int(d)) for p, d in re.findall(r"([a-gE]#?):(\d)", b)] for b in TUNE.split("|")]
    for i, b in enumerate(bars):
        assert sum(d for _, d in b) == 6, (i, b)
    rng, notes, t = np.random.default_rng(3), [], 0.6
    for turn in range(2):
        for i, b in enumerate(bars):
            pos = 0
            for p, d in b:
                slow = 1 + (0.25 * pos / 6 if turn and i == len(bars) - 1 else 0)
                notes.append((t, N[p], 1.0 if pos in (0, 3) else 0.8))
                if turn and pos == 0 and i % 2 == 0:
                    notes.append((t, N["a"] - 12, 0.5))       # the second time, a low string under each line
                t += d * EIGHTH * slow
                pos += d
        t += EIGHTH * 3
    mix = np.zeros(int((t + 3) * SR))
    made = {}
    for at, m, g in notes:
        if m not in made:
            made[m] = pluck(m, 3.0, rng)
        i = int((at + rng.normal(0, 0.006)) * SR)
        mix[i:i + len(made[m])] += made[m] * g * (1 + rng.normal(0, 0.05))
    room = rng.standard_normal(int(0.9 * SR)) * np.exp(-np.linspace(0, 8, int(0.9 * SR)))
    size = len(mix) + len(room)
    wet = np.fft.irfft(np.fft.rfft(mix, size) * np.fft.rfft(np.convolve(room, np.ones(8) / 8, "same"), size), size)[:len(mix)]
    mix += 0.18 * np.abs(mix).max() / np.abs(wet).max() * wet
    mix *= 0.85 / np.abs(mix).max()
    mix[-SR:] *= np.linspace(1, 0, SR)
    out = BOOK / "music" / "seikilos.mp3"
    out.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        sf.write(f"{tmp}/s.wav", mix, SR)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", f"{tmp}/s.wav", "-af", "loudnorm=I=-18:TP=-1.5", "-ar", "44100",
                        "-b:a", "128k", "-fflags", "+bitexact", str(out)], check=True)
    h = hashlib.sha256(out.read_bytes()).hexdigest()
    assert f'id="{AT}"' in (BOOK / "ch-009.html").read_text(encoding="utf-8")
    layer = {
        "liber-layer": "0.1", "id": "music", "kind": "music", "title": "Music",
        "by": "The Song of Seikilos, 1st or 2nd century AD (public domain), played by Claude (AI) for the Liber edition on a "
              "string made by computer. No recording of an instrument is used.",
        "description": "A ♪ where Achilles plays his lyre. Tap it to hear the oldest song that survives whole. It never plays by "
                       "itself, and the narration always comes first.",
        "ai": True, "licence": "CC0-1.0",
        "sources": {"seikilos": "The notes are cut in the stone above the words; National Museum of Denmark. "
                                "https://en.wikipedia.org/wiki/Seikilos_epitaph"},
        "tracks": {"seikilos": {
            "title": "The Song of Seikilos",
            "about": "No music from Homer’s day survives. This is the oldest whole song that does, from a Greek gravestone about 800 "
                     "years later. Its words suit Achilles: “As long as you live, shine; do not grieve at all. Life is short, and time asks for its due.”",
            "duration": round(len(mix) / SR), "src": f"https://media.bookstream.cloud/sha256/{h[:2]}/{h}.mp3"}},
        "items": [{"at": AT, "quote": QUOTE, "track": "seikilos"}]}
    (BOOK / "layers" / "music.json").write_text(json.dumps(layer, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(out, round(len(mix) / SR, 1), "s", h[:10])


if __name__ == "__main__":
    main()
