#!/usr/bin/env python3
"""Even out Project Gutenberg's nonfiction files before tools/bulk/pg_convert.py.

Usage: python3 catalog/paths/i/prepare.py <folder of PG files, named pgNNNNN.html> <out folder> [slug ...]

Writes one plain HTML file per book: an <h2> per chapter with its reading title, <h3> for a heading inside a chapter,
and the author's footnotes after a last "FOOTNOTES" heading, where tools/bulk/pg_footnotes.py finds them.
Printed contents, title pages, page numbers, and transcribers' notes are left out. No word of the text is changed.
MIT licence. Needs beautifulsoup4.
"""
import copy
import json
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "tools/bulk"))
from pg_convert import tidy_title  # noqa: E402

HEADS = re.compile(r"^h[1-6]$")


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


class Doc:
    def __init__(self, path):
        self.path = path
        self.s = BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser")
        for c in self.s.find_all(string=lambda x: isinstance(x, Comment)):
            c.extract()
        for x in self.s.select(".pg-boilerplate, #pg-header, #pg-footer, #pg-machine-header, .pagenum, .pageno, script, style, head"):
            if not x.decomposed:
                x.decompose()

    def heads(self):
        return self.s.body.find_all(HEADS)

    def head(self, text, nth=0):
        hits = [h for h in self.heads() if norm(h.get_text(" ")).lower().startswith(text.lower())]
        if len(hits) <= nth:
            raise SystemExit(f"heading not found: {text!r} ({nth})")
        return hits[nth]

    def set(self, h, title, level="h2"):
        h.name = level
        h.attrs = {}
        h.string = title

    def before(self, el):
        """Drop everything in front of el."""
        for x in list(el.find_all_previous()):
            if x not in el.parents and not x.decomposed and x.name not in ("body", "html"):
                x.extract()
        for t in list(el.find_all_previous(string=True)):
            t.extract()

    def after(self, el, self_too=True):
        for x in list(el.find_all_next()):
            if x not in el.descendants and not x.decomposed:
                x.extract()
        for t in list(el.find_all_next(string=True)):
            if el not in t.parents:
                t.extract()
        if self_too:
            el.extract()

    def notes(self, pairs):
        """pairs: [(marker element, note element)] in text order -> [n] in the text and a FOOTNOTES section."""
        sec = self.s.new_tag("h2")
        sec.string = "FOOTNOTES"
        out = [sec]
        for n, (mark, note) in enumerate(pairs, 1):
            mark.replace_with(NavigableString(f"[{n}]"))
            div = self.s.new_tag("div", attrs={"class": "footnote"})
            lab = self.s.new_tag("span", attrs={"class": "label"})
            lab.string = f"[{n}]"
            div.append(lab)
            for p in ([note] if note.name == "p" else note.find_all("p")):
                p.extract()
                p.attrs = {}
                div.append(p)
            out.append(div)
        for x in out:
            self.s.body.append(x)


def headline(t):
    """tidy_title plus the small verbs, hyphens, and curly apostrophes it leaves alone."""
    t = tidy_title(t).replace("'", "’").replace("’S", "’s")
    t = re.sub(r"(?<= )(be|is)(?= )", lambda m: m[1].title(), t)
    return re.sub(r"(?<= )As(?= )", "as", t).replace("Thought-factor", "Thought-Factor")


def strip_label(p, rx):
    """Take "1 (return)", "[A]", "12." and the like off the front of a note."""
    for a in p.find_all("a"):
        if a.get("href", "").startswith("#") or not norm(a.get_text()):
            a.extract()
    for t in list(p.find_all(string=True)):
        if not t.strip():
            continue
        new = re.sub(rx, "", str(t), count=1)
        if new != str(t):
            t.replace_with(NavigableString(new))
        break


def common_sense(d):
    q = d.s.find(id="quakers")
    p = q.find_next("p")
    h = d.s.new_tag("h2")
    h.string = "To the Quakers"
    p.insert_before(h)
    for t, title in [("INTRODUCTION", "Introduction"),
                     ("OF THE ORIGIN", "Of the Origin and Design of Government in General"),
                     ("OF MONARCHY", "Of Monarchy and Hereditary Succession"),
                     ("THOUGHTS ON", "Thoughts on the Present State of American Affairs"),
                     ("OF THE PRESENT ABILITY", "Of the Present Ability of America"),
                     ("APPENDIX", "Appendix")]:
        d.set(d.head(t), title)
    d.before(d.head("Introduction"))
    d.after(d.head("On Common Sense"))


def utopia(d):
    names = {"INTRODUCTION": "Introduction", "DISCOURSES": "Discourses of Raphael Hythloday, of the Best State of a Commonwealth",
             "OF THEIR TOWNS": "Of Their Towns, Particularly of Amaurot", "OF THEIR MAGISTRATES": "Of Their Magistrates",
             "OF THEIR TRADES": "Of Their Trades, and Manner of Life", "OF THEIR TRAFFIC": "Of Their Traffic",
             "OF THE TRAVELLING": "Of the Travelling of the Utopians", "OF THEIR SLAVES": "Of Their Slaves, and of Their Marriages",
             "OF THEIR MILITARY": "Of Their Military Discipline", "OF THE RELIGIONS": "Of the Religions of the Utopians"}
    for t, title in names.items():
        d.set(d.head(t), title)
    d.before(d.head("Introduction"))


def augustine(d):
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t.startswith("BOOK "):
            d.set(h, "Book " + t.split()[1])
    d.before(d.head("Book I"))


def poetics(d):
    for h in d.heads():
        t = norm(h.get_text(" "))
        if re.fullmatch(r"\d+", t):
            d.set(h, f"Chapter {t}")
    d.before(d.head("Chapter 1"))


def utilitarianism(d):
    names = ["General Remarks", "What Utilitarianism Is", "Of the Ultimate Sanction of the Principle of Utility",
             "Of What Sort of Proof the Principle of Utility Is Susceptible", "On the Connexion between Justice and Utility"]
    for h in [h for h in d.heads() if norm(h.get_text()).startswith("CHAPTER ")]:
        sub = h.find_next(class_="xhtml_center")
        name = names.pop(0)
        assert norm(sub.get_text()).strip(".").lower() == name.lower(), norm(sub.get_text())
        sub.extract()
        d.set(h, name)
    pairs = []
    for a in d.s.find_all("a", href=re.compile(r"^#Footnote_")):
        note = d.s.find(id=a["href"][1:]).find_next(class_="note")
        pairs.append((a, note))
    for _, n in pairs:
        n.extract()
    for a in d.s.find_all("a", href=re.compile(r"^#FNanchor")):
        a.extract()
    for x in d.s.find_all(string=re.compile("^FOOTNOTES:$")):
        x.parent.extract()
    d.before(d.head("General Remarks"))
    d.notes(pairs)


def pensees(d):
    fn = {x.find("a", id=True)["id"]: x for x in d.s.select("div.footnote")}
    first = d.head("SECTION I")
    d.before(first)
    for x in fn.values():
        x.extract()
    end = d.head("NOTES")
    d.after(end)
    pairs = []
    for a in d.s.select("a.fnanchor"):
        note = fn[a["href"][1:]]
        for lab in note.select("span.label"):
            lab.extract()
        for p in note.find_all("p"):
            for a2 in p.find_all("a"):
                if not norm(a2.get_text()):
                    a2.extract()
        pairs.append((a, note))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if h.name == "h2":
            sub = h.find_next("h3")
            title = tidy_title(norm(sub.get_text(" ")))
            sub.extract()
            d.set(h, t.replace("SECTION", "Section") + ": " + title)
        elif h.name in ("h3", "h4"):
            d.set(h, t, "h3")
    d.notes(pairs)


def dreams(d):
    names = {"INTRODUCTORY REMARKS": "Introductory Remarks", "PREFACE TO THE SECOND": "Preface to the Second Edition",
             "PREFACE TO THE THIRD": "Preface to the Third Edition", "TRANSLATOR": "Translator’s Preface",
             "I THE SCIENTIFIC": "I. The Scientific Literature on the Problems of the Dream",
             "II METHOD": "II. Method of Dream Interpretation", "III THE DREAM": "III. The Dream Is the Fulfilment of a Wish",
             "IV DISTORTION": "IV. Distortion in Dreams", "V THE MATERIAL": "V. The Material and Sources of Dreams",
             "VI THE DREAM-WORK": "VI. The Dream-Work", "VII THE PSYCHOLOGY": "VII. The Psychology of the Dream Activities"}
    fn = {x["id"]: x for x in d.s.select("div.footnote")}
    for x in fn.values():
        x.extract()
    toc, one = d.head("CONTENTS"), d.head("I THE SCIENTIFIC")
    for x in list(toc.find_all_next()):
        if x is one:
            break
        if x not in one.parents and not x.decomposed:
            x.extract()
    toc.extract()
    heads = {k: d.head(k) for k in names}
    marks = [a for a in d.s.find_all("a", href=re.compile(r"^#f")) if a["href"][1:] in fn]
    pairs = [(a, fn[a["href"][1:]]) for a in marks]
    for _, n in pairs:
        strip_label(n.find("p"), r"^\s*\.\s*")
    for k, h in heads.items():
        for a, _ in pairs:      # a note on a heading moves to the end of the chapter's first paragraph
            if h in a.parents:
                h.find_next("p").append(a.extract())
        d.set(h, names[k])
    d.after(d.head("VIII LITERARY"))
    pairs = [(a, n) for a, n in pairs if a.find_parent("body")]
    used = set()
    for i, (a, n) in enumerate(pairs):      # the book points to some notes twice: each marker gets its own copy
        if id(n) in used:
            pairs[i] = (a, copy.copy(n))
        used.add(id(n))
    for g in d.s.select("div.linegroup"):       # verse
        par = d.s.new_tag("p")
        for ln in g.select("div.line"):
            for c in list(ln.contents):
                par.append(c.extract())
            par.append(d.s.new_tag("br"))
        g.replace_with(par)
    for dl in d.s.find_all("dl"):       # a numbered list set as terms and definitions
        for dt in dl.find_all("dt"):
            dd, par = dt.find_next("dd"), d.s.new_tag("p")
            par.string = norm(dt.get_text()) + " " + norm(dd.get_text())
            dl.insert_before(par)
        dl.extract()
    order = {id(a): i for i, a in enumerate(d.s.find_all("a"))}
    pairs.sort(key=lambda x: order[id(x[0])])
    d.before(heads["INTRODUCTORY REMARKS"])
    for h in d.heads():
        if h.name == "h3":
            d.set(h, re.sub(r"\(\s*(\w)\s*\)", r"(\1)", norm(h.get_text(" "))).strip(" ."), "h3")
    d.notes(pairs)


def thinketh(d):
    first = d.s.find("p", class_="poem")
    h = d.s.new_tag("h2")
    h.string = "Epigraph"
    verse = first.extract()
    fore = d.head("FOREWORD")
    d.before(fore)
    fore.insert_before(h)
    h.insert_after(verse)
    d.set(fore, "Foreword")
    d.head("AS A MAN THINKETH").extract()
    for h in d.heads():
        if h.name == "h3":
            d.set(h, headline(norm(h.get_text(" "))))


def bennett(d):
    heads = d.heads()
    d.before(heads[[norm(h.get_text()) for h in heads].index("PREFACE TO THIS EDITION")])
    pre = d.head("PREFACE TO THIS")
    toc, one = d.head("CONTENTS"), d.head("I")
    for x in list(toc.find_all_next()):
        if x is one:
            break
        if x not in one.parents:
            x.extract()
    toc.extract()
    d.set(pre, "Preface")
    for h in d.heads():
        t = norm(h.get_text(" "))
        if re.fullmatch(r"[IVX]+", t):
            sub = h.find_next("h3")
            title = headline(norm(sub.get_text(" ")))
            sub.extract()
            d.set(h, title)


def profundis(d):
    d.before(d.head("DE PROFUNDIS"))
    d.set(d.head("DE PROFUNDIS"), "De Profundis")


def darwin(d):
    toc = d.head("CONTENTS")
    start = d.s.find(string=re.compile("My father’s autobiographical")).find_parent("p")
    for x in list(toc.find_all_next()):
        if x is start:
            break
        if x not in start.parents:
            x.extract()
    d.before(toc)
    d.set(toc, "Birth to Cambridge")
    for k, t in {"CAMBRIDGE": "Cambridge, 1828–1831", "“VOYAGE": "Voyage of the “Beagle,” December 27, 1831, to October 2, 1836",
                 "FROM MY RETURN": "From My Return to England to My Marriage", "FROM MY MARRIAGE": "From My Marriage to Our Leaving London",
                 "RESIDENCE": "Residence at Down, 1842 to 1876", "MY SEVERAL": "My Several Publications",
                 "WRITTEN MAY": "Written May 1st, 1881"}.items():
        d.set(d.head(k), t)


def crowd(d):
    first = d.head("INTRODUCTION. THE ERA")
    d.before(first)
    d.set(first, "Introduction: The Era of Crowds")
    chapter = False
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if re.match(r"BOOK [IVX]+$", t):
            nxt = h.find_next(HEADS)
            nxt.extract()
            h.extract()
        elif re.match(r"CHAPTER [IVX]+$", t):
            chapter = h
        elif chapter is not False:
            d.set(chapter, headline(t.split(".—")[0]))
            h.extract()
            chapter = False
        elif h.parent is not None:
            d.set(h, headline(t), "h3")


def bondage(d):
    names = {"EDITOR": "Editor’s Preface", "INTRODUCTION": "Introduction", "RECEPTION SPEECH": "Reception Speech at Finsbury Chapel",
             "Dr. Campbell": "Dr. Campbell’s Reply", "LETTER TO HIS": "Letter to His Old Master", "THE NATURE OF": "The Nature of Slavery",
             "INHUMANITY": "Inhumanity of Slavery", "WHAT TO THE SLAVE": "What to the Slave Is the Fourth of July?",
             "THE INTERNAL": "The Internal Slave Trade", "THE SLAVERY PARTY": "The Slavery Party",
             "THE ANTI-SLAVERY": "The Anti-Slavery Movement"}
    subs = {"RECEPTION SPEECH", "LETTER TO HIS", "THE NATURE OF", "INHUMANITY", "WHAT TO THE SLAVE", "THE INTERNAL",
            "THE SLAVERY PARTY", "THE ANTI-SLAVERY"}
    pairs = []
    for a in d.s.find_all("a", href=re.compile(r"^#linknote-\d+$")):
        note = d.s.find(id=a["href"][1:]).find_next("p", class_="foot")
        pairs.append((a, note))
    for _, n in pairs:
        for a in n.find_all("a"):
            a.extract()
        t = next(x for x in n.find_all(string=True) if x.strip())
        t.replace_with(re.sub(r"^\s*\d+\s*\(\s*", "", str(t)))
        for t in list(n.find_all(string=True)):
            if t.strip():
                new = re.sub(r"^\s*\)?\s*\[?\s*", "", str(t))
                t.replace_with(NavigableString(new))
                if new:
                    break
        last = [x for x in n.find_all(string=True) if x.strip()][-1]
        last.replace_with(NavigableString(re.sub(r"\]\s*$", "", str(last))))
        for b in n.find_all("br"):
            b.extract()
        n.extract()
    d.after(d.head("FOOTNOTES"))
    d.before(d.head("EDITOR"))
    d.head("LIFE as a FREEMAN").extract()
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER [IVXL]+\. (.*)$", t)
        if m:
            d.set(h, m[1])
            continue
        for k, title in names.items():
            if t.startswith(k):
                mark = next((a for a, _ in pairs if h in a.parents), None)
                if mark:
                    mark.extract()
                rest = re.sub(r"\s+([.,?])", r"\1", norm(h.get_text(" ")))
                rest = re.split(r"(?<=[A-Z?])\.\s+", rest, maxsplit=1)[-1] if k in subs else ""
                rest = rest.replace("LETTER TO HIS OLD MASTER.. ", "")
                nxt = h.find_next("p")
                if rest and re.search(r"\d{4}\.?$", norm(nxt.get_text())) and len(norm(nxt.get_text())) < 60:     # the date stands in a line of its own
                    rest += " " + norm(nxt.get_text()).rstrip(".")
                    nxt.extract()
                if rest:       # the printed heading's second sentence: where and when it was given
                    par, it = d.s.new_tag("p"), d.s.new_tag("i")
                    it.string = rest
                    par.append(it)
                    h.insert_after(par)
                    if mark:
                        par.append(mark)
                elif mark:
                    h.find_next("p").append(mark)
                d.set(h, title)
                break
        else:
            raise SystemExit(f"unexpected heading {t!r}")
    d.notes(pairs)


def truth(d):
    first = d.head("HER BIRTH AND PARENTAGE.")
    d.before(first)
    letters = ("MY DEAR AND BELOVED", "'MY DEAR MOTHER", "'DEAR MOTHER", "ISAAC S.", "JOHN J.", "GEO. W.", "WM. LLOYD")
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t.startswith(letters):       # salutations and signatures, marked as headings in the file
            h.name = "p"
            h.attrs = {}
        else:
            title = headline(t)
            title = re.sub(r"\bMau-mau\b", "Mau-Mau", title)
            d.set(h, re.sub(r"\bMrs\b\.?", "Mrs.", title))
    end = d.s.find("p", string=None) and [p for p in d.s.find_all("p") if "BUILD-A-BOOK" in p.get_text()]
    for p in end:
        d.after(p)


def rich(d):
    d.before(d.head("PREFACE"))
    d.after(d.head("Transcriber"))
    ad = d.s.find(string=re.compile("FURTHER AIDS TOWARD"))     # the magazine's advertisement after the last page
    while ad.parent.name not in ("p", "div", "h2", "h3"):
        ad = ad.parent
    d.after(ad.parent)
    for i in d.s.find_all("img"):
        i.extract()
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER [IVXL]+\. (.*)$", t)
        d.set(h, headline((m[1] if m else "Preface").strip(" .")))


def areopagitica(d):
    h = d.head("A SPEECH FOR")
    d.before(h)
    d.set(h, "A Speech for the Liberty of Unlicensed Printing")


def link_notes(d, rx, find):
    """Notes linked by id: every note that find() yields as (marker, note), in text order, cleaned of its label and back links."""
    pairs = []
    for mark, note in find(d.s):
        for x in note.select("a, .sidenote, .label"):
            t = norm(x.get_text())
            if x.name != "a" or not t or re.fullmatch(r"\[?\d+\]?|Return|\(return\)", t):
                x.decompose()
        strip_label(note, rx)
        pairs.append((mark, note))
    d.notes(pairs)


def numerals(t):
    """Keep "II" and "XIV" whole when a heading is put in title case."""
    return re.sub(r"\b[ivxIVX]+\b(?=[:.,]|$)", lambda m: m[0].upper(), t)


def bushido(d):
    d.before(d.head("PREFACE"))
    end = d.s.find("div", lang="ja")  # the printer's page, in Japanese
    end.find_previous("img").extract()
    d.after(end)
    for h in d.heads():
        t = norm(h.get_text(" ")).rstrip(".,")
        if t == "CONTENTS":
            toc = h
        elif t == "PREFACE":
            d.set(h, "Preface to the First Edition")
        else:
            d.set(h, headline(t))
    x = toc.next_sibling
    while x is not None and getattr(x, "name", None) != "h2":
        x, y = x.next_sibling, x
        y.extract()
    toc.extract()

    def find(s):
        for a in s.find_all("a", href=re.compile(r"^#Footnote_")):
            note = s.find(id=a["href"][1:]).find_parent("div")
            if note.find("p") is None:
                p = s.new_tag("p")
                for c in list(note.contents):
                    p.append(c.extract())
                note.append(p)
            yield a, note
    link_notes(d, r"^\s*\[\d+\]\s*", find)
    for n in d.s.select("div.note"):
        n.extract()


def nursing(d):
    d.before(d.head("PREFACE"))
    toc, title = d.head("TABLE OF CONTENTS"), d.head("NOTES ON NURSING")
    x = toc
    while x is not title:
        x, y = x.next_sibling, x
        y.extract()
        if x is None:
            raise SystemExit("contents not followed by the title")
    for x in d.s.select(".sidenote"):
        x.decompose()
    names = {"PREFACE": "Preface", "I.": "Ventilation and Warming", "II.": "Health of Houses", "III.": "Petty Management", "IV.": "Noise",
             "V.": "Variety", "VI.": "Taking Food", "VII.": "What Food?", "VIII.": "Bed and Bedding", "IX.": "Light",
             "X.": "Cleanliness of Rooms and Walls", "XI.": "Personal Cleanliness", "XII.": "Chattering Hopes and Advices",
             "XIII.": "Observation of the Sick", "CONCLUSION": "Conclusion", "APPENDIX": "Appendix"}
    d.set(title, "Introduction: What Nursing Is, and What It Is Not")
    foot = d.head("FOOTNOTES")
    last = d.s.select("div.footnote")[-1]
    for x in [*last.next_siblings]:  # the publisher's advertisements
        x.extract()
    for t in d.s.body.find_all(string=re.compile("Transcriber")):
        if t.strip().startswith("[Transcriber"):
            t.find_parent("p").decompose()

    def find(s):
        for a in s.select("a.fnanchor"):
            note = s.find(id=a["href"][1:]).find_parent("div", class_="footnote")
            h = a.find_parent(HEADS)
            if h is not None:
                h.find_next("p").append(a.extract())
            yield a, note
    marks = list(find(d.s))
    link_notes(d, r"^\s*\[\d+\]\s*", lambda s: marks)
    foot.extract()
    for x in d.s.select("div.footnote"):
        if x.select_one(".label") is None or not x.get_text(strip=True):
            x.extract()
    for t in d.s.body.find_all(string=re.compile("Transcriber")):  # the word the printer dropped, as the transcriber suggests
        t.replace_with(NavigableString(re.sub(r"\[Transcriber.*?original\.\]", "[it]", str(t), flags=re.S)))
    for t, title in names.items():
        d.set(d.head(t), title)
    for h in d.s.body.find_all("h4"):
        h.name = "p"


def ethics(d):
    pairs = []
    # The file repeats every note after the last page.
    end = next(t for t in d.s.find_all(string=re.compile("End of the Ethics")))
    d.after(end.find_parent("p") or end.parent)
    for p in d.s.select("p.footnote"):
        n = re.match(r"\[(\d+)\]", norm(p.get_text()))[1]
        t = next(t for t in p.find_all_previous(string=True) if f"[{n}]" in t and not t.find_parent(class_="footnote"))
        a, b = str(t).rsplit(f"[{n}]", 1)
        mark = d.s.new_tag("span")
        t.replace_with(NavigableString(a), mark, NavigableString(b))
        strip_label(p, r"^\s*\[\d+\]\s*")
        pairs.append((mark, p))
    d.notes(pairs)
    d.before(d.head("PART I."))
    d.set(d.head("PART I."), "Part I: Concerning God")
    for part, sub, title in [("PART II.", "ON THE NATURE", "Part II: On the Nature and Origin of the Mind"),
                             ("PART III.", "ON THE ORIGIN", "Part III: On the Origin and Nature of the Emotions"),
                             ("PART IV:", "Of Human Bondage", "Part IV: Of Human Bondage, or the Strength of the Emotions"),
                             ("PART V:", "Of the Power", "Part V: Of the Power of the Understanding, or of Human Freedom")]:
        d.head(sub).extract()
        d.set(d.head(part), title)
    d.set(d.head("DEFINITIONS OF THE EMOTIONS"), "Part III: Definitions of the Emotions")
    for h in d.s.body.find_all(["h3", "h4"]):
        d.set(h, headline(norm(h.get_text(" ")).rstrip(".:")), "h3")


def small(t):
    """Of, the, and their like in lower case, except as the first word after a colon."""
    return re.sub(r"(?<=[^:.] )(Of|The|In|And|To|On|A|An|By|For|At|From|Or|But|Into|Upon|Than|With)(?= )", lambda m: m[0].lower(), t)


def lettered_notes(d):
    """Notes marked *a, *b in the text and "a [ ... ]" under the paragraph; an unlettered one goes on from the note above it."""
    for t in d.s.body.find_all(string=re.compile(r"\[Footnote [a-z*]:")):  # a few stand in the text itself
        q, late = t.find_parent("p"), []

        def move(m):
            late.append((m[1], m[2]))
            return "" if m.string[:m.start()].rstrip().endswith("*" + m[1]) else f" *{m[1]}"
        new = re.sub(r"\s*\[Footnote ([a-z*]):\s*([^\]]*)\]", move, str(t))
        t.replace_with(NavigableString(new))
        for a, b in reversed(late):
            n = d.s.new_tag("p", attrs={"class": "footnote"})
            n.string = f"{a} [ {b} ]"
            q.insert_after(n)
    pairs = []
    for p in d.s.select("p.footnote"):
        m = re.match(r"([a-z]{1,2}|\*) \[", norm(p.get_text(" ")))
        if not m:
            pairs[-1][1].append(p)
            continue
        want = "*" + m[1] if m[1] != "*" else "*"
        rx = re.compile(re.escape(want) + r"(?![a-z*])")
        back = list(p.find_all_previous(string=rx))
        if not back:  # printed above the paragraph it belongs to
            back = [t for q in p.find_next_siblings("p", limit=3) for t in q.find_all(string=rx)]
        t = next((t for t in back if not t.find_parent(class_="footnote")), back[0] if back else None)
        mark = d.s.new_tag("span")
        if t is None:  # a note without a mark in the text: it goes with the paragraph above it
            q = next(q for q in p.find_all_previous("p") if "footnote" not in (q.get("class") or []))
            q.append(mark)
            strip_label(p, r"^\s*([a-z]{1,2}|\*)\s*")
            pairs.append((mark, [p]))
            continue
        hits = list(rx.finditer(str(t)))
        a, b = str(t)[:hits[-1].start()].rstrip(), str(t)[hits[-1].end():]
        t.replace_with(NavigableString(a), mark, NavigableString(b))
        strip_label(p, r"^\s*([a-z]{1,2}|\*)\s*")
        pairs.append((mark, [p]))
    place = {id(x): n for n, x in enumerate(d.s.body.descendants)}
    pairs.sort(key=lambda x: place[id(x[0])])
    out = []
    for mark, ps in pairs:
        box = d.s.new_tag("div")
        ps[0].insert_before(box)
        for p in ps:
            box.append(p.extract())
            for br in p.find_all("br"):
                br.replace_with(NavigableString(" "))
        first = next(t for t in ps[0].find_all(string=True) if t.strip())
        first.replace_with(NavigableString(re.sub(r"^\s*\[\s*", "", str(first))))
        last = [t for t in ps[-1].find_all(string=True) if t.strip()][-1]
        last.replace_with(NavigableString(re.sub(r"\s*\]\s*$", "", str(last))))
        out.append((mark, box))
    d.notes(out)
    for mark, box in out:
        box.extract()
    for t in d.s.body.find_all(string=re.compile(r"\*[a-z]\b")):  # marks whose notes the printed book does not have
        t.replace_with(NavigableString(re.sub(r"\s*\*[a-z]\b", "", str(t))))


def tocqueville(d):
    t = d.s.find(string=re.compile(r"The Executive Power \*p"))  # a side heading run into the note above it
    q = d.s.new_tag("p")
    q.string = "The Executive Power *p"
    t.find_parent("p").insert_after(q)
    t.replace_with(NavigableString(re.sub(r"\s*The Executive Power \*p\s*", "", str(t))))
    two = Doc(d.path.with_name("pg816.html"))
    d.before(d.head("Introductory Chapter"))
    two.before(two.head("De Tocqueville's Preface"))
    two.after(two.head("Constitution Of The United States Of America"))
    book = ""
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t == "Introductory Chapter":
            d.set(h, "Introduction")
        elif re.match(r"Chapter [IVX]+:", t):
            t = re.sub(r"—Part ([IVX]+)$", lambda m: f", Part {m[1]}", t)
            t = re.sub(r"Govern In The United$", "Govern In The United States", t)
            d.set(h, "Volume One, " + small(numerals(headline(t))))
        elif t == "Conclusion":
            d.set(h, "Volume One: Conclusion")
        else:
            d.set(h, small(headline(t)), "h3")
    for h in two.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"(Section [I2]+|Book (?:Three|Four)): (.*)", t)
        if t.startswith("De Tocqueville's Preface"):
            two.set(h, "Volume Two: Preface")
        elif m:
            book = {"Section I": "Book One", "Section 2": "Book Two"}.get(m[1], m[1])
            h.extract()
        elif re.match(r"Chapter [IVX]+:", t):
            two.set(h, f"Volume Two, {book}, " + small(numerals(headline(t))))
        elif t.startswith("APPENDIX TO PARTS"):
            two.set(h, "Appendix")
        elif t.startswith("We read in Jefferson"):
            h.name = "p"
        elif t in ("Part I.", "Part II."):
            h.extract()
        else:
            two.set(h, small(headline(t)), "h3")
    for x in list(two.s.body.contents):
        d.s.body.append(x.extract())
    for p in d.s.select("p.foot"):
        p["class"] = "footnote"
    lettered_notes(d)


KANT = [("PREFACE TO THE FIRST", "Preface to the First Edition, 1781"), ("PREFACE TO THE SECOND", "Preface to the Second Edition, 1787"),
        ("Introduction", "Introduction"), ("FIRST PART. TRANSCENDENTAL", "Transcendental Aesthetic"),
        ("INTRODUCTION. Idea of a Transcendental Logic", "Transcendental Logic: Introduction"),
        ("BOOK I. Analytic", "Analytic of Conceptions, Chapter I: The Clue to the Pure Conceptions"),
        ("Chapter II. Of the Deduction", "Analytic of Conceptions, Chapter II: The Deduction of the Pure Conceptions"),
        ("BOOK II. Analytic", "Analytic of Principles: Introduction"),
        ("Chapter I. Of the Schematism", "Analytic of Principles, Chapter I: The Schematism"),
        ("Chapter II. System of all", "Analytic of Principles, Chapter II: The System of All Principles"),
        ("Chapter III Of the Ground", "Analytic of Principles, Chapter III: Phenomena and Noumena"),
        ("SECOND DIVISION", "Transcendental Dialectic: Introduction"),
        ("TRANSCENDENTAL DIALECTIC—BOOK I—", "Transcendental Dialectic, Book I: The Conceptions of Pure Reason"),
        ("TRANSCENDENTAL DIALECTIC—BOOK II", "Transcendental Dialectic, Book II: The Dialectical Procedure of Pure Reason"),
        ("Chapter I. Of the Paralogisms", "Transcendental Dialectic, Book II, Chapter I: The Paralogisms"),
        ("Chapter II. The Antinomy", "Transcendental Dialectic, Book II, Chapter II: The Antinomy"),
        ("Chapter III. The Ideal", "Transcendental Dialectic, Book II, Chapter III: The Ideal"),
        ("APPENDIX. Of the Regulative", "Transcendental Dialectic: Appendix"),
        ("Chapter I. The Discipline", "Doctrine of Method, Chapter I: The Discipline of Pure Reason"),
        ("Chapter II. The Canon", "Doctrine of Method, Chapter II: The Canon of Pure Reason"),
        ("Chapter III. The Architectonic", "Doctrine of Method, Chapter III: The Architectonic of Pure Reason"),
        ("Chapter IV. The History", "Doctrine of Method, Chapter IV: The History of Pure Reason")]


def kant(d):
    d.before(d.head("PREFACE TO THE FIRST"))

    def find(s):
        for a in s.find_all("a", id=re.compile("^linknoteref-")):
            yield a, s.find(id=a["href"][1:]).find_parent("p")
    link_notes(d, r"^\s*\[\d+\]\s*", find)
    done = [d.head("FOOTNOTES")]
    for t, title in KANT:
        h = d.head(t)
        d.set(h, title)
        done.append(h)
    for h in d.heads():
        if any(h is x for x in done):
            continue
        t = norm(h.get_text(" "))
        # A part title standing directly over a chapter heading, or repeated under it, has no text of its own.
        n = h.find_next(["p", *["h%d" % i for i in range(1, 7)]])
        if re.match(r"(I\. TRANSCENDENTAL DOCTRINE|II\. Transcendental Doctrine|Second Part|TRANSCENDENTAL DIALECTIC\. INTRO)", t) or (n is not None and any(n is x for x in done)):
            print("  left out heading:", t)
            h.extract()
        else:
            d.set(h, t, "h3")


def mackay(d):
    t = d.s.find(string=re.compile(r"Millot\[15\]"))  # the note's number is there twice
    t.replace_with(NavigableString(str(t).replace("[15]", "")))
    for x in d.s.select("a.pagenum, .returnTOC"):
        x.decompose()
    d.after(d.head("INDEX"))

    def find(s):
        for a in s.select("a.fnmarker"):
            cap = a.find_parent("p", class_="caption")
            if cap is not None:  # a caption leaves the text with its picture
                cap.find_previous("p", class_=lambda c: c != "caption").append(a.extract())
            yield a, s.find(id=a["href"][1:])
    marks = list(find(d.s))
    link_notes(d, r"^$", lambda s: marks)
    foot = [h for h in d.heads() if norm(h.get_text()) == "FOOTNOTES"][-1]
    keep = "preface miss_scheme south-sea tulipomania alchymists prophecies fortune-telling magnetisers beards crusades witch poisoners haunted follies thieves duels relics".split()
    names = ["Preface", "Money Mania: The Mississippi Scheme", "The South-Sea Bubble", "The Tulipomania", "The Alchymists", "Modern Prophecies",
             "Fortune-Telling", "The Magnetisers", "Influence of Politics and Religion on the Hair and Beard", "The Crusades", "The Witch Mania",
             "The Slow Poisoners", "Haunted Houses", "Popular Follies of Great Cities", "Popular Admiration of Great Thieves",
             "Duels and Ordeals", "Relics"]
    secs = [d.s.find(id=k) for k in keep]
    for sec, name in zip(secs, names):
        sec.extract()
        h = sec.find("h2")
        d.set(h, name)
        sec.insert(0, h.extract())
        for i in sec.find_all("img"):
            a = i.find_parent("a")
            if a is not None and a.get("href", "").startswith("images/"):
                i["src"] = a["href"]
                a.unwrap()
    tail = [foot, *foot.find_next_siblings()]
    d.s.body.clear()
    for x in secs + tail:
        d.s.body.append(x)


def side_notes(d, sel, mark):
    """Notes that stand under the paragraph they belong to, each marked the same way there and in the text ("*", "**", "[2]").

    sel: the class of a note; mark: a pattern for the marker, wherever it stands. A note whose marker the file has lost
    goes to the end of the paragraph above it.
    """
    pairs, open_, last = [], [], None
    for p in d.s.body.find_all(["p", "h2", "h3", "h4", "h5"]):
        if sel in p.get("class", []):
            m = re.match(rf"\s*({mark})", p.get_text())
            if not m and pairs and "“Look" not in p.get_text():
                pairs[-1][1].append(p)
                continue
            lab = m[1] if m else None
            hit = next((x for x in open_ if x[0] == lab), None)
            if hit is None:
                print("  no marker for the note:", norm(p.get_text())[:60])
                hit = (lab, d.s.new_tag("a"))
                last.append(hit[1])
            else:
                open_.remove(hit)
            if m:
                strip_label(p, rf"^\s*{re.escape(lab)}\s*")
            pairs.append((hit[1], [p]))
            continue
        for t in list(p.find_all(string=re.compile(mark))):
            bits = re.split(rf"({mark})", str(t))
            new = []
            for i, b in enumerate(bits):
                if i % 2:
                    a = d.s.new_tag("a")
                    open_.append((b, a))
                    new.append(a)
                elif b:
                    new.append(NavigableString(b))
            t.replace_with(*new)
        if p.name == "p" and norm(p.get_text()):
            last = p
    for lab, a in open_:
        print("  marker without a note:", lab, norm(a.parent.get_text(" "))[:60])
        a.replace_with(NavigableString(lab))
    order = {id(x): i for i, x in enumerate(d.s.body.find_all("a"))}
    pairs.sort(key=lambda x: order[id(x[0])])
    out = []
    for a, ps in pairs:
        div = d.s.new_tag("div")
        for p in ps:
            div.append(p.extract())
        if a.parent.name != "p":  # a marker in a heading goes to the end of the first paragraph under it
            q = a.parent.find_next("p")
            q.append(a.extract())
        out.append((a, div))
    d.notes(out)


