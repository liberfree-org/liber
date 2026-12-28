#!/usr/bin/env python3
"""Line a LibriVox recording up with a Liber book, paragraph by paragraph, whatever the sections.

Usage: python3 tools/audio/align.py <slug> <words-dir>
  tools/<slug>/audio.json   the recording (tools/audio/librivox.py)
  <words-dir>/s-NNN.json    word times for section NNN (tools/audio/transcribe.py)
Writes books/<slug>/layers/audio.json and books/<slug>/layers/audio/ch-NNN.json, and prints a report.

LibriVox sections rarely match a book's chapters one to one: two chapters can share a file, or a
long chapter can run over two. So the whole book is matched to the whole recording first, using
word runs that occur once in each (anchors), then each chapter is matched word by word inside its
stretch of the recording (difflib). A chapter becomes one or more segments: {src, from, to}.
Item times ("t") count seconds from the start of the chapter's first segment, across segments.
Chapters the reader did not record (a preface, a part title) get no entry.
An anthology's audio.json can join several recordings (librivox.py --add): each section says which
("rec"), the layer lists them in "recordings" and each chapter says whose it is ("rec").
MIT licence. Python 3 standard library only.
"""
import bisect
import difflib
import html
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

BLOCK_ID = re.compile(r"^c\d{3}-(h\w*|p\d+)$")
WORD_SECONDS = 0.33
N = 5  # anchor length in words

NUMS = {"1": "one", "2": "two", "3": "three", "4": "four", "5": "five", "6": "six", "7": "seven",
        "8": "eight", "9": "nine", "10": "ten"}


def tokens(text):
    text = html.unescape(text).lower()
    text = text.replace("’", "").replace("'", "").replace("⁠", "").replace("&", " and ")
    text = re.sub(r"(?<=\w)[-‐‑](?=\w)", "", text)          # to-morrow -> tomorrow
    return [NUMS.get(w, w) for w in re.findall(r"[a-z0-9]+", text)]


class Blocks(HTMLParser):
    """Outermost elements with a paragraph or heading ID, with their text. Notes marks are skipped.
    names=False also skips the speaker's name at the head of a speech: a full cast doesn't read it out."""

    def __init__(self, names=True):
        super().__init__(convert_charrefs=True)
        self.names = names
        self.blocks, self.depth, self.skip = [], 0, 0

    VOID = {"br", "img", "hr", "wbr", "input", "meta", "link", "source", "col", "area", "embed", "track"}

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in self.VOID:
            return
        if self.depth:
            self.depth += 1
        elif BLOCK_ID.match(a.get("id") or ""):
            self.blocks.append([a["id"], ""])
            self.speech = "speech" in (a.get("class") or "").split()
            self.depth = 1
        if self.skip:
            self.skip += 1
        elif self.depth and tag == "a" and ("noteref" in (a.get("class") or "") or a.get("epub:type") == "noteref"):
            self.skip = 1
        elif (self.depth and not self.names and tag == "b" and "persona" in (a.get("class") or "").split()
              and not self.blocks[-1][1].strip() and self.speech):
            self.skip = 1

    def handle_endtag(self, tag):
        if self.skip:
            self.skip -= 1
        if self.depth:
            self.depth -= 1

    def handle_startendtag(self, tag, attrs):
        pass

    def handle_data(self, data):
        if self.depth and not self.skip:
            self.blocks[-1][1] += data + " "


def chapter_blocks(path, names=True):
    p = Blocks(names)
    p.feed(path.read_text(encoding="utf-8"))
    return [(bid, tokens(text)) for bid, text in p.blocks]


def lis(pairs):
    """Longest chain of (book, asr) anchors increasing in both."""
    pairs.sort()
    tails, idx, prev = [], [], [-1] * len(pairs)
    for i, (_, a) in enumerate(pairs):
        k = bisect.bisect_left(tails, a)
        if k == len(tails):
            tails.append(a); idx.append(i)
        else:
            tails[k] = a; idx[k] = i
        prev[i] = idx[k - 1] if k else -1
    out, i = [], idx[-1] if idx else -1
    while i >= 0:
        out.append(pairs[i]); i = prev[i]
    return out[::-1]


def grams(seq):
    seen = {}
    for i in range(len(seq) - N + 1):
        g = tuple(seq[i:i + N])
        seen[g] = -1 if g in seen else i
    return {g: i for g, i in seen.items() if i >= 0}


