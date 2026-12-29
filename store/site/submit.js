/* The "Send us a book" page (/submit/): a signed-in member uploads a .liber file for review and sees where it stands.
   Needs account.js first. The other half is worker/submit.js. */
(function () {
  "use strict";
  var A = window.LiberAccount, esc = A.esc, box = document.getElementById("submit");
  var MAX = 400 * 1024 * 1024; /* also in worker/submit.js */
  var STATES = {
    review: ["In review", "We have your book, and we’ll look at it. It isn’t published or on sale."],
    question: ["We have a question", ""],
    accepted: ["Accepted", "It isn’t on sale yet. Nothing is published or sold until you and we agree on the terms."],
    declined: ["Not for us this time", ""]
  };
  var sending = false;
  function mb(n) { return n < 104858 ? "under 0.1 MB" : (n / 1048576).toFixed(1) + " MB"; }
  function date(d) { return new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }); }

  function render() {
    if (!A.signedIn()) {
      box.innerHTML = "<p>You need a free account, so you can come back and see where your book stands.</p>" +
        '<p class="actions"><a class="btn primary" href="/account/?level=member&amp;then=/submit/">Join free</a> <a class="btn" href="/account/?mode=signin&amp;then=/submit/">Sign in</a></p>';
      return;
    }
    box.innerHTML = '<div id="mine"></div><h2 id="h-new">Send a book</h2>' +
      '<form class="acct-form" aria-labelledby="h-new">' +
      '<label>Book file (.liber, up to 400 MB) <input type="file" name="file" accept=".liber" required></label>' +
      '<label>Title <input name="title" required maxlength="200" autocomplete="off"></label>' +
      '<label>Author <input name="author" required maxlength="200" autocomplete="off"></label>' +
      '<label>Cover note <textarea name="note" rows="8" required maxlength="8000" aria-describedby="note-help"></textarea></label>' +
      '<p class="note" id="note-help">Who holds the rights, what the book is about, what you added, and what AI wrote, if anything.</p>' +
      '<label class="me-check"><input type="checkbox" name="rights" required> <span>I have the right to publish this book, and I accept the <a href="/terms/">terms</a>.</span></label>' +
      '<p><button class="btn primary" type="submit">Send for review</button></p>' +
      '<div data-up hidden><progress max="1" value="0" aria-label="Upload"></progress></div>' +
      '<p role="status" data-say></p><p class="err" role="alert" data-err></p></form>' +
      '<p class="note">You’re signed in as ' + esc(A.email() || "a Member") + '. Not sure your file is right? <a href="https://liberfree.org/check/">Check it first</a>.</p>';
    box.querySelector("form").addEventListener("submit", send);
    list();
  }

  /* ---------- the books they sent ---------- */
  function list(done) {
    var el = document.getElementById("mine");
    return A.rest("book_submissions?select=id,sent_at,title,author,size_bytes,status,message&status=neq.uploading&order=sent_at.desc").then(function (rows) {
      el.innerHTML = (done ? '<p role="status"><strong>' + esc(done) + "</strong></p>" : "") + (!rows.length ? "" : '<h2>Books you sent</h2><ul class="sent">' + rows.map(function (r) {
        var s = STATES[r.status];
        return '<li><p><strong>' + esc(r.title) + "</strong> by " + esc(r.author) + "</p><p><strong>" + s[0] + "</strong>" + (s[1] ? ". " + s[1] : "") + "</p>" +
          (r.message ? '<p class="said">' + esc(r.message) + "</p>" : "") +
          (r.status === "question" ? '<p>Please answer by email: <a href="mailto:cs@coworkers.global?subject=' + encodeURIComponent("My book: " + r.title) + '">cs@coworkers.global</a></p>' : "") +
          '<p class="note">Sent ' + date(r.sent_at) + ", " + mb(r.size_bytes) + (r.status === "accepted" ? "" : ' · <button class="link" type="button" data-id="' + esc(r.id) + '" data-title="' + esc(r.title) + '">Withdraw</button>') + "</p></li>";
      }).join("") + "</ul>");
      el.querySelectorAll("[data-id]").forEach(function (b) { b.addEventListener("click", function () { withdraw(b); }); });
    }).catch(function () {
      if (!A.signedIn()) { render(); return; }   /* the session had ended */
      el.innerHTML = '<p class="err">' + (done ? esc(done) + " " : "") + 'We couldn’t load the books you sent. <a href="">Try again</a></p>';
    });
  }
  function withdraw(b) {
    if (!window.confirm("Withdraw “" + b.dataset.title + "”? We delete the file, and this can’t be undone.")) return;
    b.disabled = true;
    A.token().then(function (t) { return post({ action: "withdraw", access_token: t, id: b.dataset.id }); })
      .then(function () { return list("Your book is withdrawn."); })
      .catch(function (x) { b.disabled = false; b.insertAdjacentHTML("afterend", ' <span class="err" role="alert">' + esc(x.message) + "</span>"); });
  }

  /* ---------- sending one ---------- */
  function answer(r) {
    return r.json().catch(function () { return {}; }).then(function (j) {
      if (r.ok) return j;
      var e = new Error(j.error || "Please try again in a minute."); e.status = r.status; throw e;
    });
  }
  function post(body) { return fetch("/api/submit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(answer); }
  /* A weak signal shouldn't cost a long upload: try again after 1, 3, 9 and 27 seconds, unless the store said no. */
  function patient(go, wait) {
    return go().catch(function (e) {
      if ((e.status && e.status < 500) || wait > 27000) throw e;
      return new Promise(function (ok) { setTimeout(ok, wait); }).then(function () { return patient(go, wait * 3); });
    });
  }
  function isLiber(file) {
    return file.slice(0, 200).arrayBuffer().then(function (b) {
      var s = String.fromCharCode.apply(null, new Uint8Array(b));
      return s.slice(0, 4) === "PK\x03\x04" && s.indexOf("mimetype") > 0 && s.indexOf("application/vnd.liber+zip") > 0;
    });
  }
  function parts(file, t, bar, say) {
    var n = Math.ceil(file.size / t.part), etags = [];
    function next(i) {
      if (i >= n) return Promise.resolve(etags);
      return patient(function () {
        return fetch("/api/submit?part=" + (i + 1), { method: "PUT", headers: { "x-upload-token": t.token }, body: file.slice(i * t.part, (i + 1) * t.part) }).then(answer);
      }, 1000).then(function (r) {
        etags.push(r.etag); bar.value = (i + 1) / n;
        say.textContent = "Uploading: " + Math.round((i + 1) / n * 100) + "%. Keep this page open.";
        return next(i + 1);
      });
    }
    return next(0);
  }
  function send(e) {
    e.preventDefault();
    var f = e.target, file = f.file.files[0], btn = f.querySelector("button[type=submit]"), up = f.querySelector("[data-up]"),
      bar = up.querySelector("progress"), say = f.querySelector("[data-say]"), err = f.querySelector("[data-err]");
    if (sending || !file) return;
    err.textContent = ""; bar.value = 0;
    if (file.size > MAX) { err.textContent = "This file is " + mb(file.size) + ". The most we can take is 400 MB."; return; }
    sending = true; btn.disabled = true;
    isLiber(file).then(function (ok) {
      if (!ok) throw new Error("That isn’t a .liber file. Please choose the .liber file itself.");
      up.hidden = false; say.textContent = "Uploading. Keep this page open.";
      return A.token();
    }).then(function (t) {
      if (!t) throw new Error("You’ve been signed out. Please sign in again.");
      return post({ action: "start", access_token: t, title: f.title.value, author: f.author.value, note: f.note.value, rights: f.rights.checked, size: file.size });
    }).then(function (t) {
      return parts(file, t, bar, say).then(function (etags) {
        say.textContent = "Checking the file…";
        return patient(function () { return post({ action: "finish", token: t.token, etags: etags }); }, 1000);
      });
    }).then(function () {
      f.reset(); say.textContent = "";
      return list("Thank you. Your book is in review.").then(function () { document.getElementById("mine").scrollIntoView({ block: "center" }); });
    }).catch(function (x) { say.textContent = ""; err.textContent = x instanceof TypeError ? "We couldn’t reach Bookstream. Check your connection and try again." : x.message; })
      .then(function () { sending = false; btn.disabled = false; up.hidden = true; });
  }
  window.addEventListener("beforeunload", function (e) { if (sending) { e.preventDefault(); e.returnValue = ""; } });
  render();
})();
