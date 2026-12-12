#!/usr/bin/env python3
"""Cut a book's illustrations out of an Internet Archive scan, and key each one to a paragraph.

Usage:
  python3 tools/bulk/ia_plates.py find  <item>                     list scan pages that hold a picture
  python3 tools/bulk/ia_plates.py build <book-folder> <entry.json> <sources-out>
  then: python3 tools/liber-layers.py <book-folder> <sources-out>   (plates layer + illustrations.html)
        python3 tools/bulk/ia_plates.py install <book-folder> "<about line>"   (adds both to book.json)

For public-domain titles whose Gutenberg text has no pictures (Lang's Arabian Nights,
Coleridge's Ancient Mariner), the pictures come from a scan of an illustrated printing.
The text stays Gutenberg's; only the pictures come from the scan.

The entry's "scan" block:
  "item": "arabiannightsent00lang"     Internet Archive identifier
  "pages": [28, 34, ...]               scan pages (n0 = first leaf) that hold a picture ("find" proposes them)
  "rotate": {"274": -90}               pages printed sideways
  "box": {"125": [x0, y0, x1, y1]}     hand-set crop (fractions of the page) where the automatic cut fails
  "captions": {"28": "..."}            caption fixes (the OCR'd caption is used otherwise; check them)
  "at": {"28": [3, "phrase"]}          keying fixes: chapter and a phrase of the paragraph the picture belongs to
  "by", "description"                  layer credit and description (artist, year, scan)

How it works: Internet Archive's OCR (the _djvu.xml file) gives every text line's box. A picture is the
biggest gap between text lines that is followed by a caption; it is cut from a 1600 px page image, trimmed
to its ink. The caption is the OCR'd line(s) under it. The picture goes with the paragraph whose words come
just before it in the scan (matched by word runs against the Liber chapter text), so it shows up while
that paragraph is on screen.

Rights: check the pictures were first published before 1929 and every artist died by 1955. Pages are
downloaded once into catalog/scan-cache/<item>/ (gitignored).

Licence: MIT. Needs Python 3 with Pillow and numpy (dev only).
"""
import html, json, re, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "catalog" / "scan-cache"
UA = {"User-Agent": "liber-bulk/0.1 (+https://liberfree.org)"}


