# Covers

`make-covers.mjs` makes every Liber book's cover: `books/<slug>/images/cover.jpg` (1200 x 1800, 2:3) and store copies in `store/site/covers/` (`<slug>.jpg` 600 x 900 for tiles and OPDS, plus `-400`/`-900` and WebP versions). It also sets `cover` and `coverArt` in book.json, puts the cover on the title page (`index.html`), and removes an old `images/cover.svg`.

```
node tools/covers/make-covers.mjs <slug> [<slug> ...]   # new books
node tools/covers/make-covers.mjs --all --force         # remake everything
python3 tools/liber-pack.py books/<slug>                # then repack each changed book
```

Needs Playwright and Python with Pillow (dev only); `opencv-python-headless` too when a new Standard Ebooks title is added (to place SE's crop in the original scan). Art is downloaded once into `catalog/covers-cache/` (gitignored).

## Image quality

- **Art from the original scan.** SE's `images/cover.jpg` is a 1400 x 2100 re-encode, often upscaled from a much smaller scan. For SE titles the tool also fetches `images/cover.source.*`, finds where SE's crop sits in it (`art.py locate`, saved in `catalog/cover-crops.json`) and cuts from the original instead. If SE mirrored the painting, the cover shows it the way the artist painted it.
- **The whole picture shows.** The art is cut for the box above the title band (gallery) or the window (framed), not hidden behind the band. It widens into the scan by up to a quarter, then trims; `"layout": {"focus": [x, y]}` in `catalog/covers.json` picks what to keep. Plain scan borders are trimmed automatically.
- **One render, every size.** Each cover renders once at 3x (1800 x 2700), then `art.py encode` resizes with Lanczos: the book's `images/cover.jpg` (1200 x 1800) and store covers at 400, 600 and 900 px wide, JPEG and WebP. The store serves them with `srcset`, so an iPhone (3x) gets 600 px tiles and a 900 px cover on the book page. `<slug>.jpg` (600 x 900) stays the OPDS image.
- **Still soft:** a few paintings only exist as small scans (P&P, Emma, Frankenstein, Kidnapped, Oliver Twist, A Study in Scarlet, Hound, Phantom, Don Quixote). Bigger museum scans on Wikimedia Commons are the next step.

## Styles: a progressive fallback

| | Style | When |
|---|---|---|
| A | Gallery: the painting with a title band, in one of three layouts that vary across the shelf (a cream band, b band in the painting's own colour, c full-bleed painting with the title over it; set `"layout": {"variant"}` in `catalog/covers.json` to keep a title off a face) | A painting at least 1000 px wide (every Standard Ebooks crop is 1400 x 2100) |
| B | Framed: cream paper, double rule, art in a window | An engraving or illustration (`"kind": "illustration"`), a small scan, or `"style": "framed"` |
| C | Type only: a geometric pattern of the book's own (seeded from its slug: circles, arches, diamonds, stripes or waves) in its colour, title on a light plate | No art we may use (`"art": null`, or no source) |

The ink colour (band rule, author, frame) is taken from the art, so every cover differs.

## Where the art comes from

1. `catalog/covers.json`, when the book has an entry (a chosen painting, the book's own illustration, or `"art": null`).
   `"crop": [x0, y0, x1, y1]` in `art` (parts of the width and height) cuts a caption or an oval mat away first.
2. Standard Ebooks titles: the public-domain painting SE chose for its edition. We use SE's crop (`images/cover.jpg` in the SE source repository, CC0) and credit the painting from SE's colophon. Charlie approved this 11 Dec 2026; we never use SE's title lettering, fonts or layout.
3. Otherwise: type only.

## Rights rules (check every new cover)

- Pictures made before 1929, and in the public domain.
- Every creator died by 1955 (UK/EU life + 70). Example: 80 Days' SE painting is by Hayley Lever (died 1958), so it uses the 1873 de Neuville engraving instead.
- No film or TV stills, no modern edition art.
- Credit in book.json: `"coverArt": { "title", "artist", "year", "source", "licence" }`; `"coverArt": null` for type-only covers. libercheck checks this (`manifest/cover`, `rights/cover-credit`), and the Bookstream build refuses a live book without a cover.

Type: EB Garamond, SIL Open Font License (`fonts/OFL.txt`).
