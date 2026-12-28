/* "Hear the Greek": plays a reading of the poem and lights up the line being read.
   Copied into the book by tools/homer/hear.py. The page works without it, as a list of recordings.
   Licence: MIT (see LICENSE). */
(function () {
  "use strict";
  var box = document.getElementById("hear"), stage = box && box.querySelector(".stage");
  if (!stage || !window.fetch) return;
  var ROMAN = "I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX XXI XXII XXIII XXIV".split(" ");
  var voices, slug, data, voice, book, cur = -1, marks = [], audio = new Audio(), ready = 0;
  audio.preload = "none";

  function keep(k, v) { try { if (v === undefined) return localStorage.getItem("liber:hear:" + slug + ":" + k); localStorage.setItem("liber:hear:" + slug + ":" + k, v); } catch (e) { return null; } }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function get(u, how) { return fetch(u).then(function (r) { if (!r.ok) throw r.status; return r[how](); }); }

  var bar = el("div", "bar"), top = el("div"), mid = el("div"), now = el("p", "now"), list = el("div");
  var pick = el("select"), play = el("button", "play", "▶ Play"), slow = el("button", "", "Slower"), beat = el("button", "", "Show the beat");
  pick.setAttribute("aria-label", "Book");
  now.setAttribute("aria-live", "off");
  slow.setAttribute("aria-pressed", "false");
  [play, slow, beat].forEach(function (b) { b.type = "button"; });

  function greekLine(s) {   // **long syllables** become <b>
    var f = document.createDocumentFragment();
    s.split("**").forEach(function (t, i) { if (t) f.appendChild(i % 2 ? el("b", "", t) : document.createTextNode(t)); });
    return f;
  }

  function draw(english) {
    list.textContent = "";
    data.paras.forEach(function (p) {
      var row = el("div", "row"), gr = el("div", "gr"), en = el("p", "en", english[p[0]] || "");
      row.id = "h-" + p[0];
      gr.lang = "grc";
      p[1].forEach(function (l) {
        var d = el("div", "ln"), s = el("span");
        d.id = "l-" + l[0]; d.dataset.line = l[0]; d.dataset.para = p[0];
        d.appendChild(el("i", "", +l[0] % 5 && l !== p[1][0] ? "" : l[0]));
        s.appendChild(greekLine(l[1])); d.appendChild(s); gr.appendChild(d);
      });
      en.dataset.para = p[0];
      row.appendChild(gr); row.appendChild(en); list.appendChild(row);
    });
  }

  function has(v) { return !!data.voices[v]; }
  function buttons() {
    mid.textContent = "";
    voices.forEach(function (v) {
      var b = el("button", "", v.label);
      b.type = "button";
      b.setAttribute("aria-pressed", String(v.id === voice));
      if (!has(v.id)) { b.disabled = true; b.title = "No recording of this Book"; b.style.opacity = 0.45; }
      b.onclick = function () { if (v.id !== voice) change(v.id); };
      mid.appendChild(b);
    });
  }

  function spot() {   // where we are: the paragraph being read, and the line if the voice is Greek
    var m = marks[cur];
    if (!m) return null;
    if (voice === "en") return { para: m[0] };
    var l = document.getElementById("l-" + m[0]);
    return { line: m[0], para: l && l.dataset.para };
  }
  function find(at) {
    if (!at) return 0;
    var i = marks.findIndex(function (m) { return m[0] === at.line; });
    if (i < 0) i = marks.findIndex(function (m) { return voice === "en" ? m[0] === at.para : (document.getElementById("l-" + m[0]) || { dataset: {} }).dataset.para === at.para; });
    return Math.max(i, 0);
  }

  function change(v) {
    var at = spot(), was = !audio.paused;
    voice = v; keep("voice", v);
    marks = data.voices[v].t;
    buttons();
    seek(find(at), was);
  }

  function seek(i, go) {
    var m = marks[i], src = data.voices[voice].files[m[1]], turn = ++ready;
    light(i, true);
    function start() { if (turn !== ready) return; audio.currentTime = m[2]; audio.playbackRate = slow.getAttribute("aria-pressed") === "true" ? 0.8 : 1; if (go) audio.play().catch(stopped); }
    if (audio.src !== src) {
      audio.pause();
      audio.src = src;
      if (go || audio.readyState) audio.addEventListener("loadedmetadata", start, { once: true });
      if (go) { audio.load(); now.textContent = "Loading the recording"; }
      audio.dataset.at = m[2];
    } else start();
  }
  function stopped() { play.textContent = "▶ Play"; }

  function light(i, jump) {
    if (i === cur && !jump) return;
    cur = i;
    box.querySelectorAll(".on").forEach(function (e) { e.classList.remove("on"); });
    var m = marks[i], row;
    if (voice === "en") {
      row = document.getElementById("h-" + m[0]);
      if (row) row.querySelector(".en").classList.add("on");
    } else {
      row = document.getElementById("l-" + m[0]);
      if (row) row.classList.add("on");
    }
    now.textContent = "Book " + ROMAN[book - 1] + (voice === "en" ? "" : ", line " + m[0]);
    if (row && (jump ? cur > 0 : !audio.paused)) {
      var r = row.getBoundingClientRect(), h = window.innerHeight;
      if (r.top < bar.offsetHeight + 20 || r.bottom > h * 0.8) row.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }

  audio.addEventListener("timeupdate", function () {
    if (audio.paused || audio.seeking) return;
    var f = data.voices[voice].files.findIndex(function (u) { return u === audio.src; }), i = -1;
    for (var k = 0; k < marks.length; k++) if (marks[k][1] === f && marks[k][2] <= audio.currentTime + 0.15) i = k;
    if (i >= 0) light(i);
  });
  audio.addEventListener("play", function () { play.textContent = "❚❚ Pause"; });
  audio.addEventListener("pause", stopped);
  audio.addEventListener("error", function () { if (audio.getAttribute("src")) { stopped(); now.textContent = "The recording did not load. Check your connection and press play again."; } });
  audio.addEventListener("ended", function () {
    var f = marks[Math.max(cur, 0)][1], i = marks.findIndex(function (m) { return m[1] === f + 1; });
    if (i >= 0) seek(i, true);
    else if (book < pick.options.length) open(book + 1, null, true);
  });

  play.onclick = function () {
    if (!audio.paused) audio.pause();
    else if (audio.src && audio.readyState && !audio.error) audio.play().catch(stopped);
    else seek(Math.max(cur, 0), true);
  };
  slow.onclick = function () {
    var on = slow.getAttribute("aria-pressed") !== "true";
    slow.setAttribute("aria-pressed", String(on));
    audio.playbackRate = on ? 0.8 : 1;
  };
  beat.onclick = function () {
    var on = box.classList.toggle("plain");
    beat.setAttribute("aria-pressed", String(!on));
    keep("beat", on ? "0" : "1");
  };
  pick.onchange = function () { open(+pick.value, null, !audio.paused); };
  list.onclick = function (e) {
    if (String(window.getSelection && getSelection()).length) return;
    var l = e.target.closest(".ln"), p = e.target.closest(".en");
    if (l || p) e.stopPropagation();   // a tap on a line plays it: the reader must not turn the page too
    if (l) seek(find({ line: l.dataset.line, para: l.dataset.para }), true);
    else if (p) seek(find({ para: p.dataset.para }), true);
  };

  function open(b, para, go) {
    audio.pause(); audio.removeAttribute("src"); ready++;
    return get("hear/" + (b < 10 ? "0" : "") + b + ".json", "json").then(function (d) {
      return get(d.file, "text").then(function (h) {
        var doc = new DOMParser().parseFromString(h, "text/html"), t = {};
        d.paras.forEach(function (p) { var e = doc.getElementById(p[0]); if (!e) return;
          var v = [].map.call(e.querySelectorAll(".line"), function (l) { return l.textContent.trim(); });   // verse keeps its lines
          t[p[0]] = v.length ? v.join("\n") : e.textContent.replace(/\s+/g, " ").trim(); });
        return t;
      }).catch(function () { return {}; }).then(function (t) {
        data = d; book = b; cur = -1; pick.value = b; keep("book", b);
        if (!has(voice)) voice = voices.filter(function (v) { return has(v.id); })[0].id;
        marks = data.voices[voice].t;
        draw(t); buttons();
        if (para || go) seek(para ? find({ para: para }) : 0, !!go); else now.textContent = "Book " + ROMAN[b - 1] + ". Press play, or tap any line.";
      });
    });
  }

  get("hear/voices.json", "json").then(function (v) {
    voices = v.voices; slug = v.slug;
    voice = keep("voice"); if (!voices.some(function (x) { return x.id === voice; })) voice = voices[0].id;
    var plain = keep("beat") === "0"; box.classList.toggle("plain", plain); beat.setAttribute("aria-pressed", String(!plain));
    ROMAN.forEach(function (r, i) { var o = el("option", "", "Book " + r); o.value = i + 1; pick.appendChild(o); });
    [pick, play, slow, beat].forEach(function (x) { top.appendChild(x); });
    bar.appendChild(top); bar.appendChild(mid); bar.appendChild(now);
    stage.appendChild(bar); stage.appendChild(list);
    var h = /^#c(\d+)-p\d+$/.exec(location.hash), b = h ? +h[1] : +(keep("book") || 1);
    return open(b >= 1 && b <= 24 ? b : 1, h ? location.hash.slice(1) : null, false);
  }).catch(function () { stage.textContent = ""; });
})();
