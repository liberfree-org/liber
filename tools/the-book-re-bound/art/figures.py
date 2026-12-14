#!/usr/bin/env python3
"""Write the HTML for this book's cover and diagrams into art/out/. render.mjs photographs them.

Original drawings, made with code for The Book, Re-bound. CC BY 4.0, the Liber contributors.
Code: MIT.
"""
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
FONTS = (HERE.parents[1] / "covers" / "fonts").as_uri()

PAPER, INK, RED, MUTED, BLUE, GOLD, GREEN = "#f6f1e7", "#2a2420", "#9b2c1f", "#7a6f64", "#2f4f6f", "#b8892c", "#4f6b3a"

CSS = f"""
@font-face {{ font-family: EBG; src: url({FONTS}/ebg-regular.ttf); }}
@font-face {{ font-family: EBG; font-style: italic; src: url({FONTS}/ebg-italic.ttf); }}
@font-face {{ font-family: EBG; font-weight: 600; src: url({FONTS}/ebg-semibold.ttf); }}
html, body {{ margin: 0; padding: 0; background: {PAPER}; }}
svg {{ display: block; }}
text {{ font-family: EBG, Georgia, serif; }}
.mono {{ font-family: "DejaVu Sans Mono", Menlo, Consolas, monospace; }}
.sans {{ font-family: "DejaVu Sans", Helvetica, Arial, sans-serif; }}
"""


def page(svg, w=1600, h=1000):
    return (f"<!doctype html><html><head><meta charset='utf-8'><style>{CSS}</style></head>"
            f"<body><svg xmlns='http://www.w3.org/2000/svg' width='{w}' height='{h}' viewBox='0 0 {w} {h}'>{svg}</svg></body></html>")


def title(t, sub=""):
    s = f"<text x='80' y='110' font-size='58' font-weight='600'>{t}</text>"
    if sub:
        s += f"<text x='80' y='160' font-size='30' font-style='italic' fill='{MUTED}'>{sub}</text>"
    return s + f"<line x1='80' y1='190' x2='1520' y2='190' stroke='{INK}' stroke-width='2'/>"


def lines(x, y, w, n, gap=22, color=INK, op=0.35, last=0.6, sw=7):
    out = []
    for i in range(n):
        ww = w * (last if i == n - 1 else 1)
        out.append(f"<line x1='{x}' y1='{y + i * gap}' x2='{x + ww}' y2='{y + i * gap}' stroke='{color}' stroke-opacity='{op}' stroke-width='{sw}' stroke-linecap='round'/>")
    return "".join(out)


def box(x, y, w, h, fill=PAPER, stroke=INK, sw=3, r=14, extra=""):
    return f"<rect x='{x}' y='{y}' width='{w}' height='{h}' rx='{r}' fill='{fill}' stroke='{stroke}' stroke-width='{sw}' {extra}/>"


def label(x, y, t, size=30, anchor="middle", color=INK, weight="normal", style="normal", cls=""):
    c = f" class='{cls}'" if cls else ""
    return f"<text{c} x='{x}' y='{y}' font-size='{size}' text-anchor='{anchor}' fill='{color}' font-weight='{weight}' font-style='{style}'>{t}</text>"


def padlock(x, y, s=1, color=INK):
    return (f"<g transform='translate({x},{y}) scale({s})'><path d='M-22 0 v-22 a22 22 0 0 1 44 0 v22' fill='none' stroke='{color}' stroke-width='7'/>"
            f"<rect x='-32' y='-2' width='64' height='50' rx='8' fill='{color}'/><circle cx='0' cy='20' r='7' fill='{PAPER}'/></g>")


def arrow(x1, y1, x2, y2, color=INK, sw=4, head=16):
    import math
    a = math.atan2(y2 - y1, x2 - x1)
    hx1, hy1 = x2 - head * math.cos(a - 0.45), y2 - head * math.sin(a - 0.45)
    hx2, hy2 = x2 - head * math.cos(a + 0.45), y2 - head * math.sin(a + 0.45)
    return (f"<line x1='{x1}' y1='{y1}' x2='{x2}' y2='{y2}' stroke='{color}' stroke-width='{sw}' stroke-linecap='round'/>"
            f"<path d='M{x2} {y2} L{hx1:.1f} {hy1:.1f} L{hx2:.1f} {hy2:.1f} Z' fill='{color}'/>")


