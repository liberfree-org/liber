#!/usr/bin/env python3
"""Cover art and image helper for make-covers.mjs (Pillow; OpenCV optional).

  art.py locate <crop.jpg> <source.jpg>
      Find where a crop (e.g. Standard Ebooks' cover.jpg) sits inside the full scan it was cut
      from (SE's cover.source.jpg). Prints {"rect": [x0, y0, x1, y1]} in source pixels, or null.
      Needs opencv-python-headless; prints null without it.

  art.py prep <source> <out.png> <boxW> <boxH> [x0 y0 x1 y1] [focusX focusY]
      Cut the art for a cover's picture box (boxW x boxH device pixels) from the source. Starts
      from the rect (default: whole image), widens or narrows it to the box's shape inside the
      source, then resizes once with Lanczos. focus (0..1, default 0.5 0.4) says where to keep
      when it has to trim. Prints the crop it used and the source pixels per output pixel.

  art.py encode <render.png> <book-cover.jpg> <store-dir> <slug>
      From one high-resolution render, write the book's cover (1200 x 1800 JPEG) and the store
      sizes: <slug>.jpg (600 x 900, the OPDS thumbnail), <slug>-400/-900.jpg, and WebP at
      400/600/900. Each size is resized once from the render (Lanczos) with light sharpening.
"""
import json, sys
from PIL import Image, ImageFilter

Image.MAX_IMAGE_PIXELS = None
WIDEN = 1.25


def locate(crop_path, src_path):
    """Also tries the crop mirrored (SE sometimes flips a painting); the rect is then still in the
    source's own orientation, so the cover shows the painting as the artist made it."""
    r = _locate(crop_path, src_path, False)
    if r is None:
        r = _locate(crop_path, src_path, True)
        if r: r["mirroredBySE"] = True
    return r


def _locate(crop_path, src_path, mirror):
    try:
        import cv2, numpy as np
    except ImportError:
        return None

    def load(p, maxd, flip=False):
        im = Image.open(p).convert("L")
        if flip:
            im = im.transpose(Image.FLIP_LEFT_RIGHT)
        s = min(1.0, maxd / max(im.size))
        if s < 1:
            im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        return np.array(im), s

    a, _ = load(crop_path, 1200, mirror)
    b, sb = load(src_path, 2400)
    sift = cv2.SIFT_create(4000)
    ka, da = sift.detectAndCompute(a, None)
    kb, db = sift.detectAndCompute(b, None)
    if da is None or db is None:
        return None
    pairs = cv2.BFMatcher().knnMatch(da, db, k=2)
    good = [x for x, y in (p for p in pairs if len(p) == 2) if x.distance < 0.75 * y.distance]
    if len(good) < 30:
        return None
    pa = np.float32([ka[g.queryIdx].pt for g in good])
    pb = np.float32([kb[g.trainIdx].pt for g in good])
    M, inl = cv2.estimateAffinePartial2D(pa, pb, method=cv2.RANSAC, ransacReprojThreshold=4)
    if M is None or inl.sum() < 60:
        return None
    h, w = a.shape
    c = cv2.transform(np.float32([[0, 0], [w, 0], [w, h], [0, h]]).reshape(-1, 1, 2), M).reshape(-1, 2) / sb
    W, H = Image.open(src_path).size
    x0, y0 = c.min(0)
    x1, y1 = c.max(0)
    r = [max(0, round(float(x0))), max(0, round(float(y0))), min(W, round(float(x1))), min(H, round(float(y1)))]
    return {"rect": r}


