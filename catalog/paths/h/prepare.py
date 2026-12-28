#!/usr/bin/env python3
"""Even out Project Gutenberg's Dumas files before tools/bulk/pg_convert.py.

Usage: python3 catalog/paths/h/prepare.py <folder of PG html files, named NNNNN.html> <out folder> [slug ...]

Every file marks its chapters differently (numeral and title in two headings, parts, class names instead of
headings, volumes in two files). This writes one plain HTML file per book: an <h2> per chapter with its reading title,
<h3> for a part title inside a chapter, paragraphs, verse, and the author's footnotes after a last "FOOTNOTES:" heading.
No word of the text is changed. MIT licence. Needs beautifulsoup4.
"""
import re
import sys
from html import escape
from pathlib import Path

from bs4 import BeautifulSoup, Comment, NavigableString, Tag

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "tools/bulk"))
from pg_convert import Smart  # noqa: E402

SMALL = set("a an the and or nor but of in on to at by for from with into as vs".split())
FRENCH = set("de du des d la le les et à au aux en von der di da del".split())
ROMAN = r"[IVXLC]+"
BLOCKS = {"p", "pre", "blockquote", "table", "ul", "ol", "dl", "hr"}
# After these the story is over: the rest is the publisher's advertisements or the printer's name.
END = re.compile(r"^\W*((THE )?END|FINIS)\W*$|^A BOOK FOR EVERY FAMILY|^Woodfall & Kinder|^\W*Transcriber.s [Nn]ote")
INL = {"i", "em", "b", "strong", "span", "a", "small", "sup", "sub", "cite", "u", "ins", "font", "abbr", "big", "br", "q", "code"}


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


def cap(w):
    m = re.match(r"([^\w]*)([dDlL]['’])(\w)(.*)$", w)
    if m:
        return m[1] + m[2] + m[3].upper() + m[4]
    m = re.match(r"([^\w]*)(\w)(.*)$", w)
    return m[1] + m[2].upper() + m[3] if m else w


def title_case(t):
    """All-capital and lower-case-verb headings -> American title case, French particles kept small."""
    out, start = [], True
    up = sum(ch.isupper() for ch in t) > 0.6 * max(1, sum(ch.isalpha() for ch in t))
    words = (t.lower() if up else t).split()
    for i, w in enumerate(words):
        core = re.sub(r"[^\w]", "", w).lower()
        if up and re.fullmatch(r"(?=[ivxlc]{2,})(x{0,3}(ix|iv|v?i{0,3})|xl.*)", core) and i and core not in ("mix",):
            w = w.upper()
        elif start or i == len(words) - 1 or core not in SMALL | FRENCH:
            w = "-".join(cap(x) if x.lower() not in SMALL | FRENCH or n == 0 else x for n, x in enumerate(w.split("-")))
            w = "—".join(cap(x) for x in w.split("—"))
        else:
            w = w.lower()
        out.append(w)
        start = bool(re.search(r"[:.!?—]$", w)) and core not in ("m", "mme", "mr", "mrs", "dr", "st") and not re.fullmatch(r"[IVXLC]+\.", w)
    return " ".join(out)


def tidy(t):
    t = norm(t).strip(" ")
    t = re.sub(r"\s+([,.;:!?])", r"\1", t)
    t = re.sub(r"[\s.:—-]+$", "", t) if not re.search(r"\.\.\.$|\bM\.$", t) else t
    return Smart(True)(title_case(t))


