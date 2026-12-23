# Queue runbook: run a batch without help

For a fresh session that has never run the production queue. Distilled from runs 1–25 in
`catalog/queue/LOG.md` (12 Dec 2026) and the tools as they stand. The tools' own docs are the
reference: [README.md](README.md) (the commands), [WRITER.md](WRITER.md) (the layer brief),
[../audio/README.md](../audio/README.md), [../bulk/README.md](../bulk/README.md). This page is the order,
the numbers and the judgment calls that are only written down in the log.

## 0. Before you start

- Work from the repo root on a fresh branch off `main` (`queue-run-<N>`). One run = one branch = one PR.
- Run number: the last `## Run N` in `LOG.md`, or the last "Run N" PR title on GitHub, plus one
  (the log stops at run 25; runs 26+ are logged in PR bodies). Check both before claiming.
- Two sessions at once: give each its own state folder with `LIBERQ_DIR` (the reading-path workers use
  `catalog/paths/a`–`d`; see `catalog/paths/README.md`). Never let two branches edit the same `state.json`.
- Tools you need: Python 3 (+ `beautifulsoup4` for Gutenberg books), Node 18+, Playwright for the smoke
  test, Java + `/tmp/epubcheck/epubcheck.jar` if you want EPUBCheck locally (CI runs it anyway).
- Pace: start at **4–5 books a run** (Charlie lowered it from 10 to 4/hour at run 12, raised to 5 at
  run 18). The writing is the expensive part (100–200k tokens a book). If you hit the plan limit,
  stop and resume later (run 8 paused 2 h); state.json keeps your place.

## 1. Claim

```
python3 tools/queue/liberq.py status                 # counts + parked list: read it first
python3 tools/queue/liberq.py next 5 <run>           # marks 5 queued titles "building", prints slugs
```

`next` takes the queue in rank order (audio match, then pictures, then map, then fame). Charlie can
reorder by asking (run 24: "reading-path first books first"); then claim by hand with
`liberq.py set <slug> building`.

Skip on sight (already handled in state, but check if you claim by hand): anything Holmes (own thread),
anything already in `books/`, and any book whose **author, translator or illustrator died in 1956**
(held until 1 Jan 2027, e.g. Milne).

## 2. Prep (convert, word check, find the recording)

**Standard Ebooks rows** (have `se_repo`):

```
python3 tools/queue/liberq.py prep <slugs>
```

Fetches the SE EPUB, converts with `se_convert.py`, copies reader + style, runs the word check, and for
audio rows finds the LibriVox recording (`tools/<slug>/audio.json`). Any failure parks that book and
the rest go on. Since run 24 it finds the seed row by `se_repo`, so a slug that differs from SE's
(e.g. `dialogues` to match `store/paths.json`) works.

**Gutenberg rows** (a `pg` number, no `se_repo`): write `catalog/gutenberg/<slug>.json` (options in the
docstring of `tools/bulk/pg_convert.py`: `start`, `start_tag`, `stop`, `chapters`, `chapter_labels`,
`footnote_refs`, `fixes`, `smart_quotes`…), then

```
curl -sL https://www.gutenberg.org/cache/epub/<n>/pg<n>-images.html -o /tmp/pg<n>.html
python3 tools/bulk/pg_convert.py /tmp/pg<n>.html books/<slug> catalog/gutenberg/<slug>.json
cp books/read/liber.js books/<slug>/
cat books/pride-and-prejudice/style.css tools/bulk/shapes.css > books/<slug>/style.css
python3 tools/queue/liberq.py set <slug> building
```

The run fails if the word "Gutenberg" survives in the chapters; the About page credits it plainly
(run 24: Acres of Diamonds, Literary Taste).

### Word check numbers

| Book | Allowed loss | Allowed gain |
|---|---|---|
| Any | 1% | 3% (headings, datelines, note numbers count in the book but not the source) |
| Poetry, plays, or under 40,000 words | 1% | 6% |

A failure parks the book (run 8: Tristram Shandy, `ch-117` gain). Do not loosen the threshold to pass
one book; park it with the reason.

### Standard Ebooks 404s

SE's download page sometimes returns 404 (or no EPUB) for a title. It happened to The Documents in the
Case (run 3), Romance (5), Running a Thousand Miles for Freedom (8), The Federalist Papers (10) and
Lyrical Ballads (22). What to do:

1. `prep` parks it with `prep: ... no EPUB from Standard Ebooks`. Leave it parked; finish the run.
2. Retry it in a later run (`liberq.py set <slug> queued`, then claim it again). Several came good later
   (The Federalist Papers went live with the reading paths).
3. If it keeps failing and the book matters, convert the Gutenberg text with `pg_convert.py` instead.

## 3. Audio (start early, it runs in the background)

1. List the run's audio slugs in `tools/audio/queue.json` (replace the old list), commit, push the branch.
2. GitHub: **Actions > Audio transcribe (queue) > Run workflow** on your branch. Free, about 30x real
   time, 20 jobs at once. Note the run ID for the PR body.
