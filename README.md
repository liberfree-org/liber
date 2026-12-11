# Liber

**Free the book.**

Liber is an open book format built on plain HTML. In Latin, *liber* means both "book" and "free". That is the whole idea.

- **A book is a web page.** Stream it from a link, chapter by chapter, on any device.
- **A book is a file you own.** Download it as one `.liber` file. Unzip it and it opens in any browser, with no special app, no account and no store, forever.
- **A book is a living thing.** Notes, translations and AI layers sit on top of the text, never inside it. The original stays clean.

Home: [liberfree.org](https://liberfree.org)

## The format in one paragraph

A Liber book is a folder of plain HTML chapters, an `index.html`, and a `book.json` manifest. Every paragraph has a stable ID. Layers (notes, translation, adaptation, Q&A, places, audio) live beside the text and point at those IDs; AI-made content is always labelled. Read it as an open folder on the web, or zip it into a `.liber` file to carry and keep. No DRM.

## What's here

This repository will hold three things, built together in the open:

1. **The spec**: the Liber format, version 0.1 onwards.
2. **The reader**: a web app (PWA) that reads Liber books in any browser.
3. **The first freed book**: an enhanced *Pride and Prejudice*, built from public-domain text and illustrations.

**The first freed book is here:** [books/pride-and-prejudice](books/pride-and-prejudice), with its packed [.liber file](books/pride-and-prejudice.liber). See [books/README.md](books/README.md).

**Two freed books are live:** *Pride and Prejudice* and [*Around the World in Eighty Days*](books/around-the-world-in-eighty-days), with a world story map, a running day count, the 1873 engravings, a LibriVox reading and Verne's own French.

**Make an extension:** notes, a glossary or a translation for any book, that every reader can add from the reader's settings. Start with [EXTENSIONS.md](EXTENSIONS.md).

It is early. Watch the repo, open an issue, or read [CONTRIBUTING.md](CONTRIBUTING.md) to help.

## Licences

Liber uses two licences, one for code and one for words:

| What | Licence | File |
| --- | --- | --- |
| Code and tools (the reader, converters, scripts) | MIT | [LICENSE](LICENSE) |
| The spec, documentation and original content (writing, notes, layers we create) | CC BY 4.0 | [LICENSE-CC-BY-4.0](LICENSE-CC-BY-4.0) |

Public-domain material (for example, Project Gutenberg texts and pre-1929 illustrations) stays in the public domain. Anything under another licence is marked where it appears.

The name "Liber" and the Liber logo identify this project and are not covered by these licences.
