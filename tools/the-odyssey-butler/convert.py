#!/usr/bin/env python3
"""Convert Samuel Butler's prose Odyssey (Project Gutenberg 1727) into books/the-odyssey-butler.

Usage: python3 tools/the-odyssey-butler/convert.py <pg1727-images.html> <pg49324-images.html>

The second file is Butler's "The Authoress of the Odyssey". Butler reprinted its description of
Ulysses' house as the appendix to this translation; PG 1727 leaves the appendix out, but his notes
send the reader to it, so it comes back from there.

ch-001 is the two prefaces, ch-002 to ch-025 are Books I to XXIV (chapter = Book + 1), ch-026 is
the appendix, and notes.html holds Butler's own 187 notes, linked both ways.

What it repairs, each checked against the Shrewsbury Edition (Jonathan Cape, 1925; scan at
https://archive.org/details/dli.ernet.3376):
- PG prints "{Greek}" or "[Greek]" where its typist had no Greek letters. GREEK holds the words.
- PG numbers the later paragraphs of a long note as notes of their own, so its list runs to 204
  while the text has 187 markers. The paragraphs go back into their notes.
- FIXES holds slips in the PG text.
MIT licence. Python 3 standard library only.
"""
import html
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SLUG = "the-odyssey-butler"
OUT = ROOT / "books" / SLUG
TITLE = "The Odyssey"
LANG = "en-GB"
ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI",
         "XVII", "XVIII", "XIX", "XX", "XXI", "XXII", "XXIII", "XXIV"]

SUMMARIES = [
    "The gods in council—Minerva’s visit to Ithaca—The challenge from Telemachus to the suitors.",
    "Assembly of the people of Ithaca—Speeches of Telemachus and of the suitors—Telemachus makes his preparations and starts for Pylos with Minerva disguised as Mentor.",
    "Telemachus visits Nestor at Pylos.",
    "The visit to King Menelaus, who tells his story—Meanwhile the suitors in Ithaca plot against Telemachus.",
    "Calypso—Ulysses reaches Scheria on a raft.",
    "The meeting between Nausicaa and Ulysses.",
    "Reception of Ulysses at the palace of King Alcinous.",
    "Banquet in the house of Alcinous—The games.",
    "Ulysses declares himself and begins his story—The Cicons, Lotophagi, and Cyclopes.",
    "Aeolus, the Laestrygones, Circe.",
    "The visit to the dead.",
    "The Sirens, Scylla and Charybdis, the cattle of the Sun.",
    "Ulysses leaves Scheria and returns to Ithaca.",
    "Ulysses in the hut with Eumaeus.",
    "Minerva summons Telemachus from Lacedaemon—He meets with Theoclymenus at Pylos and brings him to Ithaca—On landing he goes to the hut of Eumaeus.",
    "Ulysses reveals himself to Telemachus.",
    "Telemachus and his mother meet—Ulysses and Eumaeus come down to the town, and Ulysses is insulted by Melanthius—He is recognised by the dog Argos—He is insulted and presently struck by Antinous with a stool—Penelope desires that he shall be sent to her.",
    "The fight with Irus—Ulysses warns Amphinomus—Penelope gets presents from the suitors—The braziers—Ulysses rebukes Eurymachus.",
    "Telemachus and Ulysses remove the armour—Ulysses interviews Penelope—Euryclea washes his feet and recognises the scar on his leg—Penelope tells her dream to Ulysses.",
    "Ulysses cannot sleep—Penelope’s prayer to Diana—The two signs from Heaven—Eumaeus and Philoetius arrive—The suitors dine—Ctesippus throws an ox’s foot at Ulysses—Theoclymenus foretells disaster and leaves the house.",
    "The trial of the axes, during which Ulysses reveals himself to Eumaeus and Philoetius.",
    "The killing of the suitors—The maids who have misconducted themselves are made to cleanse the cloisters and are then hanged.",
    "Penelope eventually recognises her husband—Early in the morning Ulysses, Telemachus, Eumaeus, and Philoetius leave the town.",
    "The ghosts of the suitors in Hades—Ulysses and his men go to the house of Laertes—The people of Ithaca come out to attack Ulysses, but Minerva concludes a peace.",
]

