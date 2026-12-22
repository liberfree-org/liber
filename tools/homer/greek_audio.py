#!/usr/bin/env python3
"""Find when each line starts in a recording of Homer read in rhythm.

    from greek_audio import line_starts
    line_starts("1-100.wav", weights)   -> [seconds, ...], one per line     (16 kHz mono wav)

David Chamberlain reads in strict hexameter rhythm, one file for each hundred lines or so, so no speech
recognition is needed: we know how many lines a file holds and that they take nearly equal time. The
line breaks are the quiet moments that split the file most evenly, found all together (dynamic
programming), so one odd pause can't shift the rest. `weights` is each line's length in beats' worth of
syllables (long 2, short 1) and only nudges the guess.

Licence: MIT (see LICENSE).
"""
import wave

import numpy as np

HOP = 0.02


def loudness(path):
    with wave.open(str(path)) as w:
        sr = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    n = int(sr * HOP)
    x = x[:len(x) // n * n].reshape(-1, n)
    db = 10 * np.log10((x ** 2).mean(1) + 1e-9)
    lo, hi = np.percentile(db, 3), np.percentile(db, 90)
    return np.clip((db - lo) / (hi - lo), 0, 1), len(db) * HOP


def line_starts(path, weights=None, spread=0.55):
    e, dur = loudness(path)
    n = len(weights)
    k = np.ones(9) / 9
    q = np.convolve(e, k, "same")                      # quiet for about 0.2 s
    loud = np.where(np.convolve(e > .35, np.ones(5) / 5, "same") > .7)[0]
    a, b = max(0, loud[0] - 4), min(len(e) - 1, loud[-1] + 8)
    w = np.asarray(weights, float)
    w = .75 + .25 * w / w.mean()
    want = (b - a) * w / w.sum()                       # frames for each line
    s = spread / HOP
    best = np.full(len(e), np.inf)
    best[a] = 0
    back = []
    for i in range(n - 1):
        lo, hi = int(want[i] - 3 * s), int(want[i] + 3 * s) + 1
        new, arg = np.full(len(e), np.inf), np.zeros(len(e), int)
        for d in range(max(1, lo), hi):
            c = best[:-d] + ((d - want[i]) / s) ** 2 * .5
            m = c < new[d:]
            new[d:][m] = c[m]
            arg[d:][m] = d
        new += 6 * q
        back.append(arg)
        best = new
    j = np.arange(len(e))
    last = best + ((b - j - want[-1]) / s) ** 2 * .5
    at = [int(np.argmin(last))]
    for arg in reversed(back):
        at.append(at[-1] - arg[at[-1]])
    at.reverse()
    # A line starts where the voice comes back after the quiet spot.
    out = []
    for j in at:
        m = j
        while m < min(len(e) - 1, j + 30) and e[m] < .3:
            m += 1
        out.append(round(max(0, m * HOP - .06), 2))
    return out, float(np.mean([q[j] for j in at[1:]])) if n > 1 else 0.0
