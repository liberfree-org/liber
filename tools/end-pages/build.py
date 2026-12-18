"""Write the four standard ending pages of a Liber book: Colophon, Liber, Sideways, Bookstream.

Usage: python3 tools/end-pages/build.py <slug>
Book-specific colophon lines come from tools/end-pages/books/<slug>.json ("colophon": [[label, text], ...]).
The pages are listed in book.json "extras" and chained from the last chapter's "The end".
Draft for PR 300; Liber owns the reader side (see the PR).
"""
import html, json, re, sys
from pathlib import Path

PAGES = [("end-colophon.html", "Colophon"), ("end-liber.html", "Liber"),
         ("end-sideways.html", "Sideways"), ("end-bookstream.html", "Bookstream")]
MORE = ["ghosts-by-the-fire", "the-book-re-bound", "lewis-and-clark"]   # More from Sideways, newest last


def esc(s):
    return html.escape(s, quote=False)


def page(title, book, prev, nxt, body):
    nav = (f'<a href="{prev}">‹ {"The end" if prev.startswith("ch-") else "Back"}</a>' if prev else '<span></span>') + \
          '<a href="index.html">Contents</a>' + (f'<a href="{nxt[0]}">{nxt[1]} ›</a>' if nxt else '<span></span>')
    return f"""<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · {esc(book["title"])}</title>
<link rel="stylesheet" href="style.css">
<script src="liber.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Pages">{nav}</nav>
<main>
<div class="flow extra end-page" id="{title.lower()}">
<h1 class="extra-title">{title}</h1>
{body}
</div>
</main>
<nav class="chapter-nav bottom" aria-label="Pages">{nav}</nav>
</body>
</html>
"""


def lines(pairs):
    return "\n".join(f"<p><strong>{esc(a)}.</strong> {b}</p>" for a, b in pairs)


def build(slug):
    root = Path("books") / slug
    book = json.loads((root / "book.json").read_text(encoding="utf-8"))
    cfg_p = Path(__file__).parent / "books" / f"{slug}.json"
    cfg = json.loads(cfg_p.read_text(encoding="utf-8")) if cfg_p.exists() else {}
    cat = {b["slug"]: b for b in json.loads(Path("store/catalog.json").read_text(encoding="utf-8"))["books"]}
    t = esc(book["title"])

    colophon = '<p class="lede">How this book was made.</p>\n' + lines(
        [(a, esc(b)) for a, b in cfg.get("colophon", [
            ["Made by", "Sideways, with Claude, an AI made by Anthropic."],
            ["Checked", "libercheck and a person’s review before release."]])])

    liber = lines([
        ("What you are reading", f"<cite>{t}</cite> is a Liber book: a folder of plain web pages. It opens in any browser, on any device, with no app and no account."),
        ("Yours to keep", "No DRM. Download the <code>.liber</code> file and it is yours: it opens offline, at your page, and nobody can take it back."),
        ("Layers", "Pictures, maps, narration, music and notes sit on top of the text in separate files and never change it. Turn each one on or off in Settings. Anything an AI made says so."),
        ("Share any line", "Every paragraph has a permanent address. Select a few words and tap <strong>Share</strong> to send a link that opens at that exact line, or a picture of the quote."),
        ("Open", "The format is open: the spec is CC BY 4.0 and the reader and tools are MIT-licensed, so anyone can make, sell or read Liber books. The name “Liber” and its logo are not covered by those licenses."),
        ("Learn more", '<a href="https://liberfree.org">liberfree.org</a>'),
    ])

    more = "".join(f'<li><a href="https://bookstream.global/books/{s}/"><cite>{esc(cat[s]["title"])}</cite></a>, {esc(cat[s]["author"])}</li>'
                   for s in MORE if s in cat and s != slug)
    sideways = lines([
        ("The publisher", f"<cite>{t}</cite> is published by Sideways. We publish books worth keeping: old books made new, with their pictures, maps and voices beside the text, and new books written for the way people read now."),
        ("Rights first", "Every book is checked before we publish it. Public-domain texts are used only where they are free everywhere, or are marked where they are free in the United States alone. Anything an AI made is labeled."),
        ("Authors", 'Sideways also publishes for outside authors. Tell us about your book at <a href="https://sideways.com">sideways.com</a>.'),
    ]) + (f'\n<h2>More from Sideways</h2>\n<ul class="more">{more}</ul>' if more else "")

    bs = f"https://bookstream.global/books/{slug}/"
    bookstream = lines([
        ("Where to read", f'Bookstream is where Sideways books are read, bought and kept. This book’s page: <a href="{bs}">{bs.replace("https://", "")}</a>.'),
        ("Your library", "Free books open straight away. A book you buy opens on every device you sign in on, and you can always download its <code>.liber</code> file or an EPUB for other readers, such as Kindle or Kobo."),
        ("Found a mistake?", 'Tell us at <a href="https://github.com/liberfree-org/liber/issues">github.com/liberfree-org/liber/issues</a> and the next edition will fix it.'),
        ("Browse", '<a href="https://bookstream.global">bookstream.global</a>'),
    ])

    bodies = [colophon, liber, sideways, bookstream]
    last = book["chapters"][-1]["file"]
    for i, ((f, title), body) in enumerate(zip(PAGES, bodies)):
        prev = last if i == 0 else PAGES[i - 1][0]
        nxt = PAGES[i + 1] if i + 1 < len(PAGES) else None
        (root / f).write_text(page(title, book, prev, nxt, body), encoding="utf-8")

    names = {f for f, _ in PAGES}
    book["extras"] = [x for x in book.get("extras", []) if x["file"] not in names] + [{"file": f, "title": t_} for f, t_ in PAGES]
    (root / "book.json").write_text(json.dumps(book, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    ch = root / last
    s = ch.read_text(encoding="utf-8")
    s = re.sub(r'<span class="the-end">The end</span>', f'<a class="the-end" href="{PAGES[0][0]}">The end · {PAGES[0][1]} ›</a>', s)
    ch.write_text(s, encoding="utf-8")


if __name__ == "__main__":
    build(sys.argv[1])
