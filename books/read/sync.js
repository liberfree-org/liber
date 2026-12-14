/* Liber sync: your place, shelf and theme on all your devices. No account.
   Devices that share a secret share a "sync group". Everything is encrypted on this device
   (AES-GCM, key from the secret) before it is sent, so the server only ever holds scrambled bytes.
   A short pairing code, good for 10 minutes, carries the secret to a new device.
   Runs on the shelf page and inside every book (the reader's service worker adds it to kept books;
   Bookstream adds it to books read online). MIT licence, The Liber contributors. */
(function () {
  "use strict";
  if (window.LiberSync || !window.crypto || !crypto.subtle || !window.fetch) return;
  var API = "https://hxoagtvagflcnkedhasl.supabase.co/rest/v1/rpc/", KEY = "sb_publishable_7t3f-6kOy1rO5jDcrWRzQw_IkZ8-5ic";
  var STATE = "liber:sync", SEEN = "liber:sync:seen", BOOKS = "liber:sync:books";
  var SETTINGS = ["liber:theme", "liber:voice", "liber:rate"];   /* text size and two pages stay per device */
  var me = document.currentScript && document.currentScript.src;
  var appPage = !!(document.currentScript && document.currentScript.hasAttribute("data-app"));   /* a store page (not a book) that shows sync status */
  var BASE = me ? new URL("./", me).pathname : "/read/";          /* the reader app: /read/ or /shelf/ */
  var here = location.pathname.replace(/[^\/]*$/, "");
  var touched = false;   /* has the reader done anything on this page yet? */
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach(function (ev) {
    window.addEventListener(ev, function () { touched = true; }, { capture: true, passive: true });
  });

  function load(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function raw(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function setRaw(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }

  /* ---------- small crypto helpers ---------- */
  var te = new TextEncoder(), td = new TextDecoder();
  function b64(buf) { var s = "", u = new Uint8Array(buf); for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function b64u(buf) { return b64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function sha(s) { return crypto.subtle.digest("SHA-256", te.encode(s)); }
  function rand(n) { return crypto.getRandomValues(new Uint8Array(n)); }
  function aes(keyBytes) { return crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt", "decrypt"]); }
  function seal(key, text) {
    var iv = rand(12);
    return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, te.encode(text)).then(function (ct) {
      var out = new Uint8Array(12 + ct.byteLength); out.set(iv); out.set(new Uint8Array(ct), 12); return b64(out);
    });
  }
  function open(key, s) {
    var u = unb64(s);
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: u.subarray(0, 12) }, key, u.subarray(12)).then(function (pt) { return td.decode(pt); });
  }
  function groupOf(secret) {
    return Promise.all([sha("liber-sync-id:" + secret), sha("liber-sync-key:" + secret)]).then(function (r) {
      return aes(r[1]).then(function (key) { return { gid: b64u(r[0]), key: key }; });
    });
  }
  function codeKey(code) {
    return crypto.subtle.importKey("raw", te.encode(code), "PBKDF2", false, ["deriveKey"]).then(function (k) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: te.encode("liber-pair-v1"), iterations: 200000, hash: "SHA-256" },
        k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }

  function rpc(name, args) {
    return fetch(API + name, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(args), keepalive: true })
      .then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
          if (!r.ok) throw new Error(j && /rate limited/.test(j.message || "") ? "Too many tries. Wait ten minutes, then try again." : "The sync service didn’t answer (" + r.status + ").");
          return j;
        });
      });
  }

  /* ---------- this device ---------- */
  function devName() {
    var u = navigator.userAgent;
    if (/iPhone/.test(u)) return "iPhone";
    if (/iPad/.test(u) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iPad";
    if (/Android/.test(u)) return /Mobile/.test(u) ? "Android phone" : "tablet";
    if (/Windows/.test(u)) return "Windows PC";
    if (/Mac/.test(u)) return "Mac";
    return "other device";
  }
  function browserName() {
    var u = navigator.userAgent;
    if (navigator.brave) return "Brave";
    if (/Edg\//.test(u)) return "Edge";
    if (/Firefox|FxiOS/.test(u)) return "Firefox";
    if (/CriOS|Chrome\//.test(u)) return "Chrome";
    if (/Safari/.test(u)) return navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches) ? "Home Screen app" : "Safari";
    return "browser";
  }
  function state() { return load(STATE, null); }

  /* Every book this device knows: kept books on the shelf, and books read online here. */
  function localBooks() {
    var out = [];
    load("liber:shelf", []).forEach(function (b) {
      if (b.id) out.push({ dir: BASE + "books/" + b.slug + "/", id: b.id, title: b.title, author: b.author, source: b.source || null });
    });
    var reg = load(BOOKS, {});
    Object.keys(reg).forEach(function (dir) { var b = reg[dir]; out.push({ dir: dir, id: b.id, title: b.title, author: b.author, source: b.source }); });
    return out;
  }
  function placeKey(dir) { return "liber:" + dir + "place"; }
  function norm(p) { return p && p.file ? { file: p.file, id: p.id || null, ch: p.ch || null } : null; }
  function sig(p) { return p ? p.file + "#" + (p.id || "") : ""; }

  /* A place counts as changed when its paragraph changes (not its page number, which differs per screen). */
  function snapshot() {
    var seen = load(SEEN, { places: {}, settings: {} }), now = Date.now(), books = {};
    localBooks().forEach(function (b) {
      var p = norm(load(placeKey(b.dir), null)), s = sig(p), was = seen.places[b.dir];
      /* First sight counts as oldest, so the group wins. Opening a book re-saves its place as it lays out
         the page; that isn't reading, so it only counts once you turn a page. */
      if (!was || was.s !== s) seen.places[b.dir] = was = { s: s, t: was && p ? (b.dir === here && !touched ? was.t : now) : 0 };
      var cur = books[b.id];
      if (!cur) cur = books[b.id] = { title: b.title, author: b.author, source: b.source, place: null, t: 0, dirs: [] };
      if (!cur.source && b.source) cur.source = b.source;
      cur.dirs.push(b.dir);
      if (p && was.t > cur.t) { cur.place = p; cur.t = was.t; }
    });
    var settings = {};
    SETTINGS.forEach(function (k) {
      var v = raw(k), was = seen.settings[k];
      if (!was || was.v !== v) seen.settings[k] = was = { v: v, t: was ? now : 0 };   /* first sight: oldest, so the group's value wins */
      settings[k] = was;
    });
    save(SEEN, seen);
    return { books: books, settings: settings };
  }

  /* Merge this device into the group, and the group into this device. Latest change wins. */
  function merge(doc, local, dev) {
    var changed = false, applied = [];
    doc.books = doc.books || {}; doc.settings = doc.settings || {}; doc.devices = doc.devices || {};
    /* The group's devices, so a reader can see where they read (kind of device and browser, last seen). */
    var d = doc.devices[dev.id], now = Date.now();
    if (dev.id && (!d || d.name !== dev.name || d.browser !== dev.browser || now - (d.seen || 0) > 6 * 3600000)) {
      doc.devices[dev.id] = { name: dev.name, browser: dev.browser, seen: now }; changed = true;
    }
    Object.keys(local.books).forEach(function (id) {
      var l = local.books[id], r = doc.books[id];
      if (!r) { r = doc.books[id] = { title: l.title, author: l.author, source: l.source, place: null, t: 0 }; changed = true; }
      if (!r.source && l.source) { r.source = l.source; changed = true; }
      if (l.place && (l.t > (r.t || 0) || !r.place) && sig(l.place) !== sig(r.place)) { r.place = l.place; r.t = Math.max(l.t, 1); r.dev = dev.name; r.devId = dev.id; changed = true; }
    });
    Object.keys(local.settings).forEach(function (k) {
      var l = local.settings[k], r = doc.settings[k];
      if ((!r && l.v !== null) || (r && l.t > r.t && r.v !== l.v)) { doc.settings[k] = { v: l.v, t: Math.max(l.t, 1) }; changed = true; }
    });
    /* the group into this device */
    var seen = load(SEEN, { places: {}, settings: {} });
    Object.keys(local.books).forEach(function (id) {
      var l = local.books[id], r = doc.books[id];
      if (!r.place || r.t <= l.t || sig(r.place) === sig(l.place)) return;
      l.dirs.forEach(function (dir) {
        var old = load(placeKey(dir), null);
        if (sig(norm(old)) === sig(r.place)) return;
        save(placeKey(dir), { file: r.place.file, id: r.place.id, ch: r.place.ch, page: 1, pages: 0 });
        seen.places[dir] = { s: sig(r.place), t: r.t };
        applied.push({ dir: dir, id: id, place: r.place, dev: r.dev, devId: r.devId });
      });
    });
    Object.keys(doc.settings).forEach(function (k) {
      var r = doc.settings[k], l = local.settings[k];
      if (SETTINGS.indexOf(k) < 0 || (l && (l.t >= r.t || l.v === r.v))) return;
      setRaw(k, r.v); seen.settings[k] = { v: r.v, t: r.t };
      if (k === "liber:theme") {
        var t = null; try { t = JSON.parse(r.v); } catch (e) {}
        if (t) document.documentElement.setAttribute("data-theme", t); else document.documentElement.removeAttribute("data-theme");
      }
      applied.push({ setting: k });
    });
    save(SEEN, seen);
    return { changed: changed, applied: applied };
  }

  var running = null, last = { doc: null };
  function sync() {
    var st = state();
    if (!st || !st.secret) return Promise.resolve(null);
    if (!navigator.onLine) return Promise.resolve(null);
    if (running) return running;
    var dev = { name: st.dev || devName(), id: st.devId, browser: browserName() };
    running = groupOf(st.secret).then(function (g) {
      function round(tries) {
        return rpc("sync_get", { gid: g.gid }).then(function (row) {
          var got = row ? open(g.key, row.data).then(JSON.parse) : Promise.resolve({ v: 1, books: {}, settings: {} });
          return got.then(function (doc) {
            var res = merge(doc, snapshot(), dev), version = row ? row.version : 0;
            last.doc = doc;
            if (!res.changed && row) return res;
            return seal(g.key, JSON.stringify(doc)).then(function (blob) {
              return rpc("sync_put", { gid: g.gid, body: blob, expected: version });
            }).then(function (v) {
              if (v === -1 && tries < 3) return round(tries + 1);   /* another device wrote first: merge again */
              return res;
            });
          });
        });
      }
      return round(0);
    }).then(function (res) {
      var s = state(); if (s) { s.last = Date.now(); s.error = null; save(STATE, s); }
      window.dispatchEvent(new CustomEvent("liber-sync", { detail: { applied: res ? res.applied : [], doc: last.doc } }));
      return res;
    }).catch(function (e) {
      var s = state(); if (s) { s.error = e && e.name === "OperationError" ? "This device’s sync key doesn’t match the group." : (e && e.message) || "Sync failed."; save(STATE, s); }
      window.dispatchEvent(new CustomEvent("liber-sync", { detail: { error: e } }));
      return null;
    }).then(function (r) { running = null; return r; });
    return running;
  }

  /* ---------- pairing ---------- */
  function begin(secret) {
    var s = state() || {};
    save(STATE, { secret: secret, dev: devName(), devId: s.devId || b64u(rand(9)), last: null });
    return learn().then(sync);
  }
  function start() { return begin(b64u(rand(32))); }
  function offer() {
    var st = state(); if (!st) return Promise.reject(new Error("Turn on sync first."));
    var n = rand(8), code = Array.prototype.map.call(n, function (x) { return x % 10; }).join("");
    return Promise.all([sha("liber-pair:" + code), codeKey(code)]).then(function (r) {
      return seal(r[1], st.secret).then(function (payload) {
        return rpc("sync_pair_offer", { code_hash: hex(r[0]), payload: payload });
      });
    }).then(function () { return code; });
  }
  function join(input) {
    var code = String(input || "").replace(/\D/g, "");
    if (code.length !== 8) return Promise.reject(new Error("The code is 8 digits."));
    return Promise.all([sha("liber-pair:" + code), codeKey(code)]).then(function (r) {
      return rpc("sync_pair_take", { code_hash: hex(r[0]) }).then(function (payload) {
        if (!payload) throw new Error("That code didn’t work. Codes last 10 minutes: make a new one on your other device.");
        return open(r[1], payload);
      });
    }).then(begin);
  }
  function stop() { try { localStorage.removeItem(STATE); } catch (e) {} window.dispatchEvent(new CustomEvent("liber-sync", { detail: {} })); }

  window.LiberSync = { devName: devName, browserName: browserName, sync: sync, start: start, offer: offer, join: join, stop: stop, state: state, doc: function () { return last.doc; }, base: BASE };

  /* ---------- inside a book ---------- */
  function registerOnline(dir) {
    /* A book read online (not a kept copy): learn its ID once from its book.json. */
    if (dir.indexOf(BASE) === 0 || load(BOOKS, {})[dir]) return Promise.resolve();
    return fetch(dir + "book.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (m) {
      if (!m || !m.id) return;
      var author = (m.authors || []).filter(function (a) { return !a.role || a.role === "author"; }).map(function (a) { return a.name; }).join(" and ");
      var reg = load(BOOKS, {}); reg[dir] = { id: m.id, title: m.title, author: author, source: location.origin + dir.replace(/\/$/, ".liber") };
      save(BOOKS, reg);
    }).catch(function () {});
  }
  function offerJump(a) {
    if (document.getElementById("liber-sync-bar")) return;
    var bar = document.createElement("div");
    bar.id = "liber-sync-bar"; bar.setAttribute("role", "status");
    bar.style.cssText = "position:fixed;left:50%;bottom:max(1rem,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483000;" +
      "background:#1f1b16;color:#fbf8f2;font:15px system-ui,-apple-system,'Segoe UI',sans-serif;padding:.6rem .7rem .6rem 1rem;border-radius:999px;" +
      "box-shadow:0 6px 24px rgba(0,0,0,.3);display:flex;gap:.6rem;align-items:center;max-width:calc(100vw - 2rem)";
    var where = a.place.ch ? "Chapter " + a.place.ch : "a later page";
    bar.innerHTML = "<span></span>";
    bar.firstChild.textContent = "You were at " + where + " on your " + (a.dev || "other device") + ".";
    var go = document.createElement("button"), x = document.createElement("button");
    go.textContent = "Go there"; x.textContent = "×"; x.setAttribute("aria-label", "Stay here");
    [go, x].forEach(function (b) { b.type = "button"; b.style.cssText = "font:inherit;border:0;border-radius:999px;padding:.35rem .8rem;cursor:pointer;background:#fbf8f2;color:#1f1b16"; });
    x.style.background = "transparent"; x.style.color = "#fbf8f2";
    go.addEventListener("click", function () {
      var target = here + a.place.file + (a.place.id ? "#" + a.place.id : "");
      var same = location.pathname === here + a.place.file;
      location.href = target;
      if (same) setTimeout(function () { location.reload(); }, 30);
    });
    x.addEventListener("click", function () { bar.remove(); });
    bar.appendChild(go); bar.appendChild(x);
    document.body.appendChild(bar);
  }
  if (here !== BASE) {
    window.addEventListener("liber-sync", function (e) {
      var d = e.detail || {}, st = state();
      (d.applied || []).forEach(function (a) { if (a.dir === here && a.devId !== (st && st.devId)) offerJump(a); });
    });
  }

  /* Books kept before the toolbar had a shelf button: add one, so every kept book leads back to the shelf. */
  if (here.indexOf(BASE + "books/") === 0) {
    var addShelf = function () {
      var bar = document.querySelector(".lx-bar:not(.lx-xbar)");
      if (!bar || bar.querySelector(".lx-shelf")) return;
      var sh = document.createElement("a");
      sh.className = "lx-shelf"; sh.href = BASE; sh.title = "Your shelf"; sh.setAttribute("aria-label", "Your shelf");
      sh.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 4v15M9 4v15M13.5 5.2l3.8 13.6M3 20h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
      sh.style.cssText = "display:inline-flex;align-items:center;padding:0.55rem 0.5rem;border-radius:0.5rem;color:var(--accent)";
      bar.insertBefore(sh, bar.firstChild);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(addShelf, 0); }); else addShelf();
    window.addEventListener("load", addShelf);
  }

  /* ---------- when to sync ---------- */
  var timer = null;
  function soon(ms) { clearTimeout(timer); timer = setTimeout(sync, ms); }
  /* In a book: learn it. On the shelf: learn any book read online on this site before sync was on. */
  function learn() {
    var dirs = [here];
    try { if (here === BASE) for (var i = 0; i < localStorage.length; i++) {
      var m = /^liber:(\/[a-z0-9-]+\/)place$/.exec(localStorage.key(i) || ""); if (m) dirs.push(m[1]);
    } } catch (e) {}
    return Promise.all(dirs.filter(function (d) { return d !== BASE && !(appPage && d === here); }).map(registerOnline));
  }
  if (state()) learn().then(function () { sync(); });
  window.addEventListener("online", function () { if (state()) soon(500); });
  document.addEventListener("visibilitychange", function () { if (state()) soon(document.hidden ? 0 : 300); });
  window.addEventListener("pagehide", function () { if (state()) sync(); });
  /* While reading: send a new place within about 20 seconds of a page turn; look for news every 2 minutes. */
  var lastSig = null, ticks = 0;
  setInterval(function () {
    if (document.hidden || !state()) return;
    ticks++;
    var s = JSON.stringify(localBooks().map(function (b) { return sig(norm(load(placeKey(b.dir), null))); }));
    if (lastSig !== null && s !== lastSig) sync(); else if (ticks % 6 === 0) sync();
    lastSig = s;
  }, 20000);
})();
