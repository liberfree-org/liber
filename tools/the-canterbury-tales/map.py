"""Draw "The Weye to Caunterbury", the old-style map of the pilgrims' road, as an SVG page.

New artwork for this edition (Claude, AI). Every place sits at its true position in Web Mercator, so the
same picture is both a plate and the "Pilgrims' map" view under the interactive map's pins. The shoreline is
drawn by hand to look like an early engraved map, with Thanet still an island, as it was in Chaucer's day.

    python3 tools/the-canterbury-tales/map.py <fonts-folder> <portraits-folder> out.html
    node tools/the-canterbury-tales/map-render.mjs out.html map.png

Fonts (SIL Open Font License, npm @fontsource packages): UnifrakturMaguntia, IM Fell English.
"""
import base64
import io
import math
import random
import sys
from pathlib import Path

W, H = 3984, 2204
B = (-0.46, 51.03, 1.51, 51.713)          # west, south, east, north
my = lambda la: math.log(math.tan(math.pi / 4 + math.radians(la) / 2))
X = lambda lo: (lo - B[0]) / (B[2] - B[0]) * W
Y = lambda la: (my(B[3]) - my(la)) / (my(B[3]) - my(B[1])) * H
R = random.Random(1392)

# ---- shoreline (lon, lat), hand-drawn -------------------------------------------------------------
NORTH = [(.370, 51.452), (.42, 51.456), (.447, 51.474), (.452, 51.498), (.49, 51.512), (.55, 51.513), (.62, 51.514), (.645, 51.535), (.72, 51.536),
         (.79, 51.522), (.83, 51.545), (.93, 51.60), (.90, 51.622), (.95, 51.632), (.945, 51.69), (.93, 51.75)]
SOUTH = [(1.02, 51.0), (1.03, 51.045), (1.09, 51.066), (1.19, 51.078), (1.25, 51.10), (1.32, 51.122), (1.375, 51.14), (1.403, 51.19), (1.405, 51.225), (1.375, 51.262),
         (1.35, 51.283), (1.335, 51.298), (1.325, 51.306), (1.285, 51.313), (1.24, 51.328), (1.213, 51.345), (1.205, 51.366), (1.195, 51.379), (1.13, 51.372), (1.08, 51.369), (1.025, 51.363),
         (.985, 51.347), (.93, 51.343), (.88, 51.339), (.83, 51.342), (.78, 51.349), (.745, 51.366), (.715, 51.388), (.70, 51.402), (.65, 51.397), (.60, 51.398), (.56, 51.393),
         (.535, 51.391), (.522, 51.399), (.512, 51.392), (.506, 51.394), (.518, 51.407), (.538, 51.401), (.56, 51.403), (.60, 51.410), (.65, 51.412), (.69, 51.424),
         (.722, 51.443), (.722, 51.459), (.69, 51.466), (.64, 51.480), (.57, 51.487), (.50, 51.492), (.472, 51.474), (.457, 51.456), (.42, 51.444), (.370, 51.446)]
SHEPPEY = [(.745, 51.445), (.80, 51.434), (.87, 51.424), (.93, 51.411), (.957, 51.388), (.955, 51.369), (.90, 51.358), (.84, 51.358), (.79, 51.367), (.755, 51.383), (.738, 51.405), (.733, 51.428)]
THANET = [(1.222, 51.378), (1.30, 51.383), (1.38, 51.393), (1.43, 51.397), (1.449, 51.376), (1.447, 51.355), (1.42, 51.328), (1.375, 51.322), (1.35, 51.311), (1.305, 51.321), (1.255, 51.337), (1.232, 51.352)]
THAMES = [(-.48, 51.41), (-.43, 51.405), (-.39, 51.392), (-.345, 51.408), (-.308, 51.412), (-.318, 51.445), (-.292, 51.470), (-.24, 51.482), (-.215, 51.488), (-.19, 51.470), (-.17, 51.481), (-.13, 51.486), (-.122, 51.500), (-.108, 51.509), (-.088, 51.508), (-.070, 51.503), (-.045, 51.507), (-.030, 51.505),
          (-.027, 51.490), (-.008, 51.484), (.004, 51.494), (.004, 51.505), (.035, 51.495), (.066, 51.497), (.09, 51.508), (.13, 51.508), (.165, 51.490), (.19, 51.478), (.24, 51.472),
          (.265, 51.463), (.29, 51.454), (.32, 51.465), (.340, 51.453), (.372, 51.449)]
RIVERS = {
    "medway": [(.508, 51.393), (.500, 51.386), (.475, 51.375), (.455, 51.350), (.462, 51.325), (.485, 51.303), (.518, 51.272), (.49, 51.243), (.42, 51.22), (.33, 51.195), (.275, 51.193), (.18, 51.178), (.10, 51.165)],
    "stour": [(1.225, 51.333), (1.19, 51.322), (1.135, 51.305), (1.082, 51.281), (1.03, 51.262), (.97, 51.235), (.945, 51.188), (.875, 51.147), (.80, 51.16)],
    "derent": [(.215, 51.472), (.216, 51.447), (.222, 51.40), (.205, 51.37), (.185, 51.33), (.18, 51.29), (.10, 51.275)],
    "lea": [(.004, 51.507), (-.022, 51.53), (-.045, 51.58), (-.025, 51.65), (0, 51.72)],
    "roding": [(.092, 51.511), (.06, 51.56), (.085, 51.62), (.15, 51.72)],
    "ravens": [(-.02, 51.483), (-.02, 51.45), (.005, 51.41)],
    "crouch": [(.945, 51.627), (.80, 51.632), (.66, 51.620), (.55, 51.60)],
}
ROAD = [(-.089, 51.503), (-.084, 51.495), (-.072, 51.487), (-.040, 51.476), (-.020, 51.474), (.010, 51.472), (.07, 51.469), (.11, 51.463), (.150, 51.455), (.178, 51.451), (.217, 51.446),
        (.27, 51.436), (.32, 51.428), (.39, 51.417), (.44, 51.410), (.488, 51.397), (.504, 51.389), (.55, 51.375), (.61, 51.363), (.668, 51.352), (.735, 51.340), (.80, 51.326), (.875, 51.313),
        (.945, 51.297), (.985, 51.292), (1.048, 51.284), (1.080, 51.280)]