ROMAN = re.compile(r"^[IVXLC]+$")


def cellini(d):
    for t in d.s.body.find_all(string=re.compile("&(oelig|hellip);")):  # entities the file escaped twice
        t.replace_with(NavigableString(str(t).replace("&oelig;", "œ").replace("&hellip;.", "…").replace("&hellip;", "…")))
    for t in [t for t in d.s.body.find_all(string=re.compile(r"^\s*(End of|Autobiography of Benvenuto Cellini)"))]:
        t.find_parent("p").extract()
    hs = d.heads()
    d.before(hs[0])
    part, n = 0, 0
    group = []
    for h in hs:
        t = norm(h.get_text(" "))
        if t == "I":
            part, n = part + 1, 0
        if ROMAN.match(t):
            n += 1
            if n % 10 == 1:
                top = d.s.new_tag("h2")
                h.insert_before(top)
                group.append((top, part, t))
            last = t
            group[-1] = (*group[-1][:3], t)
            d.set(h, t, "h3")
        else:
            d.set(h, "This Capitolo I Write to Luca Martini, Addressing Him in It as Will Appear", "h3")
    for top, part, a, b in group:
        top.string = f"Part {['One', 'Two'][part - 1]}, {a} to {b}"
    pairs, marks, last, sect = [], [], None, []

    def flush():
        used = []
        for num, note in sect:
            a = next((x for x in marks if x[0] == num and x not in used), None)
            if a is None:  # the file has lost the number in the text: the note goes to the end of its chapter
                a = (num, d.s.new_tag("a"))
                last.append(a[1])
            used.append(a)
            pairs.append((a[1], note))
        for x in marks:
            if x not in used:
                print("  marker without a note:", x[0])
                x[1].decompose()
        marks.clear()
        sect.clear()
    for p in d.s.body.find_all(["p", "h2", "h3"]):
        if p.name != "p":
            flush()
            continue
        m = re.match(r"\s*Note (\d+)\.\s*", p.get_text())
        if m:
            strip_label(p, r"^\s*Note \d+\.\s*")
            sect.append((m[1], p))
            continue
        for t in list(p.find_all(string=re.compile(r"\[\d+\]"))):
            new = []
            for i, b in enumerate(re.split(r"\s*\[(\d+)\]", str(t))):
                if i % 2:
                    a = d.s.new_tag("a")
                    marks.append((b, a))
                    new.append(a)
                elif b:
                    new.append(NavigableString(b))
            t.replace_with(*new)
        last = p
    flush()
    order = {id(x): i for i, x in enumerate(d.s.body.find_all("a"))}
    pairs.sort(key=lambda x: order[id(x[0])])
    d.notes(pairs)


def selborne(d):
    d.before(d.head("ADVERTISEMENT"))
    side_notes(d, "footnote", r"(?<![* ])\*{1,3}(?![* ]?\*)|^\s*\*{1,3}(?= )|\[\d+\]")
    to = None
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t == "ADVERTISEMENT":
            d.set(h, "Advertisement")
        elif t.startswith("Letter "):
            who = norm(h.find_next("p").get_text())
            to = "Pennant" if "Pennant" in who else "Barrington"
            d.set(h, f"To {'Thomas Pennant' if to == 'Pennant' else 'Daines Barrington'}: {t}")
        elif t != "FOOTNOTES":
            p = h.find_next_sibling("p")
            if p is not None and "LETTERS" in p.get_text():
                p.extract()
            h.extract()


def heroes(d):
    names = ["The Hero as Divinity: Odin. Paganism: Scandinavian Mythology", "The Hero as Prophet: Mahomet. Islam", "The Hero as Poet: Dante, Shakspeare",
             "The Hero as Priest: Luther, Reformation; Knox, Puritanism", "The Hero as Man of Letters: Johnson, Rousseau, Burns",
             "The Hero as King: Cromwell, Napoleon. Modern Revolutionism"]
    d.before(d.head("LECTURE I."))
    for h in d.heads():
        if h.name == "h2":
            d.set(h, names.pop(0))
        else:
            h.name = "p"
    assert not names


def renaissance(d):
    d.before(d.head("PREFACE"))
    side_notes(d, "footnote", r"\*")
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t == "CONTENTS":
            h.find_next("h4").extract()
            h.extract()
        elif h.name == "h4":
            h.name = "p"
        elif t != "FOOTNOTES":
            d.set(h, headline(t).replace("Du ", "du ").replace("Da ", "da ").replace("Della ", "della "))


