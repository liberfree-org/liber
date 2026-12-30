// Puts a recording in step with the page, without speech recognition: finds the pauses in the sound (ffmpeg), then
// picks the pause after each paragraph that best fits the paragraph's length. An estimate, and labeled as one.
// Node 18+, no packages. Licence: MIT, The Liber contributors.
import { spawnSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";

const run = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28 }); return r.error || r.status ? null : r; };

export function lengthOf(file) {
  const r = run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return r && parseFloat(r.stdout) > 0 ? parseFloat(r.stdout) : null;
}

/** The pauses of 0.25 s and more: [{ from, to }]. The quiet level is set from the recording's own loudness. */
export function pausesOf(file) {
  /* Listening takes a while, so what was heard is kept beside the file and used again while the file is the same. */
  const note = `${file}.pauses.json`, size = statSync(file).size;
  try { const k = JSON.parse(readFileSync(note, "utf8")); if (k.size === size) return k.pauses; } catch { /* not heard yet */ }
  const pauses = hear(file);
  if (pauses) try { writeFileSync(note, JSON.stringify({ size, pauses })); } catch { /* a folder that can't be written to */ }
  return pauses;
}
function hear(file) {
  const v = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vn", "-ac", "1", "-ar", "16000", "-af", "volumedetect", "-f", "null", "-"]);
  const mean = v && parseFloat((v.stderr.match(/mean_volume: (-?[\d.]+)/) || [])[1]);
  if (!Number.isFinite(mean)) return null;
  const r = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vn", "-ac", "1", "-ar", "16000", "-af", `silencedetect=noise=${(mean - 14).toFixed(1)}dB:d=0.25`, "-f", "null", "-"]);
  if (!r) return null;
  const from = [...r.stderr.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, +m[1])), to = [...r.stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  return to.map((t, i) => ({ from: from[i], to: t }));
}

/** When each text starts, in seconds. texts: the heading and paragraphs in order. Without pauses, by length alone. */
export function timesOf(texts, duration, pauses) {
  const size = texts.map((t) => Math.max(4, t.length)), all = size.reduce((a, b) => a + b, 0);
  if (!pauses || pauses.length < texts.length) {
    let at = 0;
    return size.map((s) => { const t = at; at += (s / all) * duration; return +t.toFixed(2); });
  }
  /* Time counted in speech, so a reader's long pauses don't push everything after them out of place. */
  const stops = [{ from: 0, to: pauses[0].from < 0.5 ? pauses[0].to : 0 }, ...pauses.filter((p) => p.from >= 0.5 && p.to < duration - 0.5), { from: duration, to: duration }];
  let quiet = 0;
  for (const p of stops) { p.before = p.from - quiet; quiet += p.to - p.from; }
  const speech = stops.at(-1).before, rate = speech / all, n = texts.length, reach = Math.max(25, speech * 0.05);
  const starts = [0]; for (const s of size) starts.push(starts.at(-1) + s * rate);
  /* best[j]: the cheapest way to have the first i texts end at pause j */
  let best = new Map([[0, 0]]); const back = [];
  for (let i = 1; i <= n; i++) {
    const want = size[i - 1] * rate, next = new Map(), from = new Map();
    const lo = i === n ? stops.length - 1 : 1;
    for (let j = lo; j < stops.length - (i === n ? 0 : 1); j++) {
      if (Math.abs(stops[j].before - starts[i]) > reach && i !== n) continue;
      let cost = Infinity, k0 = -1;
      for (const [k, c] of best) {
        if (k >= j) continue;
        const off = (stops[j].before - stops[k].before - want) / (0.09 * want + 0.9), total = c + off * off;
        if (total < cost) { cost = total; k0 = k; }
      }
      if (k0 >= 0) { next.set(j, cost - (i === n ? 0 : 3.2 * Math.min(1.6, stops[j].to - stops[j].from))); from.set(j, k0); }
    }
    if (!next.size) return timesOf(texts, duration, null);
    best = next; back.push(from);
  }
  const at = []; let j = stops.length - 1;
  for (let i = n - 1; i >= 0; i--) { j = back[i].get(j); at[i] = j === 0 ? 0 : +(stops[j].to - 0.05).toFixed(2); }
  return at;
}
