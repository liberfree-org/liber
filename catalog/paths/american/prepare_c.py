#!/usr/bin/env python3
"""Even out Project Gutenberg's files for batch c of the american shelf before tools/bulk/pg_convert.py.

Usage: python3 catalog/paths/american/prepare_c.py <folder of PG html files, named <pg>.html> <out folder> [slug ...]

Headings, captions, contents pages and publishers' matter only (and, in Puck, paragraphs a picture broke in two are
joined); no word of the authors' text is changed. MIT licence.
"""
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "tools" / "bulk"))
from pg_convert import Smart  # noqa: E402

SMALL = {"a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "into", "of", "on", "or", "the", "to", "with", "nor"}


def norm(s):
    return " ".join(s.split())


def curl_lines(s):
    """Curl straight quotes in verse one line at a time, so a line's opening quote is not read as closing."""
    for sp in s.select("div.stanza > span"):
        sm = Smart(True)
        for br in sp.find_all("br"):
            br.extract()
        for x in list(sp.find_all(string=True)):
            if not x.strip():
                continue
            x.replace_with(NavigableString(sm(str(x).lstrip("\n") if sm.prev == " " else str(x))))


def elisions(s):
    """The wrong-way apostrophe at the start of a dropped-letter word (straight ones too, before curling)."""
    pat = re.compile(r"(?<![^\W_])[‘'](?=(em|ere|twas|tis|ave|cause)\b)")
    for x in list(s.find_all(string=pat)):
        x.replace_with(NavigableString(pat.sub("’", str(x))))


def title(t):
    words = norm(t).strip(" .").lower().split()
    out = []
    for i, w in enumerate(words):
        if i and i < len(words) - 1 and w.strip("“”‘’,;:") in SMALL and not out[-1].endswith((";", ":", "—")) and w[0] not in "“‘":
            out.append(w)
        else:
            out.append(re.sub(r"[^\W\d_]", lambda m: m.group(0).upper(), w, count=1))
    t = " ".join(out)
    t = re.sub(r"([-—])([a-zæ])", lambda m: m.group(1) + m.group(2).upper(), t)
    return t.replace("O’more", "O’More").replace("Mr. ", "Mr. ")


def load(path):
    s = BeautifulSoup(path.read_text(encoding="utf-8", errors="replace"), "html.parser")
    for el in s.select(".pg-boilerplate, #pg-header, #pg-footer, span.pagenum, script, style, .trnote"):
        el.extract()
    return s


def heads(s, pat=None):
    return [h for h in s.find_all(re.compile("^h[1-6]$")) if pat is None or re.search(pat, norm(h.get_text(" ")))]


def cut_before(el):
    while el is not None and el.name != "body":
        for x in list(el.previous_siblings):
            x.extract()
        el = el.parent


def cut_from(el):
    while el is not None and el.name != "body":
        for x in list(el.next_siblings):
            x.extract()
        parent = el.parent
        el.extract() if el.name != "body" and not el.contents else None
        el = parent


def remove_from(el):
    parent = el.parent
    for x in list(el.next_siblings):
        x.extract()
    el.extract()
    while parent is not None and parent.name != "body":
        for x in list(parent.next_siblings):
            x.extract()
        parent = parent.parent


def pictures(s):
    for el in s.select("div.figcenter, div.figleft, div.figright, div.fig, div.xhtml_center, div.caption"):
        if el.find("img") or "caption" in (el.get("class") or []):
            el.extract()
    for el in s.find_all("img"):
        el.extract()


def rename(s, h, text, name="h2"):
    n = s.new_tag(name)
    n.string = text
    h.replace_with(n)
    return n


def rejoin(s):
    """Join a paragraph that a picture or page break stopped in mid-sentence: only rules and page anchors
    stand between, the first part has no closing punctuation, and the second starts in lowercase or a picture's
    rules stood between (the second may then start with a name)."""
    def gap(x):
        if isinstance(x, NavigableString):
            return not x.strip()
        return x.name == "hr" or "pg_body_wrapper" in (x.get("class") or []) and not norm(x.get_text())

    for p in s.body.find_all("p", recursive=False):
        if p.parent is None or not re.search(r"[^\W\d_]$|[,;]$", norm(p.get_text())):
            continue
        between, n = [], p.next_sibling
        while n is not None and gap(n):
            between.append(n)
            n = n.next_sibling
        ruled = any(isinstance(x, Tag) and x.name == "hr" for x in between)   # the rules that framed a picture
        if not between or n is None or n.name != "p" or not (ruled or norm(n.get_text())[:1].islower()):
            continue
        for x in between:
            x.extract()
        last = p.contents[-1]
        if isinstance(last, NavigableString):
            last.replace_with(NavigableString(str(last).rstrip()))
        p.append(" ")
        for x in list(n.contents):
            p.append(x)
        n.extract()


def puck(s):
    pictures(s)
    rejoin(s)
    cut_before(heads(s, "^WELAND.S SWORD$")[0])
    names = {"WELAND'S SWORD": "Weland’s Sword", "ON THE GREAT WALL": "On the Great Wall"}
    subs = {"BRITISH-ROMAN SONG": "A British-Roman Song (A.D. 406)"}
    last = None
    for h in heads(s):
        t = norm(h.get_text(" "))
        if h.name == "h3":
            last = names.get(t, t.replace("'Dymchurch Flit'", "‘Dymchurch Flit’").replace("o' the", "o’ the"))
            rename(s, h, last)
        elif h.name == "h4":
            new = subs["BRITISH-ROMAN SONG"] if "BRITISH-ROMAN" in t else title(t) if t.isupper() else t
            new = new.replace("'Dymchurch Flit'", "‘Dymchurch Flit’").replace("'", "’")
            prev = h.find_previous(["h2", "p", "div", "blockquote"])
            while prev is not None and prev.name == "div" and not norm(prev.get_text()):
                prev = prev.find_previous(["h2", "p", "div", "blockquote"])
            if prev is not None and prev.name == "h2" and new.lower() == norm(prev.get_text()).lower():
                h.extract()          # the story's title printed twice with nothing between
            else:
                rename(s, h, new, "h4")
    # the converter reads only classed lines of a stanza: class every line
    for st in s.select("div.stanza"):
        for sp in st.find_all("span", recursive=False):
            for br in sp.find_all("br"):
                br.extract()
            if not any(re.match(r"i\d", c) for c in sp.get("class") or []):
                sp["class"] = ["line"]
    curl_lines(s)


def jungle(s):
    elisions(s)
    cut_before(heads(s, "^HOW FEAR CAME$")[0])
    names = {"MOWGLI’S SONG AGAINST PEOPLE": "Mowgli’s Song Against People", "‘ANGUTIVAUN TAINA’": "‘Angutivaun Taina’",
             "CHIL’S SONG": "Chil’s Song", "THE KING’S ANKUS": "The King’s Ankus"}
    for h in heads(s):
        t = norm(h.get_text(" "))
        rename(s, h, names.get(t) or title(t), h.name)


def garden(s):
    pictures(s)
    for a in s.find_all("a", href="#TN"):
        a.find_parent("div", class_="stanza").extract()   # the source's marker to its note
    cut_before(heads(s, "^TO ALISON CUNNINGHAM$")[0])
    sig = [p for p in s.find_all("p") if norm(p.get_text()) == "R. L. S."][0]
    first = heads(s, "^BED IN SUMMER$")[0]
    for el in list(sig.find_all_next()):
        if el is first or first in el.descendants:
            if el is first:
                break
            continue
        el.extract()
    hist = heads(s, "^HISTORICAL ASSOCIATIONS$")[0]
    envoys = heads(s, "^ENVOYS$")[0]
    # the last verses, missing from the scanned copy and supplied in the source's note
    raw = BeautifulSoup(RAW, "html.parser").select_one(".trnote")
    extra = raw.select_one("div.poem")
    envoys.insert_before(extra)
    cut = heads(s, "SCRIBNER ILLUSTRATED CLASSICS")
    if cut:
        remove_from(cut[0])
    pre = None
    for h in heads(s):
        t = norm(h.get_text(" "))
        if t in ("THE CHILD ALONE", "GARDEN DAYS", "ENVOYS"):
            pre = title(t)
            h.extract()
            continue
        new = title(t).replace("'", "’").replace("Sea-side", "Sea-Side")
        rename(s, h, f"{pre}: {new}" if pre else new)
        pre = None
    curl_lines(s)


def wonder(s):
    pre = s.find("a", id="PREFACE").parent
    cut_before(pre)
    porch, day = "Tanglewood Porch", "Tanglewood Play-Room"
    secs = [("PREFACE", "Preface")]
    for anchor, place, story, a2 in [
            ("THE_GORGONS_HEAD", porch, "The Gorgon’s Head", "TANGLEWOOD_PORCH"),
            ("THE_GOLDEN_TOUCH", "Shadow Brook", "The Golden Touch", "SHADOW_BROOK_AFTER_THE_STORY"),
            ("THE_PARADISE_OF_CHILDREN", day, "The Paradise of Children", "TANGLEWOOD_PLAY-ROOM"),
            ("THE_THREE_GOLDEN_APPLES", "Tanglewood Fireside", "The Three Golden Apples", "TANGLEWOOD_FIRESIDE"),
            ("THE_MIRACULOUS_PITCHER", "The Hill-Side", "The Miraculous Pitcher", "THE_HILL-SIDE"),
            ("THE_CHIMAERA", "Bald Summit", "The Chimæra", "BALD_SUMMIT")]:
        secs += [(anchor + "_1", f"{place}: Introductory to {story}"), (anchor + "_2", story), (a2, f"{place}: After the Story")]
    marks = []
    for anchor, name in secs:
        a = s.find("a", id=anchor)
        p = a.find_parent("p")
        h = s.new_tag("h2")
        h.string = name
        p.insert_before(h)
        marks.append(h)
    for h in marks:
        letter, p = None, None
        for el in h.find_all_next(["p", "img"]):
            if el.name == "img":
                if "splitl" in (el.get("class") or []):
                    letter = el["alt"]
                continue
            t = norm(el.get_text())
            if not t:
                continue
            if set(el.get("class") or []) & {"center", "centertp", "centerbp", "centertbp"}:
                el["class"] = ["drop"]
                continue
            p = el
            break
        drop = p.find("span", class_="dropcap")
        if drop:
            head = drop.get_text()
            drop.replace_with("")
        else:
            assert letter, h.get_text()
            head = letter
        first = p.find(string=lambda x: x.strip())
        text = head + str(first).lstrip()
        # the small capitals after the drop cap: "PERSEUS was" -> "Perseus was"
        m = re.match(r"^([“\"]?)((?:[A-Z’']+\b[ ,]*)+)", text)
        caps = m.group(2)
        words = caps.lower()
        words = words[0].upper() + words[1:]
        words = re.sub(r"\b(eustace|bright|cousin|midas|i)\b", lambda w: w.group(1).capitalize(), words)
        print("   drop cap:", repr(m.group(2)), "->", repr(words))
        first.replace_with(m.group(1) + words + text[m.end():])
    for el in s.select("p.drop, p.center, p.centertp, p.centerbp, p.centertbp"):
        el.extract()
    pictures(s)
    for el in s.find_all("table"):
        el.extract()          # contents and list of designs


def tanglewood(s):
    cut_before(heads(s, "^THE WAYSIDE")[0])
    for h in heads(s):
        t = norm(h.get_text(" "))
        rename(s, h, "The Wayside: Introductory" if "WAYSIDE" in t else title(t).replace("'", "’"))


def wouldbe(s):
    elisions(s)
    ded = heads(s, "^TO My Dear Son")[0]
    cut_before(ded)
    for el in list(ded.find_next_siblings()):
        if el.name == "h2" and el.get_text().strip().startswith("CHAPTER"):
            break
        el.extract()
    p = s.new_tag("p")
    p.string = "To My Dear Son Fabian Bland"
    h = rename(s, ded, "Dedication")
    h.insert_after(p)
    for h in heads(s, "^CHAPTER"):
        t = re.sub(r"^CHAPTER \d+\.\s*", "", norm(h.get_text(" ")))
        t = title(t).replace("Uncle’S", "Uncle’s").replace("Uncle’s Grandmother", "Uncle’s Grandmother")
        rename(s, h, t)
    for pre in s.find_all("pre"):
        if re.match(r"\s*Note [A-E]\.", pre.get_text()):
            p = s.new_tag("p")
            p.string = norm(pre.get_text())
            pre.replace_with(p)


def limberlost(s):
    pictures(s)
    ded = heads(s, "^To All Girls")[0]
    cut_before(ded)
    p = s.new_tag("p")
    for i, line in enumerate(["To All Girls Of The Limberlost", "In General", "And One", "Jeanette Helen Porter", "In Particular"]):
        if i:
            p.append(s.new_tag("br"))
        p.append(line)
    assert norm(ded.get_text(" ")) == "To All Girls Of The Limberlost In General And One Jeanette Helen Porter In Particular"
    rename(s, ded, "Dedication").insert_after(p)
    rename(s, heads(s, "^CHARACTERS")[0], "Characters")
    toc = heads(s, "^CONTENTS$")[0]
    first = heads(s, "^CHAPTER I$")[0]
    for el in list(toc.find_all_next()):
        if el is first or first in el.descendants:
            if el is first:
                break
            continue
        el.extract()
    toc.extract()
    for h in heads(s, "^CHAPTER [IVXL]+$"):
        sub = h.find_next_sibling("h3")
        rename(s, h, title(sub.get_text(" ")))
        sub.extract()


def penrod(s):
    elisions(s)
    ded = s.select_one("div.h4")
    cut_before(ded)
    for el in list(ded.find_next_siblings()):
        if el.name == "h2":
            break
        el.extract()
    for d in s.select("div.h4"):
        d.name = "p"
    h = s.new_tag("h2")
    h.string = "Dedication"
    s.select_one("p.h4").insert_before(h)
    for h in heads(s, "^CHAPTER"):
        t = re.sub(r"^CHAPTER [IVXL]+ ", "", norm(h.get_text(" ")))
        rename(s, h, title(t).replace("'", "’"))
    for h in s.find_all("h3"):
        h.extract()          # picture captions


def numbered(s):
    """Chapters with no titles: "Chapter I"."""
    for h in heads(s):
        t = norm(h.get_text(" "))
        m = re.fullmatch(r"(?:CHAPTER )?([IVXL]+)", t)
        if m:
            rename(s, h, "Chapter " + m.group(1))


def custom(s):
    cut_before(heads(s, "^I$")[0])
    remove_from(heads(s, "^THE END$")[0])
    numbered(s)
    for h in s.find_all("h5"):
        h.name = "p"


def reef(s):
    cut_before(heads(s, "^BOOK I$")[0])
    book = None
    words = {"I": "One", "II": "Two", "III": "Three", "IV": "Four", "V": "Five"}
    for h in heads(s):
        t = norm(h.get_text(" "))
        if t.startswith("BOOK "):
            book = "Book " + words[t.split()[1]]
            h.extract()
        else:
            rename(s, h, (f"{book}: " if book else "") + "Chapter " + t)
            book = None


def american(s):
    pictures(s)
    cut_before(heads(s, "^CHAPTER I$")[0])
    remove_from(heads(s, "^THE END$")[0])
    numbered(s)


def europeans(s):
    cut_before(heads(s, "^CHAPTER I$")[0])
    end = [p for p in s.find_all("p") if norm(p.get_text()) == "The End"]
    assert len(end) == 1
    end[0].extract()
    slip = s.find(string=re.compile("relating history “"))
    slip.replace_with(NavigableString(str(slip).replace("relating history “", "relating history—”")))
    numbered(s)


BOOKS = {"puck-of-pooks-hill": (15976, puck), "the-second-jungle-book": (1937, jungle),
         "a-childs-garden-of-verses": (25609, garden), "a-wonder-book-for-girls-and-boys": (32242, wonder),
         "tanglewood-tales": (976, tanglewood), "the-wouldbegoods": (794, wouldbe),
         "a-girl-of-the-limberlost": (125, limberlost), "penrod": (402, penrod),
         "the-custom-of-the-country": (11052, custom), "the-reef": (283, reef),
         "the-american": (177, american), "the-europeans": (179, europeans)}

if __name__ == "__main__":
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    for slug in sys.argv[3:] or BOOKS:
        pg, fn = BOOKS[slug]
        RAW = (src / f"{pg}.html").read_text(encoding="utf-8", errors="replace")
        soup = load(src / f"{pg}.html")
        if fn is garden:
            RAW_SOUP = None
        print(slug)
        fn(soup)
        (out / f"{slug}.html").write_text(str(soup), encoding="utf-8")
