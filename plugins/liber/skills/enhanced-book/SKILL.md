---
name: enhanced-book
description: Turns a book the user has the rights to (EPUB, Word, Markdown, or .liber) into an enhanced edition with notes, who's who, timeline, glossary, map, pictures, and translations that never change the text, checks that each one works, then publishes it where the user chooses - Bookstream with their account, or files saved to any folder, cloud drive, website, or other store. Use for "enhance my book", "make an enhanced ebook", "add notes, a map, or a glossary to this book", "publish my book on Bookstream".
---

# Make an enhanced book

Give a book the extras that suit it, prove that each one works, and deliver it where the user wants it. The user is usually an author or a reader, not a developer: use plain language, and don't show commands unless they ask.

Everything needed is in this skill's folder. The tools run with Node 18 or later, with no packages and no network. Nothing is uploaded unless the user chooses it in step 7. In the commands below, `<skill>` is the folder this file is in.

## Two rules that always hold

- **The text is the author's.** Extras sit beside it and never change a word. If you notice a typo, list it and ask.
- **AI work is labeled.** Whatever you write goes in as written by Claude and not yet reviewed by a person. The tool refuses it otherwise.

## 1. Rights and destination

Ask both at once, unless the user already said:

1. Is the book yours, licensed to you for this, or in the public domain?
2. Where should it go: Bookstream, or files you keep (this computer, a cloud drive, your own website, another store)?

Stop if they don't have the rights. A locked (DRM) file is refused: never try to unlock it or suggest a tool that does. Ask for the unlocked file from the author or publisher. If the destination is still open, carry on: it isn't needed until step 7.

Being in the public domain depends on the country. The words, the translation, the pictures, and the introduction can each have a different owner and a different date.

## 2. Get the book ready

- **EPUB, Word, or Markdown:** look first, then build.
  - `node <skill>/scripts/epub2liber.mjs "<file>" --inspect --json`
  - Propose which pages to leave out (store pages, ads, "Also by") and any missing details, as one numbered list. For a Project Gutenberg or Standard Ebooks file, always drop their header and license pages.
  - `node <skill>/scripts/epub2liber.mjs "<file>" -o "<work folder>" --json --drop 1,2 --rights all-rights-reserved --published 2026`
  - Other options are at the top of the script: `--title`, `--author`, `--cover`, `--alt`, and `--previous` for a new edition of an earlier Liber book.
  - Compare the chapter list and word counts with the original, and read the start and end of a few chapters. Nothing may be missing.
- **A .liber file:** `node <skill>/scripts/enhance.mjs open "<file>" -o "<new folder>"`

If the book has no cover, ask for one: JPEG or PNG, upright, two wide to three high, at least 600 by 900 pixels. Pass it with `--cover`. For an opened .liber, save it as `images/cover.jpg` and set `"cover"` and `"coverArt"` in `book.json`.

Work on a copy. Never build inside the folder that holds the user's only original.

Any other format (a PDF, a scan, a web page): ask for one of the formats above, or convert it to Markdown and have the user check the text before you go on.

## 3. Read the book

Read all of it before writing anything: `enhance.mjs text <book>` lists the chapters, and `enhance.mjs text <book> 3` prints chapter 3 with its paragraph IDs. For a long book, take notes chapter by chapter: who appears, where, when, and which words need explaining. An extra written from memory of a famous book, and not from this text, is how mistakes get in.

## 4. Choose the extras

Make a sources folder next to the book, outside it. Decide on each one:

| Extra | Worth doing when |
|---|---|
| `notes` | A reader would stumble: old customs, places, allusions, technical points |
| `analysis` | Some moments repay a closer look |
| `people` | More than a few people to keep apart |
| `timeline` | The order of events matters |
| `glossary` | Old, foreign, or technical words |
| `places` | Five or more real places (the map shows coastlines, so it suits journeys, not one town's streets) |
| `pictures` | The user has pictures, or good public-domain ones exist |
| `translation-<language>` | Another language is worth it. Whole chapters only |

Show the user your proposal as one short list and let them strike things out. If they said to just do it, go ahead and say what you chose. An extra you leave out gets a reason about this book in `settings.json`.

Read-to-me comes with every book: the reader's own device reads it aloud. Recorded narration, films, and music aren't part of this skill. Say so if they ask.

## 5. Write and build

Read [references/layers.md](references/layers.md) for the shape of each file and how to write it well. Then:

- `node <skill>/scripts/enhance.mjs plan <book> <sources>` shows what is still undecided. Finish with none.
- `node <skill>/scripts/enhance.mjs build <book> <sources>` writes everything into the book. If something doesn't fit, it writes nothing and names each problem. Fix the source file, never the book. Build as often as you like: it replaces only its own work.

## 6. Check it

`node <skill>/scripts/enhance.mjs check <book>`

- Exit 0: every word was tapped, every page opened, and the map drew, in a real browser.
- Exit 1: something is broken for a reader. Fix the source, build, and check again.
- Exit 3: nothing is broken, but there is no browser here to try it in. That is not a pass. Say so, and ask the user to open the book and tap a note, a name, a word, and the map.
- "look" lines need your judgment.

Then check what no tool can: read your own notes again against the text, and correct or cut any fact you can't support. Look at every picture beside its caption.

## 7. Publish

Read [references/publish.md](references/publish.md) and follow the part for the user's choice:

- **A. Bookstream**, with the user's own account.
- **B. Files, anywhere:** a folder, a cloud drive, a website, or another bookstore.

Both can be done for one book. Saving to a folder the user named needs no further question. Anything that leaves their computer, makes the book public, or replaces an existing file needs a clear yes to that exact step.

## 8. Report

In a few lines: where the book is, what it has now, what you left out and why, what a person should still look at, and what happens next. Keep the sources folder and tell the user where it is: it is what a later change starts from.
