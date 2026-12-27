(function () {
  /* The Bookmarks and My Notes pages: list the reader's own bookmarks and notes for this book (the lists
     the reader keeps under "liber:<book folder>bookmarks" and "...mynotes"). Plain text only (textContent),
     links only to this book's own pages. */
  var dir = "liber:" + location.pathname.replace(/[^\/]*$/, "");
  function load(k) { try { var v = JSON.parse(localStorage.getItem(dir + k) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function pageOf(x) {
    if (typeof x.file === "string" && /^[\w.-]+\.html$/.test(x.file)) return x.file;
    var m = /^c(\d+)-/.exec(x.at || "");   /* notes carry only the paragraph ID: c012-p0003 is in ch-012.html */
    return m ? "ch-" + ("00" + (+m[1])).slice(-3) + ".html" : null;
  }
  function when(t) { return t ? " (" + new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) + ")" : ""; }
  function el(tag, text) { var e = document.createElement(tag); if (text) e.textContent = text; return e; }
  function draw(box, key, item) {
    var empty = box.innerHTML;
    function render() {
      var all = load(key).filter(function (x) { return x && typeof x.at === "string" && pageOf(x); });
      if (!all.length) { box.innerHTML = empty; return; }
      all.sort(function (a, b) { var fa = pageOf(a), fb = pageOf(b); return fa < fb ? -1 : fa > fb ? 1 : a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
      var ul = el("ul");
      all.forEach(function (x) { ul.appendChild(item(x, pageOf(x) + "#" + encodeURIComponent(x.at))); });
      box.textContent = ""; box.appendChild(ul);
      window.dispatchEvent(new Event("resize"));
    }
    render();
    /* The account can bring them in a moment later, or another tab can change them. */
    window.addEventListener("storage", function (e) { if (e.key === dir + key) render(); });
    window.addEventListener("focus", render);
    setTimeout(render, 2500);
  }
  var bm = document.querySelector("[data-bookmarks]");
  if (bm) draw(bm, "bookmarks", function (b, href) {
    var li = el("li"), a = el("a");
    a.href = href; a.appendChild(el("strong", String(b.label || b.file || "")));
    if (b.text) a.appendChild(document.createTextNode(": " + String(b.text)));
    li.appendChild(a); li.appendChild(el("small", when(b.t)));
    return li;
  });
  var mn = document.querySelector("[data-mynotes]");
  if (mn) draw(mn, "mynotes", function (n, href) {
    var li = el("li"), a = el("a", "“" + String(n.quote || "…") + "”");
    a.href = href; li.appendChild(a);
    if (n.text) { var p = el("p", String(n.text)); p.style.margin = "0.2rem 0 0.8rem"; li.appendChild(p); }
    li.appendChild(el("small", when(n.t)));
    return li;
  });
})();
