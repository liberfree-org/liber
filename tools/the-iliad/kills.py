#!/usr/bin/env python3
"""Build books/the-iliad/kills.html, "Who kills whom", from kills.json.

    python3 tools/the-iliad/kills.py

"kills" rows: [killer, victim, how, paragraph, side of the victim (A Greek, T Trojan), how many people the row stands
for]. "wounds" rows: [who, whom, book.line or paragraph, how]. No script: the chart is plain HTML and CSS, and each
Book's list carries data-ch, so the reader hides the Books you have not reached.

Licence: MIT (see LICENSE).
"""
import json
import sys
from collections import Counter, OrderedDict
from html import escape as esc
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "homer"))
from diagram import Book, page  # noqa: E402

ROMAN = "I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX XXI XXII XXIII XXIV".split()
CSS = """
.k { --greek: #2f6f9f; --trojan: #b4552d; max-width: 44rem; margin: 0 auto; }
html[data-theme="dark"] .k { --greek: #7db8e0; --trojan: #f0a078; }
@media (prefers-color-scheme: dark) { html:not([data-theme]) .k { --greek: #7db8e0; --trojan: #f0a078; } }
.k h2 { font-weight: normal; font-size: 1.15rem; border-bottom: 1px solid var(--rule); margin-top: 2rem; }
.k .tot { font: 0.95rem/1.5 var(--sans); }
.k .bars { list-style: none; padding: 0; font: 0.85rem var(--sans); }
.k .bars li { display: grid; grid-template-columns: 9.5rem 1fr; gap: 0.6rem; align-items: center; margin: 0.22rem 0; }
.k .bars span:first-child { text-align: right; }
.k .bars b { font-weight: 600; margin-left: 0.4rem; }
.k .bar { display: inline-block; height: 0.95rem; border-radius: 0 4px 4px 0; vertical-align: -0.15rem; background: var(--greek); }
.k .bar.T { background: var(--trojan); }
.k .key { font: 0.82rem var(--sans); color: var(--muted); }
.k .key i { display: inline-block; width: 0.9rem; height: 0.9rem; border-radius: 3px; margin: 0 0.35rem 0 0.8rem; vertical-align: -0.1rem; background: var(--greek); }
.k .key i.T { background: var(--trojan); }
.k ul.list { list-style: none; padding: 0; font-size: 0.95em; }
.k ul.list li { padding: 0.35rem 0 0.35rem 0.8rem; border-left: 3px solid var(--greek); margin: 0.3rem 0; }
.k ul.list li.T { border-left-color: var(--trojan); }
.k ul.list small { color: var(--muted); }
"""
GODS = {"Mars", "Mars and Hector"}


def main():
    d = json.loads((HERE / "kills.json").read_text(encoding="utf-8"))
    book = Book("the-iliad")
    text = book.text if isinstance(getattr(book, "text", None), dict) else {}
    score, side, lost = Counter(), {}, Counter()
    books = OrderedDict()
    for who, whom, how, pid, s, n in d["kills"]:
        if text and pid not in text:
            sys.exit(f"no paragraph {pid}: {who}, {whom}")
        score[who] += n
        side[who] = "A" if s == "T" else "T"
        lost[s] += n
        group = books.setdefault(int(pid[1:4]), OrderedDict()).setdefault((who, side[who]), [])
        group.append((whom, how, pid))
    top = [(w, n) for w, n in score.most_common() if n > 1]
    most = top[0][1]
    ones = [w for w, n in score.items() if n == 1]
    out = [f'<div class="k">\n<p class="tot">Homer gives a name, or a count, to {sum(lost.values())} killings: '
           f'{lost["T"]} Trojans and their allies, and {lost["A"]} Greeks.</p>',
           '<h2>Who kills the most</h2>\n<p class="key">Killers: <i></i>Greek <i class="T"></i>Trojan or on Troy’s side</p>\n<ul class="bars">']
    for w, n in top:
        out.append(f'<li><span>{esc(w)}</span><span><span class="bar {side[w]}" style="width:{n / most * 82:.1f}%"></span><b>{n}</b></span></li>')
    out.append(f'</ul>\n<p class="key">One each: {esc(", ".join(sorted(ones)))}.</p>')
    out.append('<p class="key">Achilles’s count takes in the twelve young Trojans he kills at the pyre, and Diomed’s the Thracians he kills asleep. '
               'Patroclus also kills twenty-seven men in three rushes in Book XVI whom Homer does not name; they are not counted. Six more fall to Mars and Hector together.</p>')
    for ch, groups in books.items():
        out.append(f'<section data-ch="{ch}"><h2>Book {ROMAN[ch - 1]}</h2>\n<ul class="list">')
        for (who, s), dead in groups.items():
            items = ", ".join(f'<a href="ch-{ch:03d}.html#{pid}">{esc(v)}</a>' + (f" <small>({esc(h)})</small>" if h else "") for v, h, pid in dead)
            out.append(f'<li class="{s}"><strong>{esc(who)}</strong> kills {items}</li>')
        out.append("</ul></section>")
    out.append('<h2>Wounded, but not killed</h2>\n<ul class="list">')
    for who, whom, ref, how in d["wounds"]:
        href = book.line(ref) or sys.exit(f"no passage {ref}")
        ch = int(ref[1:4]) if ref[0] == "c" else int(ref.split(".")[0])
        s = "T" if who in ("Pandarus", "Hector", "Coon", "Paris", "Socus", "Sarpedon", "Asteropaeus") else "A"
        out.append(f'<li class="{s}" data-ch="{ch}"><strong>{esc(who)}</strong> wounds <a href="{href}">{esc(whom)}</a> <small>({esc(how)})</small></li>')
    out.append("</ul>\n</div>")
    page(book, "kills.html", "Who kills whom", "Who kills whom",
         "Every named death in the war, Book by Book, with a link to the place where it happens. Books you have not reached stay hidden.",
         "\n".join(out), d["by"], css=CSS, nxt=("gods.html", "The gods"))
    print(sum(lost.values()), dict(lost), top[:8])


if __name__ == "__main__":
    main()
