(function () {
  var box = document.querySelector("[data-live]");
  if (!box || !window.fetch || !navigator.onLine) return;
  var slug = box.getAttribute("data-slug");
  fetch(box.getAttribute("data-live"), { credentials: "omit", cache: "no-cache", referrerPolicy: "no-referrer" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d || !Array.isArray(d.lines) || !d.lines.length) return;
      var safe = function (u) { return typeof u === "string" && /^https:\/\//.test(u); };
      var out = document.createDocumentFragment();
      d.lines.forEach(function (l) {
        var p = document.createElement("p"), b = document.createElement("strong");
        b.textContent = String(l.label || "") + ".";
        p.appendChild(b);
        if (l.text) p.appendChild(document.createTextNode(" " + l.text));
        if (l.link && safe(l.link.href)) {
          var a = document.createElement("a"); a.href = l.link.href; a.textContent = String(l.link.text || l.link.href);
          p.appendChild(document.createTextNode(" ")); p.appendChild(a);
        }
        out.appendChild(p);
      });
      var more = (d.more || []).filter(function (m) { return m && m.slug !== slug && safe(m.href); });
      if (more.length) {
        var h = document.createElement("h2"); h.textContent = "More from Sideways"; out.appendChild(h);
        var ul = document.createElement("ul"); ul.className = "more";
        more.forEach(function (m) {
          var li = document.createElement("li"), a = document.createElement("a");
          a.href = m.href;
          if (m.text) {   /* a plain line with a link at the end, e.g. "And lots more at Bookstream.Global" */
            li.appendChild(document.createTextNode(String(m.text) + " "));
            a.textContent = String(m.linkText || m.href); li.appendChild(a);
          } else {
            var c = document.createElement("cite");
            c.textContent = String(m.title || ""); a.appendChild(c); li.appendChild(a);
            if (m.author) li.appendChild(document.createTextNode(", " + m.author));
          }
          ul.appendChild(li);
        });
        out.appendChild(ul);
      }
      box.textContent = ""; box.appendChild(out);
      window.dispatchEvent(new Event("resize"));
    })
    .catch(function () {});
})();
