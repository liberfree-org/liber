# Liber Studio

Turns an author's manuscript (Word .docx, Markdown or DRM-free EPUB) into a Liber book: chapters, stable
paragraph IDs, `book.json`, a cover, a Notes layer from footnotes, then a `.liber` file, a web folder and an
EPUB classic edition. Milestone 5a, "Author toolkit".

- **In the browser:** [liberfree.org/write](https://liberfree.org/write/). Runs on the author's device; nothing is uploaded. Guide: [liberfree.org/write/guide](https://liberfree.org/write/guide/).
- **On the command line:** `node tools/studio/cli.mjs manuscript.docx [--epub] [--cover cover.jpg] [--previous published.liber] [-o out/]`. Node 18+, no packages.

## Where the code lives

The conversion core is in `books/write/lib/` (served by liberfree.org, so the page and the CLI run the same code):

| File | Does |
|---|---|
| `studio.mjs` | entry points: `importManuscript`, `readPrevious`, `makeBook` (build + libercheck) |
| `markdown.mjs`, `docx.mjs`, `epub.mjs` | importers: file -> model (flat blocks -> chapters) |
| `blocks.mjs` | inline builder (safe HTML + text + footnote positions), `chapterize()` |
| `build.mjs` | model -> book files; ID matching for revisions |
| `xml.mjs` | small forgiving XML/HTML reader |
| `zipwrite.mjs` | zip writer (browser + Node), `.liber` packing |
| `epub-core.mjs`, `html.mjs` | **copies** of `tools/epub/` (the EPUB exporter). CI fails if they drift: `cp tools/epub/{epub-core,html}.mjs books/write/lib/` |

libercheck comes from `books/check/` (itself a checked copy of `tools/libercheck/`). The book stylesheet is
`books/write/book/style.css`; the reader script is `books/read/liber.js`, fetched at build time.

## Rules it follows

- IDs: `c###-p####` per block; chapter heading `c###-h`. A revision (`--previous`) keeps the ID of every paragraph whose text is unchanged (anywhere in the book) or lightly edited (in place); new paragraphs get fresh IDs and a removed paragraph's ID is never reused. The book's `id` carries over.
- Notes from footnotes are the author's (`"ai": false`), keyed to the paragraph with a short quote of the words before the mark.
- Rights default to `all-rights-reserved`; no DRM in any case. No Bookstream (or any store) ties: the EPUB is made with `authorEdition` and no web-edition links.
- Tests: `node --test tools/studio/test/*.test.mjs` (samples in `books/write/samples/`; regenerate the .docx with `python3 tools/studio/make-sample-docx.py`).

## The Claude plugin

`plugins/liber/` carries a copy of this engine for Claude (skill `epub-to-liber`, served as
[liberfree.org/plugin](https://liberfree.org/plugin/)). After changing anything in `books/write/lib/`, `books/check/`,
the book stylesheet or `books/read/liber.js`, run `node tools/plugin/sync.mjs` (CI fails until you do).
