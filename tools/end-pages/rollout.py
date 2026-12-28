"""Give a Liber book the Lewis and Clark front and end pages: a Rights Page, a Contents page, and the
standard ending pages (Colophon, Bookmarks, My Notes, the book's own reference pages, Liber, Sideways,
Bookstream).

Usage: python3 tools/end-pages/rollout.py <slug> [<slug> ...]
       python3 tools/end-pages/rollout.py --all

What it does to a book whose title page still carries the contents and "About this edition":
  rights.html    the Rights Page, in the standard labeled lines, made from the old "About this edition"
                 text (kept word for word where it exists) and book.json. Nothing is invented: front and
                 back matter only come from the source.
  contents.html  the contents in Lewis and Clark style: front pages, the chapters (parts open into their
                 pages), then the ending pages. tools/toc-numbers.mjs adds page numbers afterwards.
  index.html     the title page: cover, title, author, imprint, Start reading, then "Rights Page · Contents".
  book.json      extras rights, contents, front pages, then the ending chain; "parts" from the old contents
                 when book.json had none (the reader read them from the title page before).
  chapters       "Contents" links go to contents.html; the first chapter's previous page is the last front page.
Then tools/end-pages/build.py writes the ending pages and chains them from the last chapter.

A book that already has rights.html is left alone (Lewis and Clark is the model and is built by hand).
"""
import html, json, re, sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import build as endpages  # noqa: E402

BOOKS = Path("books")
SKIP = {"lewis-and-clark"}
FRONT = re.compile(r"(intro|introduction|preface|foreword|reading-plan)\.html$")
CC = '<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>'
LIBER_LINE = ("Plain web pages you can read in any browser, keep forever, and share freely. No app, no account, "
              "no DRM. Every paragraph has a permanent address: tap <strong>Share</strong> to send a link that "
              'opens at that exact line. <a href="https://liberfree.org">liberfree.org</a>')


def esc(s):
    return html.escape(str(s), quote=False)


def us(s):
    """Our own words are American English (Charlie, 16 Dec)."""
    return re.sub(r"\blabell(ed|ing)\b", r"label\1", s)


def nice(d):
    try:
        y, m, dd = (int(x) for x in d.split("-"))
        return date(y, m, dd).strftime("%B ") + f"{dd}, {y}"
    except Exception:
        return ""


def serial(xs):
    xs = list(xs)
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + (", and " if len(xs) > 2 else " and ") + xs[-1]


def sentences(s):
    """Split a paragraph into sentences without breaking inside tags."""
    out, cur, depth = [], "", 0
    i = 0
    while i < len(s):
        ch = s[i]
        cur += ch
        if ch == "<":
            depth += 1
        elif ch == ">":
            depth -= 1
        elif ch in ".!?" and depth == 0 and i + 1 < len(s) and s[i + 1] == " " and \
                re.match(r" (?:[A-Z“‘<]|\d)", s[i + 1:i + 3]) and not re.search(r"\b(?:Mr|Mrs|Dr|St|ed|vol|no|pp|p|c)\.$", cur):
            out.append(cur.strip())
            cur = ""
        i += 1
    if cur.strip():
        out.append(cur.strip())
    return out


def source_name(url):
    if "standardebooks.org" in url:
        return "Standard Ebooks"
    m = re.search(r"gutenberg\.org/ebooks/(\d+)", url)
    if m:
        return f"Project Gutenberg ebook {m.group(1)}"
    if "gutenberg.org" in url:
        return "Project Gutenberg"
    if "github.com/liberfree-org" in url:
        return "the Liber project on GitHub"
    if "archive.org" in url:
        return "the Internet Archive"
    return re.sub(r"https?://(www\.)?", "", url).split("/")[0]


