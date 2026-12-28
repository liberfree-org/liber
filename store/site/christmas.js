/* The Christmas card (/christmas/): a gift of a free year as a Sponsor ($50), sent as a link. The page isn't linked or indexed.
   Making a card needs no account and stores nothing: who it's to, who it's from and the note travel in the link
   itself, after the "#", which browsers never send to Bookstream.
     /christmas/                         make a card
     /christmas/#card&to=&from=&note=    the card, as the person who gets it sees it
     /christmas/?card&from=              the same, for a newsletter or a post, where some apps drop what follows a "#"
   The card has the whole form: an email, a password, "Start my free year". The Account page with card=1 then says to check
   their email, and uses the launch coupon for them when the email's button brings them back (account-page.js). When the coupon has closed, the card says so instead (data-offer, data-offer-over). */
(function () {
  "use strict";
  var MAX = { to: 40, from: 40, note: 240 };
  var root = document.querySelector(".xmas"), form = document.getElementById("xmas-form"), card = document.getElementById("xmas-card");
  if (!root || !form || !card) return;
  var part = function (n) { return card.querySelector("[data-" + n + "]"); };
  var clean = function (v, n) { return String(v || "").replace(/\s+/g, " ").trim().slice(0, n); };

  function read() {
    var q = new URLSearchParams(location.hash.slice(1)), d = {};
    if (!q.has("card")) q = new URLSearchParams(location.search);
    if (!q.has("card")) return null;
    Object.keys(MAX).forEach(function (k) { d[k] = clean(q.get(k), MAX[k]); });
    return d;
  }
  function typed() {
    var d = {};
    Object.keys(MAX).forEach(function (k) { d[k] = clean(form[k].value, MAX[k]); });
    return d;
  }
  function link(d) {
    var q = new URLSearchParams();
    Object.keys(MAX).forEach(function (k) { if (d[k]) q.set(k, d[k]); });
    var s = q.toString();
    return location.origin + "/christmas/#card" + (s ? "&" + s : "");
  }
  /* Names and note are always set as text, never as HTML: anyone can write a link. */
  function draw(d) {
    part("hello").textContent = d.to ? "Merry Christmas, " + d.to : "Merry Christmas";
    part("lead").textContent = (d.from || "A friend") + " is giving you a year of books.";
    part("note").textContent = d.note; part("note").hidden = !d.note;
  }

  function message(d) {
    return (d.to ? "Merry Christmas, " + d.to + "!" : "Merry Christmas!") + "\n\n" + (d.note ? d.note + "\n\n" : "") +
      "I'm giving you a year of books on Bookstream. Open your card here:\n" + link(d) + "\n" + (d.from ? "\n" + d.from + "\n" : "");
  }
  var copy = root.querySelector("[data-copy]"), mail = root.querySelector("[data-mail]"), share = root.querySelector("[data-share]");
  function making() {
    var d = typed();
    draw(d);
    mail.href = "mailto:?subject=" + encodeURIComponent("A Christmas gift for you") + "&body=" + encodeURIComponent(message(d));
    copy.textContent = "Copy link";
  }
  form.addEventListener("input", making);
  form.addEventListener("submit", function (e) { e.preventDefault(); });
  copy.addEventListener("click", function () {
    var url = link(typed());
    var done = function () { copy.textContent = "Copied"; };
    var ask = function () { var box = root.querySelector("[data-link]"); box.hidden = false; box.value = url; box.focus(); box.select(); };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, ask); else ask();
  });
  if (navigator.share) {
    share.hidden = false;
    share.addEventListener("click", function () { var d = typed(); navigator.share({ title: "A Christmas gift for you", text: "Merry Christmas" + (d.to ? ", " + d.to : "") + "!", url: link(d) }).catch(function () {}); });
  }

  /* Starting the year, right on the card. It always opens as a card: someone signed in already sees which account the gift
     would go to, and nothing is added until they press. */
  var A = window.LiberAccount, NEXT = "?via=gift&card=1", start = card.querySelector("[data-start]"), member = card.querySelector("[data-member]");
  function who() {
    var on = !!(A && A.signedIn());
    start.hidden = on; member.hidden = !on;
    if (!on) return;
    var has = member.querySelector("[data-has]"), add = member.querySelector("[data-add]");
    member.querySelector("[data-email]").textContent = A.email() || "a Bookstream Member";
    has.hidden = true; add.hidden = false;
    A.membership().then(function (m) {
      if (!A.signedIn()) { who(); return; }   /* the sign-in had run out */
      if (!m || !m.sponsor) return;
      has.textContent = "That account is a Sponsor already, until " + new Date(m.sponsor_until).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) + ".";
      has.hidden = false; add.hidden = true;
    }).catch(function () {});
  }
  member.querySelector("[data-other]").addEventListener("click", function (e) {
    var b = e.currentTarget; b.disabled = true;
    A.signOut().then(function () { b.disabled = false; who(); start.email.focus(); });
  });
  who();
  window.addEventListener("pageshow", function (e) { if (e.persisted) who(); });
  start.addEventListener("submit", function (e) {
    e.preventDefault();
    var b = start.querySelector("button"), bad = start.querySelector("[role=alert]");
    b.disabled = true; bad.textContent = "";
    A.join(start.email.value.trim(), start.password.value, NEXT).then(function () { location.href = "/account/" + NEXT + (A.signedIn() ? "&add=1" : ""); })
      .catch(function (x) { bad.textContent = x.message; b.disabled = false; });
  });

  function show() {
    var d = read();
    root.classList.toggle("is-card", !!d);
    root.querySelectorAll("[data-make]").forEach(function (el) { el.hidden = !!d; });
    root.querySelectorAll("[data-get]").forEach(function (el) { el.hidden = !d; });
    if (d) draw(d); else making();
  }
  window.addEventListener("hashchange", show);
  show();
})();
