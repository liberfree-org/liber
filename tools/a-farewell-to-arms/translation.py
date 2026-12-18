#!/usr/bin/env python3
"""Build the Spanish translation layer of A Farewell to Arms from translation-es/ch-NNN.tsv.

Each .tsv line is "<block id>\t<Spanish text>", one per heading, paragraph and verse block of
books/a-farewell-to-arms/ch-NNN.html. Writes books/a-farewell-to-arms/layers/translation.json and
reports missing or unknown IDs. With --side-by-side PATH, also writes an HTML file with the English
and the Spanish in two columns for a human reviewer. Our own AI translation of the 1929 text
(US public domain); no published Spanish translation is used. Licence: MIT."""
import html
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BOOK = HERE.parents[1] / "books" / "a-farewell-to-arms"
BLOCK = re.compile(r'<(h1|p|blockquote)[^>]*id="([^"]+)"[^>]*>(.*?)</\1>', re.S)


def english(s):
    s = re.sub(r"<br\s*/?>", " / ", s)
    s = html.unescape(re.sub(r"<[^>]+>", "", s)).replace("\ufeff", "")
    return re.sub(r"\s+", " ", s).strip()


def main():
    items, rows, missing, done = [], [], [], 0
    chapters = sorted(BOOK.glob("ch-*.html"))
    for ch in chapters:
        blocks = [(m.group(2), english(m.group(3))) for m in BLOCK.finditer(ch.read_text(encoding="utf-8"))]
        tsv = HERE / "translation-es" / (ch.stem + ".tsv")
        es = {}
        if tsv.exists():
            for line in tsv.read_text(encoding="utf-8").splitlines():
                if line.strip():
                    k, _, v = line.partition("\t")
                    es[k.strip()] = v.strip()
            done += 1
        known = {b for b, _ in blocks}
        bad = sorted(set(es) - known)
        if bad:
            raise SystemExit(f"{tsv.name}: unknown ids {bad[:5]}")
        for bid, en in blocks:
            if bid in es and es[bid]:
                items.append({"at": bid, "text": es[bid]})
            elif tsv.exists():
                missing.append(bid)
            rows.append((ch.stem, bid, en, es.get(bid, "")))
    if missing:
        raise SystemExit(f"missing translations: {missing[:10]} ({len(missing)})")
    layer = {"liber-layer": "0.1", "kind": "translation", "id": "translation", "lang": "es",
             "badge": "Español", "title": "En español",
             "description": "The whole novel in Spanish, paragraph by paragraph, at the same place.",
             "by": "Translated into Spanish by Claude (AI) for the Liber edition, from the 1929 text. Under review by a Spanish-language editor.",
             "ai": True, "licence": "CC-BY-4.0",
             "note": "The whole novel in Spanish, paragraph by paragraph. AI-translated, corrections welcome. United States only, like the English text.",
             "items": items}
    (BOOK / "layers" / "translation.json").write_text(json.dumps(layer, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"translation: {len(items)} blocks from {done}/{len(chapters)} chapters")
    if "--side-by-side" in sys.argv:
        out = Path(sys.argv[sys.argv.index("--side-by-side") + 1])
        e = html.escape
        body = []
        for stem, bid, en, es_ in rows:
            tag = "h2" if bid.endswith("-h") else "p"
            body.append(f'<tr id="{e(bid)}"><td class="id">{e(bid)}</td><td><{tag}>{e(en)}</{tag}></td><td lang="es"><{tag}>{e(es_)}</{tag}></td></tr>')
        out.write_text(
            "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><title>A Farewell to Arms: English and Spanish, side by side</title>"
            "<style>body{font:16px/1.5 Georgia,serif;margin:2em}table{border-collapse:collapse;width:100%}td{vertical-align:top;border-top:1px solid #ddd;padding:.4em .8em;width:46%}"
            "td.id{width:8%;font:12px monospace;color:#888}h2{font-size:1.2em;margin:.6em 0}p{margin:0}</style>"
            "<h1>A Farewell to Arms (1929): AI Spanish translation for review</h1>"
            "<p>Left: Hemingway's 1929 text. Right: our AI translation (Claude). Each row is one paragraph; the ID on the left names it, so a correction can say \"c004-p0009: ...\". "
            "Please mark wrong meaning first, then unnatural Spanish, then style. Neutral Latin American Spanish; dialogue uses the raya (—).</p>"
            "<table>" + "".join(body) + "</table></html>\n", encoding="utf-8")
        print("side by side:", out)


if __name__ == "__main__":
    main()
