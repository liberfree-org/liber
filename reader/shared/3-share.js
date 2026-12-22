
  /* ---------- sharing a passage ---------- */
  /* Browsers scroll to the quoted words and highlight them. */
  function textFragment(quote) { return quote ? ":~:text=" + encodeURIComponent(quote).replace(/-/g, "%2D") : ""; }
  /* Direct buttons, for browsers without a system share sheet. */
  function shareLinks(subject, text, url, withX) {
    return '<a class="lx-primary" target="_blank" rel="noopener" href="mailto:?subject=' + encodeURIComponent(subject) +
        "&body=" + encodeURIComponent(text + "\n\n" + url) + '">Email</a>' +
      '<a target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(text + " " + url) + '">WhatsApp</a>' +
      (withX ? '<a target="_blank" rel="noopener" href="https://x.com/intent/post?text=' + encodeURIComponent(text.length > 200 ? text.slice(0, 197) + "…”" : text) +
        "&url=" + encodeURIComponent(url) + '">X</a>' : "");
  }
  /* The system share sheet; fallback runs if it fails, not if the reader closes it. */
  function systemShare(what, fallback) {
    navigator.share(what).catch(function (e) { if (!e || e.name !== "AbortError") fallback(); });
  }
  /* input: a text box holding the same link, for browsers that won't touch the clipboard. say(message) tells the reader. */
  function copyText(text, input, say) {
    var done = function () { say("Link copied. Paste it anywhere."); };
    var fallback = function () { input.focus(); input.select(); try { document.execCommand("copy"); done(); } catch (e) { say("Select the link and copy it"); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }
  /* A quote as a picture, 1080 by 1350. */
  function quoteCard(quote, credit, place, foot) {
    var W = 1080, H = 1350, c = document.createElement("canvas"), x = c.getContext("2d");
    c.width = W; c.height = H;
    x.fillStyle = "#fbf8f2"; x.fillRect(0, 0, W, H);
    x.strokeStyle = "#e2d9cb"; x.lineWidth = 4; x.strokeRect(48, 48, W - 96, H - 96);
    x.fillStyle = "#7a2e2a"; x.font = "200px Georgia, serif"; x.fillText("“", 96, 300);
    var serif = '"Iowan Old Style", Palatino, Georgia, serif', fs = 64, lines;
    function wrapLines(size) {
      x.font = size + "px " + serif;
      var words = quote.split(" "), out = [], line = "";
      words.forEach(function (w) {
        var t = line ? line + " " + w : w;
        if (x.measureText(t).width > W - 240 && line) { out.push(line); line = w; } else line = t;
      });
      if (line) out.push(line);
      return out;
    }
    do { lines = wrapLines(fs); fs -= 4; } while (lines.length * fs * 1.45 > H - 640 && fs > 28);
    fs += 4;
    x.fillStyle = "#1f1b16"; x.font = fs + "px " + serif;
    var y = 360;
    lines.forEach(function (l) { x.fillText(l, 120, y); y += fs * 1.45; });
    x.fillStyle = "#6b6257"; x.font = "italic 40px " + serif;
    x.fillText(credit, 120, H - 230);
    x.font = "34px " + serif; x.fillText(place, 120, H - 180);
    x.fillStyle = "#7a2e2a"; x.font = "30px system-ui, sans-serif";
    x.fillText(foot, 120, H - 110);
    return c;
  }
  function sendPicture(canvas, name, title, text, say) {
    canvas.toBlob(function (blob) {
      var f = new File([blob], name, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        systemShare({ files: [f], title: title, text: text }, function () { say("Sharing pictures isn’t allowed here"); });
      } else {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        say("Picture saved");
      }
    }, "image/png");
  }
