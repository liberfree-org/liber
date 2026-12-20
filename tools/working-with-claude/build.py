#!/usr/bin/env python3
"""Working with Claude (pilot): builds books/working-with-claude from the text in this file.

    python3 tools/working-with-claude/build.py

Writes the chapter pages, title page, Rights Page, book.json, the glossary layer, the practice
files and try.js. Then run `node tools/reader-sync.mjs` for liber.js and style.css.

Blocks a chapter can hold (each paragraph gets the next ID, c###-p####):
  ("p", html)                       a paragraph
  ("h2", text)                      a heading
  ("try", label, intro, prompt)     a Try it card: the prompt, Copy, and Open in Claude
  ("ba", title, before, after)      before and after, side by side; each side is (prompt, reply)
  ("check", question, answer)       a self-check question; the answer opens on tap
  ("ways", [(name, html), ...])     the same lesson for each way of using Claude
  ("practice", html)                a practice box (links to files in practice/)
  ("plugin", html)                  what the plugin adds here

Our own book: American English, serial comma, "ebook". Written by Claude (AI), labeled.
"""
import html
import json
import os
import re
import urllib.parse

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(REPO, "books", "working-with-claude")
SLUG = "working-with-claude"
TITLE = "Working with Claude"
SUBTITLE = "A hands-on guide to getting real work done with Claude, with a plugin that coaches you inside Claude"
BOOK_ID = "urn:liber:working-with-claude:sideways"
EDITION = "2026-12-20"
HOME = "https://bookstream.global/books/working-with-claude/"

esc = html.escape


def claude_link(prompt):
    return "https://claude.ai/new?q=" + urllib.parse.quote(prompt, safe="")