def about_parts(idx):
    """{label: html} from the old "About this edition" section, in order."""
    m = re.search(r'<section class="about">(.*?)</section>', idx, re.S)
    out = {}
    if not m:
        return out
    for p in re.findall(r"<p>(.*?)</p>", m.group(1), re.S):
        lm = re.match(r"\s*<strong>([^<]+?)[.:]?</strong>\s*(.*)$", p, re.S)
        if lm:
            out[lm.group(1).strip()] = lm.group(2).strip()
    return out


def rights_page(slug, book, idx):
    ab = about_parts(idx)
    title = book["title"] + (f": {book['subtitle']}" if book.get("subtitle") else "")
    authors = [a["name"] for a in book.get("authors", []) if a.get("role", "author") == "author"] or \
        [a["name"] for a in book.get("authors", [])]
    src = book.get("source", "")
    rows = []
    when = nice(book.get("edition", ""))
    rows.append(("Edition", f"<cite>{esc(title)}</cite>. The Sideways edition{', ' + when if when else ''}. A Liber ebook."))
    rows.append(("Publisher", 'Published by Sideways, <a href="https://sideways.com">sideways.com</a>.'))

    if ab.get("Text"):
        text = us(ab["Text"])
    else:
        text = (f"{esc(serial(authors))}, " if authors else "") + f"<cite>{esc(book['title'])}</cite>" + \
            (f", first published {esc(book['published'])}." if book.get("published") else ".")
        if "standardebooks.org" in src:
            text += f' The transcription comes from <a href="{esc(src)}">Standard Ebooks</a>, who dedicate their work to the public domain (CC0).'
        elif src:
            text += f' From <a href="{esc(src)}">{esc(source_name(src))}</a>.'
    rows.append(("Text", text))

    # Rights: the old Rights line, word for word, less the sentences about this edition's own licence,
    # which move to "This edition".
    edition = []
    if ab.get("Rights"):
        if book.get("rights", "public-domain") != "public-domain":
            rights = ab["Rights"]
        else:
            keep = []
            for s in sentences(ab["Rights"]):
                (edition if "Liber contributors" in s else keep).append(s)
            rights = " ".join(keep)
    else:
        rc = str(book.get("rights_check", ""))
        rights = "The text is in the public domain" + \
            (" worldwide." if rc.startswith("WORLD") else
             " in the United States. It may still be in copyright in other countries." if rc.startswith("US") else ".")
    if rights:
        rows.append(("Rights", us(rights)))
    if book.get("rights", "public-domain") == "public-domain":
        if edition:
            rows.append(("This edition", us(" ".join(edition)) + " Copy, share and adapt them; just say where they came from."))
        else:
            rows.append(("This edition", f"The cover design, layout and styling are by the Liber contributors, licensed {CC}. "
                                         "Copy, share and adapt them; just say where they came from."))
    for k, v in ab.items():   # anything else the old page said (The Book, Re-bound's "Who made it")
        if k not in ("Text", "Rights", "Layers", "Share"):
            rows.append((k, us(v)))

    ai = [L.get("title", L["id"]) for L in book.get("layers", []) if L.get("ai")]
    if ai:
        rows.append(("Made with AI", f"These parts were made by Claude, an AI, and are labeled where they appear: "
                                     f"the {esc(serial(ai))} layer{'s' if len(ai) > 1 else ''}. Nothing made by AI changes the text."))
    if ab.get("Layers"):
        rows.append(("Layers", us(ab["Layers"])))

    srcs = []
    if src:
        srcs.append(f'Text: <a href="{esc(src)}">{esc(source_name(src))}</a>.')
    ca = book.get("coverArt") or {}
    if ca.get("artist") or ca.get("title"):
        bits = ", ".join(x for x in [esc(ca.get("artist", "")), f"<cite>{esc(ca['title'])}</cite>" if ca.get("title") else ""] if x)
        srcs.append(f"Cover: {bits}" + (f" ({esc(ca['year'])})" if ca.get("year") else "") + ".")
    for L in book.get("layers", []):
        if L.get("kind") == "audio" and L.get("about") and "LibriVox" in L["about"]:
            first = sentences(L["about"])[0].rstrip(".")
            srcs.append(f"Read to me: {esc(first)}.")
    if srcs:
        rows.append(("Sources", " ".join(srcs)))

    gb = str(book.get("language", "")).lower() in ("en-gb", "en-ca")
    rows.append(("Language", "Our own words, on this page and in the notes and labels, are in American English. " +
                 ("The text keeps the author’s British spelling." if gb else "The text keeps the author’s own spelling.")))
    rows.append(("Corrections", 'Found a mistake? Tell us at <a href="https://github.com/liberfree-org/liber/issues">github.com/liberfree-org/liber/issues</a>.'))
    rows.append(("Liber", LIBER_LINE))
    body = "\n".join(f"  <p><strong>{esc(a)}.</strong> {b}</p>" for a, b in rows)
    body += f'\n  <p class="rights-id">{esc(book.get("id", "urn:liber:" + slug))}' + \
        (f' · edition {esc(book["edition"])}' if book.get("edition") else "") + "</p>"
    return front_page("Rights Page", book, "index.html", "contents.html",
                      f'<div class="flow extra book-page rights-page rights" id="rights">\n<h1 class="extra-title">Rights Page</h1>\n{body}\n</div>')


