#!/usr/bin/env python3
"""Draw how Homer's gods are related, for one of the Homer books: books/<slug>/gods.html.

    python3 tools/homer/gods.py <slug>

Reads tools/homer/gods-diagram.json: "gods" is id -> [name in the Iliad, name in the Odyssey, Greek name or a few
words, Wikipedia title]. "books" -> <slug> holds the drawing: "at" (id -> [x, y] of the box), "note" (id -> words
under the name, in place of the shared ones), "side" (id -> "greek" or "trojan"), "names" (id -> name, where a
translation has its own), "lines" (SVG paths for parents),
"wed" (paths for marriages), "frames" ([x, y, w, h, title]), and "ties": [view, from, to, sentence, passage, bend].
Views are loves, quarrels, and helps. A passage is book.line of the Greek or one of our paragraph IDs.

The page needs no script: plain radio buttons and CSS choose which ties show. With CSS off, or in print, every
tie is still written out in the lists below the drawing.

Licence: MIT (see LICENSE).
"""
import json
import math
import sys

from diagram import HERE, Book, box, esc, height, page, wiki

W = 104
VIEWS = [("family", "Family"), ("loves", "Loves"), ("quarrels", "Quarrels"), ("helps", "Who helps whom")]
CSS = """
.gd { --greek: #2f6f9f; --trojan: #b4552d; --love: #b3357a; --hate: #b3261e; --help: #2e7d4f; }
html[data-theme="dark"] .gd { --greek: #7db8e0; --trojan: #f0a078; --love: #f08cc0; --hate: #ff8a80; --help: #84d6a4; }
@media (prefers-color-scheme: dark) { html:not([data-theme]) .gd { --greek: #7db8e0; --trojan: #f0a078; --love: #f08cc0; --hate: #ff8a80; --help: #84d6a4; } }
.gd > input { position: absolute; opacity: 0; pointer-events: none; }
.gd .pick { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.4rem; font-family: var(--sans); margin: 0.4rem 0; }
.gd .pick label { border: 1px solid var(--rule); border-radius: 999px; padding: 0.45rem 0.95rem; font-size: 0.85rem; cursor: pointer; }
.gd .greek rect.b { stroke: var(--greek); stroke-width: 2.4; fill: color-mix(in srgb, var(--greek) 14%, var(--sheet)); }
.gd .trojan rect.b { stroke: var(--trojan); stroke-width: 2.4; stroke-dasharray: 7 3; fill: color-mix(in srgb, var(--trojan) 14%, var(--sheet)); }
.gd .dg { position: relative; }
.gd .open-at { position: absolute; left: 24rem; width: 20rem; height: 1px; scroll-initial-target: nearest; }
.gd .slide { display: none; text-align: center; font: 0.82rem var(--sans); color: var(--muted); margin: 0.3rem 0; }
@media (max-width: 999px) { .gd .slide { display: block; } }
@media (min-width: 1000px) { .gd .dg svg { display: block; max-width: 100%; height: auto; margin: 0 auto; } }
.gd .frame { fill: none; stroke: var(--rule); stroke-width: 1.5; }
.gd .ft { font-size: 12px; fill: var(--muted); font-style: italic; }
.gd .tie { display: none; }
.gd .tie path { fill: none; stroke-width: 2; }
.gd .tie circle { stroke: var(--paper); stroke-width: 1.5; }
.gd .tie text { font-size: 11px; font-weight: 700; fill: var(--paper); text-anchor: middle; }
.gd .loves path { stroke: var(--love); } .gd .loves circle { fill: var(--love); }
.gd .quarrels path { stroke: var(--hate); stroke-dasharray: 6 4; } .gd .quarrels circle { fill: var(--hate); }
.gd .helps path { stroke: var(--help); } .gd .helps circle { fill: var(--help); }
.gd .key { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.2rem 1.2rem; font: 0.82rem var(--sans); color: var(--muted); }
.gd .key i { display: inline-block; width: 1.5rem; height: 0.85rem; border-radius: 4px; vertical-align: -0.1rem; margin-right: 0.35rem; border: 2px solid var(--greek); background: color-mix(in srgb, var(--greek) 14%, var(--sheet)); }
.gd .key i.t { border: 2px dashed var(--trojan); background: color-mix(in srgb, var(--trojan) 14%, var(--sheet)); }
.gl h2 { font-size: 1.15rem; font-weight: normal; border-bottom: 1px solid var(--rule); }
.gl ol { padding-left: 1.6rem; } .gl li { margin: 0.35rem 0; font-size: 0.95em; }
""" + "".join(
    f'#gv-{v}:checked ~ .pick label[for="gv-{v}"] {{ background: var(--accent); color: var(--paper); border-color: var(--accent); }}\n'
    f'#gv-{v}:focus-visible ~ .pick label[for="gv-{v}"] {{ outline: 2px solid var(--ink); outline-offset: 2px; }}\n'
    + ("" if v == "family" else
       f"#gv-{v}:checked ~ .dg .tie.{v} {{ display: inline; }}\n#gv-{v}:checked ~ .dg .fam {{ opacity: 0.22; }}\n")
    + "".join(f"@media screen {{ #gv-{v}:checked ~ .gl .l-{o} {{ display: none; }} }}\n"
              for o, _ in VIEWS[1:] if v not in ("family", o))
    for v, _ in VIEWS)