def phone(x, y, w=220, h=400, content=""):
    return (box(x, y, w, h, fill="#fffdf8", r=30, sw=4) + f"<rect x='{x + w / 2 - 30}' y='{y + 14}' width='60' height='8' rx='4' fill='{INK}' opacity='.5'/>" + content)


FIG = {}

# 1. Three locks (Chapter 1)
s = title("Three locks", "and the key that was there all along")
# EPUB: box with pages inside and a lock
s += box(110, 260, 380, 420, fill="#efe6d4") + lines(160, 330, 280, 9, gap=34) + padlock(300, 560, 1.4, RED)
s += label(300, 740, "EPUB", 44, weight="600") + label(300, 785, "web pages in a box", 28, style="italic", color=MUTED) + label(300, 822, "browsers can’t open", 28, style="italic", color=MUTED)
# PDF: fixed page, tiny on phone
s += box(610, 260, 380, 420, fill="#fff") + lines(650, 310, 300, 13, gap=26, sw=5) + phone(860, 430, 120, 220, lines(875, 470, 90, 9, gap=18, sw=3))
s += label(800, 740, "PDF", 44, weight="600") + label(800, 785, "a picture of a page", 28, style="italic", color=MUTED) + label(800, 822, "won’t fit a phone", 28, style="italic", color=MUTED)
# closed loop store
s += f"<circle cx='1300' cy='470' r='170' fill='none' stroke='{INK}' stroke-width='5'/>"
for ang, t in [(-90, "store"), (30, "device"), (150, "app")]:
    import math
    cx, cy = 1300 + 170 * math.cos(math.radians(ang)), 470 + 170 * math.sin(math.radians(ang))
    s += f"<circle cx='{cx:.0f}' cy='{cy:.0f}' r='48' fill='{PAPER}' stroke='{INK}' stroke-width='4'/>" + label(cx, cy + 10, t, 26)
s += padlock(1300, 470, 1.5, RED)
s += label(1300, 740, "The closed store", 44, weight="600") + label(1300, 785, "store, app and device", 28, style="italic", color=MUTED) + label(1300, 822, "in one loop", 28, style="italic", color=MUTED)
s += f"<rect x='80' y='870' width='1440' height='80' rx='14' fill='{INK}'/>" + label(800, 922, "The key: a book is already a web page. Liber lets the browser open it.", 32, color=PAPER)
FIG["three-locks"] = page(s)

# 2. Anatomy of a paragraph link (Chapter 2)
s = title("Every paragraph has an address", "a link that opens a book at one sentence")
parts = [("bookstream.global/", "the store or any host", BLUE), ("the-book-re-bound/", "the book", GREEN),
         ("ch-003.html", "the chapter", GOLD), ("#c003-p0003", "the paragraph", RED)]
x = 115
s += box(80, 300, 1450, 110, fill="#fff", r=55)
widths = [len(t) * 21.7 + 34 for t, _, _ in parts]
for (t, d, c), w in zip(parts, widths):
    s += label(x, 370, t, 36, anchor="start", color=c, cls="mono", weight="bold")
    s += f"<line x1='{x}' y1='430' x2='{x + w - 20}' y2='430' stroke='{c}' stroke-width='6'/>"
    s += label(x + (w - 20) / 2, 480, d, 30, style="italic", color=c)
    x += w
