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
            next(p for p in h.find_all_next("p") if not p.find_parent(class_="footnote") and norm(p.get_text())).append(a.extract())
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


HEAD_WORDS = {"Fighting on": "Fighting On", "I was Born": "I Was Born", "CIVIL Laws": "Civil Laws", "Ile De France": "Île de France", "Chanson De": "Chanson de",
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


TIDY = """mont-saint-michel-and-chartres how-we-think the-will-to-believe the-wisdom-of-life groundwork-of-the-metaphysics-of-morals emile the-new-atlantis grace-abounding apologia-pro-vita-sua cape-cod the-maine-woods travels-in-alaska the-story-of-my-boyhood-and-youth the-shame-of-the-cities behind-the-scenes indian-boyhood the-soul-of-the-indian the-life-of-the-spider the-life-of-the-bee the-expression-of-the-emotions the-influence-of-sea-power-upon-history a-diary-from-dixie recollections-and-letters-of-general-robert-e-lee voltaires-philosophical-dictionary
a-modest-proposal a-tale-of-a-tub the-praise-of-folly walking stickeen intentions the-soul-of-man-under-socialism timaeus the-eighteenth-brumaire-of-louis-bonaparte three-contributions-to-the-theory-of-sex group-psychology-and-the-analysis-of-the-ego the-promised-land the-making-of-an-american the-seven-lamps-of-architecture our-national-parks religio-medici the-journal-of-a-tour-to-the-hebrides the-frontier-in-american-history the-meaning-of-truth the-mason-bees the-life-of-the-fly the-upanishads past-and-present novum-organum prolegomena-to-any-future-metaphysics the-world-as-will-and-idea kokoro""".split()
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
         "kokoro": (8882, kokoro)}

if __name__ == "__main__":
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for slug in sys.argv[3:] or BOOKS:
        pg, f = BOOKS[slug]
        d = Doc(src / f"pg{pg}.html")
        n0 = len(d.s.get_text(" ").split())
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
