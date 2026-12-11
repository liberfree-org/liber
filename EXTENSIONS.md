# Liber extensions

**Make something for a book, and every reader can add it.**

An extension is a layer that anyone can make for a Liber book: extra notes, a reading guide, a glossary, a translation into another language. It sits on top of the text and never changes it. Readers find extensions in any book: open settings (⚙) and tap **Find extensions**.

Extensions are **data, not code**. They cannot run scripts, track readers or change the book. That is what makes them safe to add with one tap.

## Kinds (v0.1)

| Kind | What it does | Example |
| --- | --- | --- |
| `notes` | Underlines a phrase; tap it for your note | [Then and now](books/extensions/eighty-days-then-and-now/extension.json) |
| `translation` | Shows the book in another language, paragraph by paragraph, at the same place | [En español: capítulo 1](books/extensions/pride-and-prejudice-espanol/extension.json) for *Pride and Prejudice* |

More kinds (maps, timelines, quizzes, audio) will follow the layers the books already use.

## Make one in five steps

1. **Fork** [the repository](https://github.com/liberfree-org/liber) on GitHub.
2. **Make a folder** `books/extensions/<your-id>/`. The id uses a–z, 0–9 and hyphens, for example `emma-money-explained`.
3. **Write `extension.json`** in it. Copy an example and change it:

```json
{
  "liber-extension": "0.1",
  "id": "regency-words",
  "title": "Regency words",
  "description": "One line, under 200 characters.",
  "by": "Your name",
  "ai": false,
  "licence": "CC-BY-4.0",
  "book": "urn:liber:pride-and-prejudice:standard-ebooks",
  "bookFolder": "pride-and-prejudice",
  "kind": "notes",
  "notes": [
    [7, "entailed in default of heirs male", "Your note about this phrase."]
  ]
}
```

   Each note is `[chapter, phrase, note]`. Copy the phrase exactly from the chapter, curly quotes and all; you never type paragraph IDs. The `book` is the `id` in the book's `book.json`.
   For a translation, use `"kind": "translation"`, add `"lang"` (such as `"es"`) and `"badge"` (such as `"Español"`), and give `"translation": [[chapter, phrase or null, text], ...]`, one entry per paragraph, where the phrase identifies the paragraph and `null` means the chapter title.

4. **Check it:** `python3 tools/liber-extensions.py` builds `layer.json` and the library index, and stops with a clear message if a phrase is not found.
5. **Open a pull request.** A check runs automatically. A maintainer reviews it, and once merged it appears in **Find extensions** for every reader of that book.

## Rules

- **Licence:** `CC-BY-4.0`, `CC0-1.0` or `public-domain`. Only words you wrote or that are in the public domain.
- **Say if AI wrote any of it:** `"ai": true`. Readers see an "AI-written" label.
- **Accurate and fair.** Notes explain; they don't preach or advertise. No links to stores or trackers.
- **One book per extension.** Make one for each book.

Questions? [Open an issue](https://github.com/liberfree-org/liber/issues/new).
