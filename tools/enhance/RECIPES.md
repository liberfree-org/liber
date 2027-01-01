# Fully enhanced books

Three commands decide whether a book has everything it can have, and whether it all works for a reader:

```
node tools/enhance/plan.mjs <slug>                 # have, skip (with a reason), or TODO, for 20 enhancements
node tools/enhance/check.mjs <slug> [part…]        # opens the book and tries each one
node tools/enhance/live.mjs <slug>                 # after the release: the story map has land on the live page
```

The build itself uses the queue's tools. This file says what each enhancement needs and what went wrong before.
The queue's own rules stay where they are: [RUNBOOK.md](../queue/RUNBOOK.md) (order, audio, pictures, rights) and
[WRITER.md](../queue/WRITER.md) (notes, people, timeline, places, glossary).

## Rules for all of them

- **Layers never change the text.** Everything goes in `tools/<slug>/*.json` and is built from there.
- **AI work is labeled** (`"ai": true` and a `by` line that says so). Period pictures, films, and texts are not AI.
- **Rights first.** The cut-off years are in RUNBOOK.md, sections 4 and 7. They cover everyone who made the thing:
  illustrator, translator, reader, camera operator. A missing date means it stays out. One exception,
  from Devorah's ruling on A Thousand Miles up the Nile: an engraver who copied someone else's drawing, and whose
  working years put the death before 1955, may stay if the Rights Page says so. A modern scan, restoration, or
  arrangement can carry its own rights.
- **Phrases.** A phrase has to sit in one paragraph, once, inside one run of text: a line of verse, italics, or a
  dash (which has hidden characters beside it) breaks it. The builders name each phrase they can't find.
- **A reason is a sentence about this book.** `enhance.json` says `{"skip": {"map": "all of it happens in one house"}}`.
  "No time" is not a reason. Something worth doing later is: say what is missing.
- **Gutenberg verse (When We Were Very Young).** `pg_convert` takes a div that holds a picture and under 400 characters
  of text for a picture block and drops the text: move pictures out of poem divs first. Stanza classes vary
  (`stanza`, `stanzax`, `stanzaxx`): match them all, or those stanzas come out as one long line. A refrain
  repeats, so a note phrase must come from a line that is printed once.

## Each enhancement

| Name in plan.mjs | Made with | Worth doing when |
|---|---|---|
| `notes` `people` `timeline` `glossary` `map` | WRITER.md | Almost always. A map needs five real places. |
| `pictures` `facing` | `plates.json`, then `"layout": "facing"` | Good pictures exist whose makers' dates are known |
| `films` | 7th value in a `plates.json` row | A silent film of the same story |
| `today` `old-map` | `"today"` and `period` in `places.json` | Real streets or a real route; a map of the time |
| `audio` `narrators` | `tools/audio/` | A complete solo recording of the same translation |
| `music` `sounds` | a script that writes the notes and renders them | The text names a tune, or a natural sound matters |
| `translation` | see The Iliad, Around the World | Written in another language, with an old original text |
| `analysis` `comparison` | `notes_layer.py` | Turning points; an earlier version or a source book |
| `money` | see Pride and Prejudice | Sums decide something in the plot |
| `page-color` | see The Wonderful Wizard of Oz (`regions`) | Places with a color of their own |
| `reference` | see `tools/homer/` | Family trees, a diagram, a list no layer holds |

### Pictures
- Look at every picture before writing its caption, and find the line it shows. The caption says what is in the picture.
- Raw pictures lost? `finish` needs them. Copy the finished ones into `tools/<slug>/plates/` and point `plates.json` at them, or
  add only the new layers with `notes_layer.py`: then the Rights Page needs its date and its "Made with AI" line done by
  `rights()` in `tools/queue/upgrade.py`. Try `node tools/media.mjs pull tools/<slug>` first.
- Sources that answer quickly: illustrated Gutenberg editions, the Met (search is `/v1.1/search`; images redirect, so
  `curl -L`), the Art Institute of Chicago, the Library of Congress, Wellcome, archive.org. Commons soon answers 429.
- Two illustrators can share a book. Say in `by` and in `rights_pictures` which edition each one comes from.
- Many pictures in one short chapter don't all get a page. The check says "only in the strip" for those: readers still
  find them in the Pictures tab. Spread them out if the text allows it.

### Films
- Use the full `https://media.bookstream.cloud/sha256/<first two>/<hash>.mp4` address. Films are never packed, so a path inside
  the book fails libercheck on the `.liber`.
- Check the writer and the camera operator as well as the director, and who restored the print.
- A silent film can be free while its restored copy is claimed. Name the restorer before using a copy.

### Map
- `scenes` draws a line from place to place. Put places that are only talked about in `mentions`.
- The Places page fits every place on one map: one far-off place shrinks the rest to a dot, so leave it out.
- The check's `positions` part compares each place with Wikidata. Its "look" lines need a person: two places can share a name.

- Tiles of the book's own (`/tiles/homer-vector.pmtiles`) need a map style of their own, named in `basemap.style`. Publishing puts
  the shared `map/basemap.json` in every book, and that style draws nothing from other tiles: 20 ancient books showed bare sea.
  Only the live page shows it, so run `live.mjs` after every release.

### Tables
- A blank cell counts: without it a total slides under the wrong heading. The `tables` part names the row. Put back an empty `<td></td>`
  or a `colspan`, from the source page (`tools/bulk/tables.py restore`), never a word.
