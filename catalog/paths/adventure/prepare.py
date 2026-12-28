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
def lines(m):
    """A ballad run together as prose: a line starts at every capital."""
    s = re.sub(r"\s+", " ", m[1]).strip()
    return "<pre>\n" + re.sub(r"(?<!Earl) (?='?(?!Earl|Haldan|Westward|'?hey)[A-Z])", "\n", s).replace("And 'hey", "And 'hey") + "\n</pre>"


# Words that open with an apostrophe: the converter would take the mark for an opening quote.
DIALECT = "ave|ouse|oped|andsome|urt|ow|eart|alf|ole|ere|elp|im|undred|ands|ets|e|ad|ung|ooks|scuse|ouldin|arry|icks|igh|eathen|ee|njoyment|eavy|er|erself|cert|varsity|imself|ansoms|olroyd|oot|nineties"
APOS = {
    "the-exploits-of-brigadier-gerard": r"\d\d|pon", "the-adventures-of-gerard": r"\d\d", "uncle-bernac": r"\d\d",
    "westward-ho": r"\d\d|prentices?|ee|a|slid|tas|midst|e|riff|kerchief|most", "the-purple-land": "sixties|seventies",
    "the-power-house": r"\d\d|" + DIALECT, "wildfire": "dobe|pears?|peared|cept|scuse|deed|pon|most",
    "the-man-of-the-forest": "cept|cause|way|most|round|peared|ern|shamed", "to-the-last-man": "way|seventies|pears|n",
    "to-have-and-to-hold": "prentices", "tales-of-space-and-time": DIALECT + "|is|stead",
    "the-country-of-the-blind": r"\d\d|sixties|at|as|" + DIALECT,
    "the-cruise-of-the-dazzler": "ere|n|most|low|Frisco", "the-castle-inn": "ods|ud|sdeath|slife", "the-tavern-knight": "neath|fore|slife|pon|swounds|sdeath|slid|sblood",
    "mistress-wilding": DIALECT + "|usband|appen|neath|slife|pon|sdeath|ad|as|t", "the-desert-of-wheat": "phoned?|way|most|n", "the-call-of-the-canyon": "flu|phoned?|way",
    "peter-simple": r"cause|t?tocking|Change|badian|mergency|cute|\d\d|pon|gitimate|zeckative|sociate|tators|preciate|elp|pose|tep",
    "tales-of-unrest": "ad", "graustark": "bout|er|cause|way|high|at|rah", "finished": r"\d\d", "the-game": "bout|way|cause"}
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
    "rob-roy": dict(stars=True, heads=["h2"], start="^VOLUME ONE$", part="^VOLUME (ONE|TWO)$", skip="^ROB ROY$", ords=True, sub=".",
        titles={"Volume One": "Epigraph", "Introduction—-(1829)": "Introduction (1829)"},
        retag=[(r"No\. (II|IV|V)|COPY OF GRAHAME|THE DUKE OF MONTROSE TO|Note [A-I]\.|STATE PAPER", "h5")]),
    "the-heart-of-midlothian": dict(stars=True, heads=["h2"], start="^EDITOR.S INTRODUCTION", ords=True, sub=".", part=r"^VOLUME I+\.$",
        retag=[(r"NOTE [A-T]\b|POSTSCRIPT", "h5")],
        titles={"Introduction to the Heart of Mid-Lothian—(1830)": "Introduction to the Heart of Mid-Lothian (1830)"},
        reword=[("THE HEART OF MIDLOTHIAN", "VOLUME I."), (r"THE HEART OF MID-LOTHIAN,\s+VOLUME II\.", "VOLUME II.")]),
    "old-mortality": dict(brackets=dict(pat=r"\[Note: "), heads=["h2"], start="^EDITOR.S INTRODUCTION", part=r"^VOLUME I+\.$", sub="^Preliminary"),
    "the-antiquary": dict(stars=True, heads=["h2"], start="^VOLUME ONE$", part="^VOLUME (ONE|TWO)$", ords=True, sub="^(BLEW|The Fortunes)",
        titles={"Volume One": "Epigraph"}, reword=[("VOLUME II\\.", "VOLUME TWO")]),
    "guy-mannering": dict(brackets=dict(pat=r"\[(Footnote: |Dr\. John Brown)"), heads=["h2"], start="^VOLUME I$", part="^VOLUME I+$", sub="^ADDITIONAL",
        skip=r"^(TO|GUY MANNERING\.|THE ASTROLOGER|BY SIR WALTER SCOTT)$", titles={"Volume I": "Epigraph"},
        fixes=[("<p>\n      THE END\n    </p>", "")], retag=[("NOTES TO VOLUME", "h2")]),
    "redgauntlet": dict(brackets=dict(pat=r"\[(?!\d+\])", skip="the Chevalier|To carry on"), heads=["h2"], start="^INTRODUCTION", sub="."),
    "woodstock": dict(heads=["h2"], start="^INTRODUCTION", titles={"Introduction—(1832.)": "Introduction (1832)"}, skip=r"^WOODSTOCK\.$", ords=True, sub=".", retag=[("THE PREFACE TO THE", "h5")]),
    "moonfleet": dict(heads=["h2", "h5"], start="^CHAPTER 1$", text=r"^(SACRED|G\.|HOLDERNESSE)", label=r"(CHAPTER\s+)(\d+)"),
    "peter-simple": dict(heads=["h3"], start=r"^Chapter One\.", sub="."),    # from peter_simple.py
    "masterman-ready": dict(heads=["h3"], start=r"^Chapter One\.", sub="."),
    "desert-gold": dict(heads=["h3"], start="^PROLOGUE", sub="."),
    "the-border-legion": dict(heads=["h2"], start="^1$", label=r"(\d+)"),
    "smoke-bellew": dict(heads=["h2"], start=r"^I\. THE TASTE", strip=r"^[IVXLC]+\.\s+", sub="."),
    "the-mysterious-rider": dict(quotes=True, heads=["h2"], start=r"^CHAPTER I\b"),
    "the-new-machiavelli": dict(heads=["h1", "h2"], start="^BOOK THE FIRST", part="^BOOK THE", strip=r"^CHAPTER THE \w+ ~~ ", sub="."),
    "count-hannibal": dict(heads=["h2"], start=CH1, strip=NUM),
    "the-exploits-of-brigadier-gerard": dict(heads=["h2"], start=r"^1\. ", strip=r"^\d+\.\s+",
        subs=[(r'\[<a href="#note-A"[^>]*>A</a>\]</h2>', "</h2><p><i>The term Brigadier is used throughout in its English and not in its French sense.</i></p>"),
              (r'<div class="pg_body_wrapper"><div class="xhtml_center">\s*FOOTNOTES:\s*</div></div>\s*<p><a id="note-A">.*?</p>', "")]),
    "the-adventures-of-gerard": dict(heads=["h2"], start="^PREFACE", strip=r"^[IVXLC]+\.\s+",
        subs=[(r"<p>\s*\{illust\. caption.*?</p>", ""), (r"The word\s*</p>\s*<p>\s*“Fire!”", "The word “Fire!”"), (r"the Fox \[\*\](\s*</h2>)", r"the Fox\1"), (r"<pre[^>]*>\s*\[\*\] This story,(.*?)</pre>", r"<p><i>This story,\1</i></p>")]),
    "uncle-bernac": dict(heads=["h2"], start=r"^CHAPTER I "),
    "plain-tales-from-the-hills": dict(heads=["h2"], start="^LISPETH"),
    "benita": dict(heads=["h2"], start="^NOTE", skip="^BENITA", strip=r"^[IVXLC]+\.\s+"),
    "westward-ho": dict(stars=True, sub="$^", heads=["h2", "h3"], start="^CHAPTER I$",
        subs=[(r"<p>\s*(?=“It was Earl Haldan's|“'The locks of five|“He leapt into the water, That)(.*?)</p>", lines),
              (r"<p>\s*“('Then, Goddess, turn,'.*?Blinded.*?)</p>", r"<p>“\1</p>"),
              (r"(CHAPTER I\s*)</h2>\s*<p>\s*(HOW MR\. OXENHAM SAW THE WHITE BIRD)\s*</p>", r"\1</h2><h3>\2</h3>"),
              (r"(CHAPTER III\s*)</h2>\s*<p>\s*(OF TWO GENTLEMEN OF WALES.*?)\s*</p>", r"\1</h2><h3>\2</h3>"),
              (r"\[Greek text\]", "Βασανίζομαι"),
              (r"(Ninety-fourth\s+Psalm:\*\s*</p>\s*<pre>)(.*?),”\s+etc\.(.*?)</pre>", r"\1\2,” etc.</pre><p>\3</p>"),
              (r"<pre>\s*\*\s*(“Some natural tears.*?)</pre>", r"<pre>\1</pre>")]),
    "the-purple-land": dict(heads=["h2"], start="^PREFACE"),
    "the-power-house": dict(heads=["h3"], start="^PREFACE", subs=[(r'<p class="t3b">\s*PREFACE BY THE EDITOR\s*</p>', "<h3>PREFACE BY THE EDITOR</h3>")]),
    "love-at-arms": dict(heads=["h2"], start=r"^CHAPTER I\."),
    "the-shame-of-motley": dict(heads=["h2"], start=r"^PART I\.", part=r"^PART I+\."),
    "wildfire": dict(heads=["h3"], start="^CHAPTER I$"),
    "the-man-of-the-forest": dict(heads=["h2", "h3"], start="^CHAPTER I$", text="^(?!CHAPTER)"),
    "to-the-last-man": dict(heads=["h2"], start="^FOREWORD"),
    "to-have-and-to-hold": dict(heads=["h2"], start="^CHAPTER I "),
    "tales-of-space-and-time": dict(heads=["h2"], start="^THE CRYSTAL EGG", sub="^[IV]+—",
        titles={"The Man Who Could Work Miracles a Pantoum in Prose": "The Man Who Could Work Miracles: A Pantoum in Prose"}),
    "the-country-of-the-blind": dict(sub="^(H\\. G\\. WELLS|A PANTOUM)", heads=["h2"], start="^INTRODUCTION", strip=r"^[IVXLC]+\.\s+(—\s+)?",
        retag=[(r"H\. G\. WELLS\.|A PANTOUM", "h5")],
        subs=[(r"<p>\s*\[\s*(No European is known.*?H\.G\.W\.)\]\s*</p>", r'<div class="footnote"><p>\1</p></div>'), (r"<p>\s*\[[ABC]\s+(\S.*?)\]\s*</p>", r'<div class="footnote"><p>\1</p></div>'), (r"myself\.\[\*\]", 'myself.<a class="fnanchor">[*]</a>'),
              (r"(Pawkins\.|“Rejoinder”|\"Rejoinder\"|retort,)\[[ABC]\]", r'\1<a class="fnanchor">[*]</a>')]),
    "the-secret-sharer": dict(heads=["h2"], start="^I$", word="Part"),
    "the-game": dict(heads=["h2"], start="^CHAPTER I$"),
    "the-cruise-of-the-dazzler": dict(heads=["h2", "h3"], start="^PART I$", part="^PART I+$",
        subs=[(r"<p[^>]*>\s*<img [^>]*>.*?</p>", ""), (r'<p class="chapter-head"[^>]*>(.*?)</p>', r"<h2>\1</h2>"), (r'<p class="chapter-sub"[^>]*>(.*?)</p>', r"<h3>\1</h3>")]),
    "the-castle-inn": dict(heads=["h2", "h3"], start="^CHAPTER I$",
        subs=[(r"<p>(?:(?!</p>).)*since he seemed\s+to\s+instant, just one(?:(?!</p>).)*</p>", ""),    # a page set twice, run together
            (r"<blockquote><div>'<i>(Dissimulare.*?)</i>\?'</div></blockquote>", r"<blockquote><div><i>‘\1?’</i></div></blockquote>")]),
    "the-house-of-the-wolf": dict(heads=["h3"], start="^INTRODUCTION",
        subs=[(r"<p>\s*NOTE\.—THE CHARACTER.*?</p>", lambda m: NOTE), (r"(?<=<p>\n).*?(?=</p>)", lambda m: re.sub(CAPS_RE, capitals, m[0] + "</p>")[:-4]),
            (r"(who sent me, sirrah!.)\s*</p>\s*<p>\s*(I thundered)", r"\1 \2")]),
    "finished": dict(heads=["h2"], start="^INTRODUCTION"),
    "the-tavern-knight": dict(heads=["h2"], start=r"^CHAPTER I\.", subs=[(r"(he smiled darkly\.) (?=“Is there no other)", r"\1</p><p>")]),
    "mistress-wilding": dict(heads=["h2"], start=r"^CHAPTER I\.", subs=[(r"(safely to me, Tony,” he growled\.) (?=“But there is)", r"\1</p><p>")]),
    "the-desert-of-wheat": dict(heads=["h2"], start="^CHAPTER I$"),
    "the-call-of-the-canyon": dict(heads=["h2"], start="^CHAPTER I$"),
    "lysbeth": dict(heads=["h2"], start="^DEDICATION", skip="^LYSBETH A TALE", part="^BOOK THE"),
    "morning-star": dict(heads=["h2", "h3"], start="^DEDICATION$", skip="^(MORNING STAR|by H)", text="^My dear Budge"),
    "tales-of-unrest": dict(heads=["h2"], start="^AUTHOR.S NOTE"),
    "graustark": dict(heads=["h2"], start=r"^I\. ", strip=r"^[IVXLC]+\.\s+", drop="^THE END",
        fixes=[("AND IT'S RESULT", "AND ITS RESULT")]),
    "a-set-of-six": dict(heads=["h2"], start="^AUTHOR.S NOTE", sub="^AN? ", subs=[(r"(the nature of \. \. \.\s*\?”) (?=“Call it a youth)", r"\1</p><p>")]),
}


