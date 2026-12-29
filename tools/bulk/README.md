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
| 5. Smoke | `smoke.mjs` | Opens chapters on a phone-sized screen: no script errors, page counter, page turn works, nothing wider than the page. Then an e-ink pass (Boox-sized, reduced motion, Light and Sepia): nothing animates at rest or on a page turn, and text keeps its contrast in grayscale. `--no-eink` skips it. |
| 6. Review | [liber-book-review](../../skills/liber-book-review/SKILL.md) | The judgment pass before "merge": sample reading, notes accuracy and tone, rights claims, phone test. |

```
python3 tools/bulk/rights_gate.py catalog/candidates.csv > catalog/rights.csv
python3 tools/bulk/se_convert.py <se-repo> /tmp/liber-proof/<slug> catalog/proof/<slug>.json
cp books/read/liber.js /tmp/liber-proof/<slug>/
cat books/pride-and-prejudice/style.css tools/bulk/shapes.css > /tmp/liber-proof/<slug>/style.css
python3 tools/bulk/check_book.py /tmp/liber-proof/<slug> <se-repo>
python3 -m http.server -d /tmp/liber-proof 8765 &  node tools/bulk/smoke.mjs http://localhost:8765 <slug> --sample 25
```

Published books carry their own copy of the reader (`liber.js`) and stylesheet; git keeps one source of each script and
ignores the copies. `node tools/reader-sync.mjs` adds the scripts to every book folder and, after a change to
`books/pride-and-prejudice/style.css` (the base), this folder's `shapes.css` or `tools/imagebook/figures.css`, updates the
stylesheets, which are committed (CI stops a pull request with one that drifted, or with a committed script copy). Rules for one book only go
below the line `/* ---- This book only ---- */` in its `style.css`.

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
cp books/read/liber.js books/<slug>/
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

## Batch 2 (11 Dec 2026): 25 more titles

Same steps as batch 1; configs in `catalog/batch2/`, ID locks in `catalog/ids/`. Taken from `catalog/batches.csv`
batch 2, minus Lessons in Penmanship (needs an image-first converter: Milestones 4d) and the two Gutenberg-only
titles (The Arabian Nights, The Rime of the Ancient Mariner: no Standard Ebooks text; they wait for the Gutenberg
converter). Backfilled with the next three batch 3 titles whose author is not already in batch 2: Jane Eyre,
Crime and Punishment, Anna Karenina. Rights gate: all WORLD. Notes by Claude Sonnet 5.5 (1,018 notes, labelled).

