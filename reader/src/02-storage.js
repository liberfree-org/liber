  /* ---------- storage (never fatal: private modes and sandboxes may refuse) ---------- */
  var bookKey = "liber:" + location.pathname.replace(/[^\/]*$/, "");
  function load(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var file = location.pathname.split("/").pop() || "index.html";
  /* Short links: book/#c034-p0004 opens chapter 34 at that paragraph. */
  var short = /^#c(\d{3})-[a-z]/.exec(location.hash);
  if (file === "index.html" && short) {
    try { sessionStorage.setItem("liber:arrived", "1"); } catch (e) {}
    location.replace("ch-" + short[1] + ".html" + location.search + location.hash);
    return;
  }
  /* In a hosted preview frame, remember the outer page's address so shared links point there. */
  var inFrame = window.top !== window;
  if (inFrame && /^https:\/\/claude\.ai\//.test(document.referrer)) { try { sessionStorage.setItem("liber:top", document.referrer.split("#")[0]); } catch (e) {} }
  var chMatch = /^ch-(\d+)\.html$/.exec(file);
  var chapterNo = chMatch ? parseInt(chMatch[1], 10) : 0;
  var isChapter = chapterNo > 0;
  /* Files every chapter needs are asked for at once, before the first layout, instead of one after another.
     Each is used once; a later call (or a retry after a failure) fetches again. */
  var early = {};
  function askAhead(url) { early[url] = fetch(url); early[url].catch(function () {}); }
  function ask(url) { var job = early[url]; delete early[url]; return job || fetch(url); }
  if (isChapter) {
    askAhead("book.json");
    if (section.querySelector("section.day[id^='d']")) askAhead("journey/route.json");
  }
  var params = new URLSearchParams(location.search);
  /* A shared link is just chapter.html#paragraph-id, so it works in any browser, even
     without this script. A quote adds a text fragment (#id:~:text=...), which browsers
     highlight natively; the old ?q= form still works. */
  function readQuote() {
    if (params.get("q")) return params.get("q");
    try {
      var nav = performance.getEntriesByType("navigation")[0], u = (nav && nav.name) || location.href;
      var m = /:~:text=([^&]+)/.exec(u);
      return m ? decodeURIComponent(m[1]).replace(/^[^,]*-,|,-.*$/g, "") : null;
    } catch (e) { return null; }
  }
  var sharedQuote = readQuote();
  var cameFromOutside = !document.referrer || document.referrer.indexOf(location.origin) !== 0;
  try { if (sessionStorage.getItem("liber:arrived")) { cameFromOutside = true; sessionStorage.removeItem("liber:arrived"); } } catch (e) {}
  var arrivedShared = params.has("s") || !!sharedQuote || (/^#c\d{3}-[pl]\d+/.test(location.hash) && cameFromOutside);
  /* Tell the page hosting the book that someone opened a shared line. A DOM event only: the book sends nothing
     itself, and a host may count it (Bookstream does, anonymously, for the adoption KPI "paragraph-link opens"). */
  if (arrivedShared && isChapter) setTimeout(function () {
    try { document.dispatchEvent(new CustomEvent("liber:shared-open", { detail: { kind: sharedQuote ? "quote" : "paragraph" } })); } catch (e) {}
  }, 0);

