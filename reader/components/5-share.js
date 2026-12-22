
  /* ---------- <liber-share for="#story" title="The story" author="A. Writer"> ---------- */
  /* Select a few words and a "Share quote" button appears beside them; the element's own button shares the
     paragraph on screen. The link opens the page at those words. */
  define("liber-share", function (node) {
    var scope = textOf(node), pill = null, timer = 0;
    var title = node.getAttribute("title") || document.title, author = node.getAttribute("author") || "";
    node.removeAttribute("title");   /* or it shows as a tooltip */
    var b = el("button", "lc-btn", esc(node.getAttribute("label") || "Share"));
    b.type = "button";
    node.replaceChildren(b);

    function linkTo(p, quote) {
      var named = p && (p.id ? p : p.closest("[id]"));
      if (named && !scope.contains(named)) named = null;
      var frag = textFragment(quote);
      return location.href.split("#")[0] + (named || frag ? "#" + (named ? encodeURIComponent(named.id) : "") + frag : "");
    }
    function open(p, quote) {
      var shown = trimQuote(quote || p.textContent), credit = (author ? author + ", " : "") + title;
      /* A paragraph with no ID of its own is found by its first words instead. */
      var url = linkTo(p, quote || (p.id ? "" : norm(p.textContent).trim().split(" ").slice(0, 8).join(" ")));
      var text = "“" + shown + "” — " + credit, subject = "Excerpt from " + title, native = !!navigator.share;
      var s = sheet('<p class="lc-kicker">Share this ' + (quote ? "quote" : "paragraph") + "</p>" +
        '<figure class="lc-card"><blockquote>' + esc(shown) + "</blockquote><figcaption>" + esc(credit) + "</figcaption></figure>" +
        '<div class="lc-actions">' + (native ? '<button type="button" class="lx-primary" data-do="share">Share…</button>' : shareLinks(subject, text, url, true)) +
        '<button type="button" data-do="copy">Copy link</button><button type="button" data-do="picture">' + (native ? "Share" : "Save") + " picture</button></div>" +
        '<input class="lc-url" readonly value="' + esc(url) + '" aria-label="Link to these words">', "Share");
      var input = s.querySelector(".lc-url");
      function copy() { copyText(url, input, toast); }
      s.querySelector('[data-do="copy"]').addEventListener("click", copy);
      s.querySelector('[data-do="picture"]').addEventListener("click", function () {
        sendPicture(quoteCard(shown, credit, "", node.getAttribute("footer") || location.hostname), "quote.png", subject, url, toast);
      });
      if (native) s.querySelector('[data-do="share"]').addEventListener("click", function () { systemShare({ title: subject, text: text, url: url }, copy); });
    }
    b.addEventListener("click", function () {
      var all = passages(scope), on = all.filter(function (p) { var r = p.getBoundingClientRect(); return p.matches("p, li, blockquote") && r.top >= 0 && r.top < innerHeight; })[0];
      if (on || all.length) open(on || all[0], "");
    });

    function drop() { if (pill) { pill.remove(); pill = null; } }
    function picked() {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var sel = getSelection(), quote = sel.rangeCount && !sel.isCollapsed ? norm(String(sel)).trim() : "";
        var at = quote && sel.getRangeAt(0).startContainer, p = at && (at.nodeType === 1 ? at : at.parentElement);
        drop();
        if (quote.length < 3 || !scope.contains(p) || !scope.contains(sel.getRangeAt(0).endContainer) || inTools(p)) return;
        var r = sel.getRangeAt(0).getBoundingClientRect();
        pill = el("button", "lc-btn lc-pill", "Share quote");
        pill.type = "button";
        pill.style.left = Math.max(8, Math.min(innerWidth - 130, r.left + r.width / 2 - 60)) + scrollX + "px";
        pill.style.top = r.bottom + scrollY + 10 + "px";
        pill.addEventListener("pointerdown", function (e) { e.preventDefault(); });   /* keep the words selected */
        pill.addEventListener("click", function () { drop(); open(p.closest("p, li, blockquote, h1, h2, h3, h4") || p, quote); });
        document.body.appendChild(pill);
      }, 250);
    }
    document.addEventListener("selectionchange", picked);
    node._stop = function () { document.removeEventListener("selectionchange", picked); clearTimeout(timer); drop(); };
  }, function (node) { node._stop(); });
})();
