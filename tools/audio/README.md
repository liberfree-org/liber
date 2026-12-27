# Read-to-me audio

Puts a LibriVox recording (public domain) in step with a Liber book, paragraph by paragraph.
The reader streams the MP3s from archive.org; no audio is committed. A recording from anywhere
else (an author or narrator reading for us) works the same way: see *Your own recording* below.

1. **Pick the recording.** `python3 tools/audio/librivox.py <slug> <librivox-id>` writes
   `tools/<slug>/audio.json`: reader credit, LibriVox page, every section's MP3 and length, and
   names from the book to help the speech model. Use a solo reading of the **same translation and
   edition** as the book (check `text_source`).
   **An anthology** (stories read by different people, from different LibriVox recordings): list a
   recording's sections with `--list`, write the first story's with `--sections N`, then add each
   next one in book order with `--add`, for example
   `python3 tools/audio/librivox.py ghosts-by-the-fire 1234 --sections 7` then
   `python3 tools/audio/librivox.py ghosts-by-the-fire 5678 --sections 2,3 --add`.
   The sections join one stream (each tagged with its recording, `rec`) and the steps below run as usual.
2. **Transcribe.** List the slugs in `tools/audio/queue.json`, push the branch, then run
   *Actions > Audio transcribe (queue) > Run workflow* on it. About 30x real time per job, 20 jobs
   at once: 300 hours of audio took about an hour. Word timings come back as the `words-all` artifact.
3. **Align.** `python3 tools/audio/align.py <slug> <words-dir>/<slug>` writes
   `books/<slug>/layers/audio.json` and `layers/audio/ch-NNN.json`, plus `tools/<slug>/audio-report.txt`.
   It matches the whole book to the whole recording first, so sections don't have to match
   chapters. **A play read by a full cast** doesn't say each speaker's name: put `"speaker_names": false` in
   `tools/<slug>/audio.json` first, so the names on the page aren't counted as missing words. Under about 85% of words matched usually means a different translation or edition.
4. **Switch it on.** `python3 tools/audio/install.py <slug>` adds the layer to `book.json` and the
   feature and credit to `store/catalog.json`. Repack (`tools/liber-pack.py`) and run libercheck.

## Layer format

`layers/audio.json` has one entry per recorded chapter:

```json
"ch-004.html": {"src": "…01-02_stevenson_64kb.mp3",
                "segments": [{"src": "…01-02_stevenson_64kb.mp3", "from": 99.8, "to": 940.2}],
                "duration": 840.4, "file": "layers/audio/ch-004.json", "matched": 0.95}
```

`segments` are played in order; a chapter can share a file or run over two. Times in
`ch-NNN.json` (`{"items": [{"at": "c004-p0001", "t": 5.03}], "end": …}`) count from the start
of the first segment, across segments. Without `segments`, the whole `src` file is the chapter
(Pride and Prejudice and Eighty Days, aligned with the older `tools/liber-audio-align.py`).
Chapters with no entry (a preface the reader skipped, a part title) are read by the device voice.

With several recordings the layer also has `"recordings": [{"reader", "title", "page", "archive"}]`
and each chapter a `"rec"` (index into it). The player, lock screen and ⚙ credit that chapter's
reader, and the credit changes when read-to-me carries on into a story read by someone else.

## Your own recording (not LibriVox)

Write `tools/<slug>/audio.json` by hand instead of step 1, with the MP3s at public URLs
(for example on files.bookstream.cloud), then run steps 2-4 as usual:

```json
{"reader": "Charles Stack", "readers": ["Charles Stack"], "recording": "A Christmas Carol, read by Charles Stack",
 "source": "Bookstream", "licence": "© 2026 Charles Stack. All rights reserved.", "rights": "all-rights-reserved",
 "page": "", "archive": "",
 "prompt": "Scrooge, Marley, Cratchit, Fezziwig.",
 "sections": [{"n": 1, "title": "Stave 1", "src": "https://files.bookstream.cloud/audio/a-christmas-carol/stave-01.mp3", "duration": 2315}]}
```

`source` is who to credit after the name: the player says "Read by Charles Stack · Bookstream";
leave it out (or `""`) for just "Read by Charles Stack". LibriVox is credited only when the
`page` or `archive` is LibriVox's. `licence` is shown as written in ⚙ > Read to me; `page`, if
given, links the reader's name.
Sections may cover only some chapters; the rest fall back to the device voice.

## A second reader for the same book

`layers/audio.json` is the first reader. List the others in it, and readers pick one in ⚙ > Read to me (kept for that
book):

```json
"voices": [{"id": "chamberlain", "label": "David Chamberlain, in Greek", "lang": "grc", "file": "layers/audio-chamberlain.json"}]
```

Each `file` has the same shape as `audio.json`, with its own `reader`, `licence` and `chapters`. A voice may cover only
some chapters: the first reader reads the rest, and Settings says so. libercheck checks every voice.
