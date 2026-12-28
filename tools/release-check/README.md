# Pre-release book tests

Every machine test a book must pass before it is released, in one command:

```
node tools/release-check/check.mjs <slug>…          # these books
node tools/release-check/check.mjs --changed        # books changed since origin/main (commit first)
node tools/release-check/check.mjs --all            # every book: slow, GitHub does this anyway
```

It ends in **PASS** (exit 0), **FAIL** (1) or **INCOMPLETE** (3: nothing failed, but a test could not run on this
computer). Incomplete is not a pass. It changes nothing that git tracks.

| Test | What it checks | On GitHub |
|---|---|---|
| `pictures` | Pictures and audio are here and match `.media.json` | Media to R2 |
| `reader` | Reader files and stylesheet match their source | libercheck |
| `contents` | Contents numbers match the toolbar (warns) | libercheck |
| `locks` | The book has an ID lock | libercheck, this code |
| `libercheck` | The folder and the packed `.liber` pass the Liber spec | libercheck, and the Publish books build |
| `epub` | The EPUB passes EPUBCheck, warnings included | epubcheck, this code |
| `cover` | The book and the store have its cover | The store build |
| `free-list` | The reader's free list matches store prices | Free books list |
| `corrections` | Text put back in December 2026 is still there | Only here |
| `phone` | Pages open and turn on a phone and an e-ink screen | Only here |
| `style` | House style, only for our own writing | sideways-style |

`--only phone,epub` and `--skip phone` choose tests, `--json` prints a report for a script, `--list` describes them.
Needs Node 22, plus Java (`epub`), Playwright (`phone`), Python 3 (`corrections`, `style`), Vale (`style`), and
media.bookstream.cloud for pictures that aren't here yet.

## After the merge

```
node tools/release-check/live.mjs <slug>…
```

ON SALE (exit 0), PROBLEM (1), or WAITING (3): a new book says "Coming soon" until "Publish books" has uploaded its
files and "Store on Cloudflare" has run again (`store/ready.mjs`).

## Not covered here

- Whether the words match the source: `tools/bulk/check_book.py`, at conversion, because it needs the source file.
- Whether enhancements work well: audio in step, maps, pictures beside their passage (`tools/facing-check.mjs`).
- Judgment: notes, tone, rights. See the [liber-book-review skill](../../skills/liber-book-review/SKILL.md).
- Extensions: `python3 tools/liber-extensions.py books`.

## Files

`check.mjs` runs the tests, `live.mjs` looks at the live store, `books.mjs` decides which books a change touches,
`epubcheck.mjs` runs EPUBCheck. The epubcheck and libercheck workflows use the same files. What a book must pass is
decided in [libercheck](../libercheck/README.md); this folder only runs the tests. Its own tests:
`node --test tools/release-check/test/*.test.mjs`