def front_page(title, book, prev, nxt, inner):
    nav = f'<a href="{prev}" rel="prev">‹ Previous</a><a href="contents.html">Contents</a><a href="{nxt}" rel="next">Next ›</a>'
    return f"""<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · {esc(book["title"])}</title>
<link rel="stylesheet" href="style.css">
<link rel="prev" href="{prev}">
<link rel="next" href="{nxt}">
<script src="liber.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Pages">{nav}</nav>
<main>
{inner}
</main>
<nav class="chapter-nav bottom" aria-label="Pages">{nav}</nav>
</body>
</html>
"""


def toc_items(idx, book):
    """The chapter list from the old contents, as Lewis and Clark nests it: a part opens into its pages.
    Returns (list html, parts for book.json)."""
    toc = re.search(r'<nav class="toc"[^>]*>(.*?)</nav>', idx, re.S).group(1)
    groups, cur = [], None   # [(part title or None, [li html])]
    for m in re.finditer(r'<h3>(.*?)</h3>|<li class="toc-part">(.*?)</li>|(<li><a href="ch-\d+\.html.*?</li>)', toc, re.S):
        if m.group(3):
            if cur is None:
                cur = (None, [])
                groups.append(cur)
            cur[1].append(m.group(3).strip())
        else:
            cur = ((m.group(1) or m.group(2)).strip(), [])
            groups.append(cur)
    out, parts = [], []
    for name, lis in groups:
        if name is None:
            out += [f"    {li}" for li in lis]
            continue
        if not lis:
            continue
        first = re.search(r'href="(ch-(\d+)\.html)', lis[0])
        parts.append({"title": html.unescape(re.sub(r"<[^>]+>", "", name)), "from": int(first.group(2))})
        out.append(f'    <li><a href="{first.group(1)}"><span class="toc-title">{name}</span></a>\n     <ol>\n' +
                   "\n".join(f"      {li}" for li in lis) + "\n     </ol></li>")
    return "\n".join(out), parts


def contents_page(book, items, front):
    fl = ['    <li><a href="index.html"><span class="toc-title">Title page</span></a></li>',
          '    <li><a href="rights.html"><span class="toc-title">Rights Page</span></a></li>'] + \
        [f'    <li><a href="{x["file"]}"><span class="toc-title">{esc(x["title"])}</span></a></li>' for x in front]
    nxt = front[0]["file"] if front else book["chapters"][0]["file"]
    inner = f"""<div class="flow extra book-page contents-page">
<h1 class="extra-title">Contents</h1>
<nav class="toc" aria-label="Contents" id="contents">
  <ol class="toc-list toc-front">
{chr(10).join(fl)}
  </ol>
  <ol class="toc-list">
{items}
  </ol>

<ol class="toc-list toc-end">
    <li></li>
  </ol>
</nav>
</div>"""
    return front_page("Contents", book, "rights.html", nxt, inner)


