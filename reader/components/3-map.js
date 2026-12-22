
  /* ---------- <liber-map src="places.json" at="p12" follow> ---------- */
  /* The story map. at: show the story up to this paragraph. follow: move with the reader down the page.
     With neither, every place shows. The map code and MapLibre load only when the map is near the screen. */
  var mapScript = null;
  function loadMap() {
    if (!mapScript) mapScript = window.LiberMap ? Promise.resolve(window.LiberMap) : new Promise(function (ok, fail) {
      var s = document.createElement("script");
      s.src = HERE + "map/liber-map.js";
      s.onload = function () { ok(window.LiberMap); };
      s.onerror = function () { mapScript = null; fail(new Error("the map code did not load")); };
      document.head.appendChild(s);
    });
    return mapScript;
  }
  define("liber-map", function (node) {
    var box = el("div", "lc-map-box"), near = new IntersectionObserver(function (seen) {
      if (!seen.some(function (x) { return x.isIntersecting; })) return;
      near.disconnect();
      begin();
    }, { rootMargin: "400px" });
    node.replaceChildren(box);
    near.observe(node);
    node._stop = function () { near.disconnect(); };
    function begin() {
      Promise.all([loadMap(), getJson(node.getAttribute("src"))]).then(function (r) {
        if (!node.isConnected) return;
        var follow = node.hasAttribute("follow"), at = node.getAttribute("at"), last;
        var map = r[0].create(box, { data: r[1], compact: true, all: true });
        var size = new ResizeObserver(function () { map.resize(); });
        size.observe(box);
        /* The last place the story reaches above the middle of the screen is where the reader is. */
        function here() {
          var id = null;
          r[1].items.forEach(function (it) {
            var p = document.getElementById(it.at);
            if (p && p.getClientRects().length && p.getBoundingClientRect().top < innerHeight / 2) id = it.at;
          });
          return id;
        }
        function move(animate) {
          var id = here() || at || r[1].items[0].at;
          if (id === last) return;
          last = id;
          map.update(id, [], animate);
        }
        var timer = 0;
        function soon() { clearTimeout(timer); timer = setTimeout(function () { move(true); }, 150); }
        if (follow) { addEventListener("scroll", soon, { passive: true }); move(false); }
        else map.update(at || null, [], false);
        node.showAt = function (id) { return map.update(id, [], true); };
        node.fly = map.fly;
        node._stop = function () { clearTimeout(timer); removeEventListener("scroll", soon); size.disconnect(); map.destroy(); };
      }).catch(function (e) { complain(node, e); box.textContent = "The map could not load."; });
    }
  }, function (node) { node._stop(); });