3. Do the layers (step 5) while it runs. Read-to-me can ship in this PR or a follow-up PR (most runs
   shipped the previous run's audio in the next run's PR). Both are fine; say which in the PR.
4. When the `words-all` artifact is ready: download it, then
   `python3 tools/audio/align.py <slug> <words-all>/<slug>` and read `tools/<slug>/audio-report.txt`.

### Audio thresholds (what the runs actually did)

| Matched (whole book) | Do |
|---|---|
| 85% or more | Install (`python3 tools/audio/install.py <slug>`). Most books land at 90–97%. |
| 60–85% | Read the report. Install if the shortfall is a skipped preface or a few chapters (Saint Joan: preface only; runs 19–21 installed down to 61%). |
| Under 60%, or most chapters missing | Skip: rename `tools/<slug>/audio.json` to `audio.skipped.json` and say why in the log. |

Dialect books are the exception: speech recognition writes standard spelling, so the match falls
(The Conjure Woman, run 89: 33%) though the edition is the same. Install if every recorded
paragraph gets a time and the words-per-second rate per paragraph stays steady (about 2–3.5).

Under about 85% usually means a different translation or edition (Pinocchio: 27%, LibriVox reads
another translation). Also skip when the recording covers a small part of the book (Don Juan: 1 of
42 chapters). "No LibriVox solo recording found" is fine: the book ships without read-to-me and the
device voice reads it. Only use a **solo** reading of the **same translation**.

## 4. Pictures

Only for rows with `pictures = 1`, and only after the rights check below.

- Download the illustrated PG edition (`pg<n>-h.zip`), index it with `tools/pg-illustrations.py`, and hand
  the folder to the writer (WRITER.md step 5).
- No pictures in PG's text: `tools/bulk/ia_plates.py` cuts them from an Internet Archive scan (run 17:
  50 Tenniel plates for Through the Looking-Glass from `throughlookinggl00carruoft`). Look at every crop.
- Picture rule: **illustrator died by 1955 and pictures first published before 1929.** Leave pictures out,
  and say so in `store.json` `"pictures": "none: ..."`, when:
  - the illustrator is not named (Catriona, run 4) or a death year can't be confirmed (Prince and the
    Pauper, run 18);
  - the illustrator died too late (Riders of the Purple Sage: Duer d. 1964; Winnie-the-Pooh: Shepard);
  - they are racial caricatures (Doctor Dolittle, runs 3 and 5: 3 Lofting pictures each). Say so in the notes.
- Check the PG title page for who drew them; don't trust the catalogue (Cranford, run 1: C. E. Brock,
  not Hugh Thomson).

## 5. Layers (one writer per book)

Follow [WRITER.md](WRITER.md) exactly, one writer session per book (Claude Sonnet, labelled AI). Target
counts the runs hit:

| Layer | Range | Typical |
|---|---|---|
| notes | 30–60 | 45–60 |
| people | 8–30 | 15–25 |
| timeline | 10–30 | 20–28 (skip for poetry or no story) |
| places (map) | at least 5 real places | about 1 book in 2 |
| plates | as many as the edition has, by the credited illustrator | |