ORD = "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth".split()


# The House of the Wolf: the file sets the book's italics in capitals.
CAPS = {"ROUE": "roué", "VIVE LA MESSE": "Vive la Messe", "WAS": "was", "YOU": "you", "VIVE LE ROI": "Vive le Roi", "PAPEGOT": "Papegot",
        "AVE": "Ave", "PAUME": "paume", "HIS": "his", "SHE": "She", "IS": "is", "HE": "he", "VA CHASSER L'IDOLE": "Va chasser l’idole",
        "KNEW": "knew", "A BAS COLIGNY": "À bas Coligny", "A BAS LES HUGUENOTS": "À bas les Huguenots", "CHEVAUX DE FRISE": "chevaux de frise",
        "A MORT LES HUGUENOTS": "À mort les Huguenots", "VIVE LORRAINE": "Vive Lorraine", "TUES": "Tues", "CA": "Ça", "SA": "sa",
        "CHATELET": "Chatelet", "THAT": "that", "DEATH": "Death", "AFTER GIVING HER NOTICE": "after giving her notice", "VOILA": "Voilà",
        "CANAILLE": "canaille", "JONGLEURS": "jongleurs", "CORPOS": "corpos"}


def capitals(m):
    return "<i>" + CAPS[re.sub(r"\s+", " ", m[0])] + "</i>"


