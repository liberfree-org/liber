# Covers

`make-covers.mjs` makes every Liber book's cover: `books/<slug>/images/cover.jpg` (1200 x 1800, 2:3) and a 600 x 900 copy in `store/site/covers/<slug>.jpg` for Bookstream tiles and OPDS thumbnails. It also sets `cover` and `coverArt` in book.json, puts the cover on the title page (`index.html`), and removes an old `images/cover.svg`.

```
node tools/covers/make-covers.mjs <slug> [<slug> ...]   # new books
node tools/covers/make-covers.mjs --all --force         # remake everything
python3 tools/liber-pack.py books/<slug>                # then repack each changed book
```

Needs Playwright (dev only). Art is downloaded once into `catalog/covers-cache/` (gitignored).

## Styles: a progressive fallback

| | Style | When |
|---|---|---|
| A | Gallery: full-bleed painting, cream title band | A painting at least 1000 px wide (every Standard Ebooks crop is 1400 x 2100) |
| B | Framed: cream paper, double rule, art in a window | An engraving or illustration (`"kind": "illustration"`), a small scan, or `"style": "framed"` |
| C | Type only: colour field and title | No art we may use (`"art": null`, or no source) |

The ink colour (band rule, author, frame) is taken from the art, so every cover differs.

## Where the art comes from

1. `catalog/covers.json`, when the book has an entry (a chosen painting, the book's own illustration, or `"art": null`).
2. Standard Ebooks titles: the public-domain painting SE chose for its edition. We use SE's crop (`images/cover.jpg` in the SE source repository, CC0) and credit the painting from SE's colophon. Charlie approved this 11 Dec 2026; we never use SE's title lettering, fonts or layout.
3. Otherwise: type only.

## Rights rules (check every new cover)

- Pictures made before 1929, and in the public domain.
- Every creator died by 1955 (UK/EU life + 70). Example: 80 Days' SE painting is by Hayley Lever (died 1958), so it uses the 1873 de Neuville engraving instead.
- No film or TV stills, no modern edition art.
- Credit in book.json: `"coverArt": { "title", "artist", "year", "source", "licence" }`; `"coverArt": null` for type-only covers. libercheck checks this (`manifest/cover`, `rights/cover-credit`), and the Bookstream build refuses a live book without a cover.

Type: EB Garamond, SIL Open Font License (`fonts/OFL.txt`).
