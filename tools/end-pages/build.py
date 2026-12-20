"""Write the four standard ending pages of a Liber book: Colophon, Liber, Sideways, Bookstream.

Usage: python3 tools/end-pages/build.py <slug>
The Liber, Sideways and Bookstream pages scroll (class media-page); the Colophon turns like a chapter.
Book-specific colophon lines come from tools/end-pages/books/<slug>.json ("colophon": [[label, text], ...]).
The pages are listed in book.json "extras" and chained from the last chapter's "The end".
Draft for PR 300; Liber owns the reader side (see the PR).
"""
import html, json, re, sys
from pathlib import Path

PAGES = [("end-colophon.html", "Colophon"), ("end-liber.html", "Liber"),
         ("end-sideways.html", "Sideways"), ("end-bookstream.html", "Bookstream")]


def esc(s):
    return html.escape(s, quote=False)


def page(title, book, prev, nxt, body, scroll=False):
    nav = (f'<a href="{prev}">‹ {"The end" if prev.startswith("ch-") else "Back"}</a>' if prev else '<span></span>') + \
          ('<a href="contents.html">Contents</a>' if (Path("books") / book["_slug"] / "contents.html").exists() else '<a href="index.html">Contents</a>') + (f'<a href="{nxt[0]}">{nxt[1]} ›</a>' if nxt else '<span></span>')
    nl_next = f'\n<link rel="next" href="{nxt[0]}">' if nxt else ""
    return f"""<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · {esc(book["title"])}</title>
<link rel="stylesheet" href="style.css">
<link rel="prev" href="{prev}">{nl_next}
<script src="liber.js" defer></script>
</head>
<body>
<nav class="chapter-nav top" aria-label="Pages">{nav}</nav>
<main>
<div class="flow extra {"media-page" if scroll else "book-page"} end-page" id="{title.lower().replace(" ", "-")}">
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


# Liber, Sideways and Bookstream pages: a built-in copy from the site's about.json (so the page works
# offline and in the .liber and EPUB files), swapped for the live copy when the reader is online.
# No cookies, no referrer, plain text only (built with textContent), https links only.
LIVE_JS = """(function () {
  var box = document.querySelector("[data-live]");
  if (!box || !window.fetch || !navigator.onLine) return;
  var slug = box.getAttribute("data-slug");
  fetch(box.getAttribute("data-live"), { credentials: "omit", cache: "no-cache", referrerPolicy: "no-referrer" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      var rows = Array.isArray(d && d.blocks) && d.blocks.length ? d.blocks : (d && d.lines);
      if (!Array.isArray(rows) || !rows.length) return;
      var safe = function (u) { return typeof u === "string" && /^https:\\/\\//.test(u); };
      var out = document.createDocumentFragment();
      /* A line is a heading ({heading}), a list ({items}) or a paragraph: optional bold label, then
         text or parts (strings and {href, text} links), then an optional link at the end. */
      var para = function (l, tag) {
        var p = document.createElement(tag);
        if (l.label) {
          var b = document.createElement("strong"), lb = String(l.label);
          b.textContent = /[.?!:]$/.test(lb) ? lb : lb + ".";
          p.appendChild(b);
        }
        var parts = Array.isArray(l.parts) ? l.parts : (l.text ? [String(l.text)] : []);
        if (l.link) parts = parts.concat(parts.length ? [" ", l.link] : [l.link]);
        if (l.label && parts.length) p.appendChild(document.createTextNode(" "));
        parts.forEach(function (x) {
          if (typeof x === "string") p.appendChild(document.createTextNode(x));
          else if (x && safe(x.href)) { var a = document.createElement("a"); a.href = x.href; a.textContent = String(x.text || x.href); p.appendChild(a); }
          else if (x && x.text) p.appendChild(document.createTextNode(String(x.text)));
        });
        return p;
      };
      rows.forEach(function (l) {
        if (!l) return;
        if (l.heading) { var h2 = document.createElement("h2"); h2.textContent = String(l.heading); out.appendChild(h2); return; }
        if (Array.isArray(l.items)) {
          var list = document.createElement("ul"); list.className = "more";
          l.items.forEach(function (it) { if (it) list.appendChild(para(it, "li")); });
          out.appendChild(list); return;
        }
        out.appendChild(para(l, "p"));
      });
      var more = (d.more || []).filter(function (m) { return m && m.slug !== slug && safe(m.href); });
      if (more.length) {
        var h = document.createElement("h2"); h.textContent = "More from Sideways"; out.appendChild(h);
        var ul = document.createElement("ul"); ul.className = "more";
        more.forEach(function (m) {
          var li = document.createElement("li"), a = document.createElement("a");
          a.href = m.href;
          if (m.text) {   /* a plain line with a link at the end, e.g. "And lots more at Bookstream.Global" */
            li.appendChild(document.createTextNode(String(m.text) + " "));
            a.textContent = String(m.linkText || m.href); li.appendChild(a);
          } else {
            var c = document.createElement("cite");
            c.textContent = String(m.title || ""); a.appendChild(c); li.appendChild(a);
            if (m.author) li.appendChild(document.createTextNode(", " + m.author));
          }
          ul.appendChild(li);
        });
        out.appendChild(ul);
      }
      box.textContent = ""; box.appendChild(out);
      window.dispatchEvent(new Event("resize"));
    })
    .catch(function () {});
})();
"""


def live(url, local, slug):
    """The built-in copy of a site's about.json, marked to be refreshed from url."""
    d = json.loads(Path(local).read_text(encoding="utf-8"))
    def para(l, tag):
        lb = l.get("label", "")
        head = f'<strong>{esc(lb if lb[-1:] in ".?!:" else lb + ".")}</strong> ' if lb else ""
        parts = l.get("parts") or ([l["text"]] if l.get("text") else [])
        if l.get("link"):
            parts = parts + ([" "] if parts else []) + [l["link"]]
        body = "".join(esc(x) if isinstance(x, str) else f'<a href="{esc(x["href"])}">{esc(x.get("text", x["href"]))}</a>'
                       for x in parts)
        return f"<{tag}>{(head + body).rstrip()}</{tag}>"
    out = []
    for l in d.get("blocks") or d["lines"]:
        if l.get("heading"):
            out.append(f'<h2>{esc(l["heading"])}</h2>')
        elif "items" in l:
            out.append('<ul class="more">' + "".join(para(i, "li") for i in l["items"]) + "</ul>")
        else:
            out.append(para(l, "p"))
    more = [m for m in d.get("more", []) if m.get("slug") != slug]
    if more:
        out.append("<h2>More from Sideways</h2>")
        out.append('<ul class="more">' + "".join(
            f'<li>{esc(m["text"])} <a href="{esc(m["href"])}">{esc(m.get("linkText", m["href"]))}</a></li>' if m.get("text") else
            f'<li><a href="{esc(m["href"])}"><cite>{esc(m["title"])}</cite></a>{(", " + esc(m["author"])) if m.get("author") else ""}</li>'
            for m in more) + "</ul>")
    return f'<div class="end-live" data-live="{url}" data-slug="{slug}">\n' + "\n".join(out) + "\n</div>\n<script src=\"end-live.js\" defer></script>"


def build(slug):
    root = Path("books") / slug
    book = json.loads((root / "book.json").read_text(encoding="utf-8"))
    book["_slug"] = slug
    cfg_p = Path(__file__).parent / "books" / f"{slug}.json"
    cfg = json.loads(cfg_p.read_text(encoding="utf-8")) if cfg_p.exists() else {}
    t = esc(book["title"])

    colophon = '<p class="lede">How this book was made.</p>\n' + lines(
        [(a, esc(b)) for a, b in cfg.get("colophon", [
            ["Made by", "Sideways, with Claude, an AI made by Anthropic."],
            ["Checked", "libercheck and a person’s review before release."]])])

    liber = live("https://liberfree.org/about.json", "books/about.json", slug)
    sideways = live("https://sideways.com/about.json", "sideways/about.json", slug)
    bs = f"https://bookstream.global/books/{slug}/"
    bookstream = live("https://bookstream.global/about.json", "store/site/about.json", slug) + \
        f'\n<p class="end-this-book"><strong>This book.</strong> <a href="{bs}">{bs.replace("https://", "")}</a></p>'

    # Media chapters (Text, Pictures, Audio, Sound, Video, Notes, Maps) after the Colophon, when the
    # book's config asks for them ("media": true). They scroll, and so do the Liber, Sideways and Bookstream
    # pages (Charlie, 20 Dec: their text comes from the sites and runs long). About the Authors and the
    # Colophon turn like chapters.
    media = []
    if cfg.get("media"):
        sys.path.insert(0, str(Path(__file__).parent))
        from media import media_pages, BOOKMARKS_JS
        media = media_pages(root)
        (root / "reader-lists.js").write_text(BOOKMARKS_JS.lstrip(), encoding="utf-8")
    # About the Authors, before the Colophon, when the book's config lists them ("authors": [[name, life], ...]).
    authors = []
    if cfg.get("authors"):
        body = (f'<p class="lede">{esc(cfg["authors_about"])}</p>\n' if cfg.get("authors_about") else "") + \
            "\n".join(f"<h2>{esc(n)}</h2>\n<p>{esc(t)}</p>" for n, t in cfg["authors"])
        authors = [("end-authors.html", "About the Authors", body, False)]
    seq = authors + [(PAGES[0][0], PAGES[0][1], colophon, False)] + [(f, t_, b, True) for f, t_, b in media] + \
          [(f, t_, b, True) for (f, t_), b in zip(PAGES[1:], [liber, sideways, bookstream])]
    last = book["chapters"][-1]["file"]
    for i, (f, title, body, scroll) in enumerate(seq):
        prev = last if i == 0 else seq[i - 1][0]
        nxt = seq[i + 1][:2] if i + 1 < len(seq) else None
        (root / f).write_text(page(title, book, prev, nxt, body, scroll), encoding="utf-8")
    for old in root.glob("media-*.html"):
        if old.name not in {x[0] for x in seq}:
            old.unlink()

    (root / "end-live.js").write_text(LIVE_JS.lstrip(), encoding="utf-8")
    names = {x[0] for x in seq}
    book["extras"] = [x for x in book.get("extras", []) if x["file"] not in names and not x["file"].startswith("media-")] + \
        [{"file": x[0], "title": x[1]} for x in seq]
    book.pop("_slug", None)
    (root / "book.json").write_text(json.dumps(book, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # The Contents page's list of ending pages follows the same order.
    cp = root / "contents.html"
    if cp.exists():
        c = cp.read_text(encoding="utf-8")
        items = "\n".join(f'    <li><a href="{x[0]}"><span class="toc-title">{esc(x[1])}</span></a></li>' for x in seq)
        c = re.sub(r'(    <li><a href="end-(?:authors|colophon)\.html">.*?</li>\n)(?:    <li><a href="(?:end|media)-[^"]+">.*?</li>\n)*',
                   lambda m: items + "\n", c, count=1, flags=re.S)
        cp.write_text(c, encoding="utf-8")

    ch = root / last
    s = ch.read_text(encoding="utf-8")
    s = re.sub(r'<span class="the-end">The end</span>', f'<a class="the-end" href="{seq[0][0]}">The end · {seq[0][1]} ›</a>', s)
    s = re.sub(r'<a class="the-end" href="(?:end|media)-[^"]+">[^<]*</a>', f'<a class="the-end" href="{seq[0][0]}">The end · {seq[0][1]} ›</a>', s)
    s = re.sub(r'<link rel="next" href="(?:end|media)-[^"]+">', f'<link rel="next" href="{seq[0][0]}">', s)
    if 'rel="next"' not in s.split("</head>")[0]:
        s = s.replace("</head>", f'<link rel="next" href="{seq[0][0]}">\n</head>', 1)
    ch.write_text(s, encoding="utf-8")


if __name__ == "__main__":
    build(sys.argv[1])
