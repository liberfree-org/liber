#!/usr/bin/env python3
"""Cut John Flaxman's Homer outlines out of the 1910 Insel edition, ready for a book's Pictures layer.

    python3 tools/homer/flaxman.py <folder of the scan's .jp2 files> <out folder> <first page> <last page>

Scan: https://archive.org/details/johnflaxmanszeic00flax (…_jp2.zip). The edition reproduces the first
printings of 1793 to 1805. Each picture is on an odd leaf (counted from 0), turned on its side, and the
leaf before it says which lines of Homer it shows. The Iliad is leaves 97 to 173, The Odyssey starts at 177.
Writes flaxman-<leaf>.png: turned upright, cut just outside the drawn frame, paper cleaned to white.

Licence: MIT (see LICENSE).
"""
import glob
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image


def cut(job):
    path, out = job
    im = Image.open(path).convert("L").rotate(-90, expand=True)
    a = np.asarray(im)
    H, W = a.shape
    dark = a < np.percentile(a, 60) - 35
    # The frame is the outermost long line on each side; the page edge and gutter shadow are cut off first.
    m = 60
    d = dark[m:H - m, m:W - m]
    rows, cols = d.mean(1), d.mean(0)
    r = np.where(np.convolve(rows, np.ones(9), "same") > .22)[0]
    c = np.where(np.convolve(cols, np.ones(9), "same") > .15)[0]
    pad = 14
    box = (max(0, c[0] + m - pad), max(0, r[0] + m - pad), min(W, c[-1] + m + pad), min(H, r[-1] + m + pad))
    b = np.asarray(im.crop(box))
    white, black = np.percentile(b, 55) - 12, np.percentile(b, 1)
    b = np.interp(b.ravel(), [black, white], [0, 255]).astype(np.uint8).reshape(b.shape)
    im = Image.fromarray(b)
    im.thumbnail((1800, 1800))
    im.save(out)
    return Path(out).name, im.size


if __name__ == "__main__":
    if len(sys.argv) != 5:
        sys.exit(__doc__)
    src, out, a, z = sys.argv[1], Path(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
    out.mkdir(parents=True, exist_ok=True)
    fs = sorted(glob.glob(f"{src}/*.jp2"))
    with ThreadPoolExecutor(4) as e:
        for r in e.map(cut, [(fs[i], out / f"flaxman-{i}.png") for i in range(a, z + 1, 2)]):
            print(*r)
