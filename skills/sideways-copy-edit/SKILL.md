---
name: sideways-copy-edit
description: Grammar and style gate for books Sideways writes itself (listed in tools/sideways-style/books.json) - run Vale and LanguageTool, then a Claude copy-edit read of every chapter and layer, and report findings for a person to accept. Use before releasing or updating one of our own books, or our own intros, notes or listings. Never on public-domain source texts.
---

# Sideways copy-edit

Our own writing gets an editor. Public-domain texts never do: their words are the author's,
and a "fix" there is damage. If the book is not in `tools/sideways-style/books.json` and the
file is not our own extra, stop.

You report; a person decides. Never apply a text change without a yes.

## 1. Machines first

```
python3 tools/sideways-style/check.py <slug> --out /tmp/<slug>-style.md
```

(Setup is in `tools/sideways-style/README.md`.) Vale errors are house rules Charlie set,
such as "ebook" not "e-book": each is a finding. Triage LanguageTool: keep real grammar,
agreement and spelling errors; drop false alarms (code, file names, deliberate fragments
in headings and lists) and say how many you dropped.

## 2. Read every word

Read every chapter in full, plus every layer item and extras page that is ours. Machines miss
what matters most here. Look for:

- **Tense and agreement.** History is told in the past ("helped settle how English was
  spelled"); the book's own features in the present. Watch tense slipping inside a sentence.
- **Awkward or unclear sentences.** Would a reader stumble or read it twice? Ambiguous "it"
  and "they"; one word used for two things in a sentence (a "reader" that is both a person and
  the software); idioms that don't quite land.
- **Consistency.** One spelling per word across the book (the book's `language`; Sideways writes American English, en-US:
  catalog, labeled, color); one name per feature, matching the reader's buttons; numbers, labels and
  cross-references that match (chapter labels vs file numbers, "the paragraph above").
- **Facts in passing.** Dates, counts, names. Cite a source for every factual correction,
  or say "unverified".
- **House style.** "ebook"; plain words; no filler; no reading-time estimates; "enhanced
  edition", never "full edition"; AI content labelled.

## 3. Report

Lead with a count and the few that matter most. Then one table, worst first:

| Severity | Where (file and paragraph ID, or layer item) | Now | Suggested | Why |
|---|---|---|---|---|

Severity: **fix** (an error: grammar, tense, a house rule, a wrong fact), **improve** (awkward,
unclear, inconsistent), **nit**. Quote the current words exactly, so the fix can be found.

## 4. After a yes

Apply only the accepted fixes, through the book's own edit route (for The Book, Re-bound:
the chapter HTML and its `tools/the-book-re-bound/text/*.md` mirror, IDs unchanged, then any
layer anchor or translation that quotes the changed words). Re-run step 1 and libercheck.
