#!/usr/bin/env python3
"""Run after tools/liber-layers.py: in a story collection, each person's "first appears" link
must point inside their own story (the family's "in" chapters), not at an essay or another tale.
    python3 tools/poe-short-stories/fix-first.py"""
import html, json, re
from pathlib import Path
book = Path(__file__).resolve().parents[2] / "books" / "poe-short-stories"
layer = book / "layers" / "people.json"
data = json.loads(layer.read_text(encoding="utf-8"))
page = (book / "people.html").read_text(encoding="utf-8")
chapters = {f["id"]: f["in"] for f in data["families"]}
for p in data["items"]:
    rx = re.compile(r"\b(?:" + "|".join(re.escape(n) for n in p["names"]) + r")\b")
    for name in chapters[p["family"]]:
        text = (book / name).read_text(encoding="utf-8")
        hit = next((m.group(2) for m in re.finditer(r'<(p|h1)\s+id="([^"]+)"[^>]*>(.*?)</\1>', text, re.S)
                    if rx.search(html.unescape(re.sub("<[^>]+>", "", m.group(3))))), None)
        if hit:
            p["first"] = hit
            page = re.sub(r'(<span class="person" id="%s"><a href=")[^"]*' % p["id"], r"\g<1>%s#%s" % (name, hit), page)
            break
    else:
        print("not found in own story:", p["id"])
layer.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
(book / "people.html").write_text(page, encoding="utf-8")
print("first-appearance links fixed")
