#!/usr/bin/env python3
"""First build of Begin Again: a Sideways anthology made from books that are already live.

Usage: python3 tools/begin-again/build.py        (from the repo root)

selections.json names chapters of live Liber books. Each is lifted from books/<book>/ as it stands (those texts
have already been checked against their sources), renumbered into one book (IDs c001-p0001 as usual), and given
a heading with its author and year. Then:
  - footnotes by editors and translators are left out; an author's own ("keep_notes") move to notes.html
  - "fix" and "insert_after" are the only changes to the words, each with its reason in selections.json
  - the recordings our live books already have are carried over (layers/audio*), pointed at the new IDs
  - every chapter is compared word for word with the live book it came from; any other difference stops the build

For the first build only. Once the book is published its paragraph IDs are frozen
(catalog/ids/begin-again.ids.json): after that, edit books/begin-again/ directly.

Licence: MIT (see LICENSE). The texts are public domain.
"""
import json
import re
import shutil
import sys
from html import escape, unescape
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
sys.path.insert(0, str(REPO / "tools" / "bulk"))
import se_convert  # noqa: E402  (page, nav, index_page)

CONF = json.loads((HERE / "selections.json").read_text(encoding="utf-8"))
SLUG = CONF["slug"]
BOOK = REPO / "books" / SLUG
NOTEREF = re.compile(r'<a class="noteref" href="notes\.html#([^"]+)" id="[^"]+">[^<]*</a>')


def words(html):
    return unescape(re.sub(r"<[^>]+>", " ", html)).split()


def section(path):
    s = path.read_text(encoding="utf-8")
    m = re.search(r'<section class="chapter[^"]*" id="(c\d{3})">\n(.*)\n</section>\n</main>', s, re.S)
    return m.group(1), m.group(2)


def note_item(book, ref):
    """The text of one footnote in a live book's notes.html, without its back link."""
    s = (REPO / "books" / book / "notes.html").read_text(encoding="utf-8")
    m = re.search(rf'<li id="{ref}">(.*?)</li>', s, re.S)
    t = re.sub(r'\s*<a href="[^"]*">↩︎</a>', "", m.group(1))
    return re.sub(r"^\s*<p[^>]*>|</p>\s*$", "", t.strip()).strip()


