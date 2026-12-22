  /* ---------- layers ---------- */
  var manifest = null, layerData = {}, layerOn = load(bookKey + "layers", null);
  var LAYERS = {
    plates: { apply: applyPlates, remove: function () {
      pageMedia = pageMedia.filter(function (m) { return m.kind !== "plate"; }); updateMedia(); } },
    notes: { apply: applyNotes, remove: function () { unwrap(".lx-note"); } },
    money: { apply: applyMoney, remove: function () { unwrap(".lx-money"); } },
    people: { apply: applyPeople, remove: function () { unwrap(".lx-name"); } },
    wiki: { apply: applyWiki, remove: function () { unwrap(".lx-wiki"); } },
    music: { apply: applyMusic, remove: removeMusic },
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
    ["notes", "people", "wiki", "mynotes"].forEach(function (id) { if (LAYERS[id]) LAYERS[id].remove(); });
    swapped = []; swappedBadge = d.badge || ""; swappedData = d;
    var byAt = {};
    d.items.forEach(function (it) { byAt[it.at] = it; });
    section.querySelectorAll("p[id], table[id], h1[id], h2[id], h3[id]").forEach(function (el) {
      var it = byAt[el.id], target = el.tagName === "H1" ? el.querySelector(".sub") || (it && el.querySelector(".label")) : el;
      if (!target) return;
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
    reapply(["notes", "people", "wiki", "mynotes"]);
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
    d.items.forEach(function (it, i) {
      var p = document.getElementById(it.at);
      if (!p || !section.contains(p)) return;
      var q = it.quote || norm(p.textContent).trim().split(" ").slice(0, 6).join(" ");
      var r = findQuote(p, q);
      if (!r) return;
      wrap(p, r[0], r[1], function () {
        var s = el("span", "lx-note");
        s.dataset.note = i; s.dataset.layer = layerId || "notes"; s.tabIndex = 0; s.setAttribute("role", "button");
        return s;
      });
    });
  }
  function applyMoney(d) {
    d.items.forEach(function (it, i) {
      var p = document.getElementById(it.at);
      if (!p || !section.contains(p)) return;
      var r = findQuote(p, it.quote);
      if (!r) return;
      wrap(p, r[0], r[1], function () {
        var s = el("span", "lx-money");
        s.dataset.money = i; s.tabIndex = 0; s.setAttribute("role", "button");
        return s;
      });
    });
  }
  /* An anthology's people belong to their own story: a person (or their family) can say which
     chapters they are in ("in": ["ch-003.html", "ch-004.html"]), so "Gabriel" in one story is never
     taken for another story's Gabriel. Without "in", a name counts anywhere in the book. */
  function inScope(it, d) {
    var fam = it.family && (d.families || []).filter(function (f) { return f.id === it.family; })[0];
    var only = it.in || (fam && fam.in);
    return !Array.isArray(only) || only.indexOf(file) >= 0;
  }
  var nameRe = null, nameIds = [], nameFile = null;
  function applyPeople(d) {
    if (nameFile !== file) { nameRe = null; nameFile = file; }   /* read-to-me can swap in the next chapter */
    if (!nameRe) {
      var alts = [];
      d.items.forEach(function (person) {
        if (inScope(person, d)) person.names.forEach(function (n) { alts.push({ n: n, id: person.id }); });
      });
      if (!alts.length) return;
      alts.sort(function (a, b) { return b.n.length - a.n.length; });
      nameIds = alts.map(function (a) { return a.id; });
      nameRe = new RegExp("\\b(?:" + alts.map(function (a) {
        return "(" + a.n.replace(/\./g, "\\.").replace(/ /g, "\\s+") + ")";
      }).join("|") + ")\\b", "g");
    }
    section.querySelectorAll("p[id]").forEach(function (p) {
      var text = p.textContent, m, found = [];
      nameRe.lastIndex = 0;
      while ((m = nameRe.exec(text))) {
        for (var g = 1; g < m.length; g++) if (m[g] !== undefined) { found.push([m.index, m.index + m[0].length, nameIds[g - 1]]); break; }
      }
      for (var k = found.length - 1; k >= 0; k--) {
        (function (f) {
          wrap(p, f[0], f[1], function () {
            var s = el("span", "lx-name");
            s.dataset.person = f[2]; s.tabIndex = 0; s.setAttribute("role", "button");
            return s;
          });
        })(found[k]);
      }
    });
  }

  /* Wikipedia links: real people, places and things, linked on their first mention in the chapter only,
     so the page never fills up with underlines. Summaries are Liber's own writing; the link goes to Wikipedia. */
  /* Music (a "music" layer): period tunes the text mentions, e.g. the fiddle on the expedition.
     A small ♪ after the paragraph; nothing ever plays by itself. Tapping it pauses the narration,
     and the narration always wins: when it starts, the music fades out. Items: { at, quote, track };
     tracks: { id: { title, src, about } }. The button is empty text (CSS draws the ♪), so it is never read aloud. */
  var music = null;
  function applyMusic(d, id) {
    (d.items || []).forEach(function (it) {
      var p = document.getElementById(it.at), tr = d.tracks && d.tracks[it.track];
      if (!p || !tr || !tr.src || !section.contains(p) || p.querySelector(".lx-music")) return;
      var b = el("button", "lx-music");
      b.type = "button"; b.dataset.layer = id || "music"; b.dataset.track = it.track;
      b.setAttribute("aria-label", "Play " + (tr.title || "music"));
      b.title = (tr.title || "Music") + (tr.about ? " · " + tr.about : "");
      b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); toggleMusic(it.track, tr, b); });
      p.appendChild(b);
    });
  }
  function removeMusic() {
    stopMusic(0);
    document.querySelectorAll(".lx-music").forEach(function (b) { b.remove(); });
  }
  function musicLit(track) {
    document.querySelectorAll(".lx-music").forEach(function (b) { b.classList.toggle("lx-lit", !!track && b.dataset.track === track); });
  }
  function toggleMusic(track, tr, btn) {
    if (music && music.track === track && !music.a.paused) return stopMusic(600);
    stopMusic(0);
    if (listen && listen.playing) { pause(); toast("Reading paused for the music"); }
    var a = new Audio(tr.src);
    music = { a: a, track: track, fade: 0 };
    a.volume = 0.85;
    a.addEventListener("ended", function () { if (music && music.a === a) { music = null; musicLit(null); } });
    a.addEventListener("error", function () { if (music && music.a === a) { music = null; musicLit(null); toast("The music couldn’t load just now."); } });
    var p = a.play();
    if (p && p.catch) p.catch(function () { if (music && music.a === a) { music = null; musicLit(null); } });
    musicLit(track);
    toast("♪ " + (tr.title || "Music") + (tr.about ? " · " + tr.about : "") + ". Tap ♪ again to stop.");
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
    if (!d.re) {
      var alts = [];
      d.items.forEach(function (it, i) { (it.names || [it.name]).forEach(function (n) { alts.push({ n: n, i: i }); }); });
      alts.sort(function (a, b) { return b.n.length - a.n.length; });
      d.reIdx = alts.map(function (a) { return a.i; });
      d.re = new RegExp("\\b(?:" + alts.map(function (a) {
        return "(" + a.n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+") + ")";
      }).join("|") + ")\\b", "g");
    }
    var seen = {};
    section.querySelectorAll("p[id]").forEach(function (p) {
      var text = p.textContent, m, found = [];
      d.re.lastIndex = 0;
      while ((m = d.re.exec(text))) {
        for (var g = 1; g < m.length; g++) if (m[g] !== undefined) {
          var i = d.reIdx[g - 1];
          if (!seen[i]) { seen[i] = 1; found.push([m.index, m.index + m[0].length, i]); }
          break;
        }
      }
      for (var k = found.length - 1; k >= 0; k--) {
        (function (f) {
          wrap(p, f[0], f[1], function () {
            var s = el("span", "lx-wiki");
            s.dataset.wiki = f[2]; s.dataset.layer = id || "wiki"; s.tabIndex = 0; s.setAttribute("role", "button");
            return s;
          });
        })(found[k]);
      }
    });
  }

