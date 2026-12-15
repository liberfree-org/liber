---
name: epub-to-liber
description: Converts a DRM-free EPUB (also a Word .docx or Markdown manuscript) into a Liber book, the open HTML book format: a folder of HTML chapters with stable paragraph IDs and book.json, plus a packed .liber file, checked with libercheck. Use when the user says "make a Liber book from this EPUB", "convert my EPUB to Liber", "turn this ebook into a .liber", "epub to liber", or asks to publish their book in the Liber format.
---

# EPUB to Liber

Turn the user's EPUB into a valid Liber book with the bundled converter, which runs the same engine as Liber Studio (liberfree.org/write) and libercheck. Work in plain language: the user is usually an author, not a developer. Never show them command lines unless they ask.

The converter is `scripts/epub2liber.mjs` in this skill's folder (the base directory given when the skill loads). It needs Node 18+ and no network. Run it with `node`.

## 1. Rights gate (always first)

- Ask once, in one sentence, unless the user already said so: is this their own book, one licensed to them for this, or public domain? Convert only if yes.
- If the converter exits with code 3 or says the EPUB is locked with DRM, stop. Never try to remove DRM or suggest tools that do. Ask for the DRM-free file from the author, publisher or distributor (Vellum, Atticus, Reedsy, Draft2Digital and most author tools export one).
- For a public-domain book, note that modern editors' notes, introductions and post-1929 illustrations may still be in copyright; suggest dropping those chapters.
- Public-domain EPUBs from Project Gutenberg or Standard Ebooks: always drop their header and licence chapters (libercheck fails a book that names them in the text), set `--rights public-domain`, and set `--published` to the year the work first appeared (the EPUB's date is the ebook's release, not the book's).

## 2. Inspect

Run `node <skill>/scripts/epub2liber.mjs "<file>" --inspect --json`. It prints the details (title, authors, language, description, published, publisher), cover yes/no, picture count, warnings, and a numbered chapter list with word counts and opening words.

Show the user a short summary: title, author, number of chapters, pictures, cover. Then propose, as one numbered list they can answer with "1 yes, 2 no":

- Chapters to leave out: store and filler pages (copyright page, "Also by", ads, newsletter sign-ups, "About the publisher", duplicate title pages, empty pages). Keep dedication, epigraph, acknowledgements and author's note unless the user says otherwise. Give the chapter numbers.
- Missing or wrong details: a title with series junk, the author as "Unknown", a missing language, no description (offer to write a two-sentence one from the opening chapter, and say it was written by Claude).
- Rights: the default is `all-rights-reserved`. Other choices: `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC-BY-NC-4.0`, `CC-BY-NC-ND-4.0`, `CC0-1.0`, `public-domain`. Use `public-domain` only for public-domain works.

If the user said to just do it, apply sensible defaults and say what was chosen.

## 3. Build and check

Run:

```
node <skill>/scripts/epub2liber.mjs "<file>" -o "<output folder>" --json [--drop 1,2,40] [--title "..."] [--author "..."] [--language en] [--rights ...] [--description "..."] [--published 2024] [--cover cover.jpg] [--no-cover] [--slug name] [--previous old.liber]
```

- Output folder: the user's chosen folder; in Cowork, the outputs folder or the folder the EPUB is in.
- `--previous old.liber`: when the user is updating a book they already published as Liber. Unchanged paragraphs keep their IDs, so links people shared still work. Always use it for a new edition of an existing Liber book.
- The JSON result has `ok`, the `folder` and `liber` paths, a report (chapters, paragraphs, words, notes from footnotes, pictures) and `libercheck` (status, counts, and each problem with its `fix`).

Exit code 0 means libercheck passed (warnings allowed); 1 means it failed.

## 4. Fix what libercheck finds

- Pictures without a description: `picturesWithoutDescription` lists each one with its `path` in the output folder. Open each picture and look at it, write one plain sentence saying what it shows (transcribe any words in it; a purely decorative ornament can be "Decoration"), save them to a JSON file `{ "images/fig-014.jpg": "..." }` and re-run with `--alt <file>`. Tell the user Claude wrote these descriptions and offer to show them.

- Fail: read each problem's `message` and `fix`. Most are fixed by re-running with better details (`--title`, `--author`, `--language`), dropping a broken chapter, or a different cover. Re-run until it passes. If a failure comes from the engine itself, tell the user plainly and suggest reporting it at https://github.com/liberfree-org/liber/issues.
- Warnings: fix the easy ones, then list the rest in plain words; they don't stop the book being valid.
- Converter `warnings` (pictures it could not read, very long chapters split at headings, footnotes it could not place): mention them briefly.

Then skim one or two chapter files in the output folder to make sure the text looks right (no leftover navigation, no store boilerplate, headings in place). Drop chapters and re-run if needed.

## 5. Hand over

Give the user, briefly:

- The `.liber` file (the whole book in one file, to share or sell) and the folder (the same book for a website). Link both.
- How to read it: open https://liberfree.org/read/ and add the .liber file; or check it again at https://liberfree.org/check/.
- Next steps, one line each: revise later with Liber Studio at https://liberfree.org/write/ (keeps paragraph IDs), and publishing options at https://liberfree.org/write/guide/#publish.

## Rules

- No DRM, ever: Liber books are never locked.
- Don't change the author's words. Converting is not editing; if Claude notices typos, list them and ask before touching anything.
- Anything Claude writes into the book (a description, alt text) is labelled as written by Claude when shown to the user, and only added with their OK.
- Don't upload the book anywhere. Everything stays on the user's computer.