# The Greek words PG leaves out, in reading order: PG's note number -> the words for each gap.
GREEK = {
    25: ["κρέ’ ὑπέρτερα", "σπλάγχνα"],
    27: ["ὣς φάτο, γήθησεν δὲ θεά, γλαυκῶπις Ἀθήνη, / ὅττι ῥά οἱ πάμπρωτα θεῶν ἠρήσατο πάντων.",
         "χαῖρε δ’ Ἀθηναίη πεπνυμένῳ ἀνδρὶ δικαίῳ, / οὕνεκα οἷ προτέρῃ δῶκε χρύσειον ἄλεισον."],
    28: ["ὑπονηρίτου", "ὑπονηίου"],
    31: ["αὐτῆμαρ δέ οἱ ἦλθε βοὴν ἀγαθὸς Μενέλαος.", "αὐτόματος δέ οἱ ἦλθε βοὴν ἀγαθὸς Μενέλαος.", "αὐτῆμαρ", "αὐτόματος"],
    34: ["αἴθουσαι", "αἴθουσα ἐρίδουπος"],
    41: ["ἐν χερσὶν ἑλών"],
    46: ["πικρὸν ἀποπνείουσαι ἁλὸς πολυβενθέος ὀδμήν"],
    47: ["…τεῖρε γὰρ αἰνῶς / φωκάων ἁλιοτρεφέων ὀλοώτατος ὀδμή", "φώκη"],
    50: ["αἰγίβοτος, καὶ μᾶλλον ἐπήρατος ἱπποβότοιο / οὐ γάρ τις νήσων ἱππήλατος οὐδ’ ἐυλείμων, κ.τ.λ."],
    51: ["αἰγίβοτος, μᾶλλον δ’ ἱππήλατα γ’ ἱπποβότοιο / οὐ γὰρ δὴ νήσων τις ἐπήρατος οὐδ’ ἐυλείμων, κ.τ.λ."],
    52: ["γ’", "δώματα ἠχήεντα", "κέλευσέ τε οἰνοχοῆσαι", "ἱππήλατα ἱπποβότοιο", "γ’"],
    54: ["ἐπήρατος οὔτ’ ἐυλείμων,"],
    62: ["πηγούς."],
    72: ["αἴθουσαι"],
    81: ["ἄνευθε"],
    83: ["λωτὸν ἐρεπτόμενοι"],
    104: ["ἀμφοτέρω δὲ τένοντε καὶ ὀστέα λᾶας ἀναιδὴς / ἄχρις ἀπηλοίησεν", "αὖτις ἔπειτα πέδονδε κυλίνδετο λᾶας ἀναιδής", "λᾶας ἀναιδής"],
    112: ["ἀνερροίβδησε"],
    163: ["ἐννέωρος."],
    177: ["πελέκεων δ’ οὐκ ἤμβροτε πάντων / πρώτης στειλειῆς—"],
    178: ["στειλειή,", "στειλειόν"],
    187: ["ἄγχι παρ’ ὀρσοθύρην", "ἄγχι τῆς ὀρσοθύρης"],
    188: ["ὀρσοθύρα"],
    194: ["(κίονος)"],
}
PREFACE_GREEK = ["Ἦμος", "Ὣς", "ὣς", "ἦμος"]
GAP = re.compile(r"\{Greek\}|\[Footnote Greek\]|\(Footnote Greek\)")
CONTINUED = {37, 38, 51, 52, 53, 54, 129, 143, 144, 145, 146, 177, 178, 192, 193, 194, 203}
# (PG's words, the printed words): slips in the PG text, corrected from the scan.
FIXES = [
    ("spend two-thirds of her time", "spent two-thirds of her time"),
    ("“Il.” vxiii. 349", "“Il.” xviii. 349"),
    ("“Il.” vxiii. 604-606", "“Il.” xviii. 604-606"),
    ("cf. “It.” xxiv. 598", "cf. “Il.” xxiv. 598"),
]
INLINE = ("i", "sup")


def text_of(s):
    """One PG paragraph as Liber HTML: only <i> stays, note markers become @@N@@."""
    s = re.sub(r'<a href="#linknote-(\d+)"[^>]*><sup>\[\d+\]</sup></a>', r"@@\1@@", s)
    s = re.sub(r"<(?!/?i>)[^>]+>", "", s)
    s = html.escape(html.unescape(s.replace("<i>", "\x01").replace("</i>", "\x02")), quote=False)
    s = s.replace("\x01", "<i>").replace("\x02", "</i>")
    s = re.sub(r"\s+", " ", s).strip().replace("—-", "—").replace("--", "—")
    for a, b in FIXES:
        if a in s:
            s = s.replace(a, b)
            used.add(a)
    return s


