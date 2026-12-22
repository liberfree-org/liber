
  /* ---------- <liber-listen audio="story.mp3" timings="story.json" credit="Karen Savage"> ---------- */
  /* Reads the text aloud and marks the paragraph being read. With a recording and its timings
     ({"items": [{"at": paragraph ID, "t": seconds}], "end": seconds}) it plays that; otherwise, or if the
     recording can't load, the device's own voice reads. The controls stay at the foot of the screen while it does. lang: the text's language, if the page doesn't say. */
  var speaking = null;   /* one voice at a time on a page */
  function icon(d) { return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="' + d + '" fill="currentColor"/></svg>'; }
  var PLAY = icon("M8 5v14l11-7z"), PAUSE = icon("M7 5h3.5v14H7zM13.5 5H17v14h-3.5z");
  var BACK = icon("M6 5h2v14H6zM20 5v14L9 12z"), FORWARD = icon("M16 5h2v14h-2zM4 5v14l11-7z"), SPEEDS = [1, 1.25, 1.5, 0.75];

  define("liber-listen", function (node) {
    var scope = textOf(node), audio = node.getAttribute("audio"), timings = node.getAttribute("timings");
    var times = null, list = [], tape = null, at = -1, turn = 0, rate = 1, playing = false, open = false;
    node.innerHTML = '<button type="button" class="lc-btn lc-start">' + PLAY + esc(node.getAttribute("label") || "Read to me") + "</button>" +
      '<span class="lc-player" hidden><button type="button" data-do="back" aria-label="Previous paragraph">' + BACK + "</button>" +
      '<button type="button" data-do="play" aria-label="Pause">' + PAUSE + "</button>" +
      '<button type="button" data-do="forward" aria-label="Next paragraph">' + FORWARD + "</button>" +
      '<button type="button" data-do="speed" aria-label="Reading speed">1×</button><span class="lc-credit"></span>' +
      '<button type="button" data-do="stop" aria-label="Stop reading">×</button></span>';
    var start = node.querySelector(".lc-start"), bar = node.querySelector(".lc-player"), pp = node.querySelector('[data-do="play"]');
    /* Timings come first, so a tap can start the sound at once: iPhones insist. */
    if (audio && timings) {
      start.disabled = true;
      getJson(timings).then(function (t) {
        var found = t.items.map(function (it) { return { el: document.getElementById(it.at), t: it.t }; }).filter(function (it) { return it.el; });
        found.end = t.end;
        if (found.length) times = found;
      }).catch(function (e) { complain(node, e); }).then(function () { start.disabled = false; start.hidden = !times && !canSpeak(); });
    } else start.hidden = !canSpeak();

    function setPlaying(on) {
      playing = on;
      pp.innerHTML = on ? PAUSE : PLAY;
      pp.setAttribute("aria-label", on ? "Pause" : "Play");
    }
    function mark(i) {
      if (i === at && list[i].classList.contains("lc-reading")) return;
      if (list[at]) list[at].classList.remove("lc-reading");
      at = i;
      list[i].classList.add("lc-reading");
      var r = list[i].getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) list[i].scrollIntoView({ block: r.height > innerHeight / 2 ? "start" : "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
    function speakFrom(i) {
      var mine = ++turn;
      speechSynthesis.cancel();
      if (!list[i]) return stop();
      mark(i); setPlaying(true);
      speakText(list[i].textContent, {
        lang: node.getAttribute("lang") || document.documentElement.lang || navigator.language || "en-GB",
        rate: function () { return rate; },
        alive: function () { return open && mine === turn; },
        progress: function () {},
        done: function () { speakFrom(i + 1); },
        fail: function () { setPlaying(false); }
      });
    }
    function play() {
      if (tape) { var p = tape.audio.play(); if (p && p.catch) p.catch(function () { setPlaying(false); }); }
      else speakFrom(Math.max(0, at));
    }
    function pause() { if (tape) tape.audio.pause(); else { turn++; speechSynthesis.cancel(); setPlaying(false); } }
    function go(i) {
      i = Math.max(0, Math.min(list.length - 1, i));
      if (tape) { tape.seek(times[i].t); mark(i); }
      else if (playing) speakFrom(i);
      else mark(i);
    }
    function record() {
      tape = makeTape({ src: audio }, rate);
      var a = tape.audio, mine = tape;
      a.addEventListener("play", function () { setPlaying(true); });
      a.addEventListener("pause", function () { setPlaying(false); });
      a.addEventListener("ended", stop);
      a.addEventListener("timeupdate", function () { if (tape === mine && !tape.seekTo) mark(timeIndex(times, tape.now() + 0.15)); });
      a.addEventListener("error", function () {
        if (tape !== mine) return;
        tape = null;
        if (!canSpeak()) { stop(); toast("The recording couldn’t load just now."); return; }
        toast("The recording couldn’t load, so your device will read.");
        device(list[at]);
      });
      list = times.map(function (x) { return x.el; });
      credit(node.getAttribute("credit") ? "Read by " + node.getAttribute("credit") : "");
      tape.seek(0);
      mark(0);
      play();
    }
    function device(from) {
      list = passages(scope);
      if (list[at]) at = -1;
      credit("Your device’s voice");
      speakFrom(Math.max(0, list.indexOf(from)));
    }
    function credit(words) { node.querySelector(".lc-credit").textContent = words; }
    function stop() {
      open = false; turn++;
      if (tape) { var a = tape.audio; tape = null; a.pause(); a.removeAttribute("src"); a.load(); }
      else if (canSpeak()) speechSynthesis.cancel();
      scope.querySelectorAll(".lc-reading").forEach(function (x) { x.classList.remove("lc-reading"); });
      at = -1; setPlaying(false);
      bar.hidden = true; start.removeAttribute("aria-pressed");
      if (speaking === stop) speaking = null;
    }
    start.addEventListener("click", function () {
      if (open) return playing ? pause() : play();
      if (speaking) speaking();
      speaking = stop; open = true;
      bar.hidden = false; start.setAttribute("aria-pressed", "true");
      if (times) record(); else device(null);
      pp.focus({ preventScroll: true });
    });
    bar.addEventListener("click", function (e) {
      var b = e.target.closest("[data-do]"), what = b && b.dataset.do;
      if (what === "play") { if (playing) pause(); else play(); }
      if (what === "back") go(at - 1);
      if (what === "forward") go(at + 1);
      if (what === "stop") { stop(); start.focus({ preventScroll: true }); }
      if (what === "speed") {
        rate = SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length];
        b.textContent = rate + "×";
        if (tape) tape.setRate(rate); else if (playing) speakFrom(at);
      }
    });
    node._stop = stop;
  }, function (node) { node._stop(); });