CHAPTERS = [
    {
        "file": "ch-001.html", "label": "Before you start", "sub": "Six ways to use this book",
        "blocks": [
            ("p", "This book teaches one thing: how to get real work done with Claude. Not tricks or magic words, but the habits that make the difference between an answer you throw away and one you use."),
            ("p", "You can read it straight through, but it works better if you don’t just read. Every chapter gives you six ways in, and you can pick the ones that suit you."),
            ("h2", "Six ways in"),
            ("p", "<strong>Read.</strong> Each chapter is short and teaches one habit. Read it on your phone in a few minutes."),
            ("p", "<strong>Try.</strong> A <em>Try it</em> card holds a prompt you can send to Claude right now. Tap <strong>Open in Claude</strong>, and it starts a new chat with the prompt already typed, or tap <strong>Copy</strong> and paste it anywhere you use Claude. Words in [square brackets] are yours to fill in."),
            ("p", "<strong>Compare.</strong> <em>Before and after</em> panels set a weak request beside a strong one, with the kind of answer each gets. Seeing the gap is faster than reading about it."),
            ("p", "<strong>Check.</strong> A few questions at the end of each chapter. Answer in your head, then tap to see ours."),
            ("p", "<strong>Practice.</strong> Each chapter comes with practice files: real-looking messy requests, notes, and documents you can hand to Claude, so you practice on something before you practice on your own work."),
            ("p", "<strong>Coach.</strong> The book comes with a plugin for Claude. <a href=\"plugin/working-with-claude.plugin\">Download it here</a>, then in the Claude desktop app open <strong>Customize</strong>, then <strong>Plugins</strong>, and choose <strong>Upload plugin</strong>. Once it’s installed, type the lesson’s name, such as <code>/lesson-1</code>, and Claude walks you through the chapter using your own work. A coach skill also notices when a habit from the book would help and points you to the paragraph that explains it."),
            ("try", "Try it now", "Open this in Claude to make sure the button works on your device. It asks Claude to say hello and explain what it can and can’t see.",
             "Hi Claude. I’m reading a book about working with you. In three short sentences: what do you know about me right now, what can’t you see, and what should I tell you to get better answers?"),
            ("h2", "Where you use Claude"),
            ("p", "Claude is in a web browser at claude.ai, in the Claude apps for computers and phones, and inside other tools. You can type to it, talk to it, give it files, or hand it a whole task. This book shows each habit in every one of those places, because the habit is the same even when the buttons are not."),
            ("p", "You don’t need a paid plan for the first chapters. Where a feature needs one, the book says so."),
            ("h2", "Who wrote this"),
            ("p", "Claude wrote this book, and a person edited it. That seemed fair: if a book is going to teach you how to work with Claude, it should be a piece of work done with Claude. Everything Claude wrote is labeled, here and on the Rights Page."),
        ],
    },
    {
        "file": "ch-002.html", "label": "Lesson 1", "sub": "Give Claude the whole picture",
        "blocks": [
            ("p", "Every conversation with Claude starts from zero. Claude knows a great deal about the world, but nothing about you: not your job, not your deadline, not the person you’re writing to, and not what you tried last week. Whatever you leave out, Claude has to guess."),
            ("p", "So the most useful habit you can learn is also the simplest. Before you ask, give Claude the whole picture."),
            ("p", "Picture a smart new colleague on their first day. You wouldn’t say “write the email” and walk off. You’d say who it’s for, what it needs to do, and what happened before. Claude needs the same briefing, and it reads every word of it."),
            ("ba", "A wedding toast",
             ("Write a toast for my sister’s wedding.",
              "A warm, general toast: love, laughter, “a lifetime of happiness.” It could be about anyone’s sister, because it is."),
             ("Write a two-minute toast for my sister Maya’s wedding. I’m her older brother. She’s marrying Sam, whom she met in a pottery class that she quit after one week. The crowd is about 80 people, mostly family. Keep it funny but end on something sincere. Don’t mention her ex.",
              "A toast with Maya and Sam in it: the pottery class, a sincere last line, the right length to read aloud, and nothing about the ex.")),
            ("p", "The second request is longer, but it took less than a minute to write. Nothing in it is clever. It just answers the questions any helper would ask."),
            ("h2", "Four questions"),
            ("p", "Before you send a request, check that it answers four questions."),
            ("p", "<strong>What is it for?</strong> The goal behind the task. “A toast” is a task; “a toast that makes the family laugh and makes my sister cry a little” is a goal."),
            ("p", "<strong>Who is it for?</strong> The reader or listener. A summary for your boss and a summary for a new hire are different summaries."),
            ("p", "<strong>What does Claude need to know?</strong> The facts, names, history, and files that only you have. Paste them in or attach them."),
            ("p", "<strong>What should it look like?</strong> Length, format, and tone. Two minutes aloud, five bullet points, one paragraph, plain words."),
            ("p", "You won’t need all four every time. “What’s the capital of Peru?” needs none of them. But when an answer disappoints you, one of the four is almost always missing."),
            ("try", "Try it", "Think of something you need to write this week: an email, a post, a note to a teacher. Fill in the brackets and send it.",
             "Help me write [what it is]. It’s for [who will read it]. The goal is [what it should achieve]. Here’s what you need to know: [the facts, names, and history]. Keep it [length and tone]."),
            ("h2", "Let Claude ask"),
            ("p", "You don’t have to think of everything. Add one line to the end of any request: “Before you start, ask me any questions you need.” Claude will ask for what’s missing, and you answer in plain words. It’s the fastest way to learn which details matter."),
            ("try", "Try it", "Use this when you know what you want but not what to tell Claude.",
             "I need [what you need]. Before you start, ask me up to five questions about anything you’d need to know to do this well. Ask them all at once, numbered."),
            ("h2", "Hand it the material"),
            ("p", "The best context is often already written. Instead of describing a document, attach it. Instead of summarizing an email thread, paste it in. Instead of explaining the style you like, show Claude an example of it."),
            ("p", "Examples are especially powerful. One good sample of what you want, such as last year’s report or a post you’re proud of, tells Claude more about tone and shape than a paragraph of instructions."),
            ("ba", "A summary for work",
             ("Summarize this report.",
              "An even-handed summary of every section, in the order the report uses, at whatever length Claude guesses."),
             ("I’m presenting this report to our board on Thursday. They care most about cost and risk, and they have ten minutes. Summarize it as five bullet points they can read on one slide, then list the two questions they’re most likely to ask. The report is attached.",
              "Five slide-ready bullets about cost and risk, plus the two hard questions, so you can prepare the answers before Thursday.")),
            ("h2", "The same habit, every way you use Claude"),
            ("ways", [
                ("Chat", "Type it all in one message, or paste your notes and say what they’re for. On a phone, a rough list is fine: Claude doesn’t need polished sentences."),
                ("Voice", "Talk the way you’d brief a person. It’s fine to ramble and correct yourself (“no, wait, make it shorter”). Claude listens for the whole picture, not perfect phrasing."),
                ("Projects", "If you give Claude the same background again and again, put it in a Project’s instructions and files once. Every chat in that Project starts with the whole picture already in place."),
                ("Cowork", "When you hand off a task in the Claude desktop app, say what “done” looks like and where the files are, the way you’d leave a note for an assistant."),
                ("Claude in Chrome", "Say which site, what to do there, and what not to touch. “Fill in this form from my notes, but don’t press Submit” is a whole picture."),
                ("Claude Code", "Say what the program is for, who uses it, and how you’ll know the change works. A failing test or an error message is excellent context: paste it in."),
            ]),
            ("h2", "Check yourself"),
            ("check", "Your request got a long, generic answer. Which of the four questions is most likely missing?",
             "Usually “What should it look like?” or “Who is it for?”. Without a reader or a length, Claude writes for everyone, which means for no one."),
            ("check", "You write the same kind of report every month. How do you stop retyping the background?",
             "Put the background, and a good past report as an example, in a Project. Every chat in it starts with the whole picture."),
            ("check", "You’re not sure what Claude needs to know. What one line can you add?",
             "“Before you start, ask me any questions you need.” Claude asks; you answer."),
            ("practice", "The practice file <a href=\"practice/lesson-1-vague-requests.txt\">Lesson 1: five vague requests</a> holds five real-looking requests that are missing most of the picture. Rewrite each one using the four questions, send the before and the after to Claude, and compare. Then try <a href=\"practice/lesson-1-board-report.txt\">the board report</a> from the second panel above."),
            ("plugin", "In Claude, type <code>/lesson-1</code>. Claude asks what you’re working on this week, helps you write one real request with the whole picture, and shows you what changed. With the coach on, Claude will point you back to this lesson when a request of yours is missing the picture."),
            ("p", "One habit, used every time, changes most of what you get from Claude. The next lesson builds on it: what to do when the first answer isn’t right."),
        ],
    },
]

