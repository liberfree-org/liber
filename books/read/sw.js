/* Liber reader service worker. Keeps the app and every saved book on this device,
   so the shelf and the books open with no signal. MIT licence, The Liber contributors.
   Works wherever the reader is served (liberfree.org/read/, a store's /shelf/): every path is
   relative to this file. */
"use strict";
var BASE = new URL("./", self.location).pathname;          /* e.g. /read/ */
var SHELL = "liber-shell-v29";
var BOOKS = "liber-books-v1";                               /* app.js writes books here */
var SHELL_FILES = ["", "index.html", "app.js", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "catalog.json", "sync.js", "qrcode.js", "liber.js", "map/liber-map.js", "map/basemap.json"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(SHELL).then(function (c) {
    return Promise.all(SHELL_FILES.map(function (f) {
      return c.add(BASE + f).catch(function () {});        /* a missing optional file never blocks install */
    }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return /^liber-shell-/.test(k) && k !== SHELL; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function bookFile(url) {
  var u = new URL(url); u.search = ""; u.hash = "";
  if (/\/$/.test(u.pathname)) u.pathname += "index.html";
  return u.href;
}
function notHere(path) {
  var slug = path.slice((BASE + "books/").length).split("/")[0];
  return Response.redirect(BASE + "#missing=" + encodeURIComponent(slug), 302);
}

/* Kept books get the reader's sync script, so your place follows you to your other devices.
   The book's own files are not changed: it is added as the page is served. */
function withSync(res) {
  if (!/text\/html/.test(res.headers.get("Content-Type") || "")) return res;
  return res.text().then(function (html) {
    var tag = '<script src="' + BASE + 'sync.js" defer></script>';
    html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, tag + "</body>") : html + tag;
    return new Response(html, { status: res.status, headers: res.headers });
  });
}

/* Books kept before the app knew .mjs stored the map library as application/octet-stream,
   and browsers refuse to run a module with that type, so the map never loaded. Serve it as JavaScript. */
function scriptType(res, path) {
  if (!/\.mjs$/i.test(path) || /javascript/.test(res.headers.get("Content-Type") || "")) return res;
  var h = new Headers(res.headers); h.set("Content-Type", "text/javascript; charset=utf-8");
  return new Response(res.body, { status: res.status, headers: h });
}

self.addEventListener("fetch", function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.indexOf(BASE) !== 0) return;
  /* A saved book's reader script and map code (liber.js, map/liber-map.js, map/basemap.json): the app's
     own, newest copies, so reader and map updates (Scroll, full-screen maps, fixes) reach books kept
     before them. The book's text never changes; its own copy is the fallback. */
  var code = url.pathname.slice(BASE.length).match(/^\/?books\/[^\/]+\/(liber\.js|map\/liber-map\.js|map\/basemap\.json)$/);
  if (code) {
    var mine = BASE + code[1];
    e.respondWith(caches.open(SHELL).then(function (c) {
      return c.match(mine).then(function (hit) {
        var fresh = fetch(mine).then(function (r) { if (r && r.ok) c.put(mine, r.clone()); return r; });
        if (hit) { e.waitUntil(fresh.catch(function () {})); return hit; }
        return fresh.then(function (r) { if (r && r.ok) return r; throw 0; }).catch(function () {
          return caches.open(BOOKS).then(function (b) { return b.match(bookFile(req.url)); })
            .then(function (own) { return own || new Response("", { status: 404 }); });
        });
      });
    }));
    return;
  }
  /* A saved book: always from the device. */
  if (url.pathname.indexOf(BASE + "books/") === 0) {
    e.respondWith(caches.open(BOOKS).then(function (c) {
      return c.match(bookFile(req.url)).then(function (hit) {
        if (hit) return req.mode === "navigate" ? withSync(hit) : scriptType(hit, url.pathname);
        return req.mode === "navigate" ? notHere(url.pathname) : new Response("", { status: 404 });
      });
    }));
    return;
  }
  /* The app itself: from the device at once, refreshed in the background when online. */
  e.respondWith(caches.open(SHELL).then(function (c) {
    var key = req.mode === "navigate" ? BASE + "index.html" : bookFile(req.url);
    return c.match(key).then(function (hit) {
      var fresh = fetch(req.mode === "navigate" ? BASE + "index.html" : req).then(function (r) {
        if (r && r.ok) c.put(key, r.clone());
        return r;
      });
      if (hit) { e.waitUntil(fresh.catch(function () {})); return hit; }
      return fresh;
    });
  }));
});
