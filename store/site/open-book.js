/* The book this reader has open: the one last opened on this device, at their place. Used by the home page's "Keep
   reading" link (keep-reading.js); any store page can load it. Works signed in or out, from what this device keeps:
   the place the reader (liber.js) saves under "liber:/<slug>/place". Sends nothing about the reader.

   bookstreamOpenBook() answers null when no book here could be open, so a page knows at once whether to make room.
   Otherwise a promise of { slug, title, author, chapters, place, label, href, cover }, or of null if none is open after all. */
window.bookstreamOpenBook = function () {
  "use strict";
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } }
  /* When each book was last opened here (account.js), a member's lists, and for paired devices when a place last changed (sync.js). */
  var opened = load("bookstream:opened", {}), lists = load("bookstream:list", {}), synced = load("liber:sync:seen", {}).places || {};
  var found = [], keys = [];
  try { keys = Object.keys(localStorage); } catch (e) {}
  keys.forEach(function (k) {
    var m = /^liber:\/([a-z0-9-]+)\/place$/.exec(k), p = m && load(k, null);
    if (!p || !/^ch-\d+\.html$/.test(p.file)) return;
    var at = opened[m[1]] || 0, list = lists[m[1]];
    /* Finished, or taken off "My books", and not opened since. (auto: marked read on reaching the last chapter, which
       may still be open; the last page decides, below.) */
    if (list && ((list.s === "read" && !list.auto) || list.s === "none") && list.t >= at) return;
    found.push({ slug: m[1], place: p, at: Math.max(at, (synced["/" + m[1] + "/"] || {}).t || 0) });
  });
  /* Latest first. Books opened before this was kept have no time: the one read furthest comes first. */
  found.sort(function (a, b) { return b.at - a.at || (b.place.ch || 0) - (a.place.ch || 0); });

  function next() {
    var x = found.shift();
    if (!x) return Promise.resolve(null);
    var p = x.place;
    return fetch("/" + x.slug + "/book.json").then(function (r) {
      if (!r.ok) return null;   /* no longer in the store */
      var now = new URL(r.url).pathname.split("/")[1];   /* a renamed book answers from its new address */
      return r.json().then(function (b) {
        if (p.ch >= b.chapters.length && p.pages && p.page >= p.pages) return null;   /* on the last page: finished */
        return { slug: now, title: b.title, author: b.author, chapters: b.chapters.length, place: p, label: p.label || "Chapter " + p.ch,
          href: "/" + x.slug + "/" + p.file + (p.id ? "#" + encodeURIComponent(p.id) : ""), cover: "/covers/" + now + ".jpg" };
      });
    }).catch(function () { return null; }).then(function (b) { return b || next(); });
  }
  return found.length ? next() : null;
};
