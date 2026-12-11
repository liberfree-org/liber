# Bookstream store (rudimentary)

The first store for Liber books, run by Bookstream (the for-profit store and publisher). It lives in this repo
for now so the store build can read the open book sources in `../books`; it can move to its own repo later.

- `catalog.json`: the books on sale, with price in cents (0 = free) and a `stripePriceId` slot for checkout.
- `build.mjs`: builds `dist/` (shelf page, a page per book, the streamed books, `.liber` files, map tiles,
  and the extensions data). Node only, no packages: `node build.mjs`.
- `vercel.json`: settings for the Vercel project `bookstream` (root directory `store`).
- `upcoming.json`: planned titles (from `catalog/top100.csv`), shown as "coming soon" on previews only. `paths.json`: reading paths with a goal each (15, from 7reads). `descriptions.json`: long descriptions for titles without a blurb (Standard Ebooks CC0, credited; or written for 7reads). `notes.json`: "Why it matters" notes from 7reads Book of the Day, labelled AI-assisted. Set `SHOW_SOON=1` or `0` to override.

Books keep the same paths they had on liberfree.org (`/pride-and-prejudice/ch-001.html#c001-p0001`),
so liberfree.org can redirect every old link to the same line here.

Any store may sell Liber books; this one gets no special treatment from the format, the reader or liberfree.org.

Data is kept feed-ready: each book has a stable slug, title, author, year, language, genres and features, which map onto
OPDS 2.0 publication metadata (title, author, published, language, subject) when the store publishes a public catalog feed.

Before publishing, `build.mjs` runs [libercheck](../tools/libercheck/README.md) on every catalog book and its `.liber`, with the ID locks in `catalog/ids/`. A failing book stops the build: Bookstream never publishes a book that fails the Liber spec.
