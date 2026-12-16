#!/usr/bin/env python3
"""Sideways grammar and style gate, for books Sideways writes itself.

    python3 tools/sideways-style/check.py [slug ...] [--out report.md] [--lt-url URL]

Checks only the books and files listed in tools/sideways-style/books.json, never a
public-domain source text. Two machines read every paragraph:

  A. Vale, with the Sideways house style (styles/Sideways): "ebook" not "e-book",
     plain wording, filler, long sentences, Liber's wording rules.
  B. LanguageTool (open source, run locally; the book's language, en-US by default): grammar, spelling,
     agreement, punctuation.

It reports and never changes the text: a person (or the Claude copy-edit pass in
skills/sideways-copy-edit) decides each fix. Exit code 1 if Vale finds an error-level
house-style break (these are rules Charlie set); LanguageTool findings are advisory.

Needs `vale` on PATH and a LanguageTool server (default http://localhost:8081):
    java -cp LanguageTool-6.6/languagetool-server.jar org.languagetool.server.HTTPServer --port 8081
Without a server, the LanguageTool part is skipped and the report says so.
"""
import argparse, glob, html, json, os, re, subprocess, sys, tempfile, urllib.parse, urllib.request
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))

# LanguageTool rules that misfire on our books: typographic choices the house style makes on purpose.
LT_DISABLED = [
    "WHITESPACE_RULE", "EN_QUOTES", "DASH_RULE", "EN_UNPAIRED_QUOTES", "EN_UNPAIRED_BRACKETS",
    "PUNCTUATION_PARAGRAPH_END", "UPPERCASE_SENTENCE_START", "ENGLISH_WORD_REPEAT_BEGINNING_RULE",
    "OXFORD_SPELLING_Z_NOT_S", "ARROWS", "MULTIPLICATION_SIGN", "PLUS_MINUS",
]
TEXT_TAGS = {"p", "h1", "h2", "h3", "h4", "li", "blockquote", "figcaption", "td", "th", "dd", "dt"}
SKIP_TAGS = {"pre", "code", "script", "style", "nav"}
LAYER_FIELDS = ("text", "about", "caption", "title", "description")


class Paragraphs(HTMLParser):
    """Plain text of each block element, keyed by its id (or the nearest one above it)."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.units, self.stack, self.skip, self.buf, self.last_id = [], [], 0, None, "top"

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in SKIP_TAGS:
            self.skip += 1
        elif tag in TEXT_TAGS and self.buf is None and not self.skip:
            self.buf, self.cur = [], a.get("id") or self.last_id + "+"
            self.stack.append(tag)
        if a.get("id"):
            self.last_id = a["id"]

    def handle_endtag(self, tag):
        if tag in SKIP_TAGS:
            self.skip = max(0, self.skip - 1)
        elif self.stack and tag == self.stack[-1]:
            self.stack.pop()
            text = re.sub(r"\s+", " ", "".join(self.buf)).strip()
            if text:
                self.units.append((self.cur, text))
            self.buf = None

    def handle_data(self, data):
        if self.buf is not None and not self.skip:
            self.buf.append(data)


def html_units(path, label):
    p = Paragraphs()
    p.feed(open(path, encoding="utf-8").read())
    return [(f"{label} {i}", t) for i, t in p.units]


def layer_units(path, label):
    d = json.load(open(path, encoding="utf-8"))
    items = d.get("items", [])
    if isinstance(items, dict):
        items = [dict(v, id=k) if isinstance(v, dict) else {"id": k, "text": v} for k, v in items.items()]
    out = []
    for n, it in enumerate(items):
        where = it.get("id") or it.get("at") or str(n)
        for f in LAYER_FIELDS:
            v = it.get(f)
            if isinstance(v, str) and len(v.split()) >= 3:
                out.append((f"{label} {where}.{f}", v))
    return out


def collect(slugs):
    cfg = json.load(open(os.path.join(HERE, "books.json"), encoding="utf-8"))
    units = []
    for slug, spec in cfg["books"].items():
        if slugs and slug not in slugs:
            continue
        book = os.path.join(ROOT, "books", slug)
        for f in sorted(glob.glob(os.path.join(book, spec.get("chapters", "ch-*.html")))):
            units += html_units(f, f"{slug}/{os.path.basename(f)}")
        for layer in spec.get("layers", []):
            f = os.path.join(book, "layers", layer + ".json")
            if os.path.exists(f):
                units += layer_units(f, f"{slug}/layers/{layer}")
        for f in spec.get("layerFiles", []):  # our own extensions for the book
            units += layer_units(os.path.join(ROOT, f), f)
    if not slugs:
        for f in cfg.get("extras", {}).get("files", []):
            units += html_units(os.path.join(ROOT, f), f)
    return units


def language(slugs):
    """The book's own language from book.json (Sideways writes American English); en-US if unset or mixed."""
    cfg = json.load(open(os.path.join(HERE, "books.json"), encoding="utf-8"))
    langs = {json.load(open(os.path.join(ROOT, "books", s, "book.json"), encoding="utf-8")).get("language", "en-US")
             for s in cfg["books"] if not slugs or s in slugs}
    return langs.pop() if len(langs) == 1 else "en-US"


