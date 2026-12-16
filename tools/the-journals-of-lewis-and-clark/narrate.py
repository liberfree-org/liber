#!/usr/bin/env python3
"""AI narration for The Journals of Lewis and Clark: each journal keeper read in his own ElevenLabs voice.

  ELEVENLABS_API_KEY=... python3 -I tools/the-journals-of-lewis-and-clark/narrate.py ch-001 ch-002 [--cache DIR] [--dry]

Every entry (article.entry) is one request to ElevenLabs' text-to-speech "with-timestamps" endpoint,
in the voice of the keeper who wrote it, opening with his name and the day ("Meriwether Lewis.
Tuesday, 15 May 1804."). The character timings give each paragraph's start, so no transcription or
alignment is needed. The chapter's entries are joined, in book order, into books/<slug>/audio/ch-NNN.mp3
(mono, 64 kbit/s, 0.8 s between entries; `node tools/media.mjs stage` sends it to R2 and the layer
streams it from media.bookstream.cloud), and the timings go to layers/audio/ch-NNN.json with an
entry for the chapter in layers/audio.json. The reader skips the entries of keepers it has set aside,
so one file serves "All journals" and each keeper alike.

Clips are cached by a hash of voice, model and text (--cache, default /mnt/project-files/sideways/
voice-over/lewis-and-clark/clips), so a rerun never pays twice. --dry counts characters and stops.
The audio is machine-made: the layer says so ("ai": true) and the reader credits it as AI narration.
MIT licence. Python 3 standard library plus ffmpeg.
"""
import base64, hashlib, html, json, os, re, subprocess, sys, urllib.request
from pathlib import Path

SLUG = "the-journals-of-lewis-and-clark"
BOOK = Path("books") / SLUG
MODEL = "eleven_multilingual_v2"
VOICES = {   # ElevenLabs voice library, all American men (Charlie, 16 Dec 2026)
    "lewis": ("LFd0JubQRIlhAUIf9mOH", "Aaron"),
    "clark": ("pLC3vOfKHSIrZTA98G61", "Brian Hale"),
    "ordway": ("OroYgvDNhFd2GBCgfpFu", "Austin"),
    "gass": ("JC5CBXLZbkEMt52L9Raa", "Mark"),
}
NAMES = {"lewis": "Meriwether Lewis", "clark": "William Clark", "ordway": "John Ordway", "gass": "Patrick Gass"}
GAP = 0.8      # seconds of quiet between entries
RATE = 44100
MAXCH = 4500   # characters per request; longer entries are cut between paragraphs


def text_of(frag):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", frag))).strip()


def spoken(t):
    """Light touches for the ear only; the page keeps the journals' own spelling."""
    t = re.sub(r"&c\.?", "et cetera", t)
    t = t.replace("&", "and")
    return t


def entries(ch):
    """[(who, day heading, h3 id, [(p id, text)])] in book order."""
    s = (BOOK / f"{ch}.html").read_text(encoding="utf-8")
    out = []
    for day in re.finditer(r'<section class="day"[^>]*>(.*?)</section>', s, re.S):
        h2 = re.search(r"<h2[^>]*>(.*?)</h2>", day.group(1), re.S)
        for a in re.finditer(r'<article class="entry" data-who="([^"]+)">(.*?)</article>', day.group(1), re.S):
            h3 = re.search(r'<h3 id="([^"]+)">', a.group(2))
            ps = [(m.group(1), text_of(m.group(2))) for m in re.finditer(r'<p id="([^"]+)"[^>]*>(.*?)</p>', a.group(2), re.S)]
            out.append((a.group(1), text_of(h2.group(1)) if h2 else "", h3.group(1), [p for p in ps if p[1]]))
    return out


def voice_for(who):
    for k in who.split("-and-"):   # a joint entry ("lewis-and-clark") is read by its first keeper
        if k in VOICES:
            return k
    return "clark"


def tts(key, voice, text, cache):
    h = hashlib.sha256(f"{voice}|{MODEL}|{text}".encode()).hexdigest()[:24]
    f = cache / f"{h}.json"
    if f.exists():
        return json.loads(f.read_text())
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice}/with-timestamps?output_format=mp3_44100_128",
        data=json.dumps({"text": text, "model_id": MODEL, "language_code": "en"}).encode(),
        headers={"xi-api-key": key, "Content-Type": "application/json"})
    d = json.loads(urllib.request.urlopen(req, timeout=300).read())
    f.write_text(json.dumps(d))
    return d


def pcm(mp3_b64):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-f", "s16le", "-ac", "1", "-ar", str(RATE), "pipe:1"],
                       input=base64.b64decode(mp3_b64), capture_output=True, check=True)
    return r.stdout


