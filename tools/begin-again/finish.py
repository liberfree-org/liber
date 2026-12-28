#!/usr/bin/env python3
"""The parts of Begin Again that tools/queue/release.py can't know: it is written for books with one source.

Usage: python3 tools/begin-again/finish.py     (from the repo root, after release.py)

Rewrites the text, rights, and source lines on the Rights Page and Text page, says which chapters have a recording,
and fills in the store entry. Every replacement must match exactly once. MIT licence.
"""
import json
import re
from pathlib import Path

SLUG = "begin-again"
BOOK = Path("books") / SLUG
SE = "https://standardebooks.org/ebooks/"
PG = "https://www.gutenberg.org/ebooks/"
CC0 = "who dedicate their work to the public domain (CC0); only the text was used"


def link(url, text):
    return f'<a href="{url}">{text}</a>'


TEXT = (
    "<strong>Text.</strong> Works first published between 1597 and 1910, collected for this edition by Sideways. "
    f"Franklin’s {link(SE + 'benjamin-franklin/the-autobiography-of-benjamin-franklin', '<cite>Autobiography</cite>')}, "
    f"Epictetus’s {link(SE + 'epictetus/discourses/george-long', '<cite>Discourses</cite>')} and "
    f"{link(SE + 'epictetus/short-works/george-long', '<cite>Enchiridion</cite>')}, "
    f"Thoreau’s {link(SE + 'henry-david-thoreau/walden', '<cite>Walden</cite>')}, and "
    f"Marcus Aurelius’s {link(SE + 'marcus-aurelius/meditations/george-long', '<cite>Meditations</cite>')} "
    f"come from Standard Ebooks, {CC0}. "
    f"James’s {link(PG + '16287', '<cite>Talks to Teachers</cite>')} (ebook 16287), "
    f"Bacon’s {link(PG + '575', '<cite>Essays</cite>')} (575), and "
    f"Bennett’s {link(PG + '2274', '<cite>How to Live on 24 Hours a Day</cite>')} (2274) come from Project Gutenberg, "
    "without the transcribers’ headers and license.")
CHANGES = (
    "<strong>What we changed.</strong> The chapters are whole, and the words are the authors’ and the translator’s. "
    "The 1916 edition of Franklin behind our text left out his rule for the twelfth virtue, Chastity, without saying so; "
    f"we put it back from {link(PG + '148', 'Project Gutenberg ebook 148')}. "
    "The footnotes of later editors and of the translator are left out.")
RIGHTS = ("<strong>Rights.</strong> The text is in the public domain worldwide: every author, and the translator, George Long, "
          "had died by 1931.")
EDITION = ("<strong>This edition.</strong> The selection, introduction, reading plan, cover, layout, and styling of this edition "
           "are by Sideways and the Liber contributors")
AI = ("the Introduction, Thirty-One Days, About the Authors, Notes, Who’s who, Places, Glossary, and Timeline")
WHO = ("Gary Gilberd reads Franklin; Carl Vonnoh III, Bacon; Christine Rottger, the two talks by Epictetus; "
       "Mark F. Smith, Bennett; and Gord Mackenzie, Thoreau.")
REST = "Your device’s own voice reads William James, Marcus Aurelius, and the Enchiridion."
READ = ("Read to me plays LibriVox recordings (public domain), streamed from the Internet Archive, for twenty of the twenty-three "
        f"chapters: {WHO} {REST}")
ABOUT = f"Recordings for twenty of the twenty-three chapters: {WHO} {REST}"


def edit(name, pairs):
    p = BOOK / name
    s = p.read_text(encoding="utf-8")
    for pattern, new in pairs:
        s, n = re.subn(pattern, lambda m: new, s, flags=re.S)
        assert n == 1, (name, pattern, n)
    p.write_text(s, encoding="utf-8")


def main():
    edit("rights.html", [
        (r"<strong>Text\.</strong>.*?(?=</p>)", f"{TEXT}</p>\n  <p>{CHANGES}"),
        (r"<strong>Rights\.</strong>.*?(?=</p>)", RIGHTS),
        (r"<strong>This edition\.</strong>.*?contributors", EDITION),
        (r"Copy, share and adapt", "Copy, share, and adapt"),
        (r"(?<=appear: )the Notes.*?Timeline", AI),
        (r"The notes, who’s who, timeline and story map were written", "The introduction, reading plan, notes, who’s who, glossary, timeline, and story map were written"),
        (r"Read to me plays .*?Internet Archive\.", READ),
        (r"<strong>Sources\.</strong> Text: .*?</a>\. Cover", "<strong>Sources.</strong> The texts are listed above. Cover"),
        (r"(?<=\(about 1772\))\.", ", from the Art Institute of Chicago."),
        (r"The text keeps the author’s own spelling", "The text keeps each author’s own spelling"),
    ])
    edit("media-text.html", [
        (r"<strong>This text from\.</strong>.*?(?=</p>)", "<strong>This text from.</strong> Standard Ebooks and Project Gutenberg; the Rights Page lists each source"),
        (r"(?<=<strong>Chapters\.</strong> )24", "23"),
    ])
    edit("media-audio.html", [
        (r"The voice that reads this book to you\.", "The voices that read twenty of these chapters to you."),
        (r'<strong>Recording\.</strong>.*?(?=</p>)', "<strong>Recordings.</strong> LibriVox, read by volunteers and given to the public domain: "
         + "; ".join(f'{link(r["page"], r["title"].replace(", LibriVox", ""))} ({r["reader"]})' for r in json.loads((BOOK / "layers/audio.json").read_text(encoding="utf-8"))["recordings"])),
    ])
    edit("end-colophon.html", [(r"libercheck and a person’s review before release", "libercheck, and a separate review by Claude, before release")])

    p = BOOK / "book.json"
    b = json.loads(p.read_text(encoding="utf-8"))
    next(x for x in b["layers"] if x["id"] == "audio")["about"] = ABOUT
    p.write_text(json.dumps(b, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    p = Path("store/catalog.json")
    c = json.loads(p.read_text(encoding="utf-8"))
    e = next(x for x in c["books"] if x["slug"] == SLUG)
    e["author"], e["edition"], e["year"] = b["byline"], "A Sideways anthology", 2026
    hl = [h for h in e["highlights"] if not h.startswith(("Read to me", "Translated by", "Thirty-One Days", "How to Live"))]
    e["highlights"] = [
        "Thirty-One Days: a reading plan with links to each day’s pages and one small thing to try. Start on any day (written by AI and labeled)",
        "How to Live on 24 Hours a Day by Arnold Bennett, complete, and the whole Enchiridion of Epictetus",
        *(h + " (written by AI and labeled)" if h.startswith("Who’s who") and "AI" not in h else h for h in hl),
        "Read to me: LibriVox recordings for 20 of the 23 chapters, in step with the text; your device’s voice reads the rest",
        "Epictetus and Marcus Aurelius in George Long’s translations"]
    p.write_text(json.dumps(c, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("finished", SLUG)


if __name__ == "__main__":
    main()
