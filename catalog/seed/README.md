# Seed data

- `enrich.json`: cached lookups per Standard Ebooks title, written by
  `tools/bulk/seed_7reads.py fetch` (11 Dec 2026). Sources: Project Gutenberg catalog
  (life dates, illustrated editions), Wikidata (CC0: first publication, story places,
  illustrators, Wikipedia language count), LibriVox API (public domain recordings).
- `extra.csv`: hand-picked titles from outside Standard Ebooks, in the `candidates.csv`
  format plus `hooks`, `source_url`, `note`.

`../se-seed.csv` metadata (titles, abstracts, subjects) comes from
[Standard Ebooks](https://standardebooks.org) (CC0 1.0); thanks to them. Tags come from
the 7reads project. Text and metadata only: no Standard Ebooks covers, CSS or fonts.