# name, lon, lat, size (3 city, 2 town, 1 village), label dx, dy, anchor
TOWNS = [
    ("Westmynstre", -.142, 51.5015, 2, -74, 12, "end"), ("Stratford atte Bowe", -.004, 51.541, 1, -10, -46, "middle"), ("Berkyng", .088, 51.548, 1, 28, 4, "start"),
    ("Rumford", .183, 51.575, 1, 0, -40, "middle"), ("Burntwode", .30, 51.62, 1, 0, -40, "middle"), ("Waltham", -.01, 51.687, 1, 30, 4, "start"), ("Hornedon", .405, 51.525, 1, 0, -40, "middle"),
    ("Hadleye", .605, 51.552, 1, 0, -40, "middle"), ("Bilrykay", .42, 51.628, 1, 0, -40, "middle"), ("Rocheford", .705, 51.582, 1, 0, -40, "middle"), ("Maldoun", .68, 51.69, 1, 30, 4, "start"),
    ("Kyngestoun", -.30, 51.418, 1, 34, 6, "start"), ("Wyndesore", -.40, 51.478, 1, 0, 46, "middle"), ("Uxbrigge", -.40, 51.555, 1, 0, 46, "middle"), ("Seint Albans", -.34, 51.68, 2, 0, 60, "middle"), ("Barnet", -.19, 51.65, 1, 0, 46, "middle"), ("Gyldeforde", -.40, 51.235, 2, 40, 58, "middle"), ("Reygate", -.20, 51.245, 1, 0, 46, "middle"), ("Eltham", .055, 51.437, 1, 0, 46, "middle"), ("Croydoun", -.10, 51.372, 1, 0, 46, "middle"), ("Bromlegh", .015, 51.395, 1, 0, 46, "middle"), ("Otteford", .19, 51.312, 1, 30, 6, "start"),
    ("Sevenok", .19, 51.268, 1, 0, 46, "middle"), ("Tonebrigge", .275, 51.200, 2, 0, 56, "middle"), ("Wrotham", .309, 51.309, 1, 30, 8, "start"), ("Mallynge", .41, 51.292, 1, 0, 46, "middle"),
    ("Maydestone", .532, 51.272, 2, 46, 10, "start"), ("Aylesforde", .478, 51.318, 1, 28, -18, "start"), ("Ledes", .625, 51.247, 1, 0, 46, "middle"), ("Lenham", .72, 51.238, 1, 28, 6, "start"),
    ("Charryng", .815, 51.200, 1, 0, 46, "middle"), ("Asshetesford", .875, 51.137, 2, 0, 58, "middle"), ("Wy", .94, 51.193, 1, 30, 6, "start"), ("Chilham", .962, 51.240, 1, -30, 12, "end"),
    ("Cranebroke", .537, 51.097, 1, 0, 46, "middle"), ("Gravesende", .371, 51.4385, 1, 34, -30, "start"),
    ("Clyve", .49, 51.462, 1, 28, 4, "start"), ("Mynstre in Shepeye", .815, 51.418, 1, 0, 48, "middle"), ("Quenesburgh", .752, 51.418, 1, -26, 36, "end"), ("Whitstaple", 1.025, 51.354, 1, -8, -58, "middle"),
    ("Feversham", .892, 51.327, 1, 0, -54, "middle"), ("Reculver", 1.19, 51.366, 1, -4, -56, "end"), ("Mynstre", 1.318, 51.343, 1, 26, 8, "start"),
    ("Mergate", 1.385, 51.380, 1, -30, 4, "end"), ("Sandwych", 1.337, 51.272, 2, -46, 14, "end"), ("Dele", 1.39, 51.222, 1, -28, 6, "end"), ("Dovorre", 1.31, 51.136, 2, -46, -4, "end"),
    ("Folkestane", 1.175, 51.092, 1, 0, -40, "middle"), ("Hethe", 1.08, 51.080, 1, -28, 4, "end"), ("Wyngeham", 1.215, 51.272, 1, 0, 44, "middle"),
]
# the road: name in Skeat's spelling where Chaucer names it, lon, lat, size, dx, dy, anchor, gloss, named by Chaucer?
STOPS = [
    ("Southwerk", -.086, 51.4985, 2, -70, 62, "end", "the Tabard", True), ("Watering of seint Thomas", -.072, 51.4865, 0, -24, 112, "end", "the firste lot is drawe", True),
    ("Depeford", -.020, 51.474, 1, 0, 72, "middle", "half-way pryme", True), ("Grenewich", -.002, 51.4805, 1, 26, -34, "start", "", True),
    ("Shetereshelde", .07, 51.468, 0, 10, -34, "start", "", False), ("Dertford", .217, 51.446, 1, -4, 66, "middle", "the firste nyght", False), ("Gaddes Hille", .44, 51.41, 0, -34, 44, "middle", "", False),
    ("Rouchestre", .504, 51.387, 2, 12, 86, "middle", "Lo! Rouchestre stant heer faste by", True), ("Sidingborne", .735, 51.339, 1, 0, 66, "middle", "", True),
    ("Osprynge", .872, 51.312, 1, -66, 66, "end", "the thridde nyght", False), ("Boghton under Blee", .945, 51.297, 1, -10, 78, "middle", "", True),
    ("Bob-up-and-doun", 1.048, 51.285, 0, 20, 132, "middle", "", True),
]
RIDERS = [("knight", -.265, 51.565, 330), ("miller", -.17, 51.418, 235), ("reeve", .125, 51.395, 235), ("wife", .345, 51.372, 250), ("monk", .583, 51.44, 0), ("summoner", .725, 51.290, 225),
          ("canonsyeoman", .822, 51.252, 235), ("manciple", 1.20, 51.225, 260)]


