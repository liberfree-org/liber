(function () {
  var box = document.querySelector("[data-live]");
  if (!box || !window.fetch || !navigator.onLine) return;
  var slug = box.getAttribute("data-slug");
  fetch(box.getAttribute("data-live"), { credentials: "omit", cache: "no-cache", referrerPolicy: "no-referrer" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      var rows = Array.isArray(d && d.blocks) && d.blocks.length ? d.blocks : (d && d.lines);
      if (!Array.isArray(rows) || !rows.length) return;
      var safe = function (u) { return typeof u === "string" && /^https:\/\//.test(u); };
      var out = document.createDocumentFragment();
      /* A line is a heading ({heading}), a list ({items}) or a paragraph: optional bold label, then
         text or parts (strings and {href, text} links), then an optional link at the end. */
      var para = function (l, tag) {
        var p = document.createElement(tag);
        if (l.label) {
          var b = document.createElement("strong"), lb = String(l.label);
          b.textContent = /[.?!:]$/.test(lb) ? lb : lb + ".";
          p.appendChild(b);
        }
        var parts = Array.isArray(l.parts) ? l.parts : (l.text ? [String(l.text)] : []);
        if (l.link) parts = parts.concat(parts.length ? [" ", l.link] : [l.link]);
        if (l.label && parts.length) p.appendChild(document.createTextNode(" "));
        parts.forEach(function (x) {
          if (typeof x === "string") p.appendChild(document.createTextNode(x));
          else if (x && safe(x.href)) { var a = document.createElement("a"); a.href = x.href; a.textContent = String(x.text || x.href); p.appendChild(a); }
          else if (x && x.text) p.appendChild(document.createTextNode(String(x.text)));
        });
        return p;
      };
      rows.forEach(function (l) {
        if (!l) return;
        if (l.heading) { var h2 = document.createElement("h2"); h2.textContent = String(l.heading); out.appendChild(h2); return; }
        if (Array.isArray(l.items)) {
          var list = document.createElement("ul"); list.className = "more";
          l.items.forEach(function (it) { if (it) list.appendChild(para(it, "li")); });
          out.appendChild(list); return;
        }
        out.appendChild(para(l, "p"));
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
