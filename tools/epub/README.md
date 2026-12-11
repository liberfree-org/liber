# liber2epub: the EPUB classic edition

Turns a Liber book folder into an EPUB 3 **classic edition**, for reading apps that can't open Liber books yet
(Apple Books, Kobo, KOReader, Thorium). Node only, no packages.

```
node tools/epub/cli.mjs books/emma                 # -> ./emma.epub
node tools/epub/cli.mjs books/emma -o /tmp/emma.epub
node tools/epub/cli.mjs --all books --out /tmp/epubs
node --test tools/epub/test/*.test.mjs
```

Bookstream's build (`store/build.mjs`) makes one for every free book at `/<slug>.epub`, lists it as a second
acquisition link in the OPDS feeds, and links it from each book page. CI (`.github/workflows/epubcheck.yml`)
runs W3C EPUBCheck on every book with `--failonwarnings`.

## What carries over (Spec: "EPUB export (classic edition)")

| | |
|---|---|
| Kept | Text, chapters, the book's own contents (parts and volumes), chapter labels |
| Kept | Paragraph IDs, unchanged, so a web link's `#c012-p0004` finds the same paragraph |
| Kept | Pictures (plates layer), inline after their paragraph, with captions |
| Kept | Notes layer, as EPUB 3 footnotes (pop-ups in most apps), each marked "AI note." when the layer is AI-written |
| Kept | The book's own endnotes (`notes.html`, `notes-ch-NNN.html`) |
| Kept | Extras pages (characters, timeline, places, illustrations) and a money table, as appendix pages |
| Partly | Maps: the period maps as pictures on the places page; the live map stays on the web |
| Not yet | Read-to-me as EPUB Media Overlays (the recordings are hours of audio: a separate, opt-in audio edition) |
| Not yet | Translation as a separate edition |
| Lost | Layer switches, extensions, two pages, themes, live maps, counters, money pop-ups, sharing |

Every chapter ends with "Read this chapter in the enhanced edition", the title page and colophon say
"Read the enhanced edition free at Bookstream", and the colophon credits each layer (AI-written ones say so).
Say "classic edition" and "enhanced edition", never "full edition".

Files: `liber2epub.mjs` (the converter), `html.mjs` (tiny HTML reader, XHTML writer), `zipwrite.mjs`
(deterministic zip: `mimetype` first and stored), `cli.mjs`.