def pt(p):
    return f"{X(p[0]):.1f} {Y(p[1]):.1f}"


def curve(ps, close=False, rough=0):
    """A Catmull-Rom spline through the points, with a little hand wobble between them."""
    q = [(X(a), Y(b)) for a, b in ps]
    if rough:
        out = []
        n = len(q)
        for i in range(n if close else n - 1):
            a, b = q[i], q[(i + 1) % n]
            d = math.dist(a, b)
            out.append(a)
            for k in range(1, max(1, int(d / 26))):
                t = k / max(1, int(d / 26))
                nx, ny = (b[1] - a[1]) / d, (a[0] - b[0]) / d
                r = R.uniform(-rough, rough)
                out.append((a[0] + (b[0] - a[0]) * t + nx * r, a[1] + (b[1] - a[1]) * t + ny * r))
        if not close:
            out.append(q[-1])
        q = out
    n = len(q)
    g = (lambda i: q[i % n]) if close else (lambda i: q[max(0, min(n - 1, i))])
    s = f"M{q[0][0]:.1f} {q[0][1]:.1f}"
    for i in range(n if close else n - 1):
        p0, p1, p2, p3 = g(i - 1), g(i), g(i + 1), g(i + 2)
        s += f"C{p1[0] + (p2[0] - p0[0]) / 6:.1f} {p1[1] + (p2[1] - p0[1]) / 6:.1f} {p2[0] - (p3[0] - p1[0]) / 6:.1f} {p2[1] - (p3[1] - p1[1]) / 6:.1f} {p2[0]:.1f} {p2[1]:.1f}"
    return s + ("Z" if close else "")


INK = "#4a2f1b"


def church(x, y, s=1.0, spire=True):
    roof = "#a8452f"
    p = f'<g transform="translate({x:.1f} {y:.1f}) scale({s})" stroke="{INK}" stroke-width="2" stroke-linejoin="round">'
    p += f'<path d="M-2 0V-16L8 -24L26 -24L26 0Z" fill="#f3e6c4"/><path d="M-2 -16L6 -27H28L26 -16Z" fill="{roof}"/><path d="M-14 0V-26H-2V0Z" fill="#fbf1d6"/>'
    p += f'<path d="M-16 -26L-8 {-50 if spire else -38}L0 -26Z" fill="{roof}"/><path d="M-8 {-50 if spire else -38}v-8m-4 4h8" fill="none"/><path d="M8 0v-8m8 8v-8" fill="none"/>'
    return p + "</g>"


def house(x, y, s=1.0, c="#c56a45"):
    return (f'<g transform="translate({x:.1f} {y:.1f}) scale({s})" stroke="{INK}" stroke-width="2" stroke-linejoin="round"><path d="M-9 0V-11H9V0Z" fill="#f6ebcd"/>'
            f'<path d="M-12 -10L-5 -22H8L12 -10Z" fill="{c}"/><path d="M-2 0v-7h4v7" fill="{INK}"/></g>')


def tower(x, y, w, h, c="#ece0c2", flag=False):
    m = w / 5
    top = "".join(f"M{x + i * m:.1f} {y - h:.1f}v-7h{m:.1f}v7" for i in (0, 2, 4))
    s = f'<path d="M{x} {y}V{y - h}H{x + w}V{y}Z{top}" fill="{c}" stroke="{INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M{x + w / 2} {y - h * .62}v{h * .18}" stroke="{INK}" stroke-width="3"/>'
    if flag:
        s += f'<path d="M{x + w / 2} {y - h - 6}v-26l20 7l-20 7" fill="#b3402b" stroke="{INK}" stroke-width="2"/>'
    return s


def town(x, y, size):
    if size == 0:
        return ""
    s = ""
    if size == 1:
        return house(x - 16, y + 1, .95) + church(x + 6, y + 2, .82) + house(x + 27, y + 5, .85, "#b98348")
    for i, dx in enumerate((-40, -20, 24, 44)):
        s += house(x + dx, y - 4 + (i % 2) * 5, .95, ("#c56a45", "#b98348")[i % 2])
    s += church(x + 2, y - 2, 1.12)
    s += f'<path d="M{x - 56} {y + 12}V{y - 2}q56 12 112 0V{y + 12}q-56 13 -112 0Z" fill="#e9dcbb" stroke="{INK}" stroke-width="2.2"/>' + tower(x - 64, y + 15, 16, 26) + tower(x + 48, y + 15, 16, 26) + tower(x - 8, y + 20, 16, 22)
    return s


