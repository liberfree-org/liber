# Liber plugin for Claude

Turns a DRM-free EPUB (or a Word .docx or Markdown manuscript) into a [Liber](https://liberfree.org) book:
a folder of plain HTML chapters with stable paragraph IDs and a `book.json`, plus the same book zipped as a
`.liber` file. Every book is checked with libercheck before it's handed over.

It runs the same code as [Liber Studio](https://liberfree.org/write/), on your own computer. Nothing is uploaded.

## Install

- **Claude desktop app (Cowork):** download [liber.plugin](https://liberfree.org/plugin/liber.plugin), then in Claude open **Customize › Plugins**, choose **Upload plugin** and pick the file. Or choose **Add marketplace** and enter `liberfree-org/plugins`. Steps with pictures: [liberfree.org/plugin](https://liberfree.org/plugin/).
- **Claude Code:** `/plugin marketplace add liberfree-org/plugins`, then `/plugin install liber@liber`.

Needs Node 18 or later where Claude runs commands (the Claude desktop app's workspace has it).

## Use

Attach or point to an EPUB and say "make a Liber book from this". Claude will:

1. Ask you to confirm you have the rights to the book (yours, licensed to you, or public domain). Locked (DRM) EPUBs are refused.
2. Show what it found: title, author, chapters, pictures, cover. It suggests leaving out store pages such as "Also by" or ads.
3. Build the book, run libercheck, fix what it can, and give you the `.liber` file and the web folder.
4. Ask what's next: save it as a file (the default), or submit it to a bookstore from the list at [liberfree.org/stores/stores.json](https://liberfree.org/stores/stores.json). Nothing is sent without your OK.

Open the result in the [Liber reader](https://liberfree.org/read/) or check it again at [liberfree.org/check](https://liberfree.org/check/).

## What's inside

| Path | What |
|---|---|
| `skills/epub-to-liber/SKILL.md` | The steps Claude follows |
| `skills/epub-to-liber/scripts/epub2liber.mjs` | The converter (Node, no packages, no network) |
| `skills/epub-to-liber/scripts/engine/` | Copies of `books/write/lib`, `books/check`, the book stylesheet and reader script. Don't edit here: edit the originals and run `node tools/plugin/sync.mjs` |

Licence: MIT, The Liber contributors.

## Publishing

Installing from GitHub uses the small repo [liberfree-org/plugins](https://github.com/liberfree-org/plugins) (this repo is too big for Cowork to download). After a change here, run `node tools/plugin/sync.mjs`, then copy `plugins/liber/` and `.claude-plugin/marketplace.json` into liberfree-org/plugins.
