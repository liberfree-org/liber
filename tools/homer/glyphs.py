#!/usr/bin/env python3
"""Map label glyphs (signed distance field PBFs, 24 px) from OFL fonts, for tools/homer/map.
Usage: glyphs.py <font.ttf> <weight or -> <stack name> <out dir>"""
import sys, os, struct
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
from fontTools.ttLib import TTFont

SIZE, BUF, RAD, CUT, UP, ASC = 24, 3, 8, .25, 8, 25


def vi(n):
    out = b""
    while True:
        b = n & 127
        n >>= 7
        out += bytes([b | (128 if n else 0)])
        if not n:
            return out


def f(tag, val):
    if isinstance(val, bytes):
        return vi(tag << 3 | 2) + vi(len(val)) + val
    return vi(tag << 3) + vi(val)


zz = lambda n: (n << 1) ^ (n >> 31)

path, wght, name, out = sys.argv[1:5]
font = ImageFont.truetype(path, SIZE * UP)
if wght != "-":
    font.set_variation_by_axes([int(wght)])
cmap = TTFont(path).getBestCmap()
os.makedirs(f"{out}/{name}", exist_ok=True)
for start in range(0, 65536, 256):
    body = b""
    for cp in range(start, start + 256):
        if cp not in cmap or cp < 32:
            continue
        ch = chr(cp)
        x0, y0, x1, y1 = font.getbbox(ch, anchor="ls")
        adv = round(font.getlength(ch) / UP)
        g = f(1, cp)
        if x1 > x0 and y1 > y0:
            L, T = int(np.floor(x0 / UP)), int(np.floor(y0 / UP))
            w, h = int(np.ceil(x1 / UP)) - L, int(np.ceil(y1 / UP)) - T
            im = Image.new("L", ((w + 2 * BUF) * UP, (h + 2 * BUF) * UP))
            ImageDraw.Draw(im).text(((BUF - L) * UP, (BUF - T) * UP), ch, 255, font=font, anchor="ls")
            a = np.asarray(im) > 127
            d = (nd.distance_transform_edt(~a) - nd.distance_transform_edt(a)) / UP
            d = d.reshape(h + 2 * BUF, UP, w + 2 * BUF, UP).mean((1, 3))
            bits = np.clip(np.round(255 - 255 * (d / RAD + CUT)), 0, 255).astype("uint8")
            g += f(2, bits.tobytes()) + f(3, w) + f(4, h) + f(5, zz(L)) + f(6, zz(-T - ASC)) + f(7, adv)
        else:
            g += f(3, 0) + f(4, 0) + f(5, 0) + f(6, 0) + f(7, adv)
        body += f(3, g)
    if body or start == 0:
        rng = f"{start}-{start + 255}"
        open(f"{out}/{name}/{rng}.pbf", "wb").write(f(1, f(1, name.encode()) + f(2, rng.encode()) + body))