def london():
    x, y = X(-.100), Y(51.5155)
    s = ""
    for i in range(15):
        s += house(x - 92 + i * 14 + R.uniform(-3, 3), y - 6 + (i % 3) * 9, .95, ("#c56a45", "#b98348", "#a8452f")[i % 3])
    for dx in (-78, 48, 76):
        s += church(x + dx, y - 14, .8)
    # Old St Paul's: long nave and the great spire
    s += (f'<g transform="translate({x - 18} {y - 6})" stroke="{INK}" stroke-width="2.4" stroke-linejoin="round"><path d="M-46 0V-34H50V0Z" fill="#fbf1d6"/><path d="M-50 -33L-42 -50H46L54 -33Z" fill="#8f98a0"/>'
          f'<path d="M-12 -48V-76H14V-48Z" fill="#fbf1d6"/><path d="M-15 -76L1 -160L17 -76Z" fill="#8f98a0"/><path d="M1 -160v-16m-6 7h12" fill="none"/>' + "".join(f'<path d="M{k} -6v-16q4 -7 8 0v16" fill="#5d7f93"/>' for k in range(-40, 44, 14)) + "</g>")
    s += tower(x + 112, y + 20, 38, 50, "#f5ead0", True) + tower(x + 100, y + 24, 14, 34) + tower(x + 148, y + 24, 14, 34)
    s += f'<path d="M{x - 112} {y + 22}V{y + 8}q100 16 206 0V{y + 22}q-106 14 -206 0Z" fill="#e9dcbb" stroke="{INK}" stroke-width="2.2"/>' + tower(x - 120, y + 26, 16, 28) + tower(x - 50, y + 32, 16, 24) + tower(x + 30, y + 32, 16, 24)
    return s


def canterbury():
    x, y = X(1.112), Y(51.2775)
    s = "".join(house(x + dx, y + 2 + (i % 2) * 8, 1.0, ("#c56a45", "#b98348")[i % 2]) for i, dx in enumerate((-98, -80, -62, 66, 84, 102)))
    s += (f'<g transform="translate({x} {y})" stroke="{INK}" stroke-width="2.4" stroke-linejoin="round"><path d="M-58 0V-44H62V0Z" fill="#fff6dc"/><path d="M-62 -43L-52 -62H56L66 -43Z" fill="#6f8794"/>'
          '<path d="M-60 0V-92H-36V0Z" fill="#fff6dc"/><path d="M-60 -92l4 -14l4 14m4 0l4 -14l4 14" fill="#fff6dc"/><path d="M-6 -60V-128H26V-60Z" fill="#fff6dc"/><path d="M-6 -128l4 -20l5 20m14 0l5 -20l4 20m-23 0l5 -13l4 13" fill="#d9a93b"/>'
          + "".join(f'<path d="M{k} -7v-22q5 -9 10 0v22" fill="#5d7f93"/>' for k in range(-28, 56, 17)) + '<path d="M2 -72v-34q8 -12 16 0v34Z" fill="#5d7f93"/><circle cx="-48" cy="-60" r="7" fill="#5d7f93"/></g>')
    s += f'<path d="M{x - 122} {y + 30}V{y + 12}q122 20 244 0V{y + 30}q-122 19 -244 0Z" fill="#e9dcbb" stroke="{INK}" stroke-width="2.4"/>' + tower(x - 134, y + 34, 20, 40, flag=True) + tower(x - 58, y + 42, 18, 30) + tower(x + 38, y + 42, 18, 30) + tower(x + 112, y + 34, 20, 38)
    return s


def hill(x, y, s):
    w, h = 34 * s, 22 * s
    hat = "".join(f"M{x + w * (.18 + .13 * i):.1f} {y - h * (.92 - .2 * i):.1f}l{5 * s:.1f} {9 * s:.1f}" for i in range(5))
    return f'<path d="M{x - w:.1f} {y:.1f}Q{x - w * .45:.1f} {y - h * 1.5:.1f} {x + w * .05:.1f} {y - h:.1f}Q{x + w * .5:.1f} {y - h * .8:.1f} {x + w:.1f} {y:.1f}" fill="#d9c58a" fill-opacity=".85" stroke="{INK}" stroke-width="2"/><path d="{hat}" stroke="{INK}" stroke-width="1.6" fill="none" opacity=".75"/>'


def tree(x, y, s):
    return (f'<path d="M{x:.1f} {y:.1f}v{-9 * s:.1f}" stroke="{INK}" stroke-width="2.4"/><path d="M{x - 9 * s:.1f} {y - 9 * s:.1f}q{-5 * s:.1f} {-9 * s:.1f} {4 * s:.1f} {-12 * s:.1f}q{5 * s:.1f} {-9 * s:.1f} {11 * s:.1f} {-1 * s:.1f}q{9 * s:.1f} {3 * s:.1f} {3 * s:.1f} {13 * s:.1f}Z"'
            f' fill="{R.choice(["#7f9355", "#8a9c5e", "#6f8549"])}" stroke="{INK}" stroke-width="1.7"/>')


def ship(x, y, s, flip=1):
    return (f'<g transform="translate({x} {y}) scale({s * flip} {s})" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"><path d="M-60 0Q-50 34 -10 36H26Q56 34 66 -6L48 -4Q44 8 26 8H-22Q-40 8 -44 -6Z" fill="#b98348"/>'
            '<path d="M2 8V-96" stroke-width="4"/><path d="M-36 -78Q-26 -44 -36 -14Q2 2 42 -14Q54 -46 42 -78Q2 -66 -36 -78Z" fill="#fbf1d6"/><path d="M-2 -74V-8M-34 -48Q2 -36 50 -48" stroke="#b3402b" stroke-width="9" fill="none"/><path d="M2 -96l30 -8l-30 -9Z" fill="#b3402b"/>'
            '<path d="M-74 42q10 -9 20 0t20 0t20 0t20 0t20 0t20 0t20 0" fill="none" stroke="#54737c"/></g>')