Converter changes in batch 2: play speeches wrapped in `<div epub:type="z3998:verse">` or a letter `<blockquote>`
inside the table cell were dropped (Hamlet lost 3.7% of its words); now kept, and every verse line of a speech
gets its own ID (`c004-p0022-l03`), so a single line of Shakespeare can be shared. Table captions are kept as
`<caption>` (EPUBCheck caught bare text in Les Misérables' household accounts). Cover: The Great Gatsby's
Standard Ebooks art (Francis Cugat, died 1981) fails the life+70 rule; it uses Whistler's 1875 *Falling Rocket*.

## Batch 3 (11 Dec 2026): 25 more titles

Same steps as batch 1; configs in `catalog/batch3/`, ID locks in `catalog/ids/`. Taken from `catalog/batches.csv`
batch 3, minus Jane Eyre, Crime and Punishment and Anna Karenina (moved into batch 2). Backfilled with the first
batch 4 titles whose author is not already in batch 3: War and Peace, Moll Flanders, Fathers and Children. No author
in it died in 1956 (those wait for 1 Jan 2027). Rights gate: 21 WORLD, 4 US-ONLY (The Sun Also Rises, Of Human
Bondage, Buddenbrooks for its translator, A Room with a View): included and flagged on their store pages and in
`catalog.json` (`"rights": "US-ONLY"`). Notes by Claude Sonnet 5.5 (1,194 notes, labelled).

Word check: `check_book.py` fails on any difference over 1%, gains too. Dracula, A Room with a View, Buddenbrooks
and Histories gain 1.1 to 1.3% because headings, datelines and note numbers are counted in the book but not in the
source's paragraphs; no text is lost (compared whole-page text). Cover: The Wind in the Willows' Standard Ebooks art
(Paul Bransom, died 1979) fails the life+70 rule; it uses Sisley's 1874 *Molesey Weir, Hampton Court*.
Mrs Dalloway, Moll Flanders and Father Goriot have no chapters in the original, so each is one long page
(458 to 866 screens); they open in under a second.

## Batch 4 (12 Dec 2026): 25 more titles

Same steps as batch 1; configs in `catalog/batch4/`, ID locks in `catalog/ids/`. Taken from `catalog/batches.csv`
batch 4, minus War and Peace, Moll Flanders and Fathers and Children (moved into batch 3). Backfilled from the seed
catalogue by show-off score, one title per author not already in the batch: The Voyage of the Beagle, The Marvelous
Land of Oz, Captain Blood. No author died in 1956. Rights gate: 23 WORLD, 2 US-ONLY (A High Wind in Jamaica, Hughes
died 1976; Round the Moon, the Mercier translation's translator has no reliable dates), flagged on their store pages
and in `catalog.json`. Notes by Claude Sonnet 5.5 (1,066 notes, labelled). Every book carries the reader script with
part-aware labels (PR 66) and figures (PR 69).

Just So Stories gets a plates layer: Kipling's own 21 drawings (1902) keyed to his captions, and Joseph M. Gleeson's
12 colour plates (1912, Gleeson died 1917), from Project Gutenberg 32488 (not from Standard Ebooks, whose images we
don't use). Source in `catalog/batch4/just-so-stories.plates.json`; rebuild with `tools/liber-layers.py` (pictures
downloaded from `https://www.gutenberg.org/cache/epub/32488/images/`).

Converter change: a picture caption of several paragraphs (Just So Stories, She) was written as `<p>` inside `<p>`,
which EPUBCheck rejects; it is now a `<blockquote class="caption">` that keeps the caption's ID. libercheck is stricter
than `notes_tool.py check` about quotes across verse lines and hyphens: four quotes were shortened. Cover: Captain
Blood's Standard Ebooks picture is an illustration (Howard Pyle, 1907, died 1911), so `catalog/covers.json` sets it
framed; three gallery covers use the cream band to keep the title off a face.

## Seed: the 7reads title database (11 Dec 2026)

`seed_7reads.py` folds the 7reads database (1,536 Standard Ebooks titles, tagged with
genres, settings, themes, era, tradition, difficulty and best-of lists) into the pipeline
catalog and ranks every title by the same show-off hooks as the top 100.

```
python3 tools/bulk/seed_7reads.py fetch <books.json>   # Gutenberg catalog + Wikidata + LibriVox -> catalog/seed/enrich.json
python3 tools/bulk/seed_7reads.py build <books.json>   # -> catalog/se-seed.csv, catalog/batches.csv
```

- **Hooks.** map: two or more story places with coordinates on Wikidata, or a travel or
  adventure book with a real setting. pictures: an illustrated edition whose pictures pass the
  rights gate (illustrator from the Gutenberg catalog). audio: a solo English LibriVox
  recording (for translations only if it reads our translator). original-language: not
  written in English.
- **Score** = 10 per hook + fame (Wikipedia languages, best-of lists; up to 10) - a small
  penalty for collections and books over 400,000 words.
- **Rights.** `rights_gate.py` unchanged. Hand-checked dates in `candidates.csv` win.
  Death years come from the Gutenberg catalog, then Wikidata. Standard Ebooks only publishes
  US public-domain books, so a missing first-publication year is set to 1930 and flagged.
- **Batches 2 to 4** (`catalog/batches.csv`): rights WORLD or US-ONLY, two or more hooks,
  not already published (`catalog/batch1/`, Pride and Prejudice, Around the World in Eighty Days), one title per author per batch and at most
  three per author overall. Hand picks in `catalog/seed/extra.csv` go first in batch 2.

## Project Gutenberg titles (11 Dec 2026)

For titles Standard Ebooks has not done. `pg_convert.py` is the sister of `se_convert.py`: same
output, same IDs (`c012-p0003`, verse lines `c012-p0003-l02`), so libercheck, ID locks, notes, covers,
EPUB and packing are unchanged. Configs in `catalog/gutenberg/<slug>.json` (where the book starts and
stops, which headings are chapters, glosses, line numbers; see the tool's docstring).

- **Boilerplate and trademark.** PG's header, footer and licence are removed, and the run fails if
  "Gutenberg" is left anywhere in the chapters (PG's trademark must not appear in a changed copy).
  The title page credits the text plainly: "Text from Project Gutenberg".
- **Typography.** Straight quotes and `--` become curly quotes and dashes (`'t was`, `'gan` stay
  apostrophes); editors' line numbers in verse are removed; `[Sidenote: ...]` can become a gloss.
- **Pictures.** PG's own pictures become a plates layer source (never inside the text), only when the
  config credits the illustrator. When PG's text has no pictures, `ia_plates.py` cuts them from an
  Internet Archive scan of an illustrated printing: it finds the picture on each page from the scan's
  OCR (the gap in the text, with printed words masked out), trims it to its ink, takes the caption,
  and keys it to the paragraph printed just before it (or, for verse captions, to the stanza quoted).
  Hand fixes per page: `captions`, `at`, `box`, `rotate`. Look at every crop before shipping.

```
curl -sL https://www.gutenberg.org/cache/epub/<n>/pg<n>-images.html -o /tmp/pg<n>.html
python3 tools/bulk/pg_convert.py /tmp/pg<n>.html books/<slug> catalog/gutenberg/<slug>.json
cp books/read/liber.js books/<slug>/
cat books/pride-and-prejudice/style.css tools/bulk/shapes.css > books/<slug>/style.css
python3 tools/bulk/ia_plates.py find <ia-item>                       # candidate picture pages
python3 tools/bulk/ia_plates.py build books/<slug> catalog/gutenberg/<slug>.json /tmp/<slug>-src
python3 tools/liber-layers.py books/<slug> /tmp/<slug>-src             # plates layer + illustrations.html
python3 tools/bulk/ia_plates.py install books/<slug> "<about line>"
# then notes, cover, pack, ID lock and checks as in batch 1
```

First two: **The Arabian Nights Entertainments** (Lang's 1898 selection, PG 128; 63 drawings by
H. J. Ford from a Longmans printing on the Internet Archive, the four later colour plates left out
because their first-publication date is unclear) and **The Rime of the Ancient Mariner** (Coleridge's
1834 text with his glosses, from the poem in PG 11101 only, without the school edition's introduction
and notes; 20 engravings by Noel Paton, 1863, from the 1875 Tompkins printing). No scan of Doré's
Mariner was reachable from the cloud (Wikimedia is blocked), so Paton's plates stand in.

## Tables

Both converters keep blank cells and merged cells (`colspan`, `rowspan`), so figures stay under their own headings. Books made
before 29 December 2026 were repaired with `tables.py`: `restore` reads the shape back from the Project Gutenberg page, and
`spans` applies the merged cells listed in `table-spans.json` (Standard Ebooks books). Neither changes a word or an ID.
