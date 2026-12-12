# Production queue

Every Standard Ebooks title with a solo LibriVox reading, made into an enhanced Liber book:
text, AI notes / who’s who / timeline, a story map where the story travels, pictures from
illustrated Project Gutenberg editions (illustrator died by 1955, pictures before 1929), synced
read-to-me, and a cover. Books lacking a feature still ship with what they have.

- `catalog/queue/queue.csv`: the ranked list (audio match first, then pictures, then map, then fame).
- `catalog/queue/state.json`: one entry per title: `queued`, `building`, `ready`, `live`, `parked`
  (with `reason`), `held` (author or translator died 1956: wait for 1 Jan 2027), `skip` (live already,
  batch 4, or Holmes, which has its own thread).
- `catalog/queue/LOG.md`: one block per run, for a person to skim.

## One run (about ten books)

```
python3 tools/queue/liberq.py next 10 <run>          # claim the next ten
python3 tools/queue/liberq.py prep <slugs>           # SE EPUB -> book, word check, LibriVox recording
# audio: list the slugs in tools/audio/queue.json, push, run "Audio transcribe (queue)" on the branch
# pictures: download pg<n>-h.zip for books with pictures, index with tools/pg-illustrations.py
# layers: one writer per book follows tools/queue/WRITER.md (Claude Sonnet, labelled AI)
python3 tools/audio/align.py <slug> <words-all>/<slug>   # when the transcription artifact is ready
python3 tools/queue/liberq.py finish <slugs>         # layers, map files, About, store entry, audio,
                                                     # cover, ID lock, pack, libercheck, EPUBCheck
node tools/bulk/smoke.mjs http://localhost:8765 <slug> --sample 8   # phone + e-ink (serve books/)
```

Gates: the word check (losses over 1% fail; gains from headings allowed to 3%, 6% for poetry and
short books), libercheck with the ID lock, EPUBCheck (`/tmp/epubcheck/epubcheck.jar` if present;
CI runs it anyway), and the phone/e-ink smoke test. A failure parks the book with its reason; the
rest of the run goes on. Books that pass every gate merge on their own (Charlie, 11 Dec 2026).

Cost: the writing is the expensive part (about 100–200k tokens a book). Audio transcription runs
free on GitHub Actions; pictures, conversion and checks cost nothing.
