#!/usr/bin/env python3
"""Play "The Sweet By and By" (1868), the tune the queen's band murders in Chapter XVII.

    python3 tools/a-connecticut-yankee/music.py --vsco <VSCO-2-CE folder> --out <folder> [song ...]
    python3 tools/a-connecticut-yankee/music.py --check

The notes were read by Claude from the four-part setting printed in an 1885 gift edition of the
hymn (words by S. Fillmore Bennett, music by Joseph P. Webster; scan at archive.org, id below).
The violin plays the tune; the piano plays all four voices. Samples: VSCO 2 Community Edition (CC0).
The player is the same as tools/the-wonderful-wizard-of-oz/music.py.

Notation: bars are split by "|". A note is a letter, ABC style (C = middle C, c = the
octave above, C, = below, c' = higher) or with an octave number (C2, C4). ^ sharp,
_ flat, = natural; the key signature applies where no sign is given, and signs do NOT
carry through the bar. [..] is a chord, r a rest, ":n" sets the length in quarter notes
for this and the next notes, and a trailing ~ ties into the next note. "M" is the tune,
"R" the pianist's right hand, "L" the left.
"""
import argparse, glob, os, re, subprocess, sys

SONGS = {
 "sweet-by-and-by": dict(scan="sweetbyandby00bennrich", bpm=84, beats=4, key="G", lead="violin", pickup=1,
  M="""G:.75 A:.25 |
    B:1 A:.5 G A:1 G:.5 E | D:2 r:1 G:.75 A:.25 | B:1 B:.75 B:.25 d:1 d:.75 B:.25 | A:2 r:1 G:.75 A:.25 |
    B:1 A:.5 G A:1 G:.5 E | D:2 r:1 G:.75 A:.25 | B:1 A:.5 G A:1 G:.5 F | G:3 B:.75 c:.25 |
    d:3 d:.75 B:.25 | A:3 A:.75 B:.25 | c:1 c:.5 c c:1 B:.5 A | B:3 B:.75 c:.25 |
    d:3 B:.75 A:.25 | G:3 F:.5 E | D:1 G:.5 B A:1 G:.5 F | G:3""",
  R="""D:.75 D:.25 |
    G:1 D:.5 D E:1 E:.5 C | B,:2 r:1 D:.75 D:.25 | D:1 D:.75 D:.25 G:1 G:.75 D:.25 | D:2 r:1 D:.75 D:.25 |
    G:1 D:.5 D E:1 E:.5 C | B,:2 r:1 D:.75 D:.25 | D:1 D:.5 D E:1 D:.5 D | D:3 G:.75 A:.25 |
    B:3 B:.75 G:.25 | F:3 F:.75 G:.25 | A:1 A:.5 A A:1 G:.5 F | G:3 G:.75 A:.25 |
    B:3 G:.75 D:.25 | E:3 D:.5 C | B,:1 D:.5 D D:1 D:.5 D | D:3""",
  L="""[G3B3]:.75 [G3C4]:.25 |
    [G3D4]:1 [B2D4]:.5 [B2D4] [C3C4]:1 [C3G3]:.5 [C3G3] | [G2G3]:2 r:1 [B2G3]:.75 [D3F3]:.25 | G3:1 G3:.75 G3:.25 [G3B3]:1 [G3B3]:.75 G3:.25 | [D3F3]:2 r:1 [G3B3]:.75 [G3C4]:.25 |
    [G3D4]:1 [B2D4]:.5 [B2D4] [C3C4]:1 [C3G3]:.5 [C3G3] | [G2G3]:2 r:1 [B2G3]:.75 [D3F3]:.25 | G3:1 [B2G3]:.5 [B2G3] [C3C4]:1 [D3B3]:.5 [D3A3] | [G2G3B3]:3 r:1 |
    r:1 [G2G3]:.5 [G2A3] [G2B3]:1 D4:.75 D4:.25 | D4:1 D3:.5 D3 D3:1 [D3D4]:.75 [D3D4]:.25 | [D3D4]:1 [D3D4]:.5 [D3D4] [D3D4]:1 [D3D4]:.5 [D3D4] | [G3D4]:1 [G2D4]:.5 [G2D4] [G2D4]:1 G2:.75 G2:.25 |
    G2:1 [G2G3]:.5 [G2A3] [G2B3]:1 [G2D4]:.75 [B2D4]:.25 | [C3C4]:1 [C3C4]:.5 [C3C4] [C3C4]:1 [C3G3]:.5 [C3G3] | [D3G3]:1 [D3B3]:.5 [D3D4] [D3C4]:1 [D3B3]:.5 [D3A3] | [G2G3B3]:3"""),
}
KEYS = {"G": {"F": 1}}
SEMI = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
NOTE = re.compile(r"([_^=]?)([A-Ga-g])(\d|[,']*)")