used = set()


def words(s):
    return len(re.sub(r"<[^>]+>|@@\d+@@", " ", s).split())


class Chapter:
    def __init__(self, n, title, head=None):
        self.n, self.title, self.k, self.h, self.words = n, title, 0, 0, 0
        self.out = [f'  <h1 id="c{n:03d}-h">{head or title}</h1>']

    def p(self, t, cls="", pad="  ", lang=""):
        self.k += 1
        self.words += words(t)
        a = (f' class="{cls}"' if cls else "") + (f' lang="{lang}"' if lang else "")
        self.out.append(f'{pad}<p id="c{self.n:03d}-p{self.k:04d}"{a}>{t}</p>')

    def h2(self, t):
        self.h += 1
        self.out.append(f'  <h2 id="c{self.n:03d}-h{self.h:02d}">{t}</h2>')


def nav(prev, nxt, where):
    return (f'<nav class="chapter-nav {where}" aria-label="Chapters">'
            + (f'<a href="{prev}" rel="prev">‹ Previous</a>' if prev else "<span></span>")
            + '<a href="index.html">Contents</a>'
            + (f'<a href="{nxt}" rel="next">Next ›</a>' if nxt else "<span></span>") + "</nav>")


def page(title, body, links=""):
    return (f'<!doctype html>\n<html lang="{LANG}">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            f'<title>{title}</title>\n<link rel="stylesheet" href="style.css">\n{links}'
            f'<script src="liber.js" defer></script>\n</head>\n<body>\n{body}\n</body>\n</html>\n')


def sections(src):
    """PG's chapters by anchor (pref01, chap01 ...): each a list of (class, inner HTML) paragraphs."""
    out = {}
    for d in src.split('<div class="chapter">')[1:]:
        key = re.search(r'<h2><a id="((?:pref|chap)\d+)"></a>', d)
        if key:
            out[key.group(1)] = re.findall(r'<p(?: class="(\w+)")?>(.*?)</p>', d, re.S)
    return out


def greek(t, words_):
    gaps = GAP.findall(t)
    if len(gaps) != len(words_):
        sys.exit(f"{len(gaps)} gaps for {len(words_)} Greek passages: {t[:90]}")
    it = iter(words_)
    return GAP.sub(lambda m: f'<span lang="grc">{next(it).replace(" / ", "<br>")}</span>', t)


def prefaces(sec):
    c = Chapter(1, "Prefaces")
    c.h2("Preface to First Edition")
    it = iter(PREFACE_GREEK)
    body = [(cls, t) for cls, t in sec["pref01"]]
    for cls, raw in body:
        raw = re.sub(r"\[Greek\]", lambda m: f"\x03{next(it)}\x04", raw)
        if cls == "letter":
            c.out.append("  <blockquote>")
            for part in re.split(r"<br\s*/?>", raw):
                c.p(text_of(part), pad="    ")
            c.out.append("  </blockquote>")
            continue
        t = text_of(raw).replace("\x03", '<span lang="grc">').replace("\x04", "</span>")
        c.p("S. Butler" if t == "S. BUTLER." else t, "signature" if cls == "right" else "")
    c.h2("Preface to Second Edition")
    for cls, raw in sec["pref02"]:
        for part in re.split(r"<br\s*/?>", raw):
            t = text_of(part)
            c.p({"HENRY FESTING JONES.": "Henry Festing Jones", "120 MAIDA VALE, W.9.": "120 Maida Vale, W.9."}.get(t, t),
                "signature" if cls == "right" else "")
    return c


