/* The Account and My quotes pages. Needs account.js first. */
(function () {
  "use strict";
  var A = window.LiberAccount, esc = A.esc;
  var box = document.getElementById("account"), qbox = document.getElementById("quotes");
  var params = new URLSearchParams(location.search);
  function fmtDate(d) { return new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }); }

  /* ---------- Account ---------- */
  function signInForm() {
    var why = params.get("why");
    box.innerHTML =
      (why === "quote" ? '<p class="note">Create a free account to keep your quotes. Your quote is saved as soon as you sign in.</p>' :
        why === "share" ? '<p class="note">Create a free account to share your notes by link.</p>' : "") +
      '<p>Sign in or create your free account with your email. No password: we email you a sign-in link.</p>' +
      '<form class="acct-form" id="send"><label>Email <input type="email" name="email" required autocomplete="email" maxlength="254"></label>' +
      '<button class="btn primary" type="submit">Email me a sign-in link</button></form>' +
      '<form class="acct-form" id="code" hidden><p class="note" id="sent"></p>' +
      '<label>Or type the code from the email <input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="10"></label>' +
      '<button class="btn" type="submit">Sign in with code</button></form>' +
      '<p class="err" id="err" role="alert"></p>' +
      '<h2>What you get</h2><ul class="perks">' +
      "<li><strong>My quotes:</strong> save any passage from Share, find it again on any device.</li>" +
      "<li><strong>My notes everywhere:</strong> your notes back up and follow you when you sign in on another device.</li>" +
      "<li><strong>Share your notes</strong> as a link anyone can open.</li>" +
      "<li><strong>Premium free for your first year:</strong> new features as we build them. After that, $5 a month or $50 a year, or stay on Free.</li></ul>" +
      '<p class="note">Reading never needs an account. Your quotes and notes are private to you; export or delete them any time.</p>';
    var email = "";
    document.getElementById("send").addEventListener("submit", function (e) {
      e.preventDefault();
      email = e.target.email.value.trim();
      var b = e.target.querySelector("button"); b.disabled = true;
      A.sendLink(email).then(function () {
        document.getElementById("sent").textContent = "Check " + email + " for your sign-in link. It works on this device.";
        document.getElementById("code").hidden = false; err("");
      }).catch(function (x) { err(x.message); }).then(function () { b.disabled = false; });
    });
    document.getElementById("code").addEventListener("submit", function (e) {
      e.preventDefault();
      A.verifyCode(email, e.target.code.value.trim()).catch(function (x) { err(x.message); });
    });
  }
  function err(m) { var e = document.getElementById("err"); if (e) e.textContent = m; }
  function accountView() {
    box.innerHTML = '<p>Signed in as <strong>' + esc(A.email() || "you") + "</strong>.</p><p id=\"plan\">Checking your plan…</p>" +
      '<p><a class="btn primary" href="/quotes/">My quotes</a> <a class="btn" href="/shelf/">My shelf</a></p>' +
      "<h2>Your data</h2><p>Your notes sync with each book you open while signed in. Export them from ⚙ › My notes in any book.</p>" +
      '<p><button class="btn" id="out">Sign out</button> <button class="btn" id="del">Delete my account</button></p>' +
      '<p class="err" id="err" role="alert"></p>';
    A.membership().then(function (m) {
      var p = document.getElementById("plan");
      if (!m) { p.textContent = "Free account."; return; }
      var until = new Date(m.premium_until);
      p.innerHTML = m.plan === "premium" ? "<strong>Premium.</strong>" :
        until > new Date() ? "<strong>Free, with Premium included until " + esc(fmtDate(until)) + ".</strong> Member since " + esc(fmtDate(m.created_at)) + "." :
        "<strong>Free.</strong> Premium is $5 a month or $50 a year (coming soon).";
    }).catch(function (x) { document.getElementById("plan").textContent = "Couldn’t load your plan: " + x.message; });
    document.getElementById("out").addEventListener("click", function () { A.signOut().then(render); });
    document.getElementById("del").addEventListener("click", function () {
      if (!window.confirm("Delete your account, quotes and backed-up notes? Notes on this device stay.")) return;
      A.deleteAccount().then(render).catch(function (x) { err(x.message); });
    });
  }
  function render() { if (box) (A.signedIn() ? accountView : signInForm)(); if (qbox) quotesView(); }
  window.bookstreamAccountPage = render;

  /* ---------- My quotes ---------- */
  var all = [];
  function quotesView() {
    if (!A.signedIn()) {
      qbox.innerHTML = '<p>Save any passage with <strong>Share › Save to my quotes</strong> while you read. ' +
        '<a href="/account/?then=/quotes/">Sign in or create a free account</a> to see your quotes here.</p>';
      return;
    }
    qbox.innerHTML = '<div class="q-tools"><input type="search" id="qs" placeholder="Search my quotes" aria-label="Search my quotes">' +
      '<select id="qb" aria-label="Book"><option value="">All books</option></select>' +
      '<button class="btn" id="md">Export Markdown</button><button class="btn" id="csv">Export CSV</button></div><div id="ql"><p>Loading…</p></div>';
    A.rest("quotes?select=*&order=created_at.desc").then(function (rows) {
      all = rows || [];
      var books = {};
      all.forEach(function (q) { books[q.book_slug || q.book_id] = q.book_title || q.book_slug; });
      document.getElementById("qb").innerHTML += Object.keys(books).sort(function (a, b) { return books[a] < books[b] ? -1 : 1; })
        .map(function (k) { return '<option value="' + esc(k) + '">' + esc(books[k]) + "</option>"; }).join("");
      draw();
    }).catch(function (x) { document.getElementById("ql").innerHTML = '<p class="err">Couldn’t load your quotes: ' + esc(x.message) + "</p>"; });
    document.getElementById("qs").addEventListener("input", draw);
    document.getElementById("qb").addEventListener("change", draw);
    document.getElementById("md").addEventListener("click", function () { download("my-quotes.md", "text/markdown", shown().map(function (q) {
      return "> " + q.quote.replace(/\n/g, "\n> ") + "\n\n— " + (q.author || "") + ", *" + (q.book_title || "") + "*" + (q.url ? " · " + q.url : "") + (q.note ? "\n\n" + q.note : "");
    }).join("\n\n---\n\n") + "\n"); });
    document.getElementById("csv").addEventListener("click", function () {
      var c = function (s) { return '"' + String(s == null ? "" : s).replace(/"/g, '""') + '"'; };
      download("my-quotes.csv", "text/csv", "quote,book,author,link,note,saved\n" + shown().map(function (q) {
        return [q.quote, q.book_title, q.author, q.url, q.note, q.created_at].map(c).join(",");
      }).join("\n") + "\n");
    });
  }
  function shown() {
    var s = (document.getElementById("qs").value || "").toLowerCase(), b = document.getElementById("qb").value;
    return all.filter(function (q) {
      return (!b || (q.book_slug || q.book_id) === b) && (!s || (q.quote + " " + (q.note || "") + " " + (q.book_title || "") + " " + (q.author || "")).toLowerCase().indexOf(s) >= 0);
    });
  }
  function draw() {
    var list = shown(), el = document.getElementById("ql");
    if (!all.length) { el.innerHTML = "<p>No quotes yet. While you read, tap <strong>Share</strong>, then <strong>Save to my quotes</strong>.</p>"; return; }
    el.innerHTML = list.length ? list.map(function (q) {
      return '<figure class="q" data-id="' + esc(q.id) + '"><blockquote>' + esc(q.quote) + "</blockquote><figcaption>" + esc(q.author || "") +
        (q.book_title ? " · <cite>" + esc(q.book_title) + "</cite>" : "") + " · " + esc(fmtDate(q.created_at)) + "</figcaption>" +
        (q.note ? '<p class="q-note">' + esc(q.note) + "</p>" : "") +
        '<p class="q-act">' + (q.url ? '<a href="' + esc(q.url) + '">Open in the book ›</a> ' : "") +
        '<button class="link" data-note>Note</button> <button class="link" data-del>Delete</button></p></figure>';
    }).join("") : "<p>Nothing matches.</p>";
    el.querySelectorAll("[data-del]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.closest(".q").dataset.id;
        A.rest("quotes?id=eq." + id, { method: "DELETE" }).then(function () { all = all.filter(function (q) { return q.id !== id; }); draw(); });
      });
    });
    el.querySelectorAll("[data-note]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.closest(".q").dataset.id, q = all.filter(function (x) { return x.id === id; })[0];
        var t = window.prompt("Your note on this quote", q.note || "");
        if (t === null) return;
        A.rest("quotes?id=eq." + id, { method: "PATCH", body: { note: t.slice(0, 4000) || null } }).then(function () { q.note = t || null; draw(); });
      });
    });
  }
  function download(name, type, text) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }
  render();
})();
