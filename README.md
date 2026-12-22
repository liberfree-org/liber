# Liber

**Free the book.**

Liber is an open book format built on plain HTML. In Latin, *liber* means both "book" and "free". That is the whole idea.

- **A book is a web page.** Stream it from a link, chapter by chapter, on any device.
- **A book is a file you own.** Download it as one `.liber` file. Unzip it and it opens in any browser, with no special app, no account and no store, forever.
- **A book is a living thing.** Notes, translations and AI layers sit on top of the text, never inside it. The original stays clean.

Home: [liberfree.org](https://liberfree.org)

## The format in one paragraph

A Liber book is a folder of plain HTML chapters, an `index.html`, and a `book.json` manifest. Every paragraph has a stable ID. Layers (notes, translation, adaptation, Q&A, places, audio) live beside the text and point at those IDs; AI-made content is always labelled. Read it as an open folder on the web, or zip it into a `.liber` file to carry and keep. No DRM.

## Try it now

- [*Pride and Prejudice*](https://bookstream.global/pride-and-prejudice/): Hugh Thomson's drawings, a story map of 1796 England, notes, read-to-me with a LibriVox voice.
- [*Around the World in Eighty Days*](https://bookstream.global/around-the-world-in-eighty-days/): a world map that follows Fogg, a "Day N of 80" counter, the 1873 engravings, and Verne's own French.

Tap any paragraph to share a link straight to it. Tap ⚙ to add layers and extensions.

**Tested on:** iPhone 15 (Safari, and as a Home Screen app), Windows PC (Brave), and a Boox e-ink tablet (Android, Chrome). Any modern browser should work; tell us if yours doesn't.

## Help in ten minutes

You don't need to code. Pick one:

- **Check a translation.** Read an AI translation against the original and fix it. Start with [issue 22](https://github.com/liberfree-org/liber/issues/22) (Spanish).
- **Write a few notes.** Add a notes extension for a chapter you love. See [EXTENSIONS.md](EXTENSIONS.md).
- **Report what feels wrong.** Read a chapter on your phone and [open an issue](https://github.com/liberfree-org/liber/issues/new/choose).

Browse [good first issues](https://github.com/liberfree-org/liber/labels/good%20first%20issue) for more, or read [CONTRIBUTING.md](CONTRIBUTING.md).

## What's here

| Folder | What it holds |
| --- | --- |
| [books/](books) | The freed books, each a folder of HTML chapters plus `book.json`. Three things are added later and never committed: the reader (`node tools/reader-sync.mjs`), pictures (`node tools/media.mjs pull --all`) and `.liber` files (`node tools/liber-pack.mjs`). See [books/README.md](books/README.md). |
| [reader/](reader) | The reader's source, and the [component package](https://liberfree.org/components/) that puts its features on any web page. Everything in `books/read/liber.js` and `books/components/1/` is built from here. See [reader/README.md](reader/README.md). |
| [books/site/](books/site) | The stylesheet and share picture every liberfree.org page uses. The header, footer and icons come from [tools/site/build.mjs](tools/site/build.mjs): change them there, then run it. |
| [books/extensions/](books/extensions) | Extensions anyone can add from the reader. Standard: [EXTENSIONS.md](EXTENSIONS.md). |
| [tools/](tools) | Converters and build scripts (Standard Ebooks to Liber, layers, maps, audio alignment, packing). Raw plates and map scans for each book live in Cloudflare R2 too (`node tools/media.mjs pull tools/<name>`). |
| [plugins/liber/](plugins/liber) | **Liber plugin for Claude**: Claude turns a DRM-free EPUB (or Word/Markdown) into a checked Liber book. Download and install steps: [liberfree.org/plugin](https://liberfree.org/plugin/). |
| [tools/libercheck/](tools/libercheck) | **libercheck**: checks any book or `.liber` file against the spec, with a fix for every problem. Runs on every pull request and before Bookstream publishes. |
| [skills/liber-book-review/](skills/liber-book-review/SKILL.md) | A Claude skill for the human-judgment review: sample reading, notes accuracy and tone, rights claims, phone test. Use it with your own Claude. |

Check any book: `node tools/libercheck/cli.mjs <book-folder or .liber>` (Node 18+, nothing to install).

The reader is a small script that publishing puts inside each book, so a book works on its own. To change the reader, a site page or a book, follow [CONTRIBUTING.md](CONTRIBUTING.md#make-a-change). The spec (v0.1) is public at [liberfree.org/spec](https://liberfree.org/spec/) and written in the open: its source is [books/spec/index.html](books/spec/index.html), and changes come by issue or pull request.

## Licences

Liber uses two licences, one for code and one for words:

| What | Licence | File |
| --- | --- | --- |
| Code and tools (the reader, converters, scripts) | MIT | [LICENSE](LICENSE) |
| The spec, documentation and original content (writing, notes, layers we create) | CC BY 4.0 | [LICENSE-CC-BY-4.0](LICENSE-CC-BY-4.0) |

Public-domain material (for example, Project Gutenberg texts and pre-1929 illustrations) stays in the public domain. Anything under another licence is marked where it appears.

The name "Liber" and the Liber logo identify this project and are not covered by these licences.