def compass(x, y, r):
    s = f'<g transform="translate({x} {y})" stroke="{INK}" stroke-width="2.2">' + "".join(f'<path d="M0 0L{math.cos(a) * 1500:.0f} {math.sin(a) * 1500:.0f}" stroke-width="1.1" opacity=".3"/>' for a in [math.pi / 8 * k for k in range(16)])
    s += f'<circle r="{r}" fill="#f4e8c8"/><circle r="{r * .84}" fill="none"/>'
    for k in range(16):
        a, L, w = k * 22.5, r * (1.18 if k % 4 == 0 else .92 if k % 2 == 0 else .7), r * (.17 if k % 4 == 0 else .13 if k % 2 == 0 else .07)
        s = s + f'<g transform="rotate({a})"><path d="M0 0L{-w:.1f} {-w * 1.4:.1f}L0 {-L:.1f}Z" fill="{["#b3402b", "#2f5d74", "#c8992e"][0 if k % 4 == 0 else 1 if k % 2 == 0 else 2]}"/><path d="M0 0L{w:.1f} {-w * 1.4:.1f}L0 {-L:.1f}Z" fill="#fbf1d6"/></g>'
    s += f'<circle r="{r * .12}" fill="#c8992e"/></g>'
    for t, dx, dy in (("North", 0, -r * 1.27), ("South", 0, r * 1.45), ("Est", r * 1.4, 10), ("West", -r * 1.45, 10)):
        s += f'<text x="{x + dx}" y="{y + dy}" class="f" font-size="34" text-anchor="middle">{t}</text>'
    return s


def rider(name, folder, x, y, h):
    from PIL import Image, ImageFilter
    im = Image.open(Path(folder) / f"{name}.jpg").convert("RGB")
    box = CROPS.get(name)
    if box:
        im = im.crop([int(v * (im.width if i % 2 == 0 else im.height)) for i, v in enumerate(box)])
    if name in WIPE:      # stray words of the manuscript beside the rider
        a, b_, c, d = WIPE[name]
        im.paste((255, 255, 255), (int(a * im.width), int(b_ * im.height), int(c * im.width), int(d * im.height)))
    im.thumbnail((560, 700))
    # the vellum behind the rider becomes white, so "multiply" leaves only the figure on the map
    g = im.convert("L")
    bg = sorted(g.resize((60, 60)).tobytes())[int(3600 * .62)]
    lo = 26
    im = im.point([max(0, min(255, int((v - lo) * 255 / (bg * .90 - lo)))) for v in range(256)] * 3)
    from PIL import ImageDraw
    m = Image.new("L", im.size, 0)
    pad = int(im.width * .09)
    ImageDraw.Draw(m).rounded_rectangle((pad, pad, im.width - pad, im.height - pad), pad * 2, fill=255)
    im = Image.composite(im, Image.new("RGB", im.size, "white"), m.filter(ImageFilter.GaussianBlur(pad * .45)))
    b = io.BytesIO()
    im.save(b, "JPEG", quality=90)
    w = h * im.width / im.height
    return f'<image href="data:image/jpeg;base64,{base64.b64encode(b.getvalue()).decode()}" x="{x - w / 2:.0f}" y="{y - h / 2:.0f}" width="{w:.0f}" height="{h:.0f}" style="mix-blend-mode:multiply"/>'


CROPS = {"wife": (.06, .06, 1, 1), "reeve": (.04, .06, .80, .90), "manciple": (.0, .0, .98, .95), "canonsyeoman": (0, .0, 1, .96), "summoner": (.10, .10, .92, .92), "miller": (.10, 0, .92, .96)}

WIPE = {"wife": (0, 0, .36, .22), "summoner": (0, 0, .36, .20)}


