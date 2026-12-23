#!/usr/bin/env python3
"""Draw the Map of Oz with Dorothy's route, as SVG.

    python3 tools/the-wonderful-wizard-of-oz/map.py <out folder>

Redrawn from the first printed map of Oz ("Map of the Marvelous Land of Oz, drawn by
Prof. Wogglebug, T.E.", endpapers of Tik-Tok of Oz, 1914; Baum and John R. Neill, public
domain). Coordinates are those of the 1914 map scaled to 1920 x 1339. East is on the
left, as the first printing had it and as the story needs: Dorothy starts in the
Munchkin country of the East. The 1914 map has no place for the Scarecrow, the Tin
Woodman, the Lion, or the forest of the beasts: we set those along the way.

Writes oz-1.svg ... oz-7.svg: the journey so far at seven points in the story (7 = all).
"""
import os, sys

BLUE, PURPLE, YELLOW, RED, GREEN = "#8fb9dc", "#b9a0cc", "#f3d977", "#e08a78", "#a9d3a0"
GILL = [(82,92),(130,68),(250,86),(400,92),(560,84),(740,98),(930,92),(1040,84),(1070,100),(1220,98),(1375,103),(1325,140),(1375,160),(1370,210),(1385,240),(1370,290),(1310,340),(1300,400),(1270,440),(1210,465),(1165,515),(1130,530),(1055,512),(1000,490),(950,465),(905,453),(885,455),(790,405),(640,385),(575,325),(510,282),(430,270),(380,215),(345,160),(270,108),(180,118),(110,112)]
MUNCH = [(135,110),(180,118),(270,108),(345,160),(380,215),(430,270),(510,282),(575,325),(640,385),(790,405),(885,455),(870,492),(805,505),(790,570),(755,620),(765,670),(800,710),(805,770),(830,835),(800,875),(665,895),(560,905),(535,930),(550,970),(440,1000),(340,1080),(325,1150),(275,1213),(180,1235),(100,1240),(80,1200),(100,1100),(90,1000),(110,920),(95,800),(125,735),(100,680),(100,560),(125,480),(95,400),(110,330),(105,260),(135,200),(125,150)]
QUAD = [(830,835),(900,812),(1030,800),(1145,825),(1190,858),(1310,850),(1350,880),(1370,925),(1480,935),(1540,1010),(1640,1040),(1740,1110),(1810,1190),(1822,1240),(1780,1265),(1700,1238),(1560,1220),(1400,1235),(1200,1220),(1000,1228),(800,1218),(600,1218),(450,1235),(275,1213),(325,1150),(340,1080),(440,1000),(550,970),(535,930),(560,905),(665,895),(800,875)]
WINK = [(1375,103),(1550,72),(1700,82),(1800,76),(1845,112),(1820,170),(1830,240),(1815,330),(1835,450),(1820,600),(1835,750),(1820,900),(1835,1000),(1810,1190),(1740,1110),(1640,1040),(1540,1010),(1480,935),(1370,925),(1350,880),(1310,850),(1190,858),(1145,825),(1185,740),(1175,680),(1085,605),(1075,550),(1055,512),(1130,530),(1165,515),(1210,465),(1270,440),(1300,400),(1310,340),(1370,290),(1385,240),(1370,210),(1375,160),(1325,140)]
CITY = [(905,453),(950,465),(1000,490),(1055,512),(1075,550),(1085,605),(1175,680),(1185,740),(1145,825),(1030,800),(900,812),(830,835),(805,770),(800,710),(765,670),(755,620),(790,570),(805,505),(870,492),(885,455)]
RIVERS = [[(165,170),(190,215),(245,255),(275,320),(325,365),(312,410),(390,455),(335,490),(400,560),(405,640),(490,720),(570,725),(640,768),(740,806),(810,750),(880,760),(950,803)],
          [(490,720),(480,800),(420,870),(425,925),(290,975),(210,920),(175,850),(200,760),(140,690),(100,690)],
          [(1140,760),(1220,772),(1300,765),(1355,670),(1430,660),(1440,560),(1500,435),(1570,330),(1680,250),(1610,180),(1500,170),(1350,125)],
          [(1500,435),(1590,468),(1690,490),(1680,560),(1710,700),(1690,800),(1600,890),(1560,950),(1500,955)]]
