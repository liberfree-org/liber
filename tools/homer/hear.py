#!/usr/bin/env python3
"""Build the "Hear the Greek" page of a Homer book: books/<slug>/hear.html, hear.js, and hear/NN.json.

    python3 tools/homer/hear.py <slug>

Reads layers/greek-beat.json (the Greek, long syllables in **bold**), tools/<slug>/greek-lines.json (which lines
belong to which paragraph), layers/audio.json (the English narration, if the book has one), and every tools/<slug>/voices/*.json
(a second Odyssey uses the voices of the first):
{"id", "reader", "lang", "label", "page", "licence", "about", "timed", "books": {"1": {"files": [...],
"t": [[line, file, second], ...]}}}. A voice may cover only some Books. Voice files are listed in "order", then by name.

Without the script the page lists every recording. The English words are not copied: hear.js reads them from the
chapter page. The recordings play from the Internet Archive, like the narration.

Licence: MIT (see LICENSE).
"""
import json
import re
import shutil
import sys
from html import escape as esc

from diagram import HERE, ROOT, Book, page

ROMAN = "I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX XXI XXII XXIII XXIV".split()
CSS = """
.hr { max-width: 62rem; margin: 0 auto; }
.hr .bar { position: sticky; top: 0; z-index: 3; background: var(--paper); border-bottom: 1px solid var(--rule); padding: 0.6rem 0; font: 0.9rem var(--sans); }
.hr .bar > div { display: flex; flex-wrap: wrap; gap: 0.45rem; align-items: center; justify-content: center; margin: 0.25rem 0; }
.hr button, .hr select { font: inherit; color: var(--ink); background: var(--sheet); border: 1px solid var(--rule); border-radius: 999px; padding: 0.45rem 0.9rem; min-height: 2.5rem; cursor: pointer; }
.hr button[aria-pressed="true"], .hr button.play { background: var(--accent); border-color: var(--accent); color: var(--paper); }
.hr button:focus-visible, .hr select:focus-visible, .hr .ln:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.hr .now { color: var(--muted); font-size: 0.82rem; text-align: center; min-height: 1.3em; margin: 0.2rem 0 0; }
.hr .row { display: grid; grid-template-columns: 1fr 1fr; gap: 1.6rem; padding: 0.9rem 0; border-bottom: 1px solid var(--rule); }
.hr .gr { font-size: 1.06rem; line-height: 1.75; }
.hr .ln { display: grid; grid-template-columns: 2.4rem 1fr; border-radius: 4px; cursor: pointer; }
.hr .ln i { font: 0.68rem/2.4 var(--sans); color: var(--muted); font-style: normal; }
.hr .ln b { font-weight: 700; }
.hr.plain .ln b { font-weight: inherit; }
.hr .ln.on, .hr .en.on { background: color-mix(in srgb, var(--accent) 16%, transparent); }
.hr .en { margin: 0; white-space: pre-line; line-height: 1.6; border-radius: 4px; }
.hr .recs { font-size: 0.95em; }
@media (max-width: 719px) { .hr .row { grid-template-columns: 1fr; gap: 0.6rem; } .hr .gr { font-size: 1rem; } .hr .en { font-size: 0.95rem; color: var(--muted); } }
"""