def book(sec, b):
    c = Chapter(b + 1, f"Book {ROMAN[b]}", f'<span class="label">Book</span> {ROMAN[b]}')
    paras = sec[f"chap{b:02d}"]
    cls, raw = paras[0]
    head = text_of(raw)
    norm = lambda s: re.sub(r"[^a-z]", "", re.sub(r"@@\d+@@", "", s).lower())
    if cls != "letter" or norm(head) != norm(SUMMARIES[b - 1]):
        sys.exit(f"Book {b}: the summary does not match PG's: {head}")
    c.p(SUMMARIES[b - 1] + "".join(re.findall(r"@@\d+@@", head)), "bridgehead")
    for cls, raw in paras[1:]:
        if cls:
            sys.exit(f"Book {b}: unexpected class {cls}")
        c.p(text_of(raw))
    return c


def appendix(src):
    c = Chapter(26, "Appendix: The House of Ulysses")
    s = src[src.index("The only points on which I differ from Mr. Lang"):]
    s = s[:s.index("<p><span class=\"pagenum\"><a id=\"Page_18\">")]
    s = re.sub(r'<div class="figcenter".*?</div>', "", s, flags=re.S)
    s = re.sub(r'<span class="pagenum">.*?</span>', "", s, flags=re.S)
    c.p("(Reprinted from <i>The Authoress of the Odyssey</i>.)")
    paras = re.findall(r"<p>(.*?)</p>", "<p>" + s, re.S)
    for t in paras:
        t = text_of(t)
        t = re.sub(r"(<i>[A-Za-z]</i>)'", r"\1’", t)
        t = re.sub(r"<i>([A-Za-z])'</i>", r"<i>\1</i>′", t)
        t = re.sub(r'<i>([A-Za-z])"</i>', r"<i>\1</i>″", t)
        t = re.sub(r'(^|[\s(\[—])"', r"\1“", t).replace('"', "”").replace("παρ'", "παρ’").replace("'", "’")
        t = re.sub(r"([\u0370-\u03ff\u1f00-\u1fff’]+(?: [\u0370-\u03ff\u1f00-\u1fff’]+)*)",
                   lambda m: f'<span lang="grc">{m.group(1)}</span>' if re.search(r"[\u0370-\u1fff]", m.group(1)) else m.group(1), t)
        c.p(t)
    return c


