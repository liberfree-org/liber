"""Mend OCR-garbled day numbers at the start of Ordway's and Gass's entries ("Thursday i6tb." -> "Thursday 16th.").

The day comes from the entry's own <section class="day" id="dYYYY-MM-DD">, so nothing is guessed. Only the token right
after the weekday in an entry's first paragraph is touched; a well-formed number (16th, 22d) is left alone. Edits text in
place: paragraph IDs do not change. Run from the repo root: python3 tools/the-journals-of-lewis-and-clark/fix_ordinals.py
"""
import glob, re

BOOK = "books/the-journals-of-lewis-and-clark"
DAYS = "Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday"
GOOD = re.compile(r"\d{1,2}(st|nd|rd|th|d)$")


def ordinal(n):
    return f"{n}{'th' if 10 <= n % 100 <= 20 else {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th')}"


def fix_entry(day, m):
    head, body = m.group(1), m.group(2)
    def first_p(pm):
        def word(wm):
            tok, punct = wm.group(2), wm.group(3)
            if GOOD.match(tok) or tok == str(day) or not re.search(r"[\d\\$^/&;]", tok):
                return wm.group(0)
            return f"{wm.group(1)} {ordinal(day)}{punct}"
        return pm.group(1) + re.sub(rf"^({DAYS})\s+(\d{{1,2}}\s(?:st|nd|rd|th|d)\b|\d\s[%$\\^/&;]\S*?|\S+?)(\.?)(?=\s|$)", word, pm.group(2), count=1) + pm.group(3)
    return head + re.sub(r"(<p[^>]*>)(.*?)(</p>)", first_p, body, count=1, flags=re.S)


def main():
    changed = 0
    for f in sorted(glob.glob(f"{BOOK}/ch-*.html")):
        s = open(f, encoding="utf-8").read()
        parts = re.split(r'(<section class="day" id="d\d{4}-\d{2}-(\d{2})")', s)
        out = [parts[0]]
        for i in range(1, len(parts), 3):
            day, chunk = int(parts[i + 1]), parts[i + 2]
            new = re.sub(r'(<article class="entry" data-who="(?:ordway|gass)">)(.*?</article>)',
                         lambda m: fix_entry(day, m), chunk, flags=re.S)
            changed += new != chunk
            out += [parts[i], new]
        t = "".join(out)
        if t != s:
            open(f, "w", encoding="utf-8").write(t)
    print("days mended:", changed)


if __name__ == "__main__":
    main()
