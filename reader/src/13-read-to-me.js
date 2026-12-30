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
  /* An anthology can be read by several people from several recordings: the layer lists them in
     "recordings" [{reader, title, page, archive, source, licence}] and a chapter says which with
     "rec" (its index). Without them, the layer's own fields cover every chapter.
     "source" names where the recording comes from ("" for none, say an author reading their own
     book); left out, it is LibriVox when the page or archive is LibriVox's, else none.
     "licence" is shown as written. */
  function recordingInfo(ch, data) {
    var d = data || layerData.audio || {}, r = (ch && d.recordings && d.recordings[ch.rec]) || {};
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
  function recordingAbout(ch, data) {
    var info = recordingInfo(ch, data);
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
  /* A book can have more than one human reading, say Homer in English and in Greek. The audio layer is the first
     reader; it lists the others in "voices" [{id, label, lang, file}], each file in the same shape as the layer.
     The pick is kept for the book. A reader who did only some chapters: the first one reads the rest. */
  var firstVoice = null, voices = [];
  function pickedVoice() {
    var id = load(bookKey + "voice", "");
    return voices.filter(function (v) { return v.id === id; })[0] || null;
  }
  function hasChapter(d, chapter) { return !!(d && d.chapters && d.chapters[chapter]); }
  function voiceFor(chapter) {
    var v = pickedVoice();
    return v && hasChapter(v.data, chapter) ? v.data : firstVoice;
  }
  function getJson(url) { return fetch(url).then(function (r) { if (!r.ok) throw r.status; return r.json(); }); }
  function loadVoice(v) {
    if (!v || v.data) return Promise.resolve();
    return getJson(v.file).then(function (d) { v.data = d; }, function () {});
  }
  function loadTimes(d, chapter) {
    var ch = hasChapter(d, chapter) ? d.chapters[chapter] : null;
    if (!ch || ch.times) return Promise.resolve();
    return getJson(ch.file).then(function (t) { ch.times = t; }, function () {});
  }
  /* Make the picked reader the one that plays, with the timings of the chapter on the page. */
  function useVoice(d) {
    if (d) layerData.audio = d;
    var ch = hasChapter(d, file) ? d.chapters[file] : null;
    audioTimes = null;
    if (!ch || !ch.times) return;
    audioTimes = ch.times.items.map(function (it) { return { el: document.getElementById(it.at), t: it.t }; })
      .filter(function (it) { return it.el; });
    audioTimes.end = ch.times.end || ch.duration;
    if (!audioTimes.length) audioTimes = null;
  }
  /* Every reader's files for this chapter, fetched when Settings opens: a pick can then start the sound within the
     tap itself, as iPhones insist. */
  function readyVoices() {
    if (!voices.length) return Promise.resolve();
    return Promise.all([loadTimes(firstVoice, file)].concat(voices.map(function (v) {
      return loadVoice(v).then(function () { return loadTimes(v.data, file); });
    })));
  }
  function readingNow() {
    if (!listen || listen.idx < 0) return null;
    return listen.mode === "audio" ? audioTimes[listen.idx].el : blocks()[listen.idx];
  }
  /* A new pick in Settings: whoever was reading stops, and the new voice goes on from the same paragraph. */
  function switchVoice(value) {
    save("liber:voice", value === "device" ? "device" : "recording");
    if (value !== "device" && firstVoice) save(bookKey + "voice", value.indexOf("voice:") === 0 ? value.slice(6) : "");
    var goOn = !!listen, at = readingNow(), picked = pickedVoice();
    if (goOn) { stopListening(); closeSheet(); }
    ahead = null;   /* the next chapter was fetched for the voice before */
    if (!firstVoice) { if (goOn) startListening(at); return; }
    function go() {
      if (pickedVoice() !== picked) return;   /* changed again meanwhile */
      if (listen) { goOn = true; at = readingNow(); stopListening(); }
      useVoice(voiceFor(file));
      if (goOn) startListening(at);
    }
    var d = voiceFor(file);
    if ((!picked || picked.data) && (!hasChapter(d, file) || d.chapters[file].times)) go();
    else loadVoice(picked).then(function () { return loadTimes(voiceFor(file), file); }).then(go);
  }
  /* The choices in ⚙ > Read to me. */
  function voiceAbout(v) {
    if (!v.data) return "";
    if (hasChapter(v.data, file)) return recordingAbout(v.data.chapters[file], v.data);
    var info = recordingInfo(null, v.data);
    return [info.source, info.licence].filter(Boolean).concat("").join(". ") + "Not in this chapter, so " +
      (hasChapter(firstVoice, file) ? recordingInfo(firstVoice.chapters[file], firstVoice).reader : "your device") + " reads it.";
  }
  function voiceRows() {
    var device = load("liber:voice", "recording") === "device", picked = pickedVoice();
    var d = firstVoice || layerData.audio, ch = d && d.chapters && d.chapters[file];
    function row(value, on, name, about) {
      return '<label><input type="radio" name="lx-voice" value="' + esc(value) + '"' + (on ? " checked" : "") + "><span><strong>" + esc(name) +
        "</strong><small>" + esc(about) + "</small></span></label>";
    }
    return row("recording", !device && !picked, (d && recordingInfo(ch, d).reader) || "Human recording", recordingAbout(ch, d)) +
      voices.map(function (v) { return row("voice:" + v.id, !device && picked === v, v.label || v.id, voiceAbout(v)); }).join("") +
      row("device", device, "Your device’s voice", "Works offline. Sounds like your phone.");
  }
  function voiceHooks(s) {
    var radios = s.querySelectorAll('[name="lx-voice"]');
    radios.forEach(function (r) { r.addEventListener("change", function () { switchVoice(r.value); }); });
    if (radios.length) readyVoices().then(function () {
      voices.forEach(function (v) {
        radios.forEach(function (r) {
          if (r.value === "voice:" + v.id) r.parentNode.querySelector("small").textContent = voiceAbout(v) || "Can’t be reached just now.";
        });
      });
    });
  }
  /* Fetch the small timing files ahead, so a tap can start the sound at once (iPhones insist). */
  function prefetchAudio() {
    if (!isChapter || !layerInfo("audio")) return;
    getLayer("audio").then(function (d) {
      if (!d) return;
      firstVoice = d; voices = d.voices || [];
      return loadVoice(pickedVoice()).then(function () { return loadTimes(voiceFor(file), file); })
        .then(function () { useVoice(voiceFor(file)); });
    }).catch(function () {}).then(function () {
      if (listenBtn) listenBtn.hidden = !recording() && !canSpeak();
      var cont = null;
      try { cont = sessionStorage.getItem("liber:listen"); sessionStorage.removeItem("liber:listen"); } catch (e) {}
      if (cont) startListening(blocks()[0], true);
    });
  }
  /* The end of this segment: go on to the next one, or to the next chapter. */
  function segmentEnd() {
    if (!listen || listen.ending) return;
    if (listen.tape.nextPart()) { play(); return; }
    listen.ending = true;
    nextChapter();
  }
  function readingIndex(block) {
    var list = listen.mode === "audio" ? audioTimes.map(function (x) { return x.el; }) : [].slice.call(blocks());
    var i = list.indexOf(block);
    /* No time for this paragraph in the recording: start from the last one before it that has one. */
    if (i < 0 && block) list.forEach(function (x, k) { if (x.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING) i = k; });
    return i < 0 ? 0 : i;
  }
  function startListening(from, continuing) {
    if (listen) return togglePlay();
    var rec = recording();
    listen = { mode: rec ? "audio" : "voice", idx: -1, rate: load("liber:rate", 1), playing: false, moved: false };
    playerBar();
    var i = readingIndex(from || currentBlock());
    if (listen.mode === "audio") {
      listen.tape = makeTape(rec, listen.rate);
      var a = listen.audio = listen.tape.audio;
      var t0 = i === 0 && page === 0 ? 0 : Math.max(0, audioTimes[i].t - 0.3);
      a.addEventListener("timeupdate", audioTick);
      a.addEventListener("play", function () { setPlaying(true); });
      a.addEventListener("pause", function () { if (!a.ended) setPlaying(false); });
      a.addEventListener("ended", segmentEnd);
      listen.tape.seek(t0);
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
      listen.tape.seek(audioTimes[i].t);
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
     so a paragraph that runs over a page turns the page when the voice gets to the words on the next one. */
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
  /* The page that holds the word the voice has reached: the letter frac of the way through the paragraph's text.
     (The paragraph's own boxes can't tell: there is one per column, all equally wide however few lines they hold.) */
  function pageAt(p, frac) {
    if (p.getClientRects().length < 2) return pageOf(p);
    var walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), nodes = [], total = 0, n, r = document.createRange();
    while ((n = walk.nextNode())) {
      r.selectNodeContents(n);
      if (r.getClientRects().length) { nodes.push(n); total += n.length; }   /* not what is hidden */
    }
    var at = Math.min(total - 1, Math.floor(frac * total)), base = section.getBoundingClientRect().left, k = 0;
    while (k < nodes.length - 1 && at >= nodes[k].length) at -= nodes[k++].length;
    for (; k >= 0 && k < nodes.length; at = k ? nodes[k - 1].length - 1 : -1, k--) {
      for (; at >= 0; at--) {   /* a space at a line's end has no box: use the letter before it, in the words before if need be */
        r.setStart(nodes[k], at); r.setEnd(nodes[k], at + 1);
        var box = r.getClientRects()[0];
        if (box && box.width) return Math.max(0, Math.floor((box.left - base + 2) / width));
      }
    }
    return pageOf(p);
  }
  function audioTick() {
    if (!listen || listen.mode !== "audio") return;
    if (listen.tape.seekTo) return;
    if (listen.tape.partOver()) return segmentEnd();
    var t = listen.tape.now() + 0.15, i = timeIndex(audioTimes, t);
    /* A journal keeper the reader has set aside: skip his entries in the recording too. */
    if (!audioTimes[i].el.getClientRects().length) {
      var j = i + 1;
      while (j < audioTimes.length && !audioTimes[j].el.getClientRects().length) j++;
      if (j < audioTimes.length) listen.tape.seek(audioTimes[j].t); else segmentEnd();
      return;
    }
    setReading(i, timeWithin(audioTimes, i, t));
  }
  function speakFrom(i) {
    var list = blocks(), p = list[i];
    while (p && !p.getClientRects().length) p = list[++i];   /* skip what is set aside (another journal keeper's entries) */
    listen.gen = (listen.gen || 0) + 1;
    var gen = listen.gen;
    speechSynthesis.cancel();
    if (!p) return nextChapter();
    setReading(i, 0); setPlaying(true);
    speakText(p.textContent, {
      lang: (manifest && manifest.language) || "en-GB",
      rate: function () { return listen.rate; },
      alive: function () { return !!listen && gen === listen.gen; },
      progress: function (f) { setReading(i, f); },
      done: function () { speakFrom(i + 1); },
      fail: function () { setPlaying(false); }
    });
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
      a.voice = voiceFor(href);
      return loadTimes(a.voice, href);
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
    useVoice(a.voice);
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
      listen.tape.carryOn(rec);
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
    if (listen.audio) listen.tape.setRate(listen.rate);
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