def title_page(idx):
    idx = re.sub(r'\n?<nav class="toc".*?</nav>', "", idx, flags=re.S)
    idx = re.sub(r'\n?<section class="about">.*?</section>', "", idx, flags=re.S)
    links = '<p class="title-links"><a href="rights.html">Rights Page</a> · <a href="contents.html">Contents</a></p>'
    if 'class="extras-links"' in idx:
        idx = re.sub(r'<p class="extras-links">.*?</p>', links, idx, flags=re.S)
    else:
        idx = re.sub(r'(<p><a class="start"[^\n]*</p>)', lambda m: m.group(1) + "\n  " + links, idx, count=1)
    if 'class="book-imprint"' not in idx:
        idx = re.sub(r'(\n(\s*)<p><a class="start")', lambda m: f'\n{m.group(2)}<p class="book-imprint">Sideways</p>' + m.group(1), idx, count=1)
    idx = re.sub(r'<link rel="next" href="[^"]*">', '<link rel="next" href="rights.html">', idx)
    if '<link rel="next"' not in idx:
        idx = idx.replace('<link rel="stylesheet" href="style.css">', '<link rel="stylesheet" href="style.css">\n<link rel="next" href="rights.html">', 1)
    return idx


def rollout(slug):
    root = BOOKS / slug
    if slug in SKIP or (root / "rights.html").exists():
        return "skip"
    idx_p = root / "index.html"
    idx = idx_p.read_text(encoding="utf-8")
    if '<nav class="toc"' not in idx:
        return "no contents on title page"
    book = json.loads((root / "book.json").read_text(encoding="utf-8"))

    items, parts = toc_items(idx, book)
    extras = [x for x in book.get("extras", []) if x["file"] not in ("rights.html", "contents.html")]
    front = [x for x in extras if FRONT.search(x["file"])]
    rest = [x for x in extras if x not in front]

    (root / "rights.html").write_text(rights_page(slug, book, idx), encoding="utf-8")
    (root / "contents.html").write_text(contents_page(book, items, front), encoding="utf-8")
    idx_p.write_text(title_page(idx), encoding="utf-8")

    if parts and not book.get("parts"):
        book["parts"] = parts
    book["extras"] = [{"file": "rights.html", "title": "Rights Page"}, {"file": "contents.html", "title": "Contents"}] + front + rest
    (root / "book.json").write_text(json.dumps(book, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Front pages (an Introduction) sit between the Contents and the first chapter.
    book["_slug"] = slug
    chain = ["contents.html"] + [x["file"] for x in front] + [book["chapters"][0]["file"]]
    for i, x in enumerate(front):
        endpages.relink(root / x["file"], x["title"], book, chain[i], (chain[i + 2], "Next"))
    for f in sorted(root.glob("ch-*.html")):
        s = f.read_text(encoding="utf-8")
        t = s.replace('<a href="index.html">Contents</a>', '<a href="contents.html">Contents</a>')
        if f.name == book["chapters"][0]["file"]:
            t = t.replace('<link rel="prev" href="index.html">', f'<link rel="prev" href="{chain[-2]}">')
            head = t.split("</head>")[0]
            if '<link rel="prev"' not in head:
                t = t.replace('<link rel="stylesheet" href="style.css">', f'<link rel="stylesheet" href="style.css">\n<link rel="prev" href="{chain[-2]}">', 1)
        if t != s:
            f.write_text(t, encoding="utf-8")

    endpages.build(slug)
    return "ok"


if __name__ == "__main__":
    args = sys.argv[1:]
    unpublished = {b["slug"] for b in json.loads(Path("store/unpublished.json").read_text())["books"]}
    slugs = sorted(d.name for d in BOOKS.iterdir() if (d / "book.json").exists() and d.name not in unpublished) \
        if args == ["--all"] else args
    for s in slugs:
        print(s, rollout(s))
