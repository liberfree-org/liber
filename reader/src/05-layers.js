  /* ---------- layers ---------- */
  var manifest = null, layerData = {}, layerOn = load(bookKey + "layers", null);
  var LAYERS = {
    plates: { apply: applyPlates, remove: function () {
      pageMedia = pageMedia.filter(function (m) { return m.kind !== "plate"; }); updateMedia(); } },
    notes: { apply: applyNotes, remove: function () { unwrap(".lx-note"); } },
    money: { apply: applyMoney, remove: function () { unwrap(".lx-money"); } },
    people: { apply: applyPeople, remove: function () { unwrap(".lx-name"); } },
    wiki: { apply: applyWiki, remove: function () { unwrap(".lx-wiki"); } },
    music: { apply: function (d, id) { applyCues("music", d, id); }, remove: function () { removeCues("music"); } },
    sound: { apply: function (d, id) { applyCues("sound", d, id); }, remove: function () { removeCues("sound"); } },
    regions: { apply: applyRegions, remove: removeRegions },
    mynotes: { apply: applyMyNotes, remove: function () { unwrap(".lx-mynote"); } },
    timeline: { only: function (l) { return !!l.clock; },
      apply: function (d) {
        if (!d.clock) return;
        clock = { label: d.clock.label || "Day", of: d.clock.of,
          items: d.items.filter(function (it) { return it.day != null; }).sort(function (x, y) { return x.at < y.at ? -1 : x.at > y.at ? 1 : 0; }) };
        updateCounter();
      },
      remove: function () { clock = null; updateCounter(); } },
    translation: { apply: applyTranslation, remove: removeTranslation },
    places: { apply: applyPlaces, remove: function () {
      pageMedia = pageMedia.filter(function (m) { return m.kind !== "place"; }); updateMedia(); closeDock(); } }
  };

  /* The original-language edition (a "translation" layer): shown in place of the text while it is on,
     paragraph by paragraph at the same place. The book's own files never change; turning it off
     puts the text back exactly as it was. Notes and names are taken off first and put back after. */
  var swapped = null, swappedBadge = "", swappedData = null;
  /* A translation's text is plain, with two marks: **bold** and [a link](href). Built as nodes, never as HTML,
     so a layer (or an extension) can't slip in markup or script. Links stay inside the book or go to https. */
  function putInline(target, text) {
    text.split("\n").forEach(function (line, i) {
      if (i) target.appendChild(document.createElement("br"));
      var re = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g, at = 0, m;
      while ((m = re.exec(line))) {
        if (m.index > at) target.appendChild(document.createTextNode(line.slice(at, m.index)));
        if (m[1] != null) { var b = document.createElement("strong"); b.textContent = m[1]; target.appendChild(b); }
        else if (/^(https:\/\/|[\w.-]+\.html\b|#)/.test(m[3])) { var a = document.createElement("a"); a.href = m[3]; a.textContent = m[2]; target.appendChild(a); }
        else target.appendChild(document.createTextNode(m[2]));
        at = re.lastIndex;
      }
      if (at < line.length) target.appendChild(document.createTextNode(line.slice(at)));
    });
  }
  /* A picture's caption in the edition on the page (a translation layer may carry "captions" by image file). */
  function capOf(it) {
    var c = swappedData && swappedData.captions;
    return (c && it && (c[it.full] || c[it.thumb])) || (it && it.caption) || "";
  }
  function reapply(kinds) { kinds.forEach(function (k) { reapplyKind(k); }); }
  function applyTranslation(d) {
    if (swapped) return;
    /* A partial translation (say, chapter 1 only) leaves chapters it doesn't cover as they are. */
    if (!d.items.some(function (it) { var e = document.getElementById(it.at); return e && section.contains(e); })) return;
    ["notes", "people", "wiki", "mynotes", "music", "sound"].forEach(function (id) { if (LAYERS[id]) LAYERS[id].remove(); });
    swapped = []; swappedBadge = d.badge || ""; swappedData = d;
    var byAt = {};
    d.items.forEach(function (it) { byAt[it.at] = it; });
    section.querySelectorAll("p[id], table[id], h1[id], h2[id], h3[id]").forEach(function (el) {
      var it = byAt[el.id], target = el.tagName === "H1" ? el.querySelector(".sub") || (it && el.querySelector(".label")) : el;
      if (!target || swapped.some(function (x) { return x.el === target; })) return;   /* already hidden, as part of the passage before */
      swapped.push({ el: target, html: target.innerHTML, lang: target.getAttribute("lang"), hidden: target.style.display });
      if (it) {
        var tl = target.querySelector(".try-label"), text = it.text;
        target.textContent = "";
        if (tl && d.tryLabel && text.indexOf(d.tryLabel) === 0) {   /* "Try it" boxes keep their label, in the other language */
          var lab = document.createElement("span"); lab.className = "try-label"; lab.textContent = d.tryLabel; target.appendChild(lab); target.appendChild(document.createTextNode(" "));
          text = text.slice(d.tryLabel.length).replace(/^[.:!]?\s*/, "");
        }
        putInline(target, text);
        target.setAttribute("lang", d.lang || "fr");
        (it.span || []).slice(1).forEach(function (sid) { var o = document.getElementById(sid); if (o) { swapped.push({ el: o, html: o.innerHTML, lang: o.getAttribute("lang"), hidden: o.style.display }); o.style.display = "none"; } });
      } else if (!/^H\d$/.test(el.tagName) && target.style.display !== "none") {   /* headings without a counterpart stay */
        target.style.display = "none";   /* no counterpart in the other edition */
      }
    });
    root.classList.add("lx-translated");
  }
  function removeTranslation() {
    if (!swapped) return;
    swapped.forEach(function (x) {
      x.el.innerHTML = x.html; x.el.style.display = x.hidden;
      if (x.lang) x.el.setAttribute("lang", x.lang); else x.el.removeAttribute("lang");
    });
    swapped = null; swappedData = null;
    root.classList.remove("lx-translated");
    reapply(["notes", "people", "wiki", "mynotes", "music", "sound"]);
  }

  /* Pictures never sit in the text: the top-bar button lights up when the page has one ("preserve the book"). */
  function applyPlates(d) {
    d.items.forEach(function (it, i) {
      var p = document.getElementById(it.at);
      if (p && section.contains(p)) pageMedia.push({ kind: "plate", i: i, p: p });
    });
  }
  /* The map is media too: the button lights when the story moves to a new place,
     names a place, or follows a journey. Staying put doesn't light it. */
  function applyPlaces(d) {
    var prevScene = d.start;
    d.items.forEach(function (it, i) {
      var moment = it.kind !== "scene" || it.place !== prevScene;
      if (it.kind === "scene") prevScene = it.place;
      var p = document.getElementById(it.at);
      if (moment && p && section.contains(p)) pageMedia.push({ kind: "place", i: i, p: p, it: it });
    });
  }
  function applyNotes(d, layerId) {
    markQuotes(section, d.items, true, function (it, i) { return tapSpan("lx-note", { note: i, layer: layerId || "notes" }); });
  }
  function applyMoney(d) {
    markQuotes(section, d.items, false, function (it, i) { return tapSpan("lx-money", { money: i }); });
  }
  /* An anthology's people belong to their own story: a person (or their family) can say which
     chapters they are in ("in": ["ch-003.html", "ch-004.html"]), so "Gabriel" in one story is never
     taken for another story's Gabriel. Without "in", a name counts anywhere in the book. */
  function inScope(it, d) {
    var fam = it.family && (d.families || []).filter(function (f) { return f.id === it.family; })[0];
    var only = it.in || (fam && fam.in);
    return !Array.isArray(only) || only.indexOf(file) >= 0;
  }
  var names = null, nameFile = null;
  function applyPeople(d) {
    if (nameFile !== file) { names = null; nameFile = file; }   /* read-to-me can swap in the next chapter */
    if (!names) names = nameFinder(d.items.filter(function (person) { return inScope(person, d); }), function (person) { return person.id; }, true);
    markNames(section, names, false, function (id) { return tapSpan("lx-name", { person: id }); });
  }

  /* Page color (a "regions" layer): the paper takes a faint color from where the story is.
     regions: { id: { title, paper: { light, sepia, dark } } }; items, in book order: { at, region }, each from its
     paragraph on. Only the paper changes, never the ink. A theme the layer has no color for (E-ink) keeps its own.
     The colors are kept on this device while the layer is on, so the next chapter opens in its color at once. */
  var regions = load(bookKey + "regions", null);
  function applyRegions(d) {
    regions = { regions: d.regions || {}, items: d.items || [] };
    save(bookKey + "regions", regions);
    colorPage();
  }
  function removeRegions() {
    regions = null;
    try { localStorage.removeItem(bookKey + "regions"); } catch (e) {}
    colorPage();
  }
  function themeNow() {
    return root.getAttribute("data-theme") || (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  }
  function regionHere() {
    if (!regions || !isChapter) return "";
    /* Headings have no place in the order (c011-h), so a chapter's first page goes with its first paragraph. */
    var list = [].slice.call(blocks()), b = list.slice(Math.max(0, list.indexOf(currentBlock()))).filter(function (n) { return /^c\d+-p/.test(n.id); })[0], at = "";
    if (b) regions.items.forEach(function (it) { if (it.at <= b.id) at = it.region; });
    return at;
  }
  function colorPage() {
    var id = regionHere(), r = id && regions.regions[id], color = r && r.paper && r.paper[themeNow()];
    if (/^#[0-9a-f]{6}$/i.test(color || "")) { root.style.setProperty("--paper", color); root.setAttribute("data-region", id); }
    else { root.style.removeProperty("--paper"); root.removeAttribute("data-region"); }
  }
  if (window.matchMedia) {
    var night = matchMedia("(prefers-color-scheme: dark)");
    if (night.addEventListener) night.addEventListener("change", colorPage);
  }

  /* Wikipedia links: real people, places and things, linked on their first mention in the chapter only,
     so the page never fills up with underlines. Summaries are Liber's own writing; the link goes to Wikipedia. */
  /* Tap-to-play cues: a "music" layer (♪, period tunes the text mentions, e.g. the fiddle on the expedition) and a
     "sound" layer (a speaker, natural sounds such as wolves or thunder). A small button after the paragraph, one of
     each kind at most; nothing ever plays by itself, and only one plays at a time. Tapping it pauses the narration,
     and the narration always wins: when it starts, the cue fades out. Items: { at, quote, track };
     tracks: { id: { title, src, about } }. The button holds no text (♪ is CSS, the speaker a hidden picture), so it is never read aloud. */
  var CUES = {
    music: { name: "Music", mark: "♪ ", again: "♪", icon: "" },
    sound: { name: "Sound", mark: "", again: "the speaker", icon: '<svg viewBox="0 0 24 24" width="1.2em" height="1.2em" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor"/>' +
      '<path d="M15 9a4.2 4.2 0 0 1 0 6M17.6 6.4a8 8 0 0 1 0 11.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' }
  };
  var music = null;   /* the cue now playing, of either kind */
  function applyCues(kind, d, id) {
    var cue = CUES[kind];
    (d.items || []).forEach(function (it) {
      var p = document.getElementById(it.at), tr = d.tracks && d.tracks[it.track];
      if (!p || !tr || !tr.src || !section.contains(p) || p.querySelector(".lx-" + kind)) return;
      var b = el("button", "lx-cue lx-" + kind, cue.icon);
      b.type = "button"; b.dataset.layer = id || kind; b.dataset.track = it.track;
      b.setAttribute("aria-label", "Play " + (tr.title || cue.name.toLowerCase()));
      b.title = (tr.title || cue.name) + (tr.about ? " · " + tr.about : "");
      b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); toggleMusic(kind, tr, b); });
      p.insertBefore(b, kind === "music" ? p.querySelector(".lx-sound") : null);   /* ♪ first, whichever layer loads first */
    });
  }
  function removeCues(kind) {
    if (music && music.kind === kind) stopMusic(0);
    document.querySelectorAll(".lx-" + kind).forEach(function (b) { b.remove(); });
  }
  function musicLit(btn) {
    document.querySelectorAll(".lx-cue").forEach(function (b) {
      b.classList.toggle("lx-lit", !!btn && b.dataset.layer === btn.dataset.layer && b.dataset.track === btn.dataset.track);
    });
  }
  function toggleMusic(kind, tr, btn) {
    var cue = CUES[kind], word = cue.name.toLowerCase();
    if (music && music.tr === tr && !music.a.paused) return stopMusic(600);
    stopMusic(0);
    if (listen && listen.playing) { pause(); toast("Reading paused for the " + word); }
    var a = new Audio(tr.src);
    music = { a: a, kind: kind, tr: tr, fade: 0 };
    a.volume = 0.85;
    a.addEventListener("ended", function () { if (music && music.a === a) { music = null; musicLit(null); } });
    a.addEventListener("error", function () { if (music && music.a === a) { music = null; musicLit(null); toast("The " + word + " couldn’t load just now."); } });
    var p = a.play();
    if (p && p.catch) p.catch(function () { if (music && music.a === a) { music = null; musicLit(null); } });
    musicLit(btn);
    toast(cue.mark + (tr.title || cue.name) + (tr.about ? " · " + tr.about : "") + ". Tap " + cue.again + " again to stop.");
  }
  /* Fade out over ms (0 = at once). iOS ignores volume, so the stop at the end is what counts there. */
  function stopMusic(ms) {
    if (!music) return;
    var m = music; music = null; musicLit(null);
    clearInterval(m.fade);
    if (!ms) { m.a.pause(); m.a.removeAttribute("src"); return; }
    var v0 = m.a.volume, t0 = Date.now();
    m.fade = setInterval(function () {
      var k = Math.min(1, (Date.now() - t0) / ms);
      try { m.a.volume = Math.max(0, v0 * (1 - k)); } catch (e) {}
      if (k >= 1) { clearInterval(m.fade); m.a.pause(); m.a.removeAttribute("src"); }
    }, 50);
  }
  function applyWiki(d, id) {
    if (!d.finder) d.finder = nameFinder(d.items, function (it, i) { return i; });
    markNames(section, d.finder, true, function (i) { return tapSpan("lx-wiki", { wiki: i, layer: id || "wiki" }); });
  }

