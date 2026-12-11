/* Liber reader service worker. Keeps the app and every saved book on this device,
   so the shelf and the books open with no signal. MIT licence, The Liber contributors.
   Works wherever the reader is served (liberfree.org/read/, a store's /shelf/): every path is
   relative to this file. */
"use strict";
var BASE = new URL("./", self.location).pathname;          /* e.g. /read/ */
var SHELL = "liber-shell-v1";
var BOOKS = "liber-books-v1";                               /* app.js writes books here */
var SHELL_FILES = ["", "index.html", "app.js", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "catalog.json"];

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

self.addEventListener("fetch", function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.indexOf(BASE) !== 0) return;
  /* A saved book: always from the device. */
  if (url.pathname.indexOf(BASE + "books/") === 0) {
    e.respondWith(caches.open(BOOKS).then(function (c) {
      return c.match(bookFile(req.url)).then(function (hit) {
        if (hit) return hit;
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
