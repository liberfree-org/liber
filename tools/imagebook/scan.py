#!/usr/bin/env python3
"""Image-first books, step 1: scans -> cropped pictures + draft text.

For books whose pictures ARE the content (penmanship copybooks, drawing manuals,
botanical plates, maps, music): every plate becomes a <figure> with its own ID.

  scan.py fetch <archive.org-id> <work>          page images (JP2) + hOCR from the Internet Archive
  scan.py crop  <work> <config.json>             cut every figure in the config to <work>/figures/<name>.png
  scan.py ocr   <work> <config.json> > draft.txt  re-OCR the text under each plate (tesseract), for proofreading

Figures in the config say where they are on the scan:
  {"name": "lesson-01", "page": 7}                  auto: the ink above the page's caption line
                                                    (config "captionLine": regex, e.g. "^Lesson \\d"), or above
                                                    "textStarts": the first line of text below the plate
  {"name": "illus-1", "page": 3, "box": [x0,y0,x1,y1]}  a fixed box, as fractions of page width/height
  "photo": true                                     keep greys (photographs); otherwise paper is whitened

Needs Pillow, numpy, lxml; tesseract for `ocr`. Downloads are untrusted data: nothing here runs them.
"""
import json, os, re, subprocess, sys, urllib.request, zipfile

def die(m): sys.exit(m)

def fetch(ia, work):
    os.makedirs(work, exist_ok=True)
    base = f"https://archive.org/download/{ia}/{ia}"
    for suffix, name in (("_jp2.zip", "jp2.zip"), ("_hocr.html", "hocr.html")):
        dest = os.path.join(work, name)
        if not os.path.exists(dest):
            print("fetch", base + suffix, file=sys.stderr)
            urllib.request.urlretrieve(base + suffix, dest)
    with zipfile.ZipFile(os.path.join(work, "jp2.zip")) as z:
        for n in z.namelist():
            if n.endswith(".jp2") and "/" in n and ".." not in n:
                out = os.path.join(work, "pages", os.path.basename(n))
                if not os.path.exists(out):
                    os.makedirs(os.path.dirname(out), exist_ok=True)
                    with z.open(n) as s, open(out, "wb") as d: d.write(s.read())
    hocr_lines(work)

def hocr_lines(work):
    """Every OCR line with its box, per page (page number = scan order, from 0)."""
    from lxml import etree
    t = etree.parse(os.path.join(work, "hocr.html"), etree.HTMLParser())
    bb = lambda s: [int(x) for x in re.search(r"bbox (\d+) (\d+) (\d+) (\d+)", s).groups()]
    out = {}
    for pg in t.xpath('//div[@class="ocr_page"]'):
        n = int(pg.get("id").split("_")[1])
        lines = []
        for ln in pg.xpath('.//span[starts-with(@class,"ocr_") and .//span[@class="ocrx_word"]]'):
            words = " ".join((w.text or "") for w in ln.xpath('.//span[@class="ocrx_word"]'))
            lines.append(bb(ln.get("title")) + [words])
        out[n] = lines
    json.dump(out, open(os.path.join(work, "lines.json"), "w"))
    return out

def page_image(work, n):
    from PIL import Image
    pages = sorted(os.listdir(os.path.join(work, "pages")))
    im = Image.open(os.path.join(work, "pages", pages[n])); im.load()
    return im

def text_top(cfg, lines, n):
    """Top of the text under a plate: the caption line (e.g. "Lesson 12."), or the configured first words."""
    pats = [cfg.get("captionLine")] + [cfg.get("textStarts", {}).get(str(n))] + cfg.get("stopLines", [])
    tops = [l[1] for l in lines for p in pats if p and re.search(p, l[4])]
    return min(tops) if tops else None

def figures(cfg):
    for ch in cfg["chapters"]:
        for it in ch["items"]:
            if "figure" in it: yield it["figure"]

def crop(work, cfgfile):
    import numpy as np
    from PIL import Image
    cfg = json.load(open(cfgfile))
    lines = json.load(open(os.path.join(work, "lines.json")))
    os.makedirs(os.path.join(work, "figures"), exist_ok=True)
    for f in figures(cfg):
        im = page_image(work, f["page"])
        W, H = im.size
        if "box" in f:
            x0, y0, x1, y1 = f["box"]
            c = im.crop((int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H)))
        else:
            top = text_top(cfg, lines[str(f["page"])], f["page"])
            if top is None: die(f"{f['name']}: no caption line on page {f['page']}; give a box")
            g = np.asarray(im.convert("L"))
            region = g[: top - 20]
            m = 60  # ignore scanner edge noise
            ink = region[m:, m:-m] < 150
            rows = np.where(ink.sum(1) > ink.shape[1] * 0.004)[0]
            cols = np.where(ink.sum(0) > ink.shape[0] * 0.002)[0]
            if not len(rows): die(f"{f['name']}: no ink above the caption on page {f['page']}")
            pad = 30
            c = im.crop((max(0, cols.min() + m - pad), max(0, rows.min() + m - pad),
                         min(W, cols.max() + m + pad), min(top - 10, rows.max() + m + pad)))
        c = c.convert("L")
        if not f.get("photo"):
            a = np.asarray(c).astype(float)   # whiten the paper, keep the ink: line art
            lo, hi = np.percentile(a, 0.5), np.percentile(a, 50) - 28
            c = Image.fromarray(np.clip((a - lo) / max(hi - lo, 1) * 255, 0, 255).astype("uint8"))
        c.save(os.path.join(work, "figures", f["name"] + ".png"))
        print(f["name"], c.size, file=sys.stderr)

def ocr(work, cfgfile):
    cfg = json.load(open(cfgfile))
    lines = json.load(open(os.path.join(work, "lines.json")))
    tmp = os.path.join(work, "ocr.png")
    env = dict(os.environ, OMP_THREAD_LIMIT="1")
    for f in figures(cfg):
        n = f["page"]
        top = text_top(cfg, lines[str(n)], n)
        if top is None: continue
        im = page_image(work, n).convert("L")
        c = im.crop((0, max(0, top - 25), im.width, im.height))
        c.resize((c.width // 2, c.height // 2)).save(tmp)
        r = subprocess.run(["tesseract", tmp, "-", "--psm", "6"], capture_output=True, text=True, env=env)
        print(f"=== {f['name']} (page {n})\n{r.stdout.strip()}\n")

if __name__ == "__main__":
    if len(sys.argv) < 4: die(__doc__)
    {"fetch": fetch, "crop": crop, "ocr": ocr}[sys.argv[1]](*sys.argv[2:4])
