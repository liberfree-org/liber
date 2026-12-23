  /* ---------- toolbar and settings panel ---------- */
  /* ---------- layer controls: the list in Settings ---------- */
  var LAYER_NAMES = { plates: "Pictures", notes: "Notes", money: "Money", people: "Who’s who", places: "Map", wiki: "Glossary", mynotes: "My notes", regions: "Page color" };
  function usable(l) {
    var k = l.kind && LAYERS[l.kind] ? l.kind : l.id;
    return !!LAYERS[k] && (!LAYERS[k].only || LAYERS[k].only(l));
  }
  function toggleable() {
    return manifest ? (manifest.layers || []).filter(usable).map(function (l) { return l.id; }) : [];
  }
  /* How many of a layer's items sit in this chapter (for the chips and the toast). */
  function chapterCount(id) {
    var d = layerData[id], pre = "c" + ("00" + chapterNo).slice(-3) + "-";
    if (!d || !d.items) return null;
    if (id === "people") {
      var seen = {};
      section.querySelectorAll(".lx-name").forEach(function (x) { seen[x.dataset.person] = 1; });
      return Object.keys(seen).length || null;
    }
    if (kindOf(id) === "wiki") return section.querySelectorAll(".lx-wiki").length || null;
    if (id === "mynotes") return section.querySelectorAll(".lx-mynote").length || null;
    return d.items.filter(function (it) { return (it.at || "").indexOf(pre) === 0; }).length;
  }
  /* Turn several layers on or off at once, then make the change visible. */
  function applyLayers(want, label) {
    var ids = toggleable(), jobs = [], turnedOn = [];
    ids.forEach(function (id) {
      var on = want.indexOf(id) >= 0;
      if (on !== isOn(id)) { jobs.push(setLayer(id, on)); if (on) turnedOn.push(id); }
    });
    return Promise.all(jobs).then(function () {
      if (!turnedOn.length) { if (label) toast(label); return; }
      document.documentElement.classList.remove("lx-flash");
      void document.documentElement.offsetWidth;
      document.documentElement.classList.add("lx-flash");
      setTimeout(function () { document.documentElement.classList.remove("lx-flash"); }, 1600);
      var bits = turnedOn.map(function (id) {
        var n = chapterCount(id), name = LAYER_NAMES[id] || id;
        if (id === "plates") return n ? n + (n > 1 ? " pictures" : " picture") : "pictures";
        if (id === "places") return "the story map";
        if (kindOf(id) === "regions") return "page color";
        if (kindOf(id) === "translation") return (layerInfo(id) || {}).title || "the original";
        if (id === "people") return n ? n + (n > 1 ? " people" : " person") : "who’s who";
        if (id === "mynotes") return n ? n + (n > 1 ? " of your notes" : " of your notes") : "your notes";
        if (kindOf(id) === "wiki") return n ? n + (n > 1 ? " glossary words" : " glossary word") : "no glossary words";
        if (kindOf(id) === "music") return n ? n + (n > 1 ? " tunes" : " tune") : "music";
        if (kindOf(id) === "sound") return n ? n + (n > 1 ? " sounds" : " sound") : "no sounds";
        if (id === "money") return n ? n + (n > 1 ? " sums of money" : " sum of money") : "no sums of money";
        return n ? n + " " + (n > 1 ? name.toLowerCase() : name.toLowerCase().replace(/s$/, "")) : name.toLowerCase();
      });
      toast((label ? label + ": " : "") + bits.join(", ") + (isChapter ? " in this chapter" : ""));
      if (turnedOn.indexOf("plates") >= 0 || turnedOn.indexOf("places") >= 0) {
        if (mediaBtn) { mediaBtn.classList.remove("lx-pulse"); void mediaBtn.offsetWidth; mediaBtn.classList.add("lx-pulse"); }
      }
    });
  }
  /* A store can keep some features for its members: LiberAccount.membersOnly lists them ("notes", "bookmarks", "quotes",
     "shelf", "bookplate"). While nobody is signed in the reader leaves those out: buttons, panels and saved marks. What is
     saved on the device stays there, untouched. No account, or no list: nothing is left out. */
  function hides(feature) {
    var A = window.LiberAccount;
    return !!(A && Array.isArray(A.membersOnly) && A.membersOnly.indexOf(feature) >= 0 && !A.signedIn());
  }
  function joinUrl() { return window.LiberAccount.accountUrl + "?then=" + encodeURIComponent(location.pathname); }
  function joinLine() { return hides("notes") ? '<p class="lx-hint lx-join"><a href="' + esc(joinUrl()) + '">Join free to keep notes ›</a></p>' : ""; }
  /* The store's account script can arrive after the page is drawn, and a reader can sign in or out: bring the page in line. */
  var leftOut = "";
  function membersChanged() {
    var now = ["notes", "bookmarks", "quotes", "shelf", "bookplate"].filter(hides).join();
    if (now === leftOut) return;
    leftOut = now;
    root.classList.toggle("lx-no-shelf", hides("shelf"));
    markBookmarks(); bookplate(); syncLayerTabs();
    if (manifest) { withExtensions(manifest); reapplyKind("mynotes").then(relayout); }
  }
  /* Members: only when a store offers an account (window.LiberAccount). The store says what each tier includes. */
  function membersBlock() {
    var A = window.LiberAccount;
    if (!A) return "";
    var tiers = (A.tiers || []).map(function (t) {
      return '<p class="lx-hint"><strong>' + esc(t.name) + "</strong> · " + esc(t.price || "") + "<br>" + (t.items || []).map(esc).join(" · ") + "</p>";
    }).join("");
    return '<div class="lx-kicker">Membership</div>' +
      (A.signedIn() ? '<p class="lx-hint">Signed in to ' + esc(A.name) + (A.email() ? " as " + esc(A.email()) : "") + ".</p>" : "") + tiers +
      '<div class="lx-extras">' + (A.signedIn() ? '<a href="' + esc(A.quotesUrl) + '">My quotes ›</a><a href="' + esc(A.accountUrl) + '">Account ›</a>' +
        (A.signOut ? '<a href="#" data-signout>Sign out</a>' : "") :
        '<a href="' + esc(joinUrl()) + '">Sign in or join free ›</a>') + "</div>" +
      '<p class="lx-hint">Reading never needs an account.</p>';
  }
  /* The book's other editions (translation layers). With two or more, they are one choice, not a row of switches. */
  function editions(withExt) {
    return manifest ? (manifest.layers || []).filter(function (l) { return usable(l) && kindOf(l.id) === "translation" && (withExt || !l.ext); }) : [];
  }
  function originalName() {
    var code = String(manifest && manifest.language || "").split("-")[0];
    try { var n = code && new Intl.DisplayNames([code], { type: "language" }).of(code); if (n) return "Original (" + n.charAt(0).toUpperCase() + n.slice(1) + ")"; } catch (e) {}
    return "Original";
  }
  function editionOn(list) { return (list || editions(true)).filter(function (l) { return isOn(l.id); })[0]; }
  /* Show one edition (or the original, with id ""): one at a time, the rest of the layers as they were. */
  function chooseEdition(id) {
    return applyLayers(toggleable().filter(function (x) { return kindOf(x) !== "translation" ? isOn(x) : x === id; }));
  }
  var langStyled = false;
  function langStyle() {
    if (langStyled) return; langStyled = true;
    var st = document.createElement("style");
    st.textContent = STYLES("language");
    document.head.appendChild(st);
  }
  /* Each edition in its own words ("about" in book.json): a translation by Claude says so, Homer's own Greek doesn't. */
  function editionAbout(eds, on) {
    if (on && on.about) return esc(on.about) + (on.ai && !/\bAI\b/.test(on.about) ? ' · <span class="lx-ai">AI-written</span>' : "");
    return eds.every(function (l) { return !l.about || /AI-translated/i.test(l.about); }) ? '<span class="lx-ai">AI-translated, corrections welcome</span>' : "";
  }
  function languageAbout(eds, on) {
    return on && on.about ? editionAbout(eds, on) : ("The whole book in another language, paragraph by paragraph, at the same place. " + editionAbout(eds, on)).trim();
  }
  function languageRow() {
    langStyle();
    var eds = editions(false), on = editionOn(eds);
    return '<label class="lx-toggle lx-lang"><span><strong>Language</strong><small data-edition-about>' + languageAbout(eds, on) + '</small></span><select data-edition aria-label="Language">' +
      '<option value="">' + esc(originalName()) + "</option>" +
      eds.map(function (l) { return '<option value="' + esc(l.id) + '"' + (on && on.id === l.id ? " selected" : "") + ' lang="' + esc(l.lang || "") + '">' + esc(l.badge || l.title) + "</option>"; }).join("") +
      "</select></label>";
  }
  function layerRows() {
    var layers = manifest ? (manifest.layers || []).filter(function (l) { return usable(l) && l.id !== "plates" && !l.ext; }) : [];
    var menu = editions(false).length > 1, placed = false;
    return layers.map(function (l) {
      if (menu && kindOf(l.id) === "translation") { if (placed) return ""; placed = true; return languageRow(); }
      return '<label class="lx-toggle"><input type="checkbox" data-layer="' + esc(l.id) + '"' + (isOn(l.id) ? " checked" : "") +
        "><span><strong>" + esc(l.title) + "</strong><small>" + esc(l.about || "") + (l.ai ? ' · <span class="lx-ai">AI-written</span>' : "") +
        "</small></span></label>";
    }).join("");
  }
  /* No-GitHub feedback: a short note stored in Liber's Supabase table (insert-only, nobody can read it publicly). */
  var NOTE_API = "https://hxoagtvagflcnkedhasl.supabase.co/rest/v1/feedback", NOTE_KEY = "sb_publishable_7t3f-6kOy1rO5jDcrWRzQw_IkZ8-5ic";
  function noteSheet(block, passage) {
    var b = block || (section ? currentBlock() : null);
    var about = passage ? trimQuote(passage) : "";
    if (about.length > 160) about = about.slice(0, 157).replace(/\s+\S*$/, "") + " …";
    var s = sheet('<div class="lx-kicker">Feedback</div><form class="lx-fb">' +
      (about ? '<p class="lx-hint">About: “' + esc(about) + "”" + (isChapter ? " · " + esc(chapterLabel()) : "") + "</p>" : "") +
      '<textarea name="message" rows="5" maxlength="3700" required aria-label="Your feedback" placeholder="Anything at all: a typo, a bug, an idea, a question."></textarea>' +
      '<input name="email" type="email" maxlength="254" placeholder="Email, if you want a reply (optional)">' +
      '<input name="website" tabindex="-1" autocomplete="off" class="lx-hp" aria-hidden="true">' +
      '<button type="submit">Send</button>' +
      '<p class="lx-hint">No account needed. We attach this page and passage, store your note and email only to read and answer it, never share them, and delete them on request.</p>' +
      '<p class="lx-hint">On GitHub? <a href="' + esc(feedbackUrl("bug")) + '" target="_blank" rel="noopener">Report a bug</a>, ' +
      '<a href="' + esc(feedbackUrl("idea")) + '" target="_blank" rel="noopener">suggest an idea</a> or ' +
      '<a href="https://github.com/liberfree-org/liber/discussions" target="_blank" rel="noopener">join the discussion</a>.</p>' +
      "</form>", "lx-settings", "Feedback");
    var f = s.querySelector("form");
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var btnS = f.querySelector('button[type="submit"]');
      function done(msg) { closeSheet(); toast(msg); }
      if (f.website.value) return done("Thanks, sent.");
      var last = +load("liber:note", 0);
      if (Date.now() - last < 60000) return done("Please wait a minute before sending another.");
      var msg = f.message.value.trim();
      if (about) msg = "[" + (bookTitle ? bookTitle + " · " : "") + (isChapter ? chapterLabel() + " · " : "") + "“" + about + "”]\n\n" + msg;
      btnS.disabled = true; btnS.textContent = "Sending…";
      fetch(NOTE_API, {
        method: "POST",
        headers: { apikey: NOTE_KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({
          kind: "note", message: msg.slice(0, 4000), email: f.email.value.trim() || null,
          page: (location.origin + location.pathname + (b && b.id ? "#" + b.id : "")).slice(0, 500),
          device: navigator.userAgent.slice(0, 400)
        })
      }).then(function (r) {
        if (!r.ok) throw new Error(r.status);
        save("liber:note", Date.now()); done("Thanks, your feedback is sent.");
      }).catch(function () {
        btnS.disabled = false; btnS.textContent = "Send";
        toast("Couldn’t send just now. Please try again later.");
      });
    });
    setTimeout(function () { f.message.focus(); }, 50);
  }
  /* Feedback goes to GitHub issue forms, prefilled with where the reader is. */
  function feedbackUrl(kind) {
    var b = section ? currentBlock() : null;
    var where = (manifest && manifest.title ? manifest.title + ": " : "") +
      location.origin + location.pathname + (b && b.id ? "#" + b.id : "");
    var q = "template=" + (kind === "bug" ? "bug.yml" : "idea.yml") + "&where=" + encodeURIComponent(where);
    if (kind === "bug") q += "&device=" + encodeURIComponent(navigator.userAgent);
    return "https://github.com/liberfree-org/liber/issues/new?" + q;
  }
  /* Keep this book on the device: hand the .liber to the Liber reader app (liberfree.org/read).
     A book at /<slug>/ is packed at /<slug>.liber, so any store laid out that way gets the button. */
  var inApp = /\/(read|shelf)\/books\/[^\/]+\//.test(location.pathname);
  function keepRow() {
    if (inApp) return hides("shelf") ? "" : '<div class="lx-kicker">Your books</div><div class="lx-extras"><a href="../../">‹ Back to your shelf</a></div>';
    if (location.protocol === "file:") return "";
    var liber = location.origin + location.pathname.replace(/\/[^\/]*$/, "") + ".liber";
    var b = currentBlock && section ? currentBlock() : null;
    var at = isChapter ? file + (b && b.id ? "#" + b.id : "") : "";
    var href = "https://liberfree.org/read/#add=" + encodeURIComponent(liber) + (at ? "&at=" + encodeURIComponent(at) : "");
    return '<div class="lx-kicker">Offline</div><div class="lx-extras"><a href="' + esc(href) + '">Keep on this device ›</a></div>' +
      '<p class="lx-hint">Saves the whole book in the Liber reader, so it opens with no signal.</p>';
  }
  function settingsPanel() {
    /* A book with a Contents page lists its extras there, so Settings leaves them out. */
    var hasContents = manifest && manifest.extras && manifest.extras.some(function (x) { return x.file === "contents.html"; });
    var extras = manifest && manifest.extras && !hasContents ? manifest.extras.map(function (x) {
      return '<a href="' + esc(x.file) + '">' + esc(x.title) + " ›</a>";
    }).join("") : "";
    var rows = layerRows();
    var layersBlock = rows ? '<div class="lx-kicker">Layers</div><p class="lx-hint">Layers sit on top of the text. The author’s words never change.</p>' + rows : "";
    var s = sheet(
      (storeHref() ? '<a class="lx-store" href="' + storeHref() + '"><span>‹ Bookstream</span><span>More books ›</span></a>' : "") +
      '<div class="lx-extras lx-help"><a href="https://liberfree.org/help/" target="_blank" rel="noopener">Help: how to read here ›</a></div>' +
      '<div class="lx-kicker">Text size</div><div class="lx-size"><button data-size="-1" aria-label="A− smaller text">A−</button>' +
      "<span>" + Math.round(SIZES[size] * 100) + '%</span><button data-size="1" aria-label="A+ larger text">A+</button></div>' +
      '<div class="lx-kicker">Theme</div><div class="lx-theme" role="radiogroup" aria-label="Theme">' +
      [["", "Auto"], ["light", "Light"], ["sepia", "Sepia"], ["dark", "Dark"], ["eink", "E-ink"]].map(function (t) {
        var on = (load("liber:theme", "") || "") === t[0];
        return '<button type="button" role="radio" data-theme="' + t[0] + '" aria-checked="' + on + '"' + (on ? ' class="on"' : "") + ">" + t[1] + "</button>";
      }).join("") + "</div>" +
      '<label class="lx-toggle"><input type="checkbox" data-scroll' + (scrollPref ? " checked" : "") + '><span><strong>Scroll</strong>' +
      "<small>Scroll down through each chapter instead of turning pages.</small></span></label>" +
      '<label class="lx-toggle"><input type="checkbox" data-two-pages' + (twoPages ? " checked" : "") + (scrollPref ? " disabled" : "") + '><span><strong>Two pages</strong>' +
      "<small>Side by side, like an open book, when the screen is landscape.</small></span></label>" +
      (facingBook() ? '<label class="lx-toggle lx-sub"' + (twoPages ? "" : ' style="opacity:.5"') + '><input type="checkbox" data-facing' + (facingPref ? " checked" : "") + (twoPages ? "" : " disabled") + '><span><strong>Facing pages</strong>' +
        "<small>On a tablet or computer: the text on one page, its pictures and map on the other.</small></span></label>" : "") +
      (isChapter ? '<label class="lx-toggle"><input type="checkbox" data-tabs' + (tabsWanted ? " checked" : "") + '><span><strong>Tabs</strong>' +
        "<small>One tab per layer under the page: Text, Map, Pictures, Notes and more. Remembered for this book.</small></span></label>" : "") +
      layersBlock +
      (isChapter && manifest && !hides("notes") ? '<div class="lx-kicker">My notes</div><p class="lx-hint">' +
        (myNotes().length ? myNotes().length + (myNotes().length > 1 ? " notes" : " note") + " in this book, kept on this device." :
          "Tap <strong>Share</strong>, then <strong>Note</strong>, to write a note on any paragraph. Only you see it.") +
        '</p><div class="lx-extras">' + (myNotes().length ? '<a href="#" data-mynotes-export>Export my notes ›</a>' : "") +
        '<a href="#" data-mynotes-import>Import notes from a file ›</a></div>' +
        (window.LiberAccount ? (window.LiberAccount.signedIn() ?
          '<p class="lx-hint">Backed up to your ' + esc(window.LiberAccount.name) + " account.</p>" +
            (myNotes().length ? '<div class="lx-extras"><a href="#" data-mynotes-share>Share my notes as a link ›</a></div>' : "") :
          '<div class="lx-extras"><a href="' + esc(joinUrl()) + '">Back up and share notes with a free ' +
            esc(window.LiberAccount.name) + " account ›</a></div>") : "") : "") +
      (layerInfo("places") ? '<label class="lx-toggle lx-sub"><input type="checkbox" data-follow' + (mapStays() ? " checked" : "") +
        (isOn("places") ? "" : " disabled") + '><span><strong>Keep the map open while reading</strong>' +
        "<small>The map sits beside the page and " + (nonFiction() ? "shows the places each page names." : "follows the story.") + "</small></span></label>" : "") +
      (layerInfo("audio") && canSpeak() ? '<div class="lx-kicker">Read to me</div><div class="lx-voice">' +
        voiceRows() + "</div>" : "") +
      (isChapter && manifest ? '<div class="lx-ext-block"' + (installed().length ? "" : " hidden") + '><div class="lx-kicker">Extensions</div><div class="lx-ext-mine">' + extensionRows() + "</div>" +
        '<div class="lx-extras"><a href="#" data-ext-find>Find extensions ›</a></div></div>' : "") +
      plateBlock() +
      membersBlock() +
      keepRow() +
      (extras ? '<div class="lx-kicker">Explore</div><div class="lx-extras">' + extras + "</div>" : "") +
      "", "lx-settings");
    plateHooks(s);
    var mnx = s.querySelector("[data-mynotes-export]"), mni = s.querySelector("[data-mynotes-import]");
    if (mnx) mnx.addEventListener("click", function (e) { e.preventDefault(); exportMyNotes(); });
    if (mni) mni.addEventListener("click", function (e) { e.preventDefault(); importNotes(function () { closeSheet(); settingsPanel(); }); });
    var mns = s.querySelector("[data-mynotes-share]");
    if (mns) mns.addEventListener("click", function (e) {
      e.preventDefault();
      window.LiberAccount.shareNotes(bookDir(), bookSlug(), manifest && manifest.id).then(function (u) {
        if (!u) return;
        if (navigator.share && !inFrame) navigator.share({ title: "My notes on " + bookTitle, url: u }).catch(function () {});
        else if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { toast("Link to your notes copied"); });
        else window.prompt("Link to your notes", u);
      }).catch(function (x) { toast("Couldn’t share: " + x.message); });
    });
    var so = s.querySelector("[data-signout]");
    if (so) so.addEventListener("click", function (e) {
      e.preventDefault();
      window.LiberAccount.signOut().then(function () { membersChanged(); closeSheet(); settingsPanel(); toast("Signed out"); })
        .catch(function (x) { toast("Couldn’t sign out: " + x.message); });
    });
    var noteLink = s.querySelector("[data-note]");
    if (noteLink) noteLink.addEventListener("click", function (e) { e.preventDefault(); noteSheet(); });
    var find = s.querySelector("[data-ext-find]");
    if (find) find.addEventListener("click", function (e) { e.preventDefault(); extensionsSheet(); });
    /* Extensions show only for a book that has some (or that has some added). */
    var extBlock = s.querySelector(".lx-ext-block");
    if (extBlock && extBlock.hidden) extensionsForBook().then(function (list) { if (list.length) extBlock.hidden = false; }).catch(function () {});
    s.querySelectorAll("[data-ext-remove]").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault(); e.stopPropagation();
        var id = a.dataset.extRemove, lid = "ext-" + id, k = kindOf(lid);
        if (layerOn) delete layerOn[lid];
        save(bookKey + "layers", layerOn || {});
        save(bookKey + "ext", installed().filter(function (x) { return x.id !== id; }));
        delete layerData[lid];
        withExtensions(manifest);
        reapplyKind(k).then(relayout);
        closeSheet(); settingsPanel();
      });
    });
    s.querySelectorAll("[data-size]").forEach(function (b) {
      b.addEventListener("click", function () {
        size = Math.max(0, Math.min(SIZES.length - 1, size + +b.dataset.size));
        save("liber:text-scale", SIZES[size]); applySize(); relayout();
        s.querySelector(".lx-size span").textContent = Math.round(SIZES[size] * 100) + "%";
      });
    });
    s.querySelectorAll("[data-theme]").forEach(function (b) {
      b.addEventListener("click", function () {
        var t = b.dataset.theme;
        save("liber:theme", t || null);
        if (t) root.setAttribute("data-theme", t); else root.removeAttribute("data-theme");
        colorPage();
        s.querySelectorAll("[data-theme]").forEach(function (o) { o.classList.toggle("on", o === b); o.setAttribute("aria-checked", String(o === b)); });
      });
    });
    var two = s.querySelector("[data-two-pages]");
    var fBox = s.querySelector("[data-facing]");
    two.addEventListener("change", function () {
      twoPages = two.checked; save(facingBook() ? bookKey + "two-pages" : "liber:two-pages", twoPages);
      if (fBox) { fBox.disabled = !twoPages; fBox.parentNode.style.opacity = twoPages ? "" : ".5"; }
      relayout(); facingCheck(); syncFollow();
    });
    if (fBox) fBox.addEventListener("change", function () { facingPref = fBox.checked; save(bookKey + "facing", facingPref); facingCheck(); syncFollow(); });
    var tabsBox = s.querySelector("[data-tabs]");
    if (tabsBox) tabsBox.addEventListener("change", function () { save(bookKey + "tabs", tabsBox.checked);
      /* reload(), not replace(): replacing an address that has a #place with itself only scrolls, so nothing changed.
         ?tabs= goes first, or it would win over the switch. */
      try { history.replaceState(history.state, "", location.pathname + location.search.replace(/([?&])tabs=[01]&?/, "$1").replace(/[?&]$/, "") + location.hash); } catch (e) {}
      location.reload(); });
    var scr = s.querySelector("[data-scroll]");
    scr.addEventListener("change", function () { setScroll(scr.checked); two.disabled = scrollPref; });
    function syncFollow() {
      var f = s.querySelector("[data-follow]");
      if (!f) return;
      f.disabled = !isOn("places"); f.checked = isOn("places") && mapStays();
      f.parentNode.style.display = facing && facing.tabs.length < 2 ? "none" : "";   /* the map is all this facing page has: nothing to choose */
    }
    function syncAll() {
      s.querySelectorAll("[data-layer]").forEach(function (b) { b.checked = isOn(b.dataset.layer); });
      var ed = s.querySelector("[data-edition]"), now = editionOn(editions(false));
      if (ed) { ed.value = now ? now.id : ""; s.querySelector("[data-edition-about]").innerHTML = languageAbout(editions(false), now); }
      syncFollow();
    }
    s.querySelectorAll("[data-layer]").forEach(function (box) {
      box.addEventListener("change", function () {
        applyLayers(box.checked ? toggleable().filter(function (id) { return isOn(id) || id === box.dataset.layer; })
                                : toggleable().filter(function (id) { return isOn(id) && id !== box.dataset.layer; })).then(function () { syncAll(); syncLayerTabs(); });
      });
    });
    var edSel = s.querySelector("[data-edition]");
    if (edSel) edSel.addEventListener("change", function () { chooseEdition(edSel.value).then(function () { syncAll(); if (tabsBar) { tabNow = tabText = edSel.value ? "text2" : "text"; relabelLang(); markTabs(); } }); });
    voiceHooks(s);
    var follow = s.querySelector("[data-follow]");
    if (follow) follow.addEventListener("change", function () { if (follow.checked) { closeSheet(); keepMap(); } else letMapGo(); });
    syncFollow();
  }

