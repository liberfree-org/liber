# Publish: Bookstream, or files anywhere

`<book>` is the folder that `folder.mjs build` names. Pack only a book that passed the check and has no open questions for the author. Packing runs libercheck again and refuses a book that fails.

`node <skill>/scripts/enhance.mjs pack <book> --to "<folder>" --as liber,website,offline,epub`

| `--as` | File | What it is for |
|---|---|---|
| `liber` | `name.liber` | The whole book in one file. Bookstream, any store that takes Liber books, and the free reader at https://liberfree.org/read/ |
| `website` | `name-website.zip` | Unzip it onto any web host. Everything works, the map included |
| `offline` | `name-open-on-a-computer.zip` | Unzip it and double-click `index.html`. Everything but the map, which needs a website |
| `epub` | `name.epub` | Kindle, Apple Books, Kobo, and every other ebook store. Keeps the text, notes, pictures, and extra pages. Tapping names, the map, closer looks, and translations don't carry over |

It never replaces a file that is already there unless you add `--replace`. Ask first. Add `--web <address>` to an EPUB when the enhanced book is already online, so its readers can find it.

## A. Bookstream

Bookstream (https://bookstream.global/) is a store for Liber books. It reviews every submission, so sending a book is not the same as having it on sale. It doesn't promise a date, and terms and price are agreed with the author before anything is sold. Don't quote terms you haven't been given.

1. **The account.** Ask the user to sign in or make a free account at https://bookstream.global/account/, by themselves in their own browser. Never ask for a password or a sign-in code, and never type one. Ask which email address the account uses: the submission has to come from the same address.
2. **What the store needs.** A cover (JPEG or PNG, upright, two wide to three high, at least 600 by 900 pixels), a description, the right author name, and the right `rights`. Add what is missing and check again.
3. **Pack** with `--as liber`.
4. **How to submit today.** Read https://liberfree.org/stores/stores.json and find Bookstream. Its `submit` entry is always the current way, so follow it, not your memory:
   - `web` or `account`: open `submit.url`, have the user sign in, and tell them which file to upload and what to paste. If you can use their browser and they ask you to, fill in the form, and stop before the last button.
   - `email`: write to `submit.to` with the subject in `submit.subject`, and the `.liber` attached.
   - If `submit.note` says something, tell the user.
   - If the list can't be opened, say so and send the user to https://liberfree.org/#stores. Don't guess an address.
5. **The cover note.** Title, author, account email, who holds the rights, chapters and words, the description, what was added, what AI wrote, and that the book passed libercheck. Show it to the user and let them change it.
6. **Send only after a clear yes** to that note, that file, and that address. An email connector may only hold a draft: then say it is a draft and where to find it. A message too big for email (over about 20 MB) goes as a link to the file in the user's own cloud drive.
7. Report it as "submitted", never "published" or "on sale".

Other stores in the same list work the same way.

## B. Files, anywhere

Ask for the place, not the format, and pick the format from the table.

- **A folder on this computer.** Pack straight into it. Suggest `liber`, plus `offline` for someone who just wants to open it. If your tools can't reach the folder, hand over the files in the chat and say where to put them.
- **A cloud drive** (Google Drive, Dropbox, OneDrive, SharePoint, Box). If its folder is on this computer, pack into it. If a connector for it is available, upload to the folder the user names. Otherwise hand over the files. Keep them private: sharing is the user's own step.
- **The user's website.** Use `website`. The zip holds one folder: put it on any host that serves plain files, such as Netlify, Cloudflare Pages, GitHub Pages, WordPress hosting with file access, or an S3 bucket. If a connector or their browser lets you deploy, ask for a yes first, because the book becomes public. Then open the address, and check a chapter, a note, and the map.
- **Another bookstore** (Kindle, Apple Books, Kobo, Draft2Digital). Use `epub`. The user uploads it from their own account. Tell them that most stores ask whether AI made any of the content, and give them the list from the book's Rights page. Check the store's current rules on public-domain books and exclusivity before they submit: a book in an exclusive program, such as KDP Select, can't be sold or given away as an ebook anywhere else, Bookstream included.
- **Anywhere else.** A USB stick, an email to a friend, a school's learning system: ask what it accepts, and use the nearest format.

After saving, confirm that each file is there and its size, and name the one to open first.

## A new edition later

The author changes the files in their folder, and you run `folder.mjs build` again. After `folder.mjs released`, paragraphs keep their IDs from one edition to the next, so shared links still work, and the build names anything in the extras that no longer fits. Check it, and pack again with `--replace` once the user agrees.

For a book that didn't start from a folder: change the sources, build, check, and pack again. When the text itself changes, convert the new manuscript with `--previous old.liber`, so links to paragraphs keep working, then build from the same sources: the tool names every phrase that is no longer there.