# Off until the reader labels a glossary tab "Glossary" and hides it while the layer is off
# (PR 358, open; supersedes PR 335). Today every wiki-kind layer shows as a "Wikipedia" tab.
GLOSSARY_ON = False

GLOSSARY = [
    ("prompt", "Prompt", ["prompt", "prompts"], "What you send to Claude: a question, a request, or instructions. Anything from one word to many pages."),
    ("context", "Context", ["context", "whole picture"], "Everything Claude knows while it answers: what you wrote, files you attached, earlier messages in the chat, and a Project’s instructions. It starts empty in every new chat."),
    ("project", "Project", ["Project", "Projects", "Project’s"], "A workspace in Claude with its own instructions and files. Every chat inside it starts with that background, so you don’t repeat yourself."),
    ("cowork", "Cowork", ["Cowork"], "The part of the Claude desktop app where you hand Claude a task to carry out on your computer’s files and apps, rather than just chat."),
    ("claude-code", "Claude Code", ["Claude Code"], "Claude for writing and changing software. It reads a codebase, runs commands, and makes changes you can review."),
    ("chrome", "Claude in Chrome", ["Claude in Chrome"], "A browser extension that lets Claude read web pages and click, type, and fill in forms for you in Chrome."),
    ("plugin", "Plugin", ["plugin"], "A package you add to Claude that gives it new skills, commands, or connections. This book’s plugin adds a lesson for each chapter and a coach."),
    ("skill", "Skill", ["coach skill"], "A set of instructions Claude loads when it’s relevant, such as how to coach you through a lesson."),
]


def para(cid, n, body, cls=None):
    c = f' class="{cls}"' if cls else ""
    return f'  <p id="c{cid:03d}-p{n:04d}"{c}>{body}</p>'