def pitch(m, key):
    acc, letter, octv = m.groups()
    up = letter.upper()
    if octv.isdigit():
        o = int(octv)
    else:
        o = (5 if letter.islower() else 4) + octv.count("'") - octv.count(",")
    if octv.isdigit() and letter.islower():
        o = int(octv)
    a = {"^": 1, "_": -1, "=": 0}.get(acc, KEYS[key].get(up, 0))
    return 12 * (o + 1) + SEMI[up] + a


def parse(text, key):
    """-> list of bars, each a list of (start, length, [pitches], tied)"""
    bars, dur = [], 1.0
    for bar in text.split("|"):
        t, notes = 0.0, []
        for tok in re.findall(r"\[[^\]]*\](?::[\d.]+)?~?|[^\s\[]+", bar):
            tie = tok.endswith("~")
            body, _, d = tok.rstrip("~").partition(":")
            if d:
                dur = float(d)
            ps = [] if body == "r" else [pitch(m, key) for m in NOTE.finditer(body)]
            if body != "r" and not ps:
                sys.exit(f"cannot read {tok!r}")
            if ps:
                notes.append((t, dur, ps, tie))
            t += dur
        bars.append((round(t, 3), notes))
    return bars


def score(name):
    s = SONGS[name]
    parts = {p: parse(s[p], s["key"]) for p in "MRL"}
    n = {p: len(b) for p, b in parts.items()}
    if len(set(n.values())) != 1:
        sys.exit(f"{name}: bars differ {n}")
    out, t0, starts = {p: [] for p in "MRL"}, 0.0, []
    passes = [0, 1] if s.get("twice") else [0]
    for ps in passes:
        for i in range(n["M"]):
            lens = {p: parts[p][i][0] for p in "MRL"}
            if len(set(lens.values())) != 1:
                sys.exit(f"{name}: bar {i}: lengths differ {lens}")
            L = lens["M"]
            want = s["pickup"] if (i == 0 and s["pickup"]) else s["beats"]
            if abs(L - want) > .01:
                last = i == n["M"] - 1
                if not (L > want and L - want < 1 or last):   # a held note, or a short last bar
                    sys.exit(f"{name}: bar {i} is {L} beats, not {want}")
            starts.append((t0, want == s["beats"], ps))
            for p in "MRL":
                for a, d, ns, tie in parts[p][i][1]:
                    o = out[p]
                    if o and o[-1][3] and o[-1][2] == ns:
                        o[-1] = (o[-1][0], o[-1][1] + d, ns, tie, ps)
                    else:
                        o.append((t0 + a, d, ns, tie, ps))
            t0 += L
    return out, starts, t0