class Prep:
    def __init__(self, cfg):
        self.c, self.units, self.notes, self.dropped = cfg, [], [], []

    def head_class(self, el):
        cl = set(el.get("class") or [])
        return el.name in self.c["heads"] or cl & set(self.c.get("classes", []))

    def flow(self, el):
        run = []
        for c in list(el.children):
            if isinstance(c, Comment):
                continue
            if isinstance(c, NavigableString) or (c.name in INL and not c.find(["p", "div", "h1", "h2", "h3", "h4", "h5"])
                                                 and not self.head_class(c) and not (c.name == "a" and not norm(c.get_text()))):
                run.append(str(c) if isinstance(c, Tag) else escape(str(c), quote=False))
                continue
            if norm(re.sub(r"<[^>]+>", "", "".join(run))):
                yield BeautifulSoup("<p>" + "".join(run) + "</p>", "html.parser").p
            run = []
            if re.fullmatch(r"h[1-6]", c.name) or self.head_class(c) or c.name in BLOCKS:
                yield c
            elif c.name in ("figure", "img") or (c.name == "div" and {"poem", "stanza", "poetry"} & set(c.get("class") or [])):
                yield c
            else:
                yield from self.flow(c)
        if norm(re.sub(r"<[^>]+>", "", "".join(run))):
            yield BeautifulSoup("<p>" + "".join(run) + "</p>", "html.parser").p

    def load(self, f, k):
        raw = f.read_text(encoding="utf-8", errors="replace")
        for a, b in self.c.get("fixes", []):
            if a in raw:
                raw = raw.replace(a, b, 1)
        raw = re.sub(r"(?<=—)“(?=\s*</p>)", "”", raw)   # a closing quotation mark turned the wrong way after a dash
        for n, a, b in SLIPS:
            if f.stem == str(n):
                assert a in raw, (n, a)
                raw = raw.replace(a, b)
        raw = re.sub(r"<p[^>]*>\[<a[^>]*>See .Transcriber.s Note\..</a>\]</p>", "", raw)
        s = BeautifulSoup(raw, "html.parser")
        for x in s.select("#pg-header,#pg-footer,#pg-machine-header,.pagenum,.pagebreak,.newpage,.transnote,.tnote,.caption,script,style,head"):
            x.decompose()
        for x in s.find_all("ins"):
            x.unwrap()
        if s.find("a", href=re.compile("^#div4_")):          # The Last Vendée: notes listed after the end
            for a in s.find_all("a", href=re.compile("^#div4_")):
                a["class"], a.string = "fnanchor", "[1]"
            for x in s.find_all("a", href=re.compile("^#div4Ref_")):
                x = x.find_parent("p")
                x.name, x["class"] = "div", ["footnote"]
                x.find("a").decompose()
                x.contents[0].replace_with(re.sub(r"^\s*:\s*", "", str(x.contents[0])))
        base = len(self.notes)
        inner = {id(a) for d in s.find_all("div", class_="footnote") for a in d.find_all("a")}
        for i, a in enumerate(a for a in s.find_all("a", class_="fnanchor") if id(a) not in inner):
            a.replace_with(f"\u2060FN{base + i}\u2060")
        for x in s.find_all("div", class_="footnote"):
            for tb in x.find_all("table"):      # a verse set as a table
                rows = "<br/>".join(escape(norm(r.get_text(" ")), quote=False) for r in tb.find_all("tr"))
                tb.replace_with(BeautifulSoup(f"<p>{rows}</p>", "html.parser"))
            lab = x.find(class_="label") or x.find("a")
            if lab:
                lab.decompose()
            t = x.decode_contents()
            self.notes.append((k, re.sub(r"^((?:\s|<[^>]+>)*)\[\w+\]\s*", r"\1", t)))
            x.extract()
        return s.body

    def run(self, files):
        c, started, stopped = self.c, False, False
        part = label = None
        cur = None
        dead = False   # inside a contents list
        seen = 0
        for k, f in enumerate(files):
            if k:
                stopped, started = False, False
            seen = 0
            for el in self.flow(self.load(f, k)):
                txt = norm(re.sub("\u2060FN\\d+\u2060", "", el.get_text(" ")))
                is_h = bool(re.fullmatch(r"h[1-6]", el.name)) or self.head_class(el)
                if not started:
                    if is_h and re.search(c["start"][min(k, len(c["start"]) - 1)] if isinstance(c["start"], list) else c["start"], txt, re.I):
                        seen += 1
                        started = seen >= c.get("nth", 1)
                    if not started:
                        continue
                if END.search(txt) and k == len(files) - 1:
                    stopped = True
                if stopped or (is_h and c.get("stop") and re.search(c["stop"], txt, re.I)):
                    stopped = True
                    continue
                if is_h and c.get("skip") and re.search(c["skip"], txt, re.I):
                    dead = bool(re.match("CONTENTS", txt, re.I))
                    self.dropped.append(txt[:50])
                    continue
                if is_h and c.get("text") and re.search(c["text"], txt):      # a signature set as a heading
                    el.name, is_h = "p", False
                if is_h and self.head_class(el):
                    if not txt:
                        continue
                    dead = False
                    if c.get("part") and re.search(c["part"], txt) and not (cur and cur.get("label") and not cur["blocks"]):
                        part = txt
                        cur = dict(title=tidy(txt), blocks=[], part=None, isp=True)
                        self.units.append(cur)
                        label = None
                        continue
                    m = re.fullmatch(c.get("label", rf"(CHAPTER\s+)?({ROMAN})\s*[.:]?"), txt, re.I)
                    if cur is not None and not cur["blocks"] and label and cur.get("label") and not m:
                        cur["title"], cur["label"] = tidy(txt), None      # "CHAPTER I" then "THE AIM"
                        continue
                    pt = None
                    if cur is not None and cur.get("isp") and not cur["blocks"]:
                        self.units.pop()
                        pt = cur["title"]
                    label = m
                    if m:
                        num = re.search(rf"{ROMAN}|\d+", re.sub("CHAPTER|SCENE", "", txt, flags=re.I), re.I)[0].upper()
                        cur = dict(title=c.get("word", "Chapter") + " " + num, blocks=[], part=pt, label=True, pname=part)
                    else:
                        t = re.sub(c.get("strip", rf"^CHAPTER\s+{ROMAN}\s*[.:—–\- ]+\s*"), "", txt, flags=re.I)
                        cur = dict(title=tidy(t), blocks=[], part=pt, pname=part)
                    self.units.append(cur)
                    continue
                if is_h:
                    if c.get("part") and re.search(c["part"], txt):
                        part = txt
                        cur = dict(title=tidy(txt), blocks=[], part=None, isp=True)
                        self.units.append(cur)
                        label = None
                        continue
                    if cur is not None and cur["blocks"] is not None and re.search(c.get("sub", r"^$"), txt):
                        cur["blocks"].append(f"<h3>{escape(tidy(txt))}</h3>")
                    elif txt:
                        self.dropped.append(txt[:50])
                    continue
                if dead:
                    continue
                if el.name in ("figure", "img") or (el.find("img") and len(txt) < 200):
                    self.dropped.append("pic:" + txt[:40])
                    continue
                if c.get("drop") and re.search(c["drop"], txt):
                    self.dropped.append(txt[:50])
                    continue
                if c.get("ptitle") and cur is not None and cur.get("label") and not cur["blocks"] and c["ptitle"] in (el.get("class") or []):
                    cur["title"], cur["label"] = tidy(txt), None              # the title is a centered paragraph
                    continue
                if c.get("plabel") and el.name == "p" and re.fullmatch(rf"{ROMAN}\.", txt):   # a chapter number left as a paragraph
                    label = True
                    t = "Chapter " + txt[:-1]
                    cur = dict(title=t, blocks=[], part=None, label=True, pname=part)
                    self.units.append(cur)
                    continue
                if c.get("pcaps") and cur is not None and cur.get("label") and not cur["blocks"] and txt.isupper():
                    cur["title"], cur["label"] = tidy(txt), None
                    continue
                if cur is None:
                    self.dropped.append("early:" + txt[:40])
                    continue
                if txt or el.name == "hr":
                    if not cur["blocks"] and (el.name == "hr" or re.fullmatch(r"[*\s.]{3,}", txt)):
                        continue
                    if re.fullmatch(r"[*\s.]{3,}", txt) and "*" in txt:
                        cur["blocks"].append("<hr>")
                        continue
                    if el.name == "hr" and not c.get("hr"):
                        cl = " ".join(el.get("class") or [])
                        if "tb" not in cl:
                            continue
                    cur["blocks"].append(str(el))
        while self.units and not self.units[-1]["blocks"]:
            self.units.pop()

    def write(self, out, name):
        h = []
        for u in self.units:
            t = u["title"]
            if u.get("label") and u.get("pname"):      # a bare numeral in a book of parts
                t = f"{re.sub('—[0-9-]+$', '', tidy(u['pname']))}: {t}"
            t = self.c.get("titles", {}).get(t, t)
            t = re.sub(r"—(\d{4}(-\d{4})?)$", lambda m: f" ({m[1]})".replace("-", "–"), t)
            u["final"] = t
            h.append(f"<h2>{escape(t, quote=False)}</h2>")
            if u["part"] and not (u.get("label") and u.get("pname")):
                h.append(f"<h3>{escape(u['part'], quote=False)}</h3>")
            for i, b in enumerate(u["blocks"]):
                if i == 0:   # an opening set in small capitals: "I<small>N</small> the" -> "In the"
                    b = re.sub(r"^(<p[^>]*>(?:\s|<[^>]+>)*[“\"‘]?[A-Z])((?:</?(?:b|span|big|font)[^>]*>)*)<(small|span)([^>]*)>([A-Z’']+)</\3>",
                               lambda m: m[1] + m[2] + m[5].lower(), b)
                h.append(b)
        body = "\n".join(h)

        used = []

        def ref(m):
            used.append(int(m[1]))
            return f"[{len(used)}]"
        body = re.sub("\u2060FN(\\d+)\u2060", ref, body)
        if used:
            body += "\n<h2>FOOTNOTES:</h2>\n" + "\n".join(
                f'<div class="footnote"><span class="label">[{i}]</span> {self.notes[n][1]}</div>' for i, n in enumerate(used, 1))
        (out / f"{name}.html").write_text(f"<html><body>\n{body}\n</body></html>\n", encoding="utf-8")
        return len(used)


