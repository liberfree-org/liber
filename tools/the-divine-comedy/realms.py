"""The plan of Dante's three realms: books/the-divine-comedy/realms.html. Run: python3 tools/the-divine-comedy/realms.py"""
import html, pathlib
R = pathlib.Path(__file__).resolve().parents[2]
B = R / "books/the-divine-comedy"
OFF = {"Hell": 2, "Purgatory": 37, "Paradise": 71}   # chapter number minus canto number
# (level, who is there, what happens to them, first canto, last canto, width of the bar in %)
HELL = [
 ("The gate and the shore", "Those who never took a side", "They run after a banner, stung by wasps and flies", 3, 3, 100),
 ("First Circle: Limbo", "The unbaptized, and the great poets and thinkers of the ancient world", "No pain, and no hope", 4, 4, 96),
 ("Second Circle", "The lustful", "Blown about by a storm that never rests", 5, 5, 92),
 ("Third Circle", "The gluttonous", "They lie in cold rain and mud, under Cerberus", 6, 6, 88),
 ("Fourth Circle", "Misers and spendthrifts", "They roll great weights against each other", 7, 7, 84),
 ("Fifth Circle: the Styx", "The angry and the sullen", "They fight in the marsh, or choke beneath it", 7, 8, 80),
 ("Sixth Circle: the city of Dis", "Heretics", "They lie in burning tombs", 9, 11, 76),
 ("Seventh Circle", "The violent, in three rings: against others, themselves, and God, nature, and art", "A river of blood, a wood of living trees, and a rain of fire", 12, 17, 72),
 ("Eighth Circle: Malebolge", "The fraudulent, in ten ditches, from seducers to forgers", "Each ditch has a punishment of its own", 18, 30, 68),
 ("The giants’ pit", "The giants who fought the gods", "They stand chained around the edge", 31, 31, 64),
 ("Ninth Circle: Cocytus", "Traitors to family, country, guests, and benefactors", "They are frozen in the ice, with Lucifer at the center of the Earth", 32, 34, 60),
]
PURG = [
 ("The Earthly Paradise", "Eden, at the summit", "Two rivers: one takes away the memory of sin, the other gives back the memory of good", 28, 33, 60),
 ("Seventh Terrace", "The lustful", "They walk through fire", 25, 27, 64),
 ("Sixth Terrace", "The gluttonous", "They go hungry beneath trees heavy with fruit", 22, 24, 68),
 ("Fifth Terrace", "The greedy and the wasteful", "They lie face down, bound to the ground", 19, 21, 72),
 ("Fourth Terrace", "The slothful", "They run without stopping", 17, 18, 76),
 ("Third Terrace", "The angry", "They walk blind through smoke", 15, 17, 80),
 ("Second Terrace", "The envious", "Their eyes are sewn shut with wire", 13, 14, 84),
 ("First Terrace", "The proud", "They are bent double under stones", 10, 12, 88),
 ("The gate", "An angel with two keys", "He marks seven letters on Dante’s forehead, one for each terrace", 9, 9, 92),
 ("The lower slopes", "Those who repented late", "They wait to be let in", 3, 8, 96),
 ("The shore", "Souls newly landed", "An angel’s boat brings them across the sea", 1, 2, 100),
]
PARA = [
 ("The Empyrean", "All the blessed, in a white rose", "Beyond space and time, where Dante sees God", 30, 33, 100),
 ("Ninth Heaven: the Primum Mobile", "The orders of angels", "The sphere that moves all the others", 27, 29, 96),
 ("Eighth Heaven: the Fixed Stars", "The triumph of Christ, and three apostles", "Peter, James, and John examine Dante on faith, hope, and love", 22, 27, 92),
 ("Seventh Heaven: Saturn", "Those who lived in contemplation", "They climb a golden ladder", 21, 22, 88),
 ("Sixth Heaven: Jupiter", "Just rulers", "Their lights form an eagle that speaks with one voice", 18, 20, 84),
 ("Fifth Heaven: Mars", "Those who fought for the faith", "Their lights form a cross. Dante meets his ancestor", 14, 18, 80),
 ("Fourth Heaven: the Sun", "The wise", "They dance in rings", 10, 14, 76),
 ("Third Heaven: Venus", "Lovers", "They come to Dante like sparks in a flame", 8, 9, 72),
 ("Second Heaven: Mercury", "Those who did good for the sake of fame", "Justinian tells the story of Rome", 5, 7, 68),
 ("First Heaven: the Moon", "Those who broke a vow against their will", "Faint faces, like reflections in clear water", 2, 5, 64),
 ("The ascent", "Dante and Beatrice", "They rise from the Earthly Paradise through the sphere of fire", 1, 1, 60),
]
CSS = """
.rl { list-style: none; padding: 0; margin: 0.6rem 0 1.6rem; }
.rl li { margin: 0 auto 3px; padding: 0.45rem 0.7rem; border-radius: 4px; background: color-mix(in srgb, var(--accent) 12%, var(--sheet)); text-align: center; line-height: 1.35; break-inside: avoid; }
.rl b { display: block; } .rl span { display: block; font-size: 0.86em; }
.rl a { font-size: 0.8em; font-family: var(--sans); }
@media (max-width: 40rem) { .rl li { width: auto !important; } }
"""
e = html.escape
def bars(realm, rows):
    o = []
    for name, who, what, a, z, w in rows:
        f = B / f"ch-{a + OFF[realm]:03d}.html"
        assert f.exists(), f
        c = f"Canto {a}" if a == z else f"Cantos {a} to {z}"
        o.append(f'<li style="width:{w}%"><b>{e(name)}</b><span>{e(who)}.</span><span>{e(what)}.</span><a href="{f.name}">{c} ›</a></li>')
    return '<ol class="rl">\n' + "\n".join(o) + "\n</ol>"
