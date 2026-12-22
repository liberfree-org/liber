
  /* ---------- marking the words a layer is about ---------- */
  /* A tappable stretch of text; data says which entry it opens. */
  function tapSpan(cls, data) {
    var s = el("span", cls);
    for (var k in data) s.dataset[k] = data[k];
    s.tabIndex = 0; s.setAttribute("role", "button");
    return s;
  }
  /* Notes and money: each item names a paragraph ("at") and the words in it ("quote"). With opening set,
     an item without a quote marks the paragraph's first six words. make(item, index) returns the wrapper. */
  function markQuotes(scope, items, opening, make) {
    items.forEach(function (it, i) {
      var p = document.getElementById(it.at);
      if (!p || !scope.contains(p)) return;
      var r = findQuote(p, it.quote || (opening ? norm(p.textContent).trim().split(" ").slice(0, 6).join(" ") : ""));
      if (r) wrap(p, r[0], r[1], function () { return make(it, i); });
    });
  }
  /* People and the glossary: every name an item goes by, longest first, so "Phileas Fogg" wins over "Fogg".
     patterns (people): a name may be a pattern, such as "Mary(?! King)", with every "." taken as a plain dot. */
  function nameFinder(items, idOf, patterns) {
    var alts = [];
    items.forEach(function (it, i) { (it.names || [it.name]).forEach(function (n) { alts.push({ n: n, id: idOf(it, i) }); }); });
    if (!alts.length) return null;
    alts.sort(function (a, b) { return b.n.length - a.n.length; });
    return { ids: alts.map(function (a) { return a.id; }), re: new RegExp("\\b(?:" + alts.map(function (a) {
      return "(" + (patterns ? a.n.replace(/\\?\./g, "\\.") : a.n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).replace(/ /g, "\\s+") + ")";
    }).join("|") + ")\\b", "g") };
  }
  /* Marks the names in every paragraph; once: only the first mention of each. make(id) returns the wrapper. */
  function markNames(scope, finder, once, make) {
    if (!finder) return;
    var seen = {};
    scope.querySelectorAll("p[id]").forEach(function (p) {
      var text = p.textContent, m, found = [];
      finder.re.lastIndex = 0;
      while ((m = finder.re.exec(text))) {
        for (var g = 1; g < m.length; g++) if (m[g] !== undefined) {
          var id = finder.ids[g - 1];
          if (!once || !seen[id]) { seen[id] = 1; found.push([m.index, m.index + m[0].length, id]); }
          break;
        }
      }
      found.reverse().forEach(function (f) { wrap(p, f[0], f[1], function () { return make(f[2]); }); });
    });
  }