s += label(800, 560, "Add ?q=your+words to quote a phrase, and the reader marks it in place.", 30, color=MUTED, style="italic")
# phone with highlighted paragraph
ph = lines(560, 680, 180, 3, gap=20, sw=5) + f"<rect x='552' y='738' width='200' height='70' rx='6' fill='{RED}' fill-opacity='.15'/>" + lines(560, 752, 180, 3, gap=20, sw=5, color=RED, op=.8) + lines(560, 830, 180, 3, gap=20, sw=5)
s += phone(540, 610, 224, 330, ph)
s += arrow(800, 760, 1000, 760, RED) + box(1010, 680, 470, 170, fill="#fff") + label(1040, 730, "Your friend lands here,", 30, anchor="start") + label(1040, 772, "on the sentence you meant,", 30, anchor="start") + label(1040, 814, "with a welcome.", 30, anchor="start", color=RED)
s += box(110, 680, 380, 170, fill="#fff") + label(140, 730, "Fix a typo, add a chapter:", 30, anchor="start") + label(140, 772, "the address stays the same.", 30, anchor="start") + label(140, 814, "Links never break.", 30, anchor="start", color=RED)
FIG["paragraph-address"] = page(s)

# 3. Layers sit on top (Chapter 3)
s = title("Layers sit on top of the text", "never inside it")
names = [("Translation", BLUE), ("Story map", GREEN), ("Pictures", GOLD), ("People and glossary", MUTED), ("Notes", RED)]
for i, (n, c) in enumerate(names):
    y = 250 + i * 95
    s += f"<g transform='translate(0,{y})'><path d='M420 0 L1060 0 L1180 70 L540 70 Z' fill='{c}' fill-opacity='.16' stroke='{c}' stroke-width='3'/></g>"
    s += label(1210, y + 48, n, 32, anchor="start", color=c, weight="600")
y = 250 + 5 * 95 + 10
s += f"<path d='M420 {y} L1060 {y} L1180 {y + 110} L540 {y + 110} Z' fill='#fff' stroke='{INK}' stroke-width='4'/>"
s += "".join(f"<line x1='{470 + k * 10}' y1='{y + 22 + k * 18}' x2='{1010 + k * 30}' y2='{y + 22 + k * 18}' stroke='{INK}' stroke-opacity='.4' stroke-width='6'/>" for k in range(5))
s += label(1210, y + 66, "The author’s text", 34, anchor="start", weight="600")
s += label(110, 300, "Each item points", 30, anchor="start") + label(110, 340, "at a paragraph ID:", 30, anchor="start")
s += label(110, 400, "c005-p0003", 30, anchor="start", color=RED, cls="mono") + label(110, 470, "Switch a layer off", 30, anchor="start") + label(110, 510, "and it leaves", 30, anchor="start") + label(110, 550, "no trace.", 30, anchor="start")
FIG["layers"] = page(s)

# 4. Twenty-three centuries (Chapter 4)
s = title("Twenty-three centuries of the book", "from the scroll to the link")
events = [("300 BC", "Alexandria", "every scroll"), ("190 BC", "Pergamon", "parchment"), ("1455", "Mainz", "the press"), ("1476", "Westminster", "English print"),
          ("1501", "Venice", "the pocket book"), ("1710", "Westminster", "public domain"), ("1971", "Urbana", "free e-books"), ("1991", "Geneva", "the web"),
          ("1996", "San Francisco", "the archive"), ("2007", "Seattle", "the closed loop"), ("2026", "everywhere", "Liber")]
s += f"<line x1='100' y1='560' x2='1500' y2='560' stroke='{INK}' stroke-width='5'/>"
for i, (yr, place, what) in enumerate(events):
    x = 130 + i * 134
    up = i % 2 == 0
    c = RED if yr == "2026" else INK
    s += f"<circle cx='{x}' cy='560' r='{16 if yr == '2026' else 11}' fill='{c}'/>"
    yy = 470 if up else 650
    s += f"<line x1='{x}' y1='560' x2='{x}' y2='{yy + (20 if up else -40)}' stroke='{c}' stroke-width='2'/>"
    s += label(x, yy - (60 if up else -20), yr, 34, weight="600", color=c)
    s += label(x, yy - (22 if up else -58), place, 25, color=c)
    s += label(x, yy + (12 if up else 94), what, 23, style="italic", color=MUTED if c == INK else RED)