CAPS_RE = "(?<![\\w'’>-])(?:" + "|".join(re.escape(k).replace(r"\ ", r"\s+") for k in sorted(CAPS, key=len, reverse=True)) + ")(?![\\w'’-])(?=[^<>]*</p>)"
NOTE = """<p><i>Note.—The character and conduct of the Vidame de Bezers, as they appear in the above Memoir, find a parallel in an account given by De Thou of one of the most remarkable incidents in the Massacre of St. Bartholomew: “Amid such examples,” he writes, “of the ferocity of the city, a thing happened worthy to be related, and which may perhaps in some degree weigh against these atrocities. There was a deadly hatred, which up to this time the intervention of their friends and neighbours had failed to appease, between two men—Vezins, the lieutenant of Honoratus of Savoy, Marshal Villars, a man notable among the nobility of the province for his valour, but obnoxious to many owing to his brutal disposition</i> (ferina natura)<i>, and Regnier, a young man of like rank and vigour, but of milder character. When Regnier then, in the middle of that great uproar, death meeting his eye everywhere, was making up his mind to the worst, his door was suddenly burst open, and Vezins, with two other men, stood before him sword in hand. Upon this Regnier, assured of death, knelt down and asked mercy of heaven: but Vezins in a harsh voice bid him rise from his prayers and mount a palfrey already standing ready in the street for him. So he led Regnier—uncertain for the time whither he was being taken—out of the city, and put him on his honour to go with him without trying to escape. And together, without pausing on their journey, the two travelled all the way to Guienne. During this time Vezins honoured Regnier with very little conversation; but so far cared for him that food was prepared for him at the inns by his servants: and so they came to Quercy and the castle of Regnier. There Vezins turned to him, and said, ‘You know how I have for a long time back sought to avenge myself on you, and how easily I might now have done it to the full, had I been willing to use this opportunity. But shame would not suffer it; and besides, your courage seemed worthy to be set against mine on even terms. Take therefore the life which you owe to my kindness.’” With much more which the curious will find in the 2nd (folio) volume of De Thou.</i></p>"""