# Plain slips in the transcriptions, put right: (file, old, new).
SLIPS = [
    (41881, "in examing two", "in examining two"), (41881, "the other sida were", "the other side were"), (41881, "le Due du Maine", "le Duc du Maine"),
    (41881, "Louis do Franchi", "Louis de Franchi"), (41881, "with this gentlemen for", "with this gentleman for"),
    (45822, "Louis X., he", "Louis XV., he"), (45822, "Choisuel", "Choiseul"), (42690, "King Louis X. was", "King Louis XV. was"),
    (42681, "and thown into", "and thrown into"), (42681, "not course and", "not coarse and"), (42681, "two man in", "two men in"), (42681, "feet in hight", "feet in height"),
    (43633, "CONSPIRATORS ACCOUNT.</h3>", "CONSPIRATORS' ACCOUNT.</h3>"), (43633, "Lengedre", "Legendre"), (43633, "a jealous women", "a jealous woman"),
    (45424, "pamhleteers", "pamphleteers"), (13626, "KING LOUIS II. FOR", "KING LOUIS XI. FOR"), (13626, "Diana and Romy", "Diana and Remy"),
    (13626, "Du Gueselin", "Du Guesclin"), (13626, "Rousard", "Ronsard"), (33609, "Mozille", "Mazille"), (20122, "Canon de Beaumarchais", "Caron de Beaumarchais"),
    (41224, "know it,” mattered Pascal", "know it,” muttered Pascal"), (41224, "cired the countess", "cried the countess"), (41224, "had it hot been", "had it not been"),
    (41224, "the open, doorway", "the open doorway"), (41224, "and the counters met", "and the countess met"), (41224, "said Bruso;", "said Bruno;"),
    (1608, "you here?”’ she", "you here?” she"), (41222, "Moraix", "Morlaix"), (41222, "Antole de Lusignan", "Anatole de Lusignan"), (41222, "Bennes", "Rennes"),
    (41222, "frigates, the Hanger", "frigates, the Ranger"), (41222, "<i>Banger</i>", "<i>Ranger</i>"), (41222, "the servants elbow on the marble\n", "the servants\n"),
    (50426, "nearly 11 1800", "nearly 1800"), (50426, "have done, t; It was", "have done. It was"),
    (13572, "to be thurst forth", "to be thrust forth"), (13572, "Schutzmaun", "Schutzmann"), (13572, "anything hut a severe", "anything but a severe"),
    (13572, "that\nhe night say", "that\nhe might say"), (13572, "united tor infinity", "united for infinity"), (13572, "a light loot draw", "a light foot draw"), (13572, "manufactury of he new", "manufactury of the new"),
    (27384, "in memeory", "in memory"), (27384, "Oudan", "Oudon"), (27384, "he would certainty manage", "he would certainly manage"),
    (51105, "signed by us,'have been", "signed by us, have been"), (51105, "as least leave me", "at least leave me"),
    (36016, "courage in thug braving", "courage in thus braving"), (36016, "Earl's little troop", "Karl's little troop"), (36016, "\"On! yes, that I was, and now mad", "\"Oh! yes, that I was, and how mad"),
    (36016, "stopped at Manau", "stopped at Hanau"), (36016, "by a line gold chain", "by a fine gold chain"), (36016, "Parina's", "Farina's"),
    (50630, "l'Étoile&gt;</i>", "l'Étoile</i>"), (50630, "Due d'", "Duc d'"), (50113, "and the Varies.", "and the Variétés."), (50113, "mow is your chance", "now is your chance"), (50113, "A fatal Dud,", "A fatal Duel,"),
    (66620, "smiling faee", "smiling face"), (66620, "his\nfaee as", "his\nface as"), (66620, "progress. How, Benvenuto,", "progress. Now, Benvenuto,"), (66620, "Observe the\nhold and", "Observe the\nbold and"),
    (66620, "But Charles X. was", "But Charles V. was"), (66620, "will perhaps he accepted", "will perhaps be accepted"), (66620, "joy knew no hounds", "joy knew no bounds"), (66620, "arrived,\nmere all", "arrived,\nwere all"), (66620, "back like a how", "back like a bow"),
    (49678, "On the 7 h the", "On the 7th the"), (49678, "seminarists were, killed", "seminarists were killed"), (49678, "appointed-Governor", "appointed Governor"),
    (7079, "Barrès, the intriguing", "Barras, the intriguing"), (7079, "corning age", "coming age"), (7079, "interest o£ the", "interest of the"), (7079, "remounted their homes", "remounted their horses"),
    (53125, "naught but naming eyes", "naught but flaming eyes"), (53125, "by\nthe the people", "by\nthe people"), (59938, "Propaganda As a result", "Propaganda. As a result"),
    (49784, "[oe]", "œ"),
]

