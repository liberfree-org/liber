# Bulk pipeline (scoping, not yet a production run)

Turns plain public-domain titles into Liber books with automated checks, so a
library of hundreds stays trustworthy. Plan and decisions: see the plan doc linked
in the pull request.

| Step | Tool | What it does |
|---|---|---|
| 1. Pick | `catalog/candidates.csv`, `catalog/top100.csv` | Candidate titles with show-off hooks (map, pictures, LibriVox solo audio, original language). |
| 2. Rights | `rights_gate.py` | WORLD / US-ONLY / FAIL / HOLD per title (US: published by 1930; life+70: every creator died by 1955; pictures before 1929). |
| 3. Convert | `se_convert.py` | Any Standard Ebooks repo -> Liber package. Follows the spine; front matter, parts, poems, plays, endnotes. Text and metadata only. |
| 4. Check | `check_book.py` | Runs [libercheck](../libercheck/README.md) (every spec rule, the same check as GitHub and Bookstream), with the ID lock `<slug>.ids.json`, then fails on lost words versus the source. |
| 4b. Cover | [`../covers/make-covers.mjs`](../covers/README.md) | Cover from the public-domain painting Standard Ebooks chose (gallery style), else the book's own illustration (framed), else type only. Credits it in book.json `coverArt`. Check the artist died by 1955. |
| 5. Smoke | `smoke.mjs` | Opens chapters on a phone-sized screen: no script errors, page counter, page turn works, nothing wider than the page. |
| 6. Review | [liber-book-review](../../skills/liber-book-review/SKILL.md) | The judgment pass before "merge": sample reading, notes accuracy and tone, rights claims, phone test. |

```
python3 tools/bulk/rights_gate.py catalog/candidates.csv > catalog/rights.csv
python3 tools/bulk/se_convert.py <se-repo> /tmp/liber-proof/<slug> catalog/proof/<slug>.json
cp books/pride-and-prejudice/liber.js /tmp/liber-proof/<slug>/
cat books/pride-and-prejudice/style.css tools/bulk/shapes.css > /tmp/liber-proof/<slug>/style.css
python3 tools/bulk/check_book.py /tmp/liber-proof/<slug> <se-repo>
python3 -m http.server -d /tmp/liber-proof 8765 &  node tools/bulk/smoke.mjs http://localhost:8765 <slug> --sample 25
```

Regression: `se_convert.py` on Standard Ebooks' Pride and Prejudice gives the same
2,043 paragraph IDs and text as the live edition built by `tools/se2liber.py`.

Poems: every verse line gets its own ID (`c012-p0003-l02`) inside its stanza's ID, so
a single line can be shared. Paragraph IDs elsewhere are unchanged.

Proof run (11 Dec 2026): Frankenstein, Keats's poems, The Importance of Being Earnest,
A Vindication of the Rights of Woman and Moby-Dick all pass the checks and the smoke
test. The books themselves are not committed; rebuild them with the commands above
(configs in `catalog/proof/`).

## Batch 1 (11 Dec 2026): 25 titles live on Bookstream

Configs in `catalog/batch1/<slug>.json`; ID locks in `catalog/ids/`. Per book:

```
python3 tools/bulk/se_convert.py <se-epub-unzipped-as-src/> books/<slug> catalog/batch1/<slug>.json
cp books/pride-and-prejudice/liber.js books/<slug>/
cat books/pride-and-prejudice/style.css tools/bulk/shapes.css > books/<slug>/style.css
# AI notes layer (Claude Sonnet 5.5, labelled): writer drafts books/<slug>/layers/notes.json, then
python3 tools/bulk/notes_tool.py install books/<slug> "<one-line description>"
python3 tools/bulk/notes_tool.py check books/<slug>
node tools/covers/make-covers.mjs <slug>    # cover + store copy; check the credit (artist died by 1955)
python3 tools/liber-pack.py books/<slug>
node tools/libercheck/cli.mjs books/<slug> --ids catalog/ids/<slug>.ids.json
```

`notes_tool.py find <book> "<phrase>"` gives the paragraph ID for a phrase, so a note writer can key notes
without reading the whole book. Standard Ebooks' download page hands out the EPUB after a short-lived token
(the `url=` in its meta refresh); unzip the EPUB into `<dir>/src/` and point the converter at `<dir>`.

Converter changes in batch 1: endnotes split over several files are merged; chapter summaries
(`se:bridgehead`, as in Bryant's Iliad) stay as shareable paragraphs instead of subtitles; headings inside
chapters get IDs (`c012-h01`); forward links between notes resolve; tables read as rows so they page on phones.