def ordinal(m):
    """CHAPTER THE THIRTY SECOND -> CHAPTER XXXII"""
    w = re.findall(r"[a-z]+", m[2].lower())
    n = 0
    for x in w:
        n += {"twenty": 20, "twentieth": 20, "thirty": 30, "thirtieth": 30, "thirteeth": 13}.get(x) or next(
            (i for i, o in enumerate(ORD, 1) if x == o or (x[-4:] == "teen" and o == x + "th")), 0)
    if not n:
        return m[0]
    r = "X" * (n // 10) + ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"][n % 10]
    return m[1] + "CHAPTER " + r + m[3]


def stars(raw, slug):
    """Scott's notes: a paragraph "* words" under the page whose line ends in "word,*" -> a numbered note."""
    toks = [(m.start(), m.end(), m[3], m[1]) for m in re.finditer(r"<(p|pre)([^>]*)>\s*(\*{1,4})(?=[^*]).*?</\1>", raw, re.S)
            if not re.fullmatch(r"[*\s]+", re.sub("<[^>]+>", "", m[0]))]
    spans = [(a, b) for a, b, *_ in toks]
    marks = [(m.start(), m.end(), m[0], None) for m in re.finditer(r"(?<![*])\*{1,4}(?![*]|\s+\*)", raw)
             if not any(a <= m.start() < b for a, b in spans)]
    open_, pairs, lost = [], [], []
    for x in sorted(toks + marks):
        if x[3] is None:
            open_.append(x)
            continue
        hit = next((o for o in reversed(open_) if o[2] == x[2]), None)
        if hit and x[0] - hit[0] < 9000:
            open_.remove(hit)
            pairs.append((hit, x))
        else:
            lost.append(re.sub(r"\s+", " ", re.sub("<[^>]+>", "", raw[x[0]:x[1]]))[:70])
    order = [h[0] for h, _ in pairs]
    print(f"   stars {slug}: {len(pairs)} notes, unmatched notes {lost}, unmatched marks",
          [re.sub(r"\s+", " ", raw[o[0] - 30:o[1] + 5]) for o in open_], "" if order == sorted(order) else "OUT OF ORDER")
    edits = [(h[0], h[1], '<a class="fnanchor">[*]</a>') for h, _ in pairs]
    for _, n in pairs:
        s = re.sub(r"^(<[^>]+>\s*)\*+\s*", r"\1", raw[n[0]:n[1]])
        if s.startswith("<pre"):    # prose set as <pre>; what follows a blank line is the story again
            note, *rest = re.split(r"\n\s*\n", re.sub(r"</?pre[^>]*>", "", s).strip())
            edits.append((n[0], n[1], f'<div class="footnote"><p>{note}</p></div>' + "".join(f"\n<p>{x}</p>" for x in rest)))
            continue
        edits.append((n[0], n[1], f'<div class="footnote">{s}</div>'))
    for a, b, s in sorted(edits, reverse=True):
        raw = raw[:a] + s + raw[b:]
    return raw


def brackets(raw, slug, o):
    """Notes the Gutenberg file prints in the text as [Note: …] or [Footnote: …] -> numbered notes again."""
    out, i, n, kept = [], 0, 0, []
    while True:
        m = re.compile(o["pat"]).search(raw, i)
        if not m:
            break
        depth, e = 0, m.start()
        while True:    # the closing bracket, past any nested pair
            depth += {"[": 1, "]": -1}.get(raw[e], 0)
            e += 1
            if not depth:
                break
        body = raw[m.start() + 1:e - 1]
        flat = re.sub(r"\s+", " ", re.sub("<[^>]+>", "", body))
        if re.match(o.get("skip", "$^"), flat) or len(flat) < 8 or re.match(r"/?(START|END)|\W*Illus", flat):
            kept.append(flat[:50])
            out.append(raw[i:e])
            i = e
            continue
        n += 1
        body = re.sub(r"^\s*(Foot)?[Nn]ote:\s*", "", body)
        before = "".join(out) + raw[i:m.start()]
        own = re.search(r"\s*<(p|pre)[^>]*>\s*$", before)
        end = re.compile(r"\s*\.?\s*</(p|pre)>").match(raw, e) if own else None
        if own and end:    # the note stands alone: its number goes to the end of the paragraph before
            if "." in end[0]:
                body += "."
            before = before[:own.start()]
            j = max(before.rfind("</p>"), before.rfind("</pre>"))
            before = before[:j].rstrip() + '<a class="fnanchor">[*]</a>' + before[j:]
            i = end.end()
        else:
            stop = re.compile(r"(</blockquote>|</p>|</pre>)").search(raw, e)
            before = before.rstrip() + '<a class="fnanchor">[*]</a>'
            tail = raw[e:stop.end()]
            if re.search(o["pat"], tail):    # another note in the same paragraph
                tail = tail[:re.search(o["pat"], tail).start()]
            before += tail
            i = e + len(tail)
        out = [before]
        paras = [x.strip() for x in re.split(r"</?p[^>]*>|</?pre[^>]*>|\n\s*\n", body) if x.strip()]
        NOTES.append('<div class="footnote">' + "".join(f"<p>{x}</p>" for x in paras) + "</div>")
    raw = "".join(out) + raw[i:]
    j = raw.find('<div id="pg-end-separator"')
    j = j if j > 0 else raw.rfind("*** END OF")
    j = raw.rfind("</p>", 0, j) + 4 if j > 0 else len(raw)
    raw = raw[:j] + "\n" + "\n".join(NOTES) + raw[j:]
    NOTES.clear()
    print(f"   brackets {slug}: {n} notes, kept in the text: {kept}")
    return raw


NOTES = []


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
        def fix_typos(raw, when):
            for bad, good in typos.get(slug + when, []):    # plain scanning errors, each found exactly once
                hits = re.findall(r"(?<![A-Za-z])" + r"\s+".join(map(re.escape, bad.split())) + r"(?![A-Za-z])", raw)
                if len(set(hits)) != 1:
                    print(f"   typo not found once: {slug}: {bad} ({len(hits)})")
                for h in hits:
                    raw = raw.replace(h, good)
            return raw
        raw = fix_typos(raw, " before notes")    # corrections the star notes depend on
        for a, b in BOOKS[slug].get("subs", []):    # one-off repairs, each found once or more
            raw, n = re.subn(a, b, raw, flags=re.S)
            if not n:
                print(f"   repair not found: {slug}: {a}")
        if BOOKS[slug].get("brackets"):
            raw = brackets(raw, slug, BOOKS[slug]["brackets"])
        if BOOKS[slug].get("stars"):
            raw = stars(raw, slug)
        if BOOKS[slug].get("ords"):
            raw = re.sub(r"(<h2[^>]*>\s*(?:<a [^>]*>\s*</a>\s*)?)CHAPTER ((?:THE )?[A-Z -]+?)\.?(\s*</h2>)", ordinal, raw)
        for a, b in BOOKS[slug].get("reword", []):
            raw = re.sub(rf"(<h2[^>]*>\s*(?:<a [^>]*>\s*</a>\s*)?){a}(\s*</h2>)", rf"\g<1>{b}\g<2>", raw)
        for pat, tag in BOOKS[slug].get("retag", []):
            raw = re.sub(rf"<h[1-6][^>]*>(\s*(?:<a [^>]*>\s*</a>\s*)?(?:{pat}).*?)</h[1-6]>", rf"<{tag}>\g<1></{tag}>", raw, flags=re.S)
        if slug == "desert-gold":    # the prologue's own numbered sections
            a, b = raw.index("PROLOGUE"), raw.index("OLD FRIENDS")
            b = raw.rindex("<h3", 0, b)
            raw = raw[:a] + re.sub(r"<h3[^>]*>(.*?)</h3>", r"<h5>\1</h5>", raw[a:b], flags=re.S) + raw[b:]
        raw = re.sub(r"\|\s*<a [^>]*>Chapter 1</a>\s*\|(\s*(<br\s*/?>)?\s*\|\s*<a [^>]*>Chapter \d+</a>\s*\|)+", "", raw)    # a chapter list after the last line
        raw = re.sub(r"—+-(?=[\w“‘ ,.;:?!”’])", lambda m: m[0][:-1], raw)    # "—-": one dash typed twice
        raw = re.sub(r"(?<!\w)_(\w+)_(?!\w)", r"<i>\1</i>", raw)
        if BOOKS[slug].get("quotes"):    # letters set as loose lines with <br><br> between the paragraphs
            raw = re.sub(r"<blockquote><div>(?!\s*<)(.*?)</div>\s*</blockquote>", lambda m: "<blockquote>" + "".join(
                f"<p>{x.strip()}</p>" for x in re.split(r"(?:<br\s*/?>\s*)+", m[1]) if x.strip()) + "</blockquote>", raw, flags=re.S)
        raw = fix_typos(raw, "")
        if slug in APOS:
            raw = re.sub(rf"(?<![\w'’=])['‘](?=(?:{APOS[slug]})\b(?!['’]))(?=[^<>]*<)", "’", raw, flags=re.I)
            raw = re.sub(r"(?<=[a-z]) ['‘’](ll|ve|s|d)\b(?!['’])", r"’\1", raw)    # "he 'll"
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
