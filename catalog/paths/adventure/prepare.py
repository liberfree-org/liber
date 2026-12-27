#!/usr/bin/env python3
"""Even out Project Gutenberg's files for the adventure shelf before tools/bulk/pg_convert.py, with the Dumas shelf's tool.

Usage: python3 catalog/paths/adventure/prepare.py <folder of PG html files, named <slug>.html> <out folder> [slug ...]

Only headings, footnotes and publishers' matter are touched; no word of the text is changed. MIT licence.
"""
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
    "the-wrecker": dict(heads=["h2"], start=r"^PROLOGUE", skip="^(IN THE MARQUESAS|THE YARN)"),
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
    "the-jewel-of-seven-stars": dict(heads=["h2"], start="^Chapter I ", strip=NUM),
}


def main(src, out, *slugs):
    src, out = Path(src), Path(out)
    tmp = out / "raw"
    tmp.mkdir(parents=True, exist_ok=True)
    for slug in slugs or BOOKS:
        raw = (src / f"{slug}.html").read_text(encoding="utf-8")
        raw = re.sub(r'<p class="footnote">(.*?)</p>', r'<div class="footnote"><p>\1</p></div>', raw, flags=re.S)
        # The newer PG style: <a href="#linknote-1" ...>[1]</a> in the text, <a id="linknote-1"> at the note.
        raw = re.sub(r"\s*\[[^\[\]]{1,300}—JB\]", "", raw)    # the transcriber's asides, not the author's words
        raw = raw.replace(' class="pginternal"', "")
        raw = re.sub(r'<a (?=[^>]*href="#(?:linknote-|fn-?)[\d.]+")', '<a class="fnanchor" ', raw)
        if 'class="fnanchor"' not in raw and 'class="footnote"' in raw:    # bare [1] or [*] marks
            parts = re.split(r'(<div class="footnote">.*?</div>)', raw, flags=re.S)
            raw = "".join(x if i % 2 else re.sub(r"\[(\d|\*)\]", r'<a class="fnanchor">[\1]</a>', x) for i, x in enumerate(parts))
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
