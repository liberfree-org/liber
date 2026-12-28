# Contributing to Liber

Welcome. Liber is meant to belong to many people, and contributions are welcome from day one: readers, writers, designers, developers, librarians and teachers.

## Ways to help

- **Try things and tell us.** Open an issue with an idea, a question or something that broke.
- **Shape the spec.** Comment on spec issues and pull requests. Plain-language feedback counts.
- **Improve the reader.** Follow [Change the reader](#change-the-reader), then pick an issue labelled `good first issue` or `help wanted`.
- **Make an extension.** Notes, a glossary or a translation for any Liber book, that every reader can add in one tap. See [EXTENSIONS.md](EXTENSIONS.md).
- **Free a book.** Help convert, proof and annotate public-domain books.
- **Spread the word.** Point people to [liberfree.org](https://liberfree.org).

## How to contribute

1. Open an issue first for anything larger than a small fix, so we can agree on the approach.
2. Fork the repo, make your change on a branch, and open a pull request.
3. Keep pull requests small and focused. Explain what changed and why.
4. If your change needs the pictures, fetch them first (see [Getting the pictures](#getting-the-pictures)).
5. If you changed a book or an extension, run **libercheck** before you push: `node tools/libercheck/cli.mjs --all books --ids-dir catalog/ids`. GitHub runs the same check on every pull request; a book that fails can't merge. See [tools/libercheck](tools/libercheck/README.md). To run every pre-release test on one book: `node tools/release-check/check.mjs <slug>` ([what it covers](tools/release-check/README.md)).
6. New or heavily changed books also get a human-judgment review (sample reading, notes, rights, phone test). The checklist is the [liber-book-review skill](skills/liber-book-review/SKILL.md); you can run it with your own Claude or follow it by hand.

## Getting the pictures

Git holds the text and code only, so a clone stays small. Pictures, covers, map tiles, narration audio and the raw plates and scans in `tools/` live in Cloudflare R2 (bucket `liber-media`, public at `media.bookstream.cloud`), stored by fingerprint. Each folder keeps a small `.media.json` that lists its files.

- **Everything a book shows:** `node tools/media.mjs pull --all` (no account needed, about 1 GB). One book: `node tools/media.mjs pull books/<slug>`.
- **Raw plates and scans** (only if you rebuild a picture layer): `node tools/media.mjs pull tools/<slug>`, or all of them with `node tools/media.mjs pull --sources`.
- **Check what you have:** `node tools/media.mjs verify books/<slug>`.
- **Adding pictures in a pull request:** put the files in place, run `node tools/media.mjs stage <folder>` and push. The "Media to R2" check uploads them, then fails on purpose until they're out of git: run `node tools/media.mjs drop <folder>`, commit the updated `.media.json` and push again. Forks don't get the upload key, so a maintainer brings in pictures from forks.
- `.gitignore` keeps media files out of ordinary commits. Never use Git LFS here.

## Make a change

You need [Node](https://nodejs.org) 22 or later. Only the browser tests need anything installed:

```
npm install --no-save --no-package-lock playwright && npx playwright install chromium
```

A full clone is large. This one skips old versions of files until you need them: `git clone --filter=blob:none https://github.com/liberfree-org/liber`

### Change the reader

1. **Edit** the numbered files in `reader/src/`, its styles in `reader/src/styles/`, or the code it shares with the components in `reader/shared/`. Never edit `books/read/liber.js`: it is built, and your change would be lost.
2. **Build** it: `node tools/reader/build.mjs`
3. **Add it to the books** on your computer: `node tools/reader-sync.mjs`. Git ignores these copies, and publishing makes its own.
4. **Look at it:** `python3 -m http.server 8000 -d books` (any web server will do), then open a book, for example http://localhost:8000/the-life-of-lazarillo-de-tormes/. Pictures are missing until you run `node tools/media.mjs pull books/<book>`.
5. **Test it:** `node tools/reader/reader-tests.mjs`, `node tools/reader/settings-check.mjs` and `node tools/reader/components-test.mjs`
6. **Raise the number** in `SHELL` in `books/read/sw.js` by one, so books saved offline get the new reader.

Commit what `git status` shows: your source files, the built files and `sw.js`, usually fewer than ten. [reader/README.md](reader/README.md) says what each folder holds.

### Change a liberfree.org page

1. **Edit** the page in `books/`, for example `books/authors/index.html`. Shared styles are in `books/site/site.css`.
2. **Header, footer, icons and share preview** come from `tools/site/build.mjs`. Change them there, not in the page.
3. **Build and test:** `node tools/site/build.mjs`, then `node tools/site/site-test.mjs`

### Change a book

Edit the folder in `books/` and keep every paragraph ID as it is, because readers' links and notes point to them. Then run libercheck, as in step 4 above.

## Licences of your contribution

By contributing, you agree that:

- code and tools you contribute are licensed under the [MIT License](LICENSE), and
- writing, spec text and other content you contribute are licensed under [CC BY 4.0](LICENSE-CC-BY-4.0).

## Copyright rules for book material

We only use material we are free to use:

- **Yes:** Project Gutenberg texts, illustrations published before 1929, LibriVox recordings, OpenStreetMap data, and your own original writing. From Standard Ebooks, text and metadata only.
- **No:** notes or introductions from modern editions, film or TV adaptations and stills, illustrations from 1929 or later, and fonts without an open licence.
- **Not sure?** Ask in an issue before adding it.

AI-generated content is welcome in layers, but it must be labelled as AI-generated.

## Be kind

Be respectful and constructive. Assume good intent, welcome newcomers, and keep criticism about the work, not the person. Everyone here follows our [Code of Conduct](CODE_OF_CONDUCT.md).