def prep(src, out, bw, bh, rect=None, focus=(0.5, 0.4)):
    im = Image.open(src).convert("RGB")
    # Scans often carry a plain border (white margin, black frame line). Keep the window inside it.
    L, T, R, B = scan_bounds(im)
    im = im.crop((L, T, R, B))
    W, H = im.size
    x0, y0, x1, y1 = rect or (L, T, R, B)
    x0, x1 = max(0, x0 - L), min(W, x1 - L)
    y0, y1 = max(0, y0 - T), min(H, y1 - T)
    target = bw / bh
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    w, h = x1 - x0, y1 - y0
    if w / h < target:
        # Box is wider than the rect: widen into the scan a little (at most a quarter, so the subject
        # stays as large as the chosen crop made it), then trim height for the rest.
        w = min(W, h * target, w * WIDEN)
        h = w / target
    else:
        w = h * target
    # Place the window: centred on the rect across, focus-weighted down (only matters where it trims).
    nx0 = min(max(0, cx - w / 2), W - w)
    ny0 = y0 + ((y1 - y0) - h) * focus[1] if h < (y1 - y0) else cy - h / 2
    ny0 = min(max(0, ny0), H - h)
    if w < (x1 - x0):
        nx0 = min(max(0, x0 + ((x1 - x0) - w) * focus[0]), W - w)
    box = (round(nx0), round(ny0), round(nx0 + w), round(ny0 + h))
    art = im.crop(box)
    box = (box[0] + L, box[1] + T, box[2] + L, box[3] + T)
    scale = art.width / bw
    art = art.resize((bw, bh), Image.LANCZOS)
    if scale < 1:
        # Upscaled from a small scan: a light unsharp mask restores some edge contrast.
        art = art.filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2))
    art.save(out, optimize=False, compress_level=1)
    return {"crop": list(box), "sourcePxPerPx": round(scale, 2)}


def scan_bounds(im):
    """Bounds inside a scan's plain border (flat strips of near-constant colour at the edges),
    plus a small extra inset on those sides to lose the frame line or paper edge next to it."""
    import numpy as np
    k = max(1, max(im.size) // 2000)
    g = np.asarray(im.convert("L").reduce(k) if k > 1 else im.convert("L"), dtype=np.float32)
    def run(lines):
        n = 0
        for ln in lines:
            if ln.std() < 3: n += 1
            else: break
        return n
    h, w = g.shape
    out = []
    for lines, size in ((g.T, w), (g, h), (g.T[::-1], w), (g[::-1], h)):
        n = min(run(lines), int(size * 0.08))
        out.append(round((n + (size * 0.006 if n else 0)) * k))
    l, t, r, b = out
    return (l, t, im.width - r, im.height - b)


def save_jpg(im, path, q):
    # Title lettering is dark on cream (brightness detail), so 4:2:0 colour keeps it crisp at half the bytes of 4:4:4.
    im.save(path, "JPEG", quality=q, subsampling=2, optimize=True, progressive=True)


def encode(render, book_jpg, store_dir, slug):
    im = Image.open(render).convert("RGB")
    sizes = {}
    big = im.resize((1200, 1800), Image.LANCZOS) if im.size != (1200, 1800) else im
    save_jpg(big, book_jpg, 86)
    for w in (400, 600, 900):
        s = im.resize((w, w * 3 // 2), Image.LANCZOS)
        # A touch of sharpening after a big reduction keeps small lettering crisp.
        s = s.filter(ImageFilter.UnsharpMask(radius=0.6, percent=40, threshold=0))
        name = slug if w == 600 else f"{slug}-{w}"
        save_jpg(s, f"{store_dir}/{name}.jpg", 82)
        s.save(f"{store_dir}/{name}.webp", "WEBP", quality=78, method=6)
        sizes[w] = name
    return sizes


if __name__ == "__main__":
    cmd, *a = sys.argv[1:]
    if cmd == "locate":
        print(json.dumps(locate(a[0], a[1])))
    elif cmd == "prep":
        bw, bh = int(a[2]), int(a[3])
        rect = [int(float(v)) for v in a[4:8]] if len(a) >= 8 else None
        focus = (float(a[8]), float(a[9])) if len(a) >= 10 else (0.5, 0.4)
        print(json.dumps(prep(a[0], a[1], bw, bh, rect, focus)))
    elif cmd == "crop":     # art.py crop <picture> x0 y0 x1 y1 (parts of the width and height): cut a caption or an oval mat away, in place
        im = Image.open(a[0]).convert("RGB")
        x0, y0, x1, y1 = (float(v) for v in a[1:5])
        save_jpg(im.crop((round(x0 * im.width), round(y0 * im.height), round(x1 * im.width), round(y1 * im.height))), a[0], 95)
        print("{}")
    elif cmd == "encode":
        print(json.dumps(encode(*a)))
    else:
        sys.exit(__doc__)
