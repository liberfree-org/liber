/* Bookstream account: the Free tier (and its free first year of Premium).
   Sign in with your email, no password. Your quotes and notes are private to you, and you can export or
   delete them at any time. This file is Bookstream's own: the open Liber reader works without it, and
   any store can offer its own account by setting window.LiberAccount the same way. */
(function () {
  "use strict";
  var API = "https://hxoagtvagflcnkedhasl.supabase.co", KEY = "sb_publishable_7t3f-6kOy1rO5jDcrWRzQw_IkZ8-5ic";
  var SESSION = "bookstream:session", PENDING = "bookstream:pending-quote", ACCOUNT_URL = "/account/";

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
  function auth(path, body, token) {
    var h = { apikey: KEY, "Content-Type": "application/json" };
    if (token) h.Authorization = "Bearer " + token;
    return fetch(API + "/auth/v1/" + path, { method: "POST", headers: h, body: JSON.stringify(body || {}) }).then(function (r) {
      return r.text().then(function (t) {
        var j = t ? JSON.parse(t) : {};
        if (!r.ok) throw new Error(j.msg || j.error_description || j.message || ("Error " + r.status));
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
      .catch(function (e) { refreshing = null; if (navigator.onLine !== false) save(SESSION, null); return null; });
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
        if (!r.ok) throw new Error((j && (j.message || j.msg)) || ("Error " + r.status));
        return j;
      });
    });
  }

  /* A sign-in link lands here with the session in the address (#access_token=...). */
  if (/access_token=/.test(location.hash)) {
    var q = {};
    location.hash.slice(1).split("&").forEach(function (kv) { var i = kv.indexOf("="); q[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
    setSession({ access_token: q.access_token, refresh_token: q.refresh_token, expires_at: +q.expires_at || null, expires_in: +q.expires_in || 3600 });
    history.replaceState(null, "", location.pathname + location.search);
    fetch(API + "/auth/v1/user", { headers: { apikey: KEY, Authorization: "Bearer " + q.access_token } })
      .then(function (r) { return r.json(); }).then(function (u) {
        var s = load(SESSION, null); if (s) { s.email = u.email; s.user_id = u.id; save(SESSION, s); }
        afterSignIn();
      }).catch(function () {});
  }

  function signedIn() { return !!load(SESSION, null); }
  function membership() {
    return rest("members?select=plan,premium_until,created_at").then(function (rows) { return rows && rows[0] || null; });
  }
  function premium() {
    return membership().then(function (m) { return !!m && (m.plan === "premium" || new Date(m.premium_until) > new Date()); }).catch(function () { return false; });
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
    var q = load(PENDING, null);
    if (!q) return Promise.resolve();
    save(PENDING, null);
    return saveQuote(q);
  }

  /* ---------- notes: back up and sync each book's notes (latest change wins) ---------- */
  function noteKeys(dir) { return { list: "liber:" + dir + "mynotes", t: "liber:" + dir + "mynotes:t" }; }
  function syncNotes(dir, slug, bookId) {
    if (!signedIn() || !slug) return Promise.resolve(false);
    var k = noteKeys(dir), local = load(k.list, []), lt = load(k.t, 0);
    return rest("book_notes?select=items,updated_at&book_slug=eq." + encodeURIComponent(slug)).then(function (rows) {
      var row = rows && rows[0], st = row ? Date.parse(row.updated_at) : 0;
      if (row && st > lt) {
        var seen = {}, merged = [];
        /* First sync on this device: keep notes made here before signing in, as well as the account's. */
        row.items.concat(lt ? [] : local).forEach(function (n) { var key = n.at + "|" + n.text; if (!seen[key]) { seen[key] = 1; merged.push(n); } });
        save(k.list, merged); save(k.t, Math.max(st, Date.now()));
        if (merged.length > row.items.length) return pushNotes(dir, slug, bookId).then(function () { return true; });
        return true;
      }
      if (local.length && (!row || lt > st)) return pushNotes(dir, slug, bookId).then(function () { return false; });
      return false;
    });
  }
  function pushNotes(dir, slug, bookId) {
    if (!signedIn() || !slug) return Promise.resolve();
    var k = noteKeys(dir);
    return rest("book_notes?on_conflict=user_id,book_slug", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
      body: { book_slug: slug, book_id: bookId || null, items: load(k.list, []), updated_at: new Date(load(k.t, Date.now())).toISOString() } });
  }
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
    return token().then(function (t) { if (t) return auth("logout", {}, t).catch(function () {}); }).then(function () { save(SESSION, null); });
  }
  function afterSignIn() {
    savePending().catch(function () {});
    var then = new URLSearchParams(location.search).get("then");
    if (then && then.charAt(0) === "/" && then.charAt(1) !== "/") location.href = then;
    else if (typeof window.bookstreamAccountPage === "function") window.bookstreamAccountPage();
  }

  /* What each tier includes: shown in the reader's ⚙ › Members and on the Account page. Edit freely. */
  var TIERS = [
    { name: "Free", price: "Free account", items: ["Save to my quotes", "My notes backed up and synced", "Share your notes by link"] },
    { name: "Premium", price: "Free for your first year, then $5 a month or $50 a year", items: ["Premium layers and features as we build them"] }
  ];

  window.LiberAccount = {
    name: "Bookstream", accountUrl: ACCOUNT_URL, quotesUrl: "/quotes/", tiers: TIERS,
    signedIn: signedIn, email: function () { return (load(SESSION, {}) || {}).email || null; },
    membership: membership, premium: premium,
    saveQuote: saveQuote, syncNotes: syncNotes, pushNotes: pushNotes, shareNotes: shareNotes, sharedNotes: sharedNotes,
    rest: rest, signOut: signOut,
    sendLink: function (email) {
      var back = location.origin + ACCOUNT_URL + (location.search || "");
      return auth("otp?redirect_to=" + encodeURIComponent(back), { email: email, create_user: true });
    },
    verifyCode: function (email, code) {
      return auth("verify", { type: "email", email: email, token: code }).then(function (d) { setSession(d); afterSignIn(); });
    },
    deleteAccount: function () { return rest("rpc/delete_my_account", { method: "POST", body: {} }).then(function () { save(SESSION, null); }); },
    esc: esc
  };
  try { window.dispatchEvent(new Event("liber-account")); } catch (e) {}
})();
