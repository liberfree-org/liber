"""Fit the Cary 1796 scan to Web Mercator from control points [name, px, py, lat, lon]. Prints residuals."""
import os
HERE = os.path.dirname(os.path.abspath(__file__))
import json, math, numpy as np
G = json.load(open(os.path.join(HERE, 'control-points.json')))
def merc(lat, lon):
    return lon*math.pi/180*6378137, math.log(math.tan(math.pi/4+lat*math.pi/360))*6378137
def terms(x, y, order=2):
    x=np.asarray(x)/1e6; y=np.asarray(y)/1e6
    t=[np.ones_like(x), x, y]
    if order>=2: t += [x*x, x*y, y*y]
    if order>=3: t += [x**3, x*x*y, x*y*y, y**3]
    return np.stack(t, -1)
def fit(G, order):
    M = np.array([merc(g[3], g[4]) for g in G]); P = np.array([[g[1], g[2]] for g in G], float)
    A = terms(M[:,0], M[:,1], order)
    cx = np.linalg.lstsq(A, P[:,0], rcond=None)[0]; cy = np.linalg.lstsq(A, P[:,1], rcond=None)[0]
    res = np.hypot(A@cx-P[:,0], A@cy-P[:,1])
    return cx, cy, res
for order in (1,2,3):
    cx, cy, res = fit(G, order)
    print('order', order, 'rms px', round(float(np.sqrt((res**2).mean())),1))
cx, cy, res = fit(G, 2)
for g, r in sorted(zip(G, res), key=lambda z: -z[1])[:10]: print(' ', g[0], round(float(r)))