- When a short row is right as printed, read the table on the page, then list it in `tables-read.json` with the reason.
- Squeezed or crooked columns are a "look" until the reader lays tables out as real tables (Liber's, due 12 January 2027).
  From then on they fail with no change to the check.

### Recording
- Same translator as our text? Check that first: a different translation matches under 60%.
- Two or more recordings: Charlie picks from short samples. Until then the book goes out without one, or keeps its old one.
- `tools/audio/librivox.py --sections` takes a comma list. A set of poems or stories can mix two recordings: give the
  sections of the second one `"rec": 1` (see The Raven and Other Poems).
- Poems and stories recorded in another order match badly. Put the sections in `audio.json` in the book's order (their
  numbers stay) and align again: Poe's went from 1,841 matched runs of words to 5,729, and one more poem got its reading.
- `install.py` doesn't touch the Rights Page. A new reader's name goes there by hand, in two places.
- A reader can skip a stanza or a paragraph. The timing still guesses a place for it, and `listen` catches some of these.
  Take that paragraph's line out of `layers/audio/ch-NNN.json`, as the last step, since aligning again puts it back.
- Claude can't hear. The check's `listen` part has a speech recognizer listen at eight places, which proves the words are
  in step, not that the voice is pleasant. A person listens before the release.
- Where a canto or a poem is one paragraph, the reader marks all of it and turns pages by estimate (The Divine Comedy).
- The last seconds of a recording ("end of the book") can be matched to a page of endnotes. The `timings` check finds it.

### Music and sounds
- The tune and its arrangement both need to be old enough. Render from sheet music we can point to.
- Re-rendering changes the file's address: run the book's `extras.py` again.
- No re-creations of Lakota or similar songs. Real recordings, with rights and consent, or none.

### Analysis and comparison
- `python3 tools/enhance/notes_layer.py <slug> analysis` builds `tools/<slug>/analysis.json` into the book.
- About 30 closer looks for a whole book. Say what the line does, not that it is great.
- A comparison quotes the other version and says where that text is printed.
- An author who revised a book may be the best comparison: get the first edition's plain text from archive.org and compare
  it word for word (Emerson cut 18 good lines from the 1841 *Essays*). For a translation, a dozen famous lines in the
  original work when the whole text is too long to pair (Montaigne).
- Verse and foreign classics: about a dozen famous lines in the original, each with what English can't do. Use an old printed
  edition. A modern scholar's edition of an old text can be protected on its own. Dante: only Witte's (Milan, 1864), proofread
  from the scan at archive.org/details/ladivinacommedi00dantuoft, never corrected from a modern copy. Petrocchi's of 1966,
  which most free copies online use, is not allowed (Devorah, 28 December 2026).
- Old money: never MeasuringWorth's rates in a book we sell, even with a credit (Devorah, 28 December 2026). Use the UK Retail
  Prices Index, long run series CDKO, from the Office for National Statistics: sum x latest index / index for the story's
  year. Start from the index, not from old MeasuringWorth figures. Round to "about" and name both years. It starts in 1800:
  ask Devorah about earlier sums. Dollars only from the UK Trade Tariff average rates, if they include US dollars.
  Rights Page line: "Sums in today's money are our own estimates, worked out from the Retail Prices Index long run series
  (CDKO), Office for National Statistics. Contains public sector information licensed under the Open Government Licence v3.0."
- A poem with a plan deserves a page of it: `tools/the-divine-comedy/realms.py` lists every level with a link to its canto.
- `scenes` in `places.json` are joined by a line. When nobody travels, set `"trail": false`, or the map draws a journey
  that never happened (*On Duties*, Montaigne).
- `upgrade.json` can hold `more_lines`: extra lines for the store page, such as "Seneca's Latin beside the English".

## Order

Each step wipes something the next one adds, so keep to it.

1. Layers and pictures into `tools/<slug>/`, then `notes_layer.py` for each extra notes layer.
2. The recording: `librivox.py`, transcribe, `align.py`, read `audio-report.txt`, `install.py`.
3. `python3 tools/queue/upgrade.py finish <slug>` for a live book, or `liberq.py finish` for a new one. It builds the
   layers, Rights Page, end pages, contents, `.liber`, EPUB, and store entry.
4. The book's own scripts (`extras.py`, `voice_layer.py`), then `tools/end-pages/build.py <slug>` once more.
5. `node tools/reader-sync.mjs`, then `plan.mjs` and `check.mjs` until both are clean.
   Run one browser check at a time: two together time out and look like faults.
6. `node tools/release-check/check.mjs <slug>`, the tests every book has to pass, and the
   [liber-book-review](../../skills/liber-book-review/SKILL.md) skill.
7. After the merge: `node tools/release-check/live.mjs <slug>`, then `node tools/enhance/live.mjs <slug>`.

## What check.mjs tries

`taps` every note, name, and word opens and says the right thing. `glossary` meanings. `pictures` face their passage. `map` follows the
story. `tables` keep every cell, on a Boox-size screen. `positions` of places. `voice` plays and turns the page. `timings` could be spoken by a person. `listen` hears the page's words in the
recording. `translation` shows and goes away again. `sounds` and films play. `pages` have something on them.

FAIL means a reader would notice. "look" is a question for whoever runs it. It exits 0 when all works, 1 when something is
broken, and 3 when a part could not run on this computer: that part is not done, and has to be said.
