(function () {
  /* The Bookmarks page: lists the reader's bookmarks for this book (the same list the reader keeps
     under "liber:<book folder>bookmarks"). Plain text only, built with textContent. */
  var box = document.querySelector("[data-bookmarks]");
  if (!box) return;
  var key = "liber:" + location.pathname.replace(/[^\/]*$/, "") + "bookmarks";
  var empty = box.innerHTML;
  function list() { try { var v = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function safe(s) { return typeof s === "string" && /^[\w.-]+\.html$/.test(s); }
  function render() {
    var all = list().filter(function (b) { return b && safe(b.file) && typeof b.at === "string"; });
    if (!all.length) { box.innerHTML = empty; return; }
    all.sort(function (a, b) { return a.file < b.file ? -1 : a.file > b.file ? 1 : a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
    var ul = document.createElement("ul");
    all.forEach(function (b) {
      var li = document.createElement("li"), a = document.createElement("a"), s = document.createElement("strong");
      a.href = b.file + "#" + encodeURIComponent(b.at);
      s.textContent = String(b.label || b.file);
      a.appendChild(s);
      if (b.text) a.appendChild(document.createTextNode(": " + String(b.text)));
      li.appendChild(a);
      if (b.t) {
        var d = document.createElement("small");
        d.textContent = " (" + new Date(b.t).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) + ")";
        li.appendChild(d);
      }
      ul.appendChild(li);
    });
    box.textContent = "";
    box.appendChild(ul);
    window.dispatchEvent(new Event("resize"));
  }
  render();
  /* Bookmarks can arrive from the account a moment later, or change in another tab. */
  window.addEventListener("storage", function (e) { if (e.key === key) render(); });
  window.addEventListener("focus", render);
  setTimeout(render, 2500);
})();