def chunks(ps):
    """Cut an entry's paragraphs into requests of at most MAXCH characters."""
    cur, n = [], 0
    for p in ps:
        if cur and n + len(p[1]) > MAXCH:
            yield cur
            cur, n = [], 0
        cur.append(p)
        n += len(p[1]) + 2
    if cur:
        yield cur


def narrate(ch, key, cache, dry):
    items, audio, t, chars = [], bytearray(), 0.0, 0
    gap = bytes(int(GAP * RATE) * 2)
    for who, day, h3, ps in entries(ch):
        k = voice_for(who)
        for n, part in enumerate(chunks(ps)):
            intro = f"{NAMES.get(k, k.title())}. {day}." if n == 0 else ""
            texts = ([intro] if intro else []) + [spoken(p[1]) for p in part]
            text = "\n\n".join(texts)
            chars += len(text)
            if dry:
                continue
            d = tts(key, VOICES[k][0], text, cache)
            al = d.get("normalized_alignment") or d["alignment"]
            starts, ends = al["character_start_times_seconds"], al["character_end_times_seconds"]
            # each piece's first character, found in order in the text that was sent
            off, marks = 0, []
            for piece in texts:
                i = text.index(piece, off)
                marks.append(i)
                off = i + len(piece)
            ids = ([h3] if intro else []) + [p[0] for p in part]
            for pid, i in zip(ids, marks):
                i = min(i, len(starts) - 1)
                items.append({"at": pid, "t": round(t + starts[i], 2)})
            raw = pcm(d["audio_base64"])
            audio += raw + gap
            t += len(raw) / 2 / RATE + GAP
    if dry:
        return chars, None
    out = BOOK / "audio" / f"{ch}.mp3"
    out.parent.mkdir(exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ac", "1", "-ar", str(RATE), "-i", "pipe:0",
                    "-af", "loudnorm=I=-19:TP=-1.5:LRA=11", "-ar", str(RATE), "-c:a", "libmp3lame", "-b:a", "64k", str(out)],
                   input=bytes(audio), check=True)
    dur = round(len(audio) / 2 / RATE, 2)
    (BOOK / "layers" / "audio").mkdir(parents=True, exist_ok=True)
    (BOOK / "layers" / "audio" / f"{ch}.json").write_text(json.dumps({"items": items, "end": dur}) + "\n")
    return chars, dur


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    dry = "--dry" in sys.argv
    cache = Path(sys.argv[sys.argv.index("--cache") + 1]) if "--cache" in sys.argv else \
        Path("/mnt/project-files/sideways/voice-over/lewis-and-clark/clips")
    if "--cache" in sys.argv:
        args.remove(str(cache))
    cache.mkdir(parents=True, exist_ok=True)
    key = os.environ.get("ELEVENLABS_API_KEY", "")
    if not dry and not key:
        sys.exit("set ELEVENLABS_API_KEY")
    lp = BOOK / "layers" / "audio.json"
    layer = json.loads(lp.read_text()) if lp.exists() else {}
    layer.update({
        "reader": "AI narration", "readers": [f"{NAMES[k]}: {v[1]}" for k, v in VOICES.items()],
        "ai": True, "by": "AI narration: voices made by ElevenLabs (AI), one for each journal keeper. Not a human reading.",
        "source": "ElevenLabs voices", "page": "", "archive": "",
        "title": "The Journals of Lewis and Clark, AI narration, a voice for each journal keeper",
        "licence": "AI narration made with ElevenLabs voices for Bookstream: " +
                   ", ".join(f"{NAMES[k].split()[-1]} ({v[1]})" for k, v in VOICES.items()),
        "voices": {k: {"name": v[1], "voice_id": v[0], "model": MODEL} for k, v in VOICES.items()},
    })
    layer.setdefault("chapters", {})
    total = 0
    for ch in args:
        chars, dur = narrate(ch, key, cache, dry)
        total += chars
        print(f"{ch}: {chars} characters" + (f", {dur / 60:.1f} min" if dur else ""))
        if dur:
            h = hashlib.sha256((BOOK / "audio" / f"{ch}.mp3").read_bytes()).hexdigest()
            # streamed from the media host (tools/media.mjs keys files by sha256), never packed into the .liber
            layer["chapters"][f"{ch}.html"] = {"src": f"https://media.bookstream.cloud/sha256/{h[:2]}/{h}.mp3", "duration": dur,
                                               "file": f"layers/audio/{ch}.json", "matched": 1.0}
    print(f"total: {total} characters")
    if not dry:
        layer["chapters"] = dict(sorted(layer["chapters"].items()))
        lp.write_text(json.dumps(layer, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
