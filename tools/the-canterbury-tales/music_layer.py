#!/usr/bin/env python3
"""Write layers/music.json: which tune plays at which line. Run again after any re-render (the file names are fingerprints)."""
import hashlib, html, json, re, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BOOK = ROOT / "books/the-canterbury-tales"
MS = "British Library, Add. MS 29987 (Italy, late 1300s), typed from “Tänze”, ed. Curt Sachs, Archiv für Musikwissenschaft 1 (1918–19)"
TRACKS = {
    "sumer-is-icumen-in": ("Sumer is icumen in", "English round for four voices over two low ones, about 1260, here on flutes, harp, fiddle, and organ", "British Library, Harley MS 978 (Reading Abbey, about 1260), typed from Old English Popular Music, ed. H. E. Wooldridge (1893), vol. 1, pp. 10–13"),
    "angelus-ad-virginem": ("Angelus ad virginem", "the very song Nicholas sings, 1200s, here on harp and flute", "Melody of the 1200s, known from English manuscripts; typed from the score on Wikipedia, “Angelus ad virginem”"),
    "alma-redemptoris-mater": ("Alma redemptoris mater", "the very anthem the child sings, a medieval chant, here on a small organ", "Dominican chant, Antiphonarium O.P. (1933), p. 132*, from the transcription at gregobase.net/chant/4971"),
    "trotto": ("Trotto", "a trotting dance, Italy, 1300s, here on fiddle, harp, and drum", MS + ", no. 10"),
    "saltarello": ("Saltarello", "a leaping dance, Italy, 1300s, here on flute, fiddle, and drum", MS + ", no. 12"),
    "lamento-di-tristano": ("Lamento di Tristano", "Tristan’s Lament, Italy, 1300s, here on fiddle over a harp drone", MS + ", no. 13"),
    "la-rotta": ("La Rotta", "the quick dance that follows Tristan’s Lament, Italy, 1300s, here on fiddle, flute, and drum", MS + ", no. 13"),
    "la-manfredina": ("La Manfredina", "a dance, Italy, 1300s, here on harp and flute", MS + ", no. 14"),
    "la-manfredina-rotta": ("La Rotta della Manfredina", "the quick dance that follows La Manfredina, Italy, 1300s, here on harp, flute, and drum", MS + ", no. 14"),
}
CUES = [
    (1, "And smale fowles maken melodye", "sumer-is-icumen-in"),
    (1, "Singinge he was, or floytinge, al the day", "la-manfredina"),
    (1, "A baggepype wel coude he blowe and sowne", "saltarello"),
    (2, "What ladies fairest been or best daunsinge", "trotto"),
    (2, "The trompes, with the loude minstralcye", "la-rotta"),
    (3, "And Angelus ad virginem he song", "angelus-ad-virginem"),
    (5, "At every brydale wolde he singe and hoppe", "saltarello"),
    (8, "He Alma redemptoris herde singe", "alma-redemptoris-mater"),
    (14, "Wher-as, with harpes, lutes, and giternes", "la-rotta"),
    (15, "Wel coude I daunce to an harpe smale", "la-manfredina-rotta"),
    (19, "At every cours than cam loud minstral", "trotto"),
    (20, "And on the daunce he gooth with Canacee", "la-manfredina"),
    (21, "Hir freendes sawe that it was no disport", "lamento-di-tristano"),
    (21, "Up-on this daunce, amonges othere men", "la-manfredina-rotta"),
    (24, "Pleyen he coude on every minstralcye", "la-manfredina"),
]


def paragraph(ch, phrase):
    text = (BOOK / f"ch-{ch:03d}.html").read_text(encoding="utf-8")
    hits = [i for i, t in re.findall(r'<p id="([^"]+)"[^>]*>(.*?)</p>', text, re.S) if phrase in html.unescape(re.sub(r"<[^>]+>", "", t))]
    if len(hits) != 1:
        raise SystemExit(f"chapter {ch}: {phrase!r} found {len(hits)} times")
    return hits[0]


def main():
    tracks = {}
    for t, (title, about, _) in TRACKS.items():
        f = BOOK / "music" / f"{t}.mp3"
        h = hashlib.sha256(f.read_bytes()).hexdigest()
        sec = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True, check=True).stdout
        tracks[t] = {"title": title, "about": about, "duration": round(float(sec)), "src": f"https://media.bookstream.cloud/sha256/{h[:2]}/{h}.mp3"}
    out = {"liber-layer": "0.1", "id": "music", "kind": "music", "title": "Music",
           "by": "Tunes of the 1200s and 1300s from printed editions of the manuscripts, written out, arranged, and played by Claude (AI) for Sideways on sampled instruments. The melodies are medieval; the instruments, drones, and drums are our choice. No instrument here is a bagpipe or a psaltery: a flute, a harp, and a fiddle stand in. Samples: VSCO 2 Community Edition, Versilian Studios (CC0).",
           "description": "A ♪ where someone sings, plays, or dances. Tap it to hear music of Chaucer’s time or a little before, including the two songs he names. It never plays by itself, and the narration always comes first.",
           "ai": True, "licence": "CC0-1.0", "sources": {t: v[2] for t, v in TRACKS.items()}, "tracks": tracks,
           "items": [{"at": paragraph(c, q), "quote": q, "track": t} for c, q, t in CUES]}
    (BOOK / "layers/music.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("music:", len(tracks), "tracks,", len(CUES), "cues")


if __name__ == "__main__":
    main()
