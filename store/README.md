# Bookstream store (rudimentary)

The first store for Liber books, run by Bookstream (the for-profit store and publisher). It lives in this repo
for now so the store build can read the open book sources in `../books`; it can move to its own repo later.

- `catalog.json`: the books on sale, with price in cents (0 = free), `checkoutUrl` (Stripe Payment Link) and `preview`
  (the chapters anyone can read). Since 20 Dec 2026 every book is 99 ($0.99) except The Book, Re-bound (free). Books by other authors have their own section below.
  All $0.99 books share one Payment Link (`https://buy.stripe.com/8x214oclkaYO5nH3D5ebu05`, "Bookstream ebook"):
  `/api/checkout` adds `client_reference_id=<slug>`, and the `bookstream-purchases` webhook reads it (Supabase
  `bookstream_config.shared_payment_link`). Each priced book also needs a `paid_books` row (price_cents 99).
  A new book: `"price": 99`, that `checkoutUrl`, a `preview` list (first chapters, about 10% of the words, at most 5, never the whole book),
  plus a `paid_books` row.
  When a book becomes free or stops being free, run `node ../tools/site/free-books.mjs`: it updates the free list in the Liber reader (`books/read/catalog.json`), and GitHub fails the pull request if you forget.
- `build.mjs`: builds `dist/` (shelf page, a page per book, the streamed books, `.liber` files, map tiles,
  and the extensions data). Node only, no packages: `node build.mjs`.
- `vercel.json`: settings for the Vercel project `bookstream` (root directory `store`).
  Book files are rewritten to R2 (`files.bookstream.cloud`). Vercel must not cache those rewrites (`x-vercel-enable-rewrite-caching: 0`): its cache ignores the Range header (map tiles, audio) and serves R2's zstd copy to browsers without zstd (iOS Safari before 26.3).
