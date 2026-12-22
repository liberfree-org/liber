  /* ---------- read to me ---------- */
  /* A human recording (the "audio" layer: per chapter, one or more stretches of audio files, plus
     the second each paragraph starts), streamed from where it lives. A chapter can share a file
     with the next one, or run over two files: "segments" [{src, from, to}] says which part to play. The page highlights the paragraph being read and turns
     itself. Without a recording, or if it can't load, the device's own voice reads instead. */
  var listen = null, listenBtn = null, audioTimes = null;
  var RATES = [1, 1.25, 1.5, 0.75];
  var ICON_PLAY = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>';
  var ICON_PAUSE = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>';
  var ICON_EARS = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 15v-3a8 8 0 0 1 16 0v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    '<rect x="3" y="14" width="4.5" height="6.5" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  function canSpeak() { return "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function"; }
  /* An anthology can be read by several people from several recordings: the layer lists them in
     "recordings" [{reader, title, page, archive, source, licence}] and a chapter says which with
     "rec" (its index). Without them, the layer's own fields cover every chapter.
     "source" names where the recording comes from ("" for none, say an author reading their own
     book); left out, it is LibriVox when the page or archive is LibriVox's, else none.
     "licence" is shown as written. */
  function recordingInfo(ch) {
    var d = layerData.audio || {}, r = (ch && d.recordings && d.recordings[ch.rec]) || {};
    function pick(k) { return r[k] != null && r[k] !== "" ? r[k] : d[k]; }
    var source = "source" in r ? r.source : "source" in d ? d.source :
      /librivox/i.test((pick("page") || "") + " " + (pick("archive") || "")) ? "LibriVox" : "";
    var licence = pick("licence") || pick("license") || (pick("rights") === "public-domain" ? "public domain" : "");
    return { reader: pick("reader"), title: pick("title"), page: pick("page"), source: source || "", licence: licence || "", ai: !!pick("ai") };
  }
  function isLibriVox(info) { return /^librivox$/i.test(info.source); }
  function creditHtml() {
    if (!(listen && listen.mode === "audio")) return "Your device’s voice";
    var info = recordingInfo(recording());
    var name = info.page ? '<a href="' + esc(info.page) + '" target="_blank" rel="noopener">' + esc(info.reader) + "</a>" : esc(info.reader);
    if (info.ai) return "AI narration" + (info.source ? " · " + esc(info.source) : "");   /* machine-made voices are always labelled */
    return isLibriVox(info) ? name + " · LibriVox" : "Read by " + name + (info.source ? " · " + esc(info.source) : "");
  }
  /* The small print under the recording in ⚙ > Read to me. */
  function recordingAbout(ch) {
    var info = recordingInfo(ch);
    if (isLibriVox(info)) return "LibriVox, public domain. Streams from archive.org.";
    var src = ch && ((ch.segments && ch.segments[0] && ch.segments[0].src) || ch.src) || "", m = /^https?:\/\/(?:www\.)?([^\/?#]+)/i.exec(src);
    var bits = [info.source, info.licence].filter(Boolean).join(", ");
    var where = m ? "Streams from " + m[1] + "." : src ? "Comes with the book." : "";
    bits = (bits ? bits + ". " : "") + where;
    return bits.charAt(0).toUpperCase() + bits.slice(1);
  }
  function recording() {
    var d = layerData.audio;
    return d && d.chapters && d.chapters[file] && audioTimes && load("liber:voice", "recording") !== "device" ? d.chapters[file] : null;
  }
  /* Fetch the small timing files ahead, so a tap can start the sound at once (iPhones insist). */
  function prefetchAudio() {
    if (!isChapter || !layerInfo("audio")) return;
    getLayer("audio").then(function (d) {
      var ch = d && d.chapters && d.chapters[file];
      if (!ch) return;
      return fetch(ch.file).then(function (r) { return r.json(); }).then(function (t) {
        audioTimes = t.items.map(function (it) { return { el: document.getElementById(it.at), t: it.t }; })
          .filter(function (it) { return it.el; });
        audioTimes.end = t.end || ch.duration;
      });
    }).catch(function () {}).then(function () {
      if (listenBtn) listenBtn.hidden = !recording() && !canSpeak();
      var cont = null;
      try { cont = sessionStorage.getItem("liber:listen"); sessionStorage.removeItem("liber:listen"); } catch (e) {}
      if (cont) startListening(blocks()[0], true);
    });
  }
  /* Chapter time ("t" in the timings) runs across the chapter's segments, end to end. */
  function segmentsOf(rec) { return rec.segments || [{ src: rec.src, from: 0, to: rec.duration || 1e9 }]; }
  function audioNow() {
    var s = listen.segs[listen.seg];
    return listen.segAt[listen.seg] + Math.max(0, listen.audio.currentTime - s.from);
  }
  function seekAudio(v) {
    var k = 0, a = listen.audio;
    while (k + 1 < listen.segs.length && v >= listen.segAt[k + 1]) k++;
    var s = listen.segs[k], at = s.from + Math.max(0, v - listen.segAt[k]);
    if (k !== listen.seg || !a.getAttribute("src")) {
      listen.seg = k; listen.seekTo = at;
      a.src = s.src + (at ? "#t=" + at.toFixed(1) : "");
    } else a.currentTime = at;
  }
  /* The end of this segment: go on to the next one, or to the next chapter. */
  function segmentEnd() {
    if (!listen || listen.ending) return;
    if (listen.seg + 1 < listen.segs.length) { seekAudio(listen.segAt[listen.seg + 1]); play(); return; }
    listen.ending = true;
    nextChapter();
  }
  function readingIndex(block) {
    var list = listen.mode === "audio" ? audioTimes.map(function (x) { return x.el; }) : [].slice.call(blocks());
    var i = list.indexOf(block);
    return i < 0 ? 0 : i;
  }
  function startListening(from, continuing) {
    if (listen) return togglePlay();
    var rec = recording();
    listen = { mode: rec ? "audio" : "voice", idx: -1, rate: load("liber:rate", 1), playing: false, moved: false };
    playerBar();
    var i = readingIndex(from || currentBlock());
    if (listen.mode === "audio") {
      var a = listen.audio = new Audio();
      a.preload = "auto";
      a.playbackRate = listen.rate;
      var t0 = i === 0 && page === 0 ? 0 : Math.max(0, audioTimes[i].t - 0.3);
      listen.segs = segmentsOf(rec); listen.segAt = []; listen.seg = -1;
      listen.segs.reduce(function (sum, s) { listen.segAt.push(sum); return sum + (s.to - s.from); }, 0);
      a.addEventListener("loadedmetadata", function () {
        if (!listen) return;
        if (listen.seekTo && Math.abs(a.currentTime - listen.seekTo) > 1) a.currentTime = listen.seekTo;
        listen.seekTo = 0;
        a.playbackRate = listen.rate;
      });
      a.addEventListener("timeupdate", audioTick);
      a.addEventListener("play", function () { setPlaying(true); });
      a.addEventListener("pause", function () { if (!a.ended) setPlaying(false); });
      a.addEventListener("ended", segmentEnd);
      seekAudio(t0);
      a.addEventListener("error", function () {
        if (!listen || listen.audio !== a) return;
        var at = listen.idx >= 0 ? audioTimes[listen.idx].el : from;
        stopListening();
        if (canSpeak()) { save("liber:voice", "device"); toast("The recording couldn’t load, so your device will read."); startListening(at); save("liber:voice", "recording"); }
        else toast("The recording couldn’t load just now.");
      });
      setReading(i, 0);
      play();
      if (continuing) setTimeout(function () { if (listen && !listen.playing) toast("Tap ▶ to keep listening"); }, 900);
    } else {
      listen.idx = i;
      if (continuing) { setReading(i, 0); setPlaying(false); toast("Tap ▶ to keep listening"); }
      else speakFrom(i);
    }
    mediaSession();
    setTimeout(fetchAhead, 3000);
  }
  function play() {
    if (!listen) return;
    if (listen.mode === "audio") {
      var p = listen.audio.play();
      if (p && p.catch) p.catch(function () { setPlaying(false); });
    } else speakFrom(listen.idx < 0 ? 0 : listen.idx);
  }
  function pause() {
    if (!listen) return;
    if (listen.mode === "audio") listen.audio.pause();
    else { listen.gen++; speechSynthesis.cancel(); setPlaying(false); }
  }
  function togglePlay() {
    if (!listen) return;
    if (listen.playing) return pause();
    /* Paged away while paused? Start from the page in front of the reader. */
    if (listen.moved) {
      var b = currentBlock(), cur = listen.idx >= 0 && (listen.mode === "audio" ? audioTimes[listen.idx].el : blocks()[listen.idx]);
      if (b && cur && !onThisPage(cur)) { listen.moved = false; return jumpTo(readingIndex(b), true); }
    }
    play();
  }
  function jumpTo(i, andPlay) {
    if (!listen) return;
    var max = (listen.mode === "audio" ? audioTimes.length : blocks().length) - 1;
    i = Math.max(0, Math.min(max, i));
    if (listen.mode === "audio") {
      seekAudio(audioTimes[i].t);
      setReading(i, 0);
      if (andPlay) play();
    } else if (listen.playing || andPlay) speakFrom(i);
    else { listen.idx = i; setReading(i, 0); }
  }
  function listenFrom(p) {
    var i = listen.mode === "audio" ? audioTimes.map(function (x) { return x.el; }).indexOf(p) : [].slice.call(blocks()).indexOf(p);
    if (i < 0) return;
    listen.moved = false;
    jumpTo(i, true);
    p.classList.remove("lx-jump"); void p.offsetWidth; p.classList.add("lx-jump");
  }
  function stopListening() {
    if (!listen) return;
    if (listen.audio) { listen.audio.pause(); listen.audio.removeAttribute("src"); listen.audio.load(); }
    if (listen.mode === "voice") { listen.gen++; speechSynthesis.cancel(); }
    section.querySelectorAll(".lx-reading").forEach(function (x) { x.classList.remove("lx-reading"); });
    var bar = document.querySelector(".lx-player");
    if (bar) bar.remove();
    root.classList.remove("lx-listening");
    if (listenBtn) listenBtn.classList.remove("lx-lit");
    listen = null;
    relayout();
  }
  function setPlaying(on) {
    if (!listen) return;
    listen.playing = on;
    if (on) stopMusic(1200);   /* the narration always wins */
    var b = document.querySelector(".lx-player .lx-pp");
    if (b) { b.innerHTML = on ? ICON_PAUSE : ICON_PLAY; b.setAttribute("aria-label", on ? "Pause" : "Play"); }
    if (listenBtn) listenBtn.classList.toggle("lx-lit", on);
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = on ? "playing" : "paused";
  }
  /* Highlight the paragraph and keep it on screen. frac = how far through it the voice is,
     so a paragraph that runs over a page turns the page halfway through. */
  function setReading(i, frac) {
    var list = listen.mode === "audio" ? audioTimes.map(function (x) { return x.el; }) : blocks();
    var p = list[i];
    if (!p) return;
    if (i !== listen.idx) {
      section.querySelectorAll(".lx-reading").forEach(function (x) { x.classList.remove("lx-reading"); });
      if (p.tagName === "P") p.classList.add("lx-reading");
      listen.idx = i;
      listen.moved = false;
    }
    if (listen.moved) return;
    if (scrollMode) {
      /* Keep the words being read on screen, a quarter of the way down. */
      var r = p.getBoundingClientRect(), mr = main.getBoundingClientRect(), y = r.top + (frac || 0) * r.height;
      if (y < mr.top + 16 || y > mr.bottom - 48) main.scrollTop += y - mr.top - main.clientHeight / 4;
      return;
    }
    var target = pageAt(p, frac || 0);
    if (target !== page) { listen.turning = true; show(target); listen.turning = false; }
  }
  function pageAt(p, frac) {
    var rects = [].slice.call(p.getClientRects()), base = section.getBoundingClientRect().left;
    if (rects.length < 2) return pageOf(p);
    var total = 0;
    rects.forEach(function (r) { total += r.width; });
    var want = frac * total, run = 0;
    for (var k = 0; k < rects.length; k++) {
      run += rects[k].width;
      if (run >= want) return Math.max(0, Math.floor((rects[k].left - base + 2) / width));
    }
    return pageOf(p);
  }
  function audioTick() {
    if (!listen || listen.mode !== "audio") return;
    if (listen.seekTo) return;
    var s = listen.segs[listen.seg];
    if (s && listen.audio.currentTime >= s.to - 0.05 && !listen.audio.seeking) return segmentEnd();
    var t = audioNow() + 0.15, i = 0;
    while (i + 1 < audioTimes.length && audioTimes[i + 1].t <= t) i++;
    /* A journal keeper the reader has set aside: skip his entries in the recording too. */
    if (!audioTimes[i].el.getClientRects().length) {
      var j = i + 1;
      while (j < audioTimes.length && !audioTimes[j].el.getClientRects().length) j++;
      if (j < audioTimes.length) seekAudio(audioTimes[j].t); else segmentEnd();
      return;
    }
    var end = i + 1 < audioTimes.length ? audioTimes[i + 1].t : audioTimes.end;
    setReading(i, Math.max(0, Math.min(1, (t - audioTimes[i].t) / Math.max(1, end - audioTimes[i].t))));
  }
  /* Device voice: one sentence at a time (long utterances stall in some browsers). */
  function pickVoice() {
    var vs = speechSynthesis.getVoices(), lang = (manifest && manifest.language) || "en-GB";
    return vs.filter(function (v) { return v.lang === lang && v.localService; })[0] ||
      vs.filter(function (v) { return v.lang === lang; })[0] ||
      vs.filter(function (v) { return v.lang.indexOf(lang.slice(0, 2)) === 0; })[0] || null;
  }
  function speakFrom(i) {
    var list = blocks(), p = list[i];
    while (p && !p.getClientRects().length) p = list[++i];   /* skip what is set aside (another journal keeper's entries) */
    listen.gen = (listen.gen || 0) + 1;
    var gen = listen.gen;
    speechSynthesis.cancel();
    if (!p) return nextChapter();
    var text = norm(p.textContent).trim();
    var parts = text.match(/[^.!?;:]+[.!?;:]*[”’"]*\s*/g) || [text], k = 0, voice = pickVoice();
    setReading(i, 0); setPlaying(true);
    (function say() {
      if (!listen || gen !== listen.gen) return;
      if (k >= parts.length) return speakFrom(i + 1);
      var u = new SpeechSynthesisUtterance(parts[k]);
      if (voice) u.voice = voice;
      u.lang = voice ? voice.lang : "en-GB";
      u.rate = listen.rate;
      u.onend = function () { k++; if (listen && gen === listen.gen) { setReading(i, k / parts.length); say(); } };
      u.onerror = function (e) { if (e.error !== "interrupted" && e.error !== "canceled" && listen && gen === listen.gen) { setPlaying(false); } };
      speechSynthesis.speak(u);
    })();
  }
  /* Listening carries on into the next chapter without leaving the page: the next chapter is
     fetched ahead, swapped in when this one ends, and the same audio element plays on. A new page
     would drop the sound, and iPhones won't start sound on a page the reader hasn't tapped. */
  var ahead = null, softNav = false;
  function nextHref() {
    var href = next && next.getAttribute("href");
    return href && /^ch-\d+\.html$/.test(href) ? href : null;
  }
  function fetchAhead() {
    var href = nextHref();
    if (!href || !listen) return Promise.resolve(null);
    if (ahead && ahead.href === href) return ahead.job;
    var a = ahead = { href: href };
    a.job = fetch(href).then(function (r) { if (!r.ok) throw 0; return r.text(); }).then(function (html) {
      a.doc = new DOMParser().parseFromString(html, "text/html");
      var d = layerData.audio, ch = d && d.chapters && d.chapters[href];
      if (ch) return fetch(ch.file).then(function (r) { return r.json(); }).then(function (t) { a.times = t; a.ch = ch; }, function () {});
    }).then(function () { a.ready = true; return a; }, function () { if (ahead === a) ahead = null; return null; });
    return a.job;
  }
  function swapIn(a) {
    var doc = a.doc, ns = doc && doc.querySelector("main .chapter, main .flow"), m = /^ch-(\d+)\.html$/.exec(a.href);
    if (!ns || !m) return false;
    closeSheet();
    if (pill) { pill.remove(); pill = null; }
    pageMedia = []; swapped = null; root.classList.remove("lx-translated");
    section.innerHTML = ns.innerHTML;
    section.className = ns.className;
    if (ns.id) section.id = ns.id; else section.removeAttribute("id");
    file = a.href; chapterNo = parseInt(m[1], 10);
    document.title = doc.title;
    function link(rel, mine) {
      var l = doc.querySelector('link[rel="' + rel + '"]');
      if (!l) { if (mine) mine.remove(); return null; }
      if (!mine) { mine = document.createElement("link"); mine.rel = rel; document.head.appendChild(mine); }
      mine.setAttribute("href", l.getAttribute("href"));
      return mine;
    }
    next = link("next", next); prev = link("prev", prev);
    var nb = doc.querySelector(".chapter-nav.bottom");
    if (nb) document.querySelectorAll(".chapter-nav.bottom, .lx-end-nav").forEach(function (n) { n.innerHTML = nb.innerHTML; });
    pageLinks(document.querySelectorAll(".chapter-nav.bottom a[rel]"));
    if (chapterNo > load(bookKey + "furthest", 0)) save(bookKey + "furthest", chapterNo);
    try { history.pushState({ liber: file }, "", file); softNav = true; } catch (e) {}
    chapterHeading();
    (manifest && manifest.layers || []).forEach(function (l) {
      if (usable(l) && isOn(l.id) && layerData[l.id]) LAYERS[kindOf(l.id)].apply(layerData[l.id], l.id);
    });
    relabel();
    var w = document.querySelector(".lx-bar .lx-where");
    if (w && !(structure && entryOf(chapterNo))) { w.firstChild.textContent = headingShort(); whereLabel(w, ""); }
    audioTimes = null;
    if (a.times) {
      audioTimes = a.times.items.map(function (it) { return { el: document.getElementById(it.at), t: it.t }; })
        .filter(function (it) { return it.el; });
      audioTimes.end = a.times.end || a.ch.duration;
      if (!audioTimes.length) audioTimes = null;
    }
    layout();
    if (tabsBar) { if (!section.id) section.id = "lx-text"; tabsBar.querySelectorAll('[aria-controls]:not([aria-controls="lx-tabpanel"])').forEach(function (b) { b.setAttribute("aria-controls", section.id); }); tabEmpties(); }
    if (scrollMode) main.scrollTop = 0;
    listen.turning = true; show(0); listen.turning = false;
    remember();
    return true;
  }
  /* The new chapter is on the page: read it from the top, with the same voice. */
  function carryOn() {
    var rec = recording();
    listen.idx = -1; listen.moved = false; listen.ending = false;
    if (listen.mode === "audio" && rec) {
      var a = listen.audio;
      listen.segs = segmentsOf(rec); listen.segAt = [];
      listen.segs.reduce(function (sum, s) { listen.segAt.push(sum); return sum + (s.to - s.from); }, 0);
      var s0 = listen.segs[0];
      if ((a.getAttribute("src") || "").split("#")[0] === s0.src && !a.ended) {
        /* The next chapter runs on in the same file: keep playing. */
        listen.seg = 0;
        if (Math.abs(a.currentTime - s0.from) > 1) a.currentTime = s0.from;
      } else { listen.seg = -1; seekAudio(0); }
      setReading(0, 0);
      play();
    } else if (listen.mode === "voice") speakFrom(0);
    else {
      /* No recording for this chapter: the device reads it. Leave a breath after the recording and say so,
         so the change of voice isn't a jolt. */
      var at = blocks()[0], mine = listen;
      if (listen.audio) listen.audio.pause();
      setPlaying(false);
      toast("No recording for this part, so your device will read it.");
      setTimeout(function () { if (listen === mine) { stopListening(); startListening(at); } }, 1800);
      return;
    }
    var cr = document.querySelector(".lx-player .lx-credit");
    if (cr) cr.innerHTML = creditHtml();   /* an anthology's next story can have another reader */
    mediaSession();
    setTimeout(fetchAhead, 3000);
  }
  function nextChapter() {
    var href = nextHref();
    if (!href) { stopListening(); toast("The end."); return; }
    function onward(a) {
      if (!listen) return;
      if (a && a.href === href && swapIn(a)) return carryOn();
      try { sessionStorage.setItem("liber:listen", "1"); } catch (e) {}   /* couldn't fetch it: open the page instead */
      location.href = href;
    }
    if (ahead && ahead.ready && ahead.href === href) onward(ahead);
    else fetchAhead().then(onward);
  }
  function cycleRate(b) {
    listen.rate = RATES[(RATES.indexOf(listen.rate) + 1) % RATES.length] || 1;
    save("liber:rate", listen.rate);
    b.textContent = listen.rate + "×";
    if (listen.audio) listen.audio.playbackRate = listen.rate;
    else if (listen.playing) speakFrom(listen.idx);
  }
  function playerBar() {
    var credit = creditHtml();
    var bar = el("div", "lx-ui lx-player",
      '<button class="lx-pb" data-p="-1" aria-label="Previous paragraph"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z" fill="currentColor"/></svg></button>' +
      '<button class="lx-pp" aria-label="Play">' + ICON_PLAY + "</button>" +
      '<button class="lx-pb" data-p="1" aria-label="Next paragraph"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z" fill="currentColor"/></svg></button>' +
      '<button class="lx-rate" aria-label="Reading speed">' + listen.rate + "×</button>" +
      '<span class="lx-credit">' + credit + "</span>" +
      '<button class="lx-pclose" aria-label="Stop reading">×</button>');
    bar.querySelector(".lx-pp").addEventListener("click", togglePlay);
    bar.querySelectorAll("[data-p]").forEach(function (b) {
      b.addEventListener("click", function () { listen.moved = false; jumpTo(listen.idx + +b.dataset.p, listen.playing); });
    });
    bar.querySelector(".lx-rate").addEventListener("click", function () { cycleRate(this); });
    bar.querySelector(".lx-pclose").addEventListener("click", stopListening);
    counter.parentNode.insertBefore(bar, counter);
    root.classList.add("lx-listening");
    relayout();
  }
  function mediaSession() {
    if (!("mediaSession" in navigator) || typeof MediaMetadata !== "function") return;
    var d = layerData.audio, info = recordingInfo(recording());
    navigator.mediaSession.metadata = new MediaMetadata({
      title: chapterLabel(), album: bookTitle,
      artist: byline() + (listen.mode === "audio" && d ? (info.ai ? " · AI narration" : " · read by " + info.reader) : "")
    });
    [["play", play], ["pause", pause],
     ["previoustrack", function () { jumpTo(listen.idx - 1, listen.playing); }],
     ["nexttrack", function () { jumpTo(listen.idx + 1, listen.playing); }]].forEach(function (h) {
      try { navigator.mediaSession.setActionHandler(h[0], h[1]); } catch (e) {}
    });
  }

