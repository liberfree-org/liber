
  /* ---------- <liber-layer src="notes.json" for="#story" on> ---------- */
  /* A layer file (notes, people or glossary), laid over the text behind one button. The text itself never changes.
     Items point at paragraph IDs, as in a Liber book: https://liberfree.org/spec/ */
  var KINDS = {
    notes: { title: "Notes", cls: "lx-note", mark: function (scope, d, make) { markQuotes(scope, d.items, true, function (it, i) { return make(i); }); },
      show: function (it) { return (it.quote ? '<p class="lc-quote">“' + esc(it.quote) + "”</p>" : "") + "<p>" + esc(it.text) + "</p>"; } },
    people: { title: "Who’s who", cls: "lx-name", mark: function (scope, d, make) { markNames(scope, nameFinder(d.items, index, true), false, make); }, show: about },
    wiki: { title: "Glossary", cls: "lx-wiki", mark: function (scope, d, make) { markNames(scope, nameFinder(d.items, index), true, make); },
      show: function (it) {
        var src = /^https?:/i.test(it.wikipedia || "") ? '<a href="' + esc(it.wikipedia) + '" target="_blank" rel="noopener">Wikipedia ›</a>' : esc(it.source || "");
        return about(it) + (src ? '<p class="lc-small">Source: ' + src + "</p>" : "");
      } }
  };
  function index(it, i) { return i; }
  function about(it) { return '<p class="lc-name">' + esc(it.name) + "</p><p>" + esc(it.about) + "</p>"; }

  define("liber-layer", function (node) {
    getJson(node.getAttribute("src")).then(function (d) {
      var kind = KINDS[d.kind];
      if (!kind) throw new Error("a layer of kind “" + d.kind + "” needs the full reader; this element shows " + Object.keys(KINDS).join(", "));
      var scope = textOf(node), title = node.getAttribute("label") || d.title || kind.title, mine = [], on = false;
      var b = el("button", "lc-btn", esc(title));
      b.type = "button";
      function open(i) {
        var by = d.ai ? ' · <span class="lc-ai">AI-written</span>' : "";
        sheet('<p class="lc-kicker">' + esc(title) + by + "</p>" + kind.show(d.items[i]), title);
      }
      function make(i) {
        var s = tapSpan(kind.cls, { item: i });
        s.addEventListener("click", function (e) { if (e.target.closest("a")) return; e.stopPropagation(); open(i); });
        s.addEventListener("keydown", function (e) { if (e.target === s && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); open(i); } });
        mine.push(s);
        return s;
      }
      node.toggle = function (want) {
        on = want === undefined ? !on : !!want;
        if (on && !mine.length) kind.mark(scope, d, make);
        if (!on) { mine.forEach(unwrapOne); mine = []; }
        b.setAttribute("aria-pressed", String(on));
      };
      b.addEventListener("click", function () { node.toggle(); });
      node.replaceChildren(b);
      node.toggle(node.hasAttribute("on"));
    }).catch(function (e) { complain(node, e); });
  }, function (node) { if (node.toggle) node.toggle(false); });