def notes(sec):
    raw = [t for cls, t in sec["chap25"] if cls == "footnote"]
    if len(raw) != 204:
        sys.exit(f"{len(raw)} notes in PG, expected 204")
    out = []
    for i, r in enumerate(raw, 1):
        t = text_of(re.sub(r'<a href="#linknoteref.*?</a>\s*<br\s*/?>', "", r, flags=re.S))
        t = re.sub(r"^\[\s*", "", t) if i not in CONTINUED else t
        if GREEK.get(i):
            t = greek(t, GREEK[i])
        if i in CONTINUED:
            out[-1][-1] = re.sub(r"\s*\]$", "", out[-1][-1])
            out[-1].append(t)
        else:
            out.append([t])
    for paras in out:
        paras[-1] = re.sub(r"\s*\]$", "", paras[-1])
    return out


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    src, auth = (Path(a).read_text(encoding="utf-8") for a in sys.argv[1:])
    sec = sections(src)
    chs = [prefaces(sec)] + [book(sec, b) for b in range(1, 25)] + [appendix(auth)]
    ns = notes(sec)
    OUT.mkdir(parents=True, exist_ok=True)
    seen, files = [], [f"ch-{c.n:03d}.html" for c in chs] + ["notes.html"]
    num = len(chs) + 1
    where = {}
    for i, c in enumerate(chs):
        def ref(m):
            k = int(m.group(1))
            seen.append(k)
            where[k] = files[i]
            return f'<a class="noteref" href="notes.html#c{num:03d}-p{2 * k - 1:04d}" id="noteref-{k}">{k}</a>'
        body = re.sub(r"\s*@@(\d+)@@", ref, "\n".join(c.out))
        prev, nxt = (files[i - 1] if i else None), files[i + 1]
        links = (f'<link rel="prev" href="{prev}">\n' if prev else "") + f'<link rel="next" href="{nxt}">\n'
        (OUT / files[i]).write_text(page(f"{c.title} · {TITLE}", nav(prev, nxt, "top") + "\n<main>\n"
                                         f'<section class="chapter" id="c{c.n:03d}">\n{body}\n</section>\n</main>\n' + nav(prev, nxt, "bottom"), links),
                                    encoding="utf-8")
    if seen != list(range(1, len(ns) + 1)):
        sys.exit(f"{len(seen)} markers for {len(ns)} notes, or out of order")
    items, nw = [], 0
    for k, paras in enumerate(ns, 1):
        body = " ".join(paras)
        # Butler's "See note [64]" counts his own notes, so it can lead there.
        body = re.sub(r"([Nn]ote )\[?(43|64|75|83|156|175)\]?", lambda m: f'{m.group(1)}<a href="#c{num:03d}-p{2 * int(m.group(2)) - 1:04d}">{m.group(2)}</a>', body)
        body = re.sub(r"\s*:\s*$", ".", body) if len(body) < 90 else body
        nw += words(body)
        items.append(f'  <li id="c{num:03d}-p{2 * k - 1:04d}"> <p id="c{num:03d}-p{2 * k:04d}">{body} <a href="{where[k]}#noteref-{k}">↩︎</a></p> </li>')
    last = files[-2]
    (OUT / "notes.html").write_text(page(f"Notes · {TITLE}", nav(last, None, "top") + f'\n<main>\n<section class="chapter notes" id="c{num:03d}">\n'
                                         f'  <h1 id="c{num:03d}-h">Notes</h1>\n  <ol>\n' + "\n".join(items) + "\n</ol>\n</section>\n</main>\n" + nav(last, None, "bottom"),
                                         f'<link rel="prev" href="{last}">\n'), encoding="utf-8")
    if used != {a for a, _ in FIXES}:
        sys.exit(f"fixes not used: {[a for a, _ in FIXES if a not in used]}")
    left = [f for f in files if re.search(r"Greek[\]})]|@@|Gutenberg", (OUT / f).read_text(encoding="utf-8"))]
    if left:
        sys.exit(f"gaps left in {left}")
    mf = OUT / "book.json"
    m = json.loads(mf.read_text(encoding="utf-8")) if mf.exists() else {
        "liber": "0.1", "id": f"urn:liber:{SLUG}:gutenberg-1727", "title": TITLE,
        "authors": [{"name": "Homer", "role": "author"}, {"name": "Samuel Butler", "role": "translator"}],
        "coverAuthor": "Homer · Samuel Butler", "language": LANG, "published": "-725", "edition": "2026-12-27", "rights": "public-domain",
        "source": "https://www.gutenberg.org/ebooks/1727",
        "rights_check": "WORLD (Butler d. 1902; Henry Festing Jones, second preface, d. 1928; 27 Dec 2026)"}
    m["chapters"] = [{"file": f, "title": c.title, "words": c.words} for f, c in zip(files, chs)] + [
        {"file": "notes.html", "title": "Notes", "kind": "notes", "words": nw}]
    mf.write_text(json.dumps(m, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if not (OUT / "index.html").exists():
        toc = "\n".join(f'    <li><a href="{c["file"]}"><span class="toc-title">{c["title"]}</span></a></li>' for c in m["chapters"])
        (OUT / "index.html").write_text(page(TITLE, '<main class="title-page">\n<div class="flow">\n<header class="book-head">\n'
            f'  <h1 class="book-title">{TITLE}</h1>\n  <p class="book-author">Homer</p>\n  <p class="book-meta">Translated by Samuel Butler</p>\n'
            '  <p class="book-meta">Composed about 725 BC</p>\n  <p><a class="start" href="ch-001.html">Start reading</a></p>\n</header>\n'
            f'<nav class="toc" aria-label="Contents">\n  <h2>Contents</h2>\n  <ol class="toc-list">\n{toc}\n  </ol>\n</nav>\n'
            '<section class="about">\n  <h2>About this edition</h2>\n  <p>A Liber edition. Text from <a href="https://www.gutenberg.org/ebooks/1727">Project Gutenberg</a>. Public domain.</p>\n</section>\n</div>\n</main>',
            '<link rel="next" href="ch-001.html">\n'), encoding="utf-8")
    shutil.copy(ROOT / "books/read/liber.js", OUT / "liber.js")
    if not (OUT / "style.css").exists():
        (OUT / "style.css").write_text((ROOT / "books/pride-and-prejudice/style.css").read_text(encoding="utf-8")
                                       + (ROOT / "tools/bulk/shapes.css").read_text(encoding="utf-8"), encoding="utf-8")
    print(len(chs), "chapters,", len(ns), "notes,", sum(c.words for c in chs), "words")


if __name__ == "__main__":
    main()
