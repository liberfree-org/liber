"""Fit a scanned map to Web Mercator from control points [name, px, py, lat, lon]. python3 fit.py [points.json]"""
import json, math, os, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
def merc(lat, lon):
    return lon*math.pi/180*6378137, math.log(math.tan(math.pi/4+lat*math.pi/360))*6378137
def terms(x, y, order=2):
    x=np.asarray(x)/1e6; y=np.asarray(y)/1e6
    t=[np.ones_like(x), x, y]
    if order>=2: t += [x*x, x*y, y*y]
    return np.stack(t, -1)
def fit(G, order=2):
    M = np.array([merc(g[3], g[4]) for g in G]); P = np.array([[g[1], g[2]] for g in G], float)
    A = terms(M[:,0], M[:,1], order)
    cx = np.linalg.lstsq(A, P[:,0], rcond=None)[0]; cy = np.linalg.lstsq(A, P[:,1], rcond=None)[0]
    return cx, cy, np.hypot(A@cx-P[:,0], A@cy-P[:,1])
if __name__ == "__main__":
    G = json.load(open(os.path.join(HERE, sys.argv[1] if len(sys.argv) > 1 else "control-points.json")))
    for order in (1, 2):
        cx, cy, res = fit(G, order)
        print("order", order, "rms px", round(float(np.sqrt((res**2).mean())), 1))
        for g, r in sorted(zip(G, res), key=lambda z: -z[1])[:4]: print("  ", g[0], round(float(r)))