def main():
    body = f"""<h2>Hell</h2>
<p>A funnel under Jerusalem, narrowing to the center of the Earth. The sins grow worse, and the circles smaller, as you go down.</p>
{bars("Hell", HELL)}
<h2>Purgatory</h2>
<p>A mountain in the southern sea, on the far side of the world. Read this one from the bottom: Dante lands on the shore and climbs. The souls here are glad of their pains, because these come to an end.</p>
{bars("Purgatory", PURG)}
<h2>Paradise</h2>
<p>Nine spheres turning around the Earth, each wider than the last, with the Empyrean beyond them. Read this one from the bottom, too. All the blessed live in the Empyrean, and come down to the spheres only so that Dante can understand what he sees.</p>
{bars("Paradise", PARA)}"""
    head = (B / "timeline.html").read_text(encoding="utf-8")
    nav = '<nav class="chapter-nav top" aria-label="Pages"><a href="timeline.html" rel="prev">‹ Timeline</a><a href="contents.html">Contents</a><a href="places.html" rel="next">Places ›</a></nav>'
    script = '<script src="liber.js" defer></script>\n' if 'src="liber.js"' in head else ""
    (B / "realms.html").write_text(f"""<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The three realms · The Divine Comedy</title>
<link rel="stylesheet" href="style.css">
<link rel="prev" href="timeline.html">
<link rel="next" href="places.html">
<style>{CSS}</style>
{script}</head>
<body>
{nav}
<main>
<div class="flow extra">
<h1 class="extra-title">The three realms</h1>
<p class="lede">Where everyone is, and why. Each level opens the canto where Dante reaches it.</p>
{body}
<p class="credit">Plan by Claude (AI) for the Liber edition, made from the poem itself. Not yet reviewed by a person. CC BY 4.0.</p>
</div>
</main>
{nav.replace(' top"', ' bottom"')}
</body>
</html>
""", encoding="utf-8")
    print("realms.html", len(HELL) + len(PURG) + len(PARA), "levels")
main()
