#!/usr/bin/env python3
"""Split the queued recordings into GitHub Actions jobs of about MINUTES of audio each.

Usage: python3 tools/audio/plan.py [minutes]   (reads tools/audio/queue.json, a list of slugs)
Prints a JSON matrix: [{"id": 0, "items": "emma:1 emma:2 ..."}, ...]. MIT licence.
"""
import json
import sys
from pathlib import Path

limit = float(sys.argv[1] if len(sys.argv) > 1 else 100) * 60
jobs, cur, secs = [], [], 0.0
for slug in json.loads(Path("tools/audio/queue.json").read_text()):
    for s in json.loads((Path("tools") / slug / "audio.json").read_text())["sections"]:
        if cur and secs + s["duration"] > limit:
            jobs.append(cur); cur, secs = [], 0.0
        cur.append(f"{slug}:{s['n']}"); secs += s["duration"]
if cur:
    jobs.append(cur)
if len(jobs) > 256:
    sys.exit(f"{len(jobs)} jobs: more than a matrix allows; raise the minutes")
print(json.dumps([{"id": i, "items": " ".join(j)} for i, j in enumerate(jobs)], separators=(",", ":")))