def main():
    slug, words_dir = sys.argv[1], Path(sys.argv[2])
    book_dir = Path("books") / slug
    rec = json.loads((Path("tools") / slug / "audio.json").read_text(encoding="utf-8"))
    manifest = json.loads((book_dir / "book.json").read_text(encoding="utf-8"))

    # The recording as one stream: global time = section offset + time in section.
    offs, asr, atime, sec_of = [], [], [], []
    total = 0.0
    sections = rec["sections"]
    for s in sections:
        f = words_dir / f"s-{s['n']:03d}.json"
        data = json.loads(f.read_text()) if f.exists() else {"duration": s["duration"], "words": []}
        s["_dur"] = data["duration"] or s["duration"]
        offs.append(total)
        for w, st, _e in data["words"]:
            for t in tokens(w):
                asr.append(t); atime.append(total + st); sec_of.append(len(offs) - 1)
        total += s["_dur"]
    missing = [s["n"] for s in sections if not (words_dir / f"s-{s['n']:03d}.json").exists()]

    # The book as one stream.
    chapters, book = [], []
    for ch in manifest["chapters"]:
        bl = chapter_blocks(book_dir / ch["file"], rec.get("speaker_names", True))
        start = len(book)
        starts = []
        for bid, tk in bl:
            starts.append(len(book)); book += tk
        chapters.append({"file": ch["file"], "blocks": bl, "starts": starts, "b0": start, "b1": len(book)})

    bg, ag = grams(book), grams(asr)
    chain = lis([(bg[g], ag[g]) for g in bg.keys() & ag.keys()])
    cb = [b for b, _ in chain]

    def asr_at(bpos):
        """Where in the transcript a book word should be, from the nearest anchors."""
        k = bisect.bisect_left(cb, bpos)
        if not chain:
            return 0
        if k == 0:
            return max(0, chain[0][1] - (chain[0][0] - bpos))
        if k >= len(chain):
            return min(len(asr), chain[-1][1] + (bpos - chain[-1][0]))
        (b0, a0), (b1, a1) = chain[k - 1], chain[k]
        return int(a0 + (a1 - a0) * (bpos - b0) / max(1, b1 - b0))

    def anchors_in(b0, b1):
        return bisect.bisect_left(cb, b1) - bisect.bisect_left(cb, b0)

    results, report, prev_end = [], [], 0.0
    for ci, ch in enumerate(chapters):
        n_words = ch["b1"] - ch["b0"]
        n_anchor = anchors_in(ch["b0"], ch["b1"])
        if n_words == 0 or n_anchor < max(2, n_words // 400):
            ch["skip"] = f"not recorded ({n_anchor} anchors, {n_words} words)"
            continue
        a0 = max(0, asr_at(ch["b0"]) - 60)
        a1 = min(len(asr), asr_at(ch["b1"]) + 60)
        bk = book[ch["b0"]:ch["b1"]]
        sm = difflib.SequenceMatcher(None, bk, asr[a0:a1], autojunk=False)
        hit = {}
        for a, b, n in sm.get_matching_blocks():
            # Keep runs of 3+ words that sit where the anchors say they should (no stray matches).
            if n >= 3 and abs(a0 + b - asr_at(ch["b0"] + a)) < 80:
                for k in range(n):
                    if atime[a0 + b + k] >= prev_end:   # never before the last chapter ended
                        hit[a + k] = a0 + b + k
        times = []
        for i, (bid, tk) in enumerate(ch["blocks"]):
            s = ch["starts"][i] - ch["b0"]
            e = (ch["starts"][i + 1] if i + 1 < len(ch["blocks"]) else ch["b1"]) - ch["b0"]
            t = None
            for k in range(s, min(e, s + 12)):
                if k in hit:
                    t = atime[hit[k]] - (k - s) * WORD_SECONDS
                    break
            times.append([bid, t, s])
        last = -1.0
        for row in times:                      # keep times in order
            if row[1] is not None and row[1] < last:
                row[1] = None
            if row[1] is not None:
                last = row[1]
        # Ends by book order, not by time: a stray match in the next file's announcement must not count.
        first_t, end_t = (atime[hit[min(hit)]], atime[hit[max(hit)]] + 0.6) if hit else (0.0, 0.0)
        known = [i for i, r in enumerate(times) if r[1] is not None]
        for i, r in enumerate(times):          # fill gaps by word count between known neighbours
            if r[1] is not None:
                continue
            before = max([k for k in known if k < i], default=None)
            after = min([k for k in known if k > i], default=None)
            if before is None and after is not None:   # opening lines the transcript missed: count back
                r[1] = times[after][1] - (times[after][2] - r[2]) * WORD_SECONDS
                continue
            t0, w0 = (times[before][1], times[before][2]) if before is not None else (first_t, 0)
            t1, w1 = (times[after][1], times[after][2]) if after is not None else (end_t, len(bk))
            r[1] = t0 + (t1 - t0) * ((r[2] - w0) / max(1, w1 - w0))
        ch["times"] = times
        ch["end"] = end_t
        ch["matched"] = len(hit) / max(1, len(bk))
        prev_end = end_t - 0.6
        results.append(ci)

    def section_at(g):
        return max(0, bisect.bisect_right(offs, g + 1e-6) - 1)

    layer_ch = {}
    rec_of = {x["src"]: x.get("rec", 0) for x in sections}
    (book_dir / "layers" / "audio").mkdir(parents=True, exist_ok=True)
    # Where each chapter starts: at the top of its file (keeping the LibriVox announcement) when
    # no earlier chapter is read in that file, else just before its first paragraph.
    starts = []
    for j, ci in enumerate(results):
        ch = chapters[ci]
        g0 = ch["times"][0][1]
        s0 = section_at(g0)
        prev = chapters[results[j - 1]] if j else None
        prev_last = prev["times"][-1][1] if prev else -1.0
        starts.append(offs[s0] if prev_last < offs[s0] else max(offs[s0], prev_last + 0.5, g0 - 0.6))
    for j, ci in enumerate(results):
        ch = chapters[ci]
        start = starts[j]
        s_last = section_at(max(ch["times"][-1][1], start))
        # It ends where the next chapter starts, or with its last file if the next one isn't close.
        if j + 1 < len(results) and section_at(starts[j + 1]) <= s_last + 1:
            stop = starts[j + 1]
        else:
            stop = offs[s_last] + sections[s_last]["_dur"]
        ch["end"] = stop
        segs, k = [], section_at(start)
        while k < len(sections) and offs[k] < stop - 0.5:
            f0 = max(start, offs[k]) - offs[k]
            f1 = min(stop, offs[k] + sections[k]["_dur"]) - offs[k]
            if f1 - f0 > 0.5:
                segs.append({"src": sections[k]["src"], "from": round(f0, 2), "to": round(f1, 2), "_g": offs[k] + f0})
            k += 1
        virt, items = 0.0, []
        bounds = []
        for sg in segs:
            bounds.append((sg["_g"], sg["_g"] + sg["to"] - sg["from"], virt))
            virt += sg["to"] - sg["from"]

        def to_virtual(g):
            for g0_, g1_, v in bounds:
                if g < g1_:
                    return v + max(0.0, g - g0_)
            return virt

        for bid, t, _ in ch["times"]:
            items.append({"at": bid, "t": round(max(0.0, to_virtual(t)), 2)})
        if not segs:            # nothing of this chapter was found in the recording
            report.append(f"{ch['file']}: not recorded (no stretch of the recording found)")
            continue
        if items and items[0]["at"].endswith("-h"):
            items[0]["t"] = 0.0
        name = "layers/audio/" + ch["file"].replace(".html", ".json")
        (book_dir / name).write_text(json.dumps({"items": items, "end": round(min(virt, to_virtual(ch["end"]) + 1.0), 2)},
                                                separators=(",", ":")) + "\n", encoding="utf-8")
        for sg in segs:
            del sg["_g"]
        layer_ch[ch["file"]] = {"src": segs[0]["src"], "segments": segs, "duration": round(virt, 2),
                                "file": name, "matched": round(ch["matched"], 3)}
        if "recordings" in rec:
            layer_ch[ch["file"]]["rec"] = rec_of[segs[0]["src"]]
        nums = {x["src"]: x["n"] for x in sections}
        report.append(f"{ch['file']}: {len(items)} blocks, {ch['matched']:.0%} matched, {virt/60:.1f} min, "
                      f"section {', '.join(str(nums[sg['src']]) for sg in segs)}")
    # Second chance for a chapter read out of order (say, verses the reader recorded before the
    # preface): match it alone against each file no chapter used.
    used_n = {x["n"] for c in layer_ch.values() for x in sections for sg in c["segments"] if sg["src"] == x["src"]}
    for ch in chapters:
        if "skip" not in ch or ch["b1"] - ch["b0"] < 50:
            continue
        bk = book[ch["b0"]:ch["b1"]]
        best = None
        for k, sec in enumerate(sections):
            if sec["n"] in used_n:
                continue
            idx = [i for i in range(len(asr)) if sec_of[i] == k]
            if not idx:
                continue
            sm = difflib.SequenceMatcher(None, bk, asr[idx[0]:idx[-1] + 1], autojunk=False)
            score = sum(n for _, _, n in sm.get_matching_blocks() if n >= 3) / len(bk)
            if score > 0.6 and (not best or score > best[0]):
                best = (score, k, sm, idx[0])
        if not best:
            continue
        score, k, sm, base = best
        hit = {a + i: base + b + i for a, b, n in sm.get_matching_blocks() if n >= 3 for i in range(n)}
        items, last = [], 0.0
        for i, (bid, _tk) in enumerate(ch["blocks"]):
            s_ = ch["starts"][i] - ch["b0"]
            e_ = (ch["starts"][i + 1] if i + 1 < len(ch["blocks"]) else ch["b1"]) - ch["b0"]
            t = next((atime[hit[q]] - offs[k] - (q - s_) * WORD_SECONDS for q in range(s_, min(e_, s_ + 12)) if q in hit), None)
            last = max(last, t if t is not None else last)
            items.append({"at": bid, "t": round(max(0.0, last), 2)})
        if items and items[0]["at"].endswith("-h"):
            items[0]["t"] = 0.0
        dur = sections[k]["_dur"]
        name = "layers/audio/" + ch["file"].replace(".html", ".json")
        (book_dir / name).write_text(json.dumps({"items": items, "end": round(dur, 2)}, separators=(",", ":")) + "\n", encoding="utf-8")
        layer_ch[ch["file"]] = {"src": sections[k]["src"], "segments": [{"src": sections[k]["src"], "from": 0.0, "to": round(dur, 2)}],
                                "duration": round(dur, 2), "file": name, "matched": round(score, 3)}
        if "recordings" in rec:
            layer_ch[ch["file"]]["rec"] = rec_of[sections[k]["src"]]
        used_n.add(sections[k]["n"])
        report.append(f"{ch['file']}: {len(items)} blocks, {score:.0%} matched, {dur/60:.1f} min, section {sections[k]['n']} (out of order)")
        del ch["skip"]
        ch["matched"] = score
    layer_ch = {c["file"]: layer_ch[c["file"]] for c in chapters if c["file"] in layer_ch}
    for ch in chapters:
        if "skip" in ch:
            report.append(f"{ch['file']}: {ch['skip']}")
    used = {sg["src"] for c in layer_ch.values() for sg in c["segments"]}
    unused = [s["n"] for s in sections if s["src"] not in used]
    words = sum(c["b1"] - c["b0"] for c in chapters if "matched" in c)
    matched = sum(c["matched"] * (c["b1"] - c["b0"]) for c in chapters if "matched" in c) / max(1, words)
    layer = {"liber-layer": "0.1", "id": "audio", "kind": "recording", "reader": rec["reader"],
             "title": rec["recording"], "page": rec.get("page", ""), "archive": rec.get("archive", ""), "rights": rec["rights"]}
    # A recording not from LibriVox names its source (or "" for none) and its licence; the reader credits them.
    for k in ("source", "licence", "licenceUrl"):
        if k in rec:
            layer[k] = rec[k]
    layer.update({"aligned": "Timings found by matching a faster-whisper transcript to the text (tools/audio/align.py).",
                  "chapters": layer_ch})
    if len(rec.get("readers", [])) > 1:
        layer["readers"] = rec["readers"]
    if "recordings" in rec:
        layer["recordings"] = [{"reader": r["reader"], "title": r["recording"], "page": r["page"], "archive": r.get("archive", "")}
                               for r in rec["recordings"]]
    (book_dir / "layers" / "audio.json").write_text(json.dumps(layer, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    summary = (f"{slug}: {len(layer_ch)}/{len(chapters)} chapters with audio, {matched:.0%} of words matched, "
               f"{len(chain)} anchors; sections unused: {unused or 'none'}; transcripts missing: {missing or 'none'}")
    out = Path("tools") / slug / "audio-report.txt"
    out.write_text(summary + "\n" + "\n".join(report) + "\n", encoding="utf-8")
    print(summary)


if __name__ == "__main__":
    main()
