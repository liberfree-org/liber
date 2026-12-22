#!/usr/bin/env python3
"""Apply an enhanced edition's config to its book.
Usage: python3 tools/liber-book-config.py <book-folder> <sources-folder>
Reads <sources>/book.json ({"layers": [...], "extras": [...], "_about": [...]}) and:
- sets "layers" in <book>/book.json, keeping only layers whose file exists;
- turns facing pages on ("layout": "facing") when the book has pictures and no layout of its own;
- sets "extras", keeping only pages that exist;
- writes the extras links and the About section on <book>/index.html.
Run it after tools/liber-layers.py (and the audio aligner), then repack.
Licence: MIT.
"""
import json, re, sys
from pathlib import Path

book, src = Path(sys.argv[1]), Path(sys.argv[2])
cfg = json.loads((src / "book.json").read_text(encoding="utf-8"))
man_p = book / "book.json"
man = json.loads(man_p.read_text(encoding="utf-8"))
man["layers"] = [l for l in cfg.get("layers", []) if (book / l["file"]).exists()]
if any(l["id"] == "plates" for l in man["layers"]):
    man.setdefault("layout", "facing")   # the standard for illustrated books: tools/queue/RUNBOOK.md, section 5
man["extras"] = [e for e in cfg.get("extras", []) if (book / e["file"]).exists()]
man_p.write_text(json.dumps(man, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

idx_p = book / "index.html"
idx = idx_p.read_text(encoding="utf-8")
links = "".join(f'<a href="{e["file"]}">{e["title"]}</a>' for e in man["extras"])
idx = re.sub(r'\n  <p class="extras-links">.*?</p>', "", idx)
if links:
    idx = re.sub(r'(<p><a class="start"[^\n]*</p>)', r'\1\n  <p class="extras-links">' + links.replace("\\", "\\\\") + "</p>", idx, count=1)
if cfg.get("_about"):
    about = "\n".join(f"    <p>{p}</p>" for p in cfg["_about"])
    idx = re.sub(r'(<section class="about">\s*<h2>About this edition</h2>\n).*?(</section>)',
                 lambda m: m.group(1) + about + "\n" + m.group(2), idx, count=1, flags=re.S)
idx_p.write_text(idx, encoding="utf-8")
print("layers:", [l["id"] for l in man["layers"]], "extras:", [e["file"] for e in man["extras"]])
