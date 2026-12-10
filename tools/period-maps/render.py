"""Warp the Cary 1796 scan into a Web Mercator WebP for the story map's period view (python3 tools/period-maps/render.py)."""
import json, math, numpy as np
from PIL import Image
import os
HERE = os.path.dirname(os.path.abspath(__file__))
exec(open(os.path.join(HERE, 'fit.py')).read().split('for order')[0])
cx, cy, res = fit(G, 2)
src = np.asarray(Image.open(os.path.join(HERE, 'src', 'cary-1796-england-wales.jpg')).convert('RGB'))
H0, W0 = src.shape[:2]
W, S, E, N = -6.6, 49.85, 2.1, 56.1
x0, y0 = merc(S, W); x1, y1 = merc(N, E)
OW = 3000; OH = int(OW*(y1-y0)/(x1-x0))
xs = np.linspace(x0, x1, OW); ys = np.linspace(y1, y0, OH)
X, Y = np.meshgrid(xs, ys)
A = terms(X.ravel(), Y.ravel(), 2)
px = (A@cx).reshape(OH, OW); py = (A@cy).reshape(OH, OW)
# neatline (inner border of the printed sheet)
inside = (px > 100) & (px < 3770) & (py > 80) & (py < 4545)
# bilinear sample
pxc = np.clip(px, 0, W0-2); pyc = np.clip(py, 0, H0-2)
ix = pxc.astype(int); iy = pyc.astype(int); fx = (pxc-ix)[..., None]; fy = (pyc-iy)[..., None]
out = (src[iy, ix]*(1-fx)*(1-fy) + src[iy, ix+1]*fx*(1-fy) + src[iy+1, ix]*(1-fx)*fy + src[iy+1, ix+1]*fx*fy)
rgba = np.dstack([out.astype(np.uint8), (inside*255).astype(np.uint8)])
im = Image.fromarray(rgba, 'RGBA')
out_dir = os.path.join(HERE, '..', '..', 'books', 'pride-and-prejudice', 'map', '')
im.save(out_dir + 'period-cary-1796.webp', quality=70, method=6)
# Smaller copies for zoomed-out views: WebGL draws the big image without mipmaps, which shimmers.
for w, name in ((1500, 'period-cary-1796-m.webp'), (750, 'period-cary-1796-s.webp')):
    im.resize((w, round(OH * w / OW)), Image.LANCZOS).save(out_dir + name, quality=75, method=6)
print(OW, OH, [W, S, E, N])
json.dump({"W": W, "S": S, "E": E, "N": N}, open(os.path.join(HERE, 'bounds.json'), 'w'))
