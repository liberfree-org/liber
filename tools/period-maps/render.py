"""Warp scanned period maps into Web Mercator WebP images for the story map's 1796 view.
python3 tools/period-maps/render.py [sheet-id ...]   (sheets in sheets.json; prints bounds for places.json)"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageFilter
from fit import HERE, merc, terms, fit
OUT = os.path.join(HERE, "..", "..", "books", "pride-and-prejudice", "map")
# Another book's sheets: render.py path/to/sheets.json [sheet-id ...]. Paths in it ("src", "points")
# are relative to that file; "out" is the book's map folder, relative to the repository root.
SHEETS_FILE = sys.argv.pop(1) if len(sys.argv) > 1 and sys.argv[1].endswith(".json") else os.path.join(HERE, "sheets.json")
BASE = os.path.dirname(os.path.abspath(SHEETS_FILE))
SHEETS = json.load(open(SHEETS_FILE))

def unmerc(x, y):
    return math.degrees(x/6378137), math.degrees(2*math.atan(math.exp(y/6378137)) - math.pi/2)

def render(sid, s):
    G = json.load(open(os.path.join(BASE, s["points"])))
    cx, cy, res = fit(G, 2)
    Image.MAX_IMAGE_PIXELS = None
    src = np.asarray(Image.open(os.path.join(BASE, "src", s["src"])).convert("RGB"))
    out_dir = os.path.join(HERE, "..", "..", s["out"]) if s.get("out") else OUT
    H0, W0 = src.shape[:2]
    nx0, ny0, nx1, ny1 = s["neatline"]
    if "bounds" in s:
        W, S, E, N = s["bounds"]
    else:  # bounds = where the neatline's corners and edges land, found by inverting the fit numerically
        # search only near the control points: a quadratic fit folds back on itself far outside them
        la = [g[3] for g in G]; lo = [g[4] for g in G]; m = 0.45
        lons = np.linspace(min(lo)-m, max(lo)+m, 900); lats = np.linspace(min(la)-m*0.6, max(la)+m*0.6, 900)
        LX, LY = np.meshgrid([merc(0, l)[0] for l in lons], [merc(a, 0)[1] for a in lats])
        A = terms(LX.ravel(), LY.ravel(), 2); px = A@cx; py = A@cy
        ok = (px >= nx0) & (px <= nx1) & (py >= ny0) & (py <= ny1)
        X, Y = LX.ravel()[ok], LY.ravel()[ok]
        W, S = unmerc(X.min(), Y.min()); E, N = unmerc(X.max(), Y.max())
        W, S, E, N = [round(v, 4) for v in (W, S, E, N)]
    x0, y0 = merc(S, W); x1, y1 = merc(N, E)
    OW = s["width"]; OH = int(OW*(y1-y0)/(x1-x0))
    X, Y = np.meshgrid(np.linspace(x0, x1, OW), np.linspace(y1, y0, OH))
    A = terms(X.ravel(), Y.ravel(), 2)
    px = (A@cx).reshape(OH, OW); py = (A@cy).reshape(OH, OW)
    inside = ((px > nx0) & (px < nx1) & (py > ny0) & (py < ny1)).astype(np.uint8)*255
    alpha = Image.fromarray(inside).filter(ImageFilter.GaussianBlur(3))  # soft edge where sheets overlap
    pxc = np.clip(px, 0, W0-2); pyc = np.clip(py, 0, H0-2)
    ix = pxc.astype(int); iy = pyc.astype(int); fx = (pxc-ix)[..., None]; fy = (pyc-iy)[..., None]
    out = src[iy, ix]*(1-fx)*(1-fy) + src[iy, ix+1]*fx*(1-fy) + src[iy+1, ix]*(1-fx)*fy + src[iy+1, ix+1]*fx*fy
    im = Image.fromarray(np.dstack([out.astype(np.uint8), np.asarray(alpha)]), "RGBA")
    im.save(os.path.join(out_dir, f"period-{sid}.webp"), quality=70, method=6)
    for w, tag in zip(s.get("sizes", []), ("m", "s")):  # WebGL has no mipmaps for one big image: smaller copies stop shimmer
        im.resize((w, round(OH*w/OW)), Image.LANCZOS).save(os.path.join(out_dir, f"period-{sid}-{tag}.webp"), quality=75, method=6)
    rms = float(np.sqrt((res**2).mean()))
    print(sid, OW, OH, "rms px", round(rms, 1), "bounds", [W, S, E, N])
    return [W, S, E, N]

if __name__ == "__main__":
    ids = sys.argv[1:] or list(SHEETS)
    json.dump({sid: render(sid, SHEETS[sid]) for sid in ids}, open(os.path.join(BASE, "bounds.json" if BASE == HERE else "period-bounds.json"), "w"), indent=1)
