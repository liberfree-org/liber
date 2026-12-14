"""Cut other journal-keepers' diaries (archive.org OCR text) into dated entries.

  python3 -I tools/the-journals-of-lewis-and-clark/voices.py ordway <ocr.txt> [from] [to]
  python3 -I tools/the-journals-of-lewis-and-clark/voices.py gass   <ocr.txt> [from] [to]

ordway: Quaife (ed.), The Journals of Captain Meriwether Lewis and Sergeant John Ordway (1916),
        archive.org journalsofcaptai00lewirich.
gass:   Gass, Journal of the Lewis and Clark Expedition (1811 text, Hosmer reprint 1904),
        archive.org journaloflewiscl00gassuoft.
Editors' footnotes, running heads and page numbers are dropped. Days are found by weekday
names in sequence, so OCR slips in day numbers ("ist", "318t") do not matter.
Writes voices/<who>.json: [{date, paras}].
"""
import datetime, json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
WD = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
MON = {m: i + 1 for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}
HEAD = re.compile(r"^(" + "|".join(WD) + r")\b[\s,.]+(\S{1,6})\s*(.*)$", re.I)
ALT = re.compile(r"^((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?)\s+(\S{1,6})\s+(" + "|".join(WD) + r")\b\s*(.*)$", re.I)
ALT2 = re.compile(r"^(" + "|".join(WD) + r")\s+((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?)\s+(?:the\s+)?(\S{1,6})\s*(.*)$", re.I)
PAGE = re.compile(r"^\s*\d{1,4}\s*$")
RUN = re.compile(r"(JOURNAL|ORD\s?WAY|GASS)", re.I)


def clean_lines(text, who):
    out, foot = [], False
    prev_blank = True
    for ln in text.split("\n"):
        s = re.sub(r"\s+", " ", ln).strip()
        if PAGE.match(s) or (s and s.upper() == s and RUN.search(s)) or re.match(r"^\d{4}\]?\s+[A-Z' ]+JOURNAL", s) or re.match(r"^[A-Z' ]*JOURNAL\s+\d+$", s) \
                or re.match(r"^\d{1,4}\s+[A-Z][A-Z' .]{8,}", s) or re.search(r"[A-Z][A-Z' .]{8,}\s+\d{1,4}$", s):
            foot = False; out.append(""); prev_blank = True; continue
        if not s:
            out.append(""); prev_blank = True; continue
        if prev_blank and re.match(r"^[1-9]\d?\s+[A-Z\"(]", s):
            foot = True
        if not foot:
            out.append(s)
        prev_blank = False
    return out


def parse(text, who, d0, d1):
    lines = clean_lines(text, who)
    entries, cur, prev = [], None, None
    for s in lines:
        a = ALT.match(s)
        if a:  # "May 21st Tuesday 1805." -> "Tuesday 21st May 1805."
            s = f"{a.group(3)} {a.group(2)} {a.group(1)} {a.group(4)}"
        b = ALT2.match(s)
        if b:  # "Tuesday May 15th 1804." -> "Tuesday 15th May 1804."
            s = f"{b.group(1)} {b.group(3)} {b.group(2)} {b.group(4)}"
        m = HEAD.match(s)
        hit = None
        if m:
            wd = WD.index(m.group(1).lower())
            rest = m.group(3).lower()
            mm = re.search(r"\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(?:the\s+)?(18\d\d)", rest)
            num = re.sub(r"[^0-9]", "", m.group(2).replace("i", "1").replace("l", "1").replace("I", "1"))
            explicit = False
            if mm and num:
                try:
                    cand = datetime.date(int(mm.group(2)), MON[mm.group(1)], int(num))
                    if cand.weekday() == wd or prev is None: hit = cand; explicit = True
                except ValueError:
                    pass
            if hit is None and prev is not None:
                for k in range(1, 6):
                    c = prev + datetime.timedelta(days=k)
                    if c.weekday() == wd:
                        hit = c; break
            if hit is not None and prev is not None and not (prev < hit <= prev + datetime.timedelta(days=60 if explicit else 6)):
                hit = None
        if hit:
            prev = hit
            cur = {"date": hit.isoformat(), "lines": [m.group(0)]}
            entries.append(cur)
        elif cur is not None:
            cur["lines"].append(s)
    res = []
    for e in entries:
        if not (d0 <= e["date"] <= d1): continue
        paras, buf = [], []
        for s in e["lines"] + [""]:
            if s:
                buf.append(s)
            elif buf:
                paras.append(buf); buf = []
        txt = []
        for p in paras:
            t = ""
            for s in p:
                if t.endswith("-") and s[:1].islower(): t = t[:-1] + s
                else: t = (t + " " + s).strip()
            t = re.sub(r"(?<=[A-Za-z.,;:\]])[1-9](?=[\s.,;]|$)", "", t)  # footnote markers
            t = re.sub(r"\s+", " ", t).strip()
            if t: txt.append(t)
        # a paragraph broken only by a page turn: join when the first doesn't end a sentence
        merged = []
        for t in txt:
            if merged and not re.search(r"[.!?:\"']$", merged[-1]) and t[:1].islower():
                merged[-1] += " " + t
            else:
                merged.append(t)
        res.append({"date": e["date"], "paras": merged})
    return res


if __name__ == "__main__":
    who, src = sys.argv[1], sys.argv[2]
    d0 = sys.argv[3] if len(sys.argv) > 3 else "1804-05-14"
    d1 = sys.argv[4] if len(sys.argv) > 4 else "1806-09-26"
    text = Path(src).read_text(encoding="utf-8", errors="replace")
    if who == "gass":  # the journal proper starts at the first dated day
        text = text[text.find("Monday 14th") if "Monday 14th" in text else 0:]
    res = parse(text, who, d0, d1)
    (HERE / "voices").mkdir(exist_ok=True)
    (HERE / "voices" / f"{who}.json").write_text(json.dumps(res, indent=1, ensure_ascii=False), encoding="utf-8")
    dates = [r["date"] for r in res]
    print(who, len(res), "entries", dates[:1], dates[-1:], "words", sum(len(" ".join(r["paras"]).split()) for r in res))
