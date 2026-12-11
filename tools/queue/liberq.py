#!/usr/bin/env python3
"""The production queue: every Standard Ebooks title with a solo LibriVox reading, made into
an enhanced Liber book, about ten an hour. See tools/queue/README.md.

Usage:
  python3 tools/queue/liberq.py build              # catalog/se-seed.csv -> catalog/queue/queue.csv (ranked)
  python3 tools/queue/liberq.py next N RUN         # claim the next N queued titles for run RUN, print slugs
  python3 tools/queue/liberq.py prep SLUG...       # fetch SE EPUB, convert, style, word check, recording
  python3 tools/queue/liberq.py set SLUG STATUS [REASON]   # queued|building|live|parked|held|audio
  python3 tools/queue/liberq.py feature SLUG F...  # record shipped features (notes people timeline map pictures audio)
  python3 tools/queue/liberq.py status             # counts, and the parked list
  python3 tools/queue/liberq.py log RUN "text"     # append a line to catalog/queue/LOG.md

State lives in catalog/queue/state.json, so any session (or a person) can pick up where the
last one stopped. MIT licence. Python 3 standard library only.
"""
import csv
import datetime
import json
import re
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

Q = Path("catalog/queue")
STATE = Q / "state.json"
WORK = Path("/tmp/liber-queue")
UA = {"User-Agent": "liber-queue-bot (+https://liberfree.org)"}
# Owned by other work: Holmes (its own thread), and anything already in books/ or batches.csv batch 4.
HOLMES = re.compile(r"sherlock|holmes|valley-of-fear|his-last-bow|hound-of-the-baskervilles|sign-of-the-four|study-in-scarlet")


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M")


def load_state():
    return json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}


