---
name: enhanced-book
description: Turns a folder of an author's files (Word, EPUB, HTML, PDF, text, pictures, films, recordings - nearly any type) into a book. Reads the folder without ever changing it, builds a Liber book in a new folder, shows the book in Claude, asks where anything unclear goes, and rebuilds as the author adds files or asks for changes. Can add notes, who's who, timeline, glossary, map, and translations, then publishes to Bookstream with the user's account or to files anywhere. Use for "make a book from this folder", "turn my manuscript into a book", "enhance my book", "go back to my book", "publish my book on Bookstream".
---

# Make a book from a folder

An author keeps the parts of a book in a folder: drafts, pictures, recordings. Point this skill at that folder and it makes a book, shows it, asks about what isn't clear, and makes it again as the author adds to the folder. The user is usually an author, not a developer: use plain language, and don't show commands unless they ask.

Everything needed is in this skill's folder. The tools run with Node 18 or later, with no packages and no network. Nothing is uploaded unless the user chooses it in step 8. In the commands below, `<skill>` is the folder this file is in.

## Three rules that always hold

- **The source folder is only read.** Never write, rename, move, or delete anything in it, even to fix a typo or a bad file name. Everything you make goes in the work folder. If the source needs a change, ask the author to make it.
- **The text is the author's.** Extras sit beside it and never change a word. If you notice a typo, list it and ask.
- **AI work is labeled.** Whatever you write goes in as written by Claude and not yet reviewed by a person.

## 1. Which folder?

Start by looking for a book already begun: `node <skill>/scripts/folder.mjs find`, with any folders you can reach added at the end, and your own memory or project notes if you have them.

- **Found:** ask whether to go on with it, by its title. Then run `status <work folder>`, which says what the author has added since last time.
- **Not found:** ask one question: "Which folder has your book in it?" If the user already named one, don't ask.

Then `node <skill>/scripts/folder.mjs start "<source folder>"`. It makes a work folder beside the source, called "<name> (Liber book)", and saves which source it belongs to in `liber-project.json`, so any later conversation can pick the book up. `--work "<folder>"` puts it somewhere else. If you have a memory or project notes, save the two folder paths there too.

If you can't reach the user's folder, or it is in a cloud drive, or the only thing you have is one attached file, read [references/folder.md](references/folder.md) first.

## 2. Build a first draft right away

`node <skill>/scripts/folder.mjs build "<work folder>"`

Don't wait for answers: a draft the author can see gets better answers than questions about file names. The build puts every file somewhere, or says that it couldn't:

- Words become chapters, in order, with front and back matter in their places. A newer draft wins over an older one.
- Pictures and films go beside the passage their name points to. Recordings of a chapter become its narration, and the page follows the voice. Short sounds become a ♪ to tap.
- It ends with a list of files and a list of questions.

Exit 0 is fine. Exit 1 lists each thing to put right after `FIX`.

## 3. Clear up what you can yourself

Before asking the author anything, look:

- **ASK, a picture:** open it and look at it, then find its moment in the text.
- **material** (a spreadsheet, slides, notes): open it. Captions, credits, a list of characters, or a chapter order answer other questions. Research can feed the extras in step 6.
- **A PDF:** its paragraphs were put back together by guesswork. Read the result against the PDF and correct it as [references/folder.md](references/folder.md) says.
- **NOT READ:** the reason is given. If you can read the file another way, do.
- **The chapter list:** read the start and end of each chapter. Is anything missing, twice, or out of order? Are store pages, ads, or a tool's license pages in there? Leave those out with `"leave"`.

Record each decision with `folder.mjs set`. What you are sure of, set. What you are guessing at, ask.

## 4. Show the book

Show `preview.html` from the work folder. It is the whole book in the real reader, in one file, with buttons for full width and phone. Use the best way you have, in this order:

1. A tool that shows an HTML file beside the chat (an artifact, a preview pane, a built-in browser). Give it the file as it is. Don't retype it, shorten it, or draw your own version of the book.
2. Otherwise attach the file, and say to open it in a browser.

An artifact is private to the user until they share it. Say so once, since this may be an unpublished book. After each rebuild, update the same artifact instead of making a new one. The map and long recordings are in the book but not in the preview: say so if the book has them.

If you can take a screenshot, look at the title page, one chapter, and a page with a picture before you show it.