s += label(800, 900, "The tools of five centuries, together: codex, press, pocket book, public domain, free library, web.", 30, style="italic", color=MUTED)
FIG["timeline"] = page(s)

# 5. In step (Chapter 5)
s = title("Reading and listening, in step", "each paragraph knows the second it is spoken")
import math
wave = []
for i in range(0, 1400, 6):
    amp = 60 * abs(math.sin(i / 37)) * (0.4 + 0.6 * abs(math.sin(i / 211))) + 6
    if 455 < i < 470 or 915 < i < 930:
        amp = 3
    wave.append(f"<line x1='{100 + i}' y1='{330 - amp}' x2='{100 + i}' y2='{330 + amp}' stroke='{BLUE}' stroke-width='3' stroke-linecap='round'/>")
s += "".join(wave)
for x, t in [(100, "0:00"), (565, "1:12"), (1025, "2:31")]:
    s += f"<line x1='{x}' y1='250' x2='{x}' y2='470' stroke='{RED}' stroke-width='3' stroke-dasharray='8 6'/>" + label(x + 10, 245, t, 26, anchor="start", color=RED, cls="mono")
for i, (x, pid) in enumerate([(100, "c006-p0001"), (565, "c006-p0002"), (1025, "c006-p0003")]):
    fill = f"{RED}" if i == 1 else INK
    s += box(x, 500, 440, 220, fill="#fff" if i != 1 else "#f7e3df", stroke=fill) + label(x + 20, 545, pid, 26, anchor="start", color=fill, cls="mono") + lines(x + 24, 590, 390, 5, gap=24, sw=6, color=fill)
s += label(800, 800, "The recording streams from where it lives; the book carries only the timings.", 30, style="italic", color=MUTED)
s += label(800, 850, "No recording? Your device’s own voice reads instead.", 30, style="italic", color=MUTED)
FIG["in-step"] = page(s)

# 6. Yours to keep (Chapter 6)
s = title("Yours to keep", "one book, four ways to hold it")
cols = [("Read online", "a link, chapter by chapter", BLUE), ("Keep on this device", "offline, on your shelf", GREEN), ("Download .liber", "one file, opens in any browser", GOLD), ("Classic EPUB", "for e-ink readers", MUTED)]
for i, (t, d, c) in enumerate(cols):
    x = 110 + i * 360
    s += box(x, 260, 320, 430, fill="#fff", stroke=c, sw=4)
    if i == 0:
        s += f"<circle cx='{x + 160}' cy='420' r='90' fill='none' stroke='{c}' stroke-width='6'/><ellipse cx='{x + 160}' cy='420' rx='40' ry='90' fill='none' stroke='{c}' stroke-width='4'/><line x1='{x + 70}' y1='420' x2='{x + 250}' y2='420' stroke='{c}' stroke-width='4'/>"
    elif i == 1:
        s += phone(x + 95, 320, 130, 220, lines(x + 115, 370, 90, 6, gap=22, sw=4, color=c)) + f"<path d='M{x + 230} 470 a50 50 0 1 1 0 1' fill='none'/>"
    elif i == 2:
        s += f"<path d='M{x + 100} 330 h90 l40 40 v170 h-130 Z' fill='#fdf6e6' stroke='{c}' stroke-width='5'/>" + label(x + 160, 470, ".liber", 28, color=c, cls="mono", weight="bold")
    else:
        s += f"<rect x='{x + 90}' y='320' width='140' height='210' rx='10' fill='#e9e6e0' stroke='{c}' stroke-width='5'/>" + lines(x + 110, 360, 100, 6, gap=24, sw=4, color=c)
    s += label(x + 160, 610, t, 32, weight="600", color=c) + label(x + 160, 655, d, 25, style="italic", color=MUTED)
s += f"<rect x='80' y='760' width='1440' height='150' rx='14' fill='{INK}'/>" + label(800, 820, "No lock. No expiry. No account needed to read.", 36, color=PAPER) + label(800, 870, "Place, shelf and theme sync between your devices, end-to-end encrypted.", 28, color=PAPER, style="italic")
FIG["keep"] = page(s)

