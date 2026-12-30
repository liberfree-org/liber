# The sources: one JSON file for each extra

Put them in the work folder's `extras` (or any sources folder, for a book that didn't come from a folder). UTF-8, with curly quotes in the words readers see. Only the files you need.

**Chapter numbers** are the ones `enhance.mjs text <book>` prints. **A phrase** is copied exactly from one paragraph of that chapter, 3 to 8 words that appear there only once. A paragraph's ID (`"c002-p0014"`) works in place of a phrase, except in notes, which need words to underline. `null` means the start of the chapter.

Every file can also have:

- `"by"`: who made it. Leave it out for your own work, and it says "Written by Claude (AI). Not yet reviewed by a person."
- `"ai"`: `false` only when a person made it. Then give `"by"` and `"licence"` too.
- `"licence"`: `"CC-BY-4.0"` for AI work unless the user picks another, such as `"all-rights-reserved"`. Ask when the book is theirs.
- `"title"` and `"about"`: the name and the one line readers see in Settings. Write `about` for this book.

## settings.json

```json
{ "fiction": true, "skip": { "places": "All of it happens in one house.", "pictures": "The author has none." } }
```

`"fiction": false` for nonfiction: nothing is hidden, since there is nothing to spoil. In fiction, people keep to first impressions, and events, places, and pictures from later chapters stay hidden until the reader gets there.

## notes.json and analysis.json

```json
{ "notes": [[1, "poked his alpenstock", "A long staff with an iron point, for walking on ice."]] }
```

- A note is one or two sentences on what a modern reader would stumble on. Thirty to sixty for a full-length book.
- `analysis.json` is for closer looks: what a line does, not that it is great. About thirty for a whole book.
- No spoilers in notes. No facts you can't support from the book or from a source you have looked at. Never copy a modern editor's notes.
- Don't put a phrase in both files: only one of them can be tapped.
- A book whose author wrote footnotes keeps them as its Notes. Yours are then called Explanations.

## people.json

```json
{ "people": [{ "id": "daisy", "name": "Daisy Miller", "names": ["Daisy", "Miss Miller"], "about": "A young American traveling in Europe." }],
  "groups": [{ "title": "The Millers", "people": ["daisy"] }] }
```

- `names` is everything the book calls this person. Leave out a name that two people share.
- `about` is what a reader may know at first meeting. Never give away a relationship, a death, or a secret, and don't let a group's title do it either.
- Everyone belongs to a group. With no `groups` at all, they make one list.
- The author's own family or friends in a memoir are real people: say only what the book says.

## timeline.json

```json
{ "events": [["Late January", 2, "toward the end of January", "Winterbourne arrives in Rome."]] }
```

When, chapter, phrase or `null`, what happens. Ten to thirty, in order. "Day 3" or "That evening" will do if the book has no dates.

## glossary.json

```json
{ "words": [["courier", ["courier", "couriers"], "A servant hired to arrange a family’s travel."]] }
```

The word, every spelling the book uses, and the meaning here, in a few plain words. Skip words everyone knows, and words already in a note.

## places.json

```json
{ "places": [{ "id": "vevey", "name": "Vevey", "lat": 46.46, "lon": 6.84, "about": "A resort on Lake Geneva." }],
  "scenes": [[1, null, "vevey"]],
  "routes": [[2, "went by the lake steamer", ["vevey", "chillon"], "By steamer to the castle"]],
  "mentions": [[2, "I think Zurich is lovely", "zurich"]] }
```

- A `scene` moves the story, and the map with it. A line joins the scenes: set `"trail": false` when nobody makes that journey. A `route` is one trip. A `mention` is a place only talked about.
- `names` is optional, for other names the book uses.
- `"fictional": true` for an invented place, `"approx": true` when nobody knows exactly where it was.
- Check every position. A wrong sign puts a town on the wrong side of the world.
- One far-off place shrinks all the others, so leave it out if it hardly matters.

## pictures.json

```json
{ "by": "Drawings by Jane Doe, 2026.", "ai": false, "licence": "all-rights-reserved",
  "pictures": [[2, "approached the dusky circle", "colosseum.jpg", "Inside the Colosseum by day.", "Jane Doe, 2026. Used with permission."]] }
```

- Chapter, phrase, file (JPEG or PNG, in the sources folder), caption, credit. Shrink each to about 1,600 pixels on the long side.
- Look at every picture before writing its caption, and put it at the passage it shows.
- Use only the user's own pictures, ones they have permission for, or public-domain ones with a known maker and date. Good places to look: the Metropolitan Museum, the Art Institute of Chicago, the Library of Congress, Wikimedia Commons. If a date or a maker is missing, leave it out. Finding it on the web is not permission.
- Pictures made by AI: `"ai": true`, and say so in `by`.

- A film is an `.mp4` with a still picture beside it of the same name: `storm.mp4` and `storm.jpg`.
- Pictures and films that the author has go in the author's own folder, not here: `folder.mjs` places them. This file is for ones you found.

## clips.json

```json
{ "by": "Played by Jane Doe, 2026.", "licence": "all-rights-reserved",
  "clips": [[3, "struck up a waltz", "waltz.mp3", "The waltz", "As the band might have played it."]] }
```

Chapter, phrase or `null`, file (MP3 or M4A), its name, and a line about it. A ♪ after the paragraph plays it when tapped. Nothing plays by itself. One for each paragraph at most. A recording has its own rights, apart from the music's.

## narration.json

```json
{ "reader": "Jane Doe", "licence": "all-rights-reserved", "source": "",
  "chapters": [[1, "one.mp3"], [[2, 3], "two-and-three.mp3"]] }
```

A person reading the book, one file for a chapter, or for several in order. The tool listens for the pauses and works out when each paragraph starts, so the page can follow the voice. That is an estimate: most paragraphs land within a second or two, and a few are further off, mostly where the reader adds an introduction or leaves something out. Needs ffmpeg. A computer voice is not a reader: say so in `reader`, and set `"ai": true`.

## translation-es.json

```json
{ "lang": "es", "title": "En español", "badge": "Español",
  "text": { "c001-h": "La guardiana", "c001-p0001": "Mara había cuidado la luz once inviernos." } }
```

- One file for each language, named with its code. The reader swaps the whole page, so a chapter needs every paragraph. Do whole chapters, or none of it.
- `**bold**` and `[a link](https://…)` work inside the text. Nothing else does.
- A translation is a use of the book that needs its own right. For a living author's book, ask the author.
- Say that a person who knows the language should read it before it is sold.
