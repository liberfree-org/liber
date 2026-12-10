#!/usr/bin/env python3
"""Word timestamps for one audio file, for lining a recording up with a Liber book.

Usage: python3 tools/audio/transcribe.py <audio.mp3> <out.json> [prompt]
Writes {"duration": s, "words": [[word, start, end], ...]}. Runs on GitHub's runners
(faster-whisper, base.en, CPU). The transcript is only used to find where each
paragraph starts; the book's own text is never replaced by it. MIT licence.
"""
import json
import sys

from faster_whisper import WhisperModel

audio, out = sys.argv[1], sys.argv[2]
prompt = sys.argv[3] if len(sys.argv) > 3 else None
model = WhisperModel("base.en", device="cpu", compute_type="int8")
segments, info = model.transcribe(audio, language="en", word_timestamps=True, beam_size=1,
                                  condition_on_previous_text=False, initial_prompt=prompt)
words = []
for seg in segments:
    for w in seg.words or []:
        words.append([w.word.strip(), round(w.start, 2), round(w.end, 2)])
with open(out, "w", encoding="utf-8") as f:
    json.dump({"duration": round(info.duration, 2), "words": words}, f, separators=(",", ":"))
print(out, len(words), "words", round(info.duration), "s")
