  /* Shared by the reader (liber.js) and the component package (liber-components.js). Nothing here may use
     either one's own variables: everything comes in as an argument. */

  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ---------- wrapping text without changing it ---------- */
  function textNodes(p) {
    var out = [], w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), n, pos = 0;
    while ((n = w.nextNode())) { out.push({ node: n, start: pos, end: pos + n.data.length }); pos += n.data.length; }
    return out;
  }
  /* Wrap text offsets [start, end) of block p, one wrapper per text node piece. */
  function wrap(p, start, end, make) {
    var nodes = textNodes(p), made = [];
    for (var i = nodes.length - 1; i >= 0; i--) {
      var t = nodes[i], s = Math.max(start, t.start), e = Math.min(end, t.end);
      if (s >= e) continue;
      var n = t.node;
      if (e < t.end) n.splitText(e - t.start);
      if (s > t.start) n = n.splitText(s - t.start);
      var w = make();
      n.parentNode.insertBefore(w, n);
      w.appendChild(n);
      made.unshift(w);
    }
    return made;
  }
  function unwrapOne(w) {
    var parent = w.parentNode;
    if (!parent) return;
    while (w.firstChild) parent.insertBefore(w.firstChild, w);
    parent.removeChild(w);
    parent.normalize();
  }
  function unwrapIn(scope, selector) { scope.querySelectorAll(selector).forEach(unwrapOne); }
  function norm(s) { return s.replace(/\u2060/g, "").replace(/\s+/g, " "); }
  /* Where a quote sits in a block, as offsets into its real text. Quotes are matched without
     word-joiners and with runs of spaces as one, so the offsets are mapped back: otherwise a
     highlight lands early by one character per word-joiner before it. [start, end) or null. */
  function findQuote(p, q) {
    var raw = p.textContent, ns = "", map = [], sp = false;
    for (var i = 0; i < raw.length; i++) {
      var c = raw[i];
      if (c === "\u2060") continue;
      if (/\s/.test(c)) { if (sp) continue; sp = true; c = " "; } else sp = false;
      map.push(i); ns += c;
    }
    var qn = norm(q || ""), at = qn ? ns.indexOf(qn) : -1;
    if (at >= 0) return [map[at], map[at + qn.length - 1] + 1];
    at = q ? raw.indexOf(q) : -1;
    return at >= 0 ? [at, at + q.length] : null;
  }
  function trimQuote(text) {
    text = norm(text).trim();
    if (text.length <= 320) return text;
    var cut = text.slice(0, 320), stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    return stop > 120 ? cut.slice(0, stop + 1) + " …" : cut.replace(/\s+\S*$/, "") + " …";
  }