## 5. Ask, and go around again

In one message: what you built in a sentence, then the questions as one numbered list, so the author can answer "1 yes, 2 chapter four, 3 skip". Keep it to the ones that matter now, at most seven, and start with the rights if they aren't settled. Include your best guess in each question. Then invite the author to look and say what they want:

- **Add anything:** put new files in the same folder (pictures, recordings, films, another chapter) and say so.
- **Change anything:** the look, the order, a title, a caption, where a picture sits.

Then record the answers with `folder.mjs set` (`folder.mjs confirm "<work folder>"` when they agree with where things were put), make format changes in `look.css` ([references/folder.md](references/folder.md) has recipes), build, and show it again. New and changed files are picked up by themselves, and your extras move with the text when chapters move. Say what changed since the last look. Keep going until the author is happy: this loop is the work, not a step on the way to it.

**Rights.** Settle this in the first round: are the words, the pictures, and the recordings all theirs, licensed to them for this, or in the public domain? Each can have a different owner. Stop if they don't have the rights. Never try to unlock a locked (DRM) file or suggest a tool that does. Being in the public domain depends on the country.

## 6. Offer the extras

Once the words are right, offer what would suit this book, as one short list to strike things from:

| Extra | Worth doing when |
|---|---|
| `notes` | A reader would stumble: old customs, places, allusions, technical points |
| `analysis` | Some moments repay a closer look |
| `people` | More than a few people to keep apart |
| `timeline` | The order of events matters |
| `glossary` | Old, foreign, or technical words |
| `places` | Five or more real places (the map shows coastlines, so it suits journeys, not one town's streets) |
| `pictures`, `clips`, `narration` | The author has them (just add them to the folder), or good public-domain ones exist |
| `translation-<language>` | Another language is worth it. Whole chapters only |

**Read the whole book first.** `node <skill>/scripts/enhance.mjs text <book>` lists the chapters, and `enhance.mjs text <book> 3` prints chapter 3. `<book>` is the folder that `build` names. An extra written from memory of a famous book, and not from this text, is how mistakes get in.

Write each one as a file in the work folder's `extras`, in the shape [references/layers.md](references/layers.md) gives, and run `folder.mjs build` again. If something doesn't fit, the build names each problem. Fix the file in `extras`, never the book. `enhance.mjs plan <book> <work folder>/extras` shows what is still undecided. An extra you leave out gets a reason about this book in `extras/settings.json`.

Read-to-me comes with every book: the reader's own device reads it aloud wherever there is no recording.

## 7. Check it

`node <skill>/scripts/enhance.mjs check <book>`

- Exit 0: every word was tapped, every page, picture, and recording opened, and the map drew, in a real browser.
- Exit 1: something is broken for a reader. Fix it in the work folder, build, and check again.
- Exit 3: nothing is broken, but there is no browser here to try it in. That is not a pass. Say so, and ask the user to open the book and tap a note, a name, a word, and the map.
- "look" lines need your judgment.

Then check what no tool can: read your own notes again against the text, and correct or cut any fact you can't support. Look at every picture beside its caption. Say plainly that you can't listen to a recording: the author should play the start of each one, and check that the page keeps up with the voice, because that timing is an estimate.

## 8. Publish

Only with no open questions, and only when the author says it is ready. Read [references/publish.md](references/publish.md) and follow the part for the user's choice:

- **A. Bookstream**, with the user's own account.
- **B. Files, anywhere:** a folder, a cloud drive, a website, or another bookstore.

Both can be done for one book. Saving to a folder the user named needs no further question, unless it is the source folder: never save there. Anything that leaves their computer, makes the book public, or replaces an existing file needs a clear yes to that exact step. After the first edition goes out, run `folder.mjs released "<work folder>"`, so links people share keep working in later editions.

## 9. Report

In a few lines: where the book is, what it has now, what you left out and why, what a person should still look at, and what happens next. Name the work folder: a later change starts from it, by asking for this skill again.

## Just one finished file?

For a `.liber` file: `enhance.mjs open "<file>" -o "<new folder>"`, then write the extras to a folder beside it, and use `enhance.mjs build <book> <extras>` in step 6. For one EPUB or Word file that only needs converting, the `epub-to-liber` skill is quicker if it is there.
