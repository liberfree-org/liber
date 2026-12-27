#!/usr/bin/env python3
"""Even out Project Gutenberg's nonfiction files before tools/bulk/pg_convert.py.

Usage: python3 catalog/paths/i/prepare.py <folder of PG files, named pgNNNNN.html> <out folder> [slug ...]

Writes one plain HTML file per book: an <h2> per chapter with its reading title, <h3> for a heading inside a chapter,
and the author's footnotes after a last "FOOTNOTES" heading, where tools/bulk/pg_footnotes.py finds them.
Printed contents, title pages, page numbers, and transcribers' notes are left out. No word of the text is changed.
MIT licence. Needs beautifulsoup4.
"""
import copy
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


BOOKS = {"common-sense": (147, common_sense), "utopia": (2130, utopia), "the-confessions-of-saint-augustine": (3296, augustine),
         "poetics": (6763, poetics), "utilitarianism": (11224, utilitarianism), "pensees": (18269, pensees),
         "the-interpretation-of-dreams": (66048, dreams), "as-a-man-thinketh": (4507, thinketh),
         "how-to-live-on-24-hours-a-day": (2274, bennett), "de-profundis": (921, profundis),
         "the-autobiography-of-charles-darwin": (2010, darwin), "the-crowd": (445, crowd),
         "my-bondage-and-my-freedom": (202, bondage), "the-narrative-of-sojourner-truth": (1674, truth),
         "the-science-of-getting-rich": (59844, rich), "areopagitica": (608, areopagitica)}

if __name__ == "__main__":
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for slug in sys.argv[3:] or BOOKS:
        pg, f = BOOKS[slug]
        d = Doc(src / f"pg{pg}.html")
        n0 = len(d.s.get_text(" ").split())
        f(d)
        (out / f"{slug}.html").write_text("<!DOCTYPE html>\n<html><body>" + d.s.body.decode_contents() + "</body></html>\n", encoding="utf-8")
        hs = [norm(h.get_text(" ")) for h in d.s.body.find_all("h2")]
        print(f"{slug}: {n0} -> {len(d.s.get_text(' ').split())} words; {len(hs)} h2: " + " | ".join(x[:48] for x in hs[:60]))
