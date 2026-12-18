/* Bookstream store: Book of the Day, browse filters, search. No libraries, no cookies, no storage. */
(function () {
  "use strict";
  var root = document.querySelector('link[rel="stylesheet"]').getAttribute("href").replace("store.css", "");
  var catalog = null;
  function load() {
    return catalog ? Promise.resolve(catalog) : fetch(root + "catalog.json").then(function (r) { return r.json(); }).then(function (c) { return (catalog = c); });
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function hue(s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
  function cover(b) {
    return b.live
      ? '<img class="cv" src="' + root + 'covers/' + b.s + '.jpg" alt="' + esc(b.t) + ' cover" width="600" height="900" loading="lazy">'
      : '<span class="cv ph" style="--h:' + hue(b.s) + '" aria-hidden="true"><b>' + esc(b.t) + "</b><i>" + esc(b.a) + "</i></span>";
  }
  function card(b) {
    return '<a class="card' + (b.live ? "" : " soon") + '" href="' + root + "books/" + b.s + '/">' + cover(b) +
      '<span class="t">' + esc(b.t) + '</span><span class="a">' + esc(b.a) + '</span><span class="p">' + (b.live ? "Free" : "Coming soon") + "</span></a>";
  }
  function yearLabel(y) { return y < 0 ? "c. " + -y + " BC" : y < 1000 ? "c. " + y : String(y); }

  /* ---------- Book of the Day: same pick for everyone on a given UTC day ---------- */
  var botd = document.getElementById("botd-data");
  if (botd) {
    var slugs = JSON.parse(botd.textContent);
    var today = slugs[Math.floor(Date.now() / 86400000) % slugs.length];
    var shownSlug = (document.querySelector("#botd h2 a") || {}).getAttribute && document.querySelector("#botd h2 a").getAttribute("href");
    if (today && shownSlug && shownSlug.indexOf("books/" + today + "/") < 0) {
      load().then(function (c) {
        var b = c.books.filter(function (x) { return x.s === today; })[0];
        if (!b) return;
        document.querySelector("#botd .botd-card").innerHTML =
          '<a href="books/' + b.s + '/">' + cover(b) + '</a><div><p class="kicker">Book of the Day</p><h2><a href="books/' + b.s + '/">' + esc(b.t) +
          '</a></h2><p class="by">' + esc(b.a) + ", " + yearLabel(b.y) + "</p><p>" + esc(b.d) +
          '</p><div class="actions"><a class="btn primary" href="' + b.s + '/" target="_blank" rel="noopener">Read now</a><a class="btn" href="books/' + b.s + '/">About this edition</a></div></div>';
      });
    }
  }

  /* ---------- Browse: filters live in the URL, so every combination is a shareable link ---------- */
  var form = document.getElementById("filters");
  if (form) {
    var results = document.getElementById("results"), count = document.getElementById("count");
    var cards = [].slice.call(results.children);
    var params = new URLSearchParams(location.search);
    /* On a phone, fold the filters into one button so the books come first, even with a filter set (a genre
       link from the home page used to open the list and push every book below the screen). The button says
       how many filters are on. */
    var fwrap = document.getElementById("fwrap"), fsum = fwrap.querySelector(".fsum");
    if (window.matchMedia("(max-width: 48rem)").matches) fwrap.open = false;
    [].forEach.call(form.elements, function (el) {
      if (!el.name) return;
      var vals = params.getAll(el.name);
      if (el.type === "checkbox" || el.type === "radio") el.checked = vals.indexOf(el.value) >= 0 || (el.type === "radio" && !vals.length && el.value === "");
      else if (vals.length) el.value = vals[0];
    });
    load().then(function (c) {
      var by = {}; c.books.forEach(function (b) { by[b.s] = b; });
      function apply() {
        var fd = new FormData(form), want = {};
        ["genre", "feature", "era"].forEach(function (k) { want[k] = fd.getAll(k); });
        var author = fd.get("author") || "", status = fd.get("status") || "", sort = fd.get("sort") || "";
        var list = cards.filter(function (el) {
          var b = by[el.getAttribute("data-s")];
          if (!b) return false;
          if (want.genre.length && !want.genre.some(function (g) { return b.g.indexOf(g) >= 0; })) return false;
          if (want.feature.length && !want.feature.every(function (f) { return b.f.indexOf(f) >= 0; })) return false;
          if (want.era.length && want.era.indexOf(b.e) < 0) return false;
          if (author && b.a.split("; ").indexOf(author) < 0) return false;
          if (status === "live" && !b.live) return false;
          if (status === "soon" && b.live) return false;
          return true;
        });
        var key = { title: function (b) { return b.t.replace(/^(The|A|An) /, ""); }, author: function (b) { return b.a.split("; ")[0].replace(/\(.*?\)/g, "").replace(/,? (Jr|Sr)\.?$/, "").trim().split(" ").pop(); }, year: function (b) { return b.y; } }[sort];
        if (key) list.sort(function (x, y) { var a = key(by[x.getAttribute("data-s")]), b = key(by[y.getAttribute("data-s")]); return a < b ? -1 : a > b ? 1 : 0; });
        results.innerHTML = ""; list.forEach(function (el) { results.appendChild(el); });
        count.textContent = list.length + (list.length === 1 ? " book" : " books");
        var q = new URLSearchParams();
        fd.forEach(function (v, k) { if (v) q.append(k, v); });
        history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : ""));
        var on = 0; q.forEach(function (v, k) { if (k !== "sort") on++; });
        fsum.textContent = "Filters and sort" + (on ? " (" + on + " on)" : "");
      }
      form.addEventListener("change", apply);
      form.addEventListener("reset", function () { setTimeout(apply, 0); });
      apply();
    });
  }

  /* ---------- Search: title and author first, then genre and description ---------- */
  var q = document.getElementById("q");
  if (q) {
    var out = document.getElementById("results"), n = document.getElementById("count");
    var norm = function (s) { return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); };
    function search(c, terms) {
      return c.books.map(function (b) {
        var score = 0, t = norm(b.t), a = norm(b.a), g = norm(b.g.join(" ") + " " + (b.r || "")), d = norm(b.d);
        for (var i = 0; i < terms.length; i++) {
          var w = terms[i], s = 0;
          if (t.indexOf(w) >= 0) s = t.indexOf(w) === 0 ? 10 : 8;
          else if (a.indexOf(w) >= 0) s = 6;
          else if (g.indexOf(w) >= 0) s = 3;
          else if (d.indexOf(w) >= 0) s = 1;
          if (!s) return null;
          score += s;
        }
        return { b: b, score: score + (b.live ? 0.5 : 0) };
      }).filter(Boolean).sort(function (x, y) { return y.score - x.score; });
    }
    /* Typo help: swap each unknown word for the nearest word in a title or author name (edit distance). */
    function dist(a, b) {
      if (Math.abs(a.length - b.length) > 2) return 9;
      var prev = [], cur, i, j;
      for (j = 0; j <= b.length; j++) prev[j] = j;
      for (i = 1; i <= a.length; i++) {
        cur = [i];
        for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = cur;
      }
      return prev[b.length];
    }
    var vocab = null;
    function fix(c, terms) {
      if (!vocab) {
        var seen = {};
        c.books.forEach(function (b) { norm(b.t + " " + b.a + " " + b.g.join(" ")).split(/[^a-z0-9]+/).forEach(function (w) { if (w.length > 2) seen[w] = 1; }); });
        vocab = Object.keys(seen);
      }
      return terms.map(function (w) {
        if (vocab.indexOf(w) >= 0 || w.length < 3) return w;
        var best = w, bd = w.length < 6 ? 1 : 2;
        vocab.forEach(function (v) { var d = dist(w, v); if (d <= bd && (d < bd || best === w)) { best = v; bd = d; } });
        return best;
      });
    }
    var browse = '<a href="' + root + 'browse/">browse by genre</a>';
    function run() {
      var terms = norm(q.value).split(/\s+/).filter(Boolean);
      if (!terms.length) { out.innerHTML = ""; n.textContent = ""; return; }
      load().then(function (c) {
        var hits = search(c, terms), said = "“" + esc(q.value) + "”";
        if (hits.length) {
          n.textContent = hits.length + (hits.length === 1 ? " book" : " books") + " for “" + q.value + "”";
        } else {
          var fixed = fix(c, terms);
          hits = fixed.join(" ") !== terms.join(" ") ? search(c, fixed) : [];
          n.innerHTML = hits.length
            ? "Nothing found for " + said + ". Showing results for <a href=\"?q=" + encodeURIComponent(fixed.join(" ")) + "\">" + esc(fixed.join(" ")) + "</a>."
            : "Nothing found for " + said + ". Try an author, or " + browse + ".";
        }
        out.innerHTML = hits.map(function (h) { return card(h.b); }).join("");
      });
    }
    q.value = new URLSearchParams(location.search).get("q") || "";
    var t; q.addEventListener("input", function () { clearTimeout(t); t = setTimeout(function () {
      history.replaceState(null, "", location.pathname + (q.value ? "?q=" + encodeURIComponent(q.value) : "")); run(); }, 120); });
    run();
  }
})();
