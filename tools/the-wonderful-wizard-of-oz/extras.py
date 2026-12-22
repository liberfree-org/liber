#!/usr/bin/env python3
"""Write this book's Music layer and its Map of Oz page.

    python3 tools/the-wonderful-wizard-of-oz/extras.py

Run after tools/liber-layers.py (the map page shows pictures from the Illustrations layer).
The songs are rendered by music.py into books/the-wonderful-wizard-of-oz/music/, the maps by map.py.
"""
import hashlib, html, json, subprocess
from pathlib import Path

BOOK = Path("books/the-wonderful-wizard-of-oz")
WORDS = "words by L. Frank Baum, music by Paul Tietjens, 1902"
TRACKS = {   # track: title, about, scan at archive.org, paragraph, words in it
    "simple-girl": ("Just a Simple Girl from the Prairie", "Dorothy’s song from the 1902 stage show", "b1010933x", "c002-p0001", "Dorothy lived in the midst"),
    "scarecrow": ("Scarecrow", "the Scarecrow’s song from the 1902 stage show, with its dance", "b10109353", "c004-p0048", "the Scarecrow"),
    "when-you-love": ("When You Love, Love, Love!", "sung in the 1902 stage show by the Tin Woodman, Dorothy, and the Scarecrow", "b10109304", "c006-p0047", "While I was in love"),
    "poppy-song": ("Poppy Song", "from the poppy field of the 1902 stage show", "b1028204x", "c009-p0044", "scarlet poppies"),
    "guardian-of-the-gate": ("The Guardian of the Gate", "from the 1902 stage show", "b10109365", "c011-p0044", "a big gate"),
}
STOPS = [   # stop, paragraph, what happens there
    ("The house falls", "c003-p0003", "The cyclone sets the farmhouse down among the Munchkins, in the East."),
    ("Scarecrow", "c004-p0028", "Dorothy lifts him off his pole beside the road."),
    ("Tin Woodman", "c006-p0012", "He has stood rusted in the forest for a year."),
    ("Lion", "c007-p0006", "He bounds out of the trees and roars."),
    ("Poppy field", "c009-p0044", "The river carries the raft off the road, and the way back lies through the poppies."),
    ("Emerald City", "c011-p0044", "The end of the road of yellow brick."),
    ("Wicked Witch of the West", "c013-p0055", "There is no road to her castle. The Winged Monkeys bring Dorothy to it, and later carry everyone back to the City."),
    ("Fighting trees", "c020-p0016", "The edge of the southern forest."),
    ("China country", "c021-p0011", "Behind a high white wall."),
    ("Forest of the beasts", "c022-p0010", "The Lion finds a kingdom."),
    ("Hammer-Heads", "c023-p0009", "They hold the hill, so the Winged Monkeys fly the travelers over it."),
    ("Glinda’s castle", "c023-p0027", "In the country of the Quadlings. From here the Silver Shoes take Dorothy home."),
]


def seconds(p):
    return round(float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                                      capture_output=True, text=True, check=True).stdout))


def music():
    tracks, items, sources = {}, [], {}
    for t, (title, about, scan, at, quote) in TRACKS.items():
        f = BOOK / "music" / f"{t}.mp3"
        h = hashlib.sha256(f.read_bytes()).hexdigest()
        assert f'id="{at}"' in (BOOK / f"ch-{at[1:4]}.html").read_text(encoding="utf-8")
        tracks[t] = {"title": title, "about": f"{about}; {WORDS}", "duration": seconds(f),
                     "src": f"https://media.bookstream.cloud/sha256/{h[:2]}/{h}.mp3"}
        items.append({"at": at, "quote": quote, "track": t})
        sources[t] = f"M. Witmark & Sons, New York, 1902; scan from the Gaylord Music Library, Washington University in St. Louis: https://archive.org/details/{scan}"
    d = {"liber-layer": "0.1", "id": "music", "kind": "music", "title": "Music",
         "by": "Songs from the 1902 stage musical The Wizard of Oz, words by L. Frank Baum and music by Paul Tietjens (public domain), "
               "read from the original sheet music and played by Claude (AI) for Sideways on sampled piano, flute, and violin. "
               "Samples: VSCO 2 Community Edition, Versilian Studios (CC0).",
         "description": "A ♪ where the story reaches one of the songs Baum wrote for the 1902 stage show. Tap it to hear the tune; "
                        "it never plays by itself, and the narration always comes first.",
         "ai": True, "licence": "CC0-1.0", "sources": sources, "tracks": tracks, "items": items}
    (BOOK / "layers" / "music.json").write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def map_page():
    plates = json.loads((BOOK / "layers" / "plates.json").read_text(encoding="utf-8"))["items"]
    pic = {it["full"].split("/")[-1][:-4]: (i, it) for i, it in enumerate(plates)}

    def fig(slug, ch):
        i, it = pic[slug]
        cap = html.escape(it["caption"])
        hide = f' data-ch="{ch}"' if ch else ""
        return (f'<div class="gallery"><figure class="pic"{hide} style="width:calc(100% - 0.9rem)"><a href="{it["full"]}" data-plate="{i}"><img src="{it["full"]}" alt="{cap}" '
                f'width="{it["w"]}" height="{it["h"]}" style="max-height:none"></a><figcaption>{cap}</figcaption></figure></div>')
    stops = []
    for n, (name, at, what) in enumerate(STOPS, 1):
        ch = int(at[1:4])
        assert f'id="{at}"' in (BOOK / f"ch-{ch:03d}.html").read_text(encoding="utf-8")
        stops.append(f'<li value="{n}" data-ch="{ch}"><a href="ch-{ch:03d}.html#{at}">{html.escape(name)}</a>. {html.escape(what)}</li>')
    body = "\n".join([
        '<h1 class="extra-title">Map of Oz</h1>',
        '<p class="lede">Dorothy’s route, stop by stop. Tap a map to see it full size, or a stop to read that moment. '
        'Places after the furthest chapter you have read stay hidden.</p>',
        fig("map-1", 0),
        fig("map-7", 25),
        "<h2>The stops</h2>", "<p>Each stop appears here once you reach it.</p>", "<ol>", *stops, "</ol>",
        "<h2>About this map</h2>",
        "<p>Claude (AI) redrew it from the first printed map of Oz, in the endpapers of Baum’s "
        "<cite>Tik-Tok of Oz</cite> (1914). The countries, the rivers, the road, and most of the stops sit where that map "
        "puts them. It gives no place for the Scarecrow, the Tin Woodman, the Lion, or the forest of the beasts, so we set "
        "those along the way. The route is ours, from the story.</p>",
        "<p><strong>Why is East on the left?</strong> Dorothy starts in the East, among the Munchkins, and the 1914 map has "
        "them on the left. Its first printing had an E on that side of the compass. Later printings swapped the letters, "
        "which looks more like an ordinary map but moves the Munchkins to the West, against the story. "
        '(<a href="https://ozandends.blogspot.com/2015/11/the-emerald-city-in-gutter.html">J. L. Bell tells that history</a>.) '
        "We follow the story.</p>",
        fig("map-1914", 25),
    ])
    (BOOK / "map.html").write_text(f"""<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Map of Oz · The Wonderful Wizard of Oz</title>
<link rel="stylesheet" href="style.css">
<script src="liber.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Pages"></nav>
<main>
<div class="flow extra">
{body}
</div>
</main>
</body>
</html>
""", encoding="utf-8")


if __name__ == "__main__":
    music()
    map_page()
    print("music and map written")
