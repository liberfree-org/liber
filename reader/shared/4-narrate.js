
  /* ---------- reading aloud ---------- */
  /* A recording whose parts can sit in several files, or share one: "segments" [{src, from, to}] says which part
     of which file to play. Time runs across the parts, end to end, as in the timings ("t" per paragraph). */
  function segmentsOf(rec) { return rec.segments || [{ src: rec.src, from: 0, to: rec.duration || 1e9 }]; }
  function makeTape(rec, rate) {
    var a = new Audio(), tape = { audio: a, seekTo: 0 }, segs, starts, seg;
    function load(r) {
      segs = segmentsOf(r); starts = []; seg = -1;
      segs.reduce(function (sum, s) { starts.push(sum); return sum + (s.to - s.from); }, 0);
    }
    load(rec);
    a.preload = "auto";
    a.playbackRate = rate;
    a.addEventListener("loadedmetadata", function () {
      if (tape.seekTo && Math.abs(a.currentTime - tape.seekTo) > 1) a.currentTime = tape.seekTo;
      tape.seekTo = 0;
      a.playbackRate = rate;
    });
    tape.setRate = function (r) { rate = r; a.playbackRate = r; };
    tape.now = function () { return starts[seg] + Math.max(0, a.currentTime - segs[seg].from); };
    tape.seek = function (v) {
      var k = 0;
      while (k + 1 < segs.length && v >= starts[k + 1]) k++;
      var s = segs[k], at = s.from + Math.max(0, v - starts[k]);
      if (k !== seg || !a.getAttribute("src")) {
        seg = k; tape.seekTo = at;
        a.src = s.src + (at ? "#t=" + at.toFixed(1) : "");
      } else a.currentTime = at;
    };
    tape.partOver = function () { return !!segs[seg] && a.currentTime >= segs[seg].to - 0.05 && !a.seeking; };
    /* Go to the next part; false when that was the last. */
    tape.nextPart = function () { if (seg + 1 >= segs.length) return false; tape.seek(starts[seg + 1]); return true; };
    /* The next chapter, on the same audio element. If it runs on in the same file, the sound never stops. */
    tape.carryOn = function (r) {
      load(r);
      var s0 = segs[0];
      if ((a.getAttribute("src") || "").split("#")[0] === s0.src && !a.ended) {
        seg = 0;
        if (Math.abs(a.currentTime - s0.from) > 1) a.currentTime = s0.from;
      } else tape.seek(0);
    };
    return tape;
  }
  /* Which paragraph is being read at time t, and how far through it (0 to 1). times: [{el, t}], plus times.end. */
  function timeIndex(times, t) {
    var i = 0;
    while (i + 1 < times.length && times[i + 1].t <= t) i++;
    return i;
  }
  function timeWithin(times, i, t) {
    var end = i + 1 < times.length ? times[i + 1].t : times.end;
    return Math.max(0, Math.min(1, (t - times[i].t) / Math.max(1, end - times[i].t)));
  }

  /* The device's own voice: one sentence at a time (long utterances stall in some browsers). */
  function canSpeak() { return "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function"; }
  function pickVoice(lang) {
    var vs = speechSynthesis.getVoices();
    return vs.filter(function (v) { return v.lang === lang && v.localService; })[0] ||
      vs.filter(function (v) { return v.lang === lang; })[0] ||
      vs.filter(function (v) { return v.lang.indexOf(lang.slice(0, 2)) === 0; })[0] || null;
  }
  /* o: lang, rate(), alive() (false once something else is being read), progress(0 to 1), done(), fail(). */
  function speakText(text, o) {
    text = norm(text).trim();
    var parts = text.match(/[^.!?;:]+[.!?;:]*[”’"]*\s*/g) || [text], k = 0, voice = pickVoice(o.lang);
    (function say() {
      if (!o.alive()) return;
      if (k >= parts.length) return o.done();
      var u = new SpeechSynthesisUtterance(parts[k]);
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang : o.lang;
      u.rate = o.rate();
      u.onend = function () { k++; if (o.alive()) { o.progress(k / parts.length); say(); } };
      u.onerror = function (e) { if (e.error !== "interrupted" && e.error !== "canceled" && o.alive()) o.fail(); };
      speechSynthesis.speak(u);
    })();
  }