def main():
    shutil.rmtree(BOOK, ignore_errors=True)
    BOOK.mkdir(parents=True)
    units = [(s, c) for s in CONF["selections"] for c in s["chapters"]]
    notes_no = len(units) + 1
    chapters, notes, audio, recordings = [], [], {}, []
    for n, (s, c) in enumerate(units, 1):
        src, new = REPO / "books" / s["book"], f"c{n:03d}"
        man = json.loads((src / "book.json").read_text(encoding="utf-8"))
        entry = next(x for x in man["chapters"] if x["file"] == f"ch-{c:03d}.html")
        old, inner = section(src / f"ch-{c:03d}.html")
        before = words(re.sub(r"<h1.*?</h1>", "", NOTEREF.sub("", inner), count=1, flags=re.S))

        def noteref(m):
            if m.group(1) not in s.get("keep_notes", []):
                return ""
            k = len(notes) + 1
            notes.append((n, k, note_item(s["book"], m.group(1))))
            return f'<a class="noteref" href="notes.html#c{notes_no:03d}-p{2 * k - 1:04d}" id="noteref-{k}">{k}</a>'
        inner = NOTEREF.sub(noteref, inner)
        inner = re.sub(r'^\s*<h1 id="[^"]+">.*?</h1>\n?', "", inner, count=1, flags=re.S)
        expect = list(before)
        for a, b in s.get("fix", []):
            assert inner.count(a) == 1, a
            inner = inner.replace(a, b)
            expect = " ".join(expect).replace(a, b).split()
        for ins in s.get("insert_after", []):
            m = re.search(rf'<p id="[^"]+">{re.escape(ins["text"])}</p>', inner)
            inner = inner[:m.end()] + " " + ins["html"].replace("{id}", f"{old}-pNEW1") + inner[m.end():]
            i = expect.index(ins["text"])
            expect[i + 1:i + 1] = words(ins["html"])
        # Renumber paragraphs 1..n in page order, keeping a map for the recordings.
        ids = {f"{old}-h": f"{new}-h"}
        for m in re.finditer(rf'id="({old}-p(?:\d{{4}}|NEW\d))"', inner):
            ids[m.group(1)] = f"{new}-p{len([k for k in ids if '-p' in k]) + 1:04d}"
        inner = re.sub(rf"{old}-p(?:\d{{4}}|NEW\d)", lambda m: ids[m.group(0)], inner)
        inner = re.sub(rf'\b{old}(?=[-"])', new, inner)
        got = words(NOTEREF.sub("", re.sub(r'<a class="noteref".*?</a>', "", inner)))
        if got != expect:
            raise SystemExit(f"{s['book']} ch {c}: words differ from the live book")

        title = s.get("title") or s.get("titles", {}).get(str(c)) or entry["title"]
        byline = s.get("bylines", {}).get(str(c)) or s["byline"]
        head = (f'  <h1 id="{new}-h">{escape(title, quote=False)} '
                f'<span class="sub">{escape(byline, quote=False)}</span></h1>')
        f = f"ch-{n:03d}.html"
        prev_f = f"ch-{n - 1:03d}.html" if n > 1 else None
        next_f = f"ch-{n + 1:03d}.html" if n < len(units) else "notes.html"
        body = (se_convert.nav(prev_f, next_f, "top") + f'\n<main>\n<section class="chapter" id="{new}">\n'
                + head + "\n" + inner.lstrip("\n") + "\n</section>\n</main>\n" + se_convert.nav(prev_f, next_f, "bottom"))
        links = (f'<link rel="prev" href="{prev_f}">\n' if prev_f else "") + f'<link rel="next" href="{next_f}">\n'
        (BOOK / f).write_text(se_convert.page(CONF["language"], f"{title} · {CONF['title']}", body, links), encoding="utf-8")
        chapters.append({"file": f, "title": title, "subtitle": byline, "author": s["author"], "words": entry["words"]})

        # Recordings: same narrator, same file and times, new IDs.
        ap = src / "layers" / "audio.json"
        if ap.exists():
            a = json.loads(ap.read_text(encoding="utf-8"))
            ch = a["chapters"].get(f"ch-{c:03d}.html")
            if ch:
                rec = {k: a[k] for k in ("reader", "title", "page", "archive")}
                if rec not in recordings:
                    recordings.append(rec)
                times = json.loads((src / ch["file"]).read_text(encoding="utf-8"))
                for it in times["items"]:
                    it["at"] = re.sub(rf"^{old}-(?:p\d{{4}}|h)(?=$|-)", lambda m: ids[m.group(0)], it["at"])
                    it["at"] = re.sub(rf"^{old}(?=-)", new, it["at"])
                (BOOK / "layers/audio").mkdir(parents=True, exist_ok=True)
                (BOOK / f"layers/audio/ch-{n:03d}.json").write_text(json.dumps(times, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
                audio[f] = {**ch, "file": f"layers/audio/ch-{n:03d}.json", "rec": recordings.index(rec)}

    nid = f"c{notes_no:03d}"
    lis = "\n".join(f'  <li id="{nid}-p{2 * k - 1:04d}"> <p id="{nid}-p{2 * k:04d}">{t} '
                    f'<a href="ch-{n:03d}.html#noteref-{k}">↩︎</a></p> </li>' for n, k, t in notes)
    last = f"ch-{len(units):03d}.html"
    body = (se_convert.nav(last, None, "top") + f'\n<main>\n<section class="chapter notes" id="{nid}">\n  <h1 id="{nid}-h">Notes</h1>\n'
            f"  <ol>\n{lis}\n</ol>\n</section>\n</main>\n" + se_convert.nav(last, None, "bottom"))
    (BOOK / "notes.html").write_text(se_convert.page(CONF["language"], f"Notes · {CONF['title']}", body, f'<link rel="prev" href="{last}">\n'), encoding="utf-8")
    chapters.append({"file": "notes.html", "title": "Notes", "kind": "notes", "words": sum(len(words(t)) for _, _, t in notes)})

    if audio:
        readers = [r["reader"].replace(",", "") for r in recordings]   # "Carl Vonnoh, III" would read as two people in a list
        layer = {"liber-layer": "0.1", "id": "audio", "kind": "recording", "reader": ", ".join(readers[:-1]) + ", and " + readers[-1],
                 "title": "Several LibriVox recordings", "page": recordings[0]["page"], "archive": recordings[0]["archive"],
                 "rights": "public-domain", "aligned": "Timings found by matching a faster-whisper transcript to the text (tools/audio/align.py).",
                 "chapters": audio, "readers": readers, "recordings": recordings}
        (BOOK / "layers/audio.json").write_text(json.dumps(layer, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    authors = [{"name": x, "role": "author"} for x in dict.fromkeys(s["author"] for s in CONF["selections"])] + \
              [{"name": x, "role": "translator"} for x in CONF["translators"]]
    books = list(dict.fromkeys(s["book"] for s in CONF["selections"]))
    sources = [json.loads((REPO / "books" / b / "book.json").read_text(encoding="utf-8"))["source"] for b in books]
    manifest = {"liber": "0.1", "id": f"urn:liber:{SLUG}:sideways", "title": CONF["title"], "subtitle": CONF["subtitle"],
                "authors": authors, "byline": CONF["byline"], "coverAuthor": CONF["coverAuthor"], "publisher": "Sideways",
                "language": CONF["language"], "published": CONF["published"], "edition": CONF["edition"], "rights": "public-domain",
                "source": sources[0], "sources": sources, "rights_check": CONF["rights_check"], "chapters": chapters,
                "parts": CONF["parts"], "fiction": False}
    (BOOK / "book.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    idx = se_convert.index_page(manifest, CONF["parts"])
    names = [a["name"] for a in authors if a["role"] == "author"]
    idx = re.sub(r'<p class="book-author">.*?</p>', f'<p class="book-author">{escape(", ".join(names[:-1]) + ", and " + names[-1])}</p>', idx)
    idx = re.sub(r'<p class="book-meta">First published .*?</p>', f'<p class="book-meta">{escape(CONF["subtitle"])}. Collected by Sideways</p>', idx)
    (BOOK / "index.html").write_text(idx, encoding="utf-8")
    for f in ("introduction.html", "reading-plan.html"):
        if (HERE / "pages" / f).exists():
            shutil.copy(HERE / "pages" / f, BOOK / f)
    print(json.dumps({"chapters": len(units), "words": sum(c["words"] for c in chapters), "recorded": len(audio), "notes": len(notes)}))


if __name__ == "__main__":
    main()