# number, name, x, y, label dx, dy, anchor
STOPS = [
 (1, "The house falls", 190, 688, -52, -44, "start"),
 (2, "Scarecrow", 330, 738, 0, 78, "middle"),
 (3, "Tin Woodman", 455, 718, 10, -44, "middle"),
 (4, "Lion", 575, 700, 0, 76, "middle"),
 (5, "Poppy field", 712, 772, 0, 80, "middle"),
 (6, "Emerald City", 965, 622, 0, -48, "middle"),
 (7, "Wicked Witch of the West", 1235, 497, 46, 12, "start"),
 (8, "Fighting trees", 945, 925, -40, 12, "end"),
 (9, "China country", 1085, 985, 42, 0, "start"),
 (10, "Forest of the beasts", 1215, 1072, -42, 14, "end"),
 (11, "Hammer-Heads", 1405, 985, 42, 30, "start"),
 (12, "Glinda’s castle", 850, 1172, -42, 12, "end"),
]
AT = {n: (x, y) for n, _, x, y, *_ in STOPS}
# legs: between stops, with bends, and how she went ("road", "walk", "air")
LEGS = {
 2: [("road", [AT[1], (235, 752), AT[2]])],
 3: [("road", [AT[2], AT[3]])],
 4: [("road", [AT[3], AT[4]])],
 5: [("road", [AT[4], (650, 700), AT[5]])],
 6: [("road", [AT[5], (770, 680), (870, 650), AT[6]])],
 7: [("walk", [AT[6], (1090, 585), AT[7]])],
 7.5: [("air", [AT[7], (1130, 440), (1040, 520), AT[6]])],
 8: [("walk", [AT[6], (990, 780), AT[8]])],
 9: [("walk", [AT[8], AT[9]])],
 10: [("walk", [AT[9], AT[10]])],
 11: [("walk", [AT[10], (1310, 1060), AT[11]])],
 12: [("air", [AT[11], (1290, 1165), (1060, 1200), AT[12]])],
 13: [("air", [AT[12], (760, 1235), (690, 1345)])],
}
VIEWS = [1, 4, 6, 7, 7.5, 12, 13]     # how far each drawing goes


def curve(pts, close=False):
    n = len(pts)
    g = (lambda i: pts[i % n]) if close else (lambda i: pts[max(0, min(n - 1, i))])
    d = f"M{pts[0][0]} {pts[0][1]}"
    for i in range(n if close else n - 1):
        a, b, c, e = g(i - 1), g(i), g(i + 1), g(i + 2)
        d += " C" + " ".join(f"{v:.0f}" for v in (b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]))
    return d + ("Z" if close else "")


def text(x, y, s, size, anchor="middle", extra="", halo=True):
    h = ' paint-order="stroke" stroke="#fdf8ea" stroke-width="9" stroke-linejoin="round"' if halo else ""
    return f'<text x="{x}" y="{y}" font-size="{size}" text-anchor="{anchor}"{h} {extra}>{s}</text>'


def trees(x, y, n, col):
    import random
    r = random.Random(int(x))
    out = ""
    for i in range(n):
        a, b = x + r.uniform(-85, 85), y + r.uniform(-38, 38)
        out += f'<path d="M{a:.0f} {b:.0f}l-11 24h22z" fill="{col}" stroke="#3b3a30" stroke-width="1.5"/>'
    return out


