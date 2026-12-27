#!/usr/bin/env python3
"""Even out Project Gutenberg's files for the adventure shelf before tools/bulk/pg_convert.py, with the Dumas shelf's tool.

Usage: python3 catalog/paths/adventure/prepare.py <folder of PG html files, named <slug>.html> <out folder> [slug ...]

Only headings, footnotes and publishers' matter are touched; no word of the text is changed. MIT licence.
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "h"))
import prepare as base  # noqa: E402

CH1 = r"^CHAPTER (I|1)\b"
NUM = r"^CHAPTER\s+[IVXLC\d]+\s*[.:—–\- ]*\s*"
BOOKS = {
    "twenty-thousand-leagues-under-the-sea": dict(heads=["h2"], start="^PART ONE", part="^PART (ONE|TWO)"),
    "heart-of-darkness": dict(heads=["h2"], start="^I$", word="Part"),
    "typhoon": dict(heads=["h2"], start="^AUTHOR.S NOTE", skip="^TYPHOON$"),
    "rupert-of-hentzau": dict(heads=["h2"], start=CH1),
    "ayesha": dict(heads=["h2"], start="^AUTHOR.S NOTE", skip="^AYESHA The Further"),
    "montezumas-daughter": dict(heads=["h2", "h4"], start="^DEDICATION", skip="^Montezuma.s Daughter$"),
    "nada-the-lily": dict(heads=["h2"], start="^DEDICATION", skip="^NADA THE LILY$"),
    "the-poison-belt": dict(heads=["h3"], start=r"^Chapter I$", text="^TWENTY-EIGHT HOURS"),
    "when-the-sleeper-wakes": dict(heads=["h2"], start=CH1, text="^(But Warming was|He was startled by)"),
    "the-star-rover": dict(heads=["h2"], start=CH1),
    "the-scarlet-plague": dict(heads=["h2"], start="^I$"),
    "the-war-in-the-air": dict(heads=["h2"], start="^PREFACE TO REPRINT", skip="^THE WAR IN THE AIR$", sub=r"^(\d+|I)$"),
    "the-master-of-the-world": dict(heads=["h2"], start="^I\\. ", strip=r"^[IVXLC]+\.\s+"),
    "off-on-a-comet": dict(heads=["h1", "h2"], start=r"^BOOK I\.?$", part=r"^BOOK I+\.?$"),
    "prester-john": dict(heads=["h2", "h3"], start="^TO LIONEL", skip="^CONTENTS"),
    "the-ebb-tide": dict(heads=["h2", "h3"], start=CH1, strip=NUM, skip="QUARTETTE$", part="^PART"),
    "the-wrecker": dict(titles={"Prologue": "Prologue: In the Marquesas", "Epilogue": "Epilogue: To Will H. Low"}, heads=["h2"], start=r"^PROLOGUE", skip="^(IN THE MARQUESAS|THE YARN)"),
    "mr-midshipman-easy": dict(heads=["h3", "h4"], start=r"^CHAPTER I$"),
    "the-ghost-pirates": dict(heads=["h1", "h2"], start="^I$", drop="Gutenberg"),
    "the-boats-of-the-glen-carrig": dict(heads=["h2"], start="^I$"),
    "the-people-of-the-mist": dict(heads=["h2", "h3"], start="^DEDICATION", skip="^(THE PEOPLE OF THE MIST|CONTENTS)$",
        titles={"Envoi the End of the Adventure": "Envoi: The End of the Adventure"}),
    "eric-brighteyes": dict(heads=["h2"], start="^DEDICATION", skip="^ERIC BRIGHTEYES$"),
    "the-monster-men": dict(heads=["h2"], start=r"^1 THE RIFT", strip=r"^\d+\s+"),
    "the-light-that-failed": dict(heads=["h2"], start="^DEDICATION"),
    "king-of-the-khyber-rifles": dict(heads=["h2"], start=r"^Chapter I$"),
    "edisons-conquest-of-mars": dict(heads=["h2"], start=r"^Chapter I\.$", sub="^(?!.The End)"),
    "marie": dict(heads=["h2"], start="^DEDICATION"),
    "child-of-storm": dict(heads=["h2"], start="^DEDICATION"),
    "she-and-allan": dict(heads=["h2"], start="^NOTE BY", skip="^SHE AND ALLAN$"),
    "the-ivory-child": dict(heads=["h2"], start=r"^CHAPTER I\."),
    "the-people-of-the-abyss": dict(heads=["h2"], start="^PREFACE", sub="^CHALLENGE"),
    "john-barleycorn": dict(heads=["h3"], start=r"^CHAPTER I$"),
    "new-arabian-nights": dict(heads=["h2", "h3"], start="^THE SUICIDE CLUB", strip=NUM,
        part="^(THE SUICIDE CLUB|THE RAJAH.S DIAMOND|THE PAVILION ON THE LINKS|PROVIDENCE AND THE GUITAR)$",
        titles={"A Lodging for the Night a Story of Francis Villon": "A Lodging for the Night: A Story of Francis Villon"}),
    "green-mansions": dict(heads=["h2"], start="^FOREWORD", skip="^GREEN MANSIONS$"),
    "the-talisman": dict(heads=["h2"], start="^INTRODUCTION TO", skip="^TALES OF THE CRUSADERS", sub="^While warring"),
    "the-lone-star-ranger": dict(heads=["h1", "h2", "h4"], start="^To CAPTAIN", part="^BOOK I+",
        fixes=[("BOOK I. THE OUTLAW", "BOOK I — THE OUTLAW"), ("BOOK II. THE RANGER", "BOOK II — THE RANGER")] * 2,
        titles={"To CAPTAIN JOHN HUGHES and His Texas Rangers": "To Captain John Hughes and His Texas Rangers"}),
    "kenilworth": dict(heads=["h2"], start="^INTRODUCTION", skip="^KENILWORTH$"),
    "the-bride-of-lammermoor": dict(heads=["h2"], start="^INTRODUCTION TO"),
    "the-children-of-the-new-forest": dict(heads=["h3"], start=r"^Chapter One\."),
    "burning-daylight": dict(heads=["h2", "h3"], start="^PART I$", nth=2, part="^PART I+$"),
    "south-sea-tales": dict(heads=["h2"], start="^THE HOUSE OF MAPUHI", titles={"The Seed of Mccoy": "The Seed of McCoy"}),
    "allan-and-the-holy-flower": dict(heads=["h2"], start=r"^CHAPTER I "),
    "the-brethren": dict(heads=["h2"], start="^DEDICATION",
        fixes=[("Saladin or Ascalon.*", 'Saladin or Ascalon.<a class="fnanchor">[2]</a>'), ("* The eclipse", "The eclipse"),
               ("St. Clare at Acre.*", 'St. Clare at Acre.<a class="fnanchor">[3]</a>'), ("* Those who are curious", "Those who are curious")]),
    "under-the-red-robe": dict(heads=["h2"], text="^Sweep the room", start=r"^CHAPTER I\."),
    "micah-clarke": dict(heads=["h2"], start=r"^Chapter I\."),
    "the-rainbow-trail": dict(heads=["h2"], start="^FOREWORD", strip=r"^[IVXLC]+\.\s+"),
    "the-spirit-of-the-border": dict(heads=["h2", "h3"], start="^A ROMANCE OF", text="^(CRACK|Z\\. G\\.)",
        drop="^(1906|The Spirit of the Border)$", titles={"A Romance of the Early Settlers in the Ohio Valley": "Introduction"}),
    "ann-veronica": dict(heads=["h3"], start="^ANN VERONICA TALKS", sub=r"^Part \d+$"),
    "the-metal-monster": dict(heads=["h2"], text="^Mutely we faced", start="^PROLOGUE"),
    "bardelys-the-magnificent": dict(heads=["h2"], fixes=[("1The door had", "The door had")], start=r"^CHAPTER I\."),
    "stalky-and-co": dict(heads=["h2"], start="IN AMBUSH", skip=r"^Part II\.$",
        fixes=[("SLAVES OF THE LAMP\n", "SLAVES OF THE LAMP, PART I\n"), ("SLAVES OF THE LAMP.\n", "SLAVES OF THE LAMP, PART II\n")]),
    "the-mad-king": dict(heads=["h2"], start="^PART I$", part="^PART I+$", strip=r"^[IVXLC]+\.\s+"),
    "quentin-durward": dict(heads=["h2"], start="^AUTHOR.S INTRODUCTION"),
    "rodney-stone": dict(heads=["h2"], start="^PREFACE", skip="^CONTENTS"),
    "the-refugees": dict(heads=["h2", "h3"], start="^PART I\\.", part="^PART I+\\.", fixes=[("THE END.\n", "THE END-CHAPTER\n")],
        titles={"The End-Chapter": "The End"}),
    "the-valley-of-the-moon": dict(heads=["h1", "h2"], text="^“Why, Bert", start="^BOOK I$", part="^BOOK I+$", fixes=[("CHAPTER 1\n", "CHAPTER I\n")] * 2),
    "tales-of-the-fish-patrol": dict(heads=["h2"], start="^WHITE AND YELLOW"),
    "queen-shebas-ring": dict(heads=["h2"], start=r"^CHAPTER I\."),
    "pearl-maiden": dict(heads=["h2", "h4"], start="^DEDICATION", skip="^PEARL-MAIDEN$",
        fixes=[("<h4>TO GLADYS", "<h4>DEDICATION</h4><p>TO GLADYS"), ("1902.<br>\n<br>\n</h4>", "1902.</p>")]),
    "red-eve": dict(heads=["h1", "h2", "h3"], start="^DEDICATION", skip="^RED EVE$", text="^Ditchingham"),
    "the-last-trail": dict(heads=["h2"], start="^CHAPTER I$"),
    "the-heritage-of-the-desert": dict(heads=["h2"], start=r"^I\. ", strip=r"^[IVXLC]+\.\s+"),
    "the-u-p-trail": dict(heads=["h2"], start="^1$", label=r"\d+"),
    "the-lair-of-the-white-worm": dict(heads=["h2"], start="^CHAPTER I\\b"),
    "salute-to-adventurers": dict(text="^Part of my discomfort", titles={"To Major-General the Hon. Sir Reginald Talbot, K.c.b": "To Major-General the Hon. Sir Reginald Talbot, K.C.B."},
        heads=["h2", "h3", "h5"], start="^TO MAJOR-GENERAL", skip=r"^(CONTENTS|I\. THE SWEET|SALUTE TO)"),
    "a-gentleman-of-france": dict(heads=["h2"], start=r"^CHAPTER I\."),
    "the-sea-lady": dict(heads=["h2"], start="^CHAPTER THE FIRST", strip=r"^CHAPTER THE \w+\.?\s+", sub="^[IVXL]+$", stop="^Transcriber"),
    "the-phantom-ship": dict(heads=["h2", "h3"], start="^Chapter I$"),
}


def cards(m):
    """A telegram or window card drawn with bars and dashes in plain text -> its words, line by line."""
    if "|" not in m[0]:
        return m[0]
    rows = [re.sub(r"\s+", " ", r.replace("|", " ")).strip() for r in m[1].split("\n")]
    return '<p class="poem">' + "<br/>".join(r for r in rows if re.search(r"\w", r)) + "</p>"


def main(src, out, *slugs):
    src, out = Path(src), Path(out)
    tmp = out / "raw"
    tmp.mkdir(parents=True, exist_ok=True)
    typos = json.loads(Path(__file__).with_name("typos.json").read_text(encoding="utf-8"))
    for slug in slugs or BOOKS:
        raw = (src / f"{slug}.html").read_text(encoding="utf-8")
        raw = re.sub(r"<p>(\s*\[\*\] )", r'<p class="footnote">\1', raw)    # Pearl-Maiden: one note not marked as one
        raw = re.sub(r'<p class="footnote">(.*?)</p>', r'<div class="footnote"><p>\1</p></div>', raw, flags=re.S)
        # The newer PG style: <a href="#linknote-1" ...>[1]</a> in the text, <a id="linknote-1"> at the note.
        raw = re.sub(r"\s*\[[^\[\]]{1,300}—JB\]", "", raw)    # the transcriber's asides, not the author's words
        raw = re.sub(r"<pre[^>]*>(.*?)</pre>", cards, raw, flags=re.S)
        raw = raw.replace(' class="pginternal"', "")
        raw = re.sub(r'<a (?=[^>]*href="#(?:linknote-|fn-?)[\d.]+")', '<a class="fnanchor" ', raw)
        if 'class="fnanchor"' not in raw and 'class="footnote"' in raw:    # bare [1] or [*] marks
            parts = re.split(r'(<div class="footnote">.*?</div>)', raw, flags=re.S)
            raw = "".join(x if i % 2 else re.sub(r"\[(\d|\*)\]", r'<a class="fnanchor">[\1]</a>', x) for i, x in enumerate(parts))
        for bad, good in typos.get(slug, []):    # plain scanning errors, each found exactly once
            hits = re.findall(r"(?<![A-Za-z])" + r"\s+".join(map(re.escape, bad.split())) + r"(?![A-Za-z])", raw)
            if len(set(hits)) != 1:
                print(f"   typo not found once: {slug}: {bad} ({len(hits)})")
            for h in hits:
                raw = raw.replace(h, good)
        (tmp / f"{slug}.html").write_text(raw, encoding="utf-8")
        p = base.Prep(BOOKS[slug])
        p.run([tmp / f"{slug}.html"])
        refs = p.write(out, slug)
        t = [u["final"] for u in p.units]
        print(f"== {slug}: {len(t)} ch, {len(p.notes)} notes, {refs} refs, dropped {p.dropped[:9]} {len(p.dropped)}")
        print("   " + " | ".join(t if len(t) < 9 else t[:6] + ["…"] + t[-4:]))
        thin = [(u["final"], sum(len(re.sub("<[^>]+>", "", b).split()) for b in u["blocks"])) for u in p.units]
        print("   thin:", [x for x in thin if x[1] < 200])


if __name__ == "__main__":
    main(*sys.argv[1:])