def method(d):
    d.before(d.head("PREFATORY"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        d.set(h, "Prefatory Note by the Author" if t.startswith("PREF") else "Part " + t.split()[1])


def population(d):
    d.before(d.head("Preface"))
    for h in d.heads():
        d.set(h, norm(h.get_text(" ")).title())


def gita(d):
    d.before(d.head("PREFACE"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t == "PREFACE":
            d.set(h, "Preface")
            toc = next(x for x in d.s.body.find_all(["p", "h3", "h4"]) if norm(x.get_text()) == "CONTENTS")
            for x in list(toc.find_next_siblings()):
                if x in d.heads():
                    break
                x.extract()
            toc.extract()
            continue
        for p in h.find_all_next("p"):
            m = re.search(r"HERE END.*?\bOr,?\s*\"The Book of (.*?)[.,]?\"", norm(p.get_text(" ")), re.I)
            if m:
                break
        d.set(h, f"Chapter {t.split()[1]}: {m[1][0].upper() + m[1][1:].replace('attaining', 'Attaining')}")
    marks, notes = [], []
    for t in d.s.body.find_all(string=re.compile(r"\[FN#\w+\]")):
        if re.match(r"\s*\[FN#", str(t)) and t.parent.name == "p" and "poem" not in t.parent.get("class", []):
            t.replace_with(NavigableString(re.sub(r"^\s*\[FN#\w+\]\s*", "", str(t)).replace("here-which", "here--which").replace(',"anap', '," anap')))
            continue
        for x in re.split(r"(\[FN#\w+\])", str(t)):
            n = NavigableString(x)
            if x.startswith("[FN#"):
                n = d.s.new_tag("a")
                n.string = x
                marks.append(n)
            t.insert_before(n)
        t.extract()
    for t in d.s.body.find_all(string=re.compile("worse-who|think-who|Drona-O")):  # one hyphen for a dash
        t.replace_with(NavigableString(re.sub("(worse|think|Drona)-(who|O)", r"\1--\2", str(t))))
    end = next(p for p in d.s.body.find_all("p") if norm(p.get_text(" ")).endswith("THE BHAGAVAD-GITA.") and "XVIII" in p.get_text())
    notes = [p for p in end.find_next_siblings("p") if norm(p.get_text())]
    assert len(marks) == len(notes), (len(marks), len(notes))  # two labels are misprinted, the order is right
    d.notes(list(zip(marks, notes)))


def dhammapada(d):
    d.before(d.head("Chapter I."))
    for h in d.heads():
        d.set(h, norm(h.get_text(" ")).split(". ", 1)[1].rstrip("."))


def descent(d):
    d.before(d.head("INTRODUCTION"))
    for h in d.heads():
        if norm(h.get_text()) == "THE END.":
            h.extract()
    for p in d.s.body.find_all("p"):
        if re.match(r"\s*\[\s*Fig\.", p.get_text()) and p.get_text().strip().endswith("]"):
            p.extract()
    part = None
    for h in d.heads():
        t = norm(h.get_text(" ")).strip("—").rstrip(".").replace("DISUSE OF A PARTS", "DISUSE OF PARTS").replace("GENERAL A SUMMARY", "GENERAL SUMMARY")
        t = re.sub(r"^A SUMMARY", "SUMMARY", t)
        if t.startswith("PART "):
            part = t
            h.extract()
        elif t.startswith("CHAPTER"):
            num, name = t[8:].split(". ", 1)
            if num == "XI":
                name = "INSECTS, continued: BUTTERFLIES AND MOTHS"
            name = re.sub(r"—(continued|concluded)$", ", \\1", name)
            d.set(h, f"{num}. {small(re.sub(', Con(?=tinued\\b|cluded$)', ', con', headline(name.upper())))}")
            if part:
                x = d.s.new_tag("h3")
                x.string = numerals(small(headline(part.replace(". ", ": ", 1))))
                h.insert_after(x)
                part = None
        else:
            d.set(h, small(headline(t)), "h2" if t == "INTRODUCTION" else "h3")
            if t == "INTRODUCTION":
                part_h = h
    verse = next(p for p in d.s.body.find_all("p") if norm(p.get_text()).endswith("He thus writes:"))
    for p in list(verse.find_next_siblings("p")):  # the lines of Theognis belong to a note
        verse.append(p.extract())
        if ")" in p.get_text():
            break
    # Darwin's notes stand in the text itself: "(1. 'Lec. sur la Phys.' 1866, page 890.)"
    pairs = []
    for p in d.s.body.find_all("p"):
        html = p.decode_contents()
        out, i = "", 0
        for m in re.finditer(r"\s*\((\d{1,3})\.\s", html):
            if m.start() < i:
                continue
            depth, j = 0, m.start() + len(m[0]) - len(m[0].lstrip())
            start = j
            while j < len(html):
                depth += {"(": 1, ")": -1}.get(html[j], 0)
                j += 1
                if not depth:
                    break
            if depth:  # the file lost the closing bracket: the note runs to the end of the paragraph, one of them to "p. 2)."
                e = re.compile(r"(?<=p\. 2)\)\.(?=,)|\s*$").search(html, m.end())
                html = html[:e.start()] + ")" + html[e.end():]
                j = e.start() + 1
            out += html[i:m.start()] + f'<a class="nn" id="nn{len(pairs)}"></a>'
            body = html[m.end():j - 1].strip()
            note = BeautifulSoup(f"<div><p>{body}</p></div>", "html.parser").div
            pairs.append(note)
            i = j
        if i:
            new = BeautifulSoup(f"<p>{out + html[i:]}</p>", "html.parser").p
            p.clear()
            for c in list(new.contents):
                p.append(c.extract())
    d.notes([(d.s.find(id=f"nn{k}"), n) for k, n in enumerate(pairs)])


def on_war(d):
    d.before(d.head("PREFACE TO THE FIRST"))
    for p in d.s.select("p.footnote"):  # two notes in one paragraph
        for t in p.find_all(string=re.compile(r"\n\(\*\*\)")):
            a, b = str(t).split("\n(**)", 1)
            q = d.s.new_tag("p", attrs={"class": "footnote"})
            q.append(NavigableString("(**)" + b))
            for x in list(t.next_siblings):
                q.append(x.extract())
            t.replace_with(NavigableString(a))
            p.insert_after(q)
    side_notes(d, "footnote", r"\(\*+\)")
    book = None
    for h in d.heads():
        t = norm(h.get_text(" ")).rstrip(".")
        if h.name == "h4":
            t = re.sub(r"^(\d+)\.? (\w)", lambda m: f"{m[1]}. {m[2].upper()}", numerals(small(headline(t))))
            d.set(h, t, "h3")
        elif re.match(r"(SKETCHES FOR )?BOOK ", t):
            book, name = re.search(r"BOOK ([IVX]+)\.? (.*)", t).groups()
            name = small(headline(name)) + (", Sketches" if t.startswith("SK") else "")
            x = d.s.new_tag("h3")
            x.string = f"Book {book}: {name}"
            nx = h.find_next(["h2", "h3", "h4", "p"])
            h.extract()
            if nx.name == "h3":
                nx.insert_after(x)
            else:
                nx.insert_before(x)
        elif t == "FOOTNOTES":
            pass
        elif t.startswith("CHAPTER"):
            m = re.match(r"CHAPTER ([IVXL]+)\.? (.*)", t)
            d.set(h, f"Book {book}, {m[1]}. {small(headline(m[2])).replace('( continuation )', '(continuation)').replace('( continued )', '(continued)')}")
        elif re.match(r"[AB]\. ", t):
            d.set(h, small(headline(t[3:])), "h3")
        else:
            d.set(h, small(headline(t)))


def politics(d):
    d.before([h for h in d.heads() if norm(h.get_text()) == "BOOK I"][0])
    d.after(d.head("INDEX"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        d.set(h, t.title().split()[0] + " " + t.split()[1], "h2" if t.startswith("BOOK") else "h3")
    for t in d.s.body.find_all(string=re.compile(r"\[\*\*\*tr\.")):  # a passage the transcriber could not read
        t.replace_with(NavigableString(re.sub(r"\s*\[\*\*\*tr\.:[^\]]*\]", " […];", str(t))))


def common_law(d):
    d.before([h for h in d.heads() if norm(h.get_text()).startswith("LECTURE I.")][0])
    end = d.head("FOOTNOTES")
    notes = {}
    for f in d.s.select("p.foot"):
        num = re.match(r"\s*(\d+)", f.get_text())[1]
        div = d.s.new_tag("div")
        for x in list(f.find_next_siblings()):
            if "foot" in x.get("class", []):
                break
            if x.name == "p" and norm(x.get_text()):
                div.append(x.extract())
        for p in div.find_all("p")[:1]:
            strip_label(p, r"^\s*\d+/\d+\s*")
        notes[num] = div
    d.after(end)
    for t in d.s.body.find_all(string=re.compile(r"\[\d+\]")):  # the page numbers of the first edition
        if t.parent.name != "a":
            t.replace_with(NavigableString(re.sub(r"\[\d+\]\s*", "", str(t))))
    d.notes([(a, notes[a["href"].split("-")[1]]) for a in d.s.select('a[href^="#linknote-"]')])
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t != "FOOTNOTES":
            t = re.sub(r"^LECTURE [IVX]+\. — ", "", t).rstrip(".").replace("SUCCESSIONS INTER VIVOS", "SUCCESSIONS.—I. INTER VIVOS")
            t = re.sub(r"\.?—(?=[A-Z])", ": ", t).replace(": I.", ", I.").replace(": II.", ", II.").replace(": III.", ", III.").replace(". II.", ", II.").replace(".: II.", ", II.")
            d.set(h, numerals(small(headline(t))))


def letters_england(d):
    d.before(d.head("LETTER I."))
    for h in d.heads():
        num, name = norm(h.get_text(" "))[7:].split(".—", 1)
        d.set(h, f"{num}. {small(headline(name))}")


def eighty(d):
    d.before(d.head("CHAPTER I."))
    d.after(d.head("INDEX OF"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if h.name == "h4":
            note = h.find_next("p")
            a = d.s.new_tag("a")
            h.find_previous("p").append(a)
            h.extract()
        elif not t.startswith("CHAPTER"):
            t = small(headline(t.rstrip("."))).replace("SUSAN B. ANTHONY— Continued", "Susan B. Anthony, continued").replace("Kansas—our", "Kansas: Our")
            d.set(h, re.sub(r'"the ([^"]*)"', r"“The \1”", t))
        else:
            h.extract()
    for x in d.s.find_all("table"):
        im = x.find_all("img")
        if im:
            for i in im:
                x.insert_before(i.extract())
            x.extract()
    d.notes([(a, note)])


def plutarch(d):
    d.before(d.head("THESEUS"))
    for h in d.heads():
        t = norm(h.get_text(" ")).replace("COMPARISION", "COMPARISON")
        d.set(h, re.sub(r"(?<= )(Of|With|And|The)(?= )", lambda m: m[0].lower(), t.title()).rstrip("."))


def cap(t):
    """A capital after a dash and a full stop inside a title."""
    t = t.replace(".—", "—").replace(" CIVIL ", " Civil ").replace(": a Dialogue", ": A Dialogue").replace("\"the All\"", "“The All”")
    t = t.replace("Indo-malay", "Indo-Malay").replace("Campaign-nashville", "Campaign—Nashville").replace(", Continued", ", continued")
    return re.sub(r"(?<=[—(])[a-z]", lambda m: m[0].upper(), t)


NAMES = "DAY SALOMON CENTURY SOLOMON GUINEA AFRICA INDIANS KANAGRA CALIFORNIAN PHRYGIA EGYPT BABYLON WAHAI".split()


def openings(d):
    """The first words of a chapter, printed in capitals, as ordinary words."""
    for p in d.s.body.find_all("p"):
        t = p.find(string=lambda x: x.strip())
        m = t and re.match(r"\s*([A-Z]{2,}|[AI](?= [A-Z]{2,}\b))((?: [A-Z]+(?:'S)?\b)*)(?=[ ,;’'])", str(t))
        if m and not re.fullmatch(r"[IVXLC]+", m[1]):
            new = m[1].capitalize() + "".join(" " + (w if w == "I" else w.capitalize() if w in NAMES else w.lower()) for w in m[2].split())
            print("  opening:", norm(m[0]), "->", new)
            t.replace_with(NavigableString(new + str(t)[m.end():]))


def persons(d, h, title):
    """The persons and the scene of a dialogue, as a heading inside the chapter."""
    x = d.s.new_tag("h3")
    x.string = "Persons of the Dialogue"
    h.insert_after(x)
    d.set(h, title)
    p = x.find_next("p")
    t = p.find(string=re.compile("PERSONS OF THE DIALOGUE"))
    if t:
        t.replace_with(NavigableString(re.sub(r"PERSONS OF THE DIALOGUE:\s*", "", str(t))))
        if not norm(p.get_text()):
            p.extract()
    for t in x.find_all_next(string=re.compile(r"^\s*SCENE:"), limit=1):
        t.replace_with(NavigableString(str(t).replace("SCENE:", "Scene:")))


def republic(d):
    x = d.head("PERSONS OF THE DIALOGUE")
    d.before(x)
    d.set(x, "Persons of the Dialogue")
    for h in d.heads()[1:]:
        d.set(h, "Book " + norm(h.get_text()).split()[1].rstrip("."))


def symposium(d):
    h = d.head("SYMPOSIUM", 1)
    d.before(h)
    persons(d, h, "Symposium")
    for m, title in [("Concerning the things about which you ask", "The Banquet of Agathon"), ("Phaedrus began by affirming", "The Speech of Phaedrus"),
                     ("This, or something like this, was the speech of Phaedrus", "The Speech of Pausanias"),
                     ("Eryximachus spoke as follows", "The Speech of Eryximachus"), ("Aristophanes professed to open another vein", "The Speech of Aristophanes"),
                     ("Very good, Phaedrus, said Agathon", "The Speech of Agathon"), ("And now, taking my leave of you", "Socrates and Diotima"),
                     ("When Socrates had done speaking", "The Speech of Alcibiades")]:
        hits = [p for p in d.s.body.find_all("p") if norm(p.get_text()).startswith(m)]
        if not hits:
            print("  no place for", title)
            continue
        x = d.s.new_tag("h2")
        x.string = title
        hits[0].insert_before(x)
    h.string = "Persons of the Dialogue"
    h.find_next("h3").extract()


def socrates(d):
    """The four dialogues about the trial and death of Socrates, from four files."""
    body = []
    for pg, name in [(1642, "EUTHYPHRO"), (1656, "APOLOGY"), (1657, "CRITO"), (1658, "PHAEDO")]:
        x = Doc(d.path.parent / f"pg{pg}.html")
        h = [h for h in x.heads() if norm(h.get_text()).upper() == name][-1]
        x.before(h)
        if name == "APOLOGY":
            x.set(h, "Apology")
        else:
            persons(x, h, name.title())
        body += list(x.s.body.children)
    d.s.body.clear()
    for x in body:
        d.s.body.append(x.extract() if hasattr(x, "extract") else x)


def anabasis(d):
    first = [h for h in d.heads() if norm(h.get_text()) == "I."][0]
    d.before(first)
    marks, notes = [], []
    for pre in d.s.body.find_all("pre"):
        t = pre.get_text()
        if not re.match(r"\s*\(\d+\)", t):
            continue
        for lab, x in re.findall(r"\((\d+)\)\s+(.*?)(?=\n\s*\(\d+\)\s|\Z)", t, re.S):
            p = d.s.new_tag("p")
            p.string = norm(x)
            notes.append((pre, lab, p))
    book = 1
    for h in d.heads():
        t = norm(h.get_text(" ")).rstrip(".")
        if t.startswith("BOOK "):
            book += 1
            nm = t.split()[1]
            h.extract()
            continue
        d.set(h, f"Book {['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][book - 1]}, {t}")
    for p in d.s.body.find_all("p"):
        if re.fullmatch(r"BOOK [IVX]+", norm(p.get_text())):
            p.extract()
    for t in list(d.s.body.find_all(string=re.compile(r"\(\d+\)"))):
        if any(t.find_parent("pre") is at for at, _, _ in notes):
            continue
        for x in re.split(r"(\s?\(\d+\))", str(t)):
            n = NavigableString(x)
            if re.fullmatch(r"\s?\(\d+\)", x):
                n = d.s.new_tag("a")
                n.string = x.strip()
                marks.append((n, x.strip(" \n()")))
            t.insert_before(n)
        t.extract()
    pairs = []
    order = {id(x): n for n, x in enumerate(d.s.body.descendants)}
    open_marks = [(order[id(m)], lab, m) for m, lab in marks]
    for at, lab, note in notes:  # each note stands right after the paragraph that calls it
        hits = [x for x in open_marks if x[1] == lab and x[0] < order[id(at)]]
        if not hits:
            print("  note without a mark:", lab, note.get_text()[:60])
            continue
        open_marks.remove(hits[-1])
        pairs.append((hits[-1][0], hits[-1][2], note))
    for _, lab, m in open_marks:
        print("  mark without a note:", lab, norm(str(m.previous_sibling))[-40:])
        m.replace_with(NavigableString(f" ({lab})"))
    for at, _, _ in notes:
        at.extract()
    pairs = [(m, n) for _, m, n in sorted(pairs, key=lambda x: x[0])]
    print("  notes", len(notes), "marks", len(marks), "pairs", len(pairs))
    d.notes(pairs)


def french_revolution(d):
    d.before([h for h in d.heads() if norm(h.get_text()).startswith("VOLUME I.")][0])
    slip = d.s.find(id="linknoteref-624")  # printed [62]4 in the file
    slip.string = "[624]"
    notes = {}
    for p in d.s.select("p.footnote"):
        lab = re.match(r"\s*(\d+)", p.get_text())[1]
        for a in p.find_all("a"):
            a.extract()
        strip_label(p, r"^\s*\d*\s*(\(\s*\)|\(return\))?\s*")
        notes[lab] = p
    for p in notes.values():
        p.extract()
    d.after(d.head("INDEX"))
    pend = []
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t.startswith("VOLUME"):
            m = re.match(r"VOLUME (\w+)\. (.*)", t)
            d.set(h, f"Volume {m[1]}: {cap(small(headline(m[2])))}")
            vol = True
        elif t.startswith("BOOK"):
            m = re.match(r"BOOK (?:(\d)\.)?(\w+)\. (.*)", t)  # two headings lack the volume's number
            v = m[1] or v
            pend.append(f"Book {m[2]}: {cap(small(headline(m[3].rstrip('.'))))}")
            part = f"{'I' * int(v)}.{m[2]}"
            h.extract()
        else:
            m = re.match(r"Chapter \d\.\d\.?(\w+)\. (.*)", t)
            if not m:
                h.extract()  # END OF THE FIRST VOLUME
                continue
            d.set(h, f"{part}.{m[1]}. {m[2].rstrip('.')}")
            for x in reversed(pend):
                n = d.s.new_tag("h3")
                n.string = x
                h.insert_after(n)
            pend = []
    pairs = []
    for a in d.s.body.find_all("a", href=True):
        m = re.fullmatch(r"\[?\s*(\d+)\s*\]?", norm(a.get_text()))
        if m and m[1] in notes:
            pairs.append((a, notes.pop(m[1])))
    print("  notes left over:", list(notes)[:5])
    d.notes(pairs)
    for t in d.s.body.find_all(string=re.compile(r"\[\[\d+\]\]")):
        t.replace_with(NavigableString(re.sub(r"\[(\[\d+\])\]", r"\1", str(t))))


def golden_bough(d):
    d.before([h for h in d.heads() if norm(h.get_text()) == "Preface" and h.name == "h3"][0])
    notes = {re.match(r"\s*\[(\d+)\]", p.get_text())[1]: p for p in d.s.select("p.note")}
    for p in notes.values():
        p.extract()
        strip_label(p, r"^\s*\[\d+\]\s*")
        for t in p.find_all(string=re.compile("&14[78];")):
            t.replace_with(NavigableString(str(t).replace("&147;", "“").replace("&148;", "”")))
    marks = []
    for t in list(d.s.body.find_all(string=re.compile(r"\[\d+\]"))):
        for x in re.split(r"(\[\d+\])", str(t)):
            n = NavigableString(x)
            if re.fullmatch(r"\[\d+\]", x) and x[1:-1] in notes:
                n = d.s.new_tag("a")
                n.string = x
                marks.append((n, notes.pop(x[1:-1])))
            t.insert_before(n)
        t.extract()
    for h in d.heads():
        d.set(h, norm(h.get_text(" ")), "h2" if h.name == "h3" else "h3")
    d.notes(marks)
    openings(d)


def locke(d):
    d.before(d.head("PREFACE"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t == "PREFACE":
            d.set(h, "Preface")
        elif t.startswith("CHAPTER"):
            sub = h.find_next("h3")
            name = cap(small(headline(norm(sub.get_text(" ")).rstrip("."))))
            sub.extract()
            d.set(h, f"{t.split()[1].rstrip('.')}. {name}")
        elif h.parent:
            h.extract()


def psychoanalysis(d):
    d.before(d.head("PREFACE"))
    fn = {x.find("a", id=True)["id"]: x for x in d.s.select("div.footnote")}
    for x in fn.values():
        x.extract()
    d.after(d.head("INDEX"))
    for t in d.s.body.find_all(string=re.compile("^FOOTNOTES?:?$")):
        t.parent.extract()
    pairs = []
    for a in d.s.select("a.fnanchor"):
        note = fn.pop(a["href"][1:])
        for x in note.select("span.label"):
            x.extract()
        for x in note.find_all("a"):
            if not norm(x.get_text()):
                x.extract()
        pairs.append((a, note))
    part, k = None, 0
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t == "PREFACE":
            d.set(h, "Preface")
        elif re.match(r"(PART I|II|III) ", t):
            part = re.sub(r"^(PART )?(I+) (.*)", lambda m: f"Part {m[2]}: {cap(small(headline(m[3])))}", t)
            h.extract()
        else:
            k += 1
            sub = h.find_next(class_="subhead")
            name = {1: "Introduction", 2: "The Psychology of Errors", 3: "The Psychology of Errors, continued", 4: "The Psychology of Errors, concluded"}.get(k)
            if name is None:
                name = cap(small(headline(norm(sub.get_text(" ")).rstrip("."))))
                sub.extract()
            d.set(h, f"{k}. {name}")
            if part:
                x = d.s.new_tag("h3")
                x.string = part
                h.insert_after(x)
                part = None
    for p in d.s.select("p.nind"):  # the big first letter stands in a tag of its own
        t = norm(p.get_text())
        first = p.find(string=lambda x: x.strip())
        nxt = first.find_next(string=lambda x: x.strip())
        w = re.match(r"\s*([A-Z]*)", str(nxt))[1]
        if len(first.strip()) == 1:
            nxt.replace_with(NavigableString(first.strip() + (" " if first.strip() == "I" and not w else "") + w.lower() + str(nxt).lstrip()[len(w):]))
            first.extract()
    d.notes(pairs)


def rousseau(d):
    first = d.head("INTRODUCTION")
    d.before(first)
    for t in d.s.body.find_all("p"):
        if norm(t.get_text()).startswith("[NOTE: Here is a short list"):
            t.extract()
    d.after(d.head("ETEXT EDITOR"))
    for h in d.heads():
        t = norm(h.get_text(" ")).rstrip(".")
        if t in ("Original", "BOOK I") and h.name != "h2":
            if t == "Original":
                h.extract()
            else:
                d.set(h, "Book I")
        elif t == "INTRODUCTION":
            d.set(h, "Introduction")
        elif t.startswith("BOOK "):
            d.set(h, "Book " + t.split()[1])
        else:
            d.set(h, cap(small(headline(t))), "h3")
    for p in d.s.body.find_all("pre"):
        if norm(p.get_text()) in ("", "THE CONFESSIONS OF J. J. ROUSSEAU"):
            p.extract()
    for x in d.s.body.find_all("img"):
        x.extract()


def malay(d):
    two = Doc(d.path.parent / "pg2539.html")
    two.before([h for h in two.heads() if norm(h.get_text()).startswith("CHAPTER XXI.")][0])
    d.before([h for h in d.heads() if norm(h.get_text()).startswith("PREFACE")][0])
    for x in list(two.s.body.children):
        d.s.body.append(x.extract())
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t == "THE MALAY ARCHIPELAGO.":
            h.extract()
        elif t == "PREFACE.":
            d.set(h, "Preface")
        elif t.startswith("CHAPTER"):
            m = re.match(r"CHAPTER ([IVXL]+)\. (.*)", t)
            d.set(h, f"{m[1]}. {cap(small(headline(m[2].rstrip('.'))))}")
        else:
            d.set(h, cap(small(headline(t))), "h3")
    openings(d)


def peru(d):
    names = {"1": "The Civilization of the Incas", "2": "Discovery of Peru", "3": "Conquest of Peru", "4": "Civil Wars of the Conquerors", "5": "Settlement of the Country"}
    first = next(h for h in d.heads() if norm(h.get_text()) == "Book 1")
    d.before(first)
    book = None
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t.startswith("Book "):
            book = t.split()[1]
            h.extract()
        elif t.startswith("Chapter "):
            d.set(h, f"Book {'I II III IV V'.split()[int(book) - 1]}, Chapter {t.split()[1]}")
            p = h.find_next("p")
            x = d.s.new_tag("h3")
            x.string = re.sub(r"\s*[—-]\s*(?=[A-Z])", "; ", norm(p.get_text(" "))).strip(" ;")
            print("  ", h.string, "|", x.string[:70])
            p.replace_with(x)
        else:
            print("  other heading:", t)
    for t in d.s.body.find_all(string=re.compile(r"[\"”!?] ?\d{1,3}(?=\s|$)")):  # numbers of notes the file leaves out
        t.replace_with(NavigableString(re.sub(r"(?<=[\"”!?]) ?\d{1,3}(?=\s|$)", "", str(t))))
    for p in d.s.body.find_all("p"):  # the books' own titles stood in front of each Chapter 1
        if norm(p.get_text()).lower() in ("introduction", "view of the civilization of the incas", *(v.lower() for v in names.values())):
            print("  dropped:", norm(p.get_text()))
            p.extract()


def short_history(d):
    d.before([h for h in d.heads() if norm(h.get_text()).startswith("I THE WORLD IN SPACE")][0])
    notes = {p.find("a", id=True)["id"]: p for p in d.s.select("p.footnote")}
    for p in notes.values():
        p.extract()
        strip_label(p, r"^\s*\[?\s*\]?\s*")
        strip_label(p, r"^\s*\]\s*")
    d.after(d.head("INDEX"))
    for x in d.s.select("p.caption, .caption, img, .figcenter, .fig, .figure"):
        if not x.decomposed:
            x.decompose()
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t.startswith("CHRONO"):
            d.set(h, "Chronological Table")
        else:
            m = re.match(r"([IVXL]+) (.*)", t)
            d.set(h, f"{m[1]}. {cap(small(headline(m[2].rstrip('.'))))}")
    pairs = []
    for a in d.s.body.find_all("a", href=re.compile(r"^#chap.*fn\d+$")):
        pairs.append((a, notes.pop(a["href"][1:])))
    for a, _ in pairs:  # the marker's own brackets stand outside its link
        for x in a.find_previous_siblings("a", limit=1):
            if not norm(x.get_text()):
                x.extract()
        b, c = a.previous_sibling, a.next_sibling
        b.replace_with(NavigableString(re.sub(r"\s*\[\s*$", "", str(b))))
        c.replace_with(NavigableString(re.sub(r"^\s*\]", "", str(c))))
    print("  notes left over:", list(notes))
    d.notes(pairs)


def stock_operator(d):
    d.before([h for h in d.heads() if norm(h.get_text()) in ("I", "I1")][0])
    for x in d.s.body.select("h2 span, h2 a"):
        x.extract()
    d.after(d.head("Transcriber"))
    for h in d.heads():
        d.set(h, "Chapter " + re.match("[IVX]+", norm(h.get_text(" ")))[0])


def kybalion(d):
    d.before(d.head("INTRODUCTION"))
    d.after(d.head("FINIS"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t == "INTRODUCTION":
            d.set(h, "Introduction")
        elif t.startswith("CHAPTER"):
            sub = h.find_next("h5")
            d.set(h, f"{t.split()[1]}. {cap(small(headline(norm(sub.get_text(' ')))))}")
            sub.extract()
        elif t.startswith("THE THREE INIT"):
            p = d.s.new_tag("p")
            p.string = "The Three Initiates."
            h.replace_with(p)


def pessimism(d):
    d.before(d.head("NOTE."))
    for t in d.s.body.find_all(string=re.compile(r"Physei\]\[2\]")):  # the page's own number for a note, left behind
        t.replace_with(NavigableString(str(t).replace("Physei][2]", "Physei]")))
    pairs = []
    for p in d.s.select("p.foot"):
        n = re.match(r"\s*(\d+)", p.get_text())[1]
        for a in p.find_all("a"):
            a.extract()
        for x in p.find_all("br"):
            x.extract()
        p.smooth()
        strip_label(p, r"^\s*\d*\s*\(\s*\)\s*")
        strip_label(p, r"^\s*\[?\s*")
        last = p.find_all(string=lambda x: x.strip())[-1]
        last.replace_with(NavigableString(re.sub(r"\s*\]\s*$", "", str(last))))
        m = d.s.find(id=f"linknoteref-{n}")
        if m.find_parent("h2"):  # the note on the title of the dialogue goes to its first paragraph
            first = d.s.body.find(lambda x: x.name in ("p", "h3") and norm(x.get_text()).startswith("THRASYMACHOS—"))
            m = m.extract()
            first.append(m)
        pairs.append((m, p.extract()))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if h.name == "h3":
            h.name = "p"
        else:
            d.set(h, cap(small(headline(re.sub(r": \d+ A DIALOGUE", ": A DIALOGUE", t).rstrip(".")))))
    for p in d.s.body.find_all("pre"):
        if not norm(p.get_text()):
            p.extract()
    d.notes(pairs)


def sherman(d):
    pre = d.head("PREFACE TO THE SECOND")
    d.set(pre, "Preface to the Second Edition")
    d.before(pre)
    for x in d.s.select("div.fig, img"):
        if not x.decomposed:
            x.decompose()
    for t in d.s.body.find_all(string=re.compile("Company C,1,")):
        t.replace_with(NavigableString(str(t).replace("Company C,1,", "Company C,")))
    start = d.head("MEMOIRS OF GENERAL WILLIAM")
    toc = d.head("CONTENTS")
    for x in list(toc.find_all_next()):
        if x is start:
            break
        x.extract()
    toc.extract()
    for h in d.heads():
        t = norm(h.get_text(" "))
        if h.parent is None or t == "Preface to the Second Edition":
            continue
        if t.startswith(("MEMOIRS OF", "VOLUME")):
            h.extract()
        elif t.startswith("CHAPTER"):
            sub = h.find_next("h3")
            name = cap(small(headline(norm(sub.get_text(" ")).rstrip(".").upper().replace("—(CONTINUED)", ", CONTINUED").replace("--", "—"))))
            sub.extract()
            d.set(h, f"{t.split()[1].rstrip('.')}. {name}")
        else:
            d.set(h, cap(small(headline(t))), "h3")


def ref_notes(d, sel):
    """Notes reached by a link: (marker, note in a box of its own) for every link that `sel` finds, in text order."""
    pairs, used = [], set()
    for a in d.s.select(sel):
        ref = a.get("href", "#")[1:]
        at = d.s.find(id=ref) if ref else None
        if at is None or a.find_parent(class_="footnote") or ref in used:
            print("  marker left alone:", norm(a.get_text()), ref)
            continue
        used.add(ref)
        h = a.find_parent(HEADS)
        if h is not None:  # a marker in a heading goes to the end of the first paragraph under it
            next(p for p in h.find_all_next("p") if not p.find_parent(class_="footnote") and "footnote" not in p.get("class", []) and norm(p.get_text())).append(a.extract())
        box = at if at.name in ("div", "tr") else at.find_parent("div", class_="footnote") or at.find_parent("tr", class_="footnote")
        if box is None:  # a paragraph, and those after it up to the next note
            p = at if at.name == "p" else at.find_parent("p")
            box = d.s.new_tag("div")
            ps = [p]
            for q in p.find_next_siblings():
                if q.name == "p" and "footnote" in p.get("class", []) and "footnote" not in " ".join(q.get("class", [])):
                    break
                if q.name not in ("p", "pre", "blockquote", "div") or q.find("a", id=re.compile("^(footnote|linknote)")) or re.match(r"\s*\d+ \(", q.get_text()):
                    break
                ps.append(q)
            p.insert_before(box)
            for q in ps:
                box.append(q.extract())
        pairs.append((a, box))
    order = {id(x): i for i, x in enumerate(d.s.find_all("a"))}
    pairs.sort(key=lambda x: order[id(x[0])])
    out = []
    for a, box in pairs:
        box = box.extract()
        for x in box.select("span.label, a.label, td.label, a.footnote, a[href^='#FNanchor'], a[href^='#linknoteref'], a[href^='#linkprenoteref']"):
            if not x.decomposed:
                x.decompose()
        for x in box.find_all("a"):
            x.unwrap()
        if not box.find("p"):
            q = d.s.new_tag("p")
            for x in list(box.contents):
                q.append(x.extract())
            box.append(q)
        for x in box.find_all(["pre", "blockquote", "div"]):  # verse in a note
            if not x.find("p") and norm(x.get_text()):
                x.name, x.attrs = "p", {}
        d.s.smooth()
        out.append((a, box))
    return out


def bracket_notes(d, open_=r"\[", close=r"\]"):
    """Notes set in the text itself, "[Footnote: ...]", or under the paragraph that carries their "*" or "[1]"."""
    html = d.s.body.decode_contents()
    found = []

    def take(m):
        found.append((m[1], m[2].strip()))
        return f'<a class="fx" id="fx{len(found)}"></a>'
    html = re.sub(open_ + r"(\*|)Footnote\s*(?:\d+)?:\s*(.*?)" + close, take, html, flags=re.S)
    d.s.body.clear()
    for x in list(BeautifulSoup(html, "html.parser").contents):
        d.s.body.append(x.extract())
    pairs = []
    for i, (star, text) in enumerate(found, 1):
        a = d.s.find(id=f"fx{i}")
        p = a.find_parent("p")
        if p is not None and not norm(p.get_text()) and a.parent is p:  # a note under its paragraph
            rx = re.compile(r"(?<=\S)\*" if star else r"\[\d\]")
            t = next((t for t in p.find_all_previous(string=rx, limit=1)), None)
            if t is None or not (star or re.search(rx, p.find_previous("p").get_text())):  # it has no mark: the end of the paragraph
                q = next(q for q in p.find_all_previous("p") if norm(q.get_text()))
                q.append(a.extract())
            else:
                m = next(rx.finditer(str(t)))
                t.replace_with(NavigableString(str(t)[:m.start()]), a.extract(), NavigableString(str(t)[m.end():]))
            if not p.find("a", class_="fx"):
                p.extract()
        else:
            prev = a.previous_sibling
            if isinstance(prev, NavigableString):
                prev.replace_with(NavigableString(str(prev).rstrip()))
        box = BeautifulSoup(f"<div><p>{re.sub(r'<br/?>', ' ', text)}</p></div>", "html.parser").div
        pairs.append((a, box))
    order = {id(x): i for i, x in enumerate(d.s.find_all("a"))}
    return sorted(pairs, key=lambda x: order[id(x[0])])


PAIRS = re.compile(r"-(sea|fears|children|sweepers|town|glass|coach|sensed|mastery|direction)\b")


def titled(t):
    t = cap(small(headline(norm(t).rstrip("."))))
    t = PAIRS.sub(lambda m: "-" + m[1].title(), t)
    t = re.sub(r"([.;] |“)([a-z])", lambda m: m[1] + m[2].upper(), t)
    t = re.sub(r"([;.]) And (?=from|the P)", r"\1 and ", t).replace(". and the P", ", and the P")
    return t.replace("Iw—N Al—Z", "Iw—n Al—z").replace("—And ", "—and ").replace("Its Arts", "Its Arts")


def cut(d, start, end=None):
    """Take out a heading and all that follows it up to the next one named."""
    for x in list(start.next_elements):
        if x is end:
            break
        if isinstance(x, NavigableString) and (end is None or end not in x.parents):
            x.extract()
    for h in [start] + [x for x in start.find_all_next(HEADS) if x.parent is not None and not norm(x.get_text())]:
        h.extract()


def numbered(d, rx=r"(CHAPTER|LETTER|PART|LESSON|BOOK)?\s*([IVXL]+|\d+)\.?$", sub=HEADS, label="{n}. {t}"):
    """A heading that is only a number takes the title from the heading under it."""
    for h in d.heads():
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        m = re.match(rx, t)
        if m:
            q = h.find_next(sub)
            name = titled(q.get_text(" "))
            q.extract()
            d.set(h, label.format(n=m[2], t=name))


def dream_psychology(d):
    pairs = []
    for a in d.s.find_all("a", id=re.compile("_note_")):
        p = a.find_parent("p")
        page, n = re.match(r"page_(\d+)_note_(\d)", a["id"]).groups()
        for x in p.find_all("a"):
            x.extract()
        for x in p.find_all("small"):
            x.unwrap()
        p.smooth()
        strip_label(p, r"^\s*(Footnote \d)?:\s*")
        box = d.s.new_tag("div")
        p.replace_with(box)
        box.append(p)
        m = d.s.find("a", href=f"#page_{page}_note_{n}")
        pairs.append((m, box.extract()))
    d.set(d.head("INTRODUCTION"), "Introduction")
    d.before(d.head("Introduction"))
    cut(d, d.head("CONTENTS"), d.head("I DREAMS"))
    for h in d.heads()[1:]:
        m = re.match(r"([IVX]+) (.*)", norm(h.get_text(" ")))
        d.set(h, f"{m[1]}. {titled(m[2])}")
    d.notes(pairs)


def creative_evolution(d):
    pairs = ref_notes(d, "a.fnanchor")
    for h in d.heads():
        if norm(h.get_text()).startswith("FOOTNOTES"):
            h.extract()
    pre = d.head("TRANSLATOR'S NOTE")
    d.before(pre)
    d.after(d.head("INDEX", 1))
    toc = d.head("CONTENTS")
    names = ["The Evolution of Life: Mechanism and Teleology", "The Divergent Directions of the Evolution of Life: Torpor, Intelligence, Instinct",
             "On the Meaning of Life: The Order of Nature and the Form of Intelligence",
             "The Cinematographical Mechanism of Thought and the Mechanistic Illusion: A Glance at the History of Systems, Real Becoming, and False Evolutionism"]
    cut(d, toc, d.head("INTRODUCTION", 1))
    d.set(pre, "Translator’s Note")
    d.set(d.head("INTRODUCTION"), "Introduction")
    for n, (r, name) in enumerate(zip(["I", "II", "III", "IV"], names)):
        h = d.head("CHAPTER")
        p = h.find_next("p")
        while re.match(r"[A-Z ,.:;’'\-—]{12,}", norm(p.get_text())) and norm(p.get_text()).isupper():
            q = p.find_next("p")
            for a in p.select("a.fnanchor"):  # a note on the title goes with the first paragraph
                q.append(a.extract())
            p.extract()
            p = q
        d.set(h, f"{r}. {name}")
    d.notes(pairs)


def laughter(d):
    pairs = bracket_notes(d)
    d.set(d.head("TRANSLATORS' PREFACE"), "Translators’ Preface")
    d.before(d.head("Translators’ Preface"))
    cut(d, d.head("CONTENTS"), d.head("CHAPTER I", 3))
    for p in d.s.body.find_all("p"):
        if norm(p.get_text(" ")).startswith("THE COMIC ") and p.get_text().isupper():
            p.extract()
    for h, t in zip([x for x in d.heads() if norm(x.get_text()).startswith("CHAPTER")],
                    ["The Comic in General", "The Comic Element in Situations and the Comic Element in Words", "The Comic in Character"]):
        n = norm(h.get_text()).split()[1]
        d.set(h, f"{n}. {t}")
    for h in d.heads():
        if ROMAN.match(norm(h.get_text())):
            d.set(h, norm(h.get_text()), "h3")
    d.notes(pairs)


def lucretius(d):
    d.before(d.head("BOOK I"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t.startswith("BOOK"):
            d.set(h, "Book " + t.split()[1])
        else:
            d.set(h, titled(t.replace("per se", "PER SE").replace("PLAGUE ATHENS", "PLAGUE, ATHENS")).replace("Per Se", "Per Se"), "h3")
    p = d.s.body.find("p", string=re.compile("PROEM"))
    d.set(p, "Proem", "h3")


def josephus(d):
    pairs = []
    for a in d.s.find_all("a", id=re.compile(r"^link(pre|\d+)?noteref-")):
        note = d.s.find("a", href="#" + a["id"]).find_parent("p")
        n = norm(note.get_text()).split()[0]
        box = d.s.new_tag("div")
        note.insert_before(box)
        while note is not None:
            nxt = note.find_next_sibling()
            box.append(note.extract())
            if nxt is None or nxt.name != "p" or "foot" not in nxt.get("class", []) or nxt.find("a", href=re.compile("noteref")):
                break
            note = nxt
        for x in box.find_all(["a", "br"]):
            x.replace_with(" ") if x.name == "br" else x.extract()
        box.smooth()
        first = box.find("p")
        for t in first.find_all(string=True):
            if t.strip():
                t.replace_with(NavigableString(re.sub(rf"^\s*{n}\s*\(\s*\)\s*\[?\s*", "", str(t))))
                break
        last = [t for t in box.find_all(string=True) if t.strip()][-1]
        last.replace_with(NavigableString(re.sub(r"\s*\]\s*$", "", str(last))))
        pairs.append((a, box.extract()))
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    for t in d.s.body.find_all(string=re.compile("FOOTNOTES")):
        t.extract()
    for x in d.s.select("p.foot"):
        print("  loose note:", norm(x.get_text())[:80])
    book = None
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t.startswith("BOOK"):
            book = "Book " + t.split()[1].rstrip(".")
            q = h.find_next(["p", "h2"])
            d.set(h, book)
        else:
            m = re.match(r"CHAPTER (\d+|V)\b", t)
            q = h.find_next("p")
            while not norm(q.get_text()):
                q = q.find_next("p")
            d.set(h, "Chapter " + m[1].replace("V", "5"), "h3")
    d.notes(pairs)


def angler(d):
    start = next(p for p in d.s.find_all("p") if norm(p.get_text()).startswith("To the Right worshipful"))
    h = d.s.new_tag("h2")
    h.string = "The Epistle Dedicatory"
    start.insert_before(h)
    d.before(h)
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t.startswith("Chapter"):
            d.set(h, t)
        else:
            h.name, h.attrs = "p", {}


def sesame(d):
    pairs = ref_notes(d, "a.citation")
    d.after(d.head("Footnotes"))
    pre = d.head("Preface to the Later")
    d.before(pre)
    d.set(pre, "Preface to the Later Editions")
    for h in d.heads()[1:]:
        t = norm(h.get_text(" ")).replace("Lecture I. ", "I. ").replace("Lecture II. ", "II. ").replace("Lecture III. ", "III. ")
        d.set(h, re.sub(r"(Sesame|Lilies)\. ", r"\1: ", t).rstrip("."))
    d.notes(pairs)


def elia(d):
    start = d.head("THE SOUTH-SEA HOUSE")
    d.before(start)
    d.after(d.head("APPENDIX"))
    pairs = bracket_notes(d)
    top = d.head("THE SOUTH-SEA HOUSE")
    part = {id(top): "The Essays of Elia"}
    last = d.head("THE LAST ESSAYS OF ELIA")
    nxt = last.find_next("h2")
    last.extract()
    d.set(nxt, "PREFACE BY A FRIEND OF THE LATE ELIA")
    nxt.find_next("h5").extract()
    part[id(nxt)] = "The Last Essays of Elia"
    top.name = "h2"
    d.head("A QUAKER'S MEETING").name = "h2"
    for h in d.heads():
        t = norm(h.get_text(" "))
        if h.name == "h2":
            q = h.find_next_sibling()
            name = titled(t).replace("S——", "S——").replace("H——-Shire", "H——shire").replace("H——-shire", "H——shire")
            if q is not None and q.name == "h5" and re.match(r"A REVERIE|A DREAM", norm(q.get_text())):
                name += ": " + titled(q.get_text())
                q.extract()
            d.set(h, name)
            if id(h) in part:
                x = d.s.new_tag("h3")
                x.string = part[id(h)]
                h.insert_after(x)
        elif h.name == "h4" and re.match(r"[IVX]+\.—", t):
            n, r = t.split(".—", 1)
            d.set(h, f"{n}. {titled(r)}", "h3")
        elif re.match(r"[IVX]+$", t):
            d.set(h, t, "h3")
        else:
            h.name, h.attrs = "p", {}
    d.notes(pairs)


def american_farmer(d):
    pairs = bracket_notes(d)
    intro = d.head("INTRODUCTION", 1)
    d.before(intro)
    d.set(intro, "Introduction by Warren Barton Blake")
    cut(d, d.head("SELECT BIBLIOGRAPHY"), d.head("ADVERTISEMENT"))
    d.set(d.head("ADVERTISEMENT"), "Advertisement to the First Edition")
    d.set(d.head("ADVERTISEMENT", 1), "Advertisement to the Second Edition")
    for t in d.s.body.find_all(string=re.compile(r"\[To the (first|Second) edition, 178\d", re.I)):
        t.extract()
    d.set(d.head("TO THE ABBE"), "To the Abbé Raynal, F.R.S.")
    d.head("LETTERS FROM AN AMERICAN FARMER").extract()
    for h in d.heads():
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if re.match(r"[IVX]+$", t):
            d.set(h, t, "h3")
        elif t.startswith("LETTER"):
            q = h.find_next("h5")
            name = titled(q.get_text(" ")).replace("Iw—n Al—z", "Iw—n Al—z")
            q.extract()
            d.set(h, f"Letter {t.split()[1]}. {name}")
        elif t.startswith("HISTORY OF ANDREW"):
            d.set(h, "History of Andrew, the Hebridean", "h3")
        elif h.name in ("h4", "h5"):
            h.name, h.attrs = "p", {}
    d.notes(pairs)
    for t in d.s.body.find_all(string=re.compile(r"\w-\s+[a-z]")):  # a hyphen at the end of a printed line
        t.replace_with(NavigableString(re.sub(r"(\w)-\s+(?!and |or |to )([a-z])", r"\1-\2", str(t))))


def american_notes(d):
    for x in d.s.select("span.pagenum, .pagenum"):
        if not x.decomposed:
            x.decompose()
    pairs = [p for p in ref_notes(d, "a.citation") if "Project Gutenberg" not in p[1].get_text()]
    for a in d.s.select("a.citation"):
        if a not in [p[0] for p in pairs]:
            a.extract()
    d.after(d.head("FOOTNOTES"))
    d.before(d.head("PREFACE TO THE FIRST"))
    cut(d, d.head("CONTENTS"), d.head("CHAPTER I"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IVXL]+)\.? (.*)", t)
        if m:
            d.set(h, f"{m[1]}. {titled(m[2])}")
        else:
            d.set(h, titled(t))
    d.notes(pairs)


def conduct(d):
    d.after(next(p for p in d.s.select("p.center.small") if norm(p.get_text()) == "THE END."))
    pairs = ref_notes(d, "a.footnote-reference")
    heads = [p for p in d.s.select("p.center.large") if norm(p.get_text()).startswith("I.")]
    start = heads[0]
    d.before(start)
    ps = [p for p in d.s.select("p.center.large")]
    for p in ps:
        t = norm(p.get_text()).rstrip(".")
        if ROMAN.match(t):
            n, first = t, p
            p.extract()
        elif t and t.isupper():
            if n is None:  # the title again, after the motto
                p.extract()
            else:
                d.set(p, f"{n}. {titled(t)}")
            n = None
    d.notes(pairs)


def charnwood(d):
    pre = d.head("GENERAL EDITOR'S PREFACE")
    d.before(pre)
    d.set(pre, "General Editor’s Preface")
    cut(d, d.head("CONTENTS"), d.head("CHAPTER I"))
    d.after(d.head("INDEX"))
    for h in d.heads():
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            q = h.find_next("h5")
            d.set(h, f"{t.split()[1]}. {titled(q.get_text(' '))}")
            q.extract()
        elif t in ("BIBLIOGRAPHICAL NOTE", "CHRONOLOGICAL TABLE"):
            d.set(h, titled(t))
        elif t == "APPENDIX":
            h.extract()
        elif h.name != "h2":
            h.name, h.attrs = "p", {}


def scientific(d):
    pairs = bracket_notes(d)
    intro = d.head("INTRODUCTION")
    d.before(intro)
    d.set(intro, "Introduction")
    for h in d.heads()[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            q = h.find_next("h5")
            d.set(h, f"{t.split()[1]}. {titled(q.get_text(' '))}")
            q.extract()
        elif t.startswith("THE FINEST"):
            d.set(h, titled(t), "h3")
        else:
            h.name, h.attrs = "p", {}
    d.notes(pairs)


def eothen(d):
    pairs = ref_notes(d, "a.citation")
    d.after(d.head("Footnotes"))
    d.before(d.head("CHAPTER I"))
    for a, box in pairs:
        h = a.find_parent(HEADS)
        if h is not None:
            h.find_next("p").append(a.extract())
    for h in d.heads():
        t = norm(h.get_text(" ")).replace("CHAPTER ", "")
        n, name = t.split("—", 1)
        d.set(h, f"{n}. {titled(name)}" if ROMAN.match(n) else "Appendix: The Home of Lady Hester Stanhope")
    d.notes(pairs)


def game_of_life(d):
    first = d.head("THE GAME", 1)
    d.before(first)
    d.after(d.head("Transcriber"))
    end = next(p for p in d.s.find_all(["p", "div"]) if norm(p.get_text()).startswith("“One secret") or norm(p.get_text()).startswith("\"One secret"))
    d.after(end)  # a later publisher's page
    names = ["The Game", "The Law of Prosperity", "The Power of the Word", "The Law of Nonresistance", "The Law of Karma and the Law of Forgiveness",
             "Casting the Burden: Impressing the Subconscious", "Love", "Intuition or Guidance", "Perfect Self-Expression or the Divine Design", "Denials and Affirmations"]
    for h, t in zip(d.heads(), names, strict=True):
        d.set(h, t)


def johnson(d):
    pre = d.head("Preface")
    d.before(pre)
    pairs = []
    for q in d.s.body.find_all("pre"):
        if not re.match(r"\s*\*\s?[^*\s]", q.get_text()):
            continue
        up = [x for x in q.find_all_previous(["p", "pre"], limit=4) if norm(x.get_text())]
        t = next((t for x in up for t in x.find_all(string=re.compile(r"(?<=\S)\*(?!\*)"))), None)
        a = d.s.new_tag("a")
        if t is None:
            print("  no marker:", norm(q.get_text())[:60])
            up[0].append(a)
        else:
            i = str(t).rfind("*")
            t.replace_with(NavigableString(str(t)[:i]), a, NavigableString(str(t)[i + 1:]))
        box = d.s.new_tag("div")
        note = d.s.new_tag("p")
        note.string = re.sub(r"^\*\s*", "", norm(q.get_text()))
        box.append(note)
        q.extract()
        pairs.append((a, box))
    d.set(pre, "Preface")
    d.set(d.head("INTRODUCTION"), "Introduction by Charles Grosvenor Osgood")
    life = d.head("THE LIFE OF SAMUEL")
    starts = [1709, 1740, 1750, 1760, 1763, 1764, 1769, 1773, 1775, 1776, 1777, 1780, 1782, 1784, 1785]
    d.set(life, "1709 to 1739")
    for y, z in list(zip(starts, starts[1:]))[1:]:
        p = next(p for p in d.s.body.find_all("p") if re.match(rf"\s*\[?{y}: AETAT", p.get_text()))
        h = d.s.new_tag("h2")
        h.string = str(y) if z == y + 1 else f"{y} to {z - 1}"
        p.insert_before(h)
    d.notes(pairs)


def tacitus(d):
    pairs = bracket_notes(d, r"\{", r"\}")
    d.before(d.head("INTRODUCTION"))
    d.set(d.head("INTRODUCTION"), "Introduction")
    for t in ("THE FIRST SIX BOOKS", "BEING AN HISTORY", "THE ANNALS OF TACITUS"):
        d.head(t).extract()
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        m = re.match(r"BOOK ([IV]+)\. — A\.D\. (.*)\.", t)
        if m:
            d.set(h, f"The Annals, Book {m[1]}: A.D. {m[2].replace('AND', 'and').replace('-', '–')}")
        else:
            d.set(h, "Germany" if t.startswith("A TREATISE") else "The Life of Agricola")
    d.notes(pairs)


def world_i_live_in(d):
    openings(d)
    for x in d.s.select("div.figcenter, div.figright, div.figleft, img"):
        if not x.decomposed:
            x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    d.after(d.head("FOOTNOTES"))
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    cut(d, d.head("CONTENTS"), d.head("THE SEEING HAND"))
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if h.parent is None:
            continue
        if h.name == "h2" and ROMAN.match(t):
            q = h.find_next("h3")
            d.set(h, f"{t}. {titled(q.get_text(' '))}")
            q.extract()
        elif h.name == "h2" and t == "A CHANT OF DARKNESS" and h.find_next("h2") is None:
            d.set(h, "A Chant of Darkness")
        elif h.name == "h2":
            h.extract()
        else:
            d.set(h, t, "h3")
    d.notes(pairs)


def totem(d):
    openings(d)
    pairs = ref_notes(d, "a.fnanchor")
    d.after(d.head("FOOTNOTES"))
    pre = d.head("AUTHOR’S PREFACE")
    d.before(pre)
    d.set(pre, "Author’s Preface")
    cut(d, d.head("CONTENTS"), d.head("TRANSLATOR’S INTRODUCTION"))
    d.set(d.head("TRANSLATOR’S INTRODUCTION"), "Translator’s Introduction")
    d.head("TOTEM AND TABOO").extract()
    for h in d.heads()[2:]:
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IV]+) (.*)", t)
        if m:
            d.set(h, f"{m[1]}. {titled(m[2])}")
        else:
            t = re.sub(r"\( (\w) \)", r"(\1)", t)
            m = re.match(r"(\(\w\)) (.*)", t)
            d.set(h, f"{m[1]} {titled(m[2])}" if m and m[2].isupper() else t, "h3")
    d.notes(pairs)


def everyday(d):
    pairs = ref_notes(d, "a.fnanchor")
    d.after(d.head("INDEX"))
    intro = d.head("INTRODUCTION")
    d.before(intro)
    d.set(intro, "Introduction")
    cut(d, d.head("CONTENTS"), d.head("I", 1) if norm(d.heads()[1].get_text()) != "CONTENTS" else d.heads()[2])
    numbered(d, r"()([IVX]+)$")
    for h in d.heads():
        if h.name == "h4":
            d.set(h, norm(h.get_text(" ")).rstrip("."), "h3")
    d.notes(pairs)


def bernays(d):
    pairs = ref_notes(d, "a.fnanchor")
    d.after(d.head("FOOTNOTES"))
    fore = d.head("FOREWORD")
    d.before(fore)
    d.set(fore, "Foreword")
    cut(d, d.head("CONTENTS"), d.head("PART I"))
    names = {"I": "Scope and Functions", "II": "The Group and Herd", "III": "Technique and Method", "IV": "Ethical Relations"}
    part = None
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        m = re.match(r"PART ([IV]+)", t)
        if m:
            part = f"Part {m[1]}: {names[m[1]]}"
            h.extract()
        elif t.startswith("CRYSTALLIZING"):
            h.extract()
        else:
            m = re.match(r"CHAPTER ([IV]+) (.*)", t)
            q = part.split(":")[0]
            d.set(h, f"{q}, {m[1]}. {titled(m[2])}")
            if m[1] == "I":
                x = d.s.new_tag("h3")
                x.string = part
                h.insert_after(x)
    d.notes(pairs)


def ecce_homo(d):
    for x in d.s.select("img"):
        x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    intro = d.head("TRANSLATOR'S INTRODUCTION")
    d.before(intro)
    d.set(intro, "Translator’s Introduction")
    d.set(d.head("PREFACE"), "Preface")
    d.after(d.head("EDITORIAL NOTE TO POETRY"))
    d.head("ECCE HOMO").extract()
    d.head("HOW ONE BECOMES WHAT ONE IS").extract()
    pairs = [x for x in pairs if x[0].find_parent("body") is not None]
    for h in d.heads()[2:]:
        t = norm(h.get_text(" "))
        if h.name == "h2":
            d.set(h, titled(t).replace("I am", "I Am"))
        else:
            d.set(h, "“" + titled(t.strip('":').replace('"', "")) + "”", "h3")
    d.notes(pairs)


def tragedy(d):
    for t in d.s.body.find_all(string=re.compile(r"(Mothers of Being,|^)\[2[01]\]")):  # two marks repeated without a link
        if t.parent.name not in ("a", "span"):
            t.replace_with(NavigableString(re.sub(r"\[2[01]\]", "", str(t))))
    for x in d.s.select("img"):
        x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    intro = d.head("INTRODUCTION")
    d.before(intro)
    d.set(intro, "Introduction by Elisabeth Förster-Nietzsche")
    d.set(d.head("AN ATTEMPT"), "An Attempt at Self-Criticism")
    d.head("THE BIRTH OF TRAGEDY").extract()
    d.head("FROM THE SPIRIT").extract()
    d.set(d.head("FOREWORD"), "Foreword to Richard Wagner")
    main = d.head("THE BIRTH OF TRAGEDY")
    d.set(d.head("APPENDIX"), "Appendix")
    d.set(d.head("TRANSLATOR'S NOTE"), "Translator’s Note")
    state = "intro"
    ten = d.s.body.find("p", string="10.")
    d.set(ten, "Section 10", "h3")
    for h in d.heads():
        t = norm(h.get_text(" ")).rstrip(".")
        if h is main:
            state = "main"
            h.extract()
        elif h.name == "h2":
            state = "other"
        elif re.match(r"\d+$|I$", t):  # section 10 is not a heading in the file
            d.set(h, f"Section {t}" if state == "main" else t.replace("I", "1"), "h2" if state == "main" else "h3")
    d.notes(pairs)


def twilight(d):
    for x in d.s.select("img"):
        x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    pre = d.head("TRANSLATOR’S PREFACE")
    d.before(pre)
    d.after(d.head("THE ETERNAL RECURRENCE"))
    d.set(pre, "Translator’s Preface")
    anti = d.head("THE ANTICHRIST")
    p2 = anti.find_next("h4")
    d.set(p2, "The Antichrist: Preface")
    p = p2
    body = [x for x in d.s.select("p.parnum") if anti in x.find_all_previous("h3")]
    h = d.s.new_tag("h2")
    h.string = "The Antichrist"
    body[0].insert_before(h)
    anti.extract()
    for h in d.heads():
        t = norm(h.get_text(" "))
        if h.name == "h2":
            continue
        if t == "PREFACE":
            d.set(h, "Twilight of the Idols: Preface")
        elif h.name == "h4":
            d.set(h, titled(t.replace("“REASON”", "“REASON”")).replace("“reason”", "“Reason”").replace("“improvers”", "“Improvers”"))
        elif t == "THE END.":
            h.extract()
        else:
            d.set(h, titled(t).replace("“true World”", "“True World”"), "h3")
    d.notes([x for x in pairs if x[0].find_parent("body") is not None])


def natural_religion(d):
    first = d.head("PAMPHILUS TO HERMIPPUS")
    d.before(first)
    d.set(first, "Pamphilus to Hermippus")
    for h in d.heads()[1:]:
        d.set(h, "Part " + norm(h.get_text()).split()[1])


def concentration(d):
    d.before(d.head("INTRODUCTORY"))
    d.set(d.head("INTRODUCTORY"), "Introductory")
    for t in list(d.s.body.find_all(string=re.compile(r"(as they had it,|\D)\[\d\]"))):  # stray markers without a note of their own
        if not t.find_parent(class_="footnote"):
            print("  stray:", norm(str(t))[-90:])
            t.replace_with(NavigableString(re.sub(r"(?<=\D)\[\d\]", "", str(t))))
    for h in d.heads()[1:]:
        m = re.match(r"LESSON ([IVXL]+)\. (.*)", norm(h.get_text(" ")))
        d.set(h, f"Lesson {m[1]}. {titled(m[2])}")


def talks_to_teachers(d):
    pairs = ref_notes(d, "a.fnanchor")
    for x in d.s.select("img"):
        x.decompose()
    pre = d.head("PREFACE")
    d.before(pre)
    d.set(pre, "Preface")
    cut(d, d.head("CONTENTS"), d.head("I. PSYCHOLOGY"))
    part = "Talks to Teachers"
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t == "TALKS TO STUDENTS":
            part = "Talks to Students"
            h.extract()
            continue
        n, name = t.split(". ", 1)
        d.set(h, f"{n}. {titled(name)}" if part == "Talks to Teachers" else f"To Students, {n}. {titled(name)}")
        if n == "I":
            x = d.s.new_tag("h3")
            x.string = part
            h.insert_after(x)
    d.notes(pairs)


def bacon(d):
    openings(d)
    ded = d.head("TO THE RIGHT HONORABLE")
    d.before(ded)
    d.set(ded, "The Epistle Dedicatory")
    d.after(d.head("A Glossary"))
    for h in d.heads()[1:]:
        d.set(h, small(norm(h.get_text(" "))).replace("'", "’"))


def rockefeller(d):
    for x in d.s.select("img, div.figcenter"):
        if not x.decomposed:
            x.decompose()
    pre = d.head("PREFACE")
    d.before(pre)
    d.set(pre, "Preface")
    cut(d, d.head("CONTENTS"), d.head("CHAPTER I"))
    for h in d.heads()[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            q = h.find_next("h3")
            d.set(h, f"{t.split()[1]}. {norm(q.get_text(' '))}")
            q.extract()
        else:
            d.set(h, titled(t).replace("Vs.", "vs."), "h3")


def houdini(d):
    pairs = []
    for p in d.s.select("p.footnote"):
        n = re.match(r"\s*\[(\d)\]", p.get_text())[1]
        rx = re.compile(rf"\[{n}\]")
        t = next(t for t in p.find_all_previous(string=rx) if not t.find_parent(class_="footnote"))
        i = str(t).rfind(f"[{n}]")
        a = d.s.new_tag("a")
        t.replace_with(NavigableString(str(t)[:i].rstrip()), a, NavigableString(str(t)[i + 3:]))
        strip_label(p, r"^\s*\[\d\]\s*")
        box = d.s.new_tag("div")
        p.insert_before(box)
        box.append(p.extract())
        pairs.append((a, box.extract()))
    order = {id(x): i for i, x in enumerate(d.s.find_all("a"))}
    pairs.sort(key=lambda x: order[id(x[0])])
    pre = d.head("PREFACE")
    d.before(pre)
    d.set(pre, "Preface")
    cut(d, d.head("CONTENTS"), d.head("CHAPTER ONE"))
    names = ["Fire Worship and the First Fire-Eaters", "Famous Fire-Eaters of the Eighteenth Century", "The Nineteenth Century: Chabert, the Fire King",
             "Fire-Eating Magicians", "The Cannibal’s Secrets"]
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            d.set(h, t.capitalize().replace(t.split()[1].lower(), t.split()[1].capitalize()))
        else:
            h.name, h.attrs = "p", {}
    d.notes(pairs)


PICTURES = {}


def pictures(d, skip=r"cover|deco|dropcap|appleton|title\.jpg|logo|acorn|i_003|p0s", names=None):
    """Take the pictures out of the text and remember each with its caption and the paragraph it stands by.

    names: captions by file name, for pictures that have none. The list goes into <slug>.pictures.json next to the text.
    """
    rows = []
    for im in d.s.find_all("img"):
        box = im.find_parent(class_=re.compile(r"^(fig|figcenter|img)$")) or im.find_parent("p") or im.find_parent("div") or im
        src = im["src"]
        if re.search(skip, src):
            (im if box.get_text(strip=True) else box).extract()
            continue
        for x in box.select(".totoi, .pageno"):
            x.extract()
        ps = [norm(p.get_text(" ")) for p in box.find_all("p") if norm(p.get_text())]
        if not ps and box.name != "p" and norm(box.get_text()):
            ps = [norm(box.get_text(" "))]
        if not ps:
            ps = [norm(im.get("alt"))]
        big = im.find_parent("a")
        f = src.split("/")[-1]
        near = next((p for p in box.find_all_next("p") if p not in box.find_all("p") and len(norm(p.get_text())) > 60 and not p.find("img")), None)
        prev = next((p for p in box.find_all_previous("p") if len(norm(p.get_text())) > 60 and not p.find("img")), None)
        h = box.find_next(HEADS)
        if near is None or (h is not None and h in near.find_all_previous(HEADS)):  # a heading stands between: the paragraph above
            near = prev
        rows.append({"file": f, "big": big["href"] if big is not None and big.get("href", "").startswith("images/") else src,
                     "caption": (names or {}).get(f) or " ".join(ps), "near": near})
        box.extract()
    PICTURES[id(d)] = rows


HEAD_WORDS = {"the PLEASANT is": "the pleasant is", "the GOOD is": "the good is", "APPENDIX § 60.": "Appendix: § 60.", "Lobster; Or, the": "Lobster; or, The", "\"on Time,\"": "“On Time,”", "Land-tax": "Land-Tax", "Self-consciousness": "Self-Consciousness", "Self-denial": "Self-Denial", "Self-improvement": "Self-Improvement", "Man-like": "Man-Like", "What is Man": "What Is Man", ": a Victim": ": A Victim", "Turning-point": "Turning-Point", "Birth-control": "Birth-Control", "Reflections; Or,": "Reflections; or,", "Self-help": "Self-Help", "VII. And Scotland": "VII. and Scotland", "Madame Du Deffand": "Madame du Deffand", "South-east ": "South-East ", "North-east ": "North-East ", "Inagural": "Inaugural", "\"children’s House\"": "“Children’s House”", "\"Children’s House\"": "“Children’s House”","Stands for": "Stands For", "Minorities Versus": "Minorities versus", "Church Towards": "Church towards", "Hints Towards": "Hints towards", "Irish and other": "Irish and Other", "History Of The": "History of the", "Wind-storm": "Wind-Storm", "Thunder-storms": "Thunder-Storms", "Foot-hills": "Foot-Hills", "Water-ouzel": "Water-Ouzel", "Bee-pastures": "Bee-Pastures",
              "\"consciousness\"": "“Consciousness”", "\"zuchthausbluethen\"": "“Zuchthausbluethen”", "\"basket\"": "“Basket”", "Memory-guests": "Memory-Guests", "Cell-house": "Cell-House", "Prison-mill": "Prison-Mill", "Sense-data": "Sense-Data", "\"sensibilia\"": "“Sensibilia”", "\"things\"": "“Things”", "Snow-banners": "Snow-Banners", "Two-leaved": "Two-Leaved", "One-day": "One-Day", "Two-day": "Two-Day", "Three-day": "Three-Day", "White-bark": "White-Bark", "Snow-storms": "Snow-Storms",
              "Fighting on": "Fighting On", "I was Born": "I Was Born", "CIVIL Laws": "Civil Laws", "Ile De France": "Île de France", "Chanson De": "Chanson de",
              "De La Mer Del Peril": "de la Mer del Peril", "Miracles De Notre": "Miracles de Notre", "Free-will": "Free-Will", "Self-esteem": "Self-Esteem",
              "Twelfth-century": "Twelfth-Century", "Death-bed": "Death-Bed", "1862-3": "1862–3", "1863-4": "1863–4", "Black-bellied": "Black-Bellied",
              "Lime-snare": "Lime-Snare", "Telegraph-wire": "Telegraph-Wire", "Climbing-instinct": "Climbing-Instinct", "Border-land": "Border-Land",
              "; And Some": "; and Some", "Rivalry Between": "Rivalry between", "Meditation-ill-temper": "Meditation—Ill-Temper", "Disgust-guilt": "Disgust—Guilt",
              "Pride, Etc—He": "Pride, etc.—He", "Self-attention": "Self-Attention", "Hero-worship": "Hero-Worship", "Practical-devotional": "Practical-Devotional", "Mason-bee": "Mason-Bee",
              "\"my Country\"": "“My Country”", "Over-production": "Over-Production", "Cholera-time": "Cholera-Time", "Ancestor-worship": "Ancestor-Worship", "Pre-existence": "Pre-Existence"}


def tidy_heads(d):
    """A capital after a colon, and the words that titled() leaves alone."""
    for h in d.s.body.find_all(["h2", "h3"]):
        t = h.get_text()
        n = re.sub(r"(: )([a-z])", lambda m: m[1] + m[2].upper(), t)
        for a, b in HEAD_WORDS.items():
            n = n.replace(a, b)
        if n != t:
            h.string = n


def joined(d, dash):
    """A hyphen that the transcriber left at a line's end: "hard- headed" (dash "-"), or a dash typed as one: "only- if" ("—")."""
    for t in list(d.s.body.find_all(string=re.compile(r"\w-\s+\w"))):
        t.replace_with(NavigableString(re.sub(r"(?<=\w)-\s+(?!(?:and|or|to)\b)(?=\w)" if dash == "-" else r"(?<=\w)-\s+(?=\w)", dash, str(t))))


def under_notes(d, note, mark):
    """Notes that stand in a paragraph of their own under the text: note finds one (group 1 its number or "*", group 2 its
    words), mark(label) is the pattern of its marker, looked for in the text above, nearest first."""
    pairs = []
    for p in list(d.s.body.find_all(["p", "pre"])):
        t = norm(p.get_text(" "))
        m = re.match(note, t, re.S)
        if not m:
            continue
        rx = re.compile(mark(m[1]))
        p.name, hit = "p", None
        for x in p.find_all_previous(string=rx):
            if d.s.body in x.parents:
                hit = x
                break
        a = d.s.new_tag("a")
        if hit is None or len(norm(hit.get_text())) == 0:
            print("  no marker for the note:", t[:70])
            next(q for q in p.find_all_previous("p") if norm(q.get_text())).append(a)
        else:
            k = list(rx.finditer(str(hit)))[-1]
            hit.replace_with(NavigableString(str(hit)[:k.start()].rstrip()), a, NavigableString(str(hit)[k.end():]))
        box = d.s.new_tag("div")
        p.insert_before(box)
        box.append(p.extract())
        first = next(x for x in p.find_all(string=True) if x.strip())
        first.replace_with(NavigableString(re.sub(r"^\s*(\{Footnote:? \d+: ?|\*\s*)", "", str(first))))
        last = [x for x in p.find_all(string=True) if x.strip()][-1]
        last.replace_with(NavigableString(re.sub(r"\}\s*$", "", str(last))))
        box.extract()
        pairs.append((a, box))
    order = {id(x): i for i, x in enumerate(d.s.find_all("a"))}
    return sorted(pairs, key=lambda x: order[id(x[0])])


def mont_saint_michel(d):
    joined(d, "-")
    d.before(d.head("PREFACE"))
    d.after(d.head("THE END"))
    d.set(d.head("PREFACE"), "Preface")
    d.head("I. SAINT MICHIEL").extract()
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            q = h.find_next("h5")
            d.set(h, f"{t.split()[1]}. {titled(q.get_text(' ')).replace('Ile de', 'Île de').replace('Miracles de', 'Miracles de')}")
            q.extract()
        elif h.name == "h5":
            d.set(h, "Cantico del Sole", "h3")


def how_we_think(d):
    pairs = ref_notes(d, "a.fnanchor")
    for x in d.s.select(".sidenote, img"):
        x.decompose()
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    cut(d, d.head("CONTENTS"), d.head("HOW WE THINK"))
    d.head("HOW WE THINK").extract()
    d.after(d.head("INDEX"))
    part, n = "", 0
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t.startswith("PART"):
            part = titled(t)
            h.extract()
        elif t.startswith("CHAPTER"):
            n += 1
            q = h.find_next("h4")
            d.set(h, f"{n}. {titled(q.get_text(' '))}")
            q.extract()
    for p in d.s.find_all("p"):
        m = re.fullmatch(r"§ ?(\d+)\. (.{3,90})", norm(p.get_text(" ")))
        if m and p.find("i"):
            d.set(p, f"{m[1]}. {m[2]}", "h3")
    d.notes(pairs)


def will_to_believe(d):
    pairs = []
    for a in d.s.select("a[href^='#ch']"):
        if not re.search(r"fn\d+$", a["href"]) or not re.fullmatch(r"\d+", norm(a.get_text())):
            continue
        t = d.s.find(id=a["href"][1:])
        if t is None:
            print("  no note for", a["href"])
            continue
        ps = []
        for q in t.find_all_next(["p", "h1", "h2", "h3", "h4", "a"]):
            if q.name != "p" and not (q.name == "a" and re.search(r"fn\d+$", q.get("id", ""))):
                if q.name == "a":
                    continue
                break
            if q.name == "a" or "footnote" not in q.get("class", []):
                break
            ps.append(q)
        pairs.append((a, ps))
    out = []
    for a, ps in pairs:
        box = d.s.new_tag("div")
        for i, p in enumerate(ps):
            if i == 0:
                strip_label(p, r"^\s*\[?\d*\]?\s*")
                t = p.find(string=lambda x: x.strip())
                t.replace_with(NavigableString(re.sub(r"^\s*\[?\d*\]\s*", "", str(t))))
            box.append(p.extract())
        for side, rx in ((a.previous_sibling, r"\s*\[$"), (a.next_sibling, r"^\]")):
            if isinstance(side, NavigableString):
                side.replace_with(NavigableString(re.sub(rx, "", str(side))))
        h = a.find_parent(HEADS)
        if h is not None:
            next(p for p in h.find_all_next("p") if len(norm(p.get_text())) > 60).append(a.extract())
        out.append((a, box))
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    cut(d, d.head("CONTENTS"), d.head("THE WILL TO BELIEVE.", 0) if norm(d.head("THE WILL TO BELIEVE.").get_text(" ")).count("[") else [h for h in d.heads() if norm(h.get_text(" ")).startswith("THE WILL TO BELIEVE")][-1])
    d.after([h for h in d.heads() if norm(h.get_text()).startswith("INDEX")][-1])
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if re.fullmatch(r"[IVX]+\.?", t):
            d.set(h, t.rstrip("."), "h3")
        elif t.startswith("MEMBERS OF"):
            h.string = "Members of the Ministers’ Institute:"
            h.name = "p"
            h.attrs = {}
        else:
            d.set(h, titled(t.replace("[", "").replace("]", "")))
    for t in list(d.s.body.find_all(string=re.compile(r"\*(\s*\*){3,}"))):
        t.replace_with(NavigableString(re.sub(r"\*(\s*\*){3,}", "", str(t))))
    order = {id(x): i for i, x in enumerate(d.s.find_all("a"))}
    d.notes(sorted(out, key=lambda x: order[id(x[0])]))


def wisdom_of_life(d):
    for x in d.s.find_all("pre"):
        for i in x.find_all("i"):
            i.unwrap()
    pairs = under_notes(d, r"\{Footnote:? (\d+):(.*)", lambda n: rf"\{{{n}\}}")
    for t in list(d.s.body.find_all(string=re.compile(r"\{Greek:"))):
        t.replace_with(NavigableString(re.sub(r"\{Greek:\s*([^{}]*)\}", r"\1", str(t))))
    d.before(d.head("INTRODUCTION"))
    d.set(d.head("INTRODUCTION"), "Introduction")
    d.head("THE WISDOM OF LIFE").extract()
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IV]+)\. — (.*)", t)
        if m:
            d.set(h, f"{m[1]}. {titled(m[2])}")
        else:
            m = re.match(r"Section (\d)\.— ?(\w+)", t)
            d.set(h, f"{m[1]}. {m[2]}", "h3")
    d.notes(pairs)


def groundwork(d):
    pairs = under_notes(d, r"(\*) ?(.*)", lambda n: r"(?<=\S)\s*\*")
    joined(d, "—")
    d.before(d.head("PREFACE"))
    d.after(d.head("THE END"))
    d.set(d.head("PREFACE"), "Preface")
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if "SECTION—" in t:
            a, b = t.split("—", 1)
            d.set(h, f"{a.title()}: {titled(b)}")
        elif t.startswith("CONCLUDING"):
            d.set(h, "Concluding Remark", "h3")
        else:
            d.set(h, titled(t), "h3")
    d.notes(pairs)


def emile(d):
    pairs = bracket_notes(d)
    d.before(d.head("Author’s Preface"))
    d.set(d.head("Author’s Preface"), "Author’s Preface")
    d.after(d.head("THE END"))
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t.startswith("BOOK"):
            d.set(h, "Book " + t.split()[1])
        elif t == "A FABLE":
            h.extract()
        else:
            d.set(h, titled(t), "h3")
    d.notes(pairs)


def new_atlantis(d):
    d.before(d.head("INTRODUCTORY NOTE"))
    d.set(d.head("INTRODUCTORY NOTE"), "Introductory Note")
    d.set(d.head("THE NEW ATLANTIS"), "The New Atlantis")


def grace_abounding(d):
    pictures(d)
    pairs = ref_notes(d, "a.citation")
    for mark, _ in [x for x in pairs if "Project Gutenberg" in x[1].get_text()]:  # the transcriber's own note
        mark.extract()
    pairs = [x for x in pairs if "Project Gutenberg" not in x[1].get_text()]
    d.head("FOOTNOTES").extract()
    for h in d.heads():
        for x in h.select(".pagenum"):
            x.extract()
    d.before(d.head("PREFATORY"))
    d.set(d.head("PREFATORY"), "Prefatory Note")
    cut(d, d.head("CONTENTS"), d.head("A PREFACE"))
    names = {"A PREFACE": "A Preface", "GRACE ABOUNDING": "Grace Abounding to the Chief of Sinners", "A Relation": "A Relation of My Imprisonment",
             "A Continuation": "A Continuation of Mr. Bunyan’s Life", "A brief Character": "A Brief Character of Mr. John Bunyan", "POSTSCRIPT": "Postscript"}
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if h.name == "h3":
            d.set(h, titled(t), "h3")
        else:
            d.set(h, next(v for k, v in names.items() if t.startswith(k)))
    d.notes(pairs)


def apologia(d):
    pairs = ref_notes(d, "a.fnanchor")
    for _, box in pairs:
        t = box.find(string=lambda x: x.strip())
        t.replace_with(NavigableString(re.sub(r"^\s*\[\d+\]\s*", "", str(t))))
    d.before(d.head("Part I"))
    for h in d.heads():
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if t.startswith("Footnote"):
            h.extract()
        elif re.match(r"Part [IVX]+$|Appendix$", t):
            q = h.find_next("h3")
            name = norm(q.get_text(" ")).rstrip(".").replace("'", "’").replace("General answer", "General Answer")
            q.extract()
            d.set(h, f"{t}: {name}")
        elif h.name == "h3":
            d.set(h, "Postscriptum")
        else:
            d.set(h, "Protest" if t == "PROTEST" else t.rstrip(".").replace("'", "’"), "h3")
    d.notes(pairs)


def star_rows(d):
    """A row of stars between two passages, as a break in the page."""
    for p in d.s.body.find_all("p"):
        if re.fullmatch(r"\*( ?\*)+", norm(p.get_text(" "))):
            p.replace_with(d.s.new_tag("hr"))


def cape_cod(d):
    star_rows(d)
    pictures(d, names={"clamdigger.jpg": "The Clam-Digger", "thoreau.jpg": "Henry David Thoreau"})
    pairs = ref_notes(d, "a[id^='linknoteref']")
    d.before(d.head("INTRODUCTION"))
    d.set(d.head("INTRODUCTION"), "Introduction")
    for h in d.heads()[1:]:
        a, b = norm(h.get_text(" ")).split(" ", 1)
        d.set(h, f"{a}. {titled(b)}")
    d.notes(pairs)


def maine_woods(d):
    pictures(d, skip=r"title\.jpg|antimony|cover")
    pairs = ref_notes(d, "a.fnanchor")
    d.before(d.head("INTRODUCTORY NOTE"))
    d.set(d.head("INTRODUCTORY NOTE"), "Introductory Note")
    d.head("THE MAINE WOODS").extract()
    d.after(d.head("INDEX"))
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        d.set(h, titled(t), h.name)
    for s in d.s.select("span.b15"):
        s.unwrap()
    d.notes(pairs)


def travels_in_alaska(d):
    pictures(d)
    pairs = ref_notes(d, "a[id^='linknoteref']")
    d.before(d.head("Preface"))
    d.head("Travels in Alaska").extract()
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t.startswith("Part "):
            h.extract()
            continue
        m = re.match(r"Chapter ([IVXL]+) (.*)", t)
        d.set(h, f"{m[1]}. {m[2].replace(' found ', ' Found ')}" if m else t)
    d.notes(pairs)


def boyhood_and_youth(d):
    pictures(d)
    d.before(d.head("I", 0) if False else next(h for h in d.heads() if norm(h.get_text()) == "I"))
    d.after(d.head("THE END"))
    numbered(d)


def shame_of_the_cities(d):
    pictures(d)
    pairs = ref_notes(d, "a[href^='#f']")
    d.before(d.head("INTRODUCTION"))
    d.after(d.head("TRANSCRIBER"))
    for h in d.heads():
        d.set(h, titled(h.get_text(" ")).replace("; and Some", "; and Some"))
    d.notes(pairs)


def keckley(d):
    for x in d.s.select("img"):
        x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    for h in d.heads()[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        q = h.find_next("h2")
        if t.startswith("CHAPTER") or t == "APPENDIX":
            name = titled(q.get_text(" "))
            q.extract()
            d.set(h, f"{t.split()[1]}. {name}" if t != "APPENDIX" else "Appendix: Letters from Mrs. Lincoln to Mrs. Keckley")
    d.notes(pairs)


def indian_boyhood(d):
    d.before(d.head("I. EARLIEST"))
    openings(d)
    top = ("EARLIEST", "AN INDIAN BOY", "MY PLAYS", "FAMILY TRAD", "EVENING IN", "THE END OF", "THE MAIDENS", "MORE LEGENDS", "INDIAN LIFE", "Hakadah’s First", "The Laughing", "FIRST IMPR")
    for h in d.heads():
        m = re.match(r"([IVX]+)[.:] (.*)", norm(h.get_text(" ")))
        chapter = m[2].startswith(top)
        d.set(h, f"{m[1]}. {titled(m[2]) if m[2].isupper() or '’' in m[2] else m[2]}", "h2" if chapter else "h3")


def soul_of_the_indian(d):
    d.before(d.head("FOREWORD"))
    d.set(d.head("FOREWORD"), "Foreword")
    cut(d, d.head("Contents"), d.head("I. THE GREAT"))
    for h in d.heads()[1:]:
        a, b = norm(h.get_text(" ")).split(" ", 1)
        d.set(h, f"{a} {titled(b)}")


def life_of_the_spider(d):
    pairs = ref_notes(d, "a[href^='#footnote']")
    bare(pairs)
    d.head("FOOTNOTES").extract()
    d.before(d.head("CHAPTER I"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IVXL]+): (.*)", t)
        d.set(h, f"{m[1]}. {titled(m[2])}" if m else "Appendix: The Geometry of the Epeira’s Web")
    d.notes(pairs)


def life_of_the_bee(d):
    pairs = under_notes(d, r"(\*) ?(.*)", lambda n: r"(?<=\S)\s*\*")
    d.before(d.head("I — "))
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"([IVX]+) — (.*)", t)
        if re.fullmatch(r"\{ ?\d+ ?\}", t):
            d.set(h, t.strip("{} "), "h3")
        else:
            d.set(h, f"{m[1]}. {titled(m[2])}" if m else titled(t))
    for p in d.s.find_all("p"):
        t = norm(p.get_text(" "))
        if re.fullmatch(r"\{ ?\d+ ?\}", t):
            d.set(p, t.strip("{} "), "h3")
    d.notes(pairs)


def expression_of_the_emotions(d):
    names = {}
    for p in d.s.find_all("p"):
        t = norm(p.get_text(" "))
        if t.startswith("{illust. caption"):
            im = p.find_previous("img")
            c = re.sub(r"^\{illust\. caption ?=? ?(for making a rush or )?", "", t).rstrip("}")
            names[im["src"].split("/")[-1]] = c
            p.extract()
    pictures(d, names=names)
    for p in d.s.select("p.foot"):  # the link's target stands in an empty paragraph above the note
        t = p.find_previous("a", id=re.compile(r"^linknote-\d"))
        if t is not None and not norm(t.get_text()):
            box = d.s.new_tag("div", attrs={"class": "footnote", "id": t["id"]})
            t.extract()
            p.insert_before(box)
            box.append(p.extract())
    pairs = ref_notes(d, "a[id^='linknoteref']")
    for a, box in pairs:
        p = box.find("p")
        if not norm(box.get_text()):
            print("  empty note:", a.get("href"))
            continue
        for x in p.find_all("br"):
            x.replace_with(NavigableString(" "))
        box.smooth()
        for t in [t for t in p.find_all(string=True) if t.strip()][:1]:
            t.replace_with(NavigableString(re.sub(r"^\s*\d*\s*\(?\s*(return)?\)?\s*(\[\s*)?", "", str(t))))
        last = [t for t in box.find_all(string=True) if t.strip()][-1]
        last.replace_with(NavigableString(re.sub(r"\]\s*$", "", str(last))))
    d.head("FOOTNOTES").extract()
    d.before(d.head("INTRODUCTION"))
    d.set(d.head("INTRODUCTION"), "Introduction")
    for h in d.heads()[1:]:
        m = re.match(r"CHAPTER ([IVXL]+)\. (.*?)(— ?(continued|concluded) ?\.?)?$", norm(h.get_text(" ")))
        t = titled(m[2]) + (f", {m[4]}" if m[4] else "")
        d.set(h, f"{m[1]}. " + re.sub(r", (Continued|Concluded)", lambda x: x[0].lower(), t).replace(", Etc.", ", etc."))
    d.notes(pairs)


SEA_POWER = """Elements of Sea Power
Second Anglo-Dutch War, 1665–1667
War of England and France against the United Provinces, 1672–1674
English Revolution and War of the League of Augsburg, 1688–1697
War of the Spanish Succession, 1702–1713
Regency in France and War of the Austrian Succession, 1715–1748
Seven Years’ War, 1756–1763
From the Peace of Paris to 1778
Maritime War Consequent upon the American Revolution, 1778
Maritime War in North America and the West Indies, 1778–1781
Maritime War in Europe, 1779–1782
Events in the East Indies, 1778–1781, and Suffren’s Campaigns, 1782–1783
Events in the West Indies after the Surrender of Yorktown
Critical Discussion of the Maritime War of 1778""".split("\n")


def sea_power(d):
    pictures(d)
    for x in d.s.select(".totoc, .totoi"):
        x.extract()
    pairs = ref_notes(d, "a.fnanchor")
    for h in d.heads():
        if norm(h.get_text(" ")).startswith("FOOTNOTES"):
            h.extract()
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    cut(d, d.head("CONTENTS"), d.head("INTRODUCTORY"))
    d.set(d.head("INTRODUCTORY"), "Introductory")
    for t in list(d.s.body.find_all(string=re.compile(r"(as they had it,|\D)\[\d\]"))):  # stray markers without a note of their own
        if not t.find_parent(class_="footnote"):
            print("  stray:", norm(str(t))[-90:])
            t.replace_with(NavigableString(re.sub(r"(?<=\D)\[\d\]", "", str(t))))
    d.after(d.head("INDEX"))
    n = 0
    for h in d.heads()[2:]:
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IVXL]+)", t)
        d.set(h, f"{m[1]}. {SEA_POWER[n]}")
        n += 1
    d.notes(pairs)


def diary_from_dixie(d):
    pictures(d)
    pairs = ref_notes(d, "a.fnanchor")
    d.before(d.head("INTRODUCTION"))
    d.after(d.head("FOOTNOTES"))
    d.set(d.head("INTRODUCTION"), "Introduction: The Author and Her Book")
    for h in d.heads()[1:]:
        m = re.match(r"([IVX]+) (.*?) ([A-Z][a-z]+ \d+, \d+) ?- ?(\w+ \d+, \d+)", norm(h.get_text(" ")))
        place = titled(m[2].replace("S. C.", "S.C.").replace("N. C.", "N.C."))
        place = re.sub(r", (S\.C|N\.C|Va|Ala)$", r", \1.", re.sub(r"(?i), (s\.c|n\.c)$", lambda x: x[0].upper(), place)).replace("S.C.", "S. C.").replace("N.C.", "N. C.")
        d.set(h, f"{m[1]}. {place}, {m[3]}–{m[4]}")
    d.notes(pairs)


def general_lee(d):
    d.before([h for h in d.heads() if norm(h.get_text(" ")).startswith("Chapter I —")][-1])
    for h in d.heads():
        m = re.match(r"Chapter ([IVXL]+) — (.*)", norm(h.get_text(" ")))
        d.set(h, f"{m[1]}. {m[2]}")


def voltaire_dictionary(d):
    pairs = ref_notes(d, "a.fnanchor")
    d.before(d.head("PREFACE"))
    cut(d, d.head("CONTENTS"), d.head("ADULTERY"))
    for h in d.heads():
        t = norm(h.get_text(" ")).replace(" ,", ",")
        t = re.sub(r"\s*\[\d+\]$", "", t)
        t = titled(t) if t.isupper() else t.replace("'", "’")
        t = re.sub(r"Section ([IVX]+)", r"Section \1", t).replace("Publishers Note", "Publisher’s Note")
        d.set(h, t, "h2" if h.name == "h2" else "h3")
    d.notes(pairs)


def nested_notes(d):
    """bracket_notes() for notes that have brackets inside: "[Footnote: ... [sic] ...]"."""
    html, out, at = d.s.body.decode_contents(), [], 0
    for m in re.finditer(r"\[Footnote", html):
        if m.start() < at:
            continue
        depth, k = 0, m.start()
        while k < len(html):
            depth += {"[": 1, "]": -1}.get(html[k], 0)
            k += 1
            if depth == 0:
                break
        if depth or k - m.start() > 6000:
            print("  a note that does not close:", norm(html[m.start():m.start() + 90]))
            continue
        out += [html[at:m.start()], "[", html[m.start() + 1:k - 1].replace("[", "⟦").replace("]", "⟧"), "]"]
        at = k
    html = "".join(out) + html[at:]
    d.s.body.clear()
    for x in list(BeautifulSoup(html, "html.parser").contents):
        d.s.body.append(x.extract())
    pairs = bracket_notes(d)
    for _, box in pairs:
        for t in list(box.find_all(string=re.compile("[⟦⟧]"))):
            t.replace_with(NavigableString(str(t).replace("⟦", "[").replace("⟧", "]")))
    return pairs


def modest_proposal(d):
    d.before(next(p for p in d.s.body.find_all("p") if len(norm(p.get_text())) > 60))
    h = d.s.new_tag("h2")
    h.string = "A Modest Proposal"
    d.s.body.insert(0, h)


def tale_of_a_tub(d):
    pairs = ref_notes(d, "a.citation")
    d.head("FOOTNOTES").extract()
    d.before(d.head("ORIGINAL ADVERTISEMENT"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t.startswith("THE HISTORY OF MARTIN—"):
            d.set(h, "The History of Martin, Continued")
            continue
        m = re.match(r"SECTION ([IVX]+)\.\s*(.*)", t)
        if m:
            d.set(h, f"Section {m[1]}" + (f". {titled(m[2])}" if m[2] else ""))
        else:
            d.set(h, titled(re.sub("— ?Continued", ", Continued", t)))
    d.notes(pairs)


def praise_of_folly(d):
    d.s.body.find("h3").extract() if d.s.body.find("h3") else None
    start = next(p for p in d.s.body.find_all("p", class_="t3") if "MORE" in p.get_text())
    d.before(start)
    h = d.s.new_tag("h2")
    h.string = "Erasmus of Rotterdam to His Friend Thomas More, Health"
    start.replace_with(h)
    p = next(p for p in d.s.body.find_all("p") if "An oration" in p.get_text() or "ORATION" in p.get_text())
    h2 = d.s.new_tag("h2")
    h2.string = "The Praise of Folly"
    p.insert_before(h2)


def one_piece(title, caps=True):
    def f(d):
        d.before(next(p for p in d.s.body.find_all("p") if len(norm(p.get_text())) > 60))
        for h in d.heads():
            h.extract()
        h = d.s.new_tag("h2")
        h.string = title
        d.s.body.insert(0, h)
        if caps:
            openings(d)
    return f


def soul_of_man(d):
    d.before(next(p for p in d.s.body.find_all("p") if len(norm(p.get_text())) > 200))
    one_piece("The Soul of Man under Socialism")(d)


def intentions(d):
    d.before(d.head("THE DECAY"))
    names = {"THE DECAY": "The Decay of Lying: An Observation", "PEN, PENCIL": "Pen, Pencil and Poison: A Study in Green",
             "THE TRUTH": "The Truth of Masks: A Note on Illusion"}
    n = 0
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t.startswith("THE CRITIC"):
            n += 1
            d.set(h, "The Critic as Artist: Part " + "I" * n)
        else:
            d.set(h, next(v for k, v in names.items() if t.startswith(k)))
    openings(d)


def timaeus(d):
    d.before(d.head("INTRODUCTION AND"))
    for h in d.heads():
        t = norm(h.get_text(" ")).rstrip(".")
        d.set(h, titled(t), "h3" if t.startswith("Section") else "h2")


def brumaire(d):
    notes = {li["id"]: li for li in d.s.select("li[id^=fn]")}
    pairs = []
    for a in d.s.find_all("a", id=re.compile("^fnref")):
        li = notes[a["href"][1:]]
        for x in li.find_all("a"):
            x.extract()
        box = d.s.new_tag("div")
        for x in list(li.contents):
            box.append(x.extract())
        pairs.append((a, box))
    d.after(d.head("ENDNOTES"))
    d.before(d.head("PUBLISHER"))
    d.set(d.head("PUBLISHER"), "Publisher’s Note to the Third Edition")
    d.set(d.head("TRANSLATOR"), "Translator’s Preface")
    d.head("THE EIGHTEENTH").extract()
    for h in d.heads()[2:]:
        d.set(h, "Chapter " + norm(h.get_text()).rstrip("."))
    d.notes(pairs)


def three_contributions(d):
    boxes, pairs = {}, []
    for a in d.s.find_all("a", string=re.compile(r"^Note \d+$")):
        p = a.find_parent("p")
        k = re.search(r"\d+", a.get_text())[0]
        a.extract()
        first = next(x for x in p.find_all(string=True) if x.strip())
        first.replace_with(NavigableString(re.sub(r"^\s*:?\s*", "", str(first))))
        idx = p.find_previous("a", id=True)
        boxes.setdefault(k, []).append(p)
    marks = [a for a in d.s.find_all("a", href=True) if re.fullmatch(r"\[\d+\]", norm(a.get_text()))]
    seen = {}
    for a in marks:
        k = norm(a.get_text())[1:-1]
        i = seen.get(k, 0)
        seen[k] = i + 1
        if i >= len(boxes.get(k, [])):
            print("  no note for", k, i)
            continue
        p = boxes[k][i]
        h = a.find_parent(HEADS)
        if h is not None:
            next(q for q in h.find_all_next("p") if len(norm(q.get_text())) > 60).append(a.extract())
        for x in p.find_all(["small", "a"]):
            x.unwrap()
        pairs.append((a, p.extract()))
    order = {id(x): i for i, x in enumerate(d.s.find_all("a"))}
    pairs.sort(key=lambda x: order[id(x[0])])
    d.after(d.head("INDEX"))
    d.before(d.head("INTRODUCTION TO"))
    for h in d.heads():
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if h.name == "h2" and re.fullmatch("I+", t):
            q = h.find_next("h2")
            d.set(h, f"{t}. {titled(q.get_text(' '))}")
            q.extract()
        else:
            t = re.sub(r"^\d\. ", "", t)
            d.set(h, titled(t) if t.isupper() else t.replace("'", "’"), h.name if h.name == "h2" else "h3")
    d.notes(pairs)


def group_psychology(d):
    for x in d.s.select("img"):
        x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    d.after(d.head("INDEX"))
    d.before(d.head("TRANSLATOR"))
    d.head("CONTENTS") and cut(d, d.head("CONTENTS"), d.head("I INTRODUCTION"))
    d.set(d.head("TRANSLATOR"), "Translator’s Note")
    for h in d.heads()[1:]:
        n, t = norm(h.get_text(" ")).split(" ", 1)
        d.set(h, f"{n}. {titled(t)}")
    d.notes(pairs)


def promised_land(d):
    for x in d.s.select("span.pn"):
        x.decompose()
    for x in d.s.select(".totoc"):
        x.decompose()
    pictures(d)
    pairs = ref_notes(d, "a.fnanchor")
    for h in d.heads():
        if norm(h.get_text()).startswith("FOOTNOTES"):
            h.extract()
    d.before(d.head("INTRODUCTION"))
    d.head("THE PROMISED LAND").extract()
    d.set(d.head("INTRODUCTION"), "Introduction")
    for h in d.heads()[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            q = h.find_next("h4")
            d.set(h, f"{t.split()[1]}. {titled(q.get_text(' '))}")
            q.extract()
        elif t.startswith("The Riverside"):
            h.extract()
        else:
            d.set(h, titled(t).replace("Acknowledgements", "Acknowledgments"), "h3" if t.startswith("KEY") else "h2")
    d.notes(pairs)


def riis(d):
    pairs = nested_notes(d)
    for t in list(d.s.body.find_all(string=re.compile(r"\[Illustration"))):
        p = t.find_parent("p")
        if p is not None and re.fullmatch(r"\s*(\[Illustration.*?\]\s*)+", p.get_text(), re.S):
            p.extract()
        else:
            print("  picture line in the text:", norm(p.get_text())[:120])
    d.before(d.head("TO THE READER"))
    d.set(d.head("TO THE READER"), "To the Reader")
    sign = d.head("J. A. R.")
    sign.name = "p"
    cut(d, d.head("CONTENTS"), d.head("LIST OF ILL").find_next(string=re.compile(r"^\s*CHAPTER I\s*$")).find_parent(HEADS))
    for h in d.heads()[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if not t.startswith("CHAPTER"):
            print("  heading:", t)
            continue
        q = h.find_next("h5")
        d.set(h, f"{t.split()[1]}. {titled(q.get_text(' ').replace('——', '—'))}")
        q.extract()
    d.notes(pairs)


def seven_lamps(d):
    pictures(d, skip=r"cover|logo")
    for h in d.s.find_all("h4"):  # Ruskin's own notes, at the end of the book
        a = h.find("a", id=re.compile("^NOTE_"))
        if a is None:
            continue
        box = d.s.new_tag("div", attrs={"class": "footnote", "id": a["id"]})
        for q in h.find_next_siblings():
            if q.name in ("h2", "h3", "h4") or "footnotes" in q.get("class", []):
                break
            box.append(q.extract())
        a["id"] = ""
        h.replace_with(box)
    pairs = ref_notes(d, "a.fnanchor")
    d.head("NOTES").extract()
    d.before(d.head("PREFACE"))
    d.head("THE SEVEN LAMPS").extract()
    for h in d.heads():
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            q = h.find_next("h3")
            d.set(h, f"{t.split()[1].rstrip('.')}. {titled(q.get_text(' '))}")
            q.extract()
        elif t.startswith("FOOTNOTES"):
            h.extract()
        elif t.startswith("Note "):
            d.set(h, t.rstrip("."), "h3")
        elif t == "NOTES":
            d.set(h, "Ruskin’s Notes")
        else:
            d.set(h, titled(t))
    d.notes(pairs)


def national_parks(d):
    pictures(d)
    pairs = ref_notes(d, "a[id^=linknoteref]")
    d.before(d.head("PREFACE"))
    d.after(d.head("INDEX"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IVX]+) (.*)", t)
        d.set(h, f"{m[1]}. {m[2]}" if m else titled(t))
    d.notes(pairs)


def religio_medici(d):
    for x in d.s.select(".transnote, img"):
        if not x.decomposed:
            x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    for t in ("FOOTNOTES", "NOTES TO LETTER", "NOTES TO HYDRIO", "NOTES TO THE RELIGIO"):
        h = d.head(t)
        d.after(h)
    d.before(d.head("TO THE READER"))
    d.set(d.head("TO THE READER"), "Religio Medici: To the Reader")
    d.set(d.head("RELIGIO MEDICI", 1), "Religio Medici: Part the First")
    d.set(d.head("PART THE SECOND"), "Religio Medici: Part the Second")
    d.set(d.head("HYDRIOTAPHIA"), "Hydriotaphia, Urn-Burial")
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            d.set(h, "Hydriotaphia: Chapter " + t.split()[1].rstrip("."))
    d.set(d.head("A LETTER"), "A Letter to a Friend, upon Occasion of the Death of His Intimate Friend")
    d.notes(pairs)


def hebrides(d):
    t = next(t for t in d.s.body.find_all(string=re.compile(r"readily\s+answered\.' &c\.\s*$")))
    t.replace_with(NavigableString(str(t).rstrip() + "]"))  # the bracket that closes this note is missing
    joined(d, "-")
    pairs = nested_notes(d)
    days = re.compile(r"(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday), \d+\w* (August|September|October|November)\.?$")
    d.before(d.head("DEDICATION"))
    d.set(d.head("DEDICATION"), "Dedication to Edmond Malone, Esq.")
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t == "THE END":
            h.extract()
        else:
            h.name = "p"
            h.attrs = {}
    first = None
    for p in d.s.body.find_all("p"):
        t = norm(p.get_text()).replace("2Oth", "20th")
        if days.match(t):
            d.set(p, t.rstrip("."), "h2")
    q = next(p for p in d.s.body.find_all("p") if norm(p.get_text()).startswith(("DR JOHNSON had", "Dr Johnson had for many", "Dr JOHNSON had")))
    h = d.s.new_tag("h2")
    h.string = "From London to Edinburgh"
    q.insert_before(h)
    d.notes(pairs)


def frontier(d):
    for x in d.s.select(".notebox, img"):
        if not x.decomposed:
            x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    for h in d.heads():
        if norm(h.get_text()).startswith("FOOTNOTES"):
            h.extract()
    d.after(d.head("INDEX"))
    cut(d, d.head("CONTENTS"), d.head("I"))
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    for h in d.heads()[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        q = h.find_next("h3")
        d.set(h, f"{t}. {norm(q.get_text(' '))}")
        q.extract()
    d.notes(pairs)


def meaning_of_truth(d):
    html = d.s.body.decode_contents()  # a note that had slipped into the text (put back from the edition of 1909, page 32)
    html, n = re.subn(r"practical\s+\[missing section\]\s+is an incomplete 'thought about' that reality,\s+that reality is its 'topic,' etc\.\s+experience", "practical experience", html)
    html, m = re.subn(r"ACONCEPTUAL FEELING, OR THOUGHT KNOWS", "A CONCEPTUAL FEELING, OR THOUGHT KNOWS[Footnote 1: Is an incomplete 'thought about' that reality, that reality is its 'topic,' etc.]", html)
    assert n == m == 1
    d.s.body.clear()
    for x in list(BeautifulSoup(html, "html.parser").contents):
        d.s.body.append(x.extract())
    d.before(d.head("PREFACE"))
    d.head("THE MEANING OF TRUTH").extract()
    d.set(d.head("PREFACE"), "Preface")
    for h in d.heads()[1:]:
        if h.parent is None or h.name != "h2":
            continue
        n = norm(h.get_text())
        q = h.find_next(["h3", "p"])
        t = norm(q.get_text(" "))
        name, _, note = t.partition("[Footnote")
        q.extract()
        if q.name == "h3":  # the note, if there is one, in a paragraph of its own under the title
            q = h.find_next(["h3", "p"])
            if norm(q.get_text()) == "I":
                q = q.find_next("p")
            if norm(q.get_text()).startswith("[Footnote") and norm(q.get_text()).endswith("]"):
                note = norm(q.get_text(" ")).partition("[Footnote")[2]
                q.extract()
        if note:
            next(p for p in h.find_all_next("p") if len(norm(p.get_text())) > 60).append(NavigableString("[Footnote" + note))
        d.set(h, f"{n}. {titled(name).replace('’relativismus’', '‘Relativismus’')}")
    for h in d.heads():
        if h.name == "h3":
            t = norm(h.get_text(" ")).replace("MINUNDERSTANDING", "MISUNDERSTANDING")
            d.set(h, t if re.fullmatch("[IVX]+", t) else titled(t), "h3")
    pairs = nested_notes(d)
    openings(d)
    d.notes(pairs)


def fabre_chapters(d):
    for p in d.s.body.find_all("p"):
        t = norm(p.get_text())
        if t.startswith("[Recorder"):
            p.extract()
        elif "salvum fac regern" in t:
            for x in p.find_all(string=re.compile("regern")):
                x.replace_with(NavigableString(str(x).replace("regern", "regem")))
    d.before(d.head("TRANSLATOR"))
    d.set(d.head("TRANSLATOR"), "Translator’s Note")
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t == "Contents":
            cut(d, h, next(x for x in h.find_all_next("h2")))
            continue
        m = re.match(r"CHAPTER (\w+)\. (.*)", t)
        d.set(h, f"{m[1]}. {titled(m[2])}")


def upanishads(d):
    joined(d, "-")
    rx = {"Introduction": "Introduction", "Isa-Upanishad": None, "Katha-Upanishad": None}
    start = [p for p in d.s.body.find_all("p") if norm(p.get_text()) == "Introduction"][-1]
    d.before(start)
    d.set(start, "Introduction")
    seen = {}
    book = ""
    start.name = "p"
    for x in d.s.body.find_all(["p", *[f"h{i}" for i in range(1, 7)]]):
        t = norm(x.get_text(" "))
        if re.fullmatch(r"(Isa|Katha|Kena|KENA)-U(panishad|PANISHAD)", t):
            name = t.title().replace("-Upanishad", " Upanishad")
            if name in seen:
                x.extract()
            else:
                seen[name] = 1
                book = name
                d.set(x, name)
        elif re.fullmatch(r"Part (First|Second|Third|Fourth|Fifth|Sixth|fourth)", t):
            d.set(x, f"{book}: {t.title()}")
        elif HEADS.match(x.name):
            if re.fullmatch("[IVX]+", t):
                d.set(x, t, "h3")
            else:
                x.name = "p"
                x.attrs = {}
    d.set(start, "Introduction")


def past_and_present(d):
    for h in d.heads():
        if h.name == "h2" and norm(h.get_text()) == "SUMMARY AND INDEX.":
            last = h
    pairs = ref_notes(d, "a.fnanchor")
    d.after(last)
    d.before(d.head("BOOK I."))
    book = ""
    for h in d.heads():
        if h.parent is None:
            continue
        t = norm(h.get_text(" ")).rstrip(".")
        if t.startswith("BOOK"):
            sub = h.find_next("p")
            book = t.split()[1]
            bt = titled(sub.get_text(" "))
            print("  book", book, bt)
            sub.extract()
            h.extract()
        else:
            sub = h.find_next("p")
            name = titled(sub.get_text(" "))
            sub.extract()
            d.set(h, f"Book {book}, {t.split()[1]}. {name}")
    d.notes(pairs)


def novum_organum(d):
    for x in d.s.select(".transnote, img"):
        if not x.decomposed:
            x.decompose()
    for x in d.s.select("div.label-left"):
        box = d.s.new_tag("div", attrs={"class": "footnote"})
        more = []
        for q in x.find_next_siblings():
            if "footnote" in q.get("class", []) or HEADS.match(q.name):
                break
            more.append(q)
        x.insert_before(box)
        for q in [x] + more:
            box.append(q.extract())
    pairs = ref_notes(d, "a.fnanchor")
    for h in d.heads():
        if norm(h.get_text()).startswith("FOOTNOTE"):
            h.extract()
    cut(d, d.head("CONTENTS"), d.head("APHORISMS—BOOK I "))
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    d.set(d.head("APHORISMS—BOOK I "), "Aphorisms, Book I: On the Interpretation of Nature and the Empire of Man")
    d.set(d.head("APHORISMS—BOOK II"), "Aphorisms, Book II: On the Interpretation of Nature, or the Reign of Man")
    d.notes(pairs)


def prolegomena(d):
    star_rows(d)
    pairs = ref_notes(d, "a[href^='#ftn']")
    d.before(d.head("PUBLISHERS"))
    for h in d.heads():
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        q = h.find_next(HEADS)
        if h.name == "h1" and q is not None and q.name == "h2" and not t.startswith("PROLEGOMENA"):
            d.set(h, f"{titled(t)}: {titled(q.get_text(' '))}")
            q.extract()
        elif t == "PROLEGOMENA.":  # a half title
            h.extract()
        else:
            d.set(h, titled(t))
    d.notes(pairs)


def world_as_will(d):
    for x in d.s.select(".tei-pb"):
        x.decompose()
    for im in d.s.select("img"):
        im.decompose()
    notes = {a["id"]: a.find_parent("dt").find_next_sibling("dd") for a in d.s.select("dt a[id^=note_]")}
    pairs = []
    for a in d.s.select("a[id^=noteref_]"):
        dd = notes[a["href"][1:]]
        box = d.s.new_tag("div")
        for x in list(dd.contents):
            box.append(x.extract())
        for x in box.find_all("a"):
            x.unwrap()
        if not box.find("p"):
            q = d.s.new_tag("p")
            for x in list(box.contents):
                q.append(x.extract())
            box.append(q)
        pairs.append((a, box))
    d.after(d.head("Footnotes"))
    d.before(d.head("Translators"))
    d.set(d.head("Translators"), "Translators’ Preface")
    for h in d.heads()[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" ")).rstrip(".")
        if re.match(r"(First|Second|Third|Fourth) Book", t):
            d.set(h, t.replace(". The", ": The").replace("As", "as"))
            q = h.find_next("h2")
            sub = d.s.new_tag("h3")
            sub.string = norm(q.get_text(" ")).rstrip(".").replace("Aspect. ", "Aspect: ").replace(" Of ", " of ").replace(" The ", " the ").replace(" To ", " to ").replace(": the", ": The").replace(" And ", " and ")
            q.replace_with(sub)
        elif t.startswith("Preface"):
            d.set(h, t.replace(" To The ", " to the "))
    book = ""
    for x in list(d.s.body.find_all(["h1", "h2", "p"])):  # a chapter for each of Schopenhauer's numbered sections
        t = norm(x.get_text(" "))
        if x.name == "h2" and "Book" in t:
            book = t
        m = re.match(r"§ ?(\d+)\.", t) or re.match(r"We know that multiplicity in general()", t)
        if book and m and x.name == "p":
            n = int(m[1] or 25)  # the number of § 25 is missing from the source
            prev = [y for y in x.find_all_previous(HEADS)][:2]
            if any(book == norm(y.get_text()) for y in prev):
                next(y for y in prev if norm(y.get_text()) == book).string = f"{book}, § {n}"
            else:
                h = d.s.new_tag("h2")
                h.string = f"{book.split(':')[0]}, § {n}"
                x.insert_before(h)
    d.notes(pairs)


def kokoro(d):
    pairs = under_notes(d, r"\((\d)\) (.*)", lambda n: rf"(?<=\S) ?\({n}\)")
    for a, _ in pairs:
        h = a.find_parent(HEADS)
        if h is not None:
            next(q for q in h.find_all_next("p") if len(norm(q.get_text())) > 60).append(a.extract())
    openings(d)
    for p in d.s.body.find_all(["h5", "h4", "h3"]):
        if norm(p.get_text()) == "SHIRAKAMI GENJIRO":  # the headline of a newspaper story
            p.name, p.attrs = "p", {}
    lead = next(p for p in d.s.body.find_all("p") if norm(p.get_text()).lower().startswith("the papers composing"))
    front = []
    for x in [lead] + lead.find_next_siblings():
        if HEADS.match(x.name):
            break
        front.append(x)
    for x in front:
        x.extract()
    first = d.head("AT A RAILWAY STATION")
    names = {}
    for h in d.heads():
        t = norm(h.get_text(" "))
        if not re.fullmatch(r"[IVX]+\.?", t):
            names[id(h)] = t
    d.before(first)
    chap, subs = 0, False
    apx = False
    for h in d.heads():
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if re.fullmatch(r"[IVX]+\.?", t):
            q = h.find_next(HEADS)
            between = norm("".join(str(x) for x in h.next_elements if isinstance(x, NavigableString) and q is not None and h not in x.parents and q in x.find_all_next(HEADS)))[:5]
            if q is not None and id(q) in names and not between:
                h.extract()  # the essay's own number, in front of its title
            else:
                d.set(h, t.rstrip("."), "h3")
        elif t == "APPENDIX":
            apx = True
            q = h.find_next(HEADS)
            d.set(h, "Appendix: Three Popular Ballads")
            q.extract()
        else:
            t = titled(t.replace("GLIMPSE OP", "GLIMPSE OF"))
            m = re.match(r"([IVX]+)\. (.*)", t)
            d.set(h, t, "h3" if m or t.startswith("Note") else "h2")
    h = d.s.new_tag("h2")
    h.string = "Preface"
    for x in reversed([h] + front):
        d.s.body.insert(0, x)
    d.notes(pairs)


TIDY = """the-critique-of-judgement the-sense-of-beauty unspoken-sermons pushing-to-the-front curious-myths-of-the-middle-ages delusion-and-dream the-case-of-wagner dreams nature a-vindication-of-the-rights-of-men the-origin-of-the-family on-the-principles-of-political-economy god-and-the-state counsels-and-maxims beyond-the-pleasure-principle the-mind-of-primitive-man the-dance-of-life mans-place-in-nature the-note-books-of-samuel-butler the-theory-of-psychoanalysis argonauts-of-the-western-pacific mont-saint-michel-and-chartres how-we-think the-will-to-believe the-wisdom-of-life groundwork-of-the-metaphysics-of-morals emile the-new-atlantis grace-abounding apologia-pro-vita-sua cape-cod the-maine-woods travels-in-alaska the-story-of-my-boyhood-and-youth the-shame-of-the-cities behind-the-scenes indian-boyhood the-soul-of-the-indian the-life-of-the-spider the-life-of-the-bee the-expression-of-the-emotions the-influence-of-sea-power-upon-history a-diary-from-dixie recollections-and-letters-of-general-robert-e-lee voltaires-philosophical-dictionary
a-modest-proposal a-tale-of-a-tub the-praise-of-folly walking stickeen intentions the-soul-of-man-under-socialism timaeus the-eighteenth-brumaire-of-louis-bonaparte three-contributions-to-the-theory-of-sex group-psychology-and-the-analysis-of-the-ego the-promised-land the-making-of-an-american the-seven-lamps-of-architecture our-national-parks religio-medici the-journal-of-a-tour-to-the-hebrides the-frontier-in-american-history the-meaning-of-truth the-mason-bees the-life-of-the-fly the-upanishads past-and-present novum-organum prolegomena-to-any-future-metaphysics the-world-as-will-and-idea kokoro the-mountains-of-california the-yosemite a-thousand-mile-walk-to-the-gulf discourse-on-the-origin-of-inequality protagoras phaedrus meno gorgias theaetetus a-journey-to-the-western-islands-of-scotland the-civilization-of-the-renaissance-in-italy anarchism-and-other-essays ancient-law the-idea-of-a-university history-of-florence the-analysis-of-mind mysticism-and-logic the-history-of-herodotus what-i-saw-in-america prison-memoirs-of-an-anarchist the-gospel-of-buddha the-journal-of-john-woolman the-dawn-of-day socialism-utopian-and-scientific the-principles-of-human-knowledge three-dialogues-between-hylas-and-philonous the-battle-of-the-books germany-and-agricola""".split()


def dt_notes(d):
    """The notes of a TEI file, "<dt>1.</dt><dd>...</dd>", as boxes that ref_notes() knows."""
    for dt in d.s.select("dt.tei-notelabel"):
        dd = dt.find_next_sibling("dd")
        box = d.s.new_tag("div", attrs={"class": "footnote", "id": dt.find("a", id=True)["id"]})
        for x in list(dd.contents):
            box.append(x.extract())
        dt.insert_before(box)
        dt.extract()
        dd.extract()
    return ref_notes(d, "a[id^=noteref_]")


def return_notes(d):
    """Notes that begin "12 (return) [ ... ]": the link says where the marker is."""
    pairs = []
    for p in d.s.select("p.foot"):
        back = p.find("a", string=re.compile("^return$"))
        if back is None:
            continue
        to = p.find_previous("a", id=re.compile(r"^link\w*note-\d+$"))["id"]
        mark = d.s.find("a", id=back["href"][1:]) if back.get("href") else d.s.find("a", href="#" + to)
        ps = [p]
        for q in p.find_next_siblings():
            if re.match("h[1-6]", q.name) or q.find("a", string=re.compile("^return$")) or q.find("a", id=re.compile("^link")):
                break
            if norm(q.get_text()):
                ps.append(q)
        if mark is None:
            print("  no marker for", to, norm(p.get_text())[:60])
            for q in ps:
                q.extract()
            continue
        box = d.s.new_tag("div")
        for q in ps:
            q.extract()
            q.name, q.attrs = "p", {}
            box.append(q)
        for x in p.find_all(["a", "br"]):
            x.unwrap() if x is not back and x.name == "a" else x.extract()
        d.s.smooth()
        p.smooth()
        first = next(t for t in p.find_all(string=True) if t.strip())
        first.replace_with(NavigableString(re.sub(r"^\s*\d+\s*\(\s*\)?\s*", "", str(first))))
        p.smooth()
        first = next(t for t in p.find_all(string=True) if t.strip())
        first.replace_with(NavigableString(re.sub(r"^\s*\)?\s*\[\s*", "", str(first))))
        last = [t for t in box.find_all(string=True) if t.strip()][-1]
        last.replace_with(NavigableString(re.sub(r"\s*\]\s*$", "", str(last))))
        h = mark.find_parent(HEADS)
        if h is not None:
            next(q for q in h.find_all_next("p") if norm(q.get_text())).append(mark.extract())
        pairs.append((mark, box))
    order = {id(x): i for i, x in enumerate(d.s.find_all("a"))}
    return sorted(pairs, key=lambda x: order[id(x[0])])


def drop_heads(d, *names):
    for h in d.heads():
        if norm(h.get_text(" ")).rstrip(":").upper() in names:
            h.extract()


def mountains_of_california(d):
    pictures(d)
    pairs = ref_notes(d, "a[id^=linknoteref]")
    d.before(d.head("CHAPTER I THE SIERRA"))
    d.after(d.head("INDEX")) if any(norm(h.get_text()) == "INDEX" for h in d.heads()) else None
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IVX]+) (.*)", t)
        name, _, latin = (m[2] if m else t).partition(" (")
        name = titled(name.replace("PINUS", "Pinus")) + (f" ({latin.strip(' )')})" if latin else "")
        d.set(h, f"{m[1]}. {name}" if m else name, "h2" if m else "h3")
    d.notes(pairs)


def yosemite(d):
    d.s.select("div.fig")[0].extract()
    pairs = bracket_notes(d)
    cut(d, d.head("Contents"), d.head("Chapter 1 "))
    d.before(d.head("Acknowledgment"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"(Chapter|Appendix) (\w+) (.*)", t)
        name = titled((m[3] if m else t).upper())
        d.set(h, (f"Appendix {m[2]}. {name}" if m[1] == "Appendix" else f"{m[2]}. {name}") if m else name, "h2" if m or t == "Acknowledgment" else "h3")
    d.notes(pairs)


def thousand_mile_walk(d):
    pictures(d)
    for p in d.s.select("p.center"):  # the caption under the last picture
        if "From a sketch by" in p.get_text() or "sketch in the original journal" in p.get_text():
            p.extract()
    pairs = ref_notes(d, "a[id^=linknoteref]")
    d.before(d.head("Introduction"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t == "The End":
            h.extract()
            continue
        m = re.match(r"Chapter ([IVX]+)\. (.*)", t)
        d.set(h, re.sub(r"\s*\[?\d*\]?$", "", f"{m[1]}. {m[2]}") if m else t)
    d.notes(pairs)


def inequality(d):
    for p in d.s.body.find_all("p"):
        if norm(p.get_text()).startswith("[Transcriber"):
            p.extract()
    d.before(d.head("INTRODUCTORY NOTE"))
    names = {"INTRODUCTORY": "Introductory Note", "QUESTION": "The Question Proposed by the Academy of Dijon",
             "A DISCOURSE": "A Discourse upon the Origin and the Foundation of the Inequality among Mankind", "DISCOURSE": "First Part", "SECOND": "Second Part"}
    for h in d.heads():
        d.set(h, next(v for k, v in names.items() if norm(h.get_text(" ")).startswith(k)))


def dialogue(title):
    def f(d):
        d.before(d.head("INTRODUCTION"))
        for h in d.heads():
            t = norm(h.get_text(" ")).rstrip(".")
            if t in ("By Plato", "Translated by Benjamin Jowett"):
                h.extract()
            elif t.upper() == title.upper():
                d.set(h, title)
            else:
                d.set(h, titled(t).replace("the Ideas of Plato", "the Ideas of Plato"))
    return f


def western_islands(d):
    d.before(d.head("INCH KEITH"))
    for h in d.heads():
        d.set(h, titled(h.get_text(" ")).replace("Sky. Armidel", "Sky, Armidel").replace("Fores. Calder", "Fores, Calder").replace("Calder. Fort", "Calder, Fort"))


def burckhardt(d):
    for x in d.s.select("img"):
        x.decompose()
    for t in list(d.s.body.find_all(string=re.compile(r"^\s*\{\d+\}\s*$"))):
        t.extract()
    pairs = ref_notes(d, "a.fnanchor")
    d.after(d.head("INDEX"))
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    cut(d, d.head("CONTENTS"), d.head("PART I."))
    part = ""
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        m = re.match(r"PART ([IVX]+)\.", t)
        if m:
            part = m[1]
            name = titled(t[m.end():])
            h.extract()
            continue
        m = re.match(r"CHAPTER ([IVX]+)\.\s*(.*)", t)
        new = (f"Part {part}, {name}: " if m[1] == "I" else f"Part {part}: ") + f"{m[1]}. {titled(m[2])}"
        d.set(h, new)
    d.notes(pairs)


def goldman(d):
    marks = []
    pairs = []
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t in ("ANARCHY.", "VAILLANT!"):
            h.name, h.attrs = "p", {}
    for p in list(d.s.select("p.footnote")):
        m = re.match(r"\[(\d+)\]", norm(p.get_text(" ")))
        if m is None:
            print("  not a note:", norm(p.get_text())[:80])
            continue
        rx = re.compile(rf"\[{m[1]}\]")
        hit = next(x for x in p.find_all_previous(string=rx) if not x.find_parent(class_="footnote"))
        k = list(rx.finditer(str(hit)))[-1]
        a = d.s.new_tag("a")
        hit.replace_with(NavigableString(str(hit)[:k.start()].rstrip()), a, NavigableString(str(hit)[k.end():]))
        first = next(x for x in p.find_all(string=True) if x.strip())
        first.replace_with(NavigableString(re.sub(r"^\s*\[\d+\]\s*", "", str(first))))
        pairs.append((a, p))
    order = {id(x): i for i, x in enumerate(d.s.find_all("a"))}
    pairs.sort(key=lambda x: order[id(x[0])])
    bio = d.head("EMMA GOLDMAN", 1)
    d.before(bio)
    d.set(bio, "Emma Goldman: A Biographic Sketch by Hippolyte Havel")
    for h in d.heads()[1:]:
        d.set(h, titled(h.get_text(" ")))
    d.notes(pairs)


def ancient_law(d):
    pairs = ref_notes(d, "a.fnanchor")
    d.after(d.head("INDEX"))
    intro = d.head("INTRODUCTION", 1)
    d.before(intro)
    d.set(intro, "Introduction by J. H. Morgan")
    d.set(d.head("PREFACE"), "Preface")
    d.set(d.head("BIBLIOGRAPHY"), "Bibliography")
    cut(d, d.head("CONTENTS"), d.head("CHAPTER I"))
    drop_heads(d, "FOOTNOTES", "FOOTNOTE")
    for h in d.heads()[3:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        q = h.find_next("h4")
        d.set(h, f"{t.split()[1]}. {titled(q.get_text(' ').upper())}")
        q.extract()
    d.notes(pairs)


def newman(d):
    pairs = dt_notes(d)
    for x in d.s.select(".tei-pb"):
        if not x.decomposed:
            x.decompose()
    d.after(d.head("Footnotes")) if any(norm(h.get_text()) == "Footnotes" for h in d.heads()) else None
    d.after(d.head("Index."))
    d.before(d.head("Preface."))
    d.set(d.head("Preface."), "Preface")
    d.head("University Teaching.").extract()
    d.head("University Subjects,").extract()
    for h in d.heads()[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" ")).rstrip(".")
        m = re.match(r"(Discourse|Lecture) ([IVX]+)$", t)
        if m:
            q = h.find_next("h2")
            d.set(h, f"{m[1]} {m[2]}. {titled(q.get_text(' ')).replace(' to the Evening', ' to the Evening')}")
            q.extract()
        elif t == "Introductory Letter":
            d.set(h, "University Subjects: Introductory Letter")
        elif t.startswith("Note on"):
            d.set(h, "A Note on Lecture VIII")
        elif h.name == "h2":
            d.set(h, titled(t))
        else:
            d.set(h, t if re.fullmatch(r"\d+", t) else titled(t), "h3")
    d.notes(pairs)


def florence(d):
    for x in d.s.select("pre"):
        if "PREPARER" in x.get_text():
            x.extract()
    pairs = under_notes(d, r"\[(\*)\] (.*)", lambda n: r"\[\*\]")
    d.before(d.head("INTRODUCTION"))
    d.set(d.head("INTRODUCTION"), "Introduction")
    d.head("THE FLORENTINE HISTORY").extract()
    book = ""
    for _, box in pairs:
        for t in list(box.find_all(string=re.compile(r"^\s*\[\*\]\s*"))):
            t.replace_with(NavigableString(re.sub(r"^\s*\[\*\]\s*", "", str(t))))
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t.startswith("BOOK"):
            book = t.split()[1]
            h.extract()
        else:
            d.set(h, f"Book {book}, Chapter {t.split()[1]}")
    d.notes(pairs)


def analysis_of_mind(d):
    pairs = under_notes(d, r"(\*+) ?(.*)", lambda n: r"(?<=[^\s*])\s*" + re.escape(n) + r"(?!\*)")
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    cut(d, d.head("Contents"), d.head("LECTURE I."))
    for h in d.heads()[1:]:
        m = re.match(r"LECTURE ([IVX]+)\. (.*)", norm(h.get_text(" ")))
        d.set(h, f"Lecture {m[1]}. {titled(m[2])}")
    d.notes(pairs)


def mysticism_and_logic(d):
    for x in d.s.select("img"):
        x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    d.after(d.head("INDEX"))
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    cut(d, d.head("CONTENTS"), d.head("I ToC"))
    drop_heads(d, "FOOTNOTES", "FOOTNOTE")
    for h in d.heads()[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if h.name == "h3":
            q = h.find_next("h4")
            d.set(h, f"{t.split()[0]}. {titled(q.get_text(' '))}")
            q.extract()
        else:
            d.set(h, t if re.fullmatch("[IVX]+", t) else titled(t), "h3")
    d.notes(pairs)


def herodotus(d):
    e = Doc(d.path.parent / "pg2456.html")
    pairs = []
    for x in (d, e):
        for q in x.s.select("div.mynote"):
            q.extract()
        a = return_notes(x)
        x.before(x.head("PREFACE") if x is d else x.head("BOOK V."))
        pairs += a
    for x in list(e.s.body.contents):
        d.s.body.append(x.extract())
    d.set(d.head("PREFACE"), "Translator’s Preface")
    d.head("THE HISTORY OF HERODOTUS").extract()
    n = 0
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t.startswith("NOTES TO"):
            h.extract()
            continue
        m = re.match(r"BOOK ([IVX]+)\. .* CALLED (\w+)", t)
        d.set(h, f"Book {m[1]}. {m[2].title()}")
    for t in list(d.s.body.find_all(string=re.compile("[{}]"))):  # Greek words, put in our letters
        t.replace_with(NavigableString(re.sub(r"[{}]", "", str(t))))
    d.notes(pairs)


def chesterton_america(d):
    for x in d.s.select("img"):
        x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    d.before(d.head("What is America"))
    drop_heads(d, "FOOTNOTES", "FOOTNOTE")
    for h in d.heads():
        d.set(h, norm(h.get_text(" ")).replace("What is ", "What Is ").replace("Is the", "Is the"))
    d.notes(pairs)


def berkman(d):
    pictures(d, skip=r"cover|univsymbol|frontis")
    pairs = ref_notes(d, "a.fnanchor")
    d.head("FOOTNOTES").extract()
    cut(d, d.head("CONTENTS"), d.head("PART I"))
    d.before(d.head("AS INTRODUCTORY"))
    d.set(d.head("AS INTRODUCTORY"), "As Introductory")
    part = ""
    for h in d.heads()[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if re.match(r"PART [IV]+$", t):
            q = h.find_next(HEADS)
            part = f"Part {t.split()[1]}, {titled(q.get_text(' '))}: "
            q.extract()
            h.extract()
        elif t.startswith("CHAPTER"):
            q = h.find_next(HEADS)
            d.set(h, f"{part}{t.split()[1]}. {titled(q.get_text(' '))}")
            q.extract()
            part = ""
        elif t == "THE RESURRECTION":
            d.set(h, "Part IV. The Resurrection")
        else:
            d.set(h, t if re.fullmatch("[IVX]+", t) else titled(t), "h3")
    d.notes(pairs)


BUDDHA = {"013": ("The Birth of the Bodhisatta", "At Lumbinī there is"), "014": ("Asita, the Hermit, Sees the Child", "Now there was at that time in a grove near Lumbinī"),
          "015": ("The Prince Sees Old Age", None), "016": ("Siddhattha Leaves His Wife and Child", None), "018": ("The Enlightenment under the Bodhi-Tree", "When Māra saw this, he fled"),
          "023": ("The Sermon to the Five Bhikkhus", "Now the Blessed One set the wheel"), "024": ("The Buddha among His Disciples", None), "025": ("Yasodharā at the Feet of the Blessed One", "Yasodharā sat in her room"), "029": ("Pakati at the Well", "Ānanda, the favorite disciple"),
          "031": ("The Marriage-Feast in Jambūnada", None), "033": ("Crossing the Stream", "And Sāriputta replied: \"I lived in ignorance"),
          "034": ("Ambapālī Entertains the Blessed One", None), "035": ("The Blessed One Teaches Ānanda and the Brethren", None)}


def gospel_of_buddha(d):
    for x in d.s.select("span.linenum"):
        x.decompose()
    for a in list(d.s.find_all("a", string=re.compile("(?i)table of contents"))):
        (a.find_parent("p") or a).extract()
    for t in d.s.body.find_all(string=re.compile("^Now the re was")):  # a word split in the file
        t.replace_with(NavigableString(str(t).replace("the re was", "there was", 1)))
    for t in d.s.body.find_all(string=re.compile(r"deportment,\[1\]")):  # a mark whose note the printed book does not have
        t.replace_with(NavigableString(str(t).replace("[1]", "")))
    pictures(d, skip=r"cover|-d[12]")
    rows = []
    for r in PICTURES[id(d)]:  # the drawings have no captions: a plain one for each scene, at the passage it shows
        k = next((k for k in BUDDHA if r["file"].startswith("img_" + k)), None)
        if k:
            caption, start = BUDDHA[k]
            p = next((p for p in d.s.body.find_all("p") if norm(p.get_text()).startswith(start)), None) if start else r["near"]
            if p is None:
                print("  passage not found:", start)
            rows.append({**r, "caption": caption, "near": p or r["near"]})
    PICTURES[id(d)] = rows
    toc = [p for p in d.s.body.find_all(["p", "div", "table"]) if norm(p.get_text()).startswith("TABLE OF CONTENTS")]
    for x in toc:
        x.extract()
    d.after(d.head("TABLE OF REFERENCE"))
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    d.set(d.head("PRONUNCIATION"), "Pronunciation")
    part = ""
    for h in d.heads()[2:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if re.fullmatch(r"[IVXLC]+\.", t):
            q = h.find_next(HEADS)
            d.set(h, f"{part}{t} {titled(q.get_text(' '))}")
            q.extract()
            part = ""
        else:
            part = titled(t) + ": "
            h.extract()


def woolman(d):
    for x in d.s.select("img"):
        x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    drop_heads(d, "FOOTNOTES", "FOOTNOTE")
    d.before(d.head("INTRODUCTION"))
    cut(d, d.head("BIBLIOGRAPHY"), d.head("ADVERTISEMENT"))
    d.set(d.head("INTRODUCTION"), "Introduction by Vida D. Scudder")
    d.set(d.head("ADVERTISEMENT"), "Advertisement to the Reader")
    d.set(d.head("THE TESTIMONY OF"), "The Testimony of Friends in Yorkshire")
    d.set(d.head("A TESTIMONY"), "A Testimony of the Monthly-Meeting of Friends")
    a = d.head("A JOURNAL OF THE LIFE, GOSPEL")
    cut(d, a, d.head("CHAPTER I"))
    where, name = "The Journal", ""
    for h in d.heads()[4:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            d.set(h, f"{where}: Chapter {t.split()[1]}")
        elif t.startswith("THE LAST EPISTLE") or t.startswith("By JOHN") or t.endswith("&c."):
            h.extract()
        elif t.startswith("CONSIDERATIONS ON THE TRUE"):
            where = "On the True Harmony of Mankind"
            h.extract()
        elif t.startswith("REMARKS"):
            where = "Remarks on Sundry Subjects"
            h.extract()
        elif t == "THE INTRODUCTION":
            d.set(h, f"{where}: Introduction" if where != "The Journal" else "Last Epistle: Introduction")
        elif t.startswith("SOME EXPRESSIONS"):
            d.set(h, "Some Expressions of John Woolman in His Last Illness")
        elif t.startswith("AN EPISTLE"):
            d.set(h, "An Epistle to the Quarterly and Monthly Meetings of Friends")
        else:
            d.set(h, titled(t))
    d.notes(pairs)


def dawn_of_day(d):
    pairs = dt_notes(d)
    for x in d.s.select(".tei-pb"):
        if not x.decomposed:
            x.decompose()
    d.after(d.head("Footnotes")) if any(norm(h.get_text()) == "Footnotes" for h in d.heads()) else None
    d.before(d.head("Introduction."))
    for h in d.heads():
        t = norm(h.get_text(" ")).rstrip(".")
        if h.name == "h1":
            d.set(h, {"Introduction": "Introduction by J. M. Kennedy", "Author's Preface": "Author’s Preface"}.get(t, t))
        else:
            d.set(h, t, "h3")
    d.notes(pairs)


def engels(d):
    for x in d.s.select("img"):
        x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    drop_heads(d, "FOOTNOTES", "FOOTNOTE")
    d.before(d.head("PUBLISHER"))
    d.set(d.head("PUBLISHER"), "Publisher’s Note")
    d.set(d.head("INTRODUCTION"), "Introduction")
    d.head("SOCIALISM").extract()
    d.head("UTOPIAN AND").extract()
    for h in d.heads()[2:]:
        d.set(h, "Chapter " + norm(h.get_text()))
    for p in d.s.body.find_all(["p", "h4", "div"]):
        if p.parent is not None and norm(p.get_text()).startswith("Typographical errors"):
            for q in list(p.find_all_next("p")):
                q.extract()
            p.extract()
    d.notes(pairs)


def berkeley_principles(d):
    pairs = []
    for p in d.s.body.find_all("p"):  # four notes that stand in the text itself
        if "footnote" in p.get("class", []):
            continue
        for x in list(p.find_all(string=re.compile(r"\[Note:"))):
            m = re.search(r"\s*\[Note:\s*([^\]]*)\]", str(x))
            a, q = d.s.new_tag("a"), d.s.new_tag("p")
            q.string = m[1]
            x.replace_with(NavigableString(str(x)[:m.start()]), a, NavigableString(str(x)[m.end():]))
            pairs.append((a, q))
    for p in list(d.s.select("p.footnote")):
        t = norm(p.get_text(" "))
        m = re.match(r"\[Note( \d+)?[:.]?", t)
        if not m:
            print("  not a note:", t[:80])
            continue
        rx = re.compile(r"\[Note" + (r"[. ]+" + m[1].strip() if m[1] else "") + r"\.?\]")
        hit = next((x for x in p.find_all_previous(string=rx, limit=1) if not x.find_parent(class_="footnote")), None)
        a = d.s.new_tag("a")
        if hit is None:
            print("  no marker:", t[:70])
            next(q for q in p.find_all_previous("p") if "footnote" not in q.get("class", [])).append(a)
        else:
            k = list(rx.finditer(str(hit)))[-1]
            hit.replace_with(NavigableString(str(hit)[:k.start()].rstrip()), a, NavigableString(str(hit)[k.end():]))
        first = next(x for x in p.find_all(string=True) if x.strip())
        first.replace_with(NavigableString(re.sub(r"^\s*\[Note( \d+)?[:.]?\s*", "", str(first))))
        last = [x for x in p.find_all(string=True) if x.strip()][-1]
        last.replace_with(NavigableString(re.sub(r"\]\s*$", "", str(last))))
        pairs.append((a, p))
    order = {id(x): i for i, x in enumerate(d.s.find_all("a"))}
    pairs.sort(key=lambda x: order[id(x[0])])
    cut(d, d.head("CONTENTS"), d.head("PREFACE", 1))
    d.before(d.head("DEDICATION"))
    q = d.head("To the Right")
    q.name, q.attrs = "p", {}
    for h, t in zip(d.heads(), ("Dedication", "Preface", "Introduction", "Of the Principles of Human Knowledge"), strict=True):
        d.set(h, t)
    d.notes(pairs)


def berkeley_dialogues(d):
    d.before(d.head("THE FIRST DIALOGUE", 1))
    for h in d.heads():
        d.set(h, titled(h.get_text(" ")))


def battle_of_the_books(d):
    pairs = ref_notes(d, "a.citation")
    d.head("FOOTNOTES").extract()
    d.before(d.head("INTRODUCTION"))
    names = {"INTRODUCTION": "Introduction by Henry Morley", "A FULL": "The Battle of the Books", "THE ACCOMPLISHMENT": "The Accomplishment of the First of Mr. Bickerstaff’s Predictions",
             "THE FIRST HE": "The First Prayer for Stella", "THE SECOND PRAYER": "The Second Prayer for Stella", "AN ARGUMENT": "An Argument against Abolishing Christianity in England",
             "TO STELLA": "To Stella, Visiting Me in My Sickness", "THE BOOKSELLER": "The Bookseller to the Reader"}
    for h in d.heads():
        t = norm(h.get_text(" "))
        d.set(h, next((v for k, v in names.items() if t.startswith(k)), None) or titled(t))
    d.notes(pairs)


def germany_and_agricola(d):
    pairs = return_notes(d)
    d.after(d.head("FOOTNOTES"))
    d.before(d.head("A TREATISE"))
    for h, t in zip(d.heads(), ("Germany", "The Life of Agricola"), strict=True):
        d.set(h, t)
    for a, box in pairs:
        if a.find_parent("body") is None:
            print("  a marker outside the text:", norm(a.get_text()), norm(box.get_text())[:80])
    d.notes([x for x in pairs if x[0].find_parent("body") is not None])


def numbered(d, start, title=lambda n, t: f"{n}. {titled(t)}", rx=r"(?:CHAPTER|Chapter) ([IVXL]+)\W*(.*)"):
    """Chapters whose headings hold a number and a name, from `start` on."""
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(rx, t)
        if m:
            d.set(h, title(m[1], m[2]) if m[2] else m[1])


def bare(pairs):
    """Notes without the number that a link left in front of them, "[1] " or "{1} "."""
    for _, box in pairs:
        box.smooth()
        x = next(x for x in box.find_all(string=True) if x.strip())
        x.replace_with(NavigableString(re.sub(r"^\s*(\[\d+\]|\{\d+\})\s*", "", str(x))))
    return pairs


def put_front(d, first, title, els):
    """A page from the title leaves (an epigraph, a dedication), put back in front of `first`."""
    h = d.s.new_tag("h2")
    h.string = title
    first.insert_before(h)
    for x in els:
        x.name = x.name if x.name == "blockquote" else "p"
        x.attrs = {}
        first.insert_before(x)


def biographia(d):
    pairs = return_notes(d)
    front = [x.extract() for x in d.s.find_all("p") if re.match(r"So wenig er auch|TRANSLATION\. Little call", norm(x.get_text()))]
    d.before(d.head("CHAPTER I"))
    d.head("FOOTNOTES").extract()
    for h in d.heads():
        t = norm(h.get_text(" "))
        d.set(h, t.replace("CHAPTER ", "Chapter ") if t.startswith("CHAPTER") else titled(t))
    put_front(d, next(iter(d.heads())), "Epigraph", front)
    d.notes(pairs)


def charlotte_bronte(d):
    e = Doc(d.path.parent / "pg1700.html")
    pairs = ref_notes(d, "a[href^='#footnote']")
    d.head("FOOTNOTES").extract()
    d.before(d.head("CHAPTER I"))
    pairs += under_notes(e, r"\[(\*)\] (.*)", lambda n: r"(?<=\w)\[\*\]")
    for _, box in pairs[-1:]:
        for x in list(box.find_all(string=re.compile(r"^\s*\[\*\]\s*"))):
            x.replace_with(NavigableString(re.sub(r"^\s*\[\*\]\s*", "", str(x))))
    e.before(e.head("CHAPTER I.", 1))
    for vol, x in ((1, d), (2, e)):
        for h in x.heads():
            t = norm(h.get_text(" ")).rstrip(".")
            m = re.match(r"CHAPTER ([IVX]+)$", t)
            if m or vol == 1:
                x.set(h, f"Volume {vol}, Chapter {m[1]}" if m else titled(t), "h2" if m else "h3")
            else:  # the signature of a letter
                h.name, h.attrs = "p", {}
    for x in list(e.s.body.contents):
        d.s.body.append(x.extract())
    d.notes(pairs)


def southey_nelson(d):
    for p in d.s.find_all("p"):
        t = norm(p.get_text())
        if t.startswith("[In this text, to keep the character set"):
            p.extract()
        elif t.startswith("[The book ends with two lines of ancient Greek"):  # Works and Days, 122-3
            p.clear()
            for x in ("Τοὶ μὲν δαίμονές εἰσι, Διὸς μεγάλου διὰ βουλὰς,", d.s.new_tag("br"), "Ἐσθλοί, ἐπιχθόνιοι, φύλακες θνητῶν ἀνθρώπων."):
                p.append(x)
    for x in d.s.body.find_all(string=re.compile(r"\bL\d|\d[dms]\b")):
        y = re.sub(r"\bL(?=\d)", "£", str(x))
        x.replace_with(NavigableString(re.sub(r"\b(\d+)d\b", r"\1°", re.sub(r"\b(\d+)m\b", r"\1′", re.sub(r"\b(\d+)s\b", r"\1″", y)))))
    dedication = next(x for x in d.s.find_all("h3") if "CROKER" in x.get_text()).extract()
    preface = next(x for x in d.s.find_all("p") if norm(x.get_text()).startswith("Many Lives of Nelson")).extract()
    d.before(d.head("CHAPTER I"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            q = h.find_next("h3")
            d.set(h, f"{t.split()[1]}. {norm(q.get_text()).replace(' - ', '–')}")
            q.extract()
    first = next(iter(d.heads()))
    put_front(d, first, "Dedication", [dedication])
    put_front(d, first, "Preface", [preface])


def spirit_of_the_age(d):
    for p in d.s.find_all("p"):
        if re.match("End of (the )?Project Gutenberg", norm(p.get_text())):
            p.extract()
    for p in d.s.body.find_all("p"):
        if re.fullmatch(r"\[Footnote [A-Z]:", norm(p.get_text())):
            while "]" not in p.get_text()[12:]:
                q = p.find_next_sibling()
                for x in list(q.contents):
                    p.append(x.extract())
                q.extract()
    pairs = under_notes(d, r"\[Footnote ([A-Z]): (.*)", lambda n: r"\[" + n + r"\]")
    for _, box in pairs:
        ts = [x for x in box.find_all(string=True) if x.strip()]
        ts[0].replace_with(NavigableString(re.sub(r"^\s*\[Footnote [A-Z]:\s*", "", str(ts[0]))))
        ts = [x for x in box.find_all(string=True) if x.strip()]
        ts[-1].replace_with(NavigableString(re.sub(r"\]\s*$", "", str(ts[-1]))))
    d.before(d.head("JEREMY BENTHAM", 1))
    names = {"REV. MR": "Rev. Mr. Irving", "THE LATE": "The Late Mr. Horne Tooke", "MR. T": "Mr. T. Moore and Mr. Leigh Hunt", "MR. BROUGHAM": "Mr. Brougham and Sir F. Burdett",
             "MR. CAMPBELL": "Mr. Campbell and Mr. Crabbe", "LORD ELDON": "Lord Eldon and Mr. Wilberforce", "ELIA": "Elia, and Geoffrey Crayon"}
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t.startswith("THE END"):
            h.extract()
        elif t.upper() == "CAMPBELL.":  # the poet named under a motto
            h.name, h.attrs = "p", {}
        else:
            d.set(h, next((v for k, v in names.items() if t.startswith(k)), None) or titled(t))
    star_rows(d)
    d.notes(pairs)


def story_of_my_heart(d):
    d.before(d.head("CHAPTER I"))
    for h in d.heads():
        d.set(h, "Chapter " + norm(h.get_text()).split()[1])


def wake_robin(d):
    pictures(d, skip=r"cover|deco|logo|title")
    for a in d.s.select("a[id^=Footnote_]"):  # three notes in one box
        p = a.find_parent("p")
        box = d.s.new_tag("div", attrs={"class": "footnote"})
        d.s.select_one("div.footnotes").append(box)
        box.append(p.extract())
    for x in d.s.select("div.footnote"):
        if not norm(x.get_text()):
            x.extract()
    pairs = ref_notes(d, "a.fnanchor")
    drop_heads(d, "FOOTNOTES")
    d.after(d.head("INDEX"))
    d.before(d.head("PREFACE"))
    cut(d, d.head("CONTENTS"), d.head("THE RETURN OF THE BIRDS"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if h.name == "h4":
            h.extract()
        else:
            d.set(h, {"ADIRONDAC.": "Adirondac", "BIRDS’-NESTS.": "Birds’-Nests"}.get(t) or titled(t))
    d.notes(pairs)


def english_traits(d):
    for x in d.s.body.find_all(string=re.compile(r"\[Greek: *$")):
        em = x.find_next(["em", "i"])
        x.replace_with(NavigableString(re.sub(r"\[Greek: *$", "", str(x))))
        y = em.next_sibling
        y.replace_with(NavigableString(re.sub(r"^\]", "", str(y))))
    end = d.s.find(id="pg-end-line")
    for x in list(end.find_all_next()) + [end]:
        x.extract()
    pairs = ref_notes(d, "a.footnote-reference")
    d.before(d.head("CHAPTER I.--"))
    numbered(d, None, lambda n, t: f"{n}. " + titled(t.replace('"', "")).replace("The Times", "The “Times”"))
    d.notes(pairs)


def army_life(d):
    index = next(p for p in d.s.find_all("p") if norm(p.get_text()) == "INDEX")  # a later reprint's, by its page numbers
    for x in [index, *index.find_next_siblings("p")]:
        x.extract()
    for start, end in (("* HEAD-QUARTERS", "SAXTON"), ("*COMMONWEALTH OF", "ANDREW")):
        p = next(p for p in d.s.find_all("p") if norm(p.get_text()).startswith(start))
        while True:
            q = p.find_next_sibling()
            t = norm(q.get_text(" "))
            p.append(d.s.new_tag("br"))
            for x in list(q.contents):
                p.append(x.extract())
            q.extract()
            if end in t.upper():
                break
    pairs = under_notes(d, r"(\*) ?(.*)", lambda n: r"(?<=[^\s*])\*(?!\*)")
    for _, box in pairs:
        for x in list(box.find_all(string=re.compile(r"^\s*\*"))):
            x.replace_with(NavigableString(re.sub(r"^\s*\*\s*", "", str(x))))
    d.before(d.head("Chapter 1."))
    d.head("APPENDIX", 0).extract()
    d.head("Roster of Officers").name = "h3"
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"(Chapter|Appendix) (\w+)\.? ?(.*)", t)
        if m:
            d.set(h, f"{m[2]}. {m[3].rstrip('?')}" if m[1] == "Chapter" else f"Appendix {m[2]}" + (f". {m[3]}" if m[3] else ". Roster of Officers"))
        elif t.startswith("Roster"):
            h.extract()
        else:
            d.set(h, t, "h3")
    d.notes(pairs)


def representative_government(d):
    pairs = return_notes(d)
    d.head("Footnotes").extract()
    d.before(d.head("Preface"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"Chapter ([IVXL]+)—(.*?)\.?$", t)
        d.set(h, f"{m[1]}. {titled(m[2].upper())}" if m else t)
    d.notes(pairs)


def plato_laws(d):
    d.before(d.head("INTRODUCTION"))
    for h in d.heads():
        t = norm(h.get_text(" ")).rstrip(".")
        if t == "LAWS":
            h.extract()
        else:
            d.set(h, "Book " + t.split()[1] if t.startswith("BOOK") else titled(t).replace("of Plato", "of Plato"))


def cratylus(d):
    pairs = bare(ref_notes(d, "a[id^=fnref]"))
    dialogue("Cratylus")(d)
    d.notes(pairs)


def bede(d):
    pairs = dt_notes(d) if d.s.select("dt") else ref_notes(d, "a[id^=noteref]")
    for x in d.s.select(".tei-pb"):
        if not x.decomposed:
            x.decompose()
    d.after(d.head("Index"))
    d.before(d.head("Editor's Preface") if any(norm(h.get_text()).startswith("Editor's") for h in d.heads()) else d.head("Editor’s Preface"))
    cut(d, d.head("Errata"), d.head("Preface"))
    book = ""
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"Chap\. ([IVXL]+)\. (.*)", t)
        if re.match(r"Book [IV]+$", t):
            book = t
            h.extract()
        elif m:
            d.set(h, f"{book}, {m[1]}. {m[2].rstrip('.')}")
        else:
            d.set(h, {"Life Of Bede": "Life of Bede", "Preface": "Bede’s Preface"}.get(t, t.rstrip(".")).replace("'", "’"), "h3" if t.startswith("Letter of") else "h2")
    d.notes(pairs)


def cicero_friendship(d):
    d.before(d.head("INTRODUCTORY NOTE"))
    for h in d.heads():
        d.set(h, titled(h.get_text(" ")))


def roads_to_freedom(d):
    pairs = return_notes(d)
    d.head("FOOTNOTES").extract()
    d.before(d.head("INTRODUCTION"))
    d.set(d.head("INTRODUCTION"), "Introduction")
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IVX]+) — (.*)", t)
        if m:
            d.set(h, f"{m[1]}. {titled(m[2])}")
        else:
            h.extract()
    d.notes(pairs)


def perpetual_peace(d):
    pairs = ref_notes(d, "a.fnanchor")
    for x in list(d.s.body.find_all(string=re.compile(r"\[p\. [\divxl]+\]"))):
        x.replace_with(NavigableString(re.sub(r"\s*\[p\. [\divxl]+\]\s*", " ", str(x))))
    for x in d.s.select("img"):
        x.decompose()
    front = d.s.select_one("div.poem").extract()
    for x in front.select(".pagenum"):
        x.extract()
    front.name = "blockquote"
    for h in list(d.heads()):
        if norm(h.get_text()).upper().startswith("INDEX"):
            d.after(h)
    d.before(d.head("PREFACE"))
    cut(d, d.head("CONTENTS"), d.head("TRANSLATOR"))
    names = {"PREFACE": "Translator’s Preface", "TRANSLATOR": "Translator’s Introduction", "TRANSLATION": "Perpetual Peace", "FIRST SECTION": "First Section", "SECOND SECTION": "Second Section",
             "FIRST SUPP": "First Supplement", "SECOND SUPP": "Second Supplement", "APPENDIX II": "Appendix II", "APPENDIX I": "Appendix I"}
    for h in d.heads():
        t = norm(h.get_text(" "))
        d.set(h, next(v for k, v in names.items() if t.startswith(k)))
    for _, box in pairs:  # three notes on notes: say which is which
        for x in box.find_all("p"):
            for n, start in (("A", "Cf. K. v. Stengel"), ("B", "Hobbes’ definition of freedom is"), ("C", "This depravity of human nature is denied")):
                if norm(x.get_text()).startswith(start):
                    x.insert(0, f"[{n}] ")
    put_front(d, next(iter(d.heads())), "Epigraph", [front])
    d.notes(pairs)


def art_and_life(d):
    for x in d.s.select("img"):
        cap_ = re.search(r"capital (\w)", x.get("alt", ""))
        q = x.find_next("p")
        if cap_:
            first = next(y for y in q.find_all(string=True) if y.strip())
            first.replace_with(NavigableString(cap_[1] + str(first).lstrip()))
        x.extract()
    pend = None
    for x in list(d.s.select("span.sidenote, p.paranum")):
        t = norm(x.get_text(" "))
        if x.name == "span":
            pend = t
            box = x.find_parent("div") or x
            q = box.find_next("p")
            if q is not None and "paranum" not in q.get("class", []):
                h = d.s.new_tag("h4")
                h.string = f"1. {t}"
                box.insert_before(h)
                pend = None
            box.extract()
        else:
            h = d.s.new_tag("h4")
            h.string = f"{t.rstrip('.')}. {pend}" if pend else t.rstrip(".")
            x.replace_with(h)
            pend = None
    d.after(d.head("BIBLIOGRAPHICAL NOTE"))
    d.before(d.head("INTRODUCTION"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if h.name == "h4":
            h.name = "h3"
        elif re.fullmatch(r"[*\s]+|[IVX]+", t):
            h.extract()
        else:
            d.set(h, titled(t))


def theologico_political(d):
    pairs, first = [], None
    for i, n in enumerate((989, 990, 991, 992)):
        e = d if i == 0 else Doc(d.path.parent / f"pg{n}.html")
        put_right(e, f"a-theologico-political-treatise/{n}")
        end = e.head("AUTHOR")
        notes, cur = {}, None
        for x in end.find_all_next(["p", "blockquote"]):
            t = norm(x.get_text(" "))
            m = re.match(r"\[?Endnote (\d+)\]?[.:]?", t)
            if m:
                cur = notes[m[1]] = e.s.new_tag("div")
                y = next(y for y in x.find_all(string=True) if y.strip())
                y.replace_with(NavigableString(re.sub(r"^\s*\[?Endnote \d+\]?[.:]?\s*", "", str(y))))
            elif cur is None or re.match(r"(Chapter|CHAPTER)", t) or not t or t.lower().startswith("end of"):
                continue
            cur.append(BeautifulSoup(str(x), "html.parser"))
        e.after(end)
        for x in list(e.s.body.find_all("p")):
            if re.match(r"End of Part", norm(x.get_text())):
                x.extract()
        for x in list(e.s.body.find_all(string=re.compile(r"\[Endnote\s\d+\]"))):
            parts = re.split(r"\s*\[Endnote\s(\d+)\]", str(x))
            out = [NavigableString(parts[0])]
            for k in range(1, len(parts), 2):
                if parts[k] not in notes:
                    print("  no note", n, parts[k])
                else:
                    a = e.s.new_tag("a")
                    pairs.append((a, notes.pop(parts[k])))
                    out.append(a)
                out.append(NavigableString(parts[k + 1]))
            x.replace_with(*out)
        for k in notes:
            print("  note without a marker", n, k)
        e.before(e.head("PREFACE") if i == 0 else next(h for h in e.heads() if "CHAPTER" in h.get_text()))
        last = 0  # the volunteer's sentence numbers: "(12) " in a row, or "(16:12) "

        def number(m):
            nonlocal last
            if m[1] or int(m[2]) in range(last + 1, last + 4):
                last = last if m[1] else int(m[2])
                return ""
            return m[0]
        for x in list(e.s.body.find_all(string=True)):
            if x.find_parent(HEADS):
                last = 0
            else:
                x.replace_with(NavigableString(re.sub(r"\((\d+:)?(\d+)\)\s?", number, str(x))))
        for _, box in pairs:
            last = 0
            for x in list(box.find_all(string=True)):
                x.replace_with(NavigableString(re.sub(r"\((\d+:)?(\d+)\)\s?", number, str(x))))
        if i:
            for x in list(e.s.body.contents):
                d.s.body.append(x.extract())
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"(?:\[\d+:0\] )?CHAPTER ([IVXL]+)[. ]*(?:- )?\s*(.*)", t)
        d.set(h, f"{m[1]}. {titled(m[2].upper())}" if m else "Preface")
    d.notes(pairs)


def following_the_equator(d):
    pictures(d, skip=r"cover|titlepage|bookcover|spine|frontispiece2|dedicat|enlarge")
    d.before(d.head("CHAPTER I.", 1))
    for h in d.heads():
        t = norm(h.get_text(" ")).rstrip(".")
        d.set(h, "Chapter " + t.split()[1] if t.startswith("CHAPTER") else titled(t), "h3" if t.startswith("INVOCATION") else "h2")


JAPAN = (("My First Day in the Orient", "The Writing of Kobodaishi", "Jizo", "A Pilgrimage to Enoshima", "At the Market of the Dead", "Bon-Odori",
          "The Chief City of the Province of the Gods", "Kitzuki: The Most Ancient Shrine in Japan", "In the Cave of the Children’s Ghosts", "At Mionoseki",
          "Notes on Kitzuki", "At Hinomisaki", "Shinju", "Yaegaki-Jinja", "Kitsune"),
         ("In a Japanese Garden", "The Household Shrine", "Of Women’s Hair", "From the Diary of an English Teacher", "Two Strange Festivals",
          "By the Japanese Sea", "Of a Dancing-Girl", "From Hoki to Oki", "Of Souls", "Of Ghosts and Goblins", "The Japanese Smile", "Sayōnara!"))
NUMBER = "One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen".split()


def unfamiliar_japan(d):
    e = Doc(d.path.parent / "pg8133.html")
    put_right(e, "glimpses-of-unfamiliar-japan/8133")
    pairs, total = [], 0
    for x, names in zip((d, e), JAPAN):
        notes, key, cur = {}, None, None
        start = next(q for q in x.s.body.find_all(["h4", "p"]) if re.match(r"NOTES( for Chapter One)?$", norm(q.get_text())))
        for q in [start] + start.find_all_next(["p", "blockquote", "pre"]):
            t = norm(q.get_text(" "))
            m = re.match(r"notes? for (preface|chapter (\w+))", t, re.I)
            if m:
                key, cur = (0 if not m[2] else NUMBER.index(m[2].title()) + 1), None
                continue
            if key is None or t.startswith("End of"):
                continue
            k = len([k for k in notes if k[0] == key])
            some = re.split(r" (?=\d+ ['A-Z])", t)
            if len(some) > 1 and all(s.startswith(f"{k + n} ") for n, s in enumerate(some, 1)):  # several short notes in one paragraph
                for n, s in enumerate(some, 1):
                    cur = notes[key, k + n] = x.s.new_tag("div")
                    q2 = x.s.new_tag("p")
                    q2.string = s.partition(" ")[2]
                    cur.append(q2)
                continue
            m = re.match(r"\[?(\d+)\]? (?=\S)", t)
            if m and int(m[1]) == len([k for k in notes if k[0] == key]) + 1:
                cur = notes[key, int(m[1])] = x.s.new_tag("div")
                y = next(y for y in q.find_all(string=True) if y.strip())
                y.replace_with(NavigableString(re.sub(r"^\s*\[?\d+\]?\s*", "", str(y))))
            elif cur is None:
                print("  loose note:", t[:60])
                continue
            q2 = BeautifulSoup(str(q), "html.parser").find()
            q2.name = "p"
            cur.append(q2)
        x.after(start)
        chap = 0
        first = None
        for q in list(x.s.body.find_all(["h2", "h3", "h4", "h5", "p"])):
            t = norm(q.get_text(" "))
            m = re.match(r"chapter (\w+)\b", t, re.I)
            if (m and m[1].title() in NUMBER and len(t) < 90) or (t == "PREFACE" and q.name == "h2"):
                chap = 0 if t == "PREFACE" else NUMBER.index(m[1].title()) + 1
                rest = q.find_next_sibling()
                if chap and rest.name == "p" and len(norm(rest.get_text())) < 60 and norm(rest.get_text()).lower().replace("'", "’")[:6] == names[chap - 1].lower()[:6]:
                    rest.extract()
                x.set(q, "Preface" if not chap else f"{total + chap}. {names[chap - 1]}")
                first = first or q
                continue
            m = re.match(r"Sec\. (\d+)\b\s*", t)
            if m:
                h = x.s.new_tag("h3")
                h.string = m[1]
                q.insert_before(h)
                if t == m[0].strip():
                    q.extract()
                else:
                    y = next(y for y in q.find_all(string=True) if y.strip())
                    y.replace_with(NavigableString(re.sub(r"^\s*Sec\. \d+\s*", "", str(y))))
            for y in list(q.find_all(string=re.compile(r"\[\d+\]"))) if q.parent is not None else []:
                parts = re.split(r"\s*\[(\d+)\]", str(y))
                out = [NavigableString(parts[0])]
                for k in range(1, len(parts), 2):
                    box = notes.pop((chap, int(parts[k])), None) or (notes.pop((8, 2), None) if parts[k] == "20" else None)
                    if box is None:
                        print("  no note for", chap, parts[k], parts[0][-40:])
                    else:
                        a = x.s.new_tag("a")
                        pairs.append((a, box))
                        out.append(a)
                    out.append(NavigableString(parts[k + 1]))
                y.replace_with(*out)
        for k in notes:
            print("  note without a marker", k, norm(notes[k].get_text())[:50])
        x.before(first)
        joined(x, "-")
        total += len(names)
    for x in list(e.s.body.contents):
        d.s.body.append(x.extract())
    d.notes(pairs)


def common_reader(d):
    for x in d.s.select("img"):
        x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    d.before(d.head("The Common Reader", 2))
    drop_heads(d, "FOOTNOTES", "FOOTNOTE")
    for h in list(d.heads()):
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if re.fullmatch("[IV]+", t):
            q = h.find_next("h2")
            d.set(h, f"{t}. {titled(q.get_text(' '))}", "h3")
            q.extract()
        else:
            d.set(h, re.sub(r"\s*\[\d+\]$", "", t).replace('"', ""))
    d.notes(pairs)


def classic_american(d):
    for x in d.s.select("img"):
        x.decompose()
    d.before(d.head("FOREWORD"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"([IVX]+)\. (.*)", t)
        name = titled(re.sub(r'"', "", m[2])) if m else ""
        for q in ("The Scarlet Letter", "Blithedale Romance", "Two Years before the Mast", "Typee", "Omoo", "Moby Dick"):
            name = re.sub(re.escape(q), f"“{q}”", name, flags=re.I)
        d.set(h, f"{m[1]}. {name}" if m else "Foreword")
    for p in d.s.body.find_all("p"):
        if norm(p.get_text()) in ("THE END", "THE END."):
            p.extract()


def autocrat(d):
    pictures(d, skip=r"cover|titl")
    d.before(d.head("THE AUTOCRAT’S AUTOBIOGRAPHY"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        d.set(h, "Chapter " + t.split()[1] if t.startswith("CHAPTER") else titled(t), h.name if t.startswith(("CHAPTER", "THE AUTOCRAT")) else "h3")


def advancement(d):
    pairs = ref_notes(d, "a.citation")
    d.head("FOOTNOTES").extract()
    for x in d.s.select("img"):
        x.decompose()
    d.before(d.head("INTRODUCTION"))
    for h, t in zip(d.heads(), ("Introduction by Henry Morley", "The First Book", "The Second Book"), strict=True):
        d.set(h, t)
    d.notes(pairs)


def cyropaedia(d):
    d.before(d.head("INTRODUCTION"))
    for x in d.s.select("div.mynote"):
        x.extract()
    for x in d.s.find_all("pre"):
        if norm(x.get_text()) == "NOTES":
            d.set(x, "Notes", "h3")
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t in ("CYROPAEDIA", "THE EDUCATION OF CYRUS"):
            h.extract()
        elif t.startswith("BOOK"):
            d.set(h, "Book " + t.split()[1])
        elif h.name != "h3":
            d.set(h, titled(t))


def red_record(d):
    for x in d.s.select("img"):
        (x.find_parent(class_="figcenter") or x).extract()
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    cut(d, d.head("CONTENTS"), d.head("1"))
    for h in list(d.heads())[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if re.fullmatch(r"\d+", t):
            q = h.find_next("h2")
            d.set(h, f"{t}. {titled(q.get_text(' '))}")
            q.extract()
            h.string = h.get_text().replace("Lynch-law", "Lynch-Law")
        elif h.name != "h2":
            d.set(h, t.strip("() "), "h3")
        else:
            d.set(h, titled(t), "h3")


def domestic_manners(d):
    pairs = bare(ref_notes(d, "a[id^=fnref]"))
    d.before(d.head("CHAPTER I"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            d.set(h, "Chapter " + t.split()[1])
        else:
            h.extract()
    d.notes(pairs)


def donne_devotions(d):
    for x in d.s.body.find_all(True):
        if not x.decomposed and re.match(r"Transcriber.?s Notes?:", norm(x.get_text())) and len(norm(x.get_text())) < 1500:
            for y in list(x.find_all_next("p")):
                if "corrected an error in Footnote" in norm(y.get_text()):
                    y.extract()
            x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    for x in list(d.s.body.find_all(string=re.compile(r"\[Pg [\divxl]+\]"))):
        x.replace_with(NavigableString(re.sub(r"\s*\[Pg [\divxl]+\]\s*", " ", str(x))))
    for x in d.s.select("img"):
        x.decompose()
    d.before(d.head("THE LIFE OF"))
    d.set(d.head("THE LIFE OF"), "The Life of Dr. John Donne, by Izaak Walton")
    cut(d, d.head("DEVOTIONS"), d.head("TO THE MOST EXCELLENT"))
    d.set(d.head("TO THE MOST EXCELLENT"), "Dedication to Prince Charles")
    cut(d, d.head("CONTENTS"), d.head("DEVOTIONS"))
    d.head("DEVOTIONS").extract()
    d.s.smooth()
    for p in list(d.s.select("p.subhead1, p.subhead2, p.subhead3")):
        t = norm(p.get_text(" "))
        m = re.match(r"([IVXL]+)\.? (MEDITATION|EXPOSTULATION|PRAYER)", t.upper())
        q = re.match(r"([IVXL]+)\. (.*)", t)
        if m:
            p.name, p.attrs, p.string = "h3", {}, m[2].title()
        elif t == "I" or q:
            p.name, p.attrs, p.string = "h2", {}, "Devotion " + (q[1] if q else "I")
            if q:
                x = d.s.new_tag("p")
                x.string = q[2]
                p.insert_after(x)
        else:
            p.attrs = {}
    for h in list(d.heads()):
        t = norm(h.get_text(" "))
        if t in ("FOOTNOTES:", "FOOTNOTES", "FOOTNOTE:"):
            h.extract()
        elif t == "TO THE READER":
            d.set(h, "To the Reader")
        elif t.startswith("DEATH"):
            d.set(h, "Death’s Duel")
    d.notes(pairs)


def javanese(d):
    pairs = ref_notes(d, "a.fnanchor")
    d.before(d.head("NOTE"))
    d.set(d.head("NOTE"), "Translator’s Note")
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        if t.startswith("LETTERS OF A"):
            h.extract()
        elif re.fullmatch("[IVXL]+", t):
            d.set(h, "Letter " + t)
        elif t in ("FOREWORD", "INTRODUCTION"):
            d.set(h, t.title())
        else:
            h.name, h.attrs = "p", {}
    for x in d.s.select('a.pginternal[href="#LXVI"]'):  # the list of chapters at the end
        box = x.find_parent(["p", "div"])
        for y in list(box.find_all_next()):
            y.extract()
        box.extract()
    for h in d.s.select("p.caption"):
        if norm(h.get_text()) == "CONTENTS":
            h.extract()
    d.notes(pairs)


def after_notes(d):
    """Dakyns's notes, "(1) ..." in a <pre> right after the paragraph that calls them -> (marker, note) in text order."""
    for pre in list(d.s.body.find_all("pre")):  # verses and their notes in one box
        gap = re.search(r"\n\s*\n (?=\(\d+\) )", pre.get_text())
        verse, rest = (pre.get_text()[:gap.start()], pre.get_text()[gap.end():]) if gap else ("", "")
        if gap and not re.match(r"\s*\(\d+\)", verse):
            q = d.s.new_tag("pre")
            q.string, pre.string = " " + rest, verse
            pre.insert_after(q)
    marks, notes = [], []
    for pre in d.s.body.find_all("pre"):
        t = pre.get_text()
        if not re.match(r"\s*\(\d+\)", t):
            continue
        for lab, x in re.findall(r"\((\d+)\)\s+(.*?)(?=\n\s*\(\d+\)\s|\Z)", t, re.S):
            p = d.s.new_tag("p")
            p.string = norm(re.sub(r"[{}]", "", x))
            notes.append((pre, lab, p))
    for t in list(d.s.body.find_all(string=re.compile(r"\(\d+\)"))):
        if any(t.find_parent("pre") is at for at, _, _ in notes):
            continue
        for x in re.split(r"(\s?\(\d+\))", str(t)):
            n = NavigableString(x)
            if re.fullmatch(r"\s?\(\d+\)", x):
                n = d.s.new_tag("a")
                n.string = x.strip()
                marks.append((n, x.strip(" \n()")))
            t.insert_before(n)
        t.extract()
    order = {id(x): n for n, x in enumerate(d.s.body.descendants)}
    open_marks, pairs = [(order[id(m)], lab, m) for m, lab in marks], []
    for at, lab, note in notes:
        hits = [x for x in open_marks if x[1] == lab and x[0] < order[id(at)]]
        if not hits:
            print("  note without a mark:", lab, note.get_text()[:60])
            continue
        open_marks.remove(hits[-1])
        pairs.append((hits[-1][0], hits[-1][2], note))
    for _, lab, m in open_marks:
        print("  mark without a note:", lab, norm(str(m.previous_sibling))[-40:])
        m.replace_with(NavigableString(f" ({lab})"))
    for at, _, _ in notes:
        at.extract()
    return [(m, n) for _, m, n in sorted(pairs, key=lambda x: x[0])]


def dakyns(first):
    def f(d):
        d.before(d.head(first))
        pairs = after_notes(d)
        book = ""
        for h in d.heads():
            t = norm(h.get_text(" ")).rstrip(".")
            if t.startswith("BOOK"):
                d.set(h, "Book " + t.split()[1])
            else:
                h.extract()
        for t in list(d.s.body.find_all(string=re.compile("[{}]"))):  # Greek words, put in our letters
            t.replace_with(NavigableString(re.sub(r"[{}]", "", str(t))))
        d.notes(pairs)
    return f


def rural_rides(d):
    for x in d.s.select("img"):
        (x.find_parent(class_="figcenter") or x).extract()
    pairs = ref_notes(d, "a[id^='f'][id$='.1']")
    bare(pairs)
    for x in list(d.s.body.find_all("p")):
        if norm(x.get_text()) == "Footnotes:":
            x.extract()
    d.after(d.head("THE NELSON CLASSICS"))
    d.before(d.head("JOURNAL: FROM LONDON"))
    for h in d.heads():
        d.set(h, titled(h.get_text(" ")))
    d.notes(pairs)


def why_men_fight(d):
    for x in d.s.select("img"):
        x.decompose()
    pairs = ref_notes(d, "a.fnanchor[href^='#Footnote']")
    bare(pairs)
    d.after(d.head("FOOTNOTES"))
    d.before(d.head("I THE PRINCIPLE"))
    for h in d.heads():
        m = re.match(r"([IVX]+) (.*)", norm(h.get_text(" ")))
        d.set(h, f"{m[1]}. {titled(m[2])}")
    d.notes(pairs)


def external_world(d):
    pictures(d, skip="logo")
    pairs = ref_notes(d, "a.fnanchor")
    d.after(d.head("INDEX"))
    d.before(d.head("PREFACE"))
    d.set(d.head("PREFACE"), "Preface")
    cut(d, d.head("CONTENTS"), d.head("LECTURE I "))
    for h in d.heads()[1:]:
        t = norm(h.get_text(" "))
        m = re.match(r"LECTURE ([IVX]+) (.*)", t)
        d.set(h, f"Lecture {m[1]}. {titled(m[2])}" if m else t, "h2" if m else "h3")
    d.notes(pairs)


def eugenics(d):
    for x in d.s.select("span.totoc, span.pn, img"):
        x.decompose()
    to = d.head("TO THE READER")
    front = [x for x in to.find_all_next(["p", "h2"])]
    front = front[:next(i for i, x in enumerate(front) if x.name == "h2")]
    keep = [x.extract() for x in front if norm(x.get_text())]
    d.before(d.head("CHAPTER I"))
    part = "I"
    for h in list(d.heads()):
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if t.upper().startswith("PART"):
            part = t.split()[1]
            h.extract()
        elif t.startswith("THE REAL AIM") or t.startswith("INDEX") and False:
            h.extract()
        elif t.startswith("CHAPTER"):
            q = h.find_next("h4")
            d.set(h, f"Part {part}, {t.split()[1]}. {titled(q.get_text(' '))}")
            q.extract()
    for h in d.heads():
        if norm(h.get_text()).upper().startswith("INDEX"):
            d.after(h)
            break
    first = d.heads()[0]
    put_front(d, first, "To the Reader", keep)


def chesterton_essays(first):
    def f(d):
        pairs = ref_notes(d, "a[href^='#Footnote_']") if d.s.select("a[href^='#Footnote_']") else []
        for x in d.s.select("img"):
            (x.find_parent(class_="fig") or x).extract()
        d.before(d.head(first))
        for h in d.heads():
            t = norm(h.get_text(" "))
            m = re.match(r"([IVXL]+)\. (.*)", t)
            d.set(h, f"{m[1]}. {titled(m[2]) if m[2].isupper() else m[2]}" if m else titled(t))
        if pairs:
            d.notes(pairs)
    return f


def link_boxes(d, sel, box):
    """Notes whose number stands in front of a box: (marker, the box after it)."""
    pairs = []
    for a in list(d.s.select(sel)):
        at = d.s.find(id=a["href"][1:])
        b = at.find_next(class_=box)
        h = a.find_parent(HEADS)
        back = at.find_next("a", href=re.compile("^#FNanchor"))
        if back is not None:
            back.extract()
        if h is not None:
            next(p for p in h.find_all_next("p") if len(norm(p.get_text())) > 60 and not p.find_parent(class_=box)).append(a.extract())
        pairs.append((a, b))
    return [(a, b.extract()) for a, b in pairs]


def twelve_types(d):
    pairs = link_boxes(d, "a[href^='#Footnote_']", "note")
    d.before(d.head("CHARLOTTE"))
    for h in d.heads():
        d.set(h, titled(h.get_text(" ")).replace("Bronte", "Brontë"))
    d.notes(pairs)


def books_and_characters(d):
    pairs = link_boxes(d, "a[href^='#Footnote_']", "note")
    for p in list(d.s.body.find_all("p")):
        if norm(p.get_text()) in ("NOTES:", "NOTE:"):
            p.extract()
    d.after(d.head("INDEX"))
    d.before(d.head("RACINE"))
    for h in list(d.heads()):
        t = norm(h.get_text(" "))
        if t in ("BETWEEN", "MOSES, DIOGENES, AND MR. LOKE"):
            h.name = "p"
            h.attrs = {}
        else:
            d.set(h, titled(t).replace("'", "’"))
    d.notes(pairs)


def montessori(d):
    pictures(d, skip="cover|logo")
    pairs = ref_notes(d, "a.fnanchor")
    d.after(d.head("INDEX")) if any(norm(h.get_text()) == "INDEX" for h in d.heads()) else None
    cut(d, d.head("CONTENTS"), d.head("INTRODUCTION"))
    d.before(d.head("ACKNOWLEDGMENTS"))
    for h in list(d.heads()):
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IVXL]+)\.?$", t)
        if m:
            q = h.find_next("h2")
            d.set(h, f"{m[1]}. {titled(q.get_text(' ').upper())}")
            q.extract()
        elif h.name == "h1" or t.startswith("FOOTNOTE"):
            h.extract()
        else:
            d.set(h, {"INTRODUCTION": "Introduction by Henry W. Holmes"}.get(t) or titled(t.upper()), "h2" if h.name == "h2" else "h3")
    d.notes(pairs)


def ghostly_japan(d):
    pictures(d, skip="cover")
    pairs = bare(ref_notes(d, "a[id^=fnref]"))
    d.before(d.head("Fragment"))
    for h in d.heads():
        d.set(h, norm(h.get_text(" ")), h.name)
    d.notes(pairs)


def on_the_sublime(d):
    pairs = ref_notes(d, "a[id^=tag_]")
    for x in d.s.select("div.mynote"):
        x.extract()
    for x in d.s.select("span.chapnum"):
        x.extract()
    d.after(d.head("THE END"))
    d.before(d.head("TRANSLATOR’S PREFACE"))
    for h in list(d.heads()):
        t = norm(h.get_text(" "))
        if re.fullmatch("[IVXL]+", t):
            d.set(h, "Chapter " + t)
        elif t.upper() in ("FOOTNOTES", "APPENDIX") or t.startswith("TREATISE"):
            h.extract()
        else:
            d.set(h, {"INTRODUCTION": "Introduction by Andrew Lang"}.get(t) or ("Appendix: Some Account of the Less Known Writers" if t.startswith("SOME ACCOUNT") else titled(t)))
    d.notes(pairs)


def southern_horrors(d):
    for x in d.s.select("img"):
        (x.find_parent(class_="figcenter") or x).extract()
    pairs = ref_notes(d, "a.fnanchor") if d.s.select("a.fnanchor") else []
    d.before(d.head("PREFACE"))
    for h in d.heads():
        d.set(h, titled(h.get_text(" ")).replace("'", "’"))
    if pairs:
        d.notes(pairs)


def fighting_france(d):
    d.before(d.head("THE LOOK OF PARIS", 1) if len([h for h in d.heads() if norm(h.get_text()).startswith("THE LOOK OF PARIS")]) > 1 else d.head("THE LOOK OF PARIS"))
    for h in list(d.heads()):
        t = norm(h.get_text(" "))
        if h.name == "h3":
            d.set(h, titled(t))
        else:
            d.set(h, titled(t) if t.isupper() and not re.fullmatch("[IVX]+", t) else t, "h3")


def birds_and_poets(d):
    pairs = []
    for x in list(d.s.body.find_all(string=re.compile(r"\[footnote:", re.I))):
        box = x.find_parent(["pre", "p"])
        html = box.decode_contents()
        parts = re.split(r"\[footnote:\s*(.*?)\]", html, flags=re.I | re.S)
        for i in range(1, len(parts), 2):
            note = d.s.new_tag("div")
            q = BeautifulSoup("<p>" + re.sub(r"\s+", " ", parts[i]) + "</p>", "html.parser").p
            note.append(q)
            pairs.append(("%", note))
        new = parts[0] + "".join('<a class="mk"></a>' + b for b in parts[2::2])
        if box.name == "pre" and not norm(BeautifulSoup(new, "html.parser").get_text()):
            prev = next(p for p in box.find_all_previous("p") if norm(p.get_text()))
            prev.append(d.s.new_tag("a", attrs={"class": "mk"}))
            box.extract()
        else:
            box.clear()
            for y in list(BeautifulSoup(new, "html.parser").contents):
                box.append(y.extract())
    pairs = [(a, n) for a, (_, n) in zip(d.s.select("a.mk"), pairs, strict=True)]
    end = next(p for p in d.s.body.find_all(["p", "h1", "h2", "h3", "h4", "pre", "div"]) if norm(p.get_text()) == "INDEX")
    d.after(end)
    pre = d.head("PREFACE")
    cut(d, d.head("Contents"), d.head("I BIRDS"))
    d.before(pre)
    d.set(pre, "Preface")
    for h in d.heads()[1:]:
        m = re.match(r"([IVX]+) (.*)", norm(h.get_text(" ")))
        d.set(h, f"{m[1]}. {titled(m[2])}" if m else norm(h.get_text()), "h2" if m else "h3")
    d.notes(pairs)


def teresa(d):
    pairs = []
    ids = {x["id"]: x for x in d.s.select("a[id*='note']")}
    for a in list(d.s.select("a[href*='note']")):
        at = ids.get(a["href"][1:])
        prev, nxt = a.previous_sibling, a.next_sibling
        if at is None or not (isinstance(prev, NavigableString) and str(prev).rstrip().endswith("[") and isinstance(nxt, NavigableString) and str(nxt).lstrip().startswith("]")):
            continue
        if a.find_parent("small") is not None and a.find_parent("p").find("a", id=re.compile("note")):
            print("  a marker in a note:", a["href"])
            continue
        p = at.find_parent("p")
        if p is None:
            print("  called twice:", a["href"])
            prev.replace_with(NavigableString(str(prev).rstrip()[:-1].rstrip()))
            nxt.replace_with(NavigableString(str(nxt).lstrip()[1:]))
            a.extract()
            continue
        prev.replace_with(NavigableString(str(prev).rstrip()[:-1].rstrip()))
        nxt.replace_with(NavigableString(str(nxt).lstrip()[1:]))
        box = d.s.new_tag("div")
        ps = [p] + [q for q in p.find_next_siblings()]
        for k, q in enumerate(ps):
            if k and (q.name not in ("p", "blockquote") or q.find("a", id=re.compile("note"))):
                break
            for x in q.find_all("small"):
                x.unwrap()
            q.extract()
            if q.name == "p":
                q.attrs = {}
            box.append(q)
        lab = p.find("a", id=at["id"])
        lab.extract()
        p.smooth()
        y = next(y for y in p.find_all(string=True) if y.strip())
        y.replace_with(NavigableString(re.sub(r"^\s*\d*\.?\s*", "", str(y), count=1)))
        pairs.append((a, box))
    for x in d.s.select("hr"):
        x.extract()
    d.before(d.head("Introduction to the Present"))
    for h in list(d.heads()):
        t = norm(h.get_text(" ")).rstrip(".").replace("'", "’")
        if t.startswith("The Life of the Holy Mother") or t == "The Relations":
            h.extract()
        else:
            d.set(h, t, h.name if h.name == "h2" or not re.match("Chapter|Prologue|Relation", t) else "h2")
    d.notes(pairs)


def bible_in_spain(d):
    pairs = bare(ref_notes(d, "a.citation"))
    d.head("Footnotes").extract()
    d.before(d.head("EDITOR’S NOTE"))
    names = {"EDITOR’S NOTE": "Editor’s Note", "AUTHOR’S PREFACE": "Author’s Preface"}
    for h in d.heads():
        t = norm(h.get_text(" "))
        d.set(h, names.get(t) or ("Chapter " + t.split()[1] if t.startswith("CHAPTER") else titled(t)), "h2" if h.name == "h2" else "h3")
    d.notes(pairs)


def pictures_from_italy(d):
    pictures(d, skip="cover")
    pairs = bare(ref_notes(d, "p a.citation"))
    d.after(d.head("FOOTNOTES"))
    d.before(next(h for h in d.heads() if "READER’S PASSPORT" in norm(h.get_text(" "))))
    for h in d.heads():
        d.set(h, titled(re.sub(r"^p\. \d+ ", "", norm(h.get_text(" ")))))
    d.notes(pairs)


def paragraph_notes(d):
    """Notes in paragraphs of their own, "[1] ...", under a rule at the end of each chapter -> (marker, note)."""
    pairs, marks, notes = [], [], []

    def close():
        for lab, q in notes:
            hit = next((m for m in marks if m[0] == lab), None)
            if hit is None:
                print("  note without a mark:", lab, norm(q.get_text())[:60])
                continue
            marks.remove(hit)
            pairs.append((hit[1], q))
        for lab, a in marks:
            print("  mark without a note:", lab, norm(a.parent.get_text(" "))[:60])
            a.replace_with(NavigableString(f"[{lab}]"))
        marks.clear()
        notes.clear()

    for p in list(d.s.body.find_all(re.compile("^(p|h[1-6])$"))):
        for t in list(p.find_all(string=re.compile("_{6,}"))):
            t.replace_with(NavigableString(re.sub("_{6,}", "", str(t))))
        m = re.match(r"\s*\[(\d+)\]", p.get_text())
        if p.name == "p" and m:
            strip_label(p, r"^\s*\[\d+\]\s*")
            notes.append((m[1], p))
            continue
        if notes and norm(p.get_text()):
            if p.name == "p" and re.match("[a-z(]", norm(p.get_text())):
                notes[-1][1].append(NavigableString(" " + norm(p.get_text())))
                p.extract()
                continue
            close()
        for t in list(p.find_all(string=re.compile(r"\[\d+\]"))):
            for x in re.split(r"(\[\d+\])", str(t)):
                n = NavigableString(x)
                if re.fullmatch(r"\[\d+\]", x):
                    n = d.s.new_tag("a")
                    n.string = x
                    marks.append((x[1:-1], n))
                t.insert_before(n)
            t.extract()
        if not norm(p.get_text()):
            p.extract()
    close()
    order = {id(x): i for i, x in enumerate(d.s.body.find_all("a"))}
    pairs.sort(key=lambda x: order[id(x[0])])
    out = []
    for a, q in pairs:
        h = a.find_parent(HEADS)
        if h is not None:
            h.find_next("p").append(a.extract())
        out.append((a, q.extract()))
    return out


def story_of_a_soul(d):
    d.before(d.head("PREFACE", 1) if len([h for h in d.heads() if norm(h.get_text(" ")).startswith("PREFACE")]) > 1 else d.head("PREFACE"))
    pairs = paragraph_notes(d)
    for p in d.s.body.find_all("p", string=re.compile("^PROLOGUE: THE PARENTAGE")):
        d.set(p, "PROLOGUE")
    main = {"PREFACE": "Preface by Cardinal Bourne", "DEDICATION": "Dedication", "PROLOGUE": "Prologue: The Parentage and Birth of Marie Françoise Thérèse Martin"}
    for h in list(d.heads()):
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IVXL]+) (.*)", t)
        if m:
            d.set(h, f"{m[1]}. {titled(m[2])}")
        elif re.fullmatch("[IVXL]+", t):
            d.set(h, t, "h4")
        elif t in main:
            d.set(h, main[t])
        elif re.match("PROLOGUE|EPILOGUE|COUNSELS AND|LETTERS OF SOEUR THERESE THE|PRAYERS OF|SELECTED POEMS|DAYS OF GRACE", t):
            d.set(h, titled(t))
        elif t.startswith(("END OF", "THE AUTOBIOGRAPHY OF")) or t in ("J.M.J.T.", "JESUS."):
            h.extract() if t.startswith(("END OF", "THE AUTO")) else (setattr(h, "name", "p"), setattr(h, "attrs", {}))
        elif t.startswith(("LETTER", "AN ACT", "A MORNING", "VARIOUS", "PRAYER", "MOTTO", "MY ", "TO ", "I ", "WHY")) and not t.startswith("I WILL"):
            d.set(h, titled(t), "h3")
        else:
            print("  heading to a line:", t[:70])
            h.name, h.attrs = "p", {}
    d.notes(pairs)


def maxims(d):
    d.before(d.head("Translator's Preface"))
    d.after(d.head("INDEX"))
    # The transcriber's own remarks, in braces, are not part of the book. A short correction inside a line stays.
    open_ = False
    for p in list(d.s.find_all("p")):
        s = norm(p.get_text(" "))
        if open_ or s.startswith("{"):
            open_ = "}" not in s
            p.extract()
            continue
        if "{" in s:
            h = p.decode_contents()
            h = h.replace("{Leviathan", ", {Leviathan").replace("a a Grecian", "a Grecian").replace("{Stanzas,", " {Stanzas,").replace("Pope {Essay", "Pope, {Essay")
            q = BeautifulSoup("<p>" + re.sub(r"[{}]", "", h) + "</p>", "html.parser").p
            p.replace_with(q)
    for h in list(d.heads()):
        t = norm(h.get_text(" "))
        if h.name == "h1" or t.startswith("Our virtues"):
            h.name, h.attrs = "p", {}
            continue
        if t.startswith("REFLECTIONS, EXTRACTED"):
            t = "REFLECTIONS, EXTRACTED FROM MS. LETTERS IN THE ROYAL LIBRARY"
        m = re.match(r"([IVX]+\.|VI\.) (.*)", t)
        d.set(h, f"{m[1]} {m[2].rstrip('.')}" if m else titled(t).replace("'", "’").replace("; Or,", "; or,"), "h2" if h.name == "h2" else "h3")


def julian(d):
    pairs = ref_notes(d, "a.fnanchor")
    d.after(d.head("GLOSSARY"))
    d.before(d.head("NOTES ON MANUSCRIPTS") if len([h for h in d.heads() if norm(h.get_text(" ")).startswith("NOTES ON MAN")]) == 1 else d.head("NOTES ON MANUSCRIPTS", 1))
    rev = part = None
    for h in list(d.heads()):
        if h.parent is None:
            continue
        t = norm(h.get_text(" ")).rstrip(".")
        if t.startswith("CHAPTER"):
            d.set(h, "Chapter " + t.split()[1])
            if rev:
                r = d.s.new_tag("h3")
                r.string = rev
                h.insert_after(r)
                rev = None
        elif re.match("THE [A-Z]+ REVELATION|ANENT", t):
            rev = titled(t)
            h.extract()
        elif t.startswith("PART"):
            part = t
            h.extract()
        elif part:
            d.set(h, f"{part.title().replace('Ii', 'II').replace('IIi', 'III')}: {t}", "h3")
            part = None
        elif t.startswith("REVELATIONS OF DIVINE"):
            h.extract()
        else:
            d.set(h, {"INTRODUCTION": "Introduction by Grace Warrack"}.get(t) or titled(t).replace("'", "’"))
    d.notes(pairs)


def alarms(d):
    d.before(d.head("Introductory: On Gargoyles"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        d.set(h, t, "h3" if re.fullmatch("[IVX]+", t) else "h2")


def theophrastus(d):
    for x in d.s.select("img"):
        x.decompose()
    seen = set()
    for a in list(d.s.select("a[href^='#Footnote_']")):  # one note is called twice
        if a["href"] in seen:
            a.extract()
        seen.add(a["href"])
    pairs = ref_notes(d, "a[href^='#Footnote_']")
    cut(d, d.head("Contents"), d.head("Introduction"))
    d.before(d.head("Preface"))
    for h in list(d.heads()):
        t = norm(h.get_text(" "))
        m = re.match(r"([IVX]+) (The .*)", t)
        if h.name == "h1":
            h.extract()
        else:
            d.set(h, f"{m[1]}. {m[2]}" if m else t)
    d.notes(pairs)


def human_all_too_human(d):
    pairs = ref_notes(d, "a.fnanchor")
    d.before(d.head("INTRODUCTION"))
    d.head("HUMAN, ALL-TOO-HUMAN").extract()
    n = 0
    for h in list(d.heads()):
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if t.endswith("DIVISION."):
            n += 1
            q = h.find_next(HEADS)
            d.set(h, f"{'I II III IV V VI VII VIII IX'.split()[n - 1]}. {titled(q.get_text(' '))}")
            q.extract()
        elif t.startswith("AN EPODE"):
            d.set(h, "An Epode: Among Friends")
        else:
            d.set(h, {"INTRODUCTION.": "Introduction by J. M. Kennedy", "PREFACE": "Preface"}[t])
    for p in d.s.select("p.parnum"):
        t = norm(p.get_text(" ")).rstrip(".")
        if re.fullmatch(r"\d+", t):
            d.set(p, t, "h3")
    d.notes(pairs)


def joyful_wisdom(d):
    for x in d.s.select("img"):
        x.decompose()
    for a in d.s.select("a[href^='#f']"):  # a note on a poem's title goes to its first line
        h = a.find_parent(HEADS)
        if h is not None and re.fullmatch(r"\[?\d+\]?", norm(a.get_text())):
            h.find_next(class_="line").append(a.extract())
    pairs = ref_notes(d, "a[href^='#f']")
    d.before(d.head("EDITORIAL NOTE"))
    d.after(d.head("FOOTNOTES")) if any(norm(h.get_text()).startswith("FOOTNOTES") for h in d.heads()) else None
    names = {"BOOK FIRST": "Book First", "BOOK SECOND": "Book Second", "BOOK THIRD": "Book Third", "BOOK FOURTH SANCTUS JANUARIUS": "Book Fourth: Sanctus Januarius",
             "BOOK FIFTH WE FEARLESS ONES": "Book Fifth: We Fearless Ones", "APPENDIX SONGS OF PRINCE FREE-AS-A-BIRD": "Appendix: Songs of Prince Free-as-a-Bird",
             "EDITORIAL NOTE": "Editorial Note", "JEST, RUSE AND REVENGE. A PRELUDE IN RHYME.": "Jest, Ruse and Revenge: A Prelude in Rhyme"}
    for h in list(d.heads()):
        t = norm(h.get_text(" "))
        if t.startswith("PREFACE TO THE SECOND"):
            d.set(h, "Preface to the Second Edition")
        elif t in names:
            d.set(h, names[t])
        elif re.match(r"\d+\.", t):
            d.set(h, t.rstrip(".") if re.fullmatch(r"\d+\.", t) else t.rstrip("."), "h3")
        else:
            d.set(h, titled(t).replace("'", "’"), "h3")
    d.notes(pairs)


def what_is_man(d):
    pairs = bare(ref_notes(d, "a[href^='#fn']"))
    d.before(d.head("WHAT IS MAN?", 1))
    for h in list(d.heads()):
        t = norm(h.get_text(" "))
        if t.startswith(("In the appendix to", "Interlaken", "Bayreuth")) or t == "THE END":
            if t == "THE END":
                h.extract()
            else:
                h.name, h.attrs = "p", {}
        elif h.name == "h4":  # the matter of each part of the dialogue
            h.name, h.attrs = "p", {}
        elif h.name == "h3":
            d.set(h, t if re.fullmatch("[IVXL]+", t) else titled(t), "h3")
        else:
            d.set(h, titled(t).replace("-point", "-Point"))
    d.notes(pairs)


def woman_and_labour(d):
    d.before(d.head("Introduction."))
    for h in d.heads():
        t = norm(h.get_text(" ")).rstrip(".")
        m = re.match(r"Chapter ([IVX]+)\. (.*)", t)
        d.set(h, f"{m[1]}. {titled(m[2]).replace('(continued)', '(Continued)')}" if m else t)


def woman_and_the_new_race(d):
    for p in d.s.body.find_all("p", string=re.compile("End of Project Gutenberg")):
        p.extract()
    start = next(h for h in d.heads() if norm(h.get_text(" ")) == "CHAPTER I")
    pre = d.head("PREFACE")
    toc = next(h for h in d.heads() if norm(h.get_text(" ")) == "CONTENTS")
    cut(d, toc, start)
    d.before(pre)
    d.set(pre, "Preface by Havelock Ellis")
    for h in list(d.heads())[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IVXL]+) ?(.*)", t)
        if m:
            name = m[2]
            if not name:
                q = h.find_next(HEADS)
                name = norm(q.get_text(" "))
                q.extract()
            d.set(h, f"{m[1]}. {titled(name).replace('Birth-control', 'Birth-Control')}")
        elif t.startswith("Section 1142") or t.startswith("HAVELOCK"):
            h.name, h.attrs = "p", {}
        else:
            d.set(h, titled(t.rstrip(":")), "h3")


def amazons(d):
    pictures(d, skip="cover|map")
    pairs = bare(ref_notes(d, "a[href^='#fn']"))
    d.before(d.head("AN APPRECIATION"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"Chapter ([IVX]+)\. (.*)", t)
        d.set(h, f"{m[1]}. {titled(m[2])}" if m else {"AN APPRECIATION": "An Appreciation by Charles Darwin"}.get(t) or titled(t))
    d.notes(pairs)


def freud_leonardo(d):
    pictures(d, skip="cover|colophon|cbs")
    pairs = ref_notes(d, "a.fnanchor")
    d.after(d.head("FOOTNOTES"))
    d.before(d.head("I", 1) if norm(d.head("I").get_text()) != "I" else d.head("I"))
    for h in d.heads():
        d.set(h, "Chapter " + norm(h.get_text(" ")))
    d.notes(pairs)


def school_and_society(d):
    pictures(d, skip="cover|logo")
    pairs = ref_notes(d, "a[href^='#f']")
    cut(d, d.head("CONTENTS"), d.head("PUBLISHER"))
    d.after(d.head("TRANSCRIBER"))
    d.before(d.head("PUBLISHER"))
    for h in d.heads():
        t = re.sub(r"\s*\[\d+\]$", "", norm(h.get_text(" ")))
        m = re.match(r"([IVX]+) (.*)", t)
        d.set(h, f"{m[1]}. {titled(m[2])}" if m else titled(t))
    d.notes(pairs)


def winds_of_doctrine(d):
    for x in d.s.select("img"):
        x.decompose()
    pairs = ref_notes(d, "a.fnanchor")
    d.before(next(h for h in d.heads() if norm(h.get_text(" ")) == "I"))
    for h in list(d.heads()):
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if h.name == "h2":
            q = h.find_next("h3")
            d.set(h, f"{t}. {titled(q.get_text(' '))}")
            q.extract()
        elif t.startswith("FOOTNOTES"):
            h.extract()
        else:
            d.set(h, titled(t), "h3")
    d.notes(pairs)


def political_ideals(d):
    pairs = paragraph_notes(d)
    d.before(d.head("Chapter I:"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"Chapter ([IVX]+): (.*)", t)
        d.set(h, f"{m[1]}. {m[2]}" if m else t, "h2" if m else "h3")
    d.notes(pairs)


def reconstruction(d):
    for x in d.s.select("img"):
        x.decompose()
    d.after(d.head("INDEX"))
    pre = d.head("PREFATORY NOTE")
    cut(d, d.head("CONTENTS"), next(h for h in d.heads() if norm(h.get_text(" ")) == "CHAPTER I"))
    d.before(pre)
    d.set(pre, "Prefatory Note")
    for h in list(d.heads())[1:]:
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            q = h.find_next(HEADS)
            d.set(h, f"{t.split()[1]}. {titled(q.get_text(' '))}")
            q.extract()
        else:
            print("  heading:", t)


def time_and_free_will(d):
    pictures(d, skip="cover|logo")
    pairs = ref_notes(d, "a.fnanchor")
    for x in d.s.select(".sidenote"):
        x.decompose()
    d.after(d.head("INDEX"))
    pre = d.head("TRANSLATOR'S PREFACE")
    cut(d, d.head("BIBLIOGRAPHY"), d.head("AUTHOR'S PREFACE"))
    cut(d, d.head("CONTENTS"), next(h for h in d.heads() if norm(h.get_text(" ")) == "CHAPTER I"))
    d.before(pre)
    for h in list(d.heads()):
        if h.parent is None:
            continue
        t = norm(h.get_text(" "))
        if t.startswith("CHAPTER"):
            q = h.find_next(HEADS)
            r = q.find_next(HEADS)
            name = titled(re.sub(r"\[\d+\]", "", norm(q.get_text(" "))))
            if r is not None and r.name == "h5" and not norm(r.get_text(" ")).startswith("CHAPTER"):
                name += ": " + titled(r.get_text(" "))
                r.extract()
            q.extract()
            d.set(h, f"{t.split()[1]}. {name}")
        else:
            d.set(h, titled(t).replace("'", "’"))
    d.notes(pairs)


BOOKS = {"common-sense": (147, common_sense), "utopia": (2130, utopia), "the-confessions-of-saint-augustine": (3296, augustine),
         "poetics": (6763, poetics), "utilitarianism": (11224, utilitarianism), "pensees": (18269, pensees),
         "the-interpretation-of-dreams": (66048, dreams), "as-a-man-thinketh": (4507, thinketh),
         "how-to-live-on-24-hours-a-day": (2274, bennett), "de-profundis": (921, profundis),
         "the-autobiography-of-charles-darwin": (2010, darwin), "the-crowd": (445, crowd),
         "my-bondage-and-my-freedom": (202, bondage), "the-narrative-of-sojourner-truth": (1674, truth),
         "the-science-of-getting-rich": (59844, rich), "areopagitica": (608, areopagitica),
         "bushido": (12096, bushido), "notes-on-nursing": (17366, nursing), "ethics": (3800, ethics),
         "democracy-in-america": (815, tocqueville), "critique-of-pure-reason": (4280, kant),
         "extraordinary-popular-delusions": (24518, mackay),
         "the-autobiography-of-benvenuto-cellini": (4028, cellini), "the-natural-history-of-selborne": (1408, selborne),
         "on-heroes-hero-worship-and-the-heroic-in-history": (1091, heroes), "the-renaissance": (2398, renaissance),
         "discourse-on-the-method": (59, method), "an-essay-on-the-principle-of-population": (4239, population),
         "the-bhagavad-gita": (2388, gita), "the-dhammapada": (2017, dhammapada), "the-descent-of-man": (2300, descent),
         "on-war": (1946, on_war), "politics": (6762, politics), "the-common-law": (2449, common_law),
         "letters-on-england": (2445, letters_england), "eighty-years-and-more": (11982, eighty), "plutarchs-lives": (674, plutarch),
         "the-republic": (1497, republic), "symposium": (1600, symposium), "the-trial-and-death-of-socrates": (1642, socrates),
         "anabasis": (1170, anabasis), "the-french-revolution": (1301, french_revolution), "the-golden-bough": (3623, golden_bough),
         "second-treatise-of-government": (7370, locke), "a-general-introduction-to-psychoanalysis": (38219, psychoanalysis),
         "the-confessions-of-jean-jacques-rousseau": (3913, rousseau), "the-malay-archipelago": (2530, malay),
         "the-conquest-of-peru": (1209, peru), "a-short-history-of-the-world": (35461, short_history),
         "reminiscences-of-a-stock-operator": (60979, stock_operator), "the-kybalion": (14209, kybalion),
         "studies-in-pessimism": (10732, pessimism), "memoirs-of-general-william-t-sherman": (4361, sherman),
         "dream-psychology": (15489, dream_psychology), "creative-evolution": (26163, creative_evolution), "laughter": (4352, laughter),
         "on-the-nature-of-things": (785, lucretius), "the-wars-of-the-jews": (2850, josephus), "the-compleat-angler": (683, angler),
         "sesame-and-lilies": (1293, sesame), "the-essays-of-elia": (10343, elia),
         "letters-from-an-american-farmer": (4666, american_farmer), "american-notes": (675, american_notes),
         "the-conduct-of-life": (39827, conduct), "abraham-lincoln": (18379, charnwood),
         "the-principles-of-scientific-management": (6435, scientific), "eothen": (282, eothen),
         "the-game-of-life-and-how-to-play-it": (74878, game_of_life), "the-life-of-samuel-johnson": (1564, johnson),
         "the-reign-of-tiberius": (7959, tacitus), "the-world-i-live-in": (27683, world_i_live_in), "totem-and-taboo": (41214, totem),
         "psychopathology-of-everyday-life": (67332, everyday), "crystallizing-public-opinion": (61364, bernays),
         "ecce-homo": (52190, ecce_homo), "the-birth-of-tragedy": (51356, tragedy), "the-twilight-of-the-idols": (52263, twilight),
         "dialogues-concerning-natural-religion": (4583, natural_religion), "the-power-of-concentration": (1570, concentration),
         "talks-to-teachers": (16287, talks_to_teachers), "essays-francis-bacon": (575, bacon),
         "random-reminiscences-of-men-and-events": (17090, rockefeller), "miracle-mongers-and-their-methods": (435, houdini),
         "mont-saint-michel-and-chartres": (4584, mont_saint_michel),
         "how-we-think": (37423, how_we_think),
         "the-will-to-believe": (26659, will_to_believe),
         "the-wisdom-of-life": (10741, wisdom_of_life),
         "groundwork-of-the-metaphysics-of-morals": (5682, groundwork),
         "emile": (5427, emile),
         "the-new-atlantis": (2434, new_atlantis),
         "grace-abounding": (654, grace_abounding),
         "apologia-pro-vita-sua": (19690, apologia),
         "cape-cod": (34392, cape_cod),
         "the-maine-woods": (42500, maine_woods),
         "travels-in-alaska": (7345, travels_in_alaska),
         "the-story-of-my-boyhood-and-youth": (18359, boyhood_and_youth),
         "the-shame-of-the-cities": (54710, shame_of_the_cities),
         "behind-the-scenes": (24968, keckley),
         "indian-boyhood": (337, indian_boyhood),
         "the-soul-of-the-indian": (340, soul_of_the_indian),
         "the-life-of-the-spider": (1887, life_of_the_spider),
         "the-life-of-the-bee": (4511, life_of_the_bee),
         "the-expression-of-the-emotions": (1227, expression_of_the_emotions),
         "the-influence-of-sea-power-upon-history": (13529, sea_power),
         "a-diary-from-dixie": (60908, diary_from_dixie),
         "recollections-and-letters-of-general-robert-e-lee": (2323, general_lee),
         "voltaires-philosophical-dictionary": (18569, voltaire_dictionary),
         "a-modest-proposal": (1080, modest_proposal),
         "a-tale-of-a-tub": (4737, tale_of_a_tub),
         "the-praise-of-folly": (9371, praise_of_folly),
         "walking": (1022, one_piece("Walking", False)),
         "stickeen": (11673, one_piece("Stickeen", False)),
         "intentions": (887, intentions),
         "the-soul-of-man-under-socialism": (1017, soul_of_man),
         "timaeus": (1572, timaeus),
         "the-eighteenth-brumaire-of-louis-bonaparte": (1346, brumaire),
         "three-contributions-to-the-theory-of-sex": (14969, three_contributions),
         "group-psychology-and-the-analysis-of-the-ego": (35877, group_psychology),
         "the-promised-land": (20885, promised_land),
         "the-making-of-an-american": (6125, riis),
         "the-seven-lamps-of-architecture": (35898, seven_lamps),
         "our-national-parks": (60929, national_parks),
         "religio-medici": (586, religio_medici),
         "the-journal-of-a-tour-to-the-hebrides": (6018, hebrides),
         "the-frontier-in-american-history": (22994, frontier),
         "the-meaning-of-truth": (5117, meaning_of_truth),
         "the-mason-bees": (2884, fabre_chapters),
         "the-life-of-the-fly": (3422, fabre_chapters),
         "the-upanishads": (3283, upanishads),
         "past-and-present": (26159, past_and_present),
         "novum-organum": (45988, novum_organum),
         "prolegomena-to-any-future-metaphysics": (52821, prolegomena),
         "the-world-as-will-and-idea": (38427, world_as_will),
         "kokoro": (8882, kokoro),
         "the-mountains-of-california": (10012, mountains_of_california),
         "the-yosemite": (7091, yosemite),
         "a-thousand-mile-walk-to-the-gulf": (60749, thousand_mile_walk),
         "discourse-on-the-origin-of-inequality": (11136, inequality),
         "protagoras": (1591, dialogue("Protagoras")),
         "phaedrus": (1636, dialogue("Phaedrus")),
         "meno": (1643, dialogue("Meno")),
         "gorgias": (1672, dialogue("Gorgias")),
         "theaetetus": (1726, dialogue("Theaetetus")),
         "a-journey-to-the-western-islands-of-scotland": (2064, western_islands),
         "the-civilization-of-the-renaissance-in-italy": (2074, burckhardt),
         "anarchism-and-other-essays": (2162, goldman),
         "ancient-law": (22910, ancient_law),
         "the-idea-of-a-university": (24526, newman),
         "history-of-florence": (2464, florence),
         "the-analysis-of-mind": (2529, analysis_of_mind),
         "mysticism-and-logic": (25447, mysticism_and_logic),
         "the-history-of-herodotus": (2707, herodotus),
         "what-i-saw-in-america": (27250, chesterton_america),
         "prison-memoirs-of-an-anarchist": (34406, berkman),
         "the-gospel-of-buddha": (35895, gospel_of_buddha),
         "the-journal-of-john-woolman": (37311, woolman),
         "the-dawn-of-day": (39955, dawn_of_day),
         "socialism-utopian-and-scientific": (39257, engels),
         "the-principles-of-human-knowledge": (4723, berkeley_principles),
         "three-dialogues-between-hylas-and-philonous": (4724, berkeley_dialogues),
         "the-battle-of-the-books": (623, battle_of_the_books),
         "biographia-literaria": (6081, biographia),
         "the-life-of-charlotte-bronte": (1827, charlotte_bronte),
         "the-life-of-nelson": (947, southey_nelson),
         "the-spirit-of-the-age": (11068, spirit_of_the_age),
         "the-story-of-my-heart": (2317, story_of_my_heart),
         "wake-robin": (35712, wake_robin),
         "english-traits": (39862, english_traits),
         "army-life-in-a-black-regiment": (6764, army_life),
         "considerations-on-representative-government": (5669, representative_government),
         "laws": (1750, plato_laws),
         "parmenides": (1687, dialogue("Parmenides")),
         "sophist": (1735, dialogue("Sophist")),
         "cratylus": (1616, cratylus),
         "ecclesiastical-history-of-the-english-people": (38326, bede),
         "on-friendship-and-on-old-age": (2808, cicero_friendship),
         "proposed-roads-to-freedom": (690, roads_to_freedom),
         "perpetual-peace": (50922, perpetual_peace),
         "thoughts-on-art-and-life": (29904, art_and_life),
         "a-theologico-political-treatise": (989, theologico_political),
         "following-the-equator": (2895, following_the_equator),
         "glimpses-of-unfamiliar-japan": (8130, unfamiliar_japan),
         "the-common-reader": (64457, common_reader),
         "studies-in-classic-american-literature": (60547, classic_american),
         "the-autocrat-of-the-breakfast-table": (751, autocrat),
         "the-advancement-of-learning": (5500, advancement),
         "cyropaedia": (2085, cyropaedia),
         "the-red-record": (14977, red_record),
         "domestic-manners-of-the-americans": (10345, domestic_manners),
         "devotions-upon-emergent-occasions": (23772, donne_devotions),
         "letters-of-a-javanese-princess": (34647, javanese),
         "germany-and-agricola": (7524, germany_and_agricola)}

# Slips of the transcription, put right: (what the file has, what the book has).
# For the Three Dialogues, after A. C. Fraser's edition of Berkeley's works (1901).
SLIPS = {
    "the-yosemite": [("estatblished", "established"), ("examplified", "exemplified")],
    "the-mountains-of-california": [("polytriclium", "polytrichum"), ("spirsea", "spiræa")],
    "the-gospel-of-buddha": [("Paul Cams", "Paul Carus"), ("Kapliavatthu", "Kapilavatthu"), ("attended by bis retinue", "attended by his retinue"),
                             ("immaterial fife", "immaterial life"), ("ailmemts", "ailments")],
    "socialism-utopian-and-scientific": [("remorsely", "remorselessly")],
    "the-principles-of-human-knowledge": [("sucession", "succession"), ("whatever arguments be may think", "whatever arguments he may think")],
    "the-battle-of-the-books": [("paxodoxical", "paradoxical"), ("curœ", "curæ"), ("accuunt", "acuunt")],
    "biographia-literaria": [("assigu’d", "assign’d"), ("The absense of", "The absence of")],
    "the-life-of-charlotte-bronte": [("poui mieux", "pour mieux"), ("le brusqne", "le brusque")],
    "the-life-of-nelson": [("enloying", "enjoying")],
    "the-spirit-of-the-age": [("prefessional", "professional")],
    "wake-robin": [("amid the brunches", "amid the branches")],
    "army-life-in-a-black-regiment": [("Such saluations", "Such salutations"), ("drifted byl", "drifted by!"), ("llth Mass.", "11th Mass."), ("voice at once. |", "voice at once."), ("beneath the f trees", "beneath the trees"), ("carried, I if I remember", "carried, if I remember"), ("ten | pounds", "ten pounds")],
    "considerations-on-representative-government": [("acquiese", "acquiesce")],
    "proposed-roads-to-freedom": [("5 pound sworth", "5 pounds worth")],
    "a-theologico-political-treatise/990": [("high- priesthood", "high-priesthood")],
    "a-theologico-political-treatise/991": [("sovereignity", "sovereignty")],
    "glimpses-of-unfamiliar-japan": [("pilgrimsh—", "pilgrims—")],
    "glimpses-of-unfamiliar-japan/8133": [("dlealer", "dealer"), ("the modem formula", "the modern formula"), ("without shado—", "without shadow—")],
    "following-the-equator": [("overbpard", "overboard"), ("was the noisest", "was the noisiest")],
    "studies-in-classic-american-literature": [("American wav of", "American way of"), ("seemed reselved into", "seemed resolved into"), ("Hissing melodions", "Hissing melodious")],
    "the-autocrat-of-the-breakfast-table": [("that uchanging", "that unchanging")],
    "the-advancement-of-learning": [("commendation of povery", "commendation of poverty")],
    "devotions-upon-emergent-occasions": [("infecitious", "infectious")],
    "cyropaedia": [("balwark", "bulwark")],
    "the-red-record": [("dispoiled", "despoiled"), ("white villians", "white villains"), ("colered men", "colored men"), ("the obloque of", "the obloquy of")],
    "domestic-manners-of-the-americans": [("the moutains", "the mountains"), ("acquaninted", "acquainted")],
    "english-traits": [("chtêma es aei", "ktêma es aei")],
    "germany-and-agricola": [("all Lopes of mercy", "all hopes of mercy"), ("Hot only, then", "Not only, then"), ("Pie himself then", "He himself then")],
    "the-civilization-of-the-renaissance-in-italy": [("prevading", "pervading")],
    "the-idea-of-a-university": [("parodoxes", "paradoxes")],
    "discourse-on-the-origin-of-inequality": [("et quoe modo", "et quæ modo"), ("gravidoeque", "gravidæque")],
    "three-dialogues-between-hylas-and-philonous": [
        ("alas I we know", "alas! we know"), ("vegetable bodies I How", "vegetable bodies! How"), ("parts of the whole I And", "parts of the whole! And"), ("universal Cause of an things", "universal Cause of all things"),
        ("what it was delude time", "what it was deluded me all this time"),
        ("sweetness at were not particular sorts of pleasure and pain; to which simply, that they were",
         "sweetness and bitterness, were not particular sorts of pleasure and pain; to which I answered simply, that they were"),
        ("are pleasures or pair existing in the external objects", "are pleasures or pains; but not as existing in the external objects"),
        ("undulatory motion the air", "undulatory motion in the air"), ("distinction, by answer I gave", "distinction, by the answer I gave"),
        ("happening in the burnouts of the", "happening in the humours of the"), ("PHIL. Howl is light", "PHIL. How! is light"),
        ("ten or a hundred times greater than another. Doth", "ten or a hundred times greater than at another. Doth"), ("PHIL. Howl Is there", "PHIL. How! Is there"),
        ("in vain to longer. Colours", "in vain to stand out any longer. Colours"), ("derogate, the reality", "derogate anything from the reality"),
        ("great, uneven, and regular", "great, uneven, and angular"), ("body be at the same time very swift", "body be at the same time both very swift"),
        ("find myself relapsing", "find myself still relapsing"), ("new kind of individual, the endless number of confusion", "new kind or individual, the endless number or confusion"),
        ("clearly; and own the proof", "clearly; and I own the proof"), ("What I can anything", "What! can anything"),
        ("orbs of fight", "orbs of light"), ("have all existence distinct", "have an existence distinct"), ("latter are called RED THINGS", "latter are called REAL THINGS"),
        ("I would gladly bear it", "I would gladly hear it"), ("reason, from aft other", "reason, from all other"), ("in whom \"we five, and move", "in whom \"we live, and move")],
}

BOOKS.update({"memorabilia": (1177, dakyns("BOOK I")), "hellenica": (1174, dakyns("BOOK I")), "philebus": (1744, dialogue("Philebus")),
              "statesman": (1738, dialogue("Statesman")), "rural-rides": (34238, rural_rides), "why-men-fight": (55610, why_men_fight),
              "our-knowledge-of-the-external-world": (37090, external_world), "eugenics-and-other-evils": (25308, eugenics),
              "tremendous-trifles": (8092, chesterton_essays("PREFACE")), "all-things-considered": (11505, chesterton_essays("THE CASE FOR")),
              "twelve-types": (12491, twelve_types), "books-and-characters": (12478, books_and_characters), "the-montessori-method": (39863, montessori),
              "in-ghostly-japan": (8128, ghostly_japan), "on-the-sublime": (17957, on_the_sublime), "southern-horrors": (14975, southern_horrors),
              "fighting-france": (4550, fighting_france), "birds-and-poets": (5177, birds_and_poets), "the-life-of-st-teresa": (8120, teresa),
              "the-bible-in-spain": (415, bible_in_spain), "pictures-from-italy": (650, pictures_from_italy)})

BOOKS.update({"reflections-or-sentences-and-moral-maxims": (9105, maxims), "the-story-of-a-soul": (16772, story_of_a_soul),
              "revelations-of-divine-love": (52958, julian), "alarms-and-discursions": (9656, alarms),
              "the-characters-of-theophrastus": (58242, theophrastus), "human-all-too-human": (51935, human_all_too_human),
              "the-joyful-wisdom": (52881, joyful_wisdom), "what-is-man-and-other-essays": (70, what_is_man),
              "woman-and-labour": (1440, woman_and_labour), "woman-and-the-new-race": (8660, woman_and_the_new_race),
              "the-naturalist-on-the-river-amazons": (2440, amazons), "leonardo-da-vinci": (34300, freud_leonardo),
              "the-school-and-society": (53910, school_and_society), "winds-of-doctrine": (17771, winds_of_doctrine),
              "political-ideals": (4776, political_ideals), "reconstruction-in-philosophy": (40089, reconstruction),
              "time-and-free-will": (56852, time_and_free_will)})

def shaped(d, first, last=None, rules=(), notes=None, clean=False, main=("h1", "h2"), keep=False):
    """Start at the heading `first`, stop at `last`, and give every heading its level and title.

    rules: (regex, None to drop the heading | title | function of the match); a title that begins "3:" is a subhead.
    """
    pairs = ref_notes(d, notes) if notes else []
    if notes:
        again(d, notes, pairs)
    if clean:
        bare(pairs)
    if last:
        d.after(d.head(last))
    d.before(d.head(first) if isinstance(first, str) else first)
    for h in list(d.heads()):
        t = norm(h.get_text(" "))
        for rx, to in rules:
            m = re.match(rx, t, re.I)
            if m:
                to = to(m) if callable(to) else to
                if to is None:
                    h.extract()
                elif to.startswith("3:"):
                    d.set(h, to[2:], "h3")
                elif to == "p":
                    h.name, h.attrs = "p", {}
                else:
                    d.set(h, to)
                break
        else:
            d.set(h, t if keep else titled(t).replace("'", "’"), "h2" if h.name in main else "h3")
    d.notes([x for x in pairs if x[0].find_parent("body") is not None])


def number_over_title(d, last=r"."):
    """A heading "CHAPTER IV" takes the title from the heading under it."""
    for h in list(d.heads()):
        m = re.fullmatch(r"CHAPTER ([IVXL]+)\.?(\*?)\.?", norm(h.get_text(" "))) if h.parent is not None else None
        if m:
            q = h.find_next(HEADS)
            d.set(h, f"{m[1]}{m[2]}. {titled(q.get_text(' '))}".replace("'", "’"))
            q.extract()


def again(d, sel, pairs):
    """A second call to the same note loses its mark."""
    marks = {id(a) for a, _ in pairs}
    for a in list(d.s.body.select(sel)):
        if id(a) not in marks and not a.find_parent(class_="footnote"):
            a.extract()


def no_pictures(d):
    for x in d.s.select("img"):
        if not x.decomposed:
            x.decompose()


def judgement(d):
    s3 = lambda m: "3:" + titled(re.sub(r" \d+(?= |$)", "", m[0])).replace("viz. A", "viz. a")
    shaped(d, "EDITOR’S INTRODUCTION", "WORKS ON PHILOSOPHY", [
        ("EDITOR’S INTRO", "Editor’s Introduction by J. H. Bernard"), ("GLOSSARY", "Glossary of Kant’s Philosophical Terms"),
        (r"(THE CRITIQUE OF JUDGEMENT|PART I+ .*|FIRST DIVISION ANALYTIC OF THE AESTH.*)$", None),
        ("FIRST BOOK", "Part I: Analytic of the Beautiful"), ("SECOND BOOK", "Part I: Analytic of the Sublime"),
        ("SECOND DIVISION DIALECTIC OF THE AESTH", "Part I: Dialectic of the Aesthetical Judgement"),
        ("FIRST DIVISION ANALYTIC OF THE TEL", "Part II: Analytic of the Teleological Judgement"),
        ("SECOND DIVISION DIALECTIC OF THE TEL", "Part II: Dialectic of the Teleological Judgement"),
        ("METHODOLOGY", "Part II: Methodology of the Teleological Judgement"),
        (r"§ \d+\..*", lambda m: "3:" + re.sub(r"(?<=[a-z”])[ .]*\d+$", "", m[0]).rstrip(".")),
        (r"([AB])\.— (.*)", lambda m: f"3:{m[1]}. {m[2]}"),
        (r"DEDUCTION OF.*", "3:Deduction of [Pure] Aesthetical Judgements"),
        (r"(FIRST|SECOND|THIRD|FOURTH) MOMENT.*|EXPLANATION OF.*|GENERAL REMARK.*|Remark.*", s3),
    ], "a.fnanchor")


def sense_of_beauty(d):
    pictures(d, skip="cover")
    P = [p for p in d.s.body.find_all("p")]
    pre = next(p for p in P if norm(p.get_text()) == "PREFACE")
    part = None
    for p in P[P.index(pre):]:
        t = norm(p.get_text(" "))
        nxt = p.find_next("p")
        if t in ("PREFACE", "INTRODUCTION", "FOOTNOTES"):
            d.set(p, titled(t))
        elif re.fullmatch("PART [IV]+", t):
            part = t.replace("PART", "Part")
            p.extract()
        elif part:
            d.set(p, f"{part}. {titled(t)}")
            part = None
        elif t == "Conclusion.":
            d.set(p, "3:Conclusion"[2:], "h3")
        elif nxt is not None and p.find("i") and len(t) < 160 and re.match(r"\s*§\s*\d+", nxt.get_text()):
            d.set(p, t.rstrip(".").replace("differetia", "differentia"), "h3")
    pairs = bare(ref_notes(d, "a[href^='#note']"))
    d.after(d.head("Footnotes"))
    d.before(d.head("Preface"))
    d.notes(pairs)


def unspoken(d):
    greek(d, {"Theou logos": "Θεοῦ λόγος", "niothesia": "υἱοθεσία", "uiothesia": "υἱοθεσία", "viothesia": "υἱοθεσία", "thetos": "θετός", "embrimaomai": "ἐμβριμάομαι"})
    first = d.head("THE CHILD IN THE MIDST", 1)
    d.before(first)
    part = "First Series"
    for x in list(d.s.body.find_all("p")):  # the third dedication: tools/unspoken-sermons/front-matter.json
        if re.match(r"Sun and wind and rain, the Lord|BORDIGHERA:|January 1885", norm(x.get_text(" "))):
            x.extract()
    for h in list(d.heads()):
        t = norm(h.get_text(" "))
        m = re.match(r"UNSPOKEN SERMONS SERIES (TWO|THREE)", t)
        if m:
            part = {"TWO": "Second Series", "THREE": "Third Series"}[m[1]]
            h.extract()
        elif re.match("END OF|THESE ALSO|TO MY WIFE|CORAGGIO", t):
            h.extract()
        else:
            d.set(h, titled(t).replace("'", "’"))
            if part:
                x = d.s.new_tag("h3")
                x.string = part
                h.insert_after(x)
                part = None
    d.notes(bracket_notes(d))


def pushing(d):
    pictures(d, skip="cover")
    for s in list(d.s.body.find_all(string=re.compile("Transcriber"))):
        s = s.replace_with(NavigableString(re.sub(r"\s*\[Transcriber's\s+note:\s+[^\]]*\]", "", str(s))))
    caps = "House in which|Ulysses S|William E|John Wan|Jane Add|Thomas Alva|Henry Ward|Lincoln study|Marshall F|Joseph Jeff|Theodore R|Helen K|William McK|Julia W|Mark Twain|Orison"
    d.before(d.head("FOREWORD"))
    cut(d, d.head("CONTENTS"), d.head("CHAPTER I"))
    for h in list(d.heads()):
        if re.match(caps, norm(h.get_text(" "))):
            h.extract()
    number_over_title(d)
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t == "FOREWORD":
            d.set(h, "Foreword")
        elif h.name != "h2":
            d.set(h, titled(t).replace("'", "’"), "h3")


def drop_from(d, rx):
    """The printer's line, advertisements, or transcriber's list after the last page of the text."""
    x = next(x for x in d.s.body.find_all(["p", "div"]) if re.match(rx, norm(x.get_text(" "))))
    for y in [*x.find_all_next(True), x]:
        if y.parent is not None and not (y.find("h2") or y.find_parent(class_="footnote") or "footnote" in (y.get("class") or []) or y.select(".footnote")):
            y.extract()


def curious_myths(d):
    pictures(d, skip="cover|title")
    for x in d.s.select("span.dropcap"):  # "WHO, that has looked": the first word was printed in capitals
        n = x.next_sibling
        if isinstance(n, NavigableString):
            n.replace_with(NavigableString(re.sub(r"^[A-Z]+", lambda m: m[0].lower(), str(n))))
    drop_from(d, r"THE END\.$")
    shaped(d, "The Wandering Jew", None, [("FOOTNOTE", None), ("THE CRAFTY HARE", "3:The Crafty Hare"), ("CONTENTS", None)], "a.fnanchor")


def gradiva(d):
    for x in d.s.find_all(["p", "div"]):
        if re.match("(Printed in Great Britain by )?UNWIN BROTHERS|Printed in Great Britain by$|THE END$", norm(x.get_text(" "))):
            x.extract()
    f = d.head("[Footnotes]")
    for x in d.s.select("div[id^='f']"):
        if re.fullmatch(r"f\d+", x["id"]):
            x.find_parent("tr").attrs = {"class": "footnote", "id": x["id"]}
            x.decompose()
    pairs = bare(ref_notes(d, "a.fn"))
    d.after(f)
    d.before(d.head("PREFACE"))
    cut(d, d.head("CONTENTS"), d.head("INTRODUCTION"))
    names = {"PREFACE": "Translator’s Preface", "INTRODUCTION": "Introduction by G. Stanley Hall", "GRADIVA": "Gradiva: A Pompeiian Fancy, by Wilhelm Jensen",
             "DELUSION AND DREAM": "Delusion and Dream in Wilhelm Jensen’s Gradiva"}
    for h in list(d.heads()):
        t = norm(h.get_text(" "))
        d.set(h, names.get(t, t), "h2" if t in names else "h3")
    d.notes(pairs)


def case_of_wagner(d):
    for dt in d.s.select("dl.tei-list-footnotes dt"):
        dd = dt.find_next("dd")
        box = d.s.new_tag("div", attrs={"class": "footnote", "id": dt.find("a")["id"]})
        q = d.s.new_tag("p")
        for x in list(dd.contents):
            q.append(x.extract())
        box.append(q)
        dt.find_parent("dl").insert_before(box)
        dd.extract()
        dt.extract()
    pairs = bare(ref_notes(d, "a[href^='#note_']"))
    d.after(d.head("Footnotes"))
    d.before(d.head("Translator's Preface"))
    for s in list(d.s.body.find_all(string=re.compile(r"\[pg [xivl\d]+\]"))):
        s.replace_with(NavigableString(re.sub(r"\[pg [xivl\d]+\]", "", str(s))))
    book = None
    for h in list(d.heads()):
        t = re.sub(r" \d$", "", norm(h.get_text(" "))).rstrip(".")
        if t.startswith("The Case Of Wagner"):
            book = "The Case of Wagner"
            h.extract()
        elif t == "Nietzsche contra Wagner":
            book = t
            h.extract()
        elif t.startswith("Selected Aphorisms"):
            d.set(h, "Selected Aphorisms from Nietzsche’s Retrospect of His Years of Friendship with Wagner")
            book = "aph"
        elif book is None:
            d.set(h, titled(t).replace("'", "’"))
        elif re.fullmatch(r"\d+", t) or book == "aph":
            d.set(h, t.strip("() ").rstrip(".").replace("'", "’"), "h2" if book == "The Case of Wagner" and h.name == "h2" else "h3")
            if h.name == "h2":
                d.set(h, "The Case of Wagner: " + t)
        else:
            d.set(h, f"{book}: {titled(t)}")
    d.notes(pairs)


def bergson_dreams(d):
    no_pictures(d)
    shaped(d, "INTRODUCTION", None, [("INTRO", "Introduction by Edwin E. Slosson"), ("FOOTNOTE", None)], "a.fnanchor")


def emerson_nature(d):
    ps = [p for p in d.s.body.find_all("p")]
    start = [p for p in ps if norm(p.get_text()) == "INTRODUCTION."][-1]
    n = None
    for p in ps[ps.index(start):]:
        t = norm(p.get_text(" "))
        m = re.fullmatch(r"CHAPTER ([IV]+)\.", t)
        if t == "INTRODUCTION.":
            d.set(p, "Introduction")
        elif t == "CHAPTER I.":
            d.set(p, "I. Nature")
        elif m:
            n = m[1]
            p.extract()
        elif n and t and t.isupper():
            d.set(p, f"{n}. {titled(t)}")
            n = None
        elif t == "NATURE.":
            p.extract()
    d.before(d.head("Introduction"))


def rights_of_men(d):
    first = d.head("ADVERTISEMENT")
    shaped(d, first, None, [("A LETTER TO", "A Letter to the Right Honourable Edmund Burke")], "a[href^='#f']", clean=True)


def family_origin(d):
    no_pictures(d)
    shaped(d, "TRANSLATOR'S PREFACE", None, [
        ("FOOTNOTE", None), ("THE ORIGIN OF THE FAMILY$", None), ("TRANSLATOR", "Translator’s Preface"), ("AUTHOR'S PREFACE TO THE FIRST", "Preface to the First Edition, 1884"),
        ("AUTHOR'S PREFACE TO THE FOURTH", "Preface to the Fourth Edition, 1891"),
        (r"CHAPTER ([IVX]+)\. (.*)", lambda m: f"{m[1]}. {titled(m[2])}"), (r"([IVX\d]+)\. (.*)", lambda m: f"3:{m[1]}. {titled(m[2])}")], "a.fnanchor")


def ricardo(d):
    for a in d.s.select(".footnote a.fnanchor"):  # a note on a note goes under it with a star
        n = d.s.find(id=a["href"][1:])
        n = n and n.find_parent(class_="footnote")
        home = a.find_parent(class_="footnote")
        if n is None or n is home:
            continue
        for x in n.find_all("a"):
            x.extract()
        n.find("p").insert(0, NavigableString("* "))
        a.replace_with(NavigableString("*"))
        for x in list(n.find_all("p")):
            home.append(x.extract())
        n.extract()
    pairs = ref_notes(d, "a.fnanchor")
    again(d, "a.fnanchor", pairs)
    d.after(d.head("THE END"))
    d.before(d.head("PREFACE"))
    cut(d, d.head("CONTENTS"), d.head("CHAPTER I."))
    number_over_title(d)
    for h in d.heads():
        t = norm(h.get_text(" "))
        if t == "PREFACE.":
            d.set(h, "Preface")
        elif h.name != "h2":
            d.set(h, titled(t).replace("'", "’"), "h3")
    d.notes(pairs)


def god_and_state(d):
    no_pictures(d)
    shaped(d, "Preface to the First", None, [("FOOTNOTE", None), ("PREFACE", "Preface to the First French Edition, by Carlo Cafiero and Élisée Reclus"), ("GOD AND", "God and the State")], "a.fnanchor")


def greek(d, words):
    """Greek that the source gives in Latin letters, set back into Greek."""
    html = d.s.body.decode_contents()

    def one(m):
        k = norm(re.sub(r"<[^>]+>", "", m[1])).rstrip(".")
        if k not in words:
            print("  greek:", k)
        return words.get(k, k) + ("." if norm(re.sub(r"<[^>]+>", "", m[1])).endswith(".") else "")
    html = re.sub(r"\[Greek:\s*([^\]]*)\]", one, html)
    d.s.body.clear()
    for x in list(BeautifulSoup(html, "html.parser").contents):
        d.s.body.append(x.extract())


def counsels(d):
    for s in list(d.s.body.find_all(string=re.compile(r"hanankae\],\[10\]"))):  # the note itself is not in the file
        s.replace_with(NavigableString(str(s).replace("],[10]", "],")))
    greek(d, {"o phronimoz to alupon dioke e ou to aedu": "ὁ φρόνιμος τὸ ἄλυπον διώκει, οὐ τὸ ἡδύ", "oute ti ton anthropinon haxion on megalaes spondaes": "οὔτε τι τῶν ἀνθρωπίνων ἄξιον ὂν μεγάλης σπουδῆς",
              "Gnothi seauton": "γνῶθι σεαυτόν", "all aetoi men tauta theon en gounasi keitai": "ἀλλ’ ἤτοι μὲν ταῦτα θεῶν ἐν γούνασι κεῖται",
              "alla ta men protuchthai easomen achnumenoi per tumhon eni staethessi philon damasntes hanankae": "ἀλλὰ τὰ μὲν προτετύχθαι ἐάσομεν ἀχνύμενοί περ, θυμὸν ἐνὶ στήθεσσι φίλον δαμάσαντες ἀνάγκῃ",
              "hae eudaimonia ton autarchon esti": "ἡ εὐδαιμονία τῶν αὐτάρκων ἐστί", "daimonion": "δαιμόνιον", "heautontimoroumeaeos": "ἑαυτοντιμωρούμενος",
              "ho mae dareis anthropos ou paideuetai": "ὁ μὴ δαρεὶς ἄνθρωπος οὐ παιδεύεται", "sunetos, kratos, tuchu": "σύνεσις, κράτος, τύχη", "lambanon kai didous": "λαμβάνων καὶ διδούς"})
    for x in d.s.body.find_all("i"):  # the file often sets the words between two italic phrases, not the phrases
        s = x.get_text()
        if re.match(r"[\s.,;:—?!]", s) and len(norm(s)) > 1 or len(s) > 90:
            x.unwrap()
    for x in d.s.body.find_all("hr"):
        x.extract()
    pairs = []
    for q in list(d.s.select("p.foot")):
        for x in q.find_all(["a", "br"]):
            x.extract()
        q.smooth()
        m = re.match(r"\s*(\d+)\s*\(\s*\)\s*\[?\s*", q.get_text())
        n = m[1]
        a = next((x for x in q.find_all_previous("a", id=f"noteref-{n}", limit=1)), None)
        if a is None:
            s = next((s for s in q.find_all_previous(string=re.compile(rf"\[{n}\]"), limit=1)), None)
            if s is None:  # its star is lost: the end of the paragraph
                s = next(s for s in q.find_all_previous(string=re.compile(r"\w")) if not norm(s).startswith("Note --") and not s.find_parent(class_="foot"))
                s.replace_with(NavigableString(str(s).rstrip() + f"[{n}]"))
                s = next(iter(q.find_all_previous(string=re.compile(rf"\[{n}\]"), limit=1)))
            a = d.s.new_tag("a")
            u, v = str(s).split(f"[{n}]", 1)
            s.replace_with(NavigableString(u), a, NavigableString(v))
        elif a["id"].endswith(n):
            a["id"] = "done"
        box = d.s.new_tag("div")
        note = d.s.new_tag("p")
        for x in list(q.contents):
            note.append(x.extract())
        S = [x for x in note.find_all(string=True) if x.strip()]
        S[0].replace_with(NavigableString(re.sub(r"^\s*\d+\s*\(\s*\)\s*\[?\s*", "", str(S[0]))))
        S = [x for x in note.find_all(string=True) if x.strip()]
        S[-1].replace_with(NavigableString(re.sub(r"\s*\]\s*$", "", str(S[-1]))))
        box.append(note)
        prev = q.find_previous("p")
        if norm(prev.get_text()).startswith("Note --"):
            prev.extract()
        q.extract()
        pairs.append((a, box))
    order = {id(x): i for i, x in enumerate(d.s.find_all("a"))}
    pairs.sort(key=lambda x: order[id(x[0])])
    d.before(d.head("INTRODUCTION"))
    d.set(d.head("INTRODUCTION"), "Introduction")
    for h in list(d.heads())[1:]:
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IV]+)\. — (.*)", t)
        if m:
            d.set(h, f"{m[1]}. {titled(m[2].strip('—. '))}")
            continue
        m = re.match(r"SECTION (\d+)\.\s*", t)
        if not m:
            h.name, h.attrs = "p", {}
            continue
        rest = h.decode_contents()
        rest = re.sub(r"^\s*(<[^>]+>\s*)*SECTION\s+\d+\.\s*", "", rest)
        x = d.s.new_tag("h3")
        x.string = f"Section {m[1]}"
        h.insert_before(x)
        if norm(BeautifulSoup(rest, "html.parser").get_text()):
            q = BeautifulSoup(f"<p>{rest}</p>", "html.parser").p
            h.replace_with(q)
        else:
            h.extract()
    d.notes(pairs)


def pleasure(d):
    no_pictures(d)
    shaped(d, "EDITORIAL PREFACE", "INDEX", [], "a[href^='#f']", clean=True)


def primitive_man(d):
    pictures(d, skip="cover|logo")
    shaped(d, "PREFACE", None, [("CONTENTS", None), ("NOTES", "Notes"), (r"([IVX]+)\. (.*)", lambda m: f"{m[1]}. {titled(m[2])}")], "a[href^='#f']", clean=True)


def dance_of_life(d):
    no_pictures(d)
    pairs = bare(ref_notes(d, "a[href^='#f']"))
    d.after(d.head("INDEX"))
    d.before(d.head("PREFACE"))
    cut(d, d.head("CONTENTS"), d.head("CHAPTER I"))
    for h in d.heads():
        t = norm(h.get_text(" "))
        m = re.match(r"CHAPTER ([IVX]+) (.*)", t)
        d.set(h, f"{m[1]}. {titled(m[2])}" if m else titled(t) if h.name == "h2" else t, h.name)
    d.notes(pairs)


def mans_place(d):
    pictures(d, skip="cover|illus_00[124]")
    for x in d.s.select("p.title"):
        if norm(x.get_text()) == "FOOTNOTES:":
            x.extract()
    drop_from(d, "Printed by Ballantyne")
    shaped(d, "INTRODUCTION", None, [("HUXLEY.S ESSAYS$", None), ("INTRODUCTION", "Introduction by Sir Oliver Lodge"),
                                     (r"([IVX]+) (.*)", lambda m: f"{m[1]}. {titled(m[2])}")], "a.fnanchor")


def butler_notes(d):
    pictures(d, skip="cover|fps")
    pairs = bare(ref_notes(d, "a.citation"))
    d.after(d.head("Footnotes"))
    d.before(d.head("Preface"))
    cut(d, d.head("Contents"), d.head("Biographical Statement"))
    for h in d.heads():
        t = re.sub(r"^p\. ?\d+ ", "", norm(h.get_text(" "))).replace("'", "’")
        m = re.match(r"([IVX]+) (.*)", t)
        if h.name == "h2":
            d.set(h, f"{m[1]}. {m[2]}" if m else t)
        elif h.name == "h4":
            h.name, h.attrs = "p", {"class": "center"}
        else:
            d.set(h, t, "h3")
    d.notes(pairs)


def jung_theory(d):
    no_pictures(d)
    shaped(d, "INTRODUCTION", "INDEX", [(r"CHAPTER ([IVX]+) (.*)", lambda m: f"{m[1]}. {titled(m[2])}")], "a[href^='#f']", clean=True)


def argonauts(d):
    pictures(d, skip="cover|front|titlepage")
    pairs = bare(ref_notes(d, "a.noteref"))
    for x in d.s.select(".fnarrow"):
        x.extract()
    d.after(d.head("Index"))
    d.before(d.head("Preface"))
    cut(d, d.head("Table of Contents"), d.head("Introduction: The Subject"))
    n = None
    for h in list(d.heads()):
        t = re.sub(r"(?<!No\.) \d{1,2}$", "", norm(h.get_text(" "))).rstrip(".")
        m = re.fullmatch(r"Chapter ([IVXL]+)", t)
        if m:
            n = m[1]
            h.extract()
        elif n:
            d.set(h, f"{n}. {t}")
            n = None
        elif t in ("Preface", "Foreword", "Acknowledgements", "Phonetic Note") or t.startswith("Introduction:"):
            d.set(h, "Preface by Sir James G. Frazer" if t == "Preface" else t)
        else:
            d.set(h, t, "h3")
    d.notes(pairs)


BOOKS.update({"the-critique-of-judgement": (48433, judgement), "the-sense-of-beauty": (26842, sense_of_beauty), "unspoken-sermons": (9057, unspoken),
              "pushing-to-the-front": (21291, pushing), "curious-myths-of-the-middle-ages": (36127, curious_myths), "delusion-and-dream": (44917, gradiva),
              "the-case-of-wagner": (25012, case_of_wagner), "dreams": (20842, bergson_dreams), "nature": (29433, emerson_nature),
              "a-vindication-of-the-rights-of-men": (62757, rights_of_men), "the-origin-of-the-family": (33111, family_origin),
              "on-the-principles-of-political-economy": (33310, ricardo), "god-and-the-state": (36568, god_and_state), "counsels-and-maxims": (10715, counsels),
              "beyond-the-pleasure-principle": (76031, pleasure), "the-mind-of-primitive-man": (71630, primitive_man), "the-dance-of-life": (65714, dance_of_life),
              "mans-place-in-nature": (40257, mans_place), "the-note-books-of-samuel-butler": (6173, butler_notes),
              "the-theory-of-psychoanalysis": (66041, jung_theory), "argonauts-of-the-western-pacific": (55822, argonauts)})


# More of them, found by the writers of the notes: the same pairs, a list per book.
for _slug, _pairs in json.loads((Path(__file__).parent / "slips.json").read_text(encoding="utf-8")).items():
    SLIPS.setdefault(_slug, []).extend(map(tuple, _pairs))


# Books whose lines broke at a hyphen ("wage- earner"), and the words that take none.
LINE_ENDS = {"biographia-literaria", "the-spirit-of-the-age", "proposed-roads-to-freedom", "domestic-manners-of-the-americans"}
WHOLE = set("""practically materialistic improved socially communism happened socialist german depended federated political military excessive
commodities advocates suppose present dangerously authorities enforced appointing concerns capitalism provide developed wherever freedom education
socialism grandchildren contradistinguished""".split())


def join_line_ends(d):
    def one(m):
        a, b = m.groups()
        word = (a + b).lower().replace("whereever", "wherever")
        return ("W" if a[0] == "W" else "w") + "herever" if word == "wherever" else a + b if word in WHOLE else f"{a}-{b}"
    for x in d.s.body.find_all(string=re.compile(r"[A-Za-z]-\s+[a-z]")):
        y = re.sub(r"([A-Za-z]+)-\s+(?!and\b(?!-)|or\b|to\b|nor\b|as\b|but\b|in\b|than\b)([a-z]+)", one, str(x))
        if y != str(x):
            x.replace_with(NavigableString(y))


def put_right(d, slug):
    html = d.s.body.decode_contents()
    for a, b in SLIPS.get(slug, []):
        html, n = re.subn(r"\s+".join(re.escape(w) for w in a.split(" ")), lambda m: b, html)
        if not n:
            print("  slip not found:", a)
    d.s.body.clear()
    for x in list(BeautifulSoup(html, "html.parser").contents):
        d.s.body.append(x.extract())


if __name__ == "__main__":
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for slug in sys.argv[3:] or BOOKS:
        pg, f = BOOKS[slug]
        d = Doc(src / f"pg{pg}.html")
        n0 = len(d.s.get_text(" ").split())
        if slug in SLIPS:
            put_right(d, slug)
        if slug in LINE_ENDS:
            join_line_ends(d)
        f(d)
        if slug in TIDY:
            tidy_heads(d)
        lead = next((p for p in d.s.body.find_all("p") if len(norm(p.get_text())) > 60), None)  # for a picture in front of the text
        rows = [{**r, "near": norm((r["near"] if d.s.body in getattr(r["near"], "parents", ()) else lead).get_text())} for r in PICTURES.get(id(d), [])]
        if rows:
            (out / f"{slug}.pictures.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        (out / f"{slug}.html").write_text("<!DOCTYPE html>\n<html><body>" + d.s.body.decode_contents() + "</body></html>\n", encoding="utf-8")
        hs = [norm(h.get_text(" ")) for h in d.s.body.find_all("h2")]
        print(f"{slug}: {n0} -> {len(d.s.get_text(' ').split())} words; {len(hs)} h2: " + " | ".join(x[:48] for x in hs[:60]))
