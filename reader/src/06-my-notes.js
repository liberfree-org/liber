  /* ---------- my notes: the reader's own notes, a layer like any other ----------
     Kept on this device, keyed to paragraph IDs, sitting on top of the text and never inside it.
     Export gives a plain notes layer file that any Liber reader can load as an extension. */
  function myNotes() { return load(bookKey + "mynotes", []); }
  function saveMyNotes(list) {
    save(bookKey + "mynotes", list); save(bookKey + "mynotes:t", Date.now());
    delete layerData.mynotes; if (manifest) withExtensions(manifest);
    var A = window.LiberAccount;   /* a store's optional account backs notes up (Bookstream: see store/site/account.js) */
    if (A && A.signedIn()) A.pushNotes(bookDir(), bookSlug(), manifest && manifest.id).catch(function () {});
  }
  function bookDir() { return location.pathname.replace(/[^\/]*$/, ""); }
  /* When a store's account is present: sync this book's notes, and open notes someone shared by link (?notes=). */
  function accountHooks() {
    var A = window.LiberAccount;
    if (!A || !manifest) return;
    if (A.signedIn()) A.syncNotes(bookDir(), bookSlug(), manifest.id).then(function (changed) {
      if (!changed) return;
      saveMyNotesQuiet(); reapplyKind("mynotes").then(relayout);
    }).catch(function () {});
    if (A.syncBookmarks && A.signedIn()) A.syncBookmarks(bookDir(), bookSlug(), manifest.id).then(function (changed) { if (changed) markBookmarks(); }).catch(function () {});
    var sid = new URLSearchParams(location.search).get("notes");
    if (sid && !installed().some(function (x) { return x.id === "shared-" + sid; })) A.sharedNotes(sid).then(function (d) {
      if (!d || !Array.isArray(d.items) || (d.book_id && d.book_id !== manifest.id)) return;
      var list = installed();
      list.push({ id: "shared-" + sid, kind: "notes", title: "Shared notes", description: "A reader’s notes, shared by link.",
        by: "A reader’s own notes, shared from " + (A.name || "a store") + ".", ai: false,
        data: { items: d.items.filter(function (n) { return n && n.at && n.text; }), ai: false, title: "Shared notes" } });
      save(bookKey + "ext", list); withExtensions(manifest);
      reapplyKind("notes").then(relayout); toast("Showing a reader’s shared notes. Turn them off in ⚙ › Extensions.");
    });
  }
  function saveMyNotesQuiet() { delete layerData.mynotes; if (manifest) withExtensions(manifest); layerOn = layerOn || {}; if (!("mynotes" in layerOn)) layerOn.mynotes = true; }
  function applyMyNotes(d) {
    d.items.forEach(function (it, i) {
      var p = document.getElementById(it.at);
      if (!p || !section.contains(p)) return;
      var q = norm(it.quote || "").trim(), r = q ? findQuote(p, q) : null;
      if (!r) { q = norm(p.textContent).trim().split(" ").slice(0, 6).join(" "); r = q ? findQuote(p, q) : null; }
      if (!r) return;
      wrap(p, r[0], r[1], function () {
        var s = el("span", "lx-mynote");
        s.dataset.mynote = i; s.tabIndex = 0; s.setAttribute("role", "button"); s.setAttribute("aria-label", "Your note");
        return s;
      });
    });
  }
  function showMyNote(span) { var it = myNotes()[+span.dataset.mynote]; if (it) myNoteSheet(document.getElementById(it.at), it.quote, +span.dataset.mynote); }
  function myNoteSheet(p, quote, index) {
    if (!p) return;
    var list = myNotes(), it = index != null ? list[index] : null;
    quote = quote ? norm(quote).trim() : "";
    var shown = trimQuote(quote || p.textContent);
    if (shown.length > 160) shown = shown.slice(0, 157).replace(/\s+\S*$/, "") + " …";
    var s = sheet('<div class="lx-kicker">My note</div><form class="lx-mynote-form">' +
      '<p class="lx-hint">On: “' + esc(shown) + "”" + (isChapter ? " · " + esc(chapterLabel()) : "") + "</p>" +
      '<textarea name="text" rows="5" maxlength="4000" required aria-label="Your note" placeholder="Write a note. Only you see it.">' + esc(it ? it.text : "") + "</textarea>" +
      '<div class="lx-actions"><button type="submit" class="lx-primary">Save</button>' + (it ? '<button type="button" data-del>Delete</button>' : "") + "</div>" +
      '<p class="lx-hint">Kept on this device. Export your notes from ⚙ to keep or share them.</p></form>', "lx-settings", "My note");
    var f = s.querySelector("form"), ta = f.querySelector("textarea");
    setTimeout(function () { ta.focus(); }, 50);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = ta.value.trim(), all = myNotes();
      if (!text) return;
      if (it) { all[index] = { at: it.at, quote: it.quote, text: text, t: Date.now() }; }
      else all.push({ at: p.id, quote: quote || norm(p.textContent).trim().split(" ").slice(0, 6).join(" "), text: text, t: Date.now() });
      saveMyNotes(all);
      layerOn = layerOn || {}; layerOn.mynotes = true; save(bookKey + "layers", layerOn);
      closeSheet(); reapplyKind("mynotes").then(relayout); toast("Note saved");
    });
    var del = f.querySelector("[data-del]");
    if (del) del.addEventListener("click", function () {
      var all = myNotes(); all.splice(index, 1); saveMyNotes(all);
      closeSheet(); reapplyKind("mynotes").then(relayout); toast("Note deleted");
    });
  }
