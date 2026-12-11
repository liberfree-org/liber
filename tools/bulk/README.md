# Bulk pipeline (scoping, not yet a production run)

Turns plain public-domain titles into Liber books with automated checks, so a
library of hundreds stays trustworthy. Plan and decisions: see the plan doc linked
in the pull request.

| Step | Tool | What it does |
|---|---|---|
| 1. Pick | `catalog/candidates.csv`, `catalog/top100.csv` | Candidate titles with show-off hooks (map, pictures, LibriVox solo audio, original language). |
| 2. Rights | `rights_gate.py` | WORLD / US-ONLY / FAIL / HOLD per title (US: published by 1930; life+70: every creator died by 1955; pictures before 1929). |
| 3. Convert | `se_convert.py` | Any Standard Ebooks repo -> Liber package. Follows the spine; front matter, parts, poems, plays, endnotes. Text and metadata only. |
| 4. Check | `check_book.py` | Spec rules, every paragraph has an ID, links resolve, no source branding, no lost words, published IDs never vanish (`<slug>.ids.json`). |
| 5. Smoke | `smoke.mjs` | Opens chapters on a phone-sized screen: no script errors, page counter, page turn works, nothing wider than the page. |

```
python3 tools/bulk/rights_gate.py catalog/candidates.csv > catalog/rights.csv
python3 tools/bulk/se_convert.py <se-repo> books/proof/<slug> catalog/proof/<slug>.json
cp books/pride-and-prejudice/liber.js books/proof/<slug>/
cat books/pride-and-prejudice/style.css tools/bulk/shapes.css > books/proof/<slug>/style.css
python3 tools/bulk/check_book.py books/proof/<slug> <se-repo>
python3 -m http.server -d books 8765 &  node tools/bulk/smoke.mjs http://localhost:8765 proof/<slug> --sample 25
```

Regression: `se_convert.py` on Standard Ebooks' Pride and Prejudice gives the same
2,043 paragraph IDs and text as the live edition built by `tools/se2liber.py`.
