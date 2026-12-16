# Sideways grammar and style gate

For books Sideways writes itself, and our own writing inside other books (introductions,
extras pages, notes, glossaries). Listed in `books.json`. **Never for public-domain source
texts**: their words are the author's and never change.

Three checks, in this order:

| | Tool | What it catches | Gate |
|---|---|---|---|
| A | [Vale](https://vale.sh) with `styles/Sideways` | House style: "ebook" not "e-book", plain wording, filler, long sentences, Liber wording rules ("enhanced edition", no reading times) | Error-level rules fail CI |
| B | [LanguageTool](https://languagetool.org) (open source, run locally, in the book's language: American English) | Grammar, agreement, spelling, punctuation | Advisory |
| C | Claude copy-edit pass (`skills/sideways-copy-edit`) | Tense, awkward or unclear sentences, consistency, facts in passing | Before every release; a person decides each fix |

Nothing here edits a book. Every finding is a suggestion until a person accepts it.

## Run it

```
# once: Vale (https://github.com/errata-ai/vale/releases) on PATH, Java 17+, and LanguageTool:
curl -sSLO https://languagetool.org/download/LanguageTool-6.6.zip && unzip -q LanguageTool-6.6.zip
java -cp LanguageTool-6.6/languagetool-server.jar org.languagetool.server.HTTPServer --port 8081 &

python3 tools/sideways-style/check.py                       # every listed book
python3 tools/sideways-style/check.py the-book-re-bound --out report.md
python3 tools/sideways-style/check.py --no-lt               # Vale only
```

CI runs the same thing on pull requests that touch a listed book (`.github/workflows/sideways-style.yml`);
the report is on the run's Summary page.

## Add a book

1. Add it to `books.json`: chapters glob, which of its layers are ours, and `layerFiles` for our own extensions.
2. Add `books/<slug>/**` to the `paths` in `.github/workflows/sideways-style.yml`.

## Add a rule or a word

- House rule: a YAML file in `styles/Sideways/` ([Vale rule types](https://vale.sh/docs/topics/styles/)).
  Use `level: error` only for rules Charlie has set; everything else is `warning` or `suggestion`.
- Names and terms the spellers don't know: one per line in `styles/config/vocabularies/Sideways/accept.txt`.
