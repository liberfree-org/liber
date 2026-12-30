# The folder: file types, placing files, the look, and folders you can't reach

## What is in the work folder

| | |
|---|---|
| `liber-project.json` | Which source folder this is, the book's details, and where each file goes. Change it with `folder.mjs set` |
| `extras/` | What you write: notes, people, map, and so on ([layers.md](layers.md)). `from-folder.json` is written by the build: leave it alone |
| `converted/` | Your corrected text for a file the tools can't read well |
| `look.css` | This book's own look. Make it when the author asks for a change |
| `media/` | Pictures and recordings, turned into types that every browser opens |
| `book/<name>/` | The finished Liber book. Written again at every build, so never edit it |
| `preview.html` | The book in one file, to show the author |

## Saying what a file is

`folder.mjs set "<work>" "<file as status shows it>" '<json>'`. What you set stays set. What you don't is guessed again at every build. `null` takes a field away.

| `use` | What it is | Also takes |
|---|---|---|
| `text` | Part of the book | `order` (a number: those with one come first, lowest first), `leave` (`[1, 9]`: chapters to leave out, counted within this file), `as` (`"chapter"`: one chapter, its headings inside it; `"book"`: many chapters) |
| `cover` | The cover | |
| `picture`, `video` | Shown beside a passage | `chapter`, `at`, `caption`, `credit` |
| `clip` | Music or a sound to tap, at one moment | `chapter`, `at`, `caption` (its name), `credit` |
| `narration` | Someone reading | `chapter`: a number, or `[1, 2, 3]` when one file reads several in order |
| `material` | Something for you to read, not for the reader | `why` |
| `skip` | Not in this book | `why` |

`chapter` is the number in the build's list. `at` is a phrase copied from the text that its chapter holds only once. Leave it out for the start of the chapter.

If the author gives all the chapters in another order, give each text file an `order`.

The book's details: `folder.mjs set "<work>" details '{"title":"…","subtitle":"…","authors":["…"],"language":"en","published":"2026","description":"…","rights":"all-rights-reserved","reader":"who reads the recordings","pictureCredit":"Photographs by …, 2026."}'`. `rights` is one of `all-rights-reserved`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC-BY-NC-4.0`, `CC-BY-NC-ND-4.0`, `CC0-1.0`, `public-domain`. For an old book, `published` is the year it first came out.

Never invent a credit, a date, or a reader's name. "Supplied by the author" stands until someone says who made it.

## File types

- **Words:** EPUB, Word (new and old), HTML, Markdown, plain text, RTF, OpenDocument, WordPerfect, FictionBook, LaTeX, and others. PDF, with care. Kindle files only if they aren't locked and Calibre is installed. Pages and Scrivener have to be exported to Word by the author.
- **Pictures:** JPEG, PNG, GIF, WebP, AVIF, SVG, TIFF, BMP, HEIC (iPhone), Photoshop, camera raw files, and others. Big ones are made smaller for the book. The originals aren't touched.
- **Films:** MP4, MOV, WebM, MKV, AVI, WMV, MPEG, and others become MP4.
- **Sound:** MP3, M4A, WAV, FLAC, OGG, AIFF, WMA, and others become MP3.

Conversions use what this computer has: LibreOffice, pandoc, poppler, ffmpeg, ImageMagick, or what comes with a Mac. If one is missing, the build says which file needs what. If you may install it here, do. If not, ask the author to save the file as another type, and say exactly how.

**When the tools can't read a file well** (a PDF with columns, a scan, a strange type), read it yourself and write its text as Markdown to `converted/<file>.md`, with any folder in its name joined by two underscores: `drafts/one.pdf` becomes `converted/drafts__one.pdf.md`. Use `#` for a chapter heading, a blank line between paragraphs, and `[^1]` for footnotes. The build uses it in place of the file. Copy the words exactly, and tell the author that this file needs a careful look. When the author changes the original, your copy is out of date: the build says the file changed, so do it again.

A Google Docs file on a computer is only a link. Download the document as Word, or read it through a connector and save it to `converted/`.

## The look

Put CSS in `look.css`. It goes after the book's own style, and works in light and dark if you set both.

```css
/* Another typeface: only ones that readers' devices already have */
body { font-family: Charter, "Bitstream Charter", Cambria, serif; }
/* Paragraphs with space between them and no indent */
.chapter p { text-indent: 0; margin: 0 0 0.9em; }
/* Chapter titles: larger, to the left, in the accent color */
.chapter h1 { font-size: 2rem; text-align: left; letter-spacing: 0; color: var(--accent); }
/* Paper, ink, and accent color */
:root { --paper: #ffffff; --ink: #1a1a1a; --accent: #1f5f7a; }
@media (prefers-color-scheme: dark) { :root { --paper: #101418; --ink: #e6e6e6; --accent: #8cc4dc; } }
/* No small capitals on the first line */
.chapter h1 + p::first-line { font-variant: normal; letter-spacing: 0; }
/* The scene break */
hr.break::after { content: "* * *"; }
/* Wider lines */
:root { --measure: 40rem; }
```

Readers can still choose their own text size and theme. Keep dark text on light paper, or the other way round, strong enough to read. A change to the words, or to where chapters begin, isn't a matter of the look: the author makes it in the source.

## Folders you can't reach directly

- **On the user's computer.** Ask for access to the folder in whatever way your app offers, and to the folder that holds it, or another one, for the work folder. If the app can give read-only access to the source, choose that. Even with full access, the source is only read.
- **In a cloud drive** (Google Drive, Dropbox, OneDrive). If its folder is on this computer, use it from there. Otherwise read it through a connector: download every file, folders and all, into a new local folder, then `folder.mjs start "<that folder>" --link "<address of the drive folder>"`. In a later round, download what is new or changed into the same local folder. Never write to the drive folder.
- **Files attached to the chat.** Put them in one new local folder and start with that. When the author attaches more, add them to it.
- **A computer that forgets** (Claude on the web, or any session whose files don't last). At the end of each round, give the author the work folder as a zip, or save it to a new folder in their drive if they agree, and say that it is what a later conversation starts from. Next time, unpack it, fetch the source again, and set `"source"` in `liber-project.json` to where it is now.

If nothing here can run Node, say so. Don't build a book by hand in its place.
