#!/usr/bin/env python3
"""Index the illustrations in a Project Gutenberg HTML ebook.

Usage: python3 tools/pg-illustrations.py <book.html> <images-dir> <out.json>

For each <img> it records the file, alt text, caption, size and the text of the
paragraphs just before and after it, so an editor can key each picture to a
paragraph of the Liber edition. Only images are reused; PG's text is not.
"""
import html.parser, json, os, sys

class P(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.items, self.blocks, self.cur, self.depth = [], [], None, 0
        self.caption_open = None
    def handle_starttag(self, tag, a):
        a = dict(a)
        if tag in ("p", "h1", "h2", "h3", "h4"):
            self.cur = {"tag": tag, "text": ""}
        if tag == "img":
            self.items.append({"src": a.get("src", ""), "alt": a.get("alt", ""), "title": a.get("title", ""),
                               "width": a.get("width"), "height": a.get("height"), "before_block": len(self.blocks),
                               "caption": ""})
        if tag in ("figcaption",) or (tag in ("p", "div", "span") and "caption" in (a.get("class") or "")):
            if self.items:
                self.caption_open = self.items[-1]
        if tag == "a" and a.get("href", "").lower().endswith((".jpg", ".png", ".jpeg")) and self.items is not None:
            self.pending_href = a["href"]
    def handle_endtag(self, tag):
        if tag in ("p", "h1", "h2", "h3", "h4") and self.cur is not None:
            t = " ".join(self.cur["text"].split())
            if t:
                self.blocks.append(t)
            self.cur = None
        if tag in ("figcaption", "p", "div", "span"):
            self.caption_open = None
    def handle_data(self, d):
        if self.cur is not None:
            self.cur["text"] += d
        if self.caption_open is not None:
            self.caption_open["caption"] += d

src, imgdir, out = sys.argv[1:4]
p = P()
p.feed(open(src, encoding="utf-8", errors="replace").read())
for it in p.items:
    i = it.pop("before_block")
    it["prev"] = p.blocks[i - 1][-300:] if i > 0 else ""
    it["next"] = p.blocks[i][:300] if i < len(p.blocks) else ""
    it["caption"] = " ".join(it["caption"].split())
    f = os.path.join(imgdir, os.path.basename(it["src"]))
    it["bytes"] = os.path.getsize(f) if os.path.exists(f) else None
json.dump(p.items, open(out, "w"), indent=1, ensure_ascii=False)
print(len(p.items), "images indexed")
