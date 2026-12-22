# The Liber reader

One small script turns a book's plain HTML into pages, with layers, sharing, read to me and a story map.

- **Change it here:** `src/` holds the script in numbered parts, joined in order, and `src/styles/` holds its styles.
- **Shared code:** `shared/` holds what the reader and the component package both use: finding and marking words, sharing,
  recordings and the device voice. Code there takes everything it needs as arguments.
- **Component package:** `components/` holds `<liber-map>`, `<liber-listen>`, `<liber-layer>` and `<liber-share>`, for any
  web page. They are served at https://liberfree.org/components/, which also explains how to use them. Its version number is in
  `tools/reader/build.mjs`; a change that breaks a page using it needs a new first number.
- **Build it:** `node tools/reader/build.mjs` writes `books/read/liber.js`, `books/components/1/` and the Claude plugin's copy.
- **Add it to the books:** `node tools/reader-sync.mjs`. Publishing does this by itself.
- **Test it:** `node tools/reader/reader-tests.mjs` (five books on three screens),
  `node tools/reader/settings-check.mjs` and `node tools/reader/components-test.mjs`.
  To compare before and after: `node tools/reader/screens.mjs <old liber.js>`.

When the reader changes, raise `SHELL` in `books/read/sw.js` so saved books get the new one.