def main(fonts, portraits, out):
    f64 = lambda n: base64.b64encode(next(Path(fonts).rglob(n)).read_bytes()).decode()
    css = "".join(f"@font-face{{font-family:{n};font-style:{st};src:url(data:font/woff2;base64,{f64(f)})}}" for n, st, f in (
        ("Unif", "normal", "unifrakturmaguntia-latin-400-normal.woff2"), ("Fell", "normal", "im-fell-english-latin-400-normal.woff2"), ("Fell", "italic", "im-fell-english-latin-400-italic.woff2")))
    css += "body{margin:0}.u{font-family:Unif;fill:#3a2313}.f{font-family:Fell;fill:#4a2f1b}.i{font-family:Fell;font-style:italic;fill:#4a2f1b}.halo{paint-order:stroke;stroke:#f0e2bc;stroke-width:6px;stroke-linejoin:round}.sea{fill:#2f5663}.red{fill:#9c2a1c}"
    ns, ss = curve(NORTH, rough=5), curve(SOUTH, rough=6)
    sea = ns + f"L{W + 80} {-80}L{W + 80} {H + 80}L" + ss[1:] + "Z"
    isles = curve(SHEPPEY, True, 5) + curve(THANET, True, 5)
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}"><defs>'
         '<filter id="paper" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".0035 .005" numOctaves="4" seed="8"/><feColorMatrix values="0 0 0 0 .45  0 0 0 0 .28  0 0 0 0 .10  0 0 0 1.5 -.62"/></filter>'
         '<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .3  0 0 0 0 .18  0 0 0 0 .06  0 0 0 .55 -.24"/></filter>'
         '<filter id="hand" x="-2%" y="-2%" width="104%" height="104%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="5" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="5"/></filter>'
         f'<clipPath id="seaclip"><path d="{sea}"/></clipPath><radialGradient id="vig" cx=".5" cy=".5" r=".75"><stop offset=".62" stop-color="#5a3412" stop-opacity="0"/><stop offset="1" stop-color="#5a3412" stop-opacity=".42"/></radialGradient></defs><style>{css}</style>',
         f'<rect width="{W}" height="{H}" fill="#eedfb6"/>']
    # county washes
    o.append(f'<path d="{curve(THAMES + NORTH[1:])}L{W} -50L-50 -50L-50 {Y(51.49)}Z" fill="#dfe0ae" opacity=".55"/><path d="M{X(-.02):.0f} {Y(51.483):.0f}L{X(.03):.0f} {Y(51.40):.0f}L{X(.05):.0f} {Y(51.29):.0f}L{X(.04):.0f} {Y(51.14):.0f}L{X(.06):.0f} {H + 40}L-40 {H + 40}L-40 {Y(51.49):.0f}Z" fill="#e6bfa0" opacity=".38"/>')
    # sea, with engraver's water lines
    o.append(f'<path d="{sea}" fill="#c3d3c4"/><g clip-path="url(#seaclip)" filter="url(#hand)" fill="none">')
    for w, op in ((120, .10), (92, .14), (66, .18), (42, .24), (20, .34)):
        for p in (ns, ss, isles):
            o.append(f'<path d="{p}" stroke="#4f7f86" stroke-opacity="{op}" stroke-width="{w}"/>')
    for _ in range(330):
        x, y = R.uniform(X(.55), W), R.uniform(0, H)
        o.append(f'<path d="M{x:.0f} {y:.0f}q7 -7 14 0t14 0" stroke="#4f7f86" stroke-opacity=".5" stroke-width="1.8"/>')
    o.append("</g>")
    o.append(f'<g filter="url(#hand)"><path d="{isles}" fill="#eedfb6" stroke="{INK}" stroke-width="4"/><path d="{ns}" fill="none" stroke="{INK}" stroke-width="4"/><path d="{ss}" fill="none" stroke="{INK}" stroke-width="4"/>')
    for k, r in RIVERS.items():
        n = len(r)
        for i in range(n - 1):
            w = (13 if k in ("medway", "stour") else 9) * (1 - i / n * .65)
            o.append(f'<path d="{curve(r)}" pathLength="{n - 1}" stroke-dasharray="{1.02} {n}" stroke-dashoffset="{-i}" fill="none" stroke="{INK}" stroke-width="{w + 4:.1f}"/>')
        for i in range(n - 1):
            w = (13 if k in ("medway", "stour") else 9) * (1 - i / n * .65)
            o.append(f'<path d="{curve(r)}" pathLength="{n - 1}" stroke-dasharray="{1.02} {n}" stroke-dashoffset="{-i}" fill="none" stroke="#a9c6c0" stroke-width="{w:.1f}"/>')
    th = curve(THAMES)
    n = len(THAMES)
    for extra, col in ((6, INK), (0, "#b4cbc1")):
        for i in range(n - 1):
            o.append(f'<path d="{th}" pathLength="{n - 1}" stroke-dasharray="1.03 {n}" stroke-dashoffset="{-i}" fill="none" stroke="{col}" stroke-width="{10 + (i / n) ** 2 * 22 + extra:.1f}"/>')
    o.append("</g>")
    # keep glyphs off names, towns, roads and riders
    busy = [(X(a), Y(b), 62) for _, a, b, *_ in TOWNS] + [(X(t[1]) + t[4], Y(t[2]) + t[5], 74) for t in TOWNS + STOPS] + [(X(s[1]), Y(s[2]), 70) for s in STOPS]
    for a, b in zip(ROAD, ROAD[1:]):
        for t in range(6):
            busy.append((X(a[0] + (b[0] - a[0]) * t / 6), Y(a[1] + (b[1] - a[1]) * t / 6), 34))
    for r in list(RIVERS.values()) + [THAMES, NORTH, SOUTH]:
        for a, b in zip(r, r[1:]):
            for t in range(8):
                busy.append((X(a[0] + (b[0] - a[0]) * t / 8), Y(a[1] + (b[1] - a[1]) * t / 8), 26))
    busy += [(X(a), Y(b), h * .55) for _, a, b, h in RIDERS] + [(X(-.095), Y(51.52), 175), (X(1.115), Y(51.295), 175)]
    busy += [(X(lo) + dx, Y(la) - 16, 42) for lo, la, w in ((.50, 51.665, 190), (.55, 51.170, 260), (-.30, 51.625, 210), (-.24, 51.335, 270), (.62, 51.122, 210), (.985, 51.327, 60), (-.055, 51.248, 180)) for dx in range(-w, w + 1, 40)]
    busy += [(x, y, 120) for x in range(0, 1290, 90) for y in range(1760, H, 80)] + [(x, y, 90) for x in range(1960, 2800, 80) for y in (2120, 2170)]
    ok = lambda x, y, r: all((x - a) ** 2 + (y - b) ** 2 > (r * .55 + c) ** 2 for a, b, c in busy)
    g = []
    downs = [(-.45, 51.225), (-.35, 51.25), (-.25, 51.285), (-.1, 51.305), (.05, 51.30), (.15, 51.325), (.3, 51.322), (.42, 51.34), (.57, 51.315), (.66, 51.275), (.8, 51.235), (.9, 51.222), (1.0, 51.18), (1.12, 51.135), (1.27, 51.14)]
    for (a, b), (c, d) in zip(downs, downs[1:]):
        for _ in range(26):
            t = R.random()
            g.append((X(a + (c - a) * t), Y(b + (d - b) * t) + R.gauss(0, 34), "h", R.uniform(.8, 1.25)))
    for x, y, n, sx, sy in ((.075, 51.462, 5, 26, 10), (.44, 51.405, 6, 40, 14), (.02, 51.60, 10, 200, 60), (1.2, 51.22, 26, 150, 110), (.35, 51.575, 16, 240, 60)):
        for _ in range(n):
            g.append((X(x) + R.gauss(0, sx), Y(y) + R.gauss(0, sy), "h", R.uniform(.7, 1.0)))
    for x, y, n, sx, sy in ((.99, 51.312, 70, 75, 34), (.45, 51.125, 200, 560, 80), (.75, 51.13, 90, 260, 90), (.02, 51.655, 70, 190, 60), (.62, 51.65, 40, 300, 60), (.3, 51.25, 50, 380, 60), (1.12, 51.215, 50, 170, 90), (-.27, 51.36, 50, 180, 60), (-.33, 51.61, 50, 160, 60), (.62, 51.335, 24, 160, 40), (.33, 51.40, 26, 180, 30)):
        for _ in range(n):
            g.append((X(x) + R.gauss(0, sx), Y(y) + R.gauss(0, sy), "t", R.uniform(.9, 1.35)))
    done = []
    land = [(X(a), Y(b)) for a, b in NORTH + [(3, 53)] + [(3, 50)] + SOUTH]

    def in_sea(x, y):
        c = False
        for (x1, y1), (x2, y2) in zip(land, land[1:] + land[:1]):
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                c = not c
        return c
    for x, y, k, s in sorted(g, key=lambda v: v[2]):
        r = (34 if k == "h" else 13) * s
        if 70 < x < W - 70 and 80 < y < H - 70 and ok(x, y, r) and not in_sea(x, y) and all((x - a) ** 2 + (y - b) ** 2 > (r * .62 + c * .62) ** 2 for a, b, c in done):
            done.append((x, y, r))
            busy.append((x, y, 0))
            g[g.index((x, y, k, s))] = (x, y, k, s, 1)
    o.append('<g filter="url(#hand)">' + "".join(hill(v[0], v[1], v[3]) if v[2] == "h" else tree(v[0], v[1], v[3]) for v in sorted((v for v in g if len(v) == 5), key=lambda v: v[1])) + "</g>")
    # roads: the way from Winchester, then the pilgrims' road in red
    o.append(f'<path d="{curve([(-.48, 51.205), (-.38, 51.222), (-.24, 51.245), (-.1, 51.262), (.05, 51.28), (.18, 51.298), (.31, 51.300), (.44, 51.318), (.56, 51.292), (.66, 51.255), (.80, 51.222), (.93, 51.225), (.99, 51.262), (1.06, 51.276)])}" fill="none" stroke="{INK}" stroke-width="3.4" stroke-dasharray="3 11" stroke-linecap="round" opacity=".75"/>')
    rd = curve(ROAD)
    o.append(f'<g filter="url(#hand)" fill="none" stroke-linecap="round"><path d="{rd}" stroke="#f7ecc9" stroke-width="19"/><path d="{rd}" stroke="{INK}" stroke-width="15"/><path d="{rd}" stroke="#d9c08a" stroke-width="10"/><path d="{rd}" stroke="#9c2a1c" stroke-width="6" stroke-dasharray="20 13"/></g>')
    # London Bridge and Rochester Bridge
    bx, by = X(-.0885), Y(51.5075)
    o.append(f'<g filter="url(#hand)"><path d="M{bx - 9} {by - 20}h18v46h-18Z" fill="#e9dcbb" stroke="{INK}" stroke-width="2.4"/>' + house(bx, by - 2, .85) + house(bx, by + 15, .85, "#b98348") + "</g>")
    o.append('<g filter="url(#hand)">')
    for t in sorted(TOWNS, key=lambda t: -t[2]):
        o.append(town(X(t[1]), Y(t[2]), t[3]))
    o.append(london())
    for s in STOPS:
        x, y = X(s[1]), Y(s[2])
        o.append(town(x, y, s[3]))
        if s[0] == "Rouchestre":
            o.append(tower(x + 60, y - 6, 34, 56, "#f5ead0", True))
        if s[0].startswith("Watering"):
            o.append(f'<path d="M{x + 2} {y}v-26m-9 9h18" stroke="{INK}" stroke-width="4"/><circle cx="{x + 2}" cy="{y + 5}" r="8" fill="#a9c6c0" stroke="{INK}" stroke-width="2.4"/>')
        if s[3] == 0 and not s[0].startswith("Watering"):
            o.append(hill(x, y + 4, 1.1))
    o.append(canterbury() + "</g>")
    # riders from the Ellesmere manuscript
    for nme, lo, la, h in RIDERS:
        if h:
            o.append(rider(nme, portraits, X(lo), Y(la), h))
    o.append(ship(X(1.12), Y(51.56), 1.35) + ship(X(.98), Y(51.468), .8, -1) + ship(X(1.44), Y(51.10), .95) + ship(X(.83), Y(51.487), .55))
    o.append(compass(X(1.33), Y(51.50), 118))
    # a sea beast
    o.append(f'<g transform="translate({X(1.13):.0f} {Y(51.445):.0f})" fill="#8fb0a6" stroke="{INK}" stroke-width="3"><path d="M-120 20Q-104 -26 -66 -14Q-40 -2 -44 22Z"/><path d="M-34 22Q-18 -34 18 -10Q34 2 32 22Z"/><path d="M42 22Q58 -20 84 -6Q96 4 94 22Z"/><path d="M-120 20Q-150 6 -148 -26Q-146 -50 -176 -48Q-196 -44 -204 -30L-182 -28L-196 -16Q-176 -12 -168 -20Q-172 6 -140 22Z"/><path d="M104 22Q112 -8 134 -14L128 2L146 4Q132 22 118 22Z"/><circle cx="-180" cy="-38" r="3.4" fill="{INK}"/><path d="M-160 28q14 -9 28 0t28 0t28 0t28 0t28 0t28 0t28 0t28 0t28 0" fill="none" stroke="#54737c"/></g>')
    # names
    for t in TOWNS:
        if t[3]:
            o.append(f'<text x="{X(t[1]) + t[4]:.0f}" y="{Y(t[2]) + t[5]:.0f}" text-anchor="{t[6]}" class="f halo" font-size="{34 if t[3] == 1 else 42}">{t[0]}</text>')
    for s in STOPS:
        x, y = X(s[1]) + s[4], Y(s[2]) + s[5]
        big = 50 if s[8] else 42
        o.append(f'<text x="{x:.0f}" y="{y:.0f}" text-anchor="{s[6]}" class="u halo {"red" if s[8] else ""}" font-size="{big}">{s[0]}</text>')
        if s[7]:
            o.append(f'<text x="{x:.0f}" y="{y + 32:.0f}" text-anchor="{s[6]}" class="i halo" font-size="28">{s[7]}</text>')
    o.append(f'<text x="{X(-.098):.0f}" y="{Y(51.5155) - 200:.0f}" text-anchor="middle" class="u halo" font-size="84">Londoun</text>')
    o.append(f'<text x="{X(1.125):.0f}" y="{Y(51.2775) - 166:.0f}" text-anchor="middle" class="u halo red" font-size="92">Caunterbury</text>')
    for t, lo, la, fs, sp, cl, rot in (("ESSEX", .50, 51.665, 74, 26, "f", 0), ("KENT", .55, 51.170, 96, 60, "f", 0), ("MIDDELSEXE", -.30, 51.625, 46, 9, "f", 0), ("SOUTHREYE", -.24, 51.335, 60, 16, "f", 0), ("The Wilde of Kent", .62, 51.122, 52, 3, "i", 0), ("The Blee", .985, 51.327, 38, 2, "i halo", 0),
                                       ("Tenet", 1.335, 51.362, 44, 3, "f", 0), ("Shepeye", .885, 51.386, 36, 2, "f", 0), ("The Narwe See", 1.355, 51.560, 74, 4, "i sea", 0), ("The Mouth of Tamyse", .905, 51.507, 50, 3, "i sea", 0),
                                       ("Tamyse", .118, 51.523, 38, 3, "i sea halo", 0), ("Medweye", .39, 51.226, 34, 2, "i sea halo", -14), ("The olde weye fro Winchestre", -.055, 51.248, 32, 1, "i halo", -8), ("Stoure", .915, 51.170, 30, 1, "i sea halo", 0)):
        o.append(f'<text x="{X(lo):.0f}" y="{Y(la):.0f}" text-anchor="middle" class="{cl}" font-size="{fs}" letter-spacing="{sp}" transform="rotate({rot} {X(lo):.0f} {Y(la):.0f})">{t}</text>')
    # cartouche
    cx, cy, cw, ch = 96, 1772, 1080, 338
    o.append(f'<g filter="url(#hand)"><rect x="{cx}" y="{cy}" width="{cw}" height="{ch}" fill="#f7ecc9" stroke="{INK}" stroke-width="5"/><rect x="{cx + 13}" y="{cy + 13}" width="{cw - 26}" height="{ch - 26}" fill="none" stroke="#9c2a1c" stroke-width="4"/><rect x="{cx + 22}" y="{cy + 22}" width="{cw - 44}" height="{ch - 44}" fill="none" stroke="#c8992e" stroke-width="7"/></g>')
    o.append(f'<text x="{cx + cw / 2}" y="{cy + 124}" text-anchor="middle" class="u red" font-size="90">The Weye to Caunterbury</text><text x="{cx + cw / 2}" y="{cy + 184}" text-anchor="middle" class="f" font-size="42">fro the Tabard in Southwerk to the shryne of seint Thomas</text>'
             f'<text x="{cx + cw / 2}" y="{cy + 236}" text-anchor="middle" class="i" font-size="33">Places Chaucer names on the road are in red. The nights at Dertford and Osprynge</text><text x="{cx + cw / 2}" y="{cy + 274}" text-anchor="middle" class="i" font-size="33">are the usual stages of the time. The riders are from the Ellesmere manuscript.</text>')
    # scale: statute miles at the latitude of the road
    mile = W / (B[2] - B[0]) / (111.32 * math.cos(math.radians(51.38))) * 1.609344
    sx, sy = 2010, 2130
    o.append(f'<g stroke="{INK}" stroke-width="3">' + "".join(f'<rect x="{sx + i * mile * 2:.1f}" y="{sy - 14}" width="{mile * 2:.1f}" height="14" fill="{("#9c2a1c", "#f7ecc9")[i % 2]}"/>' for i in range(5)) + "</g>"
             + "".join(f'<text x="{sx + i * mile * 2:.0f}" y="{sy - 26}" text-anchor="middle" class="f" font-size="30">{i * 2}</text>' for i in range(6)) + f'<text x="{sx + mile * 10 + 26:.0f}" y="{sy}" class="i" font-size="32">Englissh myles</text>')
    o.append(f'<rect width="{W}" height="{H}" filter="url(#paper)" opacity=".55"/><rect width="{W}" height="{H}" filter="url(#grain)" opacity=".5"/><rect width="{W}" height="{H}" fill="url(#vig)"/>')
    o.append(f'<g fill="none"><rect x="14" y="14" width="{W - 28}" height="{H - 28}" stroke="{INK}" stroke-width="7"/><rect x="40" y="40" width="{W - 80}" height="{H - 80}" stroke="{INK}" stroke-width="3"/><rect x="27" y="27" width="{W - 54}" height="{H - 54}" stroke="#9c2a1c" stroke-width="16" stroke-dasharray="70 70"/></g></svg>')
    Path(out).write_text("<!doctype html><meta charset=utf-8><body>" + "".join(o), encoding="utf-8")


if __name__ == "__main__":
    main(*sys.argv[1:4])
