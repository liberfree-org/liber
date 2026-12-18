"""Move each page break inside a LibriVox file into the pause between sentences.

The aligner cuts where the next page's first paragraph starts, which can fall before the last
word of the page before is finished (17 Dec: "enterprise" clipped at the end of ch-005).
Run after audio/install.py: python3 tools/lewis-and-clark/audio_bounds.py <dir with 04.mp3 ... 13.mp3> --apply
"""
import json, re, subprocess, sys
import os
B = os.path.join(os.path.dirname(__file__), '..', '..', 'books', 'lewis-and-clark') + '/'
MP3 = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else '/tmp/lc'
d = json.load(open(B + 'layers/audio.json'))
def silences(mp3, a, b):
    out = subprocess.run(['ffmpeg','-hide_banner','-ss',str(a),'-t',str(b-a),'-i',mp3,'-af','silencedetect=n=-35dB:d=0.25','-f','null','-'],capture_output=True,text=True).stderr
    st = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', out)]
    en = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', out)]
    return [(a+s, a+e) for s, e in zip(st, en)]
chs = d['chapters']
by = {}
for f, c in chs.items():
    s = c['segments'][0]; by.setdefault(s['src'], []).append((s['from'], f))
apply = '--apply' in sys.argv
for src, lst in by.items():
    lst.sort()
    mp3 = MP3 + '/' + src.rsplit('_lighton', 1)[0][-2:] + '.mp3'
    for (fa, prev), (b, nxt) in zip(lst, lst[1:]):
        sil = [x for x in silences(mp3, b - 1.5, b + 3.5) if x[1] > b - 1.0 and x[0] < b + 2.5 and x[1] - x[0] >= 0.3]
        if not sil: print('NO SILENCE', prev, nxt, b); continue
        def score(x): dist = 0 if x[0] <= b <= x[1] else min(abs(b - x[0]), abs(b - x[1])); return dist - 0.4 * (x[1] - x[0])
        x = min(sil, key=score); nb = round((x[0] + x[1]) / 2, 2)
        print(f'{prev}->{nxt}: {b} -> {nb}  silence {x[0]:.2f}-{x[1]:.2f}')
        if not apply or abs(nb - b) < 0.05: continue
        p, n = chs[prev], chs[nxt]
        p['segments'][0]['to'] = nb; p['duration'] = round(nb - p['segments'][0]['from'], 2)
        pf = json.load(open(B + p['file'])); pf['end'] = p['duration']; json.dump(pf, open(B + p['file'], 'w'), ensure_ascii=False, separators=(',', ':'))
        delta = b - nb  # positive when start moves earlier
        n['segments'][0]['from'] = nb; n['duration'] = round(n['segments'][0]['to'] - nb, 2)
        nf = json.load(open(B + n['file']))
        for it in nf['items']: it['t'] = round(max(0.0, it['t'] + delta) if it is not nf['items'][0] else max(0.0, it['t'] + delta) if it['t'] > 0 else 0.0, 2)
        nf['end'] = n['duration']; json.dump(nf, open(B + n['file'], 'w'), ensure_ascii=False, separators=(',', ':'))
if apply: json.dump(d, open(B + 'layers/audio.json', 'w'), ensure_ascii=False, indent=1)
