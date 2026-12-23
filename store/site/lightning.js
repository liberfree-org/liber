/* Pay with Lightning: the book page's "⚡ Pay with Lightning" button (shown only when the store has Lightning on).
   It asks /api/lightning for a Strike invoice good for 10 minutes, shows its QR code, an "Open in wallet" link and a
   Copy button, and checks every few seconds until the payment lands; then the book opens on this device.
   The signed token is the buyer's receipt: kept here (bookstream:ln:<slug>) and shown as a link to open the book elsewhere.
   The gift form (site/gift.js) pays through the same dialog: window.BookstreamLightning.pay(body, onPaid), and so does a
   Sponsor year on the account page (site/account-page.js): .open("/api/sponsor", body, onPaid). */
(function () {
  var btn = document.querySelector("button[data-ln]"), dlg, timer = 0, ends = 0;
  if (!btn) { window.BookstreamLightning = { on: isOn(), open: open }; return; }
  var slug = btn.getAttribute("data-ln"), KEY = "bookstream:ln:" + slug;
  var get = function () { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } };
  var put = function (v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} };
  // Framed (the Bookstream connector in Claude): the Worker then sets a partitioned pass that works inside the frame.
  var FRAMED = top !== self;
  var claim = function (t) { return location.origin + "/api/lightning?t=" + encodeURIComponent(t) + "&go=1" + (FRAMED ? "&framed=1" : ""); };
  var check = function (t) { return ask(t, FRAMED); };
  var opened = function () { location.replace("/books/" + slug + "/?bought=1"); };

  /* After a Lightning purchase with no email: show the receipt link, so the book opens on other devices too. */
  var saved = get(), owned = document.querySelector("[data-owned]");
  if (saved && saved.paid && !saved.email && owned && !owned.hidden) {
    var p = document.createElement("p"); p.className = "small ln-claim";
    p.innerHTML = "Paid with Lightning. To open this book on another device, keep this link: <a></a> <button type=\"button\" class=\"btn small\">Copy link</button>";
    var a = p.querySelector("a"); a.href = a.textContent = claim(saved.t);
    p.querySelector("button").onclick = function () { navigator.clipboard && navigator.clipboard.writeText(a.href); this.textContent = "Copied"; };
    owned.appendChild(p);
    var thanks = owned.querySelector(".thanks"); if (thanks) thanks.innerHTML = "<strong>Thank you!</strong> The full edition is yours.";
  }
  /* Came back from the wallet app, or opened a claim link before the payment had landed: check once. */
  /* Or paid here before but this device's pass is missing (e.g. bought in a frame before framed passes existed): re-issue
     it once (no retry after the reload, so no loop). */
  var q = new URLSearchParams(location.search);
  var back = q.get("ln") || (saved && saved.t && (saved.paid ? !q.get("bought") : Date.now() - (saved.at || 0) < 3600000) && saved.t);
  if (back && !(owned && !owned.hidden)) check(back).then(function (d) { if (d.state === "paid") { put({ t: back, paid: true, email: saved && saved.email }); opened(); } }).catch(function () {});

  var on = isOn().then(function (y) { if (y) btn.hidden = false; return y; });
  function isOn() { return fetch("/api/lightning?on=1").then(function (r) { return r.json(); }).then(function (d) { return !!d.on; }).catch(function () { return false; }); }
  /* Paid yet? In a frame the Worker sets a partitioned pass (x-bs-framed). */
  function ask(t, framed) { return fetch("/api/lightning?t=" + encodeURIComponent(t), { credentials: "same-origin", headers: framed ? { "x-bs-framed": "1" } : {} }).then(function (r) { return r.json(); }); }

  function el(html) { var d = document.createElement("div"); d.innerHTML = html; return d.firstChild; }
  function close() { clearInterval(timer); timer = 0; if (dlg && dlg.open) dlg.close(); }
  /* The signed-in reader's email (account.js puts it on the Buy form) and the share code ride along. */
  function baseBody() {
    var form = btn.closest(".actions").querySelector("form.buy"), emailIn = form && form.querySelector("input[name=email]");
    var body = new URLSearchParams({ book: slug });
    if (emailIn && emailIn.value) body.set("email", emailIn.value);
    var ref = new URLSearchParams(location.search).get("ref"); if (ref) body.set("ref", ref);
    return body;
  }
  btn.addEventListener("click", function () {
    var body = baseBody();
    open("/api/lightning", body, function (d) { put({ t: d.token, paid: true, email: !!body.get("email") }); opened(); },
      function (d) { put({ t: d.token, paid: false, email: !!body.get("email"), at: Date.now() }); });
  });
  window.BookstreamLightning = {
    on: on,
    /* extra: more form fields (the gift's); onPaid(invoice, status) runs once paid; onInvoice(invoice) once it's made. */
    pay: function (extra, onPaid, onInvoice) { var body = baseBody(); extra.forEach(function (v, k) { body.set(k, v); }); open("/api/lightning", body, onPaid, onInvoice); }
  };
  /* The pay dialog: posts body to url for an invoice, then waits for the payment. */
  function open(url, body, onPaid, onInvoice) {
    if (!dlg) {
      dlg = el('<dialog class="ln-pay" aria-labelledby="ln-h"><h2 id="ln-h">Pay with Lightning</h2><p class="ln-amt"></p><div class="ln-qr"></div>' +
        '<p class="ln-btns"><a class="btn primary ln-open" href="#">Open in wallet</a> <button type="button" class="btn ln-copy">Copy invoice</button></p>' +
        '<p class="small ln-state" role="status" aria-live="polite"></p><p><button type="button" class="btn small ln-x">Close</button></p></dialog>');
      document.body.appendChild(dlg);
      dlg.querySelector(".ln-x").onclick = close;
      dlg.addEventListener("close", function () { clearInterval(timer); timer = 0; });
    }
    var st = dlg.querySelector(".ln-state");
    dlg.querySelector(".ln-amt").textContent = ""; dlg.querySelector(".ln-qr").innerHTML = ""; dlg.querySelector(".ln-btns").hidden = true;
    st.textContent = "Getting an invoice…";
    dlg.showModal();
    fetch(url, { method: "POST", body: body, credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.token) { st.textContent = d.error || "Lightning is not available right now. Please pay by card."; return; }
      if (onInvoice) onInvoice(d);
      /* Sats are the price: "2k sats = $0.87" (dollars at the current rate), then the invoice amount. */
      var k = (Math.round(d.sats / 100) / 10) + "k sats";
      dlg.querySelector(".ln-amt").innerHTML = "<strong>" + k + (d.usd ? " = $" + d.usd : "") + "</strong><br><span class=\"small\">Invoice: " + d.sats.toLocaleString() + " sats ⚡</span>";
      dlg.querySelector(".ln-qr").innerHTML = d.qr;
      dlg.querySelector(".ln-open").href = "lightning:" + d.invoice;
      dlg.querySelector(".ln-copy").onclick = function () { navigator.clipboard && navigator.clipboard.writeText(d.invoice); this.textContent = "Copied"; };
      dlg.querySelector(".ln-btns").hidden = false;
      ends = Date.parse(d.expires) || Date.now() + 600000;
      var busy = false;
      var tick = function () {
        var left = Math.max(0, Math.round((ends - Date.now()) / 1000));
        if (!busy) { busy = true; ask(d.token, top !== self).then(function (s) {
          busy = false;
          if (s.state === "paid") { close(); st.textContent = "Paid."; onPaid(d, s); }
        }).catch(function () { busy = false; }); }
        if (!timer) return;
        st.textContent = left ? "Scan with any Lightning wallet. Waiting for payment… This price holds for " + Math.floor(left / 60) + ":" + ("0" + (left % 60)).slice(-2) + "."
          : "This invoice has expired. Close and try again for a fresh one.";
        if (!left && Date.now() - ends > 15000) { clearInterval(timer); timer = 0; }
      };
      clearInterval(timer); timer = setInterval(tick, 3000); tick();
    }).catch(function () { st.textContent = "Couldn't reach the store. Please try again."; });
  }
})();
