/* Give as a gift: the book page's "Give as a gift" button opens a small form (to, from, a note). "Pay by card" posts it
   to /api/checkout with gift=1 (Stripe, then the gift page with the link to send). "Pay with Lightning" pays through
   lightning.js's dialog, then opens the same gift page. The gift codes this device bought are kept in
   bookstream:gifts. A Sponsor's gifts are free: the form then has one button, "Make my gift link", and no payment.
   Remembering the codes means opening your own gift link shows you the link to send, not "Open my gift". */
(function () {
  var open = document.querySelector("button[data-gift]"), dlg = document.querySelector("dialog.gift-dlg");
  if (!open || !dlg) return;
  var slug = open.getAttribute("data-gift"), form = dlg.querySelector("form"), ln = dlg.querySelector(".gift-ln");
  var KEY = "bookstream:lngift:" + slug;
  var get = function () { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } };
  var put = function (v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} };
  function given(code) {
    try { var g = JSON.parse(localStorage.getItem("bookstream:gifts") || "[]"); if (g.indexOf(code) < 0) g.push(code); localStorage.setItem("bookstream:gifts", JSON.stringify(g.slice(-50))); } catch (e) {}
  }
  function done(code) { given(code); location.href = "/gift/?c=" + encodeURIComponent(code) + "&sent=1"; }

  if (typeof dlg.showModal !== "function") { open.parentNode.hidden = true; return; }
  open.addEventListener("click", function () { dlg.showModal(); var t = form.querySelector("input[name=to_name]"); if (t) t.focus(); });
  /* Sponsors give for free (worker/gift.js, /api/give). */
  var freeBtn = dlg.querySelector(".gift-free");
  function sponsor() {
    var A = window.LiberAccount;
    if (!freeBtn || !A || !A.sponsorHere() || !A.signedIn()) return;
    freeBtn.hidden = false;
    dlg.querySelectorAll(".gift-buy").forEach(function (el) { el.hidden = true; });
    dlg.querySelectorAll(".gift-sponsor").forEach(function (el) { el.hidden = false; });
  }
  sponsor(); window.addEventListener("liber-account", sponsor);
  form.addEventListener("submit", function (e) {
    if (!freeBtn || freeBtn.hidden) return;
    e.preventDefault();
    var msg = dlg.querySelector(".gift-err"), f = {};
    ["to_name", "from_name", "note"].forEach(function (k) { if (form[k] && form[k].value) f[k] = form[k].value; });
    freeBtn.disabled = true; msg.textContent = "";
    window.LiberAccount.give(slug, f).then(done, function (x) { freeBtn.disabled = false; msg.textContent = x.message; });
  });
  dlg.querySelector(".gift-x").addEventListener("click", function () { dlg.close(); });
  /* The signed-in reader's email (account.js tags form.buy) goes to Stripe, so the gift is listed on their account. */

  var L = window.BookstreamLightning;
  if (ln && L) {
    L.on.then(function (on) { ln.hidden = !on; });
    ln.addEventListener("click", function () {
      var extra = new URLSearchParams({ gift: "1" });
      ["to_name", "from_name", "note"].forEach(function (k) { if (form[k] && form[k].value) extra.set(k, form[k].value); });
      dlg.close();
      L.pay(extra, function (d, s) { put({ t: d.token, paid: true }); if (s.gift) done(s.gift); },
        function (d) { put({ t: d.token, paid: false, at: Date.now() }); });
    });
  }
  /* Back from the wallet app (?lngift=), or left the page while an invoice was open: check once. */
  var saved = get(), back = new URLSearchParams(location.search).get("lngift") || (saved && !saved.paid && Date.now() - (saved.at || 0) < 3600000 && saved.t);
  if (back) fetch("/api/lightning?t=" + encodeURIComponent(back), { credentials: "same-origin" }).then(function (r) { return r.json(); })
    .then(function (d) { if (d.state === "paid" && d.gift) { put({ t: back, paid: true }); done(d.gift); } }).catch(function () {});
})();
