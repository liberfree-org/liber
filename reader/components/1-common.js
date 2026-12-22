/* Liber components VERSION: a story map, read to me, layers and share, for any web page.
     <script src="https://liberfree.org/components/1/liber-components.js"></script>
     <liber-listen></liber-listen>  <liber-layer src="notes.json"></liber-layer>
     <liber-map src="places.json"></liber-map>  <liber-share></liber-share>
   How to use them: https://liberfree.org/components/   The same code runs the Liber reader.
   Built from reader/shared and reader/components by tools/reader/build.mjs.
   MIT licence, The Liber contributors. */
(function () {
  "use strict";
  if (!window.customElements || customElements.get("liber-map")) return;
  var HERE = document.currentScript ? document.currentScript.src.replace(/[^\/]*$/, "") : "";
  (function () {
    var st = document.createElement("style");
    st.textContent = STYLES("map") + STYLES("components");
    document.head.insertBefore(st, document.head.firstChild);   /* first, so the page's own styles win */
  })();

  /* ---------- what the four components share ---------- */
  /* The text a component works on: for="css selector", or the article or main part it sits in, or the page. */
  function textOf(node) {
    var sel = node.getAttribute("for");
    return (sel && document.querySelector(sel)) || node.closest("article, main") || document.querySelector("article, main") || document.body;
  }
  function inTools(x) { return !!x.closest("liber-map, liber-listen, liber-layer, liber-share, .lc-sheet"); }
  /* The paragraphs and headings to read or share, top to bottom, without a component's own words. */
  function passages(scope) {
    return [].filter.call(scope.querySelectorAll("h1, h2, h3, h4, p, li, blockquote"), function (b) {
      return !inTools(b) && !b.querySelector("p, li, blockquote") && b.getClientRects().length && norm(b.textContent).trim();
    });
  }
  function getJson(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(url + " answered " + r.status); return r.json(); });
  }
  function complain(node, e) { console.error("<" + node.localName + ">", e); }
  function toast(msg) {
    var t = el("div", "lc-toast", esc(msg));
    t.setAttribute("role", "status");
    (document.querySelector("dialog.lc-sheet[open]") || document.body).appendChild(t);
    setTimeout(function () { t.remove(); }, 2200);
  }
  /* A panel at the foot of the screen. The browser's own dialog keeps the focus inside and closes on Escape. */
  function sheet(html, name) {
    var d = el("dialog", "lc-sheet", '<button class="lc-close" aria-label="Close">×</button>' + html);
    d.setAttribute("aria-label", name);
    d.addEventListener("click", function (e) { if (e.target === d || e.target.closest(".lc-close")) d.close(); });
    d.addEventListener("close", function () { d.remove(); });
    document.body.appendChild(d);
    d.showModal();
    return d;
  }
  /* Elements start once the page has been read, so a tag may come before the text it is about. */
  function define(name, start, stop) {
    class LiberElement extends HTMLElement {
      connectedCallback() {
        if (this._started) return;
        var self = this, go = function () { if (self.isConnected && !self._started) { self._started = true; start(self); } };
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go, { once: true }); else go();
      }
      disconnectedCallback() {
        var self = this;
        setTimeout(function () { if (!self.isConnected && self._started) { self._started = false; if (stop) stop(self); } }, 0);
      }
    }
    customElements.define(name, LiberElement);
  }