def run_vale(units):
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "book.txt")
        with open(path, "w", encoding="utf-8") as fh:
            # A full stop after headings and captions without one keeps Vale's sentence splitter
            # from running them into the next paragraph. It sits past every span, so offsets hold.
            fh.write("\n\n".join(t if t[-1] in ".!?:;…”’\")" else t + "." for _, t in units) + "\n")
        r = subprocess.run(["vale", "--config", os.path.join(HERE, ".vale.ini"), "--output", "JSON", path],
                           capture_output=True, text=True)
        try:
            alerts = next(iter(json.loads(r.stdout or "{}").values()), [])
        except json.JSONDecodeError:
            sys.exit("vale failed:\n" + r.stdout + r.stderr)
    found = []
    for a in alerts:
        i = (a["Line"] - 1) // 2  # one unit per line, blank line between
        where, text = units[i]
        lo, hi = a["Span"]
        found.append({"tool": "Vale", "level": a["Severity"], "rule": a["Check"], "where": where,
                      "message": a["Message"], "context": context(text, lo - 1, hi), "fix": ""})
    return found


def run_lt(units, url, accept, lang):
    found = []
    for where, text in units:
        data = urllib.parse.urlencode({"language": lang, "text": text,
                                       "disabledRules": ",".join(LT_DISABLED)}).encode()
        with urllib.request.urlopen(url.rstrip("/") + "/v2/check", data, timeout=60) as r:
            res = json.load(r)
        for m in res["matches"]:
            word = text[m["offset"]:m["offset"] + m["length"]]
            if m["rule"]["issueType"] == "misspelling" and (word in accept or word.lower() in accept):
                continue
            after = text[m["offset"] + m["length"]:]
            if m["rule"]["id"] == "COMMA_PARENTHESIS_WHITESPACE" and re.match(r"[A-Za-z]", after):
                continue  # " .liber", " .json": a file extension, not a stray full stop
            fixes = ", ".join(x["value"] for x in m["replacements"][:3])
            found.append({"tool": "LanguageTool", "level": m["rule"]["issueType"], "rule": m["rule"]["id"],
                          "where": where, "message": m["message"],
                          "context": context(text, m["offset"], m["offset"] + m["length"]), "fix": fixes})
    return found


def context(text, lo, hi, pad=40):
    a, b = max(0, lo - pad), min(len(text), hi + pad)
    return ("…" if a else "") + text[a:lo] + "**" + text[lo:hi] + "**" + text[hi:b] + ("…" if b < len(text) else "")


def cell(s):
    return s.replace("|", "\\|").replace("\n", " ")


def report(units, vale, lt, lt_note):
    words = sum(len(t.split()) for _, t in units)
    errors = [f for f in vale if f["level"] == "error"]
    lines = [f"# Sideways grammar and style check", "",
             f"{len(units)} paragraphs and layer items, {words:,} words.", "",
             f"- Vale house style: {len(errors)} errors, {len(vale) - len(errors)} warnings and suggestions",
             f"- LanguageTool: {lt_note or f'{len(lt)} findings (advisory)'}", "",
             "Nothing was changed. Each finding is for a person to accept or dismiss.", ""]
    order = {"error": 0, "warning": 1, "grammar": 1, "misspelling": 2, "suggestion": 3}
    for title, rows in (("Vale (house style)", vale), ("LanguageTool (grammar and spelling)", lt)):
        lines += [f"## {title}", ""]
        if not rows:
            lines += ["None.", ""]
            continue
        lines += ["| Level | Where | Finding | Context | Suggestion |", "|---|---|---|---|---|"]
        for f in sorted(rows, key=lambda f: (order.get(f["level"], 2), f["where"])):
            lines.append(f"| {f['level']} | {cell(f['where'])} | {cell(f['message'])} ({f['rule']}) | "
                         f"{cell(f['context'])} | {cell(f['fix'])} |")
        lines.append("")
    return "\n".join(lines), len(errors)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("slugs", nargs="*")
    ap.add_argument("--out", default="-")
    ap.add_argument("--lt-url", default=os.environ.get("LT_URL", "http://localhost:8081"))
    ap.add_argument("--no-lt", action="store_true")
    args = ap.parse_args()
    units = collect(args.slugs)
    if not units:
        sys.exit("Nothing to check: no listed book matched.")
    vale = run_vale(units)
    accept = {w.strip() for w in open(os.path.join(HERE, "styles/config/vocabularies/Sideways/accept.txt"),
                                     encoding="utf-8") if w.strip()}
    lt, note = [], ""
    if args.no_lt:
        note = "skipped (--no-lt)"
    else:
        try:
            lt = run_lt(units, args.lt_url, accept, language(args.slugs))
        except OSError as e:
            note = f"skipped: no server at {args.lt_url} ({e})"
    text, errors = report(units, vale, lt, note)
    if args.out == "-":
        print(text)
    else:
        open(args.out, "w", encoding="utf-8").write(text + "\n")
        print(f"Wrote {args.out}: {errors} house-style errors.")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