def main(slug):
    book, src = Book(slug), ROOT / "tools" / slug
    beat = json.loads((book.dir / "layers" / "greek-beat.json").read_text(encoding="utf-8"))
    audio_p = book.dir / "layers" / "audio.json"   # no English reading of this translation: no English voice
    audio = json.loads(audio_p.read_text(encoding="utf-8")) if audio_p.exists() else None
    greek = src if (src / "voices").is_dir() else ROOT / "tools" / "the-odyssey"   # another translation, the same Greek
    voices = [json.loads(f.read_text(encoding="utf-8")) for f in sorted((greek / "voices").glob("*.json"))]
    voices.sort(key=lambda v: v.get("order", 9))
    out = book.dir / "hear"
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir()
    rows = {}
    for it in beat["items"]:
        if it["at"] in book.lines:
            b, a, z = book.lines[it["at"]]
            text = it["text"].split("\n")
            n = int(re.match(r"\d+", str(a))[0])
            rows.setdefault(int(b), []).append([it["at"], [[str(n + i), t] for i, t in enumerate(text)]])
    recs = []
    for b, paras in sorted(rows.items()):
        labels = [x[0] for _, ls in paras for x in ls]
        ch = paras[0][0][1:4]
        data = {"book": b, "file": f"ch-{ch}.html", "paras": paras, "voices": {}}
        links = []
        for v in voices:
            if str(b) not in v["books"]:
                continue
            t = v["books"][str(b)]
            at = {}
            for line, f, s in t["t"]:
                at.setdefault(str(line), [f, round(s, 1)])
            data["voices"][v["id"]] = {"files": t["files"], "t": [[x, *at[x]] for x in labels if x in at]}
            missing = [x for x in labels if x not in at]
            if len(missing) > 12:
                print(f"Book {b}, {v['id']}: {len(missing)} lines have no time")
            links.append(f'{esc(v["reader"])}: ' + " ".join(f'<a href="{esc(u)}">{i + 1}</a>' for i, u in enumerate(t["files"])))
        en = audio and audio["chapters"].get(f"ch-{ch}.html")
        if en:
            t = json.loads((book.dir / en["file"]).read_text(encoding="utf-8"))
            data["voices"]["en"] = {"files": [en["src"]], "t": [[x["at"], 0, round(x["t"], 1)] for x in t["items"]]}
            links.append(f'{esc(audio["reader"])}: <a href="{esc(en["src"])}">1</a>')
        (out / f"{b:02d}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        recs.append(f"<li><strong>Book {ROMAN[b - 1]}</strong> · " + " · ".join(links) + "</li>")
    who = [{"id": v["id"], "label": v["label"], "lang": v["lang"], "books": sorted(map(int, v["books"]))} for v in voices]
    if audio:
        who.append({"id": "en", "label": f'{audio["reader"]}, in English', "lang": "en", "books": sorted(rows)})
    (out / "voices.json").write_text(json.dumps({"slug": slug, "voices": who}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    shutil.copy(HERE / "hear.js", book.dir / "hear.js")
    about = "".join(f'<li><a href="{esc(v["page"])}">{esc(v["reader"])}</a> reads in Greek. {esc(v["about"])} '
                    f'{"Licence " + v["licence"].replace("CC-BY-4.0", "CC BY 4.0") if v["licence"].startswith("CC") else "Public domain"}. '
                    f'{esc(v.get("timed", ""))}</li>' for v in voices).replace("Licence", "License")
    if audio:
        about += (f'<li><a href="{esc(audio["page"])}">{esc(audio["reader"])}</a> reads this English translation for LibriVox. Public domain.</li>')
    body = f"""<div class="hr" id="hear">
<div class="stage"></div>
<h2>How the beat works</h2>
<p>Every line has six beats. Each beat opens with a long syllable, and then comes either one more long syllable or two short ones: <strong>dum</strong>-da-da or <strong>dum</strong>-<strong>dum</strong>. The fifth beat is nearly always <strong>dum</strong>-da-da, and the last is two syllables. The long syllables are in bold. It is length that counts in Greek, not loudness.</p>
<h2>The voices</h2>
<ul class="recs">{about}</ul>
<h2>The recordings, Book by Book</h2>
<ul class="recs">
{chr(10).join(recs)}
</ul>
</div>
<script src="hear.js" defer></script>"""
    page(book, "hear.html", "Hear the Greek", "Hear the Greek",
         "Homer was sung before he was written down. Pick a voice, press play, and follow the lines as they are read, with the English beside them.",
         body, beat["by"], css=CSS)
    print(f"{slug}: {len(rows)} Books, voices: {', '.join(v['label'] for v in who)}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