**Map rule:** only when the story moves among **five or more real places** a map makes clearer.
Skip for invented worlds (Worm Ouroboros, Barsoom), one house or one town, lectures, dreams, and vague
countryside; write `"map": "skipped: why"`. A "places discussed" map is fine for non-fiction (Wealth
of Nations, Paradise Lost "places named"). Invented-but-real-based places (Hardy's Wessex) get the real
towns.

**Facing pictures (Charlie, 22 Dec 2026: the standard for every illustrated book):** pictures show on the
page facing the passage they belong to.
1. `"layout": "facing"` in books/<slug>/book.json. `tools/liber-book-config.py` sets it for any book with a
   pictures layer; set it by hand in a book that skips that script.
2. Place each picture at the paragraph it shows, not at the start of its chapter. Chapter-heading art goes
   at the heading.
3. Check it: `python3 -m http.server -d books 8765 &`, then
   `node tools/facing-check.mjs http://localhost:8765 <slugs>`. It turns every page and fails if a
   page with a picture of its own faces another one. Where several share a page, one shows there and the others wait
   for the next pages without a picture; look at each one it lists as late.

**Translations:** a book with a `translation` layer also gets it as a tab on the facing page, passage beside passage,
with any picture for that page above it. Add `"first": true` to the layer in book.json to open the facing page on it,
for a book whose own words need it (Chaucer). Without it, the book opens on its pictures or map.

**A map drawn for the book:** with both `period` and `today` in layers/places.json, one row of buttons holds them all.
`"first": true` in `period` opens the map on the old map. Give `period` an `id` of its own: the reader's pick is kept under it.

Facing pages need a landscape screen 720px or wider. Phones and upright tablets keep one page: the Pictures
tab gets a dot when the page has a picture. Books made before this rule: `node tools/facing-check.mjs --list`.

**Travel books (Charlie, 19 Dec 2026: the standard for every travel book):** any journey book (travel,
exploration, voyage, expedition; everything on the "Travel the world" and "By Water" paths) always gets:
1. a places map with the route drawn leg by leg (`routes` in tools/<slug>/places.json; a `"world": true`
   view when the route crosses oceans);
2. the Then | Today | Satellite switch: add `"today": "world"` to tools/<slug>/places.json (OpenStreetMap
   map, EOX Sentinel-2 cloudless satellite, both worldwide). Use `"today": "us"` (USGS National Map)
   only when the whole route is inside the United States. Presets live in tools/travel/today-basemaps.json;
   liber-layers copies them into layers/places.json and credits them on places.html;
3. facing pages: `"layout": "facing"` in books/<slug>/book.json (text on one page, Pictures and Map on the
   other, on screens 720px and wider).
Day-by-day journals (Lewis and Clark) keep their journey/route.json format instead; "sites to visit today"
and campgrounds are extras, only on request.

**Sensitive text:** notes give brief factual context on racist or period passages (Doctor Dolittle,
Tarzan); they don't rewrite or censor the text.

Check each book until clean: `python3 tools/liber-layers.py books/<slug> tools/<slug>`. Fix the phrase,
never the book.

## 6. Finish (all the gates)

```
python3 tools/queue/liberq.py finish <slugs>
```

Does layers, map files, About, cover, ID lock, pack, libercheck, EPUB (+ EPUBCheck if the jar is there),
then the store entry, then audio install if aligned. Status becomes `ready`, or `parked` with the reason.
The store entry is written **only after every gate passes**: in run 5 a store entry for a parked book
broke the Bookstream build for 40 minutes (PRs 80/81). Never add a `store/catalog.json` entry by hand
for a book that isn't READY.

Then the phone and e-ink smoke test:

```
python3 -m http.server -d books 8765 &
node tools/bulk/smoke.mjs http://localhost:8765 <slugs> --sample 8
```

Gates, all must pass: word check, libercheck with the ID lock, EPUBCheck, smoke. One book failing
parks that book; the rest of the run ships.

## 7. Rights and parking rules

| Case | Rule |
|---|---|
| Author, translator and illustrator died by 1955, published by 1930 | WORLD: ship. |
| Published by 1930, a creator died after 1955 | US-ONLY: ship flagged (Charlie, 11 Dec). Store page, catalog and About say so. |
| Published after 1930, US public domain by non-renewal | Ship flagged US-ONLY (Charlie 12 Dec, "flag and add"). `prep` adds `rightsRegion: "US"` + a `rightsNote` naming non-renewal; libercheck fails without both. |
| A creator died in 1956 | Held until 1 Jan 2027. |
| A date missing | Held: fill it in, rerun `rights_gate.py`. |
| Title offensive on the storefront | Park and ask Charlie with options (run 3: Narcissus; he chose Conrad's US title The Children of the Sea, run 17). |
| Any doubt about rights | Park, write the reason, ask (Devorah for legal questions). Never guess. |

`liberq.py set <slug> parked "<reason>"` parks by hand; the reason is what the next session reads.
Unpark with `set <slug> queued`. Everything parked shows in `liberq.py status`.

## 8. Commit, PR, merge

Pictures and covers live in Cloudflare R2, not git (since PR 109). Commit like this:

```
git add -A                                   # pictures are ignored by .gitignore
node tools/media.mjs stage --all             # adds this run's new pictures on purpose
git commit -m "Run <N>: <titles>" && git push
# open the PR; wait for the "Media to R2" check: it uploads the pictures, then fails on purpose
node tools/media.mjs drop --all              # pictures out of git, manifests in
git commit -m "Pictures to R2" && git push   # now every check goes green
```

PR title `Run <N>: <titles>`. Body: one line per book (author, year, WORLD/US-ONLY, counts, map or why
not, pictures or why not), what was parked and why, the audio Actions run ID, and "AI layers labelled;
libercheck, EPUBCheck, smoke pass." See PR 168 for the shape.

Merge: books that pass every gate squash-merge on green (Charlie, 11 Dec 2026). **A scheduled or
unattended run never merges or deploys**: it opens the PR and stops. `.liber` files are built at deploy
(PR 95); don't commit them.

## 9. Log and close the run

```
python3 tools/queue/liberq.py log <run> "<one paragraph>"
```

One paragraph a person can skim: N shipped (titles, map / US-only tags), what was parked and why,
audio installed with match percentages, and what merged since the last run. Then mark shipped books
live after the merge (`liberq.py set <slug> live`) and verify a couple on bookstream.global.

## Quick reference: past calls you would otherwise ask about

- Pinocchio audio: other translation, skipped. Don Juan audio: 1/42 chapters, skipped.
- Through the Looking-Glass: PG 12 has no pictures; plates came from archive.org.
- Plato's Dialogues uses slug `dialogues` (Jowett 1892) to match `paths.json`.
- Red Harvest published year is 1929, not 1923 (fixed run 11). Hand-checked `published` in queue.csv wins over the seed.
- Love Among the Chickens, The Moon and Sixpence, The Skylark of Space, Parnassus on Wheels: US-only, flagged.
- Reading paths (Charlie, 13 Dec): publication order, one title per author.
