# Liber plugin for Claude

Turns a DRM-free EPUB (or a Word .docx or Markdown manuscript) into a [Liber](https://liberfree.org) book:
a folder of plain HTML chapters with stable paragraph IDs and a `book.json`, plus the same book zipped as a
`.liber` file. Every book is checked with libercheck before it's handed over.

A second skill, `enhanced-book`, adds notes, a who's who, a timeline, a glossary, a map, pictures and
translations beside the text, checks that each one works, and publishes to Bookstream or to any folder,
cloud drive, website or other bookstore you choose.

It runs the same code as [Liber Studio](https://liberfree.org/write/), on your own computer. Nothing is uploaded.

## Install

- **Claude desktop app (Cowork):** download [liber.plugin](https://liberfree.org/plugin/liber.plugin), then in Claude open **Customize › Plugins**, choose **Upload plugin** and pick the file. Or choose **Add marketplace** and enter `liberfree-org/plugins`. Steps with pictures: [liberfree.org/plugin](https://liberfree.org/plugin/).
- **Claude Code:** `/plugin marketplace add liberfree-org/plugins`, then `/plugin install liber@liber`.
- **Claude on the web or phone (claude.ai):** download [enhanced-book.zip](https://liberfree.org/plugin/enhanced-book.zip) and, on a computer, open **Customize › Skills › + › Create skill › Upload a skill**. Code execution must be on (**Settings › Capabilities**).

Needs Node 18 or later where Claude runs commands (the Claude desktop app's workspace has it).

## Use

Attach or point to an EPUB and say "make a Liber book from this". Claude will:

1. Ask you to confirm you have the rights to the book (yours, licensed to you, or public domain). Locked (DRM) EPUBs are refused.
2. Show what it found: title, author, chapters, pictures, cover. It suggests leaving out store pages such as "Also by" or ads.
3. Build the book, run libercheck, fix what it can, and give you the `.liber` file and the web folder.
4. Ask what's next: save it as a file (the default), or submit it to a bookstore from the list at [liberfree.org/stores/stores.json](https://liberfree.org/stores/stores.json). Nothing is sent without your OK.

For an enhanced edition, say "make an enhanced edition of this book".

Open the result in the [Liber reader](https://liberfree.org/read/) or check it again at [liberfree.org/check](https://liberfree.org/check/).

## What's inside

| Path | What |
|---|---|
| `skills/epub-to-liber/SKILL.md` | The steps Claude follows |
| `skills/epub-to-liber/scripts/epub2liber.mjs` | The converter (Node, no packages, no network) |
| `skills/epub-to-liber/scripts/engine/` | Copies of `books/write/lib`, `books/check`, the book stylesheet and reader script. Don't edit here: edit the originals and run `node tools/plugin/sync.mjs` |
| `skills/enhanced-book/SKILL.md`, `references/` | The steps for an enhanced edition, how to write each extra, and how to publish |
| `skills/enhanced-book/scripts/enhance.mjs` | Builds, checks and packs the extras (Node, no packages, no network) |

Licence: MIT, The Liber contributors.

## Publishing

Installing from GitHub uses the small repo [liberfree-org/plugins](https://github.com/liberfree-org/plugins) (this repo is too big for Cowork to download). After a change here, run `node tools/plugin/sync.mjs` (it also packs `books/plugin/enhanced-book.zip`), then copy `plugins/liber/` and `.claude-plugin/marketplace.json` into liberfree-org/plugins.
