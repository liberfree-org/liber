/* Bookstream account: Members (free, a verified email and a password) and Sponsors (every $0.99 book free, unlimited
   gifts). Readers without an account (Anon) read previews and buy books; notes, lists and sync come with an account.
   Your quotes and notes are private to you, and you can export or
   delete them at any time. This file is Bookstream's own: the open Liber reader works without it, and
   any store can offer its own account by setting window.LiberAccount the same way. */
(function () {
  "use strict";
  var API = "https://hxoagtvagflcnkedhasl.supabase.co", KEY = "sb_publishable_7t3f-6kOy1rO5jDcrWRzQw_IkZ8-5ic";
  var SESSION = "bookstream:session", PENDING = "bookstream:pending-quote", PENDING_WANT = "bookstream:pending-want", ACCOUNT_URL = "/account/";

  function load(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function save(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ---------- session ---------- */
  function setSession(d) {
    if (!d || !d.access_token) { save(SESSION, null); return null; }
    var s = { access_token: d.access_token, refresh_token: d.refresh_token,
      expires_at: d.expires_at ? d.expires_at * 1000 : Date.now() + (d.expires_in || 3600) * 1000,
      email: (d.user && d.user.email) || (load(SESSION, {}) || {}).email || null,
      user_id: (d.user && d.user.id) || (load(SESSION, {}) || {}).user_id || null };
    save(SESSION, s);
    return s;
  }
  function auth(path, body, token, method) {
    var h = { apikey: KEY, "Content-Type": "application/json" };
    if (token) h.Authorization = "Bearer " + token;
    return fetch(API + "/auth/v1/" + path, { method: method || "POST", headers: h, body: JSON.stringify(body || {}) }).then(function (r) {
      return r.text().then(function (t) {
        var j = t ? JSON.parse(t) : {};
        if (!r.ok) { var er = new Error(j.msg || j.error_description || j.message || ("Error " + r.status)); er.status = r.status; er.code = j.error_code || ""; throw er; }
        return j;
      });
    });
  }
  var refreshing = null;
  function token() {
    var s = load(SESSION, null);
    if (!s) return Promise.resolve(null);
    if (s.expires_at - Date.now() > 60000) return Promise.resolve(s.access_token);
    if (!refreshing) refreshing = auth("token?grant_type=refresh_token", { refresh_token: s.refresh_token })
      .then(function (d) { refreshing = null; return setSession(d).access_token; })
      .catch(function (e) {
        refreshing = null;
        /* Another page (a second tab, the shelf, a book) may have refreshed first: its new session is in storage. */
        var now = load(SESSION, null);
        if (now && now.refresh_token !== s.refresh_token) return now.access_token;
        /* Sign out only when the server turns the session down. A device waking from sleep, or a weak signal,
           fails the request without saying anything about the session: keep it and try again next time. */
        if (e && (e.status === 400 || e.status === 401 || e.status === 403)) save(SESSION, null);
        return null;
      });
    return refreshing;
  }
  function rest(path, opts) {
    opts = opts || {};
    return token().then(function (t) {
      var h = { apikey: KEY, "Content-Type": "application/json" };
      if (t) h.Authorization = "Bearer " + t;
      if (opts.prefer) h.Prefer = opts.prefer;
      return fetch(API + "/rest/v1/" + path, { method: opts.method || "GET", headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined });
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = t ? JSON.parse(t) : null;
        if (!r.ok) { var er = new Error((j && (j.message || j.msg)) || ("Error " + r.status)); er.status = r.status; throw er; }
        return j;
      });
    });
  }

  /* The button in an email lands here: with the session in the address (#access_token=...); or with a one-time token
     (?token_hash=...) that this page trades for a session, so a mail scanner that only opens links can't use it up; or,
     too old or already used, with an error. */
  var here = new URLSearchParams(location.search), hash = here.get("token_hash"), arriving = false;
  var fromLink = /access_token=/.test(location.hash) || !!hash, linkError = /^#(.*&)?error=/.test(location.hash);
  if (linkError) history.replaceState(null, "", location.pathname + location.search);
  var tag = here.get("j");
  if (tag) { here.delete("j"); history.replaceState(null, "", location.pathname + (here.toString() ? "?" + here : "") + location.hash); }
  if (hash) {
    var kind = here.get("type") || "email";
    here.delete("token_hash"); here.delete("type");
    history.replaceState(null, "", location.pathname + (here.toString() ? "?" + here : ""));
    arriving = true;
    auth("verify", { type: kind, token_hash: hash }).then(function (d) { setSession(d); return ownPassword(d.user); }, function (e) { api.linkError = !signedIn(); return false; })
      .then(function (ok) {
        api.arriving = false;
        if (ok) return afterSignIn();
        if (signedIn()) return;   /* on the way to choosing a password */
        if (typeof window.bookstreamAccountPage === "function") window.bookstreamAccountPage();
      }).catch(function () {});
  } else if (fromLink) {
    var q = {};
    location.hash.slice(1).split("&").forEach(function (kv) { var i = kv.indexOf("="); q[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
    setSession({ access_token: q.access_token, refresh_token: q.refresh_token, expires_at: +q.expires_at || null, expires_in: +q.expires_in || 3600 });
    history.replaceState(null, "", location.pathname + location.search);
    fetch(API + "/auth/v1/user", { headers: { apikey: KEY, Authorization: "Bearer " + q.access_token } })
      .then(function (r) { return r.json(); }).then(function (u) {
        var s = load(SESSION, null); if (s) { s.email = u.email; s.user_id = u.id; save(SESSION, s); }
        return ownPassword(u).then(function (ok) { if (ok) return afterSignIn(); });
      }).catch(function () {});
  }

  function hex(b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function sha(t) { return crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)).then(hex); }
  /* An email's button just confirmed this account. Its password must be the one typed for that very email: anyone can type
     someone else's address into Join. Each join puts a random tag in its own link (?j=) and only the tag's hash on the
     account (join_again in Supabase). If they differ, the owner chooses a new password before anything else. */
  function ownPassword(u) {
    var kept = u && u.user_metadata && u.user_metadata.join;
    if (!kept || !u.email_confirmed_at || Math.abs(new Date(u.last_sign_in_at) - new Date(u.email_confirmed_at)) > 10000) return Promise.resolve(true);
    return (tag ? sha(tag) : Promise.resolve("")).then(function (h) {
      if (h === kept) return true;
      here.set("reset", "1");
      location.replace(ACCOUNT_URL + "?" + here);
      return false;
    });
  }

  /* ---------- joining and signing in ----------
     Join: an email and a password, then the button in one email. Used by the Account page and the Christmas card. */
  /* The email just sent, kept on this device for an hour: phones often reload a page after a trip to the mail app.
     { email, how: join | forgot | link, back, t }. The password is never kept. */
  var SENT = "bookstream:sent", LAST = "", unsaved = null;
  function sent(v) {
    if (v !== undefined) { if (v) LAST = v.email; save(SENT, v); return v; }
    v = load(SENT, null);
    return v && Date.now() - v.t < 3600000 ? v : null;
  }
  function plain(e) {
    if (e.status === 429) return new Error("We just sent one. Please wait a minute, then try again.");
    if (e.code === "weak_password") return new Error("Please choose a stronger password: at least 8 characters, and not a common one.");
    if (e.code === "email_address_invalid" || e.code === "validation_failed") return new Error("Please check that email address.");
    return e;
  }
  /* Where the email's button goes: the page they're on, with its gift, coupon or "then" in the address. */
  function backTo(search) { return location.origin + ACCOUNT_URL + (search || "?from=email"); }
  function mail(v) {
    var to = "?redirect_to=" + encodeURIComponent(v.back);
    return v.how === "join" ? auth("resend" + to, { type: "signup", email: v.email }) : auth("otp" + to, { email: v.email, create_user: false });
  }
  /* data goes to the email's wording too: supabase/templates/confirm.html. join_again comes first: Supabase drops the
     password of someone who joined before and never pressed the button. */
  function join(email, password, search) {
    var back = backTo(search === undefined ? location.search : search), gift = /[?&]card=1(&|$)/.test(back);
    var t = hex(crypto.getRandomValues(new Uint8Array(16)));
    var v = { email: email, how: "join", back: back + "&j=" + t, t: Date.now() };
    unsaved = null;
    return rest("rpc/join_again", { method: "POST", body: { p_email: email, p_password: password, p_tag: t, p_gift: gift } }).catch(function (e) {
      if (e.status !== 404) throw e;   /* the function isn’t there yet: join as before */
    }).then(function (r) {
      if (r === "wait") { var e = new Error(); e.status = 429; throw e; }
      return sha(t);
    }).then(function (h) {
      return auth("signup?redirect_to=" + encodeURIComponent(v.back), { email: email, password: password, data: { has_password: true, gift: gift, join: h } });
    }).then(function (d) {
      var u = d.user || d;
      if (!u.identities || u.identities.length) { unsaved = { email: email, password: password }; sent(v); return; }
      /* They have an account already, and no email was sent. The right password signs them in; otherwise the email does. */
      return signIn(email, password).catch(function () {
        v.how = "link"; v.back = back;
        return mail(v).then(function () { unsaved = { email: email, password: password }; sent(v); });
      });
    }).catch(function (e) { throw plain(e); });
  }
  /* An account that still has no password: once the email's button signs this browser in, the tab where they typed one saves it. */
  window.addEventListener("storage", function () {
    var s = load(SESSION, null), p = unsaved;
    if (!p || !s || (s.email || "").toLowerCase() !== p.email.toLowerCase()) return;
    unsaved = null;
    membership().then(function (m) { if (m && !m.has_password) return api.setPassword(p.password); }).catch(function () {});
  });
  function signIn(email, password) {
    return auth("token?grant_type=password", { email: email, password: password }).then(function (d) { setSession(d); return afterSignIn(); }, function (e) {
      /* Joined, but never pressed the button: send it again. */
      if (e.code === "email_not_confirmed") {
        var v = { email: email, how: "join", back: backTo(location.search), t: Date.now() };
        return mail(v).then(function () { sent(v); }, function (x) { if (x.status === 429) sent(v); else throw plain(x); });
      }
      throw e.status === 400 ? new Error("That email and password don’t match. Try again, or press Forgot password.") : plain(e);
    });
  }
  /* The same answer whether or not the address has an account. */
  function forgot(email) {
    var p = new URLSearchParams(location.search); p.delete("mode"); p.set("reset", "1");
    var v = { email: email, how: "forgot", back: backTo("?" + p), t: Date.now() };
    return mail(v).catch(function (e) { if (e.status !== 400 && e.status !== 422) throw plain(e); }).then(function () { sent(v); });
  }
  function resend() {
    var v = sent();
    if (!v) return Promise.reject(new Error("Please enter your email again."));
    return mail(v).catch(function (e) { if (v.how !== "forgot" || (e.status !== 400 && e.status !== 422)) throw plain(e); });
  }

  function signedIn() { return !!load(SESSION, null); }
  function membership() {
    /* { created_at, verified, has_password, sponsor, sponsor_until, sponsor_source, coupon_used,
         plan: null, or the card plan { plan: month|year, status, ends, date, email } } */
    return rest("rpc/my_membership", { method: "POST", body: {} });
  }
  /* paid: whether the paid Sponsor plans are open. The rest is the launch coupon, while it lasts: { open, code, months }. It closes by itself (see redeem_sponsor_coupon in Supabase). */
  var offerP = null;
  function offer(fresh) {
    if (!offerP || fresh) offerP = rest("rpc/sponsor_offer", { method: "POST", body: {} }).then(function (o) { return o || { open: false }; }).catch(function () { return { open: false, unknown: true }; });
    return offerP;
  }
  function redeem(code) {
    var gift = false; try { gift = sessionStorage.getItem("bookstream:via") === "gift"; } catch (e) {}
    return rest("rpc/redeem_sponsor_coupon", { method: "POST", body: { p_code: code, p_via_gift: gift } }).then(function (r) {
      offer(true);
      if (!r || !r.ok) return r || { ok: false };
      return restorePurchases().then(function () { return r; });
    });
  }
  /* Is this device showing a Sponsor's books? The cookie is set by the store with the Sponsor's pass and only changes what
     the pages say; the store checks its own signed one. */
  function sponsorHere() { return /(?:^|;\s*)bs_level=sponsor(?:;|$)/.test(document.cookie); }
  /* Is a pass that opens a set of books running on this device? As above: it only changes what the pages say. */
  function passHere(slug) {
    var m = document.cookie.match(/(?:^|;\s*)bs_yearly_on=([^;]*)/);
    return !!m && m[1].split(",").some(function (x) { var i = x.lastIndexOf("."); return (!slug || x.slice(0, i) === slug) && +x.slice(i + 1) > Date.now() / 1000; });
  }
  /* Give a book as a Sponsor: free, no limit. fields: to_name, from_name, note. Answers the gift's code. */
  function give(slug, fields) {
    return token().then(function (t) {
      if (!t) throw new Error("Sign in first.");
      var f = new URLSearchParams(fields || {}); f.set("book", slug); f.set("access_token", t);
      return fetch("/api/give", { method: "POST", body: f });
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Please try again in a minute."); return j.code; }); });
  }

  /* ---------- quotes ---------- */
  function saveQuote(q) {
    if (!signedIn()) {
      save(PENDING, q);
      location.href = ACCOUNT_URL + "?then=" + encodeURIComponent(location.pathname + location.search + location.hash) + "&why=quote";
      return Promise.resolve("Sign in to keep your quotes");
    }
    return rest("quotes", { method: "POST", prefer: "return=minimal", body: {
      book_id: q.bookId, book_slug: q.slug, book_title: q.title, author: q.author, at: q.at,
      quote: String(q.quote).slice(0, 2000), url: q.url } })
      .then(function () { return "Saved to My quotes"; });
  }
  function savePending() {
    var w = load(PENDING_WANT, null);
    if (w) { save(PENDING_WANT, null); setStatus(w, "want"); }
    var q = load(PENDING, null);
    if (!q) return Promise.resolve();
    save(PENDING, null);
    return saveQuote(q);
  }

  /* ---------- notes and bookmarks: back up and sync each book's list (latest change wins) ---------- */
  function listKeys(dir, name) { return { list: "liber:" + dir + name, t: "liber:" + dir + name + ":t" }; }
  function syncItems(table, k, idOf, slug, bookId) {
    if (!signedIn() || !slug) return Promise.resolve(false);
    var local = load(k.list, []), lt = load(k.t, 0);
    return rest(table + "?select=items,updated_at&book_slug=eq." + encodeURIComponent(slug)).then(function (rows) {
      var row = rows && rows[0], st = row ? Date.parse(row.updated_at) : 0;
      if (row && st > lt) {
        var seen = {}, merged = [];
        /* First sync on this device: keep what was made here before signing in, as well as the account's. */
        row.items.concat(lt ? [] : local).forEach(function (n) { var key = idOf(n); if (!seen[key]) { seen[key] = 1; merged.push(n); } });
        save(k.list, merged); save(k.t, Math.max(st, Date.now()));
        if (merged.length > row.items.length) return pushItems(table, k, slug, bookId).then(function () { return true; });
        return true;
      }
      if (local.length && (!row || lt > st)) return pushItems(table, k, slug, bookId).then(function () { return false; });
      return false;
    });
  }
  function pushItems(table, k, slug, bookId) {
    if (!signedIn() || !slug) return Promise.resolve();
    return rest(table + "?on_conflict=user_id,book_slug", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { book_slug: slug, book_id: bookId || null, items: load(k.list, []), updated_at: new Date(load(k.t, Date.now())).toISOString() } });
  }
  function noteId(n) { return n.at + "|" + n.text; }
  function bookmarkId(b) { return b.file + "|" + b.at; }
  function syncNotes(dir, slug, bookId) { return syncItems("book_notes", listKeys(dir, "mynotes"), noteId, slug, bookId); }
  function pushNotes(dir, slug, bookId) { return pushItems("book_notes", listKeys(dir, "mynotes"), slug, bookId); }
  function syncBookmarks(dir, slug, bookId) { return syncItems("book_bookmarks", listKeys(dir, "bookmarks"), bookmarkId, slug, bookId); }
  function pushBookmarks(dir, slug, bookId) { return pushItems("book_bookmarks", listKeys(dir, "bookmarks"), slug, bookId); }
  function shareNotes(dir, slug, bookId) {
    if (!signedIn()) { location.href = ACCOUNT_URL + "?then=" + encodeURIComponent(location.pathname) + "&why=share"; return Promise.resolve(null); }
    return pushNotes(dir, slug, bookId).then(function () { return rest("rpc/share_notes", { method: "POST", body: { p_book_slug: slug } }); })
      .then(function (id) { return id ? location.origin + "/" + slug + "/?notes=" + id : null; });
  }
  function sharedNotes(id) {
    if (!/^[0-9a-f-]{36}$/i.test(id || "")) return Promise.resolve(null);
    return fetch(API + "/rest/v1/rpc/shared_notes", { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ p_share_id: id }) }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  function signOut() {
    return token().then(function (t) { if (t) return auth("logout?scope=local", {}, t).catch(function () {}); }).then(function () {
      save(SESSION, null); save(OWNED, null); save(RESTORED, null);
      /* The Sponsor's books leave this device with the account; books bought on it stay. */
      return fetch("/api/restore", { method: "POST", headers: top !== self ? { "content-type": "application/json", "x-bs-framed": "1" } : { "content-type": "application/json" }, body: '{"sign_out":true}' }).catch(function () {});
    });
  }
  /* Books bought with this account's email: the store's API checks and sets this device's pass.
     The answer is kept on this device (bookstream:owned, cleared on sign-out) for the Account page's
     My purchases list, and announced as a "bookstream-owned" event. "held" are books this account bought
     that can't open here (US-ONLY books outside the US). */
  var OWNED = "bookstream:owned";
  function owned() { var o = load(OWNED, null); return o ? { slugs: o.slugs || [], held: o.held || [], given: o.given || [], passes: o.passes || [], t: o.t } : null; }
  function restorePurchases() {
    return token().then(function (t) {
      if (!t) return [];
      return fetch("/api/restore", { method: "POST", headers: top !== self ? { "content-type": "application/json", "x-bs-framed": "1" } : { "content-type": "application/json" }, body: JSON.stringify({ access_token: t }) })
        .then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
          if (!d || !d.slugs) { var o = owned(); return o ? o.slugs : []; }
          /* given: gifts bought with this email for someone else ({ code, slug, to, claimed }). */
          save(OWNED, { slugs: d.slugs, held: d.unavailable || [], given: d.given || [], passes: d.passes || [], t: Date.now() });
          try { window.dispatchEvent(new CustomEvent("bookstream-owned", { detail: { slugs: d.slugs, held: d.unavailable || [] } })); } catch (e) {}
          return d.slugs;
        });
    }).catch(function () { return []; });
  }

  function afterSignIn() {
    savePending().catch(function () {});
    seeDevice(true); syncList();
    return restorePurchases().then(function () {
      save(RESTORED, Date.now()); tagBuyForms();
      /* Someone who forgot their password chooses one first; the Account page goes on from there. */
      if (/[?&]reset=1(&|$)/.test(location.search) && typeof window.bookstreamAccountPage === "function") window.bookstreamAccountPage();
      else goOn();
    });
  }
  /* Back to the page the reader signed in from, or the Account page. */
  function goOn() {
    var then = new URLSearchParams(location.search).get("then");
    if (then && then.charAt(0) === "/" && !/^\/[\/\\]/.test(then)) location.href = then;
    else if (typeof window.bookstreamAccountPage === "function") window.bookstreamAccountPage();
  }

  /* ---------- the reader page's data: book lists, reading days, shares, devices ----------
     Members only. Kept on this device first, so they work with no signal; book lists and devices also go
     to the account. Shares and reading days stay on this device. */
  var OPENED = "bookstream:opened";   /* { slug: when last opened }, signed in or not, for the home page's Keep reading link; stays on this device */
  var LIST = "bookstream:list", DAYS = "bookstream:days", SHARES = "bookstream:shares", DEV = "bookstream:device";
  function devName() {
    var u = navigator.userAgent;
    if (/iPhone/.test(u)) return "iPhone";
    if (/iPad/.test(u) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iPad";
    if (/Android/.test(u)) return /Mobile/.test(u) ? "Android phone" : "Android tablet";
    if (/Windows/.test(u)) return "Windows PC";
    if (/Mac/.test(u)) return "Mac";
    if (/CrOS/.test(u)) return "Chromebook";
    if (/Linux/.test(u)) return "Linux PC";
    return "Other device";
  }
  function browserName() {
    var u = navigator.userAgent;
    if (navigator.brave) return "Brave";
    if (/Edg\//.test(u)) return "Edge";
    if (/Firefox|FxiOS/.test(u)) return "Firefox";
    if (/OPR\//.test(u)) return "Opera";
    if (/CriOS|Chrome\//.test(u)) return "Chrome";
    if (/Safari/.test(u)) return navigator.standalone ? "Home Screen app" : "Safari";
    return "browser";
  }
  function device() {
    var d = load(DEV, null);
    if (!d || !d.id) { d = { id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36), since: Date.now() }; save(DEV, d); }
    return { id: d.id, since: d.since, name: devName() + " · " + browserName() };
  }
  function seeDevice(force) {
    if (!signedIn()) return Promise.resolve();
    var d = load(DEV, null) || {}, me = device();
    if (!force && d.sent && Date.now() - d.sent < 6 * 3600000) return Promise.resolve();
    return rest("member_devices?on_conflict=user_id,device_id", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { device_id: me.id, name: me.name, last_seen: new Date().toISOString() } })
      .then(function () { var x = load(DEV, {}); x.sent = Date.now(); save(DEV, x); }).catch(function () {});
  }
  function list() { return load(LIST, {}); }
  /* auto: the reader reached the last chapter, rather than pressing "Mark as finished". Kept on this device only: the home
     page still offers such a book until its last page (open-book.js). */
  function setStatus(slug, status, auto) {
    if (!signedIn()) return Promise.resolve();
    var l = list(), t = Date.now();
    l[slug] = { s: status || "none", t: t }; if (auto) l[slug].auto = true; save(LIST, l);
    return rest("reading_list?on_conflict=user_id,book_slug", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { book_slug: slug, status: status || "none", updated_at: new Date(t).toISOString() } }).catch(function () {});
  }
  /* Latest change wins, per book, between this device and the account. */
  function syncList() {
    if (!signedIn()) return Promise.resolve(list());
    return rest("reading_list?select=book_slug,status,updated_at").then(function (rows) {
      var l = list(), seen = {}, push = [];
      (rows || []).forEach(function (r) {
        var t = Date.parse(r.updated_at), x = l[r.book_slug]; seen[r.book_slug] = 1;
        if (!x || t > x.t) l[r.book_slug] = { s: r.status, t: t };
        else if (x.t > t && x.s !== r.status) push.push(r.book_slug);
      });
      Object.keys(l).forEach(function (k) { if (!seen[k]) push.push(k); });
      save(LIST, l);
      if (!push.length) return l;
      return rest("reading_list?on_conflict=user_id,book_slug", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
        body: push.map(function (k) { return { book_slug: k, status: l[k].s, updated_at: new Date(l[k].t).toISOString() }; }) })
        .then(function () { return l; }, function () { return l; });
    }).catch(function () { return list(); });
  }
  function today() { var d = new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function readToday() {
    var days = load(DAYS, []), t = today();
    if (days[days.length - 1] !== t) { days.push(t); save(DAYS, days.slice(-400)); }
  }

  /* Inside a book read online here: note reading days, Reading / Read, and what you share. */
  (function inBook() {
    if (!document.querySelector('script[src$="liber.js"]')) return;
    var here = location.pathname.replace(/[^\/]*$/, ""), m = /^\/([a-z0-9-]+)\/$/.exec(here);
    if (!m) return;
    var slug = m[1], pk = "liber:" + here + "place", start = null, touched = false, last = null;
    if (/\/ch-\d+\.html$/.test(location.pathname)) { var opened = load(OPENED, {}); opened[slug] = Date.now(); save(OPENED, opened); }
    try { start = localStorage.getItem(pk); } catch (e) {}
    fetch(here + "book.json").then(function (r) { return r.json(); }).then(function (b) { last = lastChapter(b.chapters || []); }).catch(function () {});
    ["pointerdown", "keydown", "wheel", "touchstart"].forEach(function (ev) {
      window.addEventListener(ev, function () { touched = true; }, { capture: true, passive: true });
    });
    /* Finished = the reader reached the last chapter. Notes, appendices and the like after it don't count as one, and
       when that chapter is most of the book (Mrs Dalloway is a single chapter), it takes its last page. */
    function lastChapter(all) {
      var BACK = /^(appendix|appendices|(end|foot)?notes?\b|glossary|bibliograph|index\b|maps?$|plans?$|translator’s note)/i;
      var ch = all.filter(function (c) { return /^ch-\d+\.html$/.test(c.file) && !c.kind; }), body = ch.filter(function (c) { return !BACK.test(c.title || ""); });
      var end = (body.length ? body : ch).pop();
      if (!end) return null;
      var words = ch.reduce(function (n, c) { return n + (c.words || 0); }, 0);
      return { n: +/\d+/.exec(end.file)[0], whole: ch.length < 2 || (end.words || 0) > words / 3 };
    }
    function finished(p) { return !!(p && last && (p.ch > last.n || (p.ch === last.n && (!last.whole || (p.pages && p.page >= p.pages))))); }
    function check() {
      var now = null; try { now = localStorage.getItem(pk); } catch (e) {}
      if (!touched || now === start || !signedIn()) return;
      start = now; readToday();
      var p = null; try { p = JSON.parse(now); } catch (e) {}
      var cur = list()[slug], s = cur && cur.s;
      var done = finished(p);
      if (done && s !== "read") setStatus(slug, "read", true);
      else if (!done && s !== "reading" && s !== "read") setStatus(slug, "reading");
    }
    setInterval(check, 15000);
    document.addEventListener("visibilitychange", function () { if (document.hidden) check(); });
    window.addEventListener("pagehide", check);
    /* Shares: the Share window's buttons. The log stays on this device. */
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest(".lx-sheet .lx-actions a, .lx-sheet .lx-actions button");
      if (!b || !signedIn()) return;
      var act = b.getAttribute("data-act");
      if (act && ["link", "copy", "image"].indexOf(act) < 0) return;
      var sh = b.closest(".lx-sheet"), u = sh.querySelector(".lx-url"), q = sh.querySelector(".lx-card blockquote, .lx-card figcaption");
      var how = act === "copy" ? "Copied link" : act === "image" ? "Picture" : act === "link" ? "Shared" : b.textContent.trim();
      var log = load(SHARES, []);
      log.unshift({ slug: slug, title: (document.querySelector('meta[property="og:title"]') || {}).content || document.title.split(" · ")[0],
        url: u ? u.value : location.href, quote: q ? q.textContent.trim().slice(0, 300) : "", how: how, t: Date.now() });
      save(SHARES, log.slice(0, 200));
    }, true);
  })();
  if (signedIn()) setTimeout(function () { seeDevice(); syncList(); }, 1500);

  /* Purchases follow the account: books bought with this account's email open on any device it signs in on.
     The device's pass is refreshed from the account (at most every 6 hours, or at once when this device has none);
     books already on the pass stay on it. */
  var RESTORED = "bookstream:restored";
  function ownedHere() { var m = document.cookie.match(/(?:^|;\s*)bs_owned=([^;]*)/); return m ? decodeURIComponent(m[1]).split(",").filter(Boolean) : []; }
  function refreshPass() {
    if (!signedIn()) return;
    var before = ownedHere(), last = load(RESTORED, 0);
    /* The Account page lists purchases, so it asks every visit. */
    var sponsor = sponsorHere(), pass = passHere();
    if ((before.length || sponsor || pass) && Date.now() - last < 6 * 3600000 && !document.getElementById("account")) return;
    restorePurchases().then(function (slugs) {
      save(RESTORED, Date.now());
      /* The device just became a Sponsor's, or stopped being one: a book page says so. */
      if (sponsorHere() !== sponsor && document.querySelector("[data-owned]")) { location.reload(); return; }
      if (passHere() !== pass && document.querySelector("[data-owned], #pass")) { location.reload(); return; }
      var fresh = slugs.filter(function (x) { return before.indexOf(x) < 0; });
      if (!fresh.length) return;
      /* A store page still offering Buy for a book this account owns: show it as bought. */
      var buy = Array.prototype.some.call(document.querySelectorAll("form.buy input[name=book]"), function (i) { return fresh.indexOf(i.value) >= 0; });
      if (buy) location.reload();
    });
  }
  /* A signed-in reader's Buy button carries their email to checkout, so the purchase lands on their account. */
  function tagBuyForms() {
    var e = signedIn() && (load(SESSION, {}) || {}).email;
    if (!e) return;
    document.querySelectorAll("form.buy").forEach(function (f) {
      if (f.querySelector("input[name=email]")) return;
      var i = document.createElement("input"); i.type = "hidden"; i.name = "email"; i.value = e; f.appendChild(i);
    });
  }
  /* Anything marked data-offer gives the coupon (gifts and Christmas cards): it shows while the coupon is open, to readers
     who aren't Sponsors. data-offer-over shows once the coupon has closed. data-not-sponsor shows to anyone who isn't a Sponsor.
     data-paid shows while the paid plans are open, data-paid-over while they aren't. */
  function showOffer() {
    if (!sponsorHere()) document.querySelectorAll("[data-not-sponsor]").forEach(function (el) { el.hidden = false; });
    var on = document.querySelectorAll("[data-offer]"), over = document.querySelectorAll("[data-offer-over]"),
      paid = document.querySelectorAll("[data-paid]"), later = document.querySelectorAll("[data-paid-over]");
    if (!on.length && !over.length && !paid.length) return;
    offer().then(function (o) {
      if (o.unknown) return;
      on.forEach(function (el) { el.hidden = !o.open || (sponsorHere() && !el.hasAttribute("data-offer-all")); });
      over.forEach(function (el) { el.hidden = !!o.open; });
      paid.forEach(function (el) { el.hidden = !o.paid; });
      later.forEach(function (el) { el.hidden = !!o.paid; });
    });
  }
  /* Came from a gift page: remembered until the coupon is used, to learn how far gifts travel. */
  if (/[?&]via=gift(&|$)/.test(location.search)) try { sessionStorage.setItem("bookstream:via", "gift"); } catch (e) {}
  /* Pay for Sponsor time: "month" or "year" answers { url }, the Stripe page. (Bitcoin goes through site/lightning.js.) */
  function sponsorBody(plan) { return token().then(function (t) { if (!t) throw new Error("Sign in first."); return new URLSearchParams({ plan: plan, access_token: t }); }); }
  function sponsorCheckout(plan) {
    return sponsorBody(plan).then(function (b) { return fetch("/api/sponsor", { method: "POST", body: b }); })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Please try again in a minute."); return j.url; }); });
  }
  function start() { tagBuyForms(); refreshPass(); showOffer(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  /* What each level includes: shown in the reader's ⚙ › Members. The full table is on /membership/ (LEVELS in build.mjs). */
  var TIERS = [
    { name: "Member", price: "Free", items: ["Your library, place and notes on every device", "Notes, bookmarks and saved quotes", "Your own bookplate"] },
    { name: "Sponsor", price: "See bookstream.global/membership", items: ["Every $0.99 book free", "Unlimited free gifts"] }
  ];

  var api = window.LiberAccount = {
    name: "Bookstream", accountUrl: ACCOUNT_URL, quotesUrl: "/quotes/", tiers: TIERS,
    /* What a reader needs an account for on Bookstream: the Liber reader hides these when nobody is signed in.
       On liberfree.org there is no account and the reader keeps them all. */
    membersOnly: ["notes", "bookmarks", "quotes", "shelf", "bookplate"],
    signedIn: signedIn, email: function () { return (load(SESSION, {}) || {}).email || null; },
    membership: membership, sponsorHere: sponsorHere, passHere: passHere, offer: offer, redeem: redeem, give: give, sponsorBody: sponsorBody, sponsorCheckout: sponsorCheckout,
    want: function (slug) { save(PENDING_WANT, slug); location.href = ACCOUNT_URL + "?then=" + encodeURIComponent(location.pathname) + "&why=want"; },
    saveQuote: saveQuote, syncNotes: syncNotes, pushNotes: pushNotes, syncBookmarks: syncBookmarks, pushBookmarks: pushBookmarks, shareNotes: shareNotes, sharedNotes: sharedNotes,
    rest: rest, signOut: signOut, restorePurchases: restorePurchases, owned: owned, token: token,
    device: device, seeDevice: seeDevice, list: list, setStatus: setStatus, syncList: syncList,
    days: function () { return load(DAYS, []); }, shares: function () { return load(SHARES, []); },
    clearShares: function () { save(SHARES, null); },
    fromLink: fromLink, linkError: linkError, arriving: arriving,
    join: join, signIn: signIn, forgot: forgot, resend: resend, sent: sent, lastEmail: function (v) { if (v !== undefined) LAST = v; return LAST; },
    setPassword: function (password) {
      return token().then(function (t) {
        if (!t) throw new Error("Sign in first.");
        return auth("user", { password: password, data: { has_password: true } }, t, "PUT");
      });
    },
    goOn: goOn,
    deleteAccount: function () { return rest("rpc/delete_my_account", { method: "POST", body: {} }).then(signOut); },
    esc: esc
  };
  try { window.dispatchEvent(new Event("liber-account")); } catch (e) {}
})();
