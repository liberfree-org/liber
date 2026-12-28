# Layer writer brief (one book)

You write the AI layers for ONE Liber book in the production queue. The book's text is already
converted at `books/<slug>/` (chapters `ch-NNN.html`, paragraphs with IDs like `c012-p0003`).
Work only in `tools/<slug>/` and `books/<slug>/`. Do not run git. Do not touch other books.

## What to write (all in `tools/<slug>/`, UTF-8 JSON, curly quotes ’ “ ” in prose)

Copy the shapes exactly from the examples in `tools/the-sign-of-the-four/` (notes.json,
people.json, timeline.json, places.json, plates.json, book.json) and read the docstring at the
top of `tools/liber-layers.py`. Every item is anchored by `[chapter number, phrase]`: the phrase
must be copied character-for-character from ONE paragraph of `books/<slug>/ch-NNN.html` (as it
reads after removing tags and unescaping entities; keep the book’s curly quotes and dashes) and
appear only once in that chapter. Use 3–8 distinctive words. `null` phrase = the chapter start.
Chapter number = the NNN of the file (front matter and part pages count).
`python3 tools/bulk/notes_tool.py find books/<slug> "<phrase>"` shows where a phrase occurs.

0. **Family trees** in people.json: `parents` draws two people as a married couple (═) and `children` as their
   descendants. Use `parents` only for real parents or couples, and `children` under them only for their own children.
   Staff, guests, wards, and other kin go in `also`; for any group that is not a family leave `parents` empty. Never let a
   grouping, title, or tree give away a relationship the story reveals later.
1. **notes.json**: 30–60 short notes (one or two sentences) on what a modern reader stumbles
   on: period words, money, places, customs, allusions, historical people. Accurate, plain, no
   spoilers, no literary criticism. `"by": "Written by Claude (AI) for the Liber edition. Not yet reviewed by a person."`, `"ai": true`, `"licence": "CC-BY-4.0"`.
2. **people.json**: who’s who, 8–30 people grouped in `families` (households, sides, ships’
   crews…), each with `names` (how the text calls them, for first-mention lookup) and a
   spoiler-light `about`. Same `by`/`ai`/`licence`.
3. **timeline.json**: 10–30 events `[when, chapter, phrase or null, text]` from the dates and
   order in the text (`when` can be “Day 3”, “Spring 1866”, “Chapter 4” if the book gives no
   dates). Skip it only for poetry collections or books with no story.
4. **places.json**: ONLY if the story moves among at least five real places that a map makes
   clearer (travel, adventure, war, a real city). Shape like `books/around-the-world-in-eighty-days/layers/places.json`’s
   source in `tools/around-the-world-in-eighty-days/places.json`, with
   `"basemap": {"pmtiles": "/tiles/world.pmtiles", "note": "Self-hosted world extract (zoom 0–7). Data © OpenStreetMap contributors, ODbL."}`
   and a sensible `view` (world tiles only go to zoom 7, so `placeZoom` ≤ 7). Positions from your
   general knowledge (not OpenStreetMap); invented places placed roughly with `"approx": true`.
   Skip for stories set in one town or a vague countryside: say so in store.json `"map": "skipped: why"`.
5. **plates.json** (only if the task gives you a picture folder): the illustrations of the Project
   Gutenberg edition named in the task. Use only pictures by the credited illustrator (check the
   PG title page); prefer the full-size file an `<a href>` links to over a small inline one (look
   at both sizes; the index JSON in the picture folder lists each picture with the PG text before
   and after it). Skip decorations, initials, ornaments, tailpieces and the publisher’s logo. Each
   row: `[chapter, phrase-just-before-or-the-captioned-line, "/tmp/liber-queue/<slug>/pg/…/file.jpg", "short-slug", "Caption", "Illustrator (year). Public domain."]`.
   `"ai": false`, `"licence": "public-domain"`, `by` names the illustrator, edition and year.
6. **store.json**: `{"blurb": "two sentences that make someone want to read it, no spoilers, no hype words",
   "genres": [1–2 from: Great novels, Adventure, Love & society, Children's classics, Mystery & suspense,
   Comedy & satire, Gothic & horror, Science fiction, Epics & myths, Poetry, Plays, Philosophy & ideas, Lives & travels],
   "notes_line": "Notes on X, Y and Z", "map": "made" | "skipped: reason", "pictures": "made: N by Illustrator" | "none: reason"}`
7. **book.json** (edition config, like `tools/the-sign-of-the-four/book.json`): `layers` in this
   order where made: plates (on: true), notes, people, places (on: true), with a one-line `about`
   each written for THIS book; `extras` for people.html (Characters), timeline.html (Timeline),
   places.html (Places), illustrations.html (Illustrations). Leave out audio (added later) and
   `_about` (generated).

## Check, then finish

Run `python3 tools/liber-layers.py books/<slug> tools/<slug>` until it passes with no missing
phrases (it fails loudly; fix the phrase, never the book). Then reply with one line per layer:
counts, and anything skipped and why. Rules: never change the book text; AI content is always
labelled; no modern editions’ notes copied; nothing from film/TV; when unsure about a picture’s
rights, leave it out and say so.