# 7. A book is a folder (Chapter 7)
s = title("A book is a folder", "plain files any browser can open")
tree = [("the-book-re-bound/", 0, INK, "the book"), ("index.html", 1, BLUE, "front page and contents"), ("book.json", 1, RED, "the manifest"),
        ("ch-001.html … ch-015.html", 1, BLUE, "one plain HTML page per chapter"), ("layers/", 1, GREEN, "notes, people, places, pictures, timeline"),
        ("images/", 1, GOLD, "cover and pictures"), ("liber.js", 1, MUTED, "optional reader script"), ("style.css", 1, MUTED, "the look")]
for i, (n, d, c, what) in enumerate(tree):
    y = 270 + i * 72
    x = 120 + d * 70
    if d:
        s += f"<path d='M150 {y - 50} V{y - 10} H{x - 14}' fill='none' stroke='{INK}' stroke-opacity='.4' stroke-width='3'/>"
    s += label(x, y, n, 34, anchor="start", color=c, cls="mono", weight="bold") + label(800, y, what, 30, anchor="start", style="italic", color=MUTED)
s += f"<rect x='80' y='860' width='1440' height='80' rx='14' fill='{INK}'/>" + label(800, 912, "Serve the folder: it reads online.   Zip it: it is a .liber file.", 32, color=PAPER)
FIG["folder"] = page(s)

# 8. Pictures one tap away (Chapter 8)
s = title("Pictures one tap away", "the page stays clean until you ask")
toolbar = lambda x, y, lit: (f"<rect x='{x}' y='{y}' width='360' height='54' rx='10' fill='#efe6d4'/>" + "".join(
    f"<circle cx='{x + 40 + k * 70}' cy='{y + 27}' r='14' fill='{(GOLD if (lit and k == 2) else INK)}' fill-opacity='{1 if (lit and k == 2) else .45}'/>" for k in range(5)))
s += box(150, 240, 400, 620, fill="#fffdf8", r=34, sw=4) + toolbar(170, 270, True) + lines(190, 380, 320, 14, gap=30, sw=6)
s += f"<circle cx='{170 + 40 + 140}' cy='297' r='30' fill='none' stroke='{GOLD}' stroke-width='4'/>" + arrow(600, 297, 760, 297, GOLD)
s += box(780, 240, 400, 620, fill="#fffdf8", r=34, sw=4) + toolbar(800, 270, True) + box(810, 350, 340, 300, fill="#fff", stroke=GOLD, r=10)
s += f"<rect x='840' y='380' width='280' height='180' fill='{GOLD}' fill-opacity='.25'/><path d='M860 540 l70 -90 l50 60 l40 -40 l80 70 Z' fill='{GOLD}' fill-opacity='.7'/>" + label(980, 610, "caption and credit", 24, style="italic", color=MUTED)
s += arrow(1200, 500, 1290, 500, GOLD) + label(1310, 470, "Tap for", 30, anchor="start") + label(1310, 510, "full size,", 30, anchor="start") + label(1310, 550, "swipe for", 30, anchor="start") + label(1310, 590, "the next.", 30, anchor="start")
s += label(800, 930, "Every picture has a credit and a description. Nothing loads from another site.", 30, style="italic", color=MUTED)
FIG["pictures"] = page(s)

# 9. Editions as layers (Chapter 9)
s = title("One book, many editions", "each one a layer you can switch on")
eds = [("Plain", []), ("Illustrated", [GOLD]), ("Annotated", [RED]), ("Translated", [BLUE]), ("Your class’s", [GREEN, RED])]
for i, (n, cs) in enumerate(eds):
    x = 110 + i * 285
    s += box(x, 270, 245, 340, fill="#fff")
    s += lines(x + 25, 320, 195, 9, gap=28, sw=6)
    for k, c in enumerate(cs):
        s += f"<rect x='{x + 20 + k * 10}' y='{300 + k * 120}' width='205' height='{90}' rx='8' fill='{c}' fill-opacity='.2' stroke='{c}' stroke-width='3'/>"
    s += label(x + 122, 660, n, 32, weight="600")