def render(name, vsco, outdir):
    import numpy as np, soundfile as sf
    from scipy.signal import resample_poly, fftconvolve, butter, sosfilt
    SR, rng, s = 44100, np.random.RandomState(7), SONGS[name]
    parts, starts, total = score(name)

    def load(p):
        x, sr = sf.read(p)
        x = x.mean(1) if x.ndim > 1 else x
        if sr != SR:
            x = resample_poly(x, SR, sr)
        i = int(np.argmax(np.abs(x) > .02 * np.abs(x).max()))
        return x[max(0, i - 100):]
    raw = {}

    def tone(files, midi):
        root = min(files, key=lambda r: abs(r - midi))
        k = (files[root], midi)
        if k not in raw:
            y = load(files[root])[:SR * 7]
            raw[k] = resample_poly(y, 1000, int(round(1000 * 2 ** ((midi - root) / 12))))
        return raw[k]
    piano = {d: {21 + 2 * int(p[-7:-4]): p for p in glob.glob(f"{vsco}/Keys/Upright Piano/Player_dyn{d}_rr1_*.wav")} for d in (1, 2, 3)}
    nn = lambda q: 12 * (int(q[1]) + 1) + SEMI[q[0]]
    if s["lead"] == "flute":     # the flute files are named an octave low
        lead = {nn(re.search(r"susNV_([A-G]\d)", p).group(1)) + 12: p for p in glob.glob(f"{vsco}/Woodwinds/Flute/susNV/*_v1_1.wav")}
    else:
        lead = {nn(re.search(r"ArcoVib_([A-G]\d)", p).group(1)): p for p in glob.glob(f"{vsco}/Strings/Solo Violin/Arco Vib/*_p.wav")}
    beat = 60 / s["bpm"]
    end = total
    when = lambda q: q * beat + (max(0, q - (end - s["beats"])) ** 2) * beat * .05   # ease into the last bar
    size = int((when(end) + 4) * SR)
    bus = {"p": np.zeros(size), "m": np.zeros(size)}

    def put(b, x, t):
        i = int(max(0, t) * SR)
        n = min(len(x), size - i)
        b[i:i + n] += x[:n]
    down = {round(a, 3) for a, full, _ in starts if full}
    for part, gain in (("R", .50), ("L", .62), ("M", .34)):       # the piano also doubles the tune, softly
        for a, d, ns, _, ps in parts[part]:
            t = when(a) + rng.normal(0, .004)
            g = gain * (1.12 if round(a, 3) in down else .94) * (1 + rng.normal(0, .04)) / max(1, len(ns)) ** .35
            hold = max(.18, (when(a + d) - when(a)) * (.80 if part != "M" else .95))
            for k, midi in enumerate(ns):
                x = tone(piano[2], midi)[:int((hold + .25) * SR)].copy()
                r = min(len(x), int(.25 * SR))
                x[-r:] *= np.linspace(1, 0, r) ** 1.5
                peak = np.abs(tone(piano[2], midi)[:SR]).max()
                put(bus["p"], x / peak * g, t + k * .003)
    for a, d, ns, _, ps in parts["M"]:
        t = when(a) + rng.normal(0, .005)
        dur = (when(a + d) - when(a)) * .97
        x = tone(lead, ns[0])
        x = x[int(.02 * SR):int((.02 + dur + .06) * SR)].copy()
        ref = np.sqrt((tone(lead, ns[0])[int(.1 * SR):int(.8 * SR)] ** 2).mean()) + 1e-9
        k = min(len(x), int((.025 if s["lead"] == "flute" else .035) * SR))
        x[:k] *= np.linspace(0, 1, k)
        r = min(len(x), int(.07 * SR))
        x[-r:] *= np.linspace(1, 0, r)
        put(bus["m"], x / ref * .13 * (1.05 if round(a, 3) in down else .95), t)
    mix = bus["p"] * .75 + bus["m"] * 1.5   # a hymn: the tune leads
    ir = rng.randn(int(1.2 * SR)) * np.exp(-np.linspace(0, 7, int(1.2 * SR)))
    ir = sosfilt(butter(2, 3800, "low", fs=SR, output="sos"), ir)
    wet = fftconvolve(mix, ir)[:size]
    wet *= .22 * np.abs(mix).max() / np.abs(wet).max()
    left = mix + wet + .12 * bus["p"] - .06 * bus["m"]
    right = mix + np.roll(wet, 400) - .10 * bus["p"] + .08 * bus["m"]
    st = np.stack([left, right], 1)
    st *= .85 / np.abs(st).max()
    last = np.where(np.abs(st[:, 0]) > 6e-4)[0][-1]
    st = st[:last + SR // 4]
    f = SR
    st[-f:] *= np.linspace(1, 0, f)[:, None]
    os.makedirs(outdir, exist_ok=True)
    wav = f"{outdir}/{name}.wav"
    sf.write(wav, st, SR)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-af", "loudnorm=I=-18:TP=-1.5", "-ar", "44100", "-b:a", "160k",
                    "-metadata", f"title={name}", f"{outdir}/{name}.mp3"], check=True)
    print(name, round(len(st) / SR, 1), "s")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("songs", nargs="*")
    ap.add_argument("--vsco")
    ap.add_argument("--out", default="music-out")
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    for n in a.songs or SONGS:
        if a.check or not a.vsco:
            _, st, tot = score(n)
            print(n, len(st), "bars,", round(tot * 60 / SONGS[n]["bpm"]), "s")
        else:
            render(n, a.vsco, a.out)
