# libercheck

**Check a Liber book against the spec.** The Liber equivalent of epubcheck: point it at a
book folder or a `.liber` file and it tells you whether the book is valid, what to fix, and how.

```
node tools/libercheck/cli.mjs books/pride-and-prejudice
```

```
PASS  Pride and Prejudice (books/pride-and-prejudice) · 61 chapters, 2182 IDs, 121652 words, 7 layers
PASS  Pride and Prejudice (books/pride-and-prejudice.liber) · 61 chapters, 2182 IDs, 121652 words, 7 layers
```

A broken book gets one line per problem, each with a fix:

```
FAIL (2 errors)  Tiny (books/tiny) · 2 chapters, 6 IDs, 43 words, 2 layers
  FAIL  layers/anchors  layers/notes.json: 1 item points at IDs that don't exist, e.g. c009-p0001.
        fix: Fix the "at" value, or rebuild the layer from phrases (tools/liber-extensions.py does this for extensions).
  FAIL  zip/stale: 1 difference, e.g. ch-001.html differs.
        fix: The folder changed after packing: repack with tools/liber-pack.py <folder>.
```

Needs only [Node.js](https://nodejs.org) 18 or later. No packages, no install, no network.
Licence: MIT. Anyone may use it, including other stores and readers.

## What it checks

Every rule has a level:

- **fail**: the book is not a valid Liber book. GitHub won't merge it and Bookstream won't publish it.
- **warn**: the book works, but should be fixed. `--strict` turns warnings into failures.
- **info**: worth knowing (`--verbose` shows these).

Areas: the package and its names; the `.liber` zip (mimetype first and uncompressed, no
wrapper folder, matches its source folder); the `book.json` manifest; content rules (no
scripts except an optional one from the package, no forms, iframes or remote files, links
resolve); paragraph IDs (every paragraph and quote has one, unique, the `c012-p0045` pattern,
one per poem line, published IDs never vanish); layers (point at real IDs, quoted phrases
are in their paragraph, files exist, every layer says whether AI made it); pictures and
rights (credits, pre-1929, public-domain dates); accessibility basics; and the
Liber-certified rules (no DRM, opens without an account or the network).

The full list is below, and `--rules` prints it.

## Options

| Option | What it does |
|---|---|
| `--all books` | Every book folder (and its `.liber`) and every extension under `books/` |
| `--json` | Machine-readable report (one object per target) |
| `--strict` | Warnings fail too |
| `--verbose` | Show info notes |
| `--ids <file>` | ID lock: fails if a published paragraph ID vanished. The file is written on the first run; commit it. |
| `--ids-dir <dir>` | ID locks as `<dir>/<book>.ids.json` (the repo keeps them in `catalog/ids/`) |
| `--update-ids` | Add new IDs to the lock (never removes one) |
| `--no-liber` | Skip the packed `.liber` beside a folder |
| `--github` | GitHub Actions annotations and a job summary |
| `--rules` | List the rules (`--markdown` for a table) |

Exit code: 0 pass, 1 fail, 2 usage error.

## Where it runs

- **On your computer:** the command above.
- **On every pull request:** `.github/workflows/libercheck.yml` checks every book, `.liber` and extension, with the ID locks in `catalog/ids/`.
- **Before Bookstream publishes:** `store/build.mjs` runs libercheck on every book in the catalog and stops the build if one fails. This is also the technical half of "Liber-certified": a certified store sells only books that pass.
- **In the bulk pipeline:** `tools/bulk/check_book.py` runs libercheck, then compares word counts with the source.
- **In the browser:** [liberfree.org/check](https://liberfree.org/check/). Drop a `.liber` file or a book folder; the same code runs on your own device and nothing is uploaded. The page uses copies of `libercheck.mjs` and `zip.mjs` in `books/check/` (the liberfree.org site root); GitHub fails a pull request if they drift. After changing the core, run `cp tools/libercheck/{libercheck,zip}.mjs books/check/`.

The core (`libercheck.mjs`, `zip.mjs`) has no Node-only code, so the same checks run in a browser.

## Files

| File | What it is |
|---|---|
| `libercheck.mjs` | The rules and the checker. Runs in Node and browsers. |
| `zip.mjs` | A small zip reader for `.liber` files. |
| `node.mjs` | Reads folders and `.liber` files from disk; compares a folder with its `.liber`. |
| `cli.mjs` | The command line. |
| `test/` | Tests: a tiny valid book, then one break per rule. `node --test tools/libercheck/test/*.test.mjs` |

## Human review

libercheck checks what a machine can. Whether the notes are right, the tone fits and a
picture's rights claim is true needs a person, or a careful AI review that a person signs
off. See the [liber-book-review skill](../../skills/liber-book-review/SKILL.md).

## Rules

| Rule | Level | Checks that | Fix |
|---|---|---|---|
| `package/book-json` | fail | book.json exists and is valid JSON | Add a book.json manifest at the top of the folder (see Spec: book.json manifest). |
| `package/index-html` | fail | index.html exists | Add index.html: the title page that opens in any browser, with relative links only. |
| `package/names` | fail | File and folder names are lowercase ASCII (a-z, 0-9, . _ - /) | Rename the file: lowercase, no spaces or accents (my Cover.JPG -&gt; cover.jpg). |
| `package/chapter-names` | warn | Chapter files are numbered with three digits | Name chapters ch-001.html, ch-002.html ... so they sort in reading order. |
| `package/junk` | warn | No system or hidden files | Delete .DS_Store, Thumbs.db, __MACOSX and other hidden files before packing. |
| `package/size` | warn | Package under 150 MB | Shrink images (WebP or JPEG, about 1600 px) and stream long audio from a URL instead of packing it. |
| `zip/readable` | fail | The .liber file is a readable zip | Repack with tools/liber-pack.py. |
| `zip/mimetype` | fail | mimetype is the first entry, stored uncompressed, and says application/vnd.liber+zip | Repack with tools/liber-pack.py, which writes mimetype first and uncompressed. |
| `zip/paths` | fail | No absolute paths, .. or backslashes in the zip | Zip the folder's contents with relative paths (tools/liber-pack.py). |
| `zip/wrapped` | fail | Files sit at the top of the zip, not inside one extra folder | Zip the contents of the book folder, not the folder itself. |
| `zip/stale` | fail | The .liber file matches its source folder | The folder changed after packing: repack with tools/liber-pack.py &lt;folder&gt;. |
| `manifest/required` | fail | book.json has liber, id, title, authors, language, edition, rights, chapters | Add the missing field (see Spec: book.json manifest). |
| `manifest/version` | fail | liber is a supported spec version (0.x) | Set "liber": "0.1". |
| `manifest/id` | warn | id is a permanent URN | Use "urn:liber:&lt;slug&gt;:&lt;edition-line&gt;", e.g. urn:liber:pride-and-prejudice:standard-ebooks. Never change it. |
| `manifest/authors` | fail | authors is a list of {name, role} | Write "authors": [{"name": "Jane Austen", "role": "author"}]. |
| `manifest/language` | fail | language is a BCP 47 tag | Use a tag such as "en", "en-GB" or "fr". |
| `manifest/edition` | warn | edition is the build date, YYYY-MM-DD | Set "edition" to the date of this build, e.g. "2026-12-11". |
| `manifest/rights` | warn | rights is public-domain, all-rights-reserved or a licence name | Use "public-domain", "all-rights-reserved" or an SPDX name such as "CC-BY-4.0". |
| `manifest/chapters` | fail | chapters is a non-empty reading order of existing files, each with a title | List every chapter once, in order, as {"file": "ch-001.html", "title": "Chapter 1"}. |
| `manifest/words` | warn | Chapter word counts are present and roughly right | Rebuild book.json so each chapter's words matches its text (the converter does this). |
| `manifest/files` | fail | Files named in book.json exist (cover, extras, layers) | Add the file or fix the path in book.json. |
| `manifest/layer-ids` | fail | Layer ids in book.json are unique | Give each layer its own id. |
| `manifest/label` | warn | A chapter label, when present, is short text | Use a label such as "Act 2" (plays only, at the publisher's choice). |
| `content/banned` | fail | No forms, iframes, objects or embeds | Remove the element: books must read the same offline and cannot collect data. |
| `content/script` | fail | No inline or remote scripts | Remove the script. Only an optional script file from inside the package is allowed, and the book must read without it. |
| `content/optional-script` | info | Uses an optional script from the package | Fine, as long as the book still reads with scripts off. |
| `content/remote` | fail | No remote resources (fonts, images, styles from another site) | Copy the file into the package and link it relatively. |
| `content/links` | fail | Internal links resolve to a real file and paragraph | Fix the link or the ID it points to. |
| `content/root-links` | warn | Links are relative, not site-absolute (/...) | Use a relative link (images/x.jpg, not /images/x.jpg) so the book works from disk and any host. |
| `content/doctype` | warn | Chapters are HTML5 with &lt;!doctype html&gt; and UTF-8 | Start the file with &lt;!doctype html&gt; and &lt;meta charset="utf-8"&gt;. |
| `content/source-branding` | fail | No source branding in the text (Project Gutenberg, Standard Ebooks) | Remove the source's name from the chapter text; credit the source in book.json "source" instead. |
| `content/chapter-size` | warn | Chapters are a sensible size for phones | Split very long chapters (over 40,000 words) or merge near-empty ones. |
| `ids/missing` | fail | Every paragraph and quote with text has an ID | Give it the next free ID, e.g. c012-p0046. Never renumber existing IDs. |
| `ids/heading` | warn | Headings inside a chapter have IDs | Give the heading an ID (c012-h2, or the next block number) so it can be linked and shared. |
| `ids/duplicate` | fail | IDs are unique across the book | Give the second one a new ID (e.g. add a suffix: c012-p0045b). |
| `ids/pattern` | warn | Paragraph IDs follow c###-p#### (suffix a-z allowed) | Use the pattern c012-p0045; split paragraphs get c012-p0045b. |
| `ids/figure` | fail | Every picture that is content has an ID | A `<figure>` with a picture in a chapter is a block like a paragraph: give it the next paragraph ID. See tools/imagebook/README.md. |
| `ids/poem-lines` | fail | Every poem line (span.line) has its own ID | Give each line an ID inside its stanza's: c012-p0003-l02. |
| `ids/frozen` | fail | Published IDs never vanish | Put the paragraph back under its old ID. IDs are permanent: shared links point at them. |
| `ids/changed` | info | Some paragraphs changed text under the same ID | Fine for typo fixes. If a paragraph was replaced, give the new text a new ID. |
| `layers/json` | fail | Layer files are valid JSON | Fix the JSON syntax. |
| `layers/anchors` | fail | Layer items point at real paragraph IDs | Fix the "at" value, or rebuild the layer from phrases (tools/liber-extensions.py does this for extensions). |
| `layers/quote` | warn | A note's quoted phrase is in its paragraph | Copy the phrase exactly from the paragraph, or move the note to the right paragraph. |
| `layers/ai-label` | fail | Every layer says whether AI made it | Add "ai": true or false to the layer (and to its entry in book.json). AI content is always labelled. |
| `layers/ai-wording` | warn | AI layers say so in words | Say who made it in "by", e.g. "Written by Claude (AI). Not yet reviewed by a person." |
| `layers/ai-mismatch` | warn | book.json and the layer file agree on ai | Make "ai" the same in book.json and the layer file. |
| `layers/licence` | warn | Layers state a licence | Add "licence": "CC-BY-4.0", "CC0-1.0" or "public-domain". |
| `layers/media` | fail | Files a layer names exist in the package | Add the file or fix the path. |
| `layers/outside-package` | info | Some layer files are served by the host, not packed | Fine for streaming; offline readers won't have them. |
| `layers/chapters` | fail | Per-chapter layer entries name real chapters | Use chapter file names from book.json. |
| `layers/audio-credit` | warn | A recording says where it comes from and its licence | A recording not from LibriVox gives "source" (e.g. "Bookstream", or "" for none) and "licence" (e.g. "CC BY 4.0") in its audio layer, so the reader credits it rightly. |
| `rights/picture-credit` | fail | Every picture has a credit | Add "credit" to the item (artist, edition, year, "Public domain") or "by" to the layer. |
| `rights/picture-date` | warn | Pictures are from before 1929 | Only pre-1929 illustrations are allowed. Check the date and remove the picture if it is later. |
| `rights/public-domain` | fail | Public-domain books were published in 1930 or earlier | In 2026 US public domain covers works published by 1930. Fix "published" or "rights". |
| `rights/uncredited-image` | warn | Images in the package are used and credited | Credit the image in a layer or a figure caption, or delete it if unused. |
| `a11y/lang` | warn | Every page declares its language | &lt;html lang="en-GB"&gt;, matching book.json language. |
| `a11y/lang-match` | warn | Page language matches book.json | Make &lt;html lang&gt; and book.json language the same (translations may differ). |
| `a11y/title` | warn | Every page has a &lt;title&gt; | Add &lt;title&gt;Chapter 1 · Book title&lt;/title&gt;. |
| `a11y/alt` | fail | Every image has alt text | Add alt="what the picture shows" (alt="" only for decoration). |
| `a11y/figure-alt` | fail | Pictures that are content describe themselves | A figure with an ID needs alt text that says what it shows and transcribes any words in it. |
| `a11y/figure-caption` | warn | Pictures that are content have a caption | Add a `<figcaption>`. |
| `a11y/viewport` | warn | Pages set a phone viewport and allow zoom | Use &lt;meta name="viewport" content="width=device-width, initial-scale=1"&gt; without user-scalable=no. |
| `a11y/heading` | warn | Each chapter starts with a heading | Begin the chapter with &lt;h1&gt; or &lt;h2&gt;. |
| `certified/no-drm` | fail | No DRM: nothing encrypted, nothing locked to an account | Remove the encryption. Liber books always open anywhere; use ownership marks instead (Spec: Ownership marks). |
| `certified/plain-start` | warn | index.html links to the first chapter | Add a plain link to the first chapter so any browser can start reading without the reader app. |
| `extension/manifest` | fail | extension.json has the required fields and an open licence | See EXTENSIONS.md for the fields. |
| `extension/book` | fail | The extension names a real book and points at its paragraphs | Fix "book"/"bookFolder", then rebuild with tools/liber-extensions.py. |