s += f"<line x1='110' y1='720' x2='1490' y2='720' stroke='{INK}' stroke-width='2'/>"
s += label(800, 790, "Extensions are layers anyone can make: notes or a translation, data only, no code.", 30, style="italic", color=MUTED)
s += label(800, 840, "The author’s words never change. Every link keeps working.", 30, style="italic", color=MUTED)
FIG["editions"] = page(s)

# 10. One file, every store (Chapter 10)
s = title("One file, every store", "no DRM, open catalogs, any reader")
s += f"<path d='M700 420 h150 l50 50 v200 h-200 Z' fill='#fdf6e6' stroke='{RED}' stroke-width='6'/>" + label(800, 580, ".liber", 44, color=RED, cls="mono", weight="bold")
stores = [("Bookstream", 230, 300), ("A local bookshop", 230, 520), ("An author’s own site", 230, 740)]
apps = [("Any browser", 1370, 300), ("Reading apps (OPDS)", 1370, 520), ("E-ink (classic EPUB)", 1370, 740)]
for t, x, y in stores:
    s += box(x - 170, y - 50, 340, 100, fill="#fff") + label(x, y + 10, t, 28) + arrow(x + 175, y, 690, 545 + (y - 520) / 4, INK, 3)
for t, x, y in apps:
    s += box(x - 170, y - 50, 340, 100, fill="#fff") + label(x, y + 10, t, 28) + arrow(910, 545 + (y - 520) / 4, x - 180, y, INK, 3)
s += label(800, 900, "Checked by libercheck before it is sold. Liber-certified stores never lock a book.", 30, style="italic", color=MUTED)
FIG["every-store"] = page(s)

# 11. Three pillars (Chapter 11)
s = title("Three pillars", "a neutral standard, and a company that pays its way")
s += f"<path d='M180 330 L800 230 L1420 330 Z' fill='{INK}'/>" + label(800, 310, "Free the book", 40, color=PAPER, style="italic")
pil = [("The standard", "nonprofit", "spec, reader, the Liber name", BLUE), ("The bookshop", "Bookstream", "sells Liber books, no locks", RED), ("The publisher", "Bookstream, for now", "builds enhanced editions", GOLD)]
for i, (t, who, does, c) in enumerate(pil):
    x = 250 + i * 400
    s += f"<rect x='{x}' y='340' width='300' height='420' fill='#fff' stroke='{c}' stroke-width='5'/>"
    s += "".join(f"<line x1='{x + 50 + k * 50}' y1='360' x2='{x + 50 + k * 50}' y2='740' stroke='{c}' stroke-opacity='.25' stroke-width='5'/>" for k in range(5))
    s += f"<rect x='{x + 10}' y='470' width='280' height='170' fill='#fff' fill-opacity='.92'/>"
    s += label(x + 150, 520, t, 34, weight="600", color=c) + label(x + 150, 565, who, 26, style="italic") + label(x + 150, 610, does, 22, color=MUTED)
s += f"<rect x='180' y='770' width='1240' height='40' fill='{INK}'/>"
s += label(800, 880, "No head start: the publisher gets the spec when everyone else does.", 30, style="italic", color=MUTED)
FIG["pillars"] = page(s)

# 12. How the pieces fit (Chapter 13)
s = title("How the pieces fit", "all open source, in one repository")
nodes = {"Books": (800, 300, RED, "folders of HTML"), "liber.js": (360, 520, BLUE, "the reader, in every book"), "Shelf": (360, 760, BLUE, "offline + sync, a PWA"),
         "libercheck": (800, 760, GREEN, "tests against the spec"), "Store": (1240, 520, GOLD, "Bookstream, or yours"), "OPDS catalog": (1240, 760, GOLD, "for any reading app"),
         "Extensions": (800, 520, MUTED, "layers anyone can add")}
