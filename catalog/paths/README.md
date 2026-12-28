# Reading-path build queues

Every book on a Bookstream reading path (`store/paths.json`) that is not live yet, split into worker
queues so parallel sessions never edit the same state file:

- `a/` Stoicism, Learn to write clearly, Founder's mindset, Birth of the detective
- `b/` The novel grows up, Modernism, Bennett's 18th-century novel, Found America, Bennett's 19th-century shelf
- `c/` Into the wild, How we govern, Fight for freedom, The examined life
- `d/` Rise and fall of Rome, Understand money
- `e/` Travel the world (Sideways, 17 Dec 2026): ranks 1–8 are the path's new books, anniversary titles first
  ("We" for the Lindbergh centennial on 20 May 2027, Earhart for 2 July 2027); ranks 9–12 are the rest of
  the travel shortlist, queued but not on the path. Keep these books UI-neutral (standard layers only):
  Charlie is trying different reader UIs for travel titles.
- `f/` By Water (Sideways, 18 Dec 2026): The Cruise of the Snark, A Thousand Miles in the Rob Roy Canoe,
  Voyage of the Paper Canoe, The Venturesome Voyages of Captain Voss. The path's other books are live
  (Sailing Alone Around the World) or queued in `e/` (The Mutiny of the Bounty, Canyons of the Colorado).
  Voss is not on Gutenberg: build from archive.org OCR, clean against the scan, and leave out Weston
  Martyr's 1926 introduction (Martyr d. 1966). Same UI-neutral rule as `e/`.
- `g/` Public Domain Day 2027 (Sideways, 22 Dec 2026; Charlie yes): the 1931 class. The Waves and Shadows on the Rock
  (WORLD), The Good Earth, The Glass Key and Sanctuary (US-ONLY, authors died after 1956). All held until 1 Jan 2027:
  sources (Standard Ebooks, Gutenberg) appear that day. One release a day from 2 Jan, worldwide titles first.
- `h/` Alexandre Dumas (Sideways, 25 Dec 2026; Charlie: "Publish all the Dumas books next"): every Dumas père work with a
  clean public-domain English text, except The Three Musketeers (already live). The Vicomte de Bragelonne ships as three
  books that don't overlap, split where Standard Ebooks splits its edition into parts. Dumas fils is not included.
- `i/` Nonfiction classics (Sideways, 26 Dec 2026; Charlie: "Do some non-fiction classics"): philosophy, science,
  politics, memoir, and essays, best known first, released in small batches at $0.99.
- `egypt/` Into Egypt (Sideways, 28 Dec 2026; Charlie yes): Belzoni's *Narrative* (1820), Edwards's *A Thousand Miles up the
  Nile* (1877), and Carter and Mace's *The Tomb of Tut-ankh-Amen*, vol. 1 (1923), all WORLD. `prepare.py` and `text/` hold the
  texts made from library scans; `after.py` puts back tables and slips after a conversion.

Same tools as the production queue (`tools/queue/README.md`), pointed at a worker's folder:

```
LIBERQ_DIR=catalog/paths/a python3 tools/queue/liberq.py next 4 PA1
LIBERQ_DIR=catalog/paths/a python3 tools/queue/liberq.py prep <slugs>      # Standard Ebooks rows
```

`plays` (27 Dec 2026): *King Lear*, the one title missing from Bookstream's list of most important books.

`homer` (27 Dec 2026; Charlie yes): a second *Odyssey*, in Samuel Butler's prose, to match the LibriVox reading by Peter Dann.

`american` (26 Dec 2026): American fiction and poetry, and children's classics, new to the catalog.

Rows with a `pg` number and no `se_repo` come from Project Gutenberg: write
`catalog/gutenberg/<slug>.json` and run `tools/bulk/pg_convert.py` instead of `prep`, then
`liberq.py set <slug> building`. `published` is the hand-checked year of the edition used (wins over
the seed). Rights per row: US-ONLY rows ship flagged (UK/EU risk), as the project allows.

Path rules (Charlie, 13 Dec 2026): publication order, one title per author. Exception (Charlie, 17 Dec 2026): Travel the world opens with Lewis and Clark. Applied 13 Dec: Stoicism
(Discourses out, Montaigne in), Modernism (Swann's Way, Ulysses, A Farewell to Arms in; Portrait and
To the Lighthouse out), Bennett's 19th-century shelf (Ivanhoe out, De Quincey in; the guide stays first).