def render(ch, idx):
    cid = idx + 1
    n = 0
    h2 = 1
    out = [f'<section class="chapter" id="c{cid:03d}">',
           f'  <h1 id="c{cid:03d}-h"><span class="label">{esc(ch["label"])}</span> <span class="sub">{esc(ch["sub"])}</span></h1>']

    def nxt():
        nonlocal n
        n += 1
        return n

    for b in ch["blocks"]:
        kind = b[0]
        if kind == "p":
            out.append(para(cid, nxt(), b[1]))
        elif kind == "h2":
            h2 += 1
            out.append(f'  <h2 id="c{cid:03d}-h{h2}">{esc(b[1])}</h2>')
        elif kind == "try":
            _, label, intro, prompt = b
            out.append('  <div class="try-card">')
            out.append(para(cid, nxt(), f'<span class="try-label">{esc(label)}</span> {esc(intro)}', "try-intro"))
            out.append(para(cid, nxt(), esc(prompt), "try-prompt"))
            out.append(f'  <div class="try-actions"><a class="try-open" href="{esc(claude_link(prompt))}" target="_blank" rel="noopener">Open in Claude</a></div>')
            out.append('  </div>')
        elif kind == "ba":
            _, title, before, after = b
            out.append('  <div class="ba">')
            out.append(para(cid, nxt(), f'<span class="ba-kicker">Before and after</span> {esc(title)}', "ba-title"))
            for side, (prompt, reply), name in (("before", before, "Thin request"), ("after", after, "Whole picture")):
                out.append(f'  <div class="ba-side ba-{side}">')
                out.append(para(cid, nxt(), esc(name), "ba-label"))
                out.append(para(cid, nxt(), esc(prompt), "ba-prompt"))
                out.append(para(cid, nxt(), f'<span class="ba-what">What you get</span> {esc(reply)}', "ba-reply"))
                out.append('  </div>')
            out.append(f'  <div class="try-actions"><a class="try-open" href="{esc(claude_link(after[0]))}" target="_blank" rel="noopener">Try the after version in Claude</a></div>')
            out.append('  </div>')
        elif kind == "check":
            _, q, a = b
            out.append('  <div class="check">')
            out.append(para(cid, nxt(), esc(q), "check-q"))
            out.append(f'  <details><summary>Show our answer</summary>')
            out.append(para(cid, nxt(), esc(a), "check-a"))
            out.append('  </details>')
            out.append('  </div>')
        elif kind == "ways":
            out.append('  <div class="ways">')
            for name, body in b[1]:
                out.append(para(cid, nxt(), f'<strong class="way-name">{esc(name)}</strong> {body}', "way"))
            out.append('  </div>')
        elif kind == "practice":
            out.append(para(cid, nxt(), f'<span class="try-label">Practice</span> {b[1]}', "box practice"))
        elif kind == "plugin":
            out.append(para(cid, nxt(), f'<span class="try-label">With the plugin</span> {b[1]}', "box plugin"))
    out.append("</section>")
    return "\n".join(out), n


def page(title, body, prev=None, nxt=None, main_cls=None):
    links = []
    if prev:
        links.append(f'<link rel="prev" href="{prev}">')
    if nxt:
        links.append(f'<link rel="next" href="{nxt}">')
    m = f' class="{main_cls}"' if main_cls else ""
    return f"""<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="book.css">
{chr(10).join(links)}
<script src="liber.js" defer></script>
<script src="try.js" defer></script>
</head>
<body>
<main{m}>
{body}
</main>
</body>
</html>
"""


def nav(prev, nxt, where):
    p = f'<a href="{prev}" rel="prev">‹ Previous</a>' if prev else "<span></span>"
    q = f'<a href="{nxt}" rel="next">Next ›</a>' if nxt else "<span></span>"
    return f'<nav class="chapter-nav {where}" aria-label="Chapters">{p}<a href="index.html">Contents</a>{q}</nav>'


def words(s):
    return len(re.sub(r"<[^>]+>", " ", s).split())


