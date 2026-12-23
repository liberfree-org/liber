  /* ---------- bookmarks: places the reader keeps (on this device; synced when signed in to a store) ----------
     Set from the Share window, listed at the top of the chapter list, marked by a ribbon in the margin.
     Keyed to paragraph, line or picture IDs, so a bookmark survives text size, theme and layout changes. */
  var ICON_BM = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 3h12v18l-6-4.5L6 21z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  function bookmarks() { return load(bookKey + "bookmarks", []); }
  /* A store's optional account backs bookmarks up and syncs them across devices, like My notes. */
  function saveBookmarks(all) {
    save(bookKey + "bookmarks", all); save(bookKey + "bookmarks:t", Date.now());
    markBookmarks();
    var A = window.LiberAccount;
    if (A && A.pushBookmarks && A.signedIn()) A.pushBookmarks(bookDir(), bookSlug(), manifest && manifest.id).catch(function () {});
  }
  function bookmarkAt(id) { var all = bookmarks(); for (var i = 0; i < all.length; i++) if (all[i].file === file && all[i].at === id) return i; return -1; }
  function bmBtn(id) {
    if (hides("bookmarks")) return "";
    var on = bookmarkAt(id) >= 0;
    return '<button data-act="bookmark" aria-pressed="' + on + '">' + ICON_BM + (on ? "Bookmarked" : "Bookmark") + "</button>";
  }
  /* The ribbon goes on the paragraph or picture (a poem line marks its stanza). */
  function bmTarget(b) { return (b && b.closest && b.closest("p[id], figure[id]")) || b; }
  function markBookmarks() {
    section.querySelectorAll(".lx-bm").forEach(function (b) { b.classList.remove("lx-bm"); });
    if (hides("bookmarks")) return;
    bookmarks().forEach(function (b) {
      var e = b.file === file && document.getElementById(b.at);
      if (e && section.contains(e)) bmTarget(e).classList.add("lx-bm");
    });
  }
  function toggleBookmark(block, what) {
    var all = bookmarks(), i = bookmarkAt(block.id);
    if (i >= 0) all.splice(i, 1);
    else {
      var t = isFigure(block) ? figCaption(block) || "Picture" : norm(block.textContent).trim();
      if (t.length > 90) t = t.slice(0, 88).replace(/\s+\S*$/, "") + " …";
      all.push({ at: block.id, file: file, label: chapterLabel() || pageTitle(), text: t, t: Date.now() });
    }
    saveBookmarks(all);
    toast(i >= 0 ? "Bookmark removed" : "Bookmarked. Find it in the chapter list.");
    return i < 0;
  }
  function onBookmark(s, block) {
    var b = s.querySelector('[data-act="bookmark"]');
    if (b) b.addEventListener("click", function () {
      var on = toggleBookmark(block);
      b.setAttribute("aria-pressed", on);
      b.innerHTML = ICON_BM + (on ? "Bookmarked" : "Bookmark");
    });
  }
  function pageTitle() { var h = section.querySelector("h1, h2"); return h ? norm(h.textContent).trim() : document.title; }
  /* At the top of the chapter list: every bookmark in this book, in reading order. */
  function bookmarksBlock() {
    var all = bookmarks();
    if (!all.length || hides("bookmarks")) return "";
    all = all.map(function (b, i) { b.i = i; return b; }).sort(function (a, b) { return a.file < b.file ? -1 : a.file > b.file ? 1 : a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
    return '<div class="lx-kicker">Bookmarks</div><ul class="lx-bmlist">' + all.map(function (b) {
      return '<li><a href="' + esc(b.file + "#" + b.at) + '" data-bm="' + b.i + '"><strong>' + esc(b.label || "") + "</strong>" + esc(b.text || "") + "</a>" +
        '<button type="button" data-bm-del="' + b.i + '" aria-label="Remove bookmark: ' + esc(b.label || "") + '">×</button></li>';
    }).join("") + "</ul>";
  }
  function bookmarkHooks(s, again) {
    s.querySelectorAll("[data-bm]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        var b = bookmarks()[+a.dataset.bm];
        if (!b || b.file !== file) return;   /* another chapter: an ordinary link */
        e.preventDefault(); closeSheet();
        var t = document.getElementById(b.at);
        if (t) { try { history.replaceState(null, "", "#" + b.at); } catch (x) {} goTo(t); }
      });
    });
    s.querySelectorAll("[data-bm-del]").forEach(function (d) {
      d.addEventListener("click", function () {
        var all = bookmarks(); all.splice(+d.dataset.bmDel, 1); saveBookmarks(all);
        toast("Bookmark removed"); again();
      });
    });
  }
  function bookSlug() { return (manifest && manifest.id || "").split(":")[2] || location.pathname.split("/").filter(Boolean).slice(-1)[0] || "book"; }
  function exportMyNotes() {
    var list = myNotes();
    if (!list.length) { toast("No notes in this book yet"); return; }
    var file = { "liber-layer": "0.1", kind: "notes", id: bookSlug() + "-my-notes", book: manifest && manifest.id,
      title: "My notes on " + bookTitle, description: "A reader’s own notes.", by: "A reader’s notes, written by hand.",
      ai: false, mine: true, exported: new Date().toISOString().slice(0, 10),
      items: list.map(function (n) { return { at: n.at, quote: n.quote || undefined, text: n.text }; }) };
    var blob = new Blob([JSON.stringify(file, null, 1)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = bookSlug() + ".notes.json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast("Notes exported");
  }
  /* Import a notes file: your own (merged back into My notes) or someone else's (added as an extension, under their name). */
  function importNotes(done) {
    var inp = document.createElement("input");
    inp.type = "file"; inp.accept = ".json,application/json";
    inp.addEventListener("change", function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      f.text().then(function (txt) {
        var d = JSON.parse(txt);
        if (d.kind !== "notes" || !Array.isArray(d.items)) throw new Error("not notes");
        if (d.book && manifest && manifest.id && d.book !== manifest.id) { toast("Those notes are for another book"); return; }
        var items = d.items.filter(function (it) { return it && typeof it.at === "string" && typeof it.text === "string"; })
          .map(function (it) { return { at: it.at, quote: typeof it.quote === "string" ? it.quote : null, text: it.text.slice(0, 4000) }; });
        if (d.mine) {
          var all = myNotes(), have = {};
          all.forEach(function (n) { have[n.at + "|" + n.text] = 1; });
          items.forEach(function (n) { if (!have[n.at + "|" + n.text]) all.push({ at: n.at, quote: n.quote, text: n.text, t: Date.now() }); });
          saveMyNotes(all); layerOn = layerOn || {}; layerOn.mynotes = true; save(bookKey + "layers", layerOn);
          reapplyKind("mynotes").then(relayout); toast(items.length + " notes added to My notes");
        } else {
          var id = "file-" + Date.now().toString(36), list = installed();
          list.push({ id: id, kind: "notes", title: String(d.title || f.name).slice(0, 80), description: String(d.description || "").slice(0, 200),
            by: String(d.by || "Imported from a file").slice(0, 120), ai: !!d.ai, data: { items: items, ai: !!d.ai, title: String(d.title || f.name).slice(0, 80) } });
          save(bookKey + "ext", list); withExtensions(manifest);
          reapplyKind("notes").then(relayout); toast("Added “" + String(d.title || f.name).slice(0, 40) + "” to Extensions");
        }
        if (done) done();
      }).catch(function () { toast("That file isn’t a Liber notes file"); });
    });
    inp.click();
  }

  /* Non-fiction books ("fiction": false in book.json) get plain labels: places, people and a timeline, not a story,
     characters and spoilers. */
  function nonFiction() { return !!(manifest && manifest.fiction === false); }
  function layerInfo(id) {
    return manifest && (manifest.layers || []).filter(function (l) { return l.id === id; })[0];
  }
  function isOn(id) {
    if (id === "plates") return true;
    if (layerOn && id in layerOn) return layerOn[id];
    var l = layerInfo(id);
    return !!(l && l.on);
  }
  /* A layer's kind says how it is drawn (notes, translation...). A book's own layers use their id;
     extension layers name their kind, so several notes layers can be on at once. */
  function kindOf(id) {
    var l = layerInfo(id);
    return l && l.kind && LAYERS[l.kind] ? l.kind : id;
  }
  function setLayer(id, on) {
    layerOn = layerOn || {};
    layerOn[id] = on;
    var k = kindOf(id);
    if (on && k === "translation") (manifest && manifest.layers || []).forEach(function (l) {
      if (l.id !== id && kindOf(l.id) === "translation") layerOn[l.id] = false;   /* one other edition at a time */
    });
    save(bookKey + "layers", layerOn);
    return reapplyKind(k).then(relayout);
  }
  /* Take a kind off the page, then put back every layer of that kind that is on. */
  function reapplyKind(k) {
    if (!LAYERS[k]) return Promise.resolve();
    var ids = (manifest && manifest.layers || []).filter(function (l) { return usable(l) && kindOf(l.id) === k && isOn(l.id); })
      .map(function (l) { return l.id; });
    return Promise.all(ids.map(getLayer)).then(function (ds) {
      LAYERS[k].remove();
      ds.forEach(function (d, i) { if (d) LAYERS[k].apply(d, ids[i]); });
    });
  }
  function getLayer(id) {
    if (layerData[id]) return Promise.resolve(layerData[id]);
    var l = layerInfo(id);
    if (!l) return Promise.resolve(null);
    if (l.mine) return Promise.resolve(layerData[id] = { items: myNotes(), mine: true });
    if (l.data) { layerData[id] = l.data; l.data.ext = true; l.data.title = l.data.title || l.title; return Promise.resolve(l.data); }
    return fetch(l.file).then(function (r) { return r.json(); }).then(function (d) {
      if (l.ext) { d.ext = true; d.title = d.title || l.title; }
      layerData[id] = d; return d;
    }).catch(function () { return null; });
  }

