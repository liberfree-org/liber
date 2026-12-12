# Reader accessibility checklist (M4)

The Liber reader must work with a screen reader. This is the pass/fail list for M4, run on two setups:
**VoiceOver on iPhone (Safari)** and **NVDA on Windows (Brave)**. The bar for the reader's own buttons and panels is
[WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/). Record each run in a GitHub issue with the date, device and result.

## Book pages

| # | Check | VoiceOver | NVDA |
|---|-------|-----------|------|
| 1 | Reading the text in order: swipe (VoiceOver) or arrow down (NVDA) reads the chapter from the top, paragraph by paragraph, with nothing skipped | | |
| 2 | Turning pages: the previous and next page buttons are announced and work; the page count is announced after a turn | | |
| 3 | Every toolbar button has a spoken name: Previous page, chapter list, Read to me, Pictures, Settings, Share, Next page | | |
| 4 | Settings: text size, theme, two pages and layers can be changed, and each control says its state (checked, selected) | | |
| 4b | Panels (Settings, Note, Chapters, Share, Pictures) are named modal dialogs: opening one moves focus inside, Tab stays inside, Escape closes it and returns focus to the button that opened it | | |
| 5 | Share: the panel opens, the step buttons and Copy link work, Escape or Close returns to the page | | |
| 6 | Notes: an underlined word can be reached and opened from the keyboard (Enter) and by double tap | | |
| 7 | Chapter list: opens, the current chapter is announced as current, any chapter can be chosen | | |
| 8 | Pictures: each picture has a description (alt text) or is marked as decoration | | |
| 9 | Contrast: text and buttons meet 4.5:1 in Light, Sepia and Dark | | |
| 10 | Zoom: text at 136% and browser zoom at 200% leave nothing cut off | | |
| 11 | E-ink (Boox, Android Chrome): pages turn without animation, and text, page counter and toolbar stay readable in grayscale. Checked automatically by `tools/bulk/smoke.mjs`; confirm by eye on the device | | |

## Shelf (liberfree.org/read)

| # | Check | VoiceOver | NVDA |
|---|-------|-----------|------|
| 11 | Each book is announced with title, author and where you are ("Chapter 12 of 61") | | |
| 12 | Options, Remove and Keep are reachable and named; removing asks first, with no browser pop-up | | |
| 13 | Add a book: the link field, Open a .liber file and the sample Add buttons are named; progress is announced | | |
| 14 | Theme buttons say which theme is selected | | |

## Known gaps

- The page-turn model hides off-screen text visually, not from screen readers, so a screen reader can read past the
  visible page. That is intended: the text stays one continuous chapter.