def main():
    os.makedirs(os.path.join(OUT, "practice"), exist_ok=True)
    chapters_meta = []
    files = [c["file"] for c in CHAPTERS]
    for i, ch in enumerate(CHAPTERS):
        body, _ = render(ch, i)
        prev = files[i - 1] if i else "contents.html"
        nxt = files[i + 1] if i + 1 < len(files) else None
        doc = page(f'{ch["label"]}: {ch["sub"]} · {TITLE}', body, prev, nxt)
        doc = doc.replace("<main>", nav(prev, nxt, "top") + "\n<main>").replace("</main>", "</main>\n" + nav(prev, nxt, "bottom"))
        open(os.path.join(OUT, ch["file"]), "w").write(doc)
        chapters_meta.append({"file": ch["file"], "title": ch["label"], "subtitle": ch["sub"], "words": words(body)})

    toc = "\n".join(
        f'    <li><a href="{c["file"]}"><span class="toc-title">{esc(c["label"])}</span> <span class="toc-sub">{esc(c["sub"])}</span></a></li>'
        for c in CHAPTERS)
    soon = "\n".join(f'    <li class="toc-soon"><span class="toc-title">Lesson {k}</span> <span class="toc-sub">{esc(t)}</span></li>' for k, t in [
        (2, "When the first answer isn’t right"), (3, "Show, don’t describe"), (4, "Talk it through: voice"),
        (5, "Set it up once: Projects"), (6, "Hand off a task: Cowork"), (7, "Let it use the web: Claude in Chrome")])
    title_body = f"""<div class="flow">
<header class="book-head">
  <img class="cover" src="images/cover.jpg" width="1200" height="1800" alt="{esc(TITLE)}: {esc(SUBTITLE)}">
  <h1 class="book-title">{esc(TITLE)}</h1>
  <p class="book-subtitle">{esc(SUBTITLE)}</p>
  <p class="book-author">Written by Claude (AI), edited by Sideways</p>
  <p class="book-meta">Pilot edition · December 2026 · <span class="ai-flag">AI-written</span></p>
  <p><a class="start" href="ch-001.html">Start reading</a></p>
  <p class="extras-links"><a href="rights.html">Rights Page</a><a href="contents.html">Contents</a></p>
</header>
</div>"""
    open(os.path.join(OUT, "index.html"), "w").write(page(TITLE, title_body, None, "rights.html", "title-page"))

    contents = f"""<div class="flow extra book-page contents-page" id="contents">
<h1 class="extra-title">Contents</h1>
<nav class="toc" aria-label="Contents">
  <ol class="toc-list">
{toc}
{soon}
  </ol>
</nav>
<p class="toc-note">This pilot has the opening and Lesson 1. The lessons in gray are planned.</p>
</div>"""
    open(os.path.join(OUT, "contents.html"), "w").write(page(f"Contents · {TITLE}", contents, "rights.html", "ch-001.html"))

    rights = f"""<div class="flow extra book-page rights-page rights" id="rights">
<h1 class="extra-title">Rights Page</h1>
  <p><strong>Edition.</strong> <cite>{esc(TITLE)}: {esc(SUBTITLE)}</cite>. The Sideways pilot edition, December 20, 2026. A Liber ebook.</p>
  <p><strong>Publisher.</strong> Published by Sideways, <a href="https://sideways.com">sideways.com</a>.</p>
  <p><strong>Text.</strong> An original work, written for Sideways.</p>
  <p><strong>Rights.</strong> Copyright 2026 Sideways. All rights reserved for the pilot; terms for the finished book are not yet set.</p>
  <p><strong>This edition.</strong> Layout and styling are by the Liber contributors. Claude is a product of Anthropic. This book is written for people who use Claude and is not made or endorsed by Anthropic.</p>
  <p><strong>Made with AI.</strong> Claude, an AI made by Anthropic, wrote the text, the sample requests and answers, the glossary, the practice files, and the plugin’s lessons. A person at Sideways edited them. The “What you get” lines describe the kind of answer each request gets; they are not quoted from a real chat, and your answers will differ.</p>
  <p><strong>Sources.</strong> Written from Claude’s own documentation and our use of Claude, December 2026. Claude changes often; we update the book and the plugin when it does.</p>
  <p><strong>Language.</strong> American English.</p>
  <p><strong>Corrections.</strong> Found a mistake, or a step that no longer matches Claude? Tell us at <a href="https://github.com/liberfree-org/liber/issues">github.com/liberfree-org/liber/issues</a>.</p>
  <p><strong>Liber.</strong> Plain web pages you can read in any browser, keep forever, and share freely. No app, no account, no DRM. Every paragraph has a permanent address: tap <strong>Share</strong> to send a link that opens at that exact line. <a href="https://liberfree.org">liberfree.org</a></p>
  <p class="rights-id">{BOOK_ID} · edition {EDITION}</p>
</div>"""
    open(os.path.join(OUT, "rights.html"), "w").write(page(f"Rights Page · {TITLE}", rights, "index.html", "contents.html"))

    glossary = {
        "liber-layer": "0.1", "kind": "wiki", "id": "glossary", "title": "Glossary",
        "description": "Claude’s words, like Project, Cowork, and plugin, explained where they appear.",
        "by": "Glossary written by Claude (AI) for this book. Not yet reviewed by a person.",
        "ai": True, "licence": "all-rights-reserved",
        "items": [{"id": i, "name": nm, "names": ns, "about": ab} for i, nm, ns, ab in GLOSSARY],
    }
    if GLOSSARY_ON:
        os.makedirs(os.path.join(OUT, "layers"), exist_ok=True)
        json.dump(glossary, open(os.path.join(OUT, "layers", "glossary.json"), "w"), ensure_ascii=False, indent=1)

    book = {
        "liber": "0.1", "id": BOOK_ID, "title": TITLE, "subtitle": SUBTITLE,
        "authors": [{"name": "Claude (AI)", "role": "author"}, {"name": "Sideways", "role": "editor"}],
        "publisher": "Sideways",
        "language": "en-US", "published": "2026", "edition": EDITION, "fiction": False,
        "rights": "all-rights-reserved",
        "rightsNote": "Original work. Copyright 2026 Sideways. Pilot edition; not for sale.",
        "ai": True,
        "aiNote": "Written by Claude (AI) for Sideways and edited by a person. Sample answers are descriptions, not real chats.",
        "source": "https://github.com/liberfree-org/liber/tree/main/tools/working-with-claude",
        "cover": "images/cover.jpg", "coverArt": None,
        "layers": [] if not GLOSSARY_ON else [{"id": "glossary", "kind": "wiki", "file": "layers/glossary.json", "title": "Glossary",
                    "about": "Claude’s own words, like Project, Cowork, and plugin, explained where they appear.", "ai": True, "on": False}],
        "extras": [{"file": "rights.html", "title": "Rights Page"}, {"file": "contents.html", "title": "Contents"}],
        "chapters": chapters_meta,
        "companion": {"kind": "claude-plugin", "name": "working-with-claude", "about": "A Claude plugin with one lesson per chapter and a coach."},
    }
    json.dump(book, open(os.path.join(OUT, "book.json"), "w"), ensure_ascii=False, indent=1)
    static = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
    for root, _, fs in os.walk(static):
        for f in fs:
            src = os.path.join(root, f)
            dst = os.path.join(OUT, os.path.relpath(src, static))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            open(dst, "wb").write(open(src, "rb").read())
    # The plugin, zipped as a .plugin file inside the book: buy the book, get the plugin.
    import zipfile
    plug = os.path.join(REPO, "plugins", "working-with-claude")
    os.makedirs(os.path.join(OUT, "plugin"), exist_ok=True)
    with zipfile.ZipFile(os.path.join(OUT, "plugin", "working-with-claude.plugin"), "w", zipfile.ZIP_DEFLATED) as z:
        for root, _, fs in sorted(os.walk(plug)):
            for f in sorted(fs):
                src = os.path.join(root, f)
                zi = zipfile.ZipInfo(os.path.relpath(src, plug), (2026, 12, 20, 0, 0, 0))
                zi.compress_type = zipfile.ZIP_DEFLATED
                z.writestr(zi, open(src, "rb").read())
    print(f"wrote {OUT}: {len(CHAPTERS)} chapters, {sum(c['words'] for c in chapters_meta)} words")


if __name__ == "__main__":
    main()