BOOKS = {
    "the-corsican-brothers": dict(pg=[41881], heads=["h3"], start=r"^CHAPTER I\.?$", stop="Transcriber"),
    "marguerite-de-valois": dict(pg=[33609], heads=["h3", "h4"], start=r"^CHAPTER I\.?$", stop="FOOTNOTES", part=r"^PART ", titles={"The Inn of la Belle Étoile": "The Inn of La Belle Étoile"}),
    "chicot-the-jester": dict(pg=[7426], heads=["h2", "h3"], start=r"^CHAPTER I\.?$", text=r"^[“\"]", skip="^THE END$",
        titles={"What Was Passing Near the Bastile While Chicot Was Paying His Debt to Y. De Mayenne": "What Was Passing Near the Bastile While Chicot Was Paying His Debt to M. de Mayenne",
                "A Visit to the House at les Tournelles": "A Visit to the House at Les Tournelles"}),
    "the-forty-five-guardsmen": dict(pg=[13626], heads=["h2", "h3"], start=r"^CHAPTER I\.?$"),
    "balsamo-the-magician": dict(pg=[45822], heads=["h2"], start=r"^CHAPTER I\. ", stop="TERMS TO AGENTS"),
    "the-mesmerists-victim": dict(pg=[42690], heads=["h2"], start=r"^CHAPTER I\. "),
    "the-queens-necklace": dict(pg=[20122], heads=["h2", "h4"], start=r"^PROLOGUE", part="^PROLOGUE", skip="^END OF THE PROLOGUE",
        titles={"Ii.—M. De la Perouse": "M. de La Pérouse", "The Receipt of Mm. Bœhmer and Bossange, and the Gratitude of the Queen": "The Receipt of MM. Bœhmer and Bossange, and the Gratitude of the Queen"}),
    "taking-the-bastile": dict(pg=[45424], heads=["h2"], classes=["f110"], start=r"^CHAPTER I\.?$", stop="A BOOK FOR EVERY"),
    "the-hero-of-the-people": dict(pg=[42681], heads=["h2"], start=r"^CHAPTER I\. "),
    "the-royal-life-guard": dict(pg=[43633], heads=["h2", "h3"], start=r"^CHAPTER I\.?$", stop="Transcriber"),
    "the-countess-of-charny": dict(pg=[42757], heads=["h2"], start=r"^CHAPTER I\. ", stop="A BOOK FOR EVERY"),
    "the-chevalier-de-maison-rouge": dict(pg=[71356], heads=["h1", "h2"], classes=["ph2"], ptitle="center", start=r"^CHAPTER I\.?$"),
    "the-conspirators": dict(pg=[27385], heads=["h2", "h3"], start=r"^CHAPTER I\.?$"),
    "the-regents-daughter": dict(pg=[27384], heads=["h2", "h3"], titles={"Captain la Jonquiere": "Captain La Jonquiere"}, start=r"^CHAPTER I\.?$"),
    "ascanio": dict(pg=[66620], heads=["h4", "h3"], start=r"^I\.? [A-Z]", strip=rf"^{ROMAN}\.?\s+", stop=r"^THE END", skip=r"^(END OF VOL|THE SYDNEY|VOLUME|ASCANIO|NEW YORK|GEORGE D|CONTENTS|PARTS? )"),
    "the-war-of-women": dict(plabel=True, pg=[53124, 53125], heads=["h3", "h4"], part=r"^(NANON DE|MADAME DE COND|THE VICOMTESSE|THE ABBEY|EPILOGUE)", skip="^THE WAR OF WOMEN", start=["^NANON DE LARTIGUES", "^THE VICOMTESSE DE CAMBES"], stop="END"),
    "captain-paul": dict(pg=[41222], heads=["h2"], start="^INTRODUCTION"),
    "the-sicilian-bandit": dict(pg=[41224], heads=["h2"], start=r"^CHAPTER I\."),
    "the-companions-of-jehu": dict(pg=[7079], heads=["h2"], start="^AN INTRODUCTORY"),
    "the-whites-and-the-blues": dict(pg=[59938], heads=["h2", "h3"], start="^INTRODUCTION", stop="THE END", part=r"^(THE PRUSSIANS ON THE RHINE|THE THIRTEENTH VEND|THE EIGHTH CRUSADE|THE EIGHTEENTH FRUCTIDOR)", skip="^(PROLOGUE|THE WHITES AND THE BLUES)$",
        titles={"The President of the Section le Peletier": "The President of the Section Le Peletier"}),
    "the-last-vendee": dict(pg=[49784], heads=["h3", "h4"], start=r"^I\.$", stop="FOOTNOTES", skip=r"^(END OF VOL|THE LAST VEND|OR,|THE SHE-WOLVES|VOLUME)",
        titles={"Showing How There May Be Fishermen and Fishermkn": "Showing How There May Be Fishermen and Fishermen", "The Man from la Logerie": "The Man from La Logerie"}),
    "the-prussian-terror": dict(pcaps=True, pg=[36016], heads=["h3", "h4"], skip="^THE PRUSSIAN TERROR$", start="^INTRODUCTION"),
    "love-and-liberty": dict(pg=[73772], heads=["h2"], start=r"^CHAPTER I\.", stop="FOOTNOTES"),
    "celebrated-crimes": dict(drop=r"nmaskxxx|^\(This is the essay entitled", pg=[2760], heads=["h2"], part=r"^(THE BORGIAS|MASSACRES|MARY STUART|URBAIN|LA CONSTANTIN|JOAN OF|ALI PACHA|MURAT)",
        titles={"THE MAN in the IRON MASK [an Essay]": "The Man in the Iron Mask", "Prologue": "The Borgias: Prologue", "Epilogue": "The Borgias: Epilogue",
                "I—Toulon": "Murat: Toulon", "Ii—Corsica": "Murat: Corsica", "Iii—Pizzo": "Murat: Pizzo"}, start="^INTRODUCTION"),
    "camille": dict(pg=[1608], heads=["h2"], start="^Chapter I$"),
    "the-son-of-clemenceau": dict(pg=[13572], heads=["h2", "h3"], start=r"^CHAPTER I\.?$"),
    "the-princess-of-bagdad": dict(pg=[37416], heads=["h3", "h4"], start="^DRAMATIS", part=r"^ACT", label=rf"Scene ({ROMAN})\.?", word="Scene",
                                   fixes=[('<table style="border-spacing: 0px;padding: 2px;border-width: 0px;">\n<tbody><tr><th', '<h3>DRAMATIS PERSONÆ</h3>\n<table>\n<tbody><tr><th')]),
}
for i, n in enumerate([49678, 50113, 50426, 50630, 50768, 51105], 1):
    BOOKS[f"my-memoirs-{i}"] = dict(pg=[n], heads=["h2", "h3", "h4", "h5"], start="^(INTRODUCTION|THE MEMOIRS OF ALEXANDRE DUMAS)", part=r"^BOOK ", text=r"^([“\"]|LUCR)", titles={"Chapter Vib": "Book II: Chapter VI"}, 
                                    skip="^(THE MEMOIRS|MY MEMOIRS|CONTENTS)",
                                    fixes=[("better for myself.[1] I", "better for myself. I"), ("'To arms!'[2] Then", "'To arms!' Then")], stop=r"END OF VOL|^FINIS|^APPENDIX|^INDEX|^NOTES?$")



def main(src, out, *slugs):
    src, out = Path(src), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for slug in slugs or BOOKS:
        p = Prep(BOOKS[slug])
        p.run([src / f"{n}.html" for n in BOOKS[slug]["pg"]])
        refs = p.write(out, slug)
        t = [u["final"] for u in p.units]
        print(f"== {slug}: {len(t)} chapters, {len(p.notes)} notes, {refs} refs, dropped {p.dropped[:12]}{len(p.dropped)}")
        print("   " + " | ".join(t if "-v" in sys.argv or len(t) < 8 else t[:14] + ["…"] + t[-4:]))
        thin = [(u["final"], sum(len(re.sub("<[^>]+>", "", b).split()) for b in u["blocks"])) for u in p.units]
        print("   thin:", [x for x in thin if x[1] < 200])


if __name__ == "__main__":
    main(*[a for a in sys.argv[1:] if a != "-v"])
