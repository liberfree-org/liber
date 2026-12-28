#!/usr/bin/env python3
"""Layer sources for Begin Again, from the live books it is made of plus extra.json.

Usage: python3 tools/begin-again/layers.py     (from the repo root, after build.py)

Notes, people, and glossary entries already written for the live books are carried over for the chapters this
anthology uses, with new chapter numbers. extra.json adds what the anthology needs, drops what no longer fits,
and holds the timeline and the map. Writes notes.json, people.json, glossary.json, timeline.json, and places.json,
which tools/liber-layers.py and tools/glossary/build.py read. MIT licence.
"""
import json
import re
from html import unescape
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOOLS = HERE.parent
CONF = json.loads((HERE / "selections.json").read_text(encoding="utf-8"))
X = json.loads((HERE / "extra.json").read_text(encoding="utf-8"))
BY = "Written by Claude (AI) for the Liber edition. Not yet reviewed by a person."
HEAD = {"by": BY, "ai": True, "licence": "CC-BY-4.0"}


def load(book, kind):
    return json.loads((TOOLS / book / f"{kind}.json").read_text(encoding="utf-8"))


def write(kind, data):
    (HERE / f"{kind}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def text(n):
    s = (TOOLS.parent / "books" / CONF["slug"] / f"ch-{n:03d}.html").read_text(encoding="utf-8")
    return unescape(re.sub(r"<[^>]+>", "", s.split("<main>")[1].split("</main>")[0]))


def main():
    new = {}
    for s in CONF["selections"]:
        for c in s["chapters"]:
            new[(s["book"], c)] = len(new) + 1
    books = list(dict.fromkeys(b for b, _ in new))
    texts = {n: text(n) for n in new.values()}

    notes = [[new[(b, c)], phrase, X["reword"].get(phrase, t)] for b in books for c, phrase, t in load(b, "notes")["notes"]
             if (b, c) in new and phrase not in X["drop_notes"]] + X["notes"]
    notes.sort(key=lambda r: (r[0], texts[r[0]].find(r[1])))
    write("notes", {"id": "notes", "title": "Notes", **HEAD, "description": X["notes_about"], "notes": notes})

    # A name is only looked for in the chapters of the book it came from.
    people, seen, found = [], {p["id"] for p in X["people"]}, {}
    for b in books:
        chs = [n for (bb, _), n in new.items() if bb == b]
        for p in load(b, "people")["people"]:
            hits = [n for n in chs if any(re.search(rf"\b{re.escape(x)}\b", texts[n]) for x in p["names"])]
            if not hits or p["id"] in seen or p["id"] in X["drop_people"]:
                continue
            files = [f"ch-{n:03d}.html" for n in hits]
            if p["id"] in found:   # two of the books name this person
                found[p["id"]]["in"] = sorted({*found[p["id"]]["in"], *files})
                continue
            found[p["id"]] = {"id": p["id"], "name": p["name"], "names": p["names"], "about": X["reword_people"].get(p["id"], p["about"]), "in": files}
            people.append(found[p["id"]])
    for pid, chs in X["also_in"].items():   # named there, but not listed by that chapter's own book
        found[pid]["in"] = sorted({*found[pid]["in"], *(f"ch-{n:03d}.html" for n in chs)})
    people = X["people"] + people
    placed = {x for f in X["families"] for x in f["children"]}
    assert placed == {p["id"] for p in people}, placed ^ {p["id"] for p in people}
    write("people", {"id": "people", "title": "Who’s who", **HEAD, "description": "Tap a name to see who they are.",
                     "lede": X["people_lede"], "families": [{"parents": [], "also": [], **f} for f in X["families"]], "people": people, "marriages": []})

    gloss, have = list(X["glossary"]), {w.lower() for g in X["glossary"] for w in g[1]}
    whole = "\n".join(texts.values())
    for b in books:
        for head, forms, meaning in load(b, "glossary")["items"]:
            keep = [w for w in forms if w.lower() not in have and re.search(rf"\b{re.escape(w)}\b", whole, re.I)]
            if keep and head not in X["drop_glossary"]:
                have |= {w.lower() for w in keep}
                gloss.append([head, keep, meaning])
    write("glossary", {"description": X["glossary_about"], "items": gloss})
    write("timeline", {"id": "timeline", "title": "Timeline", **HEAD, "lede": X["timeline_lede"], "events": X["timeline"]})
    write("places", X["places"])
    print(len(notes), "notes,", len(people), "people,", len(gloss), "words,", len(X["timeline"]), "events")


if __name__ == "__main__":
    main()
