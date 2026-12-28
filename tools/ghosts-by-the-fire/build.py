#!/usr/bin/env python3
"""First build of Ghosts by the Christmas Fire: a Sideways anthology from several sources.

Usage: python3 tools/ghosts-by-the-fire/build.py [--work /tmp/gbf]

Each story in stories.json is converted on its own with the normal Liber converters
(tools/bulk/pg_convert.py for Project Gutenberg, tools/bulk/se_convert.py for Standard
Ebooks, cut down to the story's own files), then the pieces are joined into one book:
chapters renumbered in order (IDs c001-p0001 as usual), each story's heading gives
its author and year, and book.json lists every author plus, per chapter, whose story
it is ("author", an anthology extension readers may ignore).

Like every Liber converter, this is for the first build only. Once the book is
published its paragraph IDs are frozen (catalog/ids/ghosts-by-the-fire.ids.json):
after that, edit books/ghosts-by-the-fire/ directly.

Licence: MIT (see LICENSE). The stories are public domain.
"""
import json
import re
import shutil
import subprocess
import sys
import urllib.request
from html import escape
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
sys.path.insert(0, str(REPO / "tools" / "bulk"))
import se_convert  # noqa: E402  (page, nav, index_page)

CONF = json.loads((HERE / "stories.json").read_text(encoding="utf-8"))
SLUG = CONF["slug"]
BOOK = REPO / "books" / SLUG
WORK = Path(sys.argv[sys.argv.index("--work") + 1]) if "--work" in sys.argv else Path("/tmp/gbf")
UA = {"User-Agent": "Liber build (liberfree.org)"}


def fetch(url, dest):
    if not dest.exists():
        req = urllib.request.Request(url, headers=UA)
        dest.write_bytes(urllib.request.urlopen(req, timeout=120).read())
    return dest


def convert(s):
    out = WORK / "pieces" / s["id"]
    shutil.rmtree(out, ignore_errors=True)
    entry = {"slug": s["id"], "title": s["title"], "authors": [{"name": s["author"], "role": "author"}],
             "language": CONF["language"], "published": s["year"], "edition": CONF["edition"]}
    if "pg" in s:
        src = fetch(f"https://www.gutenberg.org/cache/epub/{s['pg']}/pg{s['pg']}-images.html",
                    WORK / f"pg{s['pg']}.html")
        entry.update({k: s[k] for k in ("pg", "start", "start_after", "start_tag", "stop", "chapters",
                                         "subheads", "titles", "fixes") if k in s})
        entry["smart_quotes"] = True
        e = WORK / f"{s['id']}.json"
        e.write_text(json.dumps(entry, ensure_ascii=False), encoding="utf-8")
        cmd = ["python3", str(REPO / "tools/bulk/pg_convert.py"), str(src), str(out), str(e)]
    else:
        repo = WORK / "se" / s["se"]
        if not repo.exists():
            subprocess.run(["git", "clone", "-q", "--depth", "1",
                            f"https://github.com/standardebooks/{s['se']}", str(repo)], check=True)
        cut = WORK / "se-cut" / s["id"]
        shutil.rmtree(cut, ignore_errors=True)
        shutil.copytree(repo, cut, ignore=shutil.ignore_patterns(".git", "images"))
        opf = cut / "src/epub/content.opf"
        t = opf.read_text(encoding="utf-8")
        keep = set(s["files"])
        t = re.sub(r'\s*<itemref idref="([^"]+)"[^>]*/>',
                   lambda m: m.group(0) if m.group(1) in keep else "", t)
        opf.write_text(t, encoding="utf-8")
        entry["source"] = s["se_url"]
        e = WORK / f"{s['id']}.json"
        e.write_text(json.dumps(entry, ensure_ascii=False), encoding="utf-8")
        cmd = ["python3", str(REPO / "tools/bulk/se_convert.py"), str(cut), str(out), str(e)]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(f"{s['id']}: {r.stderr[-2000:]}")
    return out


def body_of(html):
    m = re.search(r'<section class="chapter[^"]*" id="(c\d{3})">\n(.*)\n</section>\n</main>', html, re.S)
    return m.group(1), m.group(2)