def main(slug):
    data = json.loads((HERE / "gods-diagram.json").read_text(encoding="utf-8"))
    gods, d, book = data["gods"], data["books"][slug], Book(slug)
    col = 0 if slug == "the-iliad" else 1
    name = lambda g: d.get("names", {}).get(g, gods[g][col])
    note = lambda g: d.get("note", {}).get(g, gods[g][2])
    at = {}
    boxes = []
    for g, (x, y) in d["at"].items():
        h = height(note(g), W)
        at[g] = (x + W / 2, y + h / 2, h)
        find = d.get("find", {}).get(g, name(g))
        poem = book.first(find) if find else None
        if find and not poem:
            book.missing.append(name(g))
        boxes.append(box(x, y, W, name(g), note(g), wiki("", gods[g][3]) if gods[g][3] else None, poem, d.get("side", {}).get(g, "")))

    def edge(g, tx, ty):
        """Where the line from the middle of g's box toward (tx, ty) leaves the box."""
        x, y, h = at[g]
        dx, dy = tx - x, ty - y
        k = min((W / 2 + 3) / abs(dx) if dx else 9e9, (h / 2 + 3) / abs(dy) if dy else 9e9)
        return x + dx * k, y + dy * k

    placed, ties, nums, lists, count = [], [], [], {v: [] for v, _ in VIEWS[1:]}, {}
    for t in d["ties"]:
        v, a, b, text, ref = t[:5]
        bend = t[5] if len(t) > 5 else 0.16
        n = count[v] = count.get(v, 0) + 1
        (ax, ay, _), (bx, by, _) = at[a], at[b]
        cx, cy = (ax + bx) / 2 - (by - ay) * bend, (ay + by) / 2 + (bx - ax) * bend
        (sx, sy), (ex, ey) = edge(a, cx, cy), edge(b, cx, cy)
        def on(k):
            return (1 - k) ** 2 * sx + 2 * k * (1 - k) * cx + k * k * ex, (1 - k) ** 2 * sy + 2 * k * (1 - k) * cy + k * k * ey

        def cost(k):   # keep the number off the names, and off the other numbers of its view
            px, py = on(k)
            over = sum(abs(px - gx) < W / 2 + 10 and abs(py - gy) < gh / 2 + 10 for gx, gy, gh in at.values())
            near = sum(math.hypot(px - qx, py - qy) < 24 for qv, qx, qy in placed if qv == v)
            return 10 * over + 10 * near + abs(k - 0.5)

        mx, my = on(min((i / 40 for i in range(8, 33)), key=cost))
        placed.append((v, mx, my))
        head = ""
        if v == "helps":
            an = math.atan2(ey - cy, ex - cx)
            head = "".join(f" M{ex:.0f},{ey:.0f} L{ex - 9 * math.cos(an + s):.0f},{ey - 9 * math.sin(an + s):.0f}" for s in (.45, -.45))
        ties.append(f'<g class="tie {v}"><path d="M{sx:.0f},{sy:.0f} Q{cx:.0f},{cy:.0f} {ex:.0f},{ey:.0f}{head}"/></g>')
        nums.append(f'<g class="tie {v}"><circle cx="{mx:.0f}" cy="{my:.0f}" r="9"/><text x="{mx:.0f}" y="{my + 4:.0f}">{n}</text></g>')
        href = book.line(ref) if ref else None
        if ref and not href:
            sys.exit(f"no paragraph for {ref}: {text}")
        lists[v].append(f"<li>{esc(text)}" + (f' <a href="{href}">Read it ›</a>' if href else "") + "</li>")
    w, h = d["size"]
    fr = "".join(f'<rect class="frame" x="{x}" y="{y}" width="{fw}" height="{fh}" rx="10"/><text class="ft" x="{x + 10}" y="{y + 17}">{esc(t)}</text>'
                 for x, y, fw, fh, t in d.get("frames", []))
    svg = (f'<p class="slide">Slide the drawing sideways to see all of it.</p>\n<div class="dg lx-map" tabindex="0"><span class="open-at"></span><svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="group" aria-label="How the gods are related">'
           f'{fr}<g class="fam"><path class="ln" d="{" ".join(d["lines"] + d["wed"])}"/></g>{"".join(ties)}{"".join(boxes)}{"".join(nums)}</svg></div>')
    body = ('<div class="gd">\n'
            + "".join(f'<input type="radio" name="gv" id="gv-{v}"{" checked" if v == "family" else ""}>' for v, _ in VIEWS)
            + '\n<div class="pick">' + "".join(f'<label for="gv-{v}">{t}</label>' for v, t in VIEWS) + "</div>\n"
            + ('<p class="key"><span><i></i>On the Greek side</span><span><i class="t"></i>On the Trojan side</span></p>\n' if d.get("side") else "")
            + svg + '\n<div class="gl">\n'
            + "\n".join(f'<section class="l-{v}"><h2>{t}</h2>\n<ol>\n' + "\n".join(lists[v]) + "\n</ol></section>" for v, t in VIEWS[1:])
            + "\n<h2>" + esc(d["after"][0]) + "</h2>\n" + "\n".join(f"<p>{esc(p)}</p>" for p in d["after"][1:]) + "\n</div>\n</div>")
    page(book, "gods.html", "The gods", "How the gods are related", esc(d["lede"]), body, data["by"], css=CSS,
         nxt=("family-trees.html", "Family trees"))
    print(f"{slug}: {len(boxes)} figures, {len(ties)} ties; not in the poem's text: {', '.join(book.missing) or 'none'}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
