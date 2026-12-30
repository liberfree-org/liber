/* Liber reader app: the shelf, adding books, keeping them offline.
   A book is a .liber file (a zip of plain HTML). The app unpacks it into this device's storage,
   where the service worker (sw.js) serves it as <this folder>/books/<slug>/..., so the book runs
   exactly as it does online, with its own liber.js. No account, no tracking.
   MIT licence, The Liber contributors. */
(function () {
  "use strict";
  var BASE = location.pathname.replace(/[^\/]*$/, "");      /* /read/ or a store's /shelf/ */
  var BOOKS = "liber-books-v1";
  var $ = function (id) { return document.getElementById(id); };
  function load(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function mb(n) { return (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + " MB"; }
  var canStore = "serviceWorker" in navigator && "caches" in window;

  /* ---------- the shelf ---------- */
  function shelf() { return load("liber:shelf", []); }
  function setShelf(list) { save("liber:shelf", list); }
  function bookDir(slug) { return BASE + "books/" + slug + "/"; }
  function place(slug) { return load("liber:" + bookDir(slug) + "place", null); }

  function render() {
    var list = shelf(), ul = $("shelf");
    ul.innerHTML = "";
    $("empty").hidden = list.length > 0;
    list.slice().sort(function (a, b) { return (b.opened || b.added || 0) - (a.opened || a.added || 0); }).forEach(function (b) {
      var p = place(b.slug), total = b.chapters || 0;
      var href = bookDir(b.slug) + (p && p.file ? p.file + (p.id ? "#" + p.id : "") : "index.html");
      var where = p && p.ch ? (p.label || "Chapter " + p.ch + (total ? " of " + total : "")) : "Not started";
      var pct = p && p.ch && total ? Math.round(((p.ch - 1) + (p.pages ? (p.page || 1) / p.pages : 0)) / total * 100) : 0;
      var li = document.createElement("li");
      li.innerHTML = '<a class="open" href="' + esc(href) + '">' +
        '<img src="' + esc(bookDir(b.slug) + (b.cover || "images/cover.jpg")) + '" alt="">' +
        '<div class="t">' + esc(b.title) + '</div><div class="a">' + esc(b.author || "") + "</div>" +
        '<div class="where">' + esc(where) + "</div>" +
        (pct ? '<div class="bar" aria-hidden="true"><i style="width:' + pct + '%"></i></div>' : "") + "</a>" +
        '<button class="more" type="button" aria-label="Options for ' + esc(b.title) + '">⋯</button>' +
        '<button class="rm" type="button" aria-label="Remove ' + esc(b.title) + ' from this shelf">Remove</button><div class="ask" hidden></div>';
      li.querySelector("a.open").setAttribute("aria-label", b.title + (b.author ? ", " + b.author : "") + ". " + where + ".");
      li.querySelector("a.open").addEventListener("click", function () {
        var l = shelf(); l.forEach(function (x) { if (x.slug === b.slug) x.opened = Date.now(); }); setShelf(l);
      });
      li.querySelector(".more").addEventListener("click", function () { options(li, b); });
      li.querySelector(".rm").addEventListener("click", function () { askRemove(li, b); });
      ul.appendChild(li);
      if (b.update && navigator.onLine) checkUpdate(b, li);
    });
    showStorage();
    elsewhere();
  }
  /* Books kept on your other synced devices but not this one: one tap to add, opening at the synced place. */
  function elsewhere() {
    var S = window.LiberSync, doc = S && S.state() && S.doc(), ul = $("elsewhere");
    var have = shelf().map(function (x) { return x.id; }), rows = [];
    if (doc && doc.books) Object.keys(doc.books).forEach(function (id) {
      var b = doc.books[id];
      if (have.indexOf(id) < 0 && b.source && /\.liber(\?|$)/.test(b.source)) rows.push(b);
    });
    ul.innerHTML = "";
    $("elsewhere-wrap").hidden = !rows.length;
    rows.forEach(function (b) {
      var li = document.createElement("li");
      li.innerHTML = "<span>" + esc(b.title) + "<small>" + esc(b.author || "") + (b.place && b.place.ch ? " · " + esc(b.place.label || "Chapter " + b.place.ch) : "") + "</small></span>" +
        '<button class="btn" type="button" aria-label="Add ' + esc(b.title) + '">Add</button>';
      li.querySelector("button").addEventListener("click", function () {
        addFromUrl(b.source, b.place ? b.place.file + (b.place.id ? "#" + b.place.id : "") : null);
      });
      ul.appendChild(li);
    });
  }
  function options(li, b) {
    var ask = li.querySelector(".ask");
    if (!ask.hidden) { ask.hidden = true; return; }
    ask.hidden = false;
    ask.innerHTML = (b.source ? '<a class="btn" href="' + esc(b.source) + '" download>Save the .liber file</a>' : "") +
      (b.source && !/^https:\/\/liberfree\.org$/.test(location.origin) ? '<a class="btn" href="https://liberfree.org/read/#add=' + encodeURIComponent(b.source) + '">Also keep in the Liber reader</a>' : "") +
      '<button class="btn" type="button" data-rm>Remove from this device</button>';
    ask.querySelector("[data-rm]").addEventListener("click", function () { askRemove(li, b); });
  }
  /* Take a book off the shelf (and out of this device's storage), after one confirm. */
  function askRemove(li, b) {
    var ask = li.querySelector(".ask");
    ask.hidden = false;
    ask.innerHTML = "<span>Remove " + esc(b.title) + '? Your place is kept.</span><button class="btn primary" type="button" data-yes>Remove</button><button class="btn" type="button" data-no>Keep</button>';
    ask.querySelector("[data-no]").addEventListener("click", function () { ask.hidden = true; });
    ask.querySelector("[data-yes]").addEventListener("click", function () { removeBook(b.slug).then(render); });
    ask.querySelector("[data-yes]").focus();
  }
  function removeBook(slug) {
    setShelf(shelf().filter(function (x) { return x.slug !== slug; }));
    return caches.open(BOOKS).then(function (c) {
      return c.keys().then(function (keys) {
        var dir = location.origin + bookDir(slug);
        return Promise.all(keys.filter(function (r) { return r.url.indexOf(dir) === 0; }).map(function (r) { return c.delete(r); }));
      });
    });
  }
  /* A newer edition at the source: offer it. Paragraph IDs are stable, so the place survives. */
  function checkUpdate(b, li) {
    fetch(b.update, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (m) {
      if (!m || !m.edition || m.edition === b.edition) return;
      var u = document.createElement("button");
      u.className = "btn"; u.type = "button"; u.style.marginTop = "0.4rem";
      u.textContent = "Update to the " + m.edition + " edition";
      u.addEventListener("click", function () { addFromUrl(b.source, null, b.slug); });
      li.appendChild(u);
    }).catch(function () {});
  }

  /* ---------- reading a .liber (a zip) ---------- */
  var TYPES = { html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
    json: "application/json; charset=utf-8", geojson: "application/geo+json", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
    gif: "image/gif", avif: "image/avif", mp3: "audio/mpeg", m4a: "audio/mp4", ogg: "audio/ogg", opus: "audio/ogg", wav: "audio/wav", mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", woff2: "font/woff2", woff: "font/woff",
    txt: "text/plain; charset=utf-8", xml: "application/xml", pmtiles: "application/octet-stream", vtt: "text/vtt" };
  function typeOf(name) { return TYPES[(name.split(".").pop() || "").toLowerCase()] || "application/octet-stream"; }
  function unzip(buf) {
    var v = new DataView(buf), u8 = new Uint8Array(buf), end = -1;
    for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error("This isn’t a .liber file (no zip directory found).");
    var count = v.getUint16(end + 10, true), off = v.getUint32(end + 16, true), out = [], dec = new TextDecoder();
    for (var n = 0; n < count; n++) {
      if (v.getUint32(off, true) !== 0x02014b50) throw new Error("The .liber file is damaged.");
      var method = v.getUint16(off + 10, true), csize = v.getUint32(off + 20, true), nlen = v.getUint16(off + 28, true),
        xlen = v.getUint16(off + 30, true), clen = v.getUint16(off + 32, true), local = v.getUint32(off + 42, true);
      var name = dec.decode(u8.subarray(off + 46, off + 46 + nlen));
      var data = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      if (!/\/$/.test(name)) out.push({ name: name, method: method, bytes: u8.subarray(data, data + csize) });
      off += 46 + nlen + xlen + clen;
    }
    return out;
  }
  function inflate(entry) {
    if (entry.method === 0) return Promise.resolve(new Blob([entry.bytes]));
    if (entry.method !== 8) return Promise.reject(new Error("Unsupported compression in " + entry.name));
    if (!("DecompressionStream" in window)) return Promise.reject(new Error("This browser is too old to unpack books. Please update it."));
    var ds = new DecompressionStream("deflate-raw");
    return new Response(new Blob([entry.bytes]).stream().pipeThrough(ds)).blob();
  }
  function safePath(name) {
    return name.split("/").every(function (p) { return p && p !== "." && p !== ".."; }) && !/^[\/\\]/.test(name) && !/[\\:]/.test(name);
  }
  function slugify(s) { return String(s || "book").toLowerCase().replace(/\.liber$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "book"; }

  /* Unpack into the device's storage, then put the book on the shelf. */
  function keep(buf, source, nameHint, slugWanted) {
    var entries = unzip(buf), manifestEntry = entries.filter(function (e) { return e.name === "book.json"; })[0];
    if (!manifestEntry) throw new Error("This .liber has no book.json, so it isn’t a Liber book.");
    if (!entries.some(function (e) { return e.name === "index.html"; })) throw new Error("This .liber has no index.html.");
    return inflate(manifestEntry).then(function (b) { return b.text(); }).then(function (txt) {
      var m = JSON.parse(txt), list = shelf();
      var same = list.filter(function (x) { return x.id && x.id === m.id; })[0];
      var slug = slugWanted || (same && same.slug) || slugify(nameHint || m.title);
      if (!same && !slugWanted) { var base = slug, k = 2; while (list.some(function (x) { return x.slug === slug; })) slug = base + "-" + k++; }
      status("Unpacking " + (m.title || "the book") + "…");
      var done = 0, total = entries.length;
      return (same || slugWanted ? removeBook(slug) : Promise.resolve()).then(function () { return caches.open(BOOKS); }).then(function (c) {
        /* One file at a time keeps memory low on phones. */
        var chain = Promise.resolve();
        entries.forEach(function (e) {
          if (e.name === "mimetype" || !safePath(e.name)) return;
          chain = chain.then(function () { return inflate(e); }).then(function (blob) {
            done++; if (done % 20 === 0) progress(done / total, "Unpacking " + (m.title || "the book") + "… " + Math.round(done / total * 100) + "%");
            return c.put(location.origin + bookDir(slug) + e.name, new Response(blob, { headers: { "Content-Type": typeOf(e.name) } }));
          });
        });
        return chain;
      }).then(function () {
        var author = m.byline || (m.authors || []).filter(function (a) { return !a.role || a.role === "author"; }).map(function (a) { return a.name; }).join(" and ");
        var entry = { slug: slug, id: m.id || null, title: m.title || slug, author: author, cover: m.cover || "images/cover.jpg",
          edition: m.edition || null, chapters: (m.chapters || []).length, source: source || null,
          update: source && /\.liber(\?|$)/.test(source) ? source.replace(/\.liber(\?.*)?$/, "/book.json") : null,
          added: (same && same.added) || Date.now(), size: buf.byteLength };
        setShelf(shelf().filter(function (x) { return x.slug !== slug; }).concat([entry]));
        /* Shared links from the saved copy point at the book's public home, not at this device. */
        if (entry.update) save("liber:" + bookDir(slug) + "source", source.replace(/\.liber(\?.*)?$/, "/"));
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
        if (window.LiberSync) window.LiberSync.sync();
        return entry;
      });
    });
  }
  function fetchLiber(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error("Couldn’t download the book (" + r.status + ").");
      var total = +r.headers.get("Content-Length") || 0;
      if (!r.body || !total) return r.arrayBuffer();
      var reader = r.body.getReader(), got = 0, parts = [];
      function pump() {
        return reader.read().then(function (x) {
          if (x.done) { var all = new Uint8Array(got), at = 0; parts.forEach(function (p) { all.set(p, at); at += p.length; }); return all.buffer; }
          parts.push(x.value); got += x.value.length;
          progress(got / total, "Downloading… " + mb(got) + " of " + mb(total));
          return pump();
        });
      }
      return pump();
    });
  }
  var busy = false;
  function addFromUrl(url, at, slugWanted) {
    if (busy) return;
    if (!canStore) return status("This browser can’t keep books offline. Try Safari on iPhone, or Chrome, Edge or Brave on a computer.", true);
    var abs;
    try { abs = new URL(url, location.href).href; } catch (e) { return status("That doesn’t look like a link.", true); }
    busy = true; status("Downloading…");
    fetchLiber(abs).then(function (buf) {
      return keep(buf, abs, decodeURIComponent(abs.split("/").pop().split("?")[0]), slugWanted);
    }).then(function (b) { opened(b, at); }).catch(fail).then(function () { busy = false; });
  }
  function addFromFile(f) {
    if (busy || !f) return;
    if (!canStore) return status("This browser can’t keep books offline.", true);
    busy = true; status("Opening " + f.name + "…");
    f.arrayBuffer().then(function (buf) { return keep(buf, null, f.name); }).then(function (b) { opened(b, null); }).catch(fail).then(function () { busy = false; });
  }
  function opened(b, at) {
    progress(0); $("progress").hidden = true;
    status(b.title + " is on your shelf and will open offline.");
    history.replaceState(null, "", BASE);
    render(); samples();
    if (at && /^[\w.-]+\.html(#[\w~-]+)?$/.test(at)) location.href = bookDir(b.slug) + at;
  }
  function fail(e) {
    $("progress").hidden = true;
    status((e && e.message) || "Something went wrong adding the book.", true);
    if (e && /Failed to fetch|NetworkError|Load failed/i.test(e.message || "")) status("Couldn’t reach that link. Are you online? The store may also need to allow downloads from the Liber reader.", true);
  }
  function status(t, err) { var s = $("status"); s.textContent = t || ""; s.className = "status" + (err ? " err" : ""); }
  function progress(f, t) { var p = $("progress"); p.hidden = false; p.value = f; if (t) status(t); }

  /* ---------- free books from stores (any conforming store can be listed in catalog.json) ---------- */
  function samples() {
    fetch("catalog.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (cat) {
      if (!cat || !cat.books || !cat.books.length) return;
      var ul = $("samples"), have = shelf().map(function (x) { return x.id; });
      ul.innerHTML = "";
      cat.books.forEach(function (b) {
        var li = document.createElement("li"), url = new URL(b.liber, location.href).href;
        li.innerHTML = "<span>" + esc(b.title) + "<small>" + esc(b.author) + " · " + esc(b.store) + (b.size ? " · " + esc(b.size) : "") + "</small></span>" +
          (have.indexOf(b.id) >= 0 ? '<span class="note">On your shelf</span>' : '<button class="btn" type="button" aria-label="Add ' + esc(b.title) + '">Add</button>');
        var btn = li.querySelector("button");
        if (btn) btn.addEventListener("click", function () { addFromUrl(url, null); });
        ul.appendChild(li);
      });
      $("samples-wrap").hidden = false;
    }).catch(function () {});
  }

  /* ---------- tips: iPhone keeps a Home Screen app's books apart from Safari's ---------- */
  function tips() {
    var ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    var safari = ios && /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|Brave/.test(navigator.userAgent);
    var t = "";
    if (ios && !standalone && safari) t = "<strong>Make it an app:</strong> tap Share, then <em>Add to Home Screen</em>. Open Liber from your Home Screen and add your books there: iPhone keeps the app’s books apart from Safari’s.";
    else if (ios && !standalone) t = "On iPhone, only Safari can keep Liber as an app. Open this page in Safari, then Share › <em>Add to Home Screen</em>.";
    $("tip").innerHTML = t ? '<p class="tip">' + t + "</p>" : "";
  }
  function showStorage() {
    if (!navigator.storage || !navigator.storage.estimate) return;
    navigator.storage.estimate().then(function (e) {
      $("storage").textContent = shelf().length ? "Books use " + mb(e.usage || 0) + " on this device." : "";
    }).catch(function () {});
  }

  /* ---------- theme ---------- */
  function themes() {
    var cur = load("liber:theme", null) || "", box = $("theme");
    box.innerHTML = [["", "Auto"], ["light", "Light"], ["sepia", "Sepia"], ["dark", "Dark"]].map(function (t) {
      return '<button type="button" role="radio" data-t="' + t[0] + '" aria-checked="' + (cur === t[0]) + '">' + t[1] + "</button>";
    }).join("");
    box.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () {
        var t = b.dataset.t; save("liber:theme", t || null);
        if (t) document.documentElement.setAttribute("data-theme", t); else document.documentElement.removeAttribute("data-theme");
        themes();
        box.querySelector('[data-t="' + t + '"]').focus();
      });
    });
  }

  /* ---------- sync your devices (sync.js does the work) ---------- */
  function ago(t) {
    if (!t) return "not yet";
    var s = Math.round((Date.now() - t) / 1000);
    return s < 60 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : new Date(t).toLocaleDateString();
  }
  function syncStatus(t, err) { var e = $("sync-status"); e.textContent = t || ""; e.className = "status" + (err ? " err" : ""); }
  function syncView() {
    var S = window.LiberSync, st = S && S.state();
    $("sync").hidden = !S;
    if (!S) return;
    $("sync-off").hidden = !!st; $("sync-on").hidden = !st;
    if (st) {
      $("sync-join").hidden = true;
      $("sync-said").textContent = "Sync is on for this " + (st.dev || "device") + ". Last synced " + ago(st.last) + "." + (navigator.onLine ? "" : " You’re offline: changes will sync when the signal is back.");
      if (st.error) syncStatus(st.error, true);
    }
  }
  var codeTimer = null;
  function showCode(code) {
    $("sync-offer").hidden = false;
    $("sync-code").textContent = code.slice(0, 4) + " " + code.slice(4);
    var link = location.origin + BASE + "#pair=" + code;
    function qr() {
      try { var q = qrcode(0, "M"); q.addData(link); q.make(); $("sync-qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: "QR code to pair a device" }); } catch (e) {}
    }
    if (window.qrcode) qr();
    else { var sc = document.createElement("script"); sc.src = "qrcode.js"; sc.onload = qr; document.head.appendChild(sc); }
    clearTimeout(codeTimer);
    codeTimer = setTimeout(function () { $("sync-offer").hidden = true; syncStatus("That code has run out. Tap Add a device for a new one."); }, 600000);
  }
  function pair(code) {
    syncStatus("Pairing…");
    window.LiberSync.join(code).then(function () {
      syncStatus("Paired. Your place, shelf and theme now follow you."); $("sync-input").value = ""; history.replaceState(null, "", BASE);
    }).catch(function (e) { syncStatus(e.message || "Pairing failed.", true); }).then(syncView);
  }
  function syncSetup() {
    var S = window.LiberSync;
    if (!S) { $("sync").hidden = true; return; }
    $("sync-start").addEventListener("click", function () {
      if (!navigator.onLine) return syncStatus("You’re offline. Sync needs a signal to start.", true);
      syncStatus("Starting…");
      S.start().then(function () { syncStatus("Sync is on. Now tap Add a device."); syncView(); });
    });
    $("sync-have").addEventListener("click", function () { $("sync-join").hidden = false; $("sync-input").focus(); });
    $("sync-go").addEventListener("click", function () { pair($("sync-input").value); });
    $("sync-input").addEventListener("keydown", function (e) { if (e.key === "Enter") pair(this.value); });
    $("sync-add").addEventListener("click", function () {
      syncStatus("Making a code…");
      S.offer().then(function (code) { syncStatus(""); showCode(code); }).catch(function (e) { syncStatus(e.message, true); });
    });
    $("sync-now").addEventListener("click", function () { syncStatus("Syncing…"); S.sync().then(function () { var st = S.state(); syncStatus(st && st.error ? st.error : "Up to date.", st && st.error); syncView(); }); });
    $("sync-stop").addEventListener("click", function () {
      S.stop(); $("sync-offer").hidden = true;
      syncStatus("Sync is off on this device. Your books and places stay here. To join again, use a code from another device."); syncView(); render();
    });
    window.addEventListener("liber-sync", function (e) {
      var d = e.detail || {};
      if ((d.applied || []).length || d.doc) { render(); themes(); }
      syncView();
    });
    setInterval(syncView, 30000);
    syncView();
  }

  /* ---------- start ---------- */
  if (canStore) navigator.serviceWorker.register("sw.js").catch(function () {});
  function online() { $("offline").hidden = navigator.onLine; }
  window.addEventListener("online", online); window.addEventListener("offline", online); online();
  $("add-link").addEventListener("click", function () { var v = $("link").value.trim(); if (v) addFromUrl(v, null); });
  $("link").addEventListener("keydown", function (e) { if (e.key === "Enter") $("add-link").click(); });
  $("file").addEventListener("change", function () { addFromFile(this.files[0]); this.value = ""; });
  document.addEventListener("dragover", function (e) { e.preventDefault(); document.body.classList.add("drop"); });
  document.addEventListener("dragleave", function (e) { if (!e.relatedTarget) document.body.classList.remove("drop"); });
  document.addEventListener("drop", function (e) {
    e.preventDefault(); document.body.classList.remove("drop");
    var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) addFromFile(f);
  });
  render(); samples(); tips(); themes(); syncSetup();

  /* #add=<url of a .liber>&at=<chapter file>#<id>: a store's "Keep on this device" button. */
  var h = new URLSearchParams(location.hash.slice(1));
  if (h.get("missing") || new URLSearchParams(location.search).get("missing")) status("That book isn’t on this device yet. Add it below, then open it from your shelf.", true);
  if (h.get("pair") && window.LiberSync) {
    if (window.LiberSync.state()) { history.replaceState(null, "", BASE); syncStatus("This device is already syncing. To switch groups, tap Stop syncing here, then use the code."); }
    else { $("sync-join").hidden = false; $("sync-input").value = h.get("pair"); pair(h.get("pair")); $("sync").scrollIntoView(); }
  }
  if (h.get("add")) {
    var url = h.get("add"), at = h.get("at"), abs = new URL(url, location.href).href;
    var have = shelf().filter(function (x) { return x.source === abs; })[0];
    if (have) { history.replaceState(null, "", BASE); if (at) location.href = bookDir(have.slug) + at; else status(have.title + " is already on your shelf."); }
    else addFromUrl(url, at);
  }
})();
