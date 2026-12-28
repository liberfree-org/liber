---
name: liber-book-review
description: Review a Liber book before it is published, for the judgment calls libercheck can't make - sample reading, notes accuracy and tone, rights claims, and a phone-sized reader test. Use on every new or changed Liber book or bulk batch, after libercheck passes and before a maintainer merges.
---

# Liber book review

libercheck (`tools/libercheck`) checks what a machine can: structure, IDs, links, labels,
packaging. This review covers what needs judgment. It ends in a short report with a verdict,
so a person can decide to merge. You review and recommend; a person signs off.

Work from the repository (https://github.com/liberfree-org/liber). Read the book's
`book.json` first: title, authors, `published`, `source`, `rights`, layers.

## 0. The machine tests first

```
node tools/release-check/check.mjs <slug>
```

It runs libercheck, EPUBCheck, the phone test and the rest ([the list](../../tools/release-check/README.md)). If it says
FAIL, stop: the verdict is **Fix first**, and the report lists what failed. INCOMPLETE is not a pass: name the tests
that didn't run. Note the warnings; you will weigh them below.

Books Sideways writes itself (listed in `tools/sideways-style/books.json`) also need the
`sideways-copy-edit` grammar and style pass before release. Never run it on public-domain texts.

## 1. Read a sample

Read, in full: the title page, the first chapter, the last chapter, and three chapters
picked at random. For a batch, do this for every book, with one random chapter instead of three.
Also open any chapter with poetry, letters, tables, footnotes or a play's speaker lines.

Look for:

- **Fidelity.** Compare five paragraphs against the source named in `book.json` `source`
  (Standard Ebooks or Project Gutenberg). Words must match. Flag missing or doubled text,
  merged or split paragraphs, lost italics, broken quotation marks, stray markup.
- **Shape.** Chapter titles and order match the source. No source front or back matter
  (licence pages, "Produced by", transcriber's notes) inside chapters. Poems keep their line
  breaks, one ID per line. Plays read as plays.
- **Branding.** No Project Gutenberg or Standard Ebooks name, cover art or styling in the book
  (text and metadata only).

## 2. Check the notes and other AI layers

For each AI layer (`"ai": true`: notes, people, timeline, places, money, translation):

- **Sample size.** Under 60 items: check them all. Otherwise all items in the first three
  chapters plus 20 picked at random.
- **Accuracy.** Each fact must be true. Check dates, names, places, sums and definitions
  against a reliable source (a dictionary, an encyclopedia, the text itself). Cite the source
  you used for every error you report. When you can't confirm a fact, say "unverified".
- **Anchors.** The note sits on the paragraph it explains, and its quoted phrase is the right
  one (libercheck only checks that the phrase exists).
- **Spoilers.** A note never reveals what happens later in the book.
- **Tone.** One or two plain sentences, for a curious reader, not a student essay. No
  lecturing, no modern judgement passed as fact, no "interestingly". Quotes are accurate.
- **Labels.** The layer's `by` says AI wrote it and whether a person has reviewed it. Never
  remove "Not yet reviewed by a person" unless a person did review it.
- **Places.** Real places sit in the right spot; invented ones are marked as inferred or fictional.
- **Translation.** Spot-check five paragraphs for meaning, not style. Flag paragraphs that are
  paired with the wrong original.

## 3. Check the rights claims

Liber's rules (CONTRIBUTING.md, "Copyright rules for book material"):

- **Text.** In 2026 a work is public domain in the US if published in 1930 or earlier.
  Elsewhere (UK, EU) every author and translator must have died in 1955 or earlier
  (life + 70). If the US test passes and the life + 70 test fails, the book is **US-only**:
  allowed, but it must be flagged (UK and EU risk). Check the translator, not just the author.
- **Pictures.** Only illustrations first published before 1929. Each picture needs a credit
  naming the artist, the edition and its year, and the scan's source. A modern scan of an old
  picture is fine; a modern redrawing or colouring is not.
- **Cover.** `book.json` `coverArt` names the painting or picture, artist, year and source
  (`null` for a type-only cover). Made before 1929, and the artist died in 1955 or earlier.
  The public-domain painting Standard Ebooks chose may be used (their crop is CC0), never
  their title lettering or layout. Look at the cover at phone size: title readable, nothing
  odd cropped.
- **Audio.** LibriVox recordings are public domain. The reader's name is credited.
- **Maps.** OpenStreetMap data carries "© OpenStreetMap contributors" (ODbL). Old maps
  follow the picture rule.
- **Never allowed.** Notes or introductions from modern editions, film or TV stills,
  unlicensed fonts, Standard Ebooks cover designs (lettering, layout) or CSS.

Report anything you can't confirm as **unverified**, never as fine.

## 4. Test it on a phone-sized screen

Serve the books folder and open the book at iPhone size (393 × 852), for example with
Playwright's "iPhone 15" device:

```
python3 -m http.server -d books 8765 &
node tools/bulk/smoke.mjs http://localhost:8765 <slug> --sample 5
```

Then, by hand or script, check and screenshot:

1. The title page, and the first chapter's first page.
2. Turning pages forward and back (Liber pages by default; check the ⚙ Scroll option too). Nothing wider than the screen.
3. ⚙ settings: text size, Light, Sepia and Dark.
4. Turning on each layer. Its button lights up where the page has content. Notes open on tap.
5. Sharing a paragraph: the link opens at that exact paragraph.
6. Pictures, map and read-to-me, if the book has them.
7. No errors in the browser console.

## 5. Write the report

Keep it short. Lead with the verdict:

- **Ready**: nothing blocks publishing.
- **Fix first**: list what to fix; small and clear.
- **Hold**: a rights question, or something a person must decide.

Then one table of findings, worst first:

| Severity | Where (file, paragraph ID or layer item) | What is wrong | Evidence | Suggested fix |
|---|---|---|---|---|

Severity is **blocker** (wrong rights, wrong facts in notes, lost text, broken reading),
**should fix** (tone, weak anchor, missing credit detail) or **nit**. Add the screenshots and
the sample you read (chapter list), so the person can repeat the check.

## Rules for the reviewer

- Don't edit the book unless asked. Report; a person decides.
- Don't invent facts or fixes. Every factual correction cites a source.
- AI content is always labelled. Say "enhanced edition", never "full edition". No
  reading-time estimates anywhere.
- Layers sit on top of the text, never inside it: a fix to a note goes in the layer file,
  never in the chapter.