def draw(upto):
    o = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1400" font-family="Georgia, \'Liberation Serif\', \'Times New Roman\', serif" fill="#26231c">',
         '<rect width="1920" height="1400" fill="#efe3c4"/><rect x="14" y="14" width="1892" height="1372" fill="none" stroke="#7a2f25" stroke-width="10"/>']
    faint = 'fill="#8c7a55" letter-spacing="{}"'
    o.append(text(960, 60, "IMPASSABLE DESERT", 30, extra=faint.format(34), halo=False))
    o.append(text(1240, 1312, "GREAT SANDY WASTE", 30, extra=faint.format(34), halo=False))
    o.append(text(0, 0, "SHIFTING SANDS", 30, extra=faint.format(34) + ' transform="translate(62 690) rotate(-90)"', halo=False))
    o.append(text(0, 0, "DEADLY DESERT", 30, extra=faint.format(34) + ' transform="translate(1868 640) rotate(90)"', halo=False))
    for pts, col in ((WINK, YELLOW), (GILL, PURPLE), (MUNCH, BLUE), (QUAD, RED), (CITY, GREEN)):
        o.append(f'<path d="{curve(pts, True)}" fill="{col}" stroke="#4a4436" stroke-width="4" stroke-linejoin="round"/>')
    for r in RIVERS:
        o.append(f'<path d="{curve(r)}" fill="none" stroke="#3f7396" stroke-width="6" stroke-linecap="round" opacity=".5"/>')
    big = 'letter-spacing="12" opacity=".62"'
    for x, y, a, b in ((400, 520, "MUNCHKIN", "COUNTRY"), (760, 235, "GILLIKIN", "COUNTRY"), (1580, 590, "WINKIE", "COUNTRY")):
        o.append(text(x, y, a, 58, extra=big, halo=False)); o.append(text(x, y + 62, b, 40, extra=big, halo=False))
    o.append(text(1560, 1150, "QUADLING", 50, extra=big, halo=False)); o.append(text(1590, 1200, "COUNTRY", 34, extra=big, halo=False))
    # the road of yellow brick, as printed in 1914: from the edge of the East to the City
    road = curve([(100, 770), (330, 738), (575, 700), (770, 680), (965, 622)])
    o.append(f'<path d="{road}" fill="none" stroke="#7d6420" stroke-width="20"/><path d="{road}" fill="none" stroke="#f7d23e" stroke-width="13"/><path d="{road}" fill="none" stroke="#a88719" stroke-width="13" stroke-dasharray="2 13"/>')
    if upto < 2:
        o.append(text(420, 812, "Road of yellow brick", 36, extra='font-style="italic"'))
    if upto >= 5:
        for i in range(22):
            o.append(f'<circle cx="{645 + (i * 47) % 135}" cy="{738 + (i * 29) % 70}" r="7" fill="#c8301f" stroke="#5d1710" stroke-width="1.5"/>')
    if upto >= 8:
        o.append(trees(945, 925, 9, "#5c7a45"))
    if upto >= 10:
        o.append(trees(1215, 1072, 9, "#5c7a45"))
    if upto >= 11:
        o.append('<path d="M1330 1035l45-62 40 50 38-66 52 78z" fill="#a4614f" stroke="#4a2a22" stroke-width="3"/>')
    # the City itself
    o.append('<g stroke="#1f5a34" stroke-width="3" fill="#2f9a57"><path d="M925 662v-46l12-20 12 20v18h8v-40l14-26 14 26v40h8v-18l12-20 12 20v46z"/></g>')
    if upto < 6:
        o.append(text(965, 540, "Emerald City", 44))
    for k, legs in LEGS.items():
        if k > upto:
            continue
        for kind, pts in legs:
            dash = "2 20" if kind == "air" else "26 15"
            o.append(f'<path d="{curve(pts)}" fill="none" stroke="#fff8e6" stroke-width="15" stroke-linecap="round" opacity=".85"/>'
                     f'<path d="{curve(pts)}" fill="none" stroke="#7a1f1a" stroke-width="8" stroke-linecap="round" stroke-dasharray="{dash}"/>')
    for n, name, x, y, dx, dy, anchor in STOPS:
        if n > upto:
            continue
        o.append(f'<circle cx="{x}" cy="{y}" r="27" fill="#7a1f1a" stroke="#fff8e6" stroke-width="5"/>'
                 f'<text x="{x}" y="{y + 11}" font-size="33" font-weight="bold" text-anchor="middle" fill="#fff8e6">{n}</text>')
    for n, name, x, y, dx, dy, anchor in STOPS:
        if n <= upto:
            words = name.split(" of the ") if n in (7, 10) else [name]
            if len(words) == 2:
                words[1] = "of the " + words[1]
            for i, w in enumerate(words):
                o.append(text(x + dx, y + dy + i * 40 - (18 if len(words) == 2 else 0), w, 40, anchor))
    if upto >= 13:
        o.append(text(720, 1352, "Home to Kansas", 40, "start"))
    # compass: East on the left
    o.append('<g transform="translate(1215 235)" stroke="#26231c" stroke-width="4"><path d="M0-78V78M-78 0H78"/><path d="M0-92l-13 26h26z" fill="#7a1f1a"/><circle r="11" fill="#fdf8ea"/></g>')
    o += [text(1215, 135, "N", 38), text(1215, 353, "S", 38), text(1113, 248, "E", 38), text(1317, 248, "W", 38)]
    o.append("</svg>")
    return "\n".join(o)


if __name__ == "__main__":
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for i, v in enumerate(VIEWS, 1):
        open(f"{out}/oz-{i}.svg", "w").write(draw(v) + "\n")
    print(len(VIEWS), "maps")