def get(url, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if not dest.exists():
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
            dest.write_bytes(r.read())
    return dest


def ocr_pages(item):
    s = get(f"https://archive.org/download/{item}/{item}_djvu.xml", CACHE / item / "djvu.xml").read_text(encoding="utf-8", errors="replace")
    pages = []
    for p in re.findall(r"<OBJECT.*?</OBJECT>", s, re.S):
        H = int(re.search(r'height="(\d+)"', p).group(1))
        W = int(re.search(r'width="(\d+)"', p).group(1))
        lines, wbox = [], []
        for ln in re.findall(r"<LINE>(.*?)</LINE>", p, re.S):
            ws = [(c, html.unescape(w)) for c, w in re.findall(r'<WORD coords="([^"]+)"[^>]*>([^<]*)</WORD>', ln)]
            alpha = [w for _, w in ws if len(re.findall(r"[A-Za-z]", w)) >= 2]
            if ws and len(alpha) >= max(1, 0.5 * len(ws)):
                # a printed text line: every word box in it (hyphens, single letters too) is text, not picture
                for c, _ in ws:
                    l, b, r, t = map(int, c.split(",")[:4])
                    wbox.append((l, t, r, b))
        for ln in re.findall(r"<LINE>(.*?)</LINE>", p, re.S):
            cs = [tuple(map(int, c.split(",")[:4])) for c in re.findall(r'coords="([^"]+)"', ln)]
            ws = [html.unescape(w) for w in re.findall(r">([^<]*)</WORD>", ln)]
            if cs:
                lines.append({"top": min(c[3] for c in cs), "bot": max(c[1] for c in cs),
                              "left": min(c[0] for c in cs), "right": max(c[2] for c in cs), "text": " ".join(ws)})
        lines.sort(key=lambda l: l["top"])
        pages.append({"H": H, "W": W, "lines": lines, "words": wbox})
    return pages


def wordy(line):
    """A real text line, not OCR noise read off a drawing."""
    toks = line["text"].split()
    good = [t for t in toks if re.fullmatch(r"[\W]*[A-Za-z][a-z’']+[\W]*", t)]
    return len(toks) >= 2 and len(good) >= 0.6 * len(toks)


def picture_gap(pg):
    """(top, bottom) of the biggest gap between text lines, as fractions of the page height."""
    H, lines = pg["H"], [l for l in pg["lines"] if wordy(l)]
    if lines:
        # lines beside a picture (text wrapped round it) do not close the gap: only full-width lines do
        left, right = min(l["left"] for l in lines), max(l["right"] for l in lines)
        lines = [l for l in lines if l["right"] - l["left"] > 0.7 * (right - left)]
    tops = [0.06 * H] + [l["top"] for l in lines] + [0.94 * H]
    bots = [0.06 * H] + [l["bot"] for l in lines] + [0.94 * H]
    best = (0, 0, 0)
    for k in range(len(tops) - 1):
        g = tops[k + 1] - bots[k]
        if g > best[0]:
            best = (g, bots[k], tops[k + 1])
    return best[1] / H, best[2] / H


def find(item, start=20):
    pages = ocr_pages(item)
    out = []
    for i, pg in enumerate(pages):
        if i < start or not pg["lines"]:
            continue
        a, b = picture_gap(pg)
        # a picture leaves a gap of a fifth of the page or more, with a caption under it (not the page's end)
        if b - a > 0.18 and b < 0.92:
            out.append(i)
    print(json.dumps(out))


def words(s):
    return re.findall(r"[a-z]+", s.lower().replace("’", "'"))


def book_paragraphs(book):
    paras = []
    for f in sorted(book.glob("ch-*.html")):
        ch = int(f.stem[3:])
        for m in re.finditer(r'<p id="(c\d{3}-p\d{4})"[^>]*>(.*?)</p>', f.read_text(encoding="utf-8"), re.S):
            plain = html.unescape(re.sub(r"<[^>]+>", " ", m.group(2)))
            lines = [re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", x))).strip()
                     for x in re.findall(r'<span id="c\d{3}-p\d{4}-l\d+"[^>]*>(.*?)</span>', m.group(2), re.S)]
            paras.append({"ch": ch, "id": m.group(1), "plain": re.sub(r"\s+", " ", plain).strip(), "words": words(plain),
                          "lines": lines})
    return paras


def locate(paras, ocr_words, last=True):
    """The paragraph that holds the end (or the start) of the OCR'd words, matched by 4-word runs."""
    if len(ocr_words) < 4:
        return None
    probe = ocr_words[-30:] if last else ocr_words[:30]
    grams = {tuple(probe[i:i + 4]) for i in range(len(probe) - 3)}
    best, score = None, 0
    for k, p in enumerate(paras):
        w = p["words"]
        sc = sum(1 for i in range(len(w) - 3) if tuple(w[i:i + 4]) in grams)
        if sc > score:
            best, score = k, sc
    return best if score >= 2 else None


def crop_picture(img, pg, rotate=0, box=None):
    import numpy as np
    from PIL import Image
    W, H = img.size
    if box:
        # a hand-set box (fractions of the page) for layouts the automatic cut gets wrong: trim to its ink
        import numpy as np
        if len(box) > 4 and box[4]:
            # a 5th value (1) whites out printed words inside the box (text wrapped round the picture)
            sx, sy = W / pg["W"], H / pg["H"]
            img = img.copy()
            arr = np.asarray(img)
            for (l, t, r, bt) in pg["words"]:
                if (bt - t) < 0.05 * pg["H"]:
                    x0, y0, x1, y1 = max(0, int(l * sx) - 8), max(0, int(t * sy) - 8), int(r * sx) + 8, int(bt * sy) + 8
                    bgc = tuple(int(v) for v in np.percentile(arr[max(0, y0 - 12):y1 + 12, max(0, x0 - 12):x1 + 12].reshape(-1, 3), 90, axis=0))
                    img.paste(bgc, (x0, y0, x1, y1))
        for extra in box[5:]:
            # further values: [x0, y0, x1, y1] rectangles (page fractions) to white out (stray page numbers, words OCR missed)
            img = img.copy()
            img.paste(tuple(int(v) for v in np.percentile(np.asarray(img).reshape(-1, 3), 92, axis=0)),
                      (int(extra[0] * W), int(extra[1] * H), int(extra[2] * W), int(extra[3] * H)))
        pic = img.crop((int(box[0] * W), int(box[1] * H), int(box[2] * W), int(box[3] * H)))
        g = np.asarray(pic.convert("L"), dtype=np.float32)
        ink = g < np.percentile(g, 92) - 70
        rows, cols = np.where(ink.sum(1) > pic.width * 0.01)[0], np.where(ink.sum(0) > pic.height * 0.01)[0]
        pad = int(W * 0.01)
        pic = pic.crop((max(0, cols[0] - pad), max(0, rows[0] - pad), min(pic.width, cols[-1] + pad), min(pic.height, rows[-1] + pad)))
        return pic.rotate(rotate, expand=True) if rotate else pic
    sx, sy = W / pg["W"], H / pg["H"]
    a, b = picture_gap(pg)
    # Printed words (text beside or under the picture, the caption) are not picture: keep them out of the ink count.
    textmask = np.zeros((H, W), dtype=bool)
    for (l, t, r, bt) in pg["words"]:
        if (bt - t) < 0.05 * pg["H"]:
            textmask[max(0, int(t * sy) - 4):int(bt * sy) + 4, max(0, int(l * sx) - 4):int(r * sx) + 4] = True
    if sum(len(l["text"].split()) for l in pg["lines"] if wordy(l)) < 60:
        # A plate page (picture and a caption): the picture is the tallest run of inked rows.
        g = np.asarray(img.convert("L"), dtype=np.float32)
        ink = (g < np.percentile(g, 92) - 70) & ~textmask
        m = int(W * 0.05)
        ink[:, :m] = 0
        ink[:, -m:] = 0
        ink[: int(H * 0.02)] = 0
        ink[-int(H * 0.02):] = 0
        rows = ink.sum(1) > W * 0.01
        runs, start, gap = [], None, 0
        for y, r in enumerate(rows):
            if r:
                start = y if start is None else start
                end, gap = y, 0
            elif start is not None:
                gap += 1
                if gap > H * 0.012:
                    runs.append((start, end))
                    start = None
        if start is not None:
            runs.append((start, end))
        if runs:
            s0, e0 = max(runs, key=lambda r: r[1] - r[0])
            a, b = s0 / H - 0.005, e0 / H + 0.005
    top = max(0, int(a * H))
    box = img.crop((0, top, W, min(H, int(b * H))))
    g = np.asarray(box.convert("L"), dtype=np.float32)
    bg = np.percentile(g, 92)
    ink = g < bg - 70
    ink &= ~textmask[top:top + ink.shape[0]]
    m = int(W * 0.05)
    ink[:, :m] = 0
    ink[:, -m:] = 0
    rows, cols = np.where(ink.sum(1) > W * 0.004)[0], np.where(ink.sum(0) > ink.shape[0] * 0.01)[0]
    if len(rows) == 0 or len(cols) == 0:
        return None
    pad = int(W * 0.012)
    x0, x1 = max(0, cols[0] - pad), min(W, cols[-1] + pad)
    y0, y1 = max(0, rows[0] - pad), min(box.height, rows[-1] + pad)
    pic = box.crop((x0, y0, x1, y1))
    if rotate:
        pic = pic.rotate(rotate, expand=True)
    return pic


def caption_of(pg, b):
    """The OCR'd line(s) printed just under the picture."""
    H = pg["H"]
    caps = [l["text"] for l in pg["lines"] if b * H - 5 <= l["top"] <= b * H + 0.07 * H and len(l["text"]) > 3]
    cap = " ".join(caps[:2]).strip()
    cap = re.sub(r"\s+", " ", cap)
    return cap[:1] + cap[1:].lower() if cap.isupper() else cap


def phrase_in(p, paras=()):
    """A short run of words from the paragraph that liber-layers.py can find again: unique in its
    chapter, and inside one verse line."""
    others = [q["plain"] for q in paras if q["ch"] == p["ch"] and q["id"] != p["id"]]
    for src in (p["lines"] or [p["plain"]]):
        w = src.split()
        for n in (6, 8, 10):
            for i in range(0, max(1, len(w) - n + 1)):
                cand = " ".join(w[i:i + n])
                if cand in p["plain"] and not any(cand in o for o in others):
                    return cand
    return " ".join(p["plain"].split()[:12])


def build(book, entry_path, out):
    from PIL import Image
    book, out = Path(book), Path(out)
    entry = json.loads(Path(entry_path).read_text(encoding="utf-8"))
    sc = entry["scan"]
    item = sc["item"]
    pages = ocr_pages(item)
    paras = book_paragraphs(book)
    (out / "plates").mkdir(parents=True, exist_ok=True)
    rows, report = [], []
    for n in sc["pages"]:
        pg = pages[n]
        img = Image.open(get(f"https://archive.org/download/{item}/page/n{n}_w1600.jpg", CACHE / item / f"n{n}.jpg")).convert("RGB")
        pic = crop_picture(img, pg, int(sc.get("rotate", {}).get(str(n), 0)), sc.get("box", {}).get(str(n)))
        if pic is None:
            report.append((n, "no picture found"))
            continue
        a, b = picture_gap(pg)
        cap = sc.get("captions", {}).get(str(n)) or caption_of(pg, b)
        # Key: the words printed before the picture (this page above it, else the pages before).
        if str(n) in sc.get("at", {}):
            ch, phrase = sc["at"][str(n)]
        elif sc.get("key") == "caption":
            # Pictures captioned with the verse they show (Paton's Mariner): key to that stanza, and
            # caption with its first two lines as printed in this edition.
            hit = locate(paras, words(" ".join(l["text"] for l in pg["lines"])), last=False)
            if hit is None:
                report.append((n, "could not key: add it to \"at\""))
                continue
            p = paras[hit]
            ch, phrase = p["ch"], phrase_in(p, paras)
            if str(n) not in sc.get("captions", {}) and p["lines"]:
                cap = " / ".join(p["lines"][:2]).rstrip(",;:—")
        else:
            before = [l["text"] for l in pg["lines"] if l["bot"] <= a * pg["H"] + 3]
            body = before[1:] if before else []   # drop the running head
            k = n
            text_before = " ".join(body)
            while len(words(text_before)) < 12 and k > 0:
                k -= 1
                text_before = " ".join(l["text"] for l in pages[k]["lines"][1:]) + " " + text_before
            hit = locate(paras, words(text_before), last=True)
            if hit is None:
                after = [l["text"] for l in pg["lines"] if l["top"] >= b * pg["H"] + 0.07 * pg["H"]]
                hit = locate(paras, words(" ".join(after)), last=False)
            if hit is None:
                report.append((n, "could not key: add it to \"at\""))
                continue
            ch, phrase = paras[hit]["ch"], phrase_in(paras[hit], paras)
        name = f"{entry['slug'][:12].strip('-')}-n{n:03d}.jpg"
        pic.save(out / "plates" / name, quality=88)
        rows.append([ch, phrase, name, Path(name).stem, cap])
        report.append((n, ch, phrase, cap, f"{pic.width}x{pic.height}"))
    rows.sort(key=lambda r: (r[0], next((p["id"] for p in paras if p["ch"] == r[0] and r[1] in p["plain"]), "")))
    data = {"id": "plates", "title": "Illustrations", "description": sc["description"], "by": sc["by"],
            "ai": False, "licence": "public-domain", "plates": rows}
    (out / "plates.json").write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    for r in report:
        print(*r, sep=" | ")


def install(book, about):
    """Register the plates layer (on by default) and the Illustrations page in book.json."""
    book = Path(book)
    m = json.loads((book / "book.json").read_text(encoding="utf-8"))
    layer = {"id": "plates", "file": "layers/plates.json", "title": "Illustrations", "about": about, "on": True}
    m["layers"] = [l for l in m.get("layers", []) if l.get("id") != "plates"]
    m["layers"].insert(0, layer)
    m["extras"] = [x for x in m.get("extras", []) if x.get("file") != "illustrations.html"] + [{"file": "illustrations.html", "title": "Illustrations"}]
    keys = list(m)
    order = keys[:keys.index("chapters")] + [k for k in ("layers", "extras") if k in keys] + [k for k in keys[keys.index("chapters"):] if k not in ("layers", "extras")]
    m = {k: m[k] for k in order}
    (book / "book.json").write_text(json.dumps(m, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("installed plates layer and illustrations.html in", book / "book.json")


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "find":
        find(sys.argv[2])
    elif len(sys.argv) == 4 and sys.argv[1] == "install":
        install(*sys.argv[2:])
    elif len(sys.argv) == 5 and sys.argv[1] == "build":
        build(*sys.argv[2:])
    else:
        sys.exit(__doc__)
