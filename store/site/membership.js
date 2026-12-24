/* The Membership page: shows the one version that fits the reader. The page itself holds all of them (store/build.mjs):
   "out" (signed out: a button per level), "member" (upgrade to Sponsor), "sponsor" (what they have) and "wait". */
(function () {
  "use strict";
  var A = window.LiberAccount, root = document.getElementById("membership");
  if (!A || !root) return;
  function view(name) { root.querySelectorAll("[data-view]").forEach(function (v) { v.hidden = v.dataset.view !== name; }); return root.querySelector('[data-view="' + name + '"]'); }
  function date(d) { return new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }); }

  function load() {
    if (!A.signedIn()) { view("out"); return; }
    view("wait");
    A.membership().then(function (m) { if (m.sponsor) sponsor(m); else member(m); }).catch(function () {
      if (!A.signedIn()) { view("out"); return; }   /* the session had ended */
      root.querySelector("[data-view=wait] p").innerHTML = 'We couldn’t reach Bookstream just now. <a href="">Try again</a>';
    });
  }
  function member(m) {
    /* A card plan that still charges, with no time left on it: the payment failed. A second plan isn't the way out. */
    if (m.plan && !m.plan.ends) { late(view("sponsor"), "You’re a Member"); root.querySelector("[data-give]").hidden = true; return; }
    var v = view("member"), ended = v.querySelector("[data-ended]");
    ended.hidden = !m.sponsor_until;
    if (m.sponsor_until) ended.textContent = "Your Sponsor time ended on " + date(m.sponsor_until) + ". Books you downloaded and gifts you gave keep working. Other $0.99 books are locked again.";
    plans(v);
  }
  function sponsor(m) {
    var v = view("sponsor"), p = m.plan, status = v.querySelector("[data-status]");
    if (p && !p.ends) {
      if (p.status === "past_due" || p.status === "unpaid") { late(v, "You’re a Sponsor"); return; }
      status.textContent = "Your plan is " + (p.plan === "year" ? "$50 a year" : "$5 a month") + " and renews on " + date(p.date) + ".";
      return;
    }
    v.querySelector("[data-title]").textContent = "You’re a Sponsor until " + date(m.sponsor_until);
    status.textContent = "Nothing more is charged. After that you’re a Member again.";
    if (new Date(m.sponsor_until) - Date.now() < 30 * 86400000) { v.querySelector("[data-stay]").hidden = false; plans(v); }
  }
  function late(v, title) {
    v.querySelector("[data-title]").textContent = title;
    v.querySelector("[data-status]").textContent = "Your last card payment didn’t go through. Press Manage my plan to update your card.";
  }
  /* One press pays: a card on Stripe's page, bitcoin in a window here. Both end on the account page, which opens the books. */
  function plans(v) {
    var L = window.BookstreamLightning, err = v.querySelector("[data-err]");
    if (L) L.on.then(function (y) { v.querySelector("[data-plan=bitcoin]").hidden = !y; });
    v.querySelectorAll("[data-plan]").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.dataset.plan;
        err.textContent = ""; b.disabled = true;
        (k === "bitcoin" ? A.sponsorBody(k).then(function (body) { b.disabled = false; L.open("/api/sponsor", body, function () { location.href = "/account/?sponsor=thanks"; }); })
          : A.sponsorCheckout(k).then(function (url) { location.href = url; }))
          .catch(function (x) { b.disabled = false; err.textContent = x.message; });
      });
    });
  }
  /* Back from Stripe with the Back button: the page may come from memory, with its button still off. */
  window.addEventListener("pageshow", function (e) { if (e.persisted) location.reload(); });
  load();
})();
