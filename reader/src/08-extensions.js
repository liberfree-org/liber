  /* ---------- extensions: layers made by anyone, listed in the Liber extensions library ----------
     An extension is a layer file (for now: notes or a translation) keyed to one book's paragraph IDs.
     The library is /extensions/index.json on liberfree.org, built from the GitHub repo, where every
     extension arrives as a pull request. Extensions are data, never code: they cannot run scripts. */
  var EXT_KINDS = { notes: true, translation: true };
  var EXT_LIBRARY = "https://liberfree.org/extensions/index.json";
  var EXT_HOW = "https://github.com/liberfree-org/liber/blob/main/EXTENSIONS.md";
  function installed() { return load(bookKey + "ext", []); }
  function withExtensions(m) {
    m.layers = (m.layers || []).filter(function (l) { return !l.ext; }).concat(installed().filter(function (x) {
      return EXT_KINDS[x.kind];
    }).map(function (x) {
      return { id: "ext-" + x.id, kind: x.kind, file: x.file, data: x.data, title: x.title, about: x.description, ai: x.ai,
        by: x.by, lang: x.lang, badge: x.badge, ext: true, on: true };
    }));
    m.layers = m.layers.filter(function (l) { return l.id !== "mynotes"; });
    if (myNotes().length && !hides("notes")) m.layers.push({ id: "mynotes", kind: "mynotes", title: "My notes",
      about: "Your own notes, kept on this device.", ai: false, mine: true, on: true });
    return m;
  }
  function libraryUrl() {
    /* Same site when served from liberfree.org or a preview; the public library otherwise (a downloaded book). */
    return /^https?:/.test(location.protocol) ? "/extensions/index.json" : EXT_LIBRARY;
  }
  /* The library, fetched once per page, narrowed to extensions made for this book. */
  var extLibJob = null;
  function extensionsForBook() {
    if (!extLibJob) extLibJob = fetch(libraryUrl()).then(function (r) { return r.json(); }).then(function (lib) {
      var bookId = manifest && manifest.id;
      return (lib.extensions || []).filter(function (x) { return EXT_KINDS[x.kind] && (x.book === bookId || x.book === "*"); });
    }).catch(function (e) { extLibJob = null; throw e; });
    return extLibJob;
  }
  function extensionRows() {
    var list = installed();
    if (!list.length) return '<p class="lx-hint">None yet. Extensions are layers made by readers and contributors: extra notes, guides, other languages.</p>';
    return list.map(function (x) {
      var id = "ext-" + x.id;
      return '<label class="lx-toggle"><input type="checkbox" data-layer="' + esc(id) + '"' + (isOn(id) ? " checked" : "") +
        "><span><strong>" + esc(x.title) + "</strong><small>" + esc(x.by || "") + (x.ai ? ' · <span class="lx-ai">AI-written</span>' : "") +
        ' · <a href="#" data-ext-remove="' + esc(x.id) + '">Remove</a></small></span></label>';
    }).join("");
  }
  function extensionsSheet() {
    var s = sheet('<div class="lx-kicker">Extensions library</div>' +
      '<p class="lx-hint">Layers made by readers and contributors for this book. They sit on top of the text and never change it.</p>' +
      '<input class="lx-ext-search" type="search" placeholder="Search extensions" aria-label="Search extensions" hidden>' +
      '<div class="lx-ext-list"><p class="lx-hint">Loading the library…</p></div>' +
      '<p class="lx-hint"><a href="' + EXT_HOW + '" target="_blank" rel="noopener">Make your own extension ›</a></p>', "lx-settings lx-ext");
    var listBox = s.querySelector(".lx-ext-list"), all = [];
    function draw() {
      var q = s.querySelector(".lx-ext-search").value.toLowerCase().trim(), have = {};
      installed().forEach(function (x) { have[x.id] = true; });
      var shown = all.filter(function (x) {
        return !q || (x.title + " " + x.description + " " + (x.by || "")).toLowerCase().indexOf(q) >= 0;
      });
      listBox.innerHTML = shown.length ? shown.map(function (x) {
        return '<div class="lx-ext-item"><div><strong>' + esc(x.title) + "</strong><small>" + esc(x.description) + "<br>" +
          esc(x.by || "") + (x.ai ? ' · <span class="lx-ai">AI-written</span>' : "") + "</small></div>" +
          (have[x.id] ? '<button type="button" disabled>Added</button>' : '<button type="button" data-ext-add="' + esc(x.id) + '">Add</button>') + "</div>";
      }).join("") : '<p class="lx-hint">' + (all.length ? "Nothing matches “" + esc(q) + "”." : "No extensions for this book yet. Be the first!") + "</p>";
      listBox.querySelectorAll("[data-ext-add]").forEach(function (b) {
        b.addEventListener("click", function () {
          var x = all.filter(function (e) { return e.id === b.dataset.extAdd; })[0];
          if (!x) return;
          var base = libraryUrl().replace(/index\.json$/, "");
          var list = installed().filter(function (e) { return e.id !== x.id; });
          list.push({ id: x.id, title: x.title, description: x.description, by: x.by, ai: !!x.ai, kind: x.kind,
            lang: x.lang, badge: x.badge, file: new URL(x.file, new URL(base, location.href)).href });
          save(bookKey + "ext", list);
          withExtensions(manifest);
          setLayer("ext-" + x.id, true).then(function () { toast("Added: " + x.title); draw(); });
        });
      });
    }
    s.querySelector(".lx-ext-search").addEventListener("input", draw);
    extensionsForBook().then(function (list) {
      all = list;
      /* A search box only earns its place when there is a list worth searching. */
      s.querySelector(".lx-ext-search").hidden = all.length < 6;
      draw();
    }).catch(function () { listBox.innerHTML = '<p class="lx-hint">The library needs an internet connection.</p>'; });
  }
  /* The layers, the tabs and half of Settings need book.json, so a dropped connection gets two more tries. */
  function fetchManifest(retries) {
    return ask("book.json").then(function (r) {
      if (!r.ok) throw new Error("book.json " + r.status);
      return r.json();
    }).catch(function (e) {
      if (!retries) throw e;
      return new Promise(function (done) { setTimeout(done, 1500); }).then(function () { return fetchManifest(retries - 1); });
    });
  }
  function startLayers() {
    if (!isChapter) return Promise.resolve();
    return fetchManifest(2).then(function (m) {
      manifest = withExtensions(m); setAuthor(m);
      /* Facing-pages books keep their own Two pages setting, on by default: facing pages sit under it. */
      if (m.layout === "facing" && isChapter) { var tp = load(bookKey + "two-pages", true) !== false; if (tp !== twoPages) { twoPages = tp; relayout(); } }
      /* Settings opened before book.json arrived has no Facing pages or Layers rows: draw it again, at the same place. */
      if (openSheet && openSheet.classList.contains("lx-settings")) {
        var top = openSheet.scrollTop;
        closeSheet(); settingsPanel(); openSheet.scrollTop = top;
      }
      var jobs = (m.layers || []).filter(function (l) { return usable(l) && isOn(l.id); }).map(function (l) {
        return getLayer(l.id).then(function (d) { if (d) LAYERS[kindOf(l.id)].apply(d, l.id); });
      });
      /* Colors kept from last time, for a layer this book no longer has. */
      if (regions && !m.layers.some(function (l) { return kindOf(l.id) === "regions" && isOn(l.id); })) removeRegions();
      return Promise.all(jobs).then(notesHint).then(function () {
        if (window.LiberAccount) accountHooks(); else window.addEventListener("liber-account", accountHooks, { once: true });
      });
    }).catch(function () { manifest = manifest || null; });
  }
  /* Notes stay off so the page stays clean; say once, on this device, that they are one tap away. */
  function notesHint() {
    var l = layerInfo("notes");
    if (!l || !usable(l) || isOn("notes") || load("liber:notes-hint", 0) || tabsWanted) return;   /* with tabs, Notes is a tab */
    getLayer("notes").then(function () { if (chapterCount("notes") && !isOn("notes")) showNotesHint(); });
  }
  function showNotesHint() {
    save("liber:notes-hint", 1);
    var h = el("div", "lx-ui lx-toast lx-notes-hint",
      '<span>This book has notes. They’re off, so the page stays clean.</span> ' +
      '<button type="button" data-on>Turn on</button><button type="button" data-no aria-label="Dismiss">×</button>');
    h.setAttribute("role", "status");
    h.style.cssText = "display:flex;align-items:center;gap:0.6rem;width:max-content;max-width:calc(100vw - 2rem);border-radius:1rem;bottom:4.5rem";
    h.querySelectorAll("button").forEach(function (b) {
      b.style.cssText = "font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:1rem;padding:0.2rem 0.7rem;min-height:2rem;cursor:pointer;flex:none";
    });
    var done = function () { h.remove(); };
    h.querySelector("[data-on]").addEventListener("click", function () {
      done(); applyLayers(toggleable().filter(function (id) { return isOn(id) || id === "notes"; }));
    });
    h.querySelector("[data-no]").addEventListener("click", done);
    document.body.appendChild(h);
    setTimeout(done, 12000);
  }