- `upcoming.json`: planned titles (from `catalog/top100.csv`), shown as "coming soon" on previews only. `paths.json`: reading paths with a goal each (from 7reads, plus Bookstream's own), and an optional `note` shown under the steps. Its `lead` is the slug of the path that comes first on the home page, with the row of paths moved to the top; empty ranks paths by books ready. `descriptions.json`: long descriptions for titles without a blurb (Standard Ebooks CC0, credited; or written for 7reads). `notes.json`: "Why it matters" notes from 7reads Book of the Day, labelled AI-assisted. Set `SHOW_SOON=1` or `0` to override.

Home Screen: the build writes `/<slug>/manifest.json` for every book (scope `/`, display standalone, start at `/<slug>/?app=1`) and links it from every streamed page, so a book saved to an iPhone's Home Screen stays full screen from chapter to chapter, and opens where the reader stopped.

Books keep the same paths they had on liberfree.org (`/pride-and-prejudice/ch-001.html#c001-p0001`),
so liberfree.org can redirect every old link to the same line here.

Any store may sell Liber books; this one gets no special treatment from the format, the reader or liberfree.org.

Data is kept feed-ready (see "Catalog feed" below): each book has a stable slug, title, author, year, language, genres and features, which map onto
OPDS 2.0 publication metadata (title, author, published, language, subject) when the store publishes a public catalog feed.

Before publishing, `build.mjs` packs every `.liber` with `tools/liber-pack.mjs` (they're build outputs, not committed) and runs [libercheck](../tools/libercheck/README.md) on every catalog book and its `.liber`, with the ID locks in `catalog/ids/`. A failing book stops the build: Bookstream never publishes a book that fails the Liber spec.

## Catalog feed (OPDS)

The build publishes the store's public catalog as static [OPDS](https://opds.io) feeds (`opds.mjs`), as the Liber spec asks of every Liber-certified store:

- OPDS 2.0: `https://bookstream.global/opds/catalog.json` (navigation, a group per reading path, every book; facets by sort, genre and feature; authors; paths)
- OPDS 1.2 for older apps: `https://bookstream.global/opds/v1/catalog.xml`
- Search: `api/opds-search.js` (a Vercel function; the build writes its index to `api/_opds-index.json`), linked from both feeds; OpenSearch description at `/opds/v1/opensearch.xml`
- A human page at `/opds/` explains how to add the feed to a reading app.

Only finished books are in the feed. Each publication's acquisition link is its `.liber` file (`application/vnd.liber+zip`, open access when free, buy when priced), plus links to read in the browser and to the store page. EPUB links join when the "classic edition" export exists.

Covers: each book has `images/cover.jpg` (1200 x 1800, named in book.json, credited in `coverArt`), and `store/site/covers/<slug>.jpg` is a 600 x 900 copy for store tiles and OPDS thumbnails. Both are made by `node tools/covers/make-covers.mjs <slug>` (needs Playwright; dev only); see tools/covers/README.md. The build warns when a cover is missing.

The feeds were checked against the official OPDS 2.0 JSON Schemas and parsed with Readium's `r2-opds-js` (the library Thorium uses).

## Books by other authors

A book sold for a living author has `"outside"` in its `catalog.json` entry. The rules are in `outside.mjs`, shared by the
build and the Worker; the build stops if one is broken.

```json
"price": 499, "sponsor": false, "checkoutUrl": "https://buy.stripe.com/<its own link>", "preview": ["ch-001.html"],
"outside": { "publisher": "Jane Doe", "ai": "Cover made with AI.", "hold": ["US-WA"], "places": "Not sold in Washington State for now." }
```

- `price`: the author's, 299 or more. `sponsor`: false, or true if the author chose to include it (reading and free gifts).
- `outside.publisher`: the author name to show. `outside.ai`: what was made with AI; leave it out if nothing was.
- `outside.hold`: places where it isn't sold. `outside.only`: the only places where it is. Use a country (`US`) or a state
  (`US-WA`), and say it in `outside.places`, which readers see. The Worker goes by the internet address, before Stripe
  opens, so a buyer who is away from home or on a VPN can still get past it. Copies already bought or given open anywhere.
- Card only: no bitcoin button, and the Worker refuses a bitcoin order for it.

These books are under copyright and this repository is public, so their files never go in `books/`. They are published from
the private repository, which also writes `published-outside.json` (`{ "books": ["slug"] }`) to R2: until a book is on that
list it shows as "Coming soon". Here goes only `outside/<slug>.json`, a copy of its `book.json`, and its store covers.

`publish-outside.mjs` makes the files to upload. The private repository's workflow runs it from a fresh checkout of this one, so
both kinds of book get the same reader, libercheck gate and page extras (`stream.mjs`). It publishes only the books named in
that repository's `publish.json`, and it stops if a book has the name of one of ours, if a file would be open to anyone who
knows its address (a document, a text file, a page outside the paywall, or a paid paragraph repeated in a free file), if the
book brings a script nobody has read, or if the Cloudflare block on `files.bookstream.cloud` isn't answering 403.

To put the first one on sale, first publish its files from the private repository. Then: in Stripe, a Payment Link for the book with tax code `txcd_10302000`, automatic tax, card only,
and the same after-payment address as the $0.99 link; a `paid_books` row with that link's `plink_` id; then a pull request
with the catalog entry and both dates in `outside.json`. `taxReady` is the day sales tax was confirmed ready for these books.
`termsEffective` is the day the book goes on sale: the build then swaps in the wording Charlie approved on 28 Dec 2026
(`legal.mjs`, and `authorsOn` in `build.mjs`), and takes it out again if no such book is on sale.

Authors get a sales statement each quarter: copies, prices and refunds, never buyers.

## Prices and passes

Most books cost $0.99. Our own copyrighted books can cost more, and a pass opens a set of them for some months.
`prices.json` holds the shared Payment Link for each price and the passes; `prices.mjs` checks them, and the build stops
with a plain message if something below is missing.

**To add a Mastering Claude book ($2.99, in the pass)**

1. Put the book in the private repository, never in this one: this one is public, so anyone could read it free. Publish it
   from there first (see "Books by other authors"), and copy its `book.json` to `outside/<slug>.json` here.
2. Add its row to `public.paid_books` in Supabase: the slug and `price_cents` 299. A sale is recorded only when the row's
   price matches the Payment Link's.
3. Add its `catalog.json` entry with these fields, and its cover:

   ```json
   "price": 299, "sponsor": false, "copyright": "Charles Stack", "pass": "mastering-claude",
   "checkoutUrl": "<links.299 from prices.json>", "preview": ["ch-001.html"]
   ```

`"pass": "mastering-claude"` is the whole tag. From the next deploy, everyone holding a pass can open the book, including
people who bought theirs before it came out. To take a book out of the pass, remove that field.

**How a pass works.** One card payment, no renewal, `months` long; buying again adds to the end. The buyer needs no
account. On another device they sign in with the email they paid with. Files downloaded while the pass runs are theirs to
keep. A pass can't be given as a gift or paid for by Lightning. A full refund in Stripe ends it; a device it was already
opened on keeps it until that reader next signs in or restores.

**To put a price or a pass on sale** (Charlie's yes first): apply `supabase/migrations/20270104_book_passes.sql`, deploy
the `bookstream-purchases` function, and make the Payment Links in Stripe: card only, redirecting to
`https://bookstream.global/api/unlock?session_id={CHECKOUT_SESSION_ID}`. Save the $2.99 link's id in
`public.bookstream_config` as `shared_payment_link_299`, and the pass link's id in `public.book_passes.payment_link`. The pass's
Stripe product is named "Mastering Claude pass (12 months)", with no picture and no Claude or Anthropic colors or logo, and
its description, which Stripe shows on the checkout page, is word for word:

> Mastering Claude: independent guides by Charles Stack. Mastering Claude is an independent series by Charles Stack,
> published by Sideways. It is not affiliated with, authorized, sponsored or approved by Anthropic. Claude is a trademark
> of Anthropic, PBC. Other trademarks belong to their owners.

The pass page shows the same notice: it is the path's `note` in `paths.json`, and the series line is the pass's `series`. Then
set the links' addresses and `termsEffective` in `prices.json`. A pass whose `checkoutUrl` is null isn't shown anywhere.

## Claude connector

`https://bookstream.global/mcp` is a bare-bones MCP server (`worker/mcp.js`, stateless, no sign-in). Its one tool,
**Books**, is marked as a global entry point, so after a person adds the address as a custom connector in Claude
(Settings › Connectors › Add custom connector) a "Books" tile shows in the Library under "Make something new".
The tile opens an MCP App view that frames the "Mastering Claude" path (`/paths/mastering-claude/`); the
resource lists `https://bookstream.global` in `_meta.ui.csp.frameDomains`. Docs:
https://claude.com/docs/connectors/building/mcp-apps/entry-points

## Hosting on Cloudflare

The store runs as the Cloudflare Worker `bookstream` (account "Bookstream"), configured in `wrangler.jsonc`.
`.github/workflows/store-cloudflare.yml` builds with `BOOKS_ON_R2=1 node build.mjs` and deploys: `main` goes to
production, each pull request gets a Preview at `https://pr-<number>-bookstream.bookstream.workers.dev` (link posted
on the PR, deleted when it closes). The workflow needs one repository secret, `CLOUDFLARE_API_TOKEN`
("Edit Cloudflare Workers" template, Bookstream account only).

A new book goes on sale by itself once its files are up. "Publish books" ends by writing the list of uploaded books to
R2 (`published.json`), then the store deploys again. `ready.mjs` runs before every production build and shows any
catalog book missing from that list as "Coming soon", with no Buy button. If "Publish books" fails, its new books stay
"Coming soon" and the rest of the store is unchanged.

Until DNS cutover the production Worker answers only at `https://bookstream.bookstream.workers.dev`; Vercel keeps
serving bookstream.global and stays a 7-day fallback after cutover.

Payment keys (Worker secrets; Previews get none, so checkout is off there):

- `PASS_SECRET` signs the pass cookie. Vercel's value can't be read back, so the Worker gets a new one
  (`openssl rand -hex 32`, then `npx wrangler secret put PASS_SECRET` from `store/`). Pass holders tap Restore once.
- `PASS_KEY` is the shared key for the `bookstream-purchases` edge function. It is stored in Supabase
  (project `hxoagtvagflcnkedhasl`, table `public.bookstream_config`, row `pass_key`), so the Worker gets the same
  value (`npx wrangler secret put PASS_KEY`) and Vercel keeps working as the fallback. Rotate it only after Vercel
  is shut down: update that row and the Worker secret together.

## Daily totals per book

`worker/count.js` (`POST /api/count`) adds one to a book's total for the day in `public.book_counts` (Supabase, project
`hxoagtvagflcnkedhasl`): `read` = a page of the book opened (contents page or chapter), `store` = its `/books/` page
opened, `share_quote` and `share_paragraph` = a shared line opened (KPI 3). It stores the day (Eastern), book, kind and
total, and nothing about the reader. The home page has two totals of its own, under the slug `(home)`: `home` = opened,
`home_continue` = its "Keep reading" link used (`site/keep-reading.js`). A reading path's page adds to `path`, under the path's slug. Previews, local runs, crawlers and automated browsers don't add to it. Last week:

```sql
select slug, kind, sum(n) as opens from public.book_counts
where day >= (now() at time zone 'America/New_York')::date - 7 and day < (now() at time zone 'America/New_York')::date
group by slug, kind order by opens desc;
```

How often each reading path's page was opened, by day:

```sql
select day, slug, n as opens from public.book_counts where kind = 'path' order by day desc, n desc;
```

How often the "Keep reading" link is used, per 100 home page visits:

```sql
select sum(n) filter (where kind = 'home') as visits, sum(n) filter (where kind = 'home_continue') as used,
  round(100.0 * sum(n) filter (where kind = 'home_continue') / sum(n) filter (where kind = 'home'), 1) as per_100
from public.book_counts where slug = '(home)';
```
