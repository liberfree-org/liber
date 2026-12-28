#!/usr/bin/env python3
"""From written layers to a book ready to commit, after the layer writer is done (tools/queue/WRITER.md).

Usage:
  python3 tools/queue/release.py new SLUG...       # a new book: liberq finish, glossary, front and end pages, price, pack, check
  python3 tools/queue/release.py upgrade SLUG...   # a live book that gets more layers: adds them beside the ones it has
  python3 tools/queue/release.py glossary SLUG...  # a live book that only gains a glossary

"upgrade" keeps every layer the live book already has. Sources for the added layers are in tools/<slug>/ as usual;
tools/<slug>/book.json lists only the added layers and extra pages. Set LIBERQ_DIR for "new".
MIT licence. Python 3 standard library only.
"""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, "tools/end-pages")
import liberq  # noqa: E402
import build as endpages  # noqa: E402
import rollout  # noqa: E402

CHECKOUT = "https://buy.stripe.com/8x214oclkaYO5nH3D5ebu05"   # the shared $0.99 link (store/README.md)
ORDER = ["plates", "notes", "money", "people", "places", "glossary"]
CAT = Path("store/catalog.json")


def read(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def write(p, d, indent=2):
    Path(p).write_text(json.dumps(d, ensure_ascii=False, indent=indent) + "\n", encoding="utf-8")


def preview(chapters):
    """The free pages: the first chapters, about 10% of the words, at most 5, never the whole book."""
    total, out, n = sum(c.get("words", 0) for c in chapters), [], 0
    for c in chapters[:5]:
        if out and n >= 300 and (n + c.get("words", 0)) > 0.13 * total:
            break
        out.append(c["file"])
        n += c.get("words", 0)
        if n >= 0.1 * total:
            break
    return out[:max(1, len(chapters) - 1)]


def glossary(slug):
    if (Path("tools") / slug / "glossary.json").exists():
        liberq.run(["python3", "tools/glossary/build.py", slug])
        return len(read(f"books/{slug}/layers/glossary.json")["items"])
    return 0


def fix_rights(slug, pictures=True):
    """The Rights Page names every layer made with AI and every picture source."""
    p, book = Path("books") / slug / "rights.html", read(f"books/{slug}/book.json")
    s = p.read_text(encoding="utf-8")
    ai = [x.get("title", x["id"]) for x in book["layers"] if x.get("ai")]
    if (Path("books") / slug / "timeline.html").exists():
        ai.append("Timeline")
    row = (f"  <p><strong>Made with AI.</strong> These parts were made by Claude, an AI, and are labeled where they appear: the "
           f"{rollout.esc(rollout.serial(ai))}. Nothing made by AI changes the text.</p>")
    s = re.sub(r"  <p><strong>Made with AI\.</strong>.*?</p>", lambda m: row, s, count=1, flags=re.S)
    if pictures and (Path("tools") / slug / "plates.json").exists():
        s = re.sub(r"\n  <p><strong>Pictures\.</strong>.*?</p>", "", s, flags=re.S)
        by = read(f"tools/{slug}/plates.json").get("by", "").strip()
        pics = f"\n  <p><strong>Pictures.</strong> {rollout.esc(by)}{'' if by.endswith('.') else '.'}</p>"
        s = re.sub(r"(  <p><strong>Made with AI\.</strong>.*?</p>)", lambda m: m.group(1) + pics, s, count=1, flags=re.S)
    p.write_text(s, encoding="utf-8")


def pack_and_check(slug):
    liberq.run(["node", "tools/toc-numbers.mjs", slug])
    liberq.run(["node", "tools/reader-sync.mjs"])
    liberq.run(["python3", "tools/liber-pack.py", f"books/{slug}"])
    liberq.run(["node", "tools/libercheck/cli.mjs", f"books/{slug}", "--ids", f"catalog/ids/{slug}.ids.json"])


def highlights(e, slug, gl):
    st = read(f"tools/{slug}/store.json") if Path(f"tools/{slug}/store.json").exists() else {}
    book = Path("books") / slug
    hl = [re.sub(r"\blabelled\b", "labeled", h) for h in e["highlights"]]
    has = lambda w: any(w in h for h in hl)
    new = []
    if (book / "layers/plates.json").exists() and not has("illustrations by"):
        n = sum(1 for _ in read(book / "layers/plates.json")["items"])
        hl.insert(0, f"{n} illustrations by {st.get('illustrator', 'the first illustrators')}, beside the moments they show")
        e["features"] = ["pictures"] + [f for f in e.get("features", []) if f != "pictures"]
    if (book / "layers/places.json").exists() and not has("story map"):
        new.append("A story map that follows the book as you read (written by AI and labeled)")
        e["features"] = e.get("features", []) + ["map"] if "map" not in e.get("features", []) else e["features"]
    if (book / "people.html").exists() and not has("Who’s who"):
        new.append("Who’s who" + (" and a timeline" if (book / "timeline.html").exists() else "") + ", spoiler-safe: nothing past the page you have reached")
    if gl and not has("Glossary"):
        new.append(f"Glossary: {gl} old and unfamiliar words, explained where you meet them (written by AI and labeled)")
    if not (book / "timeline.html").exists():
        hl = [h.replace("Who’s who and a timeline, spoiler-safe", "Who’s who, spoiler-safe") for h in hl]
    at = next((i for i, h in enumerate(hl) if h.startswith("Keep the whole book")), len(hl))
    e["highlights"] = hl[:at] + new + hl[at:]


def entry(slug, gl, new):
    cat = read(CAT)
    e = next(b for b in cat["books"] if b["slug"] == slug)
    highlights(e, slug, gl)
    if new:
        e["price"], e["checkoutUrl"], e["preview"] = 99, CHECKOUT, preview(read(f"books/{slug}/book.json")["chapters"])
    write(CAT, cat)


def new_book(slug):
    gl = glossary(slug)
    book = Path("books") / slug
    if (book / "rights.html").exists():
        raise RuntimeError("already has its front pages: prep it again first")
    liberq.finish([slug])
    if liberq.load_state()[slug]["status"] != "ready":
        raise RuntimeError(liberq.load_state()[slug].get("reason", "finish failed"))
    r = rollout.rollout(slug)
    if r != "ok":
        raise RuntimeError(f"rollout: {r}")
    fix_rights(slug)
    entry(slug, gl, True)
    pack_and_check(slug)


def upgrade(slug, only_glossary=False):
    book, src = Path("books") / slug, Path("tools") / slug
    liberq.run(["node", "tools/media.mjs", "pull", str(book)])
    if not only_glossary:   # a glossary alone leaves the live layers just as they are
        liberq.fix_people(src / "people.json")
        liberq.fix_places(src / "places.json")
        liberq.run(["python3", "tools/liber-layers.py", str(book), str(src)])
    gl = glossary(slug)
    if (book / "layers/places.json").exists():
        (book / "map").mkdir(exist_ok=True)
        for f in liberq.MAP_FILES:
            s_ = Path("books/read/map" if f == "liber-map.js" else "books/around-the-world-in-eighty-days/map") / f
            shutil.copytree(s_, book / "map" / f, dirs_exist_ok=True) if s_.is_dir() else shutil.copy(s_, book / "map" / f)
    cfg, man = read(src / "book.json"), read(book / "book.json")
    old = {x["id"]: x for x in man["layers"]}
    old.update({x["id"]: x for x in cfg["layers"] if (book / x["file"]).exists() and x["id"] != "notes" or x["id"] not in old})
    rank = lambda x: ORDER.index(x["id"]) if x["id"] in ORDER else (99 if x.get("kind") == "audio" else 50)
    man["layers"] = sorted((x for x in old.values() if (book / x["file"]).exists()), key=rank)
    if "plates" in old:
        man.setdefault("layout", "facing")
    have = {x["file"] for x in man["extras"]}
    man["extras"] += [x for x in cfg.get("extras", []) if x["file"] not in have and (book / x["file"]).exists()]
    write(book / "book.json", man)
    cfg["layers"], cfg["extras"] = man["layers"], man["extras"]
    write(src / "book.json", cfg, 1)
    endpages.build(slug)
    fix_rights(slug, not only_glossary)
    entry(slug, gl, False)
    pack_and_check(slug)


if __name__ == "__main__":
    bad = 0
    for s in sys.argv[2:]:
        try:
            {"new": new_book, "upgrade": upgrade, "glossary": lambda x: upgrade(x, True)}[sys.argv[1]](s)
            print(s, "DONE", [x["id"] for x in read(f"books/{s}/book.json")["layers"]], "preview", next(b for b in read(CAT)["books"] if b["slug"] == s).get("preview"))
        except Exception as ex:   # one book failing never stops the rest
            bad += 1
            print(s, "FAILED", str(ex)[-500:])
    sys.exit(1 if bad else 0)
