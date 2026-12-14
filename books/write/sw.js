/* Liber Studio preview: serves the book you are making from this device's storage at ./preview/,
   so the real Liber reader can open it before anything is downloaded. Nothing is uploaded.
   MIT licence, The Liber contributors. */
"use strict";
var BASE = new URL("./", self.location).pathname;           /* /write/ */
var CACHE = "liber-studio-preview";
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.indexOf(BASE + "preview/") !== 0) return;
  url.search = ""; url.hash = "";
  if (/\/$/.test(url.pathname)) url.pathname += "index.html";
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(url.href).then(function (hit) {
      return hit || new Response("This preview has expired. Go back to Liber Studio and press Preview again.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    });
  }));
});