def save_state(s):
    STATE.write_text(json.dumps(s, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def rows():
    return list(csv.DictReader(open(Q / "queue.csv", encoding="utf-8")))


def build():
    seed = list(csv.DictReader(open("catalog/se-seed.csv", encoding="utf-8")))
    live = {p.name for p in Path("books").iterdir() if p.is_dir()}
    b4 = {r["slug"] for r in csv.DictReader(open("catalog/batches.csv", encoding="utf-8")) if r["batch"] == "4"}
    state = load_state()
    out = []
    for r in seed:
        if not r["lv_solo"].strip() or HOLMES.search(r["slug"]):
            continue
        hooks = set(filter(None, r["hooks"].split("+")))
        audio = "audio" in hooks                         # solo reading of OUR translation
        pics = "pictures" in hooks and r["illustrations"] == "yes"
        mapp = "map" in hooks
        out.append({**{k: r[k] for k in ("slug", "se_repo", "title", "author", "translator", "rights", "rights_note",
                                           "died", "t_died", "illustrator", "ill_died", "pg_ids", "lv_solo", "source_url",
                                           "story_places", "settings", "genres", "abstract", "words")},
                    "audio": int(audio), "pictures": int(pics), "map": int(mapp), "score": r["score"],
                    "skip": "live" if r["slug"] in live else "batch4" if r["slug"] in b4 else ""})
    out.sort(key=lambda x: (-x["audio"], -x["pictures"], -x["map"], -float(x["score"] or 0)))
    for i, x in enumerate(out, 1):
        x["rank"] = i
        st = state.get(x["slug"])
        if x["skip"]:
            state[x["slug"]] = {**(st or {}), "status": "skip", "reason": x["skip"]}
        elif x["rights"] == "HOLD":
            state[x["slug"]] = {**(st or {}), "status": "held", "reason": x["rights_note"]}
        elif x["rights"] not in ("WORLD", "US-ONLY"):
            state[x["slug"]] = {**(st or {}), "status": "parked", "reason": f"rights {x['rights']}: {x['rights_note']}"}
        elif not st or st.get("status") in ("skip",):
            state[x["slug"]] = {"status": "queued"}
    cols = ["rank", "slug", "title", "author", "translator", "audio", "pictures", "map", "score", "rights", "rights_note",
            "skip", "died", "t_died", "illustrator", "ill_died", "pg_ids", "lv_solo", "se_repo", "source_url",
            "story_places", "settings", "genres", "words", "abstract"]
    Q.mkdir(parents=True, exist_ok=True)
    with open(Q / "queue.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(out)
    save_state(state)
    status()


def nxt(n, run):
    state = load_state()
    picked = []
    for r in rows():
        if len(picked) >= int(n):
            break
        if state.get(r["slug"], {}).get("status") == "queued":
            state[r["slug"]] = {"status": "building", "run": run, "updated": now()}
            picked.append(r["slug"])
    save_state(state)
    print(" ".join(picked))


def get(url, binary=False):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=180) as r:
        return r.read() if binary else r.read().decode("utf-8", "replace")


def fetch_epub(row, dest):
    """Standard Ebooks hands out the EPUB after a short-lived token (meta refresh on the download page)."""
    path = urllib.parse.urlparse(row["source_url"]).path.rstrip("/")
    name = row["se_repo"]
    page = get(f"https://standardebooks.org{path}/downloads/{name}.epub")
    m = re.search(r'url=([^"\']+download-token[^"\']+)', page)
    data = get("https://standardebooks.org" + m.group(1).replace("&amp;", "&"), binary=True) if m else page.encode()
    if not data.startswith(b"PK"):
        raise RuntimeError("no EPUB from Standard Ebooks")
    if dest.exists():
        shutil.rmtree(dest)
    (dest / "src").mkdir(parents=True)
    ep = dest / "book.epub"
    ep.write_bytes(data)
    zipfile.ZipFile(ep).extractall(dest / "src")
    return dest


def librivox_id(row):
    """lv_solo is 'Reader https://librivox.org/<page>/'; find the recording's id by title search."""
    url = row["lv_solo"].split()[-1].rstrip("/")
    last = row["author"].split()[-1]
    queries = [("title", row["title"]), ("title", row["title"].split(":")[0]), ("author", last)]
    for field, q in queries:
        api = ("https://librivox.org/api/feed/audiobooks/?format=json&limit=500&fields=%7Bid,url_librivox%7D&"
               + field + "=" + urllib.parse.quote(q))
        try:
            books = json.loads(get(api)).get("books", [])
        except Exception:
            books = []
        for b in books:
            if b.get("url_librivox", "").replace("http://", "https://").rstrip("/") == url.replace("http://", "https://"):
                return b["id"]
    return None


def prep(slugs):
    by = {r["slug"]: r for r in rows()}
    state = load_state()
    for slug in slugs:
        r = by[slug]
        try:
            d = fetch_epub(r, WORK / slug)
            opf = next(d.glob("src/**/content.opf")).read_text(encoding="utf-8")
            lang = (re.search(r"<dc:language>([^<]+)", opf) or [None, "en-GB"])[1]
            authors = [{"name": r["author"], "role": "author"}]
            if r["translator"].strip():
                authors += [{"name": t.strip(), "role": "translator"} for t in r["translator"].split(";")]
            seed = {x["slug"]: x for x in csv.DictReader(open("catalog/se-seed.csv", encoding="utf-8"))}[slug]
            cfg = {"slug": slug, "repo": f"se/{slug}", "title": r["title"], "authors": authors, "language": lang,
                   "published": int(seed["pub"]) if seed["pub"].lstrip("-").isdigit() else seed["pub"],
                   "edition": datetime.date.today().isoformat(), "source": r["source_url"],
                   "rights_check": f"{r['rights']} (rights_gate.py, {datetime.date.today():%d %b %Y})"
                   + (f"; flagged UK/EU risk: {r['rights_note']}" if r["rights"] == "US-ONLY" else "")}
            (Q / "configs").mkdir(parents=True, exist_ok=True)
            (Q / "configs" / f"{slug}.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            book = Path("books") / slug
            if book.exists():
                shutil.rmtree(book)
            run(["python3", "tools/bulk/se_convert.py", str(d), str(book), str(Q / "configs" / f"{slug}.json")])
            shutil.copy("books/pride-and-prejudice/liber.js", book / "liber.js")
            (book / "style.css").write_text(Path("books/pride-and-prejudice/style.css").read_text(encoding="utf-8")
                                            + Path("tools/bulk/shapes.css").read_text(encoding="utf-8"), encoding="utf-8")
            gain = "0.06" if any(g in r["genres"] for g in ("Poetry", "Drama", "Plays")) or int(r["words"] or 0) < 40000 else "0.03"
            run(["python3", "tools/bulk/check_book.py", str(book), str(d)], env={"LIBER_MAX_GAIN": gain})
            msg = "converted"
            if r["audio"] == "1":
                lid = librivox_id(r)
                if lid:
                    run(["python3", "tools/audio/librivox.py", slug, str(lid)])
                    msg += f", recording {lid}"
                else:
                    msg += ", recording not found"
            state[slug] = {**state.get(slug, {}), "status": "building", "updated": now(), "note": msg}
            print(slug, "->", msg)
        except Exception as e:
            state[slug] = {**state.get(slug, {}), "status": "parked", "reason": f"prep: {str(e)[-300:]}", "updated": now()}
            print(slug, "PARKED", str(e)[-300:])
        save_state(state)


def run(cmd, env=None):
    import os
    p = subprocess.run(cmd, capture_output=True, text=True, env={**os.environ, **(env or {})})
    if p.returncode:
        raise RuntimeError(f"{' '.join(cmd[:2])}: {(p.stdout + p.stderr).strip()[-400:]}")
    return p.stdout


def set_status(slug, status, reason=""):
    s = load_state()
    s[slug] = {**s.get(slug, {}), "status": status, "updated": now()}
    if reason:
        s[slug]["reason"] = reason
    elif status == "live":
        s[slug].pop("reason", None)
    save_state(s)


def feature(slug, feats):
    s = load_state()
    s[slug] = {**s.get(slug, {}), "features": sorted(set(s.get(slug, {}).get("features", [])) | set(feats))}
    save_state(s)


def status():
    s = load_state()
    from collections import Counter
    print(dict(Counter(v["status"] for v in s.values())))
    for k, v in sorted(s.items()):
        if v["status"] == "parked":
            print("parked:", k, "-", v.get("reason", "")[:160])


def log(run_id, text):
    p = Q / "LOG.md"
    if not p.exists():
        p.write_text("# Production queue log\n\nNewest last. One block per run.\n", encoding="utf-8")
    with open(p, "a", encoding="utf-8") as f:
        f.write(f"\n## Run {run_id} ({now()} UTC)\n{text.strip()}\n")


if __name__ == "__main__":
    a = sys.argv[1:]
    {"build": lambda: build(), "next": lambda: nxt(a[1], a[2]), "prep": lambda: prep(a[1:]),
     "set": lambda: set_status(a[1], a[2], " ".join(a[3:])), "feature": lambda: feature(a[1], a[2:]),
     "status": lambda: status(), "log": lambda: log(a[1], a[2])}[a[0]]()