def main():
    (WORK / "pieces").mkdir(parents=True, exist_ok=True)
    (WORK / "se").mkdir(parents=True, exist_ok=True)
    chapters, parts, units = [], [], []
    for s in CONF["stories"]:
        piece = convert(s)
        man = json.loads((piece / "book.json").read_text(encoding="utf-8"))
        chs = [c for c in man["chapters"] if c.get("kind") != "notes"]
        if len(chs) > 1:
            parts.append({"title": f"{s['title']}, by {s['author']} ({s['year']})", "from": len(units) + 1})
        for k, c in enumerate(chs):
            old, inner = body_of((piece / c["file"]).read_text(encoding="utf-8"))
            for d in s.get("drop", []):   # half-titles and repeated headings in the source
                inner, n_ = re.subn(r"\n?\s*" + d, "", inner, count=1, flags=re.S)
                if not n_:
                    raise SystemExit(f"{s['id']}: drop pattern not found: {d}")
            seen = {}   # renumber paragraphs 1..n after drops (IDs are frozen only once published)
            inner = re.sub(rf"\b{old}-p(\d{{4}})", lambda m: f"{old}-p{seen.setdefault(m.group(1), len(seen) + 1):04d}", inner)
            hs = {}
            inner = re.sub(rf"\b{old}-h(\d{{2}})", lambda m: f"{old}-h{hs.setdefault(m.group(1), len(hs) + 1):02d}", inner)
            units.append((s, k, len(chs), c, old, inner))
    for n, (s, k, total, c, old, inner) in enumerate(units, 1):
        new = f"c{n:03d}"
        inner = re.sub(rf'\b{old}(-|")', lambda m: new + m.group(1), inner)
        byline = f"{s['author']}, {s['year']}"
        if total == 1:
            title, sub = s["title"], byline
            head = f'  <h1 id="{new}-h">{escape(title, quote=False)} <span class="sub">{escape(byline, quote=False)}</span></h1>'
        else:
            title, sub = s["title"], c["title"]
            head = (f'  <h1 id="{new}-h"><span class="label">{escape(title, quote=False)}</span> '
                    f'<span class="sub">{escape(c["title"], quote=False)}</span></h1>')
        inner = re.sub(r'^\s*<h1 id="[^"]+">.*?</h1>', head, inner, count=1, flags=re.S)
        if not inner.lstrip().startswith("<h1"):
            inner = head + "\n" + inner
        f = f"ch-{n:03d}.html"
        prev_f = f"ch-{n - 1:03d}.html" if n > 1 else None
        next_f = f"ch-{n + 1:03d}.html" if n < len(units) else None
        body = (se_convert.nav(prev_f, next_f, "top") + f'\n<main>\n<section class="chapter" id="{new}">\n'
                + inner + "\n</section>\n</main>\n" + se_convert.nav(prev_f, next_f, "bottom"))
        links = (f'<link rel="prev" href="{prev_f}">\n' if prev_f else "") + (f'<link rel="next" href="{next_f}">\n' if next_f else "")
        BOOK.mkdir(parents=True, exist_ok=True)
        (BOOK / f).write_text(se_convert.page(CONF["language"], f"{title} · {CONF['title']}", body, links), encoding="utf-8")
        words = len(re.sub(r"<[^>]+>", " ", " ".join(re.findall(r"<p[^>]*>(.*?)</p>", inner, re.S))).split())
        chapters.append({"file": f, "title": title, "subtitle": sub, "author": s["author"], "words": words})
    authors, seen = [], set()
    for s in CONF["stories"]:
        if s["author"] not in seen:
            seen.add(s["author"])
            authors.append({"name": s["author"], "role": "author"})
    sources = [f"https://www.gutenberg.org/ebooks/{s['pg']}" if "pg" in s else s["se_url"] for s in CONF["stories"]]
    manifest = {
        "liber": "0.1", "id": f"urn:liber:{SLUG}:sideways", "title": CONF["title"], "subtitle": CONF["subtitle"],
        "authors": authors, "byline": CONF["byline"], "coverAuthor": CONF["coverAuthor"], "publisher": "Sideways", "language": CONF["language"],
        "published": f"{CONF['stories'][0]['year'] if False else min(s['year'] for s in CONF['stories'])}–{max(s['year'] for s in CONF['stories'])}",
        "edition": CONF["edition"], "rights": "public-domain", "source": sources[0], "sources": sources,
        "rights_check": "WORLD: every author died by 1936 (Sideways, 14 Dec 2026)",
        "chapters": chapters, "parts": parts,
    }
    (BOOK / "book.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    idx = se_convert.index_page(manifest, parts)
    names = [a["name"] for a in authors]
    idx = re.sub(r'<p class="book-author">.*?</p>', f'<p class="book-author">{escape(", ".join(names[:-1]) + " and " + names[-1])}</p>', idx)
    idx = re.sub(r'<p class="book-meta">First published .*?</p>',
                 f'<p class="book-meta">{escape(CONF["subtitle"])}. Collected by Sideways; first published {manifest["published"]}</p>', idx)
    idx = idx.replace('<h2>Contents</h2>', '<h2>Contents</h2>\n  <p class="toc-intro"><a href="introduction.html">Introduction</a></p>', 1)
    (BOOK / "index.html").write_text(idx, encoding="utf-8")
    print(json.dumps({"chapters": len(chapters), "words": sum(c["words"] for c in chapters),
                      "per_story": {s["id"]: sum(c["words"] for c in chapters if c["title"] == s["title"]) for s in CONF["stories"]}}, indent=1))
    # Quotation-mark fixes (frame quotes, Gaskell house style, one mis-curled quote)
    subprocess.run([sys.executable, str(Path(__file__).with_name("fix_quotes.py"))], check=True)


if __name__ == "__main__":
    main()
