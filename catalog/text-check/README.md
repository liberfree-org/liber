# Text check of live books (December 2026)

About 1,690 live books were compared, word for word, with the files they were made from. Books made from Project
Gutenberg files were also read against page scans at archive.org.

- `fixes/<slug>.json`: what was put back, one list per book. `apply.py` puts it in the book. It never changes or
  reuses a paragraph ID: new blocks take the chapter's next free ID. Safe to run again.
  `python3 catalog/text-check/apply.py --check [<slug>…]` says whether every fix is still in place.
- `compare/`: the scripts that found the gaps, kept as a record. They expect unpacked sources in a work folder (`/tmp/w`).
- Figures, maps, and music dropped from the text went back in with `tools/bulk/add_figures.py`.
- After a fix: `node tools/libercheck/cli.mjs books/<slug> --ids catalog/ids/<slug>.ids.json --update-ids`, then check that
  the quotes in `layers/notes.json` still match the changed paragraphs.

Differences that belong to another edition were left alone: The People of the Abyss, Peter Simple, Under the Red Robe,
The Refugees, Two on a Tower, Under the Greenwood Tree, and A Thousand Miles in the Rob Roy Canoe.
A gap was only filled where no old printing has the text our way. Some scans are modern reprints of the Gutenberg
file, so check a scan's year before trusting it.

Masterman Ready was rebuilt: both Gutenberg files are shortened by about 19,000 words, so the full text was voted word by word from five
printings (1889 to 1909) and laid over our paragraphs. Still open: Quentin Durward (the
Introduction comes from a shortened school edition).
