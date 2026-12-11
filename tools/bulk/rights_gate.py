#!/usr/bin/env python3
"""Rights gate for the bulk pipeline: decides, per title, whether Liber may publish it.

Usage: python3 tools/bulk/rights_gate.py catalog/candidates.csv [--year 2026] > catalog/rights.csv

Rules (not legal advice; a person signs off on anything not WORLD):
  US public domain   published in or before (year - 96)            -> 1930 for 2026
  Life + 70 (EU/UK and most of the world)
                     every creator whose words or pictures we use (author,
                     translator, illustrator) died in or before (year - 71)
                     -> 1955 for 2026; anonymous works: published before that.
  Liber guardrail    illustrations first published before 1929 only.
  Source             Standard Ebooks: text + metadata only (CC0). Gutenberg:
                     text only, every "Project Gutenberg" mark stripped.

Verdicts:
  WORLD     publish everywhere.
  US-ONLY   PD in the US but not under life+70. Policy (Charlie, 11 Dec 2026): include
            them, flagged; they may still be in copyright in the UK and EU.
  FAIL      not PD in the US (or a living translator with no open licence).
  HOLD      a date is missing: fill it in, then re-run.
Illustrations are judged separately: a title can pass with ill_ok = no (text only).
"""
import csv, sys


def year(v):
    v = (v or "").strip()
    if v in ("", "unknown"):
        return None
    if v in ("anon", "alive"):
        return v
    return int(v)


def judge(r, now):
    us_cut, life_cut = now - 96, now - 71
    notes = []
    pub = year(r["pub"])
    creators = [("author", r["died"]), ("translator", r["t_died"] if r["translator"] else "")]
    if pub is None:
        return "HOLD", "first publication year missing", "no"
    if pub > us_cut:
        return "FAIL", f"published {pub}, after {us_cut}: not yet PD in the US", "no"
    tpub = year(r.get("t_pub"))
    if isinstance(tpub, int) and tpub > us_cut:
        return "FAIL", f"this translation published {tpub}: not PD in the US (find an older one)", "no"
    verdict = "WORLD"
    for role, d in creators:
        d = year(d)
        if role == "translator" and not r["translator"]:
            continue
        if d is None:
            return "HOLD", f"{role} death year missing", "no"
        if d == "alive":
            return "HOLD", f"living {role}: publish only under the {role}'s own open licence", "no"
        if d == "anon":
            if pub > life_cut:
                verdict = "US-ONLY"; notes.append(f"anonymous {role}, published {pub}")
            continue
        if d > life_cut:
            verdict = "US-ONLY"; notes.append(f"{role} died {d}: life+70 runs to {d + 70}")
    ill_ok = "no"
    if r["illustrator"]:
        iy, idied = year(r["ill_year"]), year(r["ill_died"])
        if iy is None or idied is None or idied in ("alive", "anon"):
            notes.append("illustrator dates missing")
        elif iy >= 1929:
            notes.append(f"illustrations {iy}: after the 1929 guardrail")
        elif idied > life_cut:
            notes.append(f"illustrator died {idied}: pictures US-only")
            ill_ok = "us-only"
        else:
            ill_ok = "yes"
    if r.get("special"):
        notes.append(r["special"])
    return verdict, "; ".join(notes) or "clear", ill_ok


def main(path, now=2026):
    rows = list(csv.DictReader(open(path, encoding="utf-8")))
    w = csv.writer(sys.stdout)
    w.writerow(["slug", "verdict", "illustrations", "why"])
    for r in rows:
        v, why, ill = judge(r, now)
        w.writerow([r["slug"], v, ill, why])


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        sys.exit(__doc__)
    main(a[0], int(a[a.index("--year") + 1]) if "--year" in a else 2026)
