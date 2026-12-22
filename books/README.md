# Books

Each Liber book lives here twice:

- `pride-and-prejudice/` is the **source package** and the streamed edition. Serve the folder and it reads. This folder is the source of truth: edit it directly, and keep paragraph IDs stable.
- `pride-and-prejudice.liber` is the same folder zipped. .liber files are build outputs and aren't committed: the Bookstream build and CI pack them with `node tools/liber-pack.mjs <folder>` (or `--all books`). `tools/liber-pack.py` does the same with Python and also checks the folder.
- Pictures, covers and map tiles aren't in git either. They live in Cloudflare R2, stored by fingerprint, and each folder keeps a small `.media.json` listing them. After cloning, run `node tools/media.mjs pull --all` (no account needed, about 1 GB). To add pictures in a pull request: `node tools/media.mjs stage --all`, push, let the "Media to R2" check upload them, then `node tools/media.mjs drop --all` and push again. Raw plates and scans in `tools/<name>/` work the same way; fetch them with `node tools/media.mjs pull tools/<name>`.

## Rebuild

```
# Only for a first conversion. After that, edit the folder, not the input.
python3 tools/se2liber.py <standard-ebooks-repo> books/pride-and-prejudice tools/pride-and-prejudice.config.json

# After any change to the folder:
python3 tools/liber-pack.py books/pride-and-prejudice
```

Both tools need only Python 3, no packages.

## Pride and Prejudice

- Text: [Standard Ebooks](https://standardebooks.org/ebooks/jane-austen/pride-and-prejudice) (CC0), from R. W. Chapman's 1923 edition via [Project Gutenberg ebook 42671](https://www.gutenberg.org/ebooks/42671). Text and metadata only; no Standard Ebooks covers, CSS or images.
- Converted from Standard Ebooks commit `91ffbebc833e7e4d06730afbb81a6024dc92e7cc`. The text was checked word for word against it: all 61 chapters match.
- The reader scripts are not kept in each book here: run `node tools/reader-sync.mjs` once, and every book folder gets its own and opens as pages. Published books and `.liber` files always carry them.
- Paged reading: `liber.js` (MIT) turns each chapter into screen-sized pages. Tap the right side or swipe left for the next page, tap the left side or swipe right to go back; arrow keys work too. Prefer scrolling? Turn on **Scroll** in ⚙ settings (saved on the device). If scripts are off, the chapter scrolls anyway.
- Cover, `index.html` and `style.css`: original, CC BY 4.0, The Liber contributors.
