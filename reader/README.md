# The Liber reader

One small script turns a book's plain HTML into pages, with layers, sharing, read to me and a story map.

- **Change it here:** `src/` holds the script in numbered parts, joined in order, and `src/styles/` holds its styles.
- **Build it:** `node tools/reader/build.mjs` writes `books/read/liber.js` and the Claude plugin's copy.
- **Add it to the books:** `node tools/reader-sync.mjs`. Publishing does this by itself.
- **Test it:** `node tools/reader/reader-tests.mjs` (five books on three screens) and `node tools/reader/settings-check.mjs`.
  To compare before and after: `node tools/reader/screens.mjs <old liber.js>`.

When the reader changes, raise `SHELL` in `books/read/sw.js` so saved books get the new one.