for a, b in [("Books", "liber.js"), ("Books", "Store"), ("Books", "Extensions"), ("liber.js", "Shelf"), ("Books", "libercheck"), ("Store", "OPDS catalog"), ("libercheck", "Store")]:
    x1, y1 = nodes[a][:2]
    x2, y2 = nodes[b][:2]
    s += f"<line x1='{x1}' y1='{y1}' x2='{x2}' y2='{y2}' stroke='{INK}' stroke-opacity='.35' stroke-width='4'/>"
for n, (x, y, c, d) in nodes.items():
    s += box(x - 175, y - 62, 350, 124, fill="#fff", stroke=c, sw=4) + label(x, y - 6, n, 34, weight="600", color=c, cls="mono" if n in ("liber.js", "libercheck") else "") + label(x, y + 34, d, 24, style="italic", color=MUTED)
s += label(800, 930, "github.com/liberfree-org/liber · code MIT · spec and writing CC BY 4.0", 30, color=MUTED, style="italic")
FIG["pieces"] = page(s)

# Cover (1800 x 2700, rendered at 3x of 600 x 900 layout)
c = f"""
<rect width='600' height='900' fill='#1f2a36'/>
<g opacity='.12'>{''.join(f"<line x1='0' y1='{y}' x2='600' y2='{y}' stroke='{PAPER}' stroke-width='.6'/>" for y in range(12, 900, 12))}</g>
<text x='300' y='120' font-size='17' text-anchor='middle' fill='{GOLD}' letter-spacing='5' class='sans'>A LIBER BOOK ABOUT LIBER</text>
<text x='300' y='205' font-size='64' text-anchor='middle' fill='{PAPER}' font-weight='600'>The Book,</text>
<text x='300' y='280' font-size='64' text-anchor='middle' fill='{PAPER}' font-style='italic'>Re-bound</text>
<g transform='translate(300,560)'>
  <path d='M-210 -120 Q-105 -150 0 -110 L0 150 Q-105 110 -210 140 Z' fill='{PAPER}'/>
  <path d='M210 -120 Q105 -150 0 -110 L0 150 Q105 110 210 140 Z' fill='#e8dfcd'/>
  {''.join(f"<path d='M-185 {y} Q-100 {y - 22} -25 {y + 6}' fill='none' stroke='{INK}' stroke-opacity='.45' stroke-width='3'/>" for y in range(-85, 120, 22))}
  <path d='M25 -80 L185 -105 L185 -55 L25 -30 Z' fill='{RED}' fill-opacity='.75' transform='translate(18,-70)'/>
  <path d='M25 -20 L185 -45 L185 5 L25 30 Z' fill='{BLUE}' fill-opacity='.75' transform='translate(30,-110)'/>
  <path d='M25 40 L185 15 L185 65 L25 90 Z' fill='{GOLD}' fill-opacity='.8' transform='translate(42,-150)'/>
  {''.join(f"<path d='M25 {y} Q100 {y - 18} 185 {y - 10}' fill='none' stroke='{INK}' stroke-opacity='.35' stroke-width='3'/>" for y in range(-60, 130, 22))}
  <text x='0' y='200' font-size='46' text-anchor='middle' fill='{GOLD}' class='mono' font-weight='bold'>&lt;/&gt;</text>
</g>
<text x='300' y='815' font-size='22' text-anchor='middle' fill='{PAPER}' font-style='italic'>for readers, authors, publishers and developers</text>
<text x='300' y='855' font-size='16' text-anchor='middle' fill='{GOLD}' letter-spacing='3' class='sans'>THE LIBER CONTRIBUTORS · WITH CLAUDE (AI)</text>
"""
FIG["cover"] = (f"<!doctype html><html><head><meta charset='utf-8'><style>{CSS}</style></head><body>"
                f"<svg xmlns='http://www.w3.org/2000/svg' width='1800' height='2700' viewBox='0 0 600 900'>{c}</svg></body></html>")

if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for name, doc in FIG.items():
        (OUT / f"{name}.html").write_text(doc, encoding="utf-8")
    print(len(FIG), "pages in", OUT)
