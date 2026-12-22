#!/usr/bin/env python3
"""Time the LibriVox Middle English reading against Skeat's text, word by word.

A speech-to-text transcript garbles Middle English, so this never asks for one. It scores each 20 ms
of sound against the letters of the alphabet (wav2vec2 base 960h, MIT licence), then finds the best
path through the book's own words (CTC forced alignment, in a band that moves with the reading).

Usage (from the repo root; needs ffmpeg, numpy, torch, torchaudio):
  python3 tools/the-canterbury-tales/audio_align.py listen <mp3-dir> <work-dir>   NNN.mp3 -> em-NNN.npy
  python3 tools/the-canterbury-tales/audio_align.py match <work-dir>              em-NNN.npy -> s-NNN.json
  python3 tools/audio/align.py the-canterbury-tales <work-dir>                    -> the audio layer
  python3 tools/the-canterbury-tales/audio_align.py credit                        says how it was timed
  python3 tools/audio/install.py the-canterbury-tales
"listen" is slow (about 15 minutes of reading a minute on four cores). It skips files already done,
and two copies can share the work.
MIT licence.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SLUG = "the-canterbury-tales"
BOOK = ROOT / "books" / SLUG
SECTIONS = 47
LETTERS = {c: i for i, c in enumerate("-|ETAONIHSRDLUMWCFGYPBVK'XJQZ")}   # the model's own order
FRAME = 0.02
BAND = 6000    # states kept in view: about 3,000 letters, or four minutes of reading
OTHER = -3.5   # score a frame for speech that isn't in the book, such as the LibriVox announcement


def listen(mp3s, work):
    import torch
    import torchaudio
    torch.set_num_threads(2)
    model = torchaudio.pipelines.WAV2VEC2_ASR_BASE_960H.get_model().eval()
    rate, window, context = 16000, 30 * 16000, 2 * 16000
    for n in range(1, SECTIONS + 1):
        out, lock = work / f"em-{n:03d}.npy", work / f"em-{n:03d}.lock"
        if out.exists():
            continue
        try:
            os.close(os.open(lock, os.O_CREAT | os.O_EXCL))
        except FileExistsError:
            continue
        pcm = subprocess.run(["ffmpeg", "-v", "error", "-i", str(mp3s / f"{n:03d}.mp3"), "-ar", str(rate),
                              "-ac", "1", "-f", "s16le", "-"], capture_output=True, check=True).stdout
        x = torch.from_numpy(np.frombuffer(pcm, np.int16).astype(np.float32) / 32768)
        rows = []
        with torch.inference_mode(), torch.autocast("cpu", torch.bfloat16):
            for s in range(0, len(x), window):
                a, e = max(0, s - context), min(len(x), s + window + context)
                if e - a < 1600:
                    break
                scores = torch.log_softmax(model(torch.nn.functional.pad(x[a:e], (0, 400))[None])[0][0].float(), -1)
                i, k = (s - a) // 320, (min(len(x), s + window) - s) // 320
                rows.append(scores[i:i + k].half().numpy())
        np.save(out, np.concatenate(rows))
        lock.unlink()
        print(n, "heard", flush=True)


class Text:
    """The book as letters, split into words exactly as tools/audio/align.py splits it."""

    def __init__(self):
        sys.path.insert(0, str(ROOT / "tools" / "audio"))
        from align import chapter_blocks
        manifest = json.loads((BOOK / "book.json").read_text(encoding="utf-8"))
        self.words, self.where, letters, word, first = [], [], [], [], []
        for ch in manifest["chapters"]:
            for block, tokens in chapter_blocks(BOOK / ch["file"]):
                for w in tokens:
                    for k, c in enumerate(w.upper()):
                        if c in LETTERS:
                            letters.append(LETTERS[c]); word.append(len(self.words)); first.append(k == 0)
                    self.words.append(w); self.where.append(block)
        self.letters, self.word, self.first = np.array(letters), np.array(word), np.array(first)


def path(text, em, start):
    """Best path of one file through the text from about letter `start`: {letter: [frame, frame]}, last letter, score."""
    em = np.maximum(em.astype(np.float32), -12)
    n, frames, low = len(text.letters), len(em), max(0, start - 400)
    states = 2 * (n - low) + 1          # state 2k is the gap before letter low+k, 2k+1 the letter itself
    gap = np.maximum(np.maximum(em[:, 0], em[:, 1]), OTHER)

    def view(a, b):
        s = np.arange(a, b)
        k = s // 2 + low
        is_letter, kk = (s & 1) == 1, np.minimum(k, n - 1)
        double = text.letters[kk] == text.letters[np.maximum(kk - 1, 0)]
        return np.where(is_letter, text.letters[kk], 0), ~is_letter & (text.first[kk] | (k >= n)), is_letter & ~double

    width, off, none = min(BAND, states), 0, np.float32(-1e9)
    score = np.full(width, none, np.float32)
    opening = score[0:1602:2]
    opening[:] = -0.02 * np.abs(np.arange(len(opening)) - (start - low))
    back, offs = np.zeros((frames, width), np.uint8), np.zeros(frames, np.int64)
    col, between, skip = view(0, width)
    for t in range(frames):
        if t and t % 50 == 0:
            want = max(off, min(int(off + np.argmax(score) - width * 0.45), states - width))
            if want > off:
                score = np.concatenate([score[want - off:], np.full(want - off, none, np.float32)])
                off = want
                col, between, skip = view(off, off + width)
        one, two = np.full(width, none, np.float32), np.full(width, none, np.float32)
        one[1:], two[2:] = score[:-1], score[:-2]
        two[~skip] = none
        step = np.zeros(width, np.uint8)
        better = one > score
        best = np.where(better, one, score); step[better] = 1
        better = two > best
        best = np.where(better, two, best); step[better] = 2
        score = best + np.where(between, gap[t], em[t][col])
        back[t], offs[t] = step, off
    s = end = int(off + np.argmax(score))
    spans = {}
    for t in range(frames - 1, -1, -1):
        if s & 1:
            spans.setdefault(s // 2 + low, [t, t])[0] = t
        s -= int(back[t][s - offs[t]])
    return spans, (end - 1) // 2 + low, float(score.max()) / frames


def match(work):
    text, start = Text(), 0
    for n in range(1, SECTIONS + 1):
        f = work / f"em-{n:03d}.npy"
        if not f.exists():
            print("not heard yet:", n)
            break
        done = work / f"s-{n:03d}.json"
        if done.exists():
            start = json.loads(done.read_text())["next"]
            continue
        em = np.load(f)
        spans, last, score = path(text, em, start)
        times = {}
        for k in sorted(spans):
            times.setdefault(int(text.word[k]), [spans[k][0], 0])[1] = spans[k][1]
        # The closing announcement can pull in the next chapter's heading: leave that to the next file.
        final = text.where[max(times)][:4]
        strays = [i for i in times if text.where[i][:4] == final]
        if len(strays) < 15 and text.where[min(times)][:4] != final:
            for i in strays:
                del times[i]
            last = int(np.argmax(text.word >= text.where.index(next(w for w in text.where if w[:4] == final)))) - 1
        rows = [[text.words[i], round(a * FRAME, 2), round((b + 1) * FRAME, 2)] for i, (a, b) in times.items()]
        heard = np.mean([em[a:b + 1, text.letters[k]].max() > -2.3 for k, (a, b) in spans.items()])
        start = last + 1
        done.write_text(json.dumps({"duration": round(len(em) * FRAME, 2), "next": start, "words": rows}))
        i, j = min(times), max(times)
        print(f"{n}: {len(em) * FRAME / 60:.1f} min, {text.where[i]} \"{' '.join(text.words[i:i + 5])}\" at {rows[0][1]} s to "
              f"{text.where[j]} \"{' '.join(text.words[j - 4:j + 1])}\" at {rows[-1][1]} s; score {score:.3f}, "
              f"{heard:.0%} of letters heard", flush=True)


def credit():
    f = BOOK / "layers" / "audio.json"
    layer = json.loads(f.read_text(encoding="utf-8"))
    layer["aligned"] = ("Timings found by matching the sound to the book’s own words "
                        "(wav2vec2 letter scores, tools/the-canterbury-tales/audio_align.py).")
    f.write_text(json.dumps(layer, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else ""
    if what == "listen":
        listen(Path(sys.argv[2]), Path(sys.argv[3]))
    elif what == "match":
        match(Path(sys.argv[2]))
    elif what == "credit":
        credit()
    else:
        sys.exit(__doc__)
