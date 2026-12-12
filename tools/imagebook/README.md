# Image-first books

For books whose pictures *are* the content: penmanship copybooks, drawing and lettering manuals,
botanical and anatomical plates, atlases, sheet music. Proven on C. E. Doner's *Lessons in Penmanship*
(1907): 83 handwriting plates and 5 photographs, 90 lessons of text.

## The rule: a picture is a block, like a paragraph

```html
<div class="keep"><h2 id="c005-h01">Lesson 9</h2><figure class="plate lineart" id="c005-p0001">
  <img src="images/lesson-09.webp" width="2400" height="637"
       alt="Five ruled rows of the first small letters: single a's spaced out; …">
  <figcaption>Copies 1 to 5: a, aaaaa, o, ooooo, oaoaoa.</figcaption></figure></div>
<p id="c005-p0002">The purpose of the preceding lessons …</p>
```

- The figure takes the **next paragraph ID** (`c005-p0001`), so a shared link, a layer note, the ID lock,
  read-aloud and the reader's place all treat a plate exactly like a paragraph. No new ID scheme.
- **Alt text** says what the picture shows and transcribes any words in it (screen readers, search, e-ink
  zoom-free reading). **Caption** is short and shows under the picture and on share cards.
- `width`/`height` give the box its shape before the picture loads, so pages never reflow.
- The ID lock records a figure by its image file: a better caption is a fix; a different picture is a new block.

libercheck enforces it: `ids/figure` (a figure with a picture in a chapter has an ID), `a11y/figure-alt`
(non-empty alt), `a11y/figure-caption` (warn).

## Reader (liber.js)

- Pages: a plate never splits and always fits one page (`max-height` from the page height); a lesson heading
  stays with its plate (`.keep`).
- Tap the middle of a plate: full size, ‹ › through the chapter's plates; tap the picture to zoom into the
  strokes, drag to look around. The side thirds still turn pages.
- Share: the share sheet steps through paragraphs *and* pictures; a picture gets a picture card, a link to
  `ch-005.html#c005-p0001`, and Save picture. Someone opening the link lands on the plate ("a picture from …").
- Dark: line art is inverted (light ink on dark paper); photographs only dim. E-ink: grey-scale WebP, no motion.

## Pipeline

```
python3 tools/imagebook/scan.py fetch <archive.org-id> <work>              # page images + hOCR
python3 tools/imagebook/scan.py crop  <work> catalog/imagebook/<slug>.json  # every figure -> <work>/figures/
python3 tools/imagebook/scan.py ocr   <work> catalog/imagebook/<slug>.json  # re-OCR the text, for proofreading
python3 tools/imagebook/build.py catalog/imagebook/<slug>.json <work> books/<slug>
cp books/pride-and-prejudice/liber.js books/<slug>/
cat books/pride-and-prejudice/style.css tools/bulk/shapes.css tools/imagebook/figures.css > books/<slug>/style.css
node tools/covers/make-covers.mjs <slug>          # a plate in the framed cover (catalog/covers.json)
python3 tools/liber-pack.py books/<slug>
node tools/libercheck/cli.mjs books/<slug> --ids catalog/ids/<slug>.ids.json
node tools/epub/cli.mjs books/<slug>              # plates inline, alt and IDs kept; EPUBCheck clean
```

The config (`catalog/imagebook/<slug>.json`) is the proofread source: chapters of items `{"h"}`, `{"p"}`,
`{"note"}` (an editor's note, labelled) and `{"figure": {name, page, caption, alt, box?, photo?}}`. A figure
without `box` is cut automatically: the ink above the page's caption line (`captionLine`, e.g. `^Lesson \d`).
Plates are whitened grey-scale WebP 2400 px wide (about 100 KB each); photographs keep their greys.

Captions and alt text for *Lessons in Penmanship* were written by Claude (AI) from the scans and are
labelled so in book.json (`descriptions`), on the title page and in the EPUB colophon.

## Lessons in Penmanship: notes

- Source: [Internet Archive scan](https://archive.org/details/lessons-in-penmanship) (Penpoints Archive,
  Public Domain Mark). Rights: WORLD (US 1907; Doner born 1875, died 1955 per the archive record, 1954 per one
  genealogy listing; life+70 has run either way).
- The scan lacks lessons 6–7, 10–11, 32–33 and 68–69 (four leaves); no other copy found online. Editor's
  notes mark each gap. If a complete copy turns up, add the plates under new IDs; nothing else moves.
- Chapter groupings are this edition's; the lessons and their numbers are Doner's.
