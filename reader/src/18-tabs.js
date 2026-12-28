  /* ---------- tabs: one tab per layer ----------
     On by default in every book. ⚙ › Tabs (or ?tabs=0 / ?tabs=1) turns them off or on for this book only, and the
     choice is remembered per book. Text is the clean page;
     a second edition (a translation layer) swaps in at the same place, still in pages; every other tab is a
     panel over the page that shows only what belongs to this chapter, with what is on this page first. */
  var tabsWanted = false;
  (function () {
    var q = /[?&]tabs=([01])/.exec(location.search);
    if (q) save(bookKey + "tabs", q[1] === "1");
    tabsWanted = load(bookKey + "tabs", true) !== false;
  })();
  var tabsBar = null, tabPanel = null, tabNow = "text", tabText = "text", tabMap = null, tabList = [];
  var TAB_ICON = {
    text: '<path d="M5 4h14M5 9h14M5 14h14M5 19h9"/>',
    /* Text with a choice (whose journal, which language): the lines with a chevron that says "pick one". */
    textpick: '<path d="M4 5h16M4 10h16M4 15h9"/><path d="M15 16l3 3 3-3"/>',
    /* Text with nothing to choose: an open book, not a menu icon. */
    textonly: '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13"/>',
    text2: '<path d="M4 5h9M8.5 3v2M6 5c0 4 3 7 6 8M11 5c-1 4-4 7-7 8M13 20l4-9 4 9M14.5 17h5"/>',
    map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14 M15 6v14"/>',
    pictures: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-5 4 4 3-3 4 4"/>',
    notes: '<path d="M5 3h10l4 4v14H5z M15 3v4h4 M8 11h8 M8 15h8"/>',
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><circle cx="17" cy="9" r="2.3"/><path d="M16 14c3 0 5 2 5 5"/>',
    wiki: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18"/>',
    glossary: '<path d="M6 3h12v18H6a2 2 0 01-2-2V5a2 2 0 012-2z M4 17a2 2 0 012-2h12 M9 12l2.5-6 2.5 6 M9.8 10h3.4"/>',
    timeline: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    money: '<path d="M15 6.5c-.8-1-2-1.5-3.3-1.5C9.6 5 8.5 6.3 8.5 8c0 4 0 6-2 9.5h9.5 M6.5 12h7"/>',
    mynotes: '<path d="M4 20h4L19 9l-4-4L4 16z M13.5 6.5l4 4"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17 M8 3v4 M16 3v4 M7.5 14h2 M11 14h2 M14.5 14h2 M7.5 17h2 M11 17h2"/>'
  };
  function tabIcon(k) {
    return '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + TAB_ICON[k] + "</svg>";
  }
  function inChapter(at) { var p = at && document.getElementById(at); return p && section.contains(p) ? p : null; }
  /* The tabs this book can show, in a fixed order: Text, the other edition, Map, Pictures, Notes, then the rest. */
  function tabsFor() {
    var ls = (manifest && manifest.layers || []).filter(usable), out = [{ id: "text", key: "text", label: "Text", textLike: true }];
    if (journey) {
      /* One Text tab; its menu picks whose entries to read (all journals, Lewis, Clark…), instead of one tab per keeper. */
      if (hereKeepers().length > 1) { out[0].whoMenu = true; out[0].menu = true; }
      out.push({ id: "map", key: "map", label: "Map" });
      if (layerData.plates && layerData.plates.items.length) out.push({ id: "pictures", key: "pictures", label: "Pictures" });
      out.push({ id: "calendar", key: "calendar", label: "Calendar" });
      return out;
    }
    function first(test) { return ls.filter(test)[0]; }
    var tr = first(function (l) { return kindOf(l.id) === "translation"; });
    var eds = ls.filter(function (l) { return kindOf(l.id) === "translation"; });
    if (eds.length > 1) {
      var edOn = editionOn(eds);
      out.push({ id: "text2", key: "text2", layer: (edOn || eds[0]).id, label: edOn ? edOn.badge || edOn.title : "Language", textLike: true, menu: true });
    } else if (tr) out.push({ id: "text2", key: "text2", layer: tr.id, label: tr.badge || tr.title || "Text 2", textLike: true });
    if (layerInfo("places")) out.push({ id: "map", key: "map", label: "Map" });
    if (layerInfo("plates")) out.push({ id: "pictures", key: "pictures", label: "Pictures" });
    /* A journey book's chapters before the first day (Lewis and Clark's opening essays) keep the Calendar, in the same place. */
    if (journeyCal) out.push({ id: "calendar", key: "calendar", label: "Calendar" });
    var notes = ls.filter(function (l) { return kindOf(l.id) === "notes"; });
    if (notes.length) out.push({ id: "notes", key: "notes", label: "Notes", layers: notes.map(function (l) { return l.id; }) });
    if (layerInfo("people")) out.push({ id: "people", key: "people", label: "People" });
    /* Every wiki-kind layer (Wikipedia links, a glossary) feeds one Glossary tab, shown only while one of them is on. */
    var wks = ls.filter(function (l) { return kindOf(l.id) === "wiki"; }).map(function (l) { return l.id; });
    if (wks.length) out.push({ id: "wiki", key: "glossary", layer: wks[0], layers: wks, label: "Glossary", onlyWhenOn: true });
    if (layerInfo("timeline")) out.push({ id: "timeline", key: "timeline", label: layerInfo("timeline").clock ? "Days" : "Timeline" });
    if (layerInfo("money")) out.push({ id: "money", key: "money", label: "Money" });
    if (myNotes().length && !hides("notes")) out.push({ id: "mynotes", key: "mynotes", label: "My notes" });
    return out;
  }
  function tabsStyle() {
    var st = document.createElement("style");
    st.textContent = STYLES("tabs");
    document.head.appendChild(st);
  }
  function startTabs() {
    if ((!tabsWanted && !facingBook()) || !isChapter || !manifest || tabsBar) return;
    loadJourney().then(function () {
      if (held) {   /* swap the held room for the real thing in one step, so nothing re-flows in between */
        var was = keepBlock(), two = held.facing;
        dropShape();
        if (two && facingWanted() && facingTabs().length) root.classList.add("lx-facing"), root.classList.toggle("lx-facing-left", facingSide === "left"), facingStyle(), holdFacing = true;
        if (tabsWanted) buildTabs(was);
        holdFacing = false;
        facingCheck(was);
        if (!facing) { root.classList.remove("lx-facing", "lx-facing-left"); layoutAt(was); }
      } else {
        if (tabsWanted) buildTabs();
        facingCheck();
      }
      saveShape();
      /* A link can open a layer: ch-012.html?tab=pictures#d1804-08-30 (the journey map's tab bar uses this). */
      var want = params.get("tab");
      if (want && want !== tabNow && tabList.some(function (t) { return t.id === want; })) openTab(want);
    });
  }
  /* A tab tied to a layer the reader can switch off (the Glossary) hides while that layer is off. */
  function syncLayerTabs() {
    if (!tabsBar) return;
    tabList.forEach(function (t) {
      var mine = t.id === "mynotes";
      if (!t.onlyWhenOn && !mine) return;
      var b = tabsBar.querySelector('[data-tab="' + t.id + '"]'), on = mine ? !hides("notes") : (t.layers || [t.layer]).some(isOn);
      if (b) b.style.display = on ? "" : "none";
      if (!on && tabNow === t.id) openTab(tabText);
    });
  }
  function buildTabs(at) {
    if (tabsBar) return;
    tabList = tabsFor();
    if (tabList.length < 2) return;
    /* The bar takes room from the page, so the text reflows: keep the reader's place (a shared link's paragraph first). */
    var hashEl = hashIds()[0] && document.getElementById(hashIds()[0]);
    var keep = at || (hashEl && onThisPage(hashEl) ? hashEl : currentBlock());
    tabsStyle();
    root.classList.add("lx-tabs-on");
    tabsBar = el("nav", "lx-ui lx-tabs");
    tabsBar.setAttribute("role", "tablist"); tabsBar.setAttribute("aria-label", "Layers");
    if (!section.id) section.id = "lx-text";
    tabList.forEach(function (t) {
      var b = el("button", "", tabIcon(t.key) + "<span>" + esc(t.label) + (t.menu ? '<span class="lx-caret" aria-hidden="true">▾</span>' : "") + "</span>");
      b.type = "button"; b.setAttribute("role", "tab"); b.dataset.tab = t.id; b.id = "lx-tab-" + t.id;
      if (t.menu) { langStyle(); b.setAttribute("aria-haspopup", "menu"); b.setAttribute("aria-expanded", "false"); }
      b.setAttribute("aria-controls", t.textLike ? section.id : "lx-tabpanel");
      b.addEventListener("click", function () { if (!b.classList.contains("lx-tab-fixed")) openTab(t.id, true); });
      tabsBar.appendChild(b);
    });
    /* The tabs pattern: one tab in the Tab order (the selected one); Left/Right, Home/End move between tabs,
       Enter or Space opens the one with focus. */
    tabsBar.addEventListener("keydown", function (e) {
      var bs = [].slice.call(tabsBar.querySelectorAll("[role=tab]:not(.lx-empty)")), i = bs.indexOf(document.activeElement), to = -1;
      if (i < 0) return;
      if (e.key === "ArrowRight") to = (i + 1) % bs.length;
      else if (e.key === "ArrowLeft") to = (i - 1 + bs.length) % bs.length;
      else if (e.key === "Home") to = 0;
      else if (e.key === "End") to = bs.length - 1;
      else { if (e.key === " " || e.key === "Enter") e.stopPropagation(); return; }   /* the button opens its tab; the page does not turn */
      e.preventDefault(); e.stopPropagation();
      bs.forEach(function (b, k) { b.tabIndex = k === to ? 0 : -1; });
      bs[to].focus();
      if (bs[to].scrollIntoView) bs[to].scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    tabsBar.addEventListener("scroll", tabFade, { passive: true });
    document.body.appendChild(tabsBar);
    layoutAt(keep);
    placeDock();
    var tr = tabList.filter(function (t) { return t.id === "text2"; })[0];
    tabNow = tabText = tr && (tr.menu ? editionOn() : isOn(tr.layer)) ? "text2" : "text";
    var who = journey && load(bookKey + "who", "");
    if (who && hereKeepers().indexOf(who) >= 0) { setWho(who); relabelWho(who); }
    syncLayerTabs();
    markTabs();
    textTabLook();
    relayout();
    tabEmpties();
  }
  /* The Text tab shows whether it offers a choice: lines with a chevron (and ▾) when it opens a menu
     (whose journal, which language), an open book when there is only the one text. Alone on its bar
     (facing pages put Pictures and Map on the other page) and with no choice, it is a quiet label, not a button. */
  function textTabLook() {
    if (!tabsBar) return;
    var t = tabList.filter(function (x) { return x.id === "text"; })[0], b = tabsBar.querySelector('[data-tab="text"]');
    if (!t || !b) return;
    var pick = !!t.menu || tabList.some(function (x) { return x.id === "text2"; });
    var others = tabList.filter(function (x) { return x.id !== "text" && !(facing && FACING_MEDIA[x.id]); }).length;
    var svg = b.querySelector("svg"), fresh = document.createElement("span");
    fresh.innerHTML = tabIcon(pick ? "textpick" : "textonly");
    if (svg) svg.replaceWith(fresh.firstChild);
    var fixed = !pick && !others;
    b.classList.toggle("lx-tab-fixed", fixed);
    if (fixed) { b.setAttribute("aria-disabled", "true"); b.title = "Only one text here"; }
    else { b.removeAttribute("aria-disabled"); b.title = pick ? "Choose what to read" : ""; }
  }
  function markTabs() {
    if (!tabsBar) return;
    var focusIn = tabsBar.contains(document.activeElement);
    tabsBar.querySelectorAll("[data-tab]").forEach(function (b) {
      var on = b.dataset.tab === tabNow;
      b.setAttribute("aria-selected", String(on));
      if (!focusIn || on) b.tabIndex = on ? 0 : -1;
      if (on && b.scrollIntoView && tabsBar.scrollWidth > tabsBar.clientWidth) b.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    tabFade();
  }
  /* Fade the edge of the bar that has more tabs past it. */
  function tabFade() {
    if (!tabsBar) return;
    var x = Math.abs(tabsBar.scrollLeft), more = tabsBar.scrollWidth - tabsBar.clientWidth;
    tabsBar.classList.toggle("lx-more-l", more > 2 && x > 2);
    tabsBar.classList.toggle("lx-more-r", more > 2 && x < more - 2);
  }
  /* Every layer tab is in one of three states, the same in every book:
       regular – the layer has something here (what the tab shows when opened);
       bright  – that something changed from the previous page (a new picture, a new stop on the map, new notes or names);
       empty   – nothing here: the icon is not drawn, but its slot stays, so the tabs never move from page to page.
     Text, a second edition and the Calendar are always regular. */
  var tabHas = {}, tabSigNow = { key: null, sigs: {} }, tabSigPrev = {};
  function tabEmpty(t, ds) {
    var d = ds[0];
    if (t.id === "text" || t.who) return false;
    if (!d) return false;
    if (t.id === "people") return !mentioned(d).length;
    if (t.id === "wiki") return !ds.some(function (x) { return x && mentioned(x).length; });
    if (t.id === "timeline") return !(d.items || []).some(function (it) { return it.ch === chapterNo; });
    if (t.id === "notes") return !ds.some(function (x) { return x && chapterItems(x).length; });
    return !chapterItems(d).length;
  }
  function tabEmpties() {
    if (!tabsBar || journey) return;
    tabList.forEach(function (t) {
      if ((t.textLike && t.id !== "text2") || t.id === "calendar") return;
      var ids = t.layers || [t.layer || (t.id === "map" ? "places" : t.id === "pictures" ? "plates" : t.id)];
      Promise.all(ids.map(getLayer)).then(function (ds) { tabHas[t.id] = !tabEmpty(t, ds); tabDots(); });
    });
  }
  /* What a tab has on this page, as a short key: the items anchored here, the camp on the map, the names
     mentioned. "" when the page has nothing of its own for it. */
  function tabSigs() {
    var sigs = {}, onPg = function (d) { return chapterItems(d).filter(function (x) { return x.now; }).map(function (x) { return x.i; }).join(","); };
    if (layerData.plates) sigs.pictures = onPg(layerData.plates);
    if (journey) { var day = journeyDay(nowDate()); sigs.map = day && day.place || ""; }
    else if (layerData.places) sigs.map = (layerData.places.items || []).map(function (it, i) { var p = inChapter(it.at); return p && it.kind !== "scene" && onThisPage(p) ? i : -1; })
      .filter(function (i) { return i >= 0; }).join(",");
    var pageText = null;
    function named(d) {
      if (pageText === null) pageText = norm([].slice.call(blocks()).filter(onThisPage).map(function (b) { return b.textContent; }).join(" "));
      return mentioned(d).filter(function (x) {
        return (x.it.names || [x.it.name]).some(function (n) { return n && new RegExp("\\b" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+") + "\\b").test(pageText); });
      }).map(function (x) { return x.i; }).join(",");
    }
    tabList.forEach(function (t) {
      if (t.id === "notes") sigs.notes = t.layers.map(function (id) { return layerData[id] ? onPg(layerData[id]) : ""; }).filter(Boolean).join("|");
      else if (t.id === "people" && layerData.people) sigs.people = named(layerData.people);
      else if (t.id === "wiki") sigs.wiki = t.layers.map(function (id) { return layerData[id] && isOn(id) ? named(layerData[id]) : ""; }).filter(Boolean).join("|");
      else if ((t.id === "money" || t.id === "timeline") && layerData[t.id]) sigs[t.id] = onPg(layerData[t.id]);
    });
    return sigs;
  }
  function tabDots() {
    if ((!tabsBar && !facing) || !ready) return;
    var key = scrollMode ? ((currentBlock() || {}).id || "") : String(page), sigs = tabSigs();
    if (tabSigNow.key !== key) { if (tabSigNow.key !== null) tabSigPrev = tabSigNow.sigs; tabSigNow = { key: key, sigs: sigs }; }
    else tabSigNow.sigs = sigs;
    function paint(b, id, selected) {
      /* On the facing page, Pictures and Map are never blank (it falls back to an earlier picture or the map). */
      var has = id === "text" || id === "text2" || id === "calendar" || !!journey || (facing && FACING_MEDIA[id]) || tabHas[id] === true;   /* hidden until its layer has loaded */
      var bright = has && !selected && !!sigs[id] && sigs[id] !== tabSigPrev[id];
      b.classList.toggle("lx-empty", !has && !selected);
      b.classList.toggle("lx-dot", bright);
      if (!has && !selected) { b.setAttribute("aria-hidden", "true"); b.tabIndex = -1; }
      else b.removeAttribute("aria-hidden");
      if (bright) b.setAttribute("aria-description", "New on this page"); else b.removeAttribute("aria-description");
    }
    if (tabsBar) tabsBar.querySelectorAll("[data-tab]").forEach(function (b) { paint(b, b.dataset.tab, b.dataset.tab === tabNow); });
    if (facing) facing.bar.querySelectorAll("[data-fp]").forEach(function (b) { paint(b, b.dataset.fp, b.dataset.fp === facing.now); });
    tabFade();   /* empty tabs leave the bar, so its width changes: refresh the edge fades */
  }
  function placePanel() {
    if (!tabPanel) return;
    var top = main.getBoundingClientRect().top, bottom = tabsBar.getBoundingClientRect().top;
    tabPanel.style.top = top + "px";
    tabPanel.style.height = Math.max(120, bottom - top) + "px";
  }
  function closePanel() {
    if (tabMap) { tabMap.destroy(); tabMap = null; }
    if (tabPanel) { tabPanel.remove(); tabPanel = null; }
  }
  function openTab(id, tapped) {
    if (facing && FACING_MEDIA[id]) { save(bookKey + "facing-pick", id); facingShow(id); return; }   /* pictures and map live on the facing page */
    var t = tabList.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    closeSheet();
    var tr = tabList.filter(function (x) { return x.id === "text2"; })[0];
    if (t.whoMenu) {   /* Text with a keeper menu: from another tab, back to the text; on the text, the menu */
      if (tapped && tabNow === id) { whoMenu(); return; }
      closeLangMenu(); closePanel(); tabNow = tabText = id; markTabs(); relayout(); tabDots(); return;
    }
    if (t.menu && tapped) { langMenu(); return; }
    if (t.menu) { closeLangMenu(); closePanel(); tabNow = tabText = id; markTabs(); relayout(); tabDots(); return; }
    closeLangMenu();
    if (t.textLike && tr && tr.menu) {   /* Text: back to the original edition */
      closePanel();
      tabNow = tabText = id; markTabs();
      (editionOn() ? chooseEdition("") : Promise.resolve()).then(function () { relabelLang(); relayout(); tabDots(); });
      return;
    }
    if (t.textLike) {
      closePanel();
      tabNow = tabText = id; markTabs();
      var want = id === "text2";
      var job = tr && isOn(tr.layer) !== want ? setLayer(tr.layer, want) : Promise.resolve();
      job.then(function () { if (journey) { save(bookKey + "who", t.who || ""); setWho(t.who || ""); } else relayout(); tabDots(); });
      return;
    }
    var anchor = currentBlock(), last = lastBlock();
    tabNow = id; markTabs(); tabDots();
    closePanel();
    tabPanel = el("div", "lx-ui lx-tabpanel", '<div class="lx-tp"></div>');
    tabPanel.setAttribute("role", "tabpanel"); tabPanel.id = "lx-tabpanel"; tabPanel.setAttribute("aria-labelledby", "lx-tab-" + id); tabPanel.tabIndex = -1;
    document.body.appendChild(tabPanel);
    placePanel();
    var box = tabPanel.querySelector(".lx-tp");
    var head = '<h2>' + esc(chapterLabel() || "This chapter") + "</h2>";
    var ids = t.layers || [t.layer || (id === "map" ? "places" : id === "pictures" ? "plates" : id)];
    (journey ? Promise.resolve([id === "pictures" ? layerData.plates : journey]) : id === "calendar" ? Promise.resolve([journeyCal]) : Promise.all(ids.map(getLayer))).then(function (ds) {
      if (!tabPanel || tabNow !== id) return;
      var d = ds[0];
      if (!d) { box.innerHTML = head + '<p class="lx-tp-empty">This layer could not load.</p>'; return; }
      var by = '<p class="lx-tp-sub">' + esc(t.label) + (d.ai ? ' · <span class="lx-ai">AI-written</span>' : "") + "</p>";
      TAB_PANELS[id](box, head + by, ds, { anchor: anchor, last: last, t: t });
    });
  }
  /* The Language tab: a short menu above it (Original and each edition), instead of one tab per language. */
  var langMenuBox = null, menuTab = "text2";
  function relabelLang() {
    var t = tabList.filter(function (x) { return x.menu && !x.whoMenu; })[0], b = t && tabsBar && tabsBar.querySelector('[data-tab="text2"]');
    if (!b) return;
    var on = editionOn();
    t.label = on ? on.badge || on.title : "Language"; if (on) t.layer = on.id;
    b.querySelector("span").firstChild.nodeValue = t.label;
  }
  function closeLangMenu(back) {
    if (!langMenuBox) return;
    langMenuBox.remove(); langMenuBox = null;
    document.removeEventListener("pointerdown", langOutside, true);
    var b = tabsBar && tabsBar.querySelector('[data-tab="' + menuTab + '"]');
    if (b) { b.setAttribute("aria-expanded", "false"); if (back) b.focus(); }
  }
  function langOutside(e) {
    if (langMenuBox && !langMenuBox.contains(e.target) && !(e.target.closest && e.target.closest('[data-tab="' + menuTab + '"]'))) closeLangMenu();
  }
  function langMenu() {
    if (langMenuBox) { closeLangMenu(true); return; }
    var eds = editions(true), on = editionOn(eds);
    var opts = [{ id: "", label: originalName() }].concat(eds.map(function (l) { return { id: l.id, label: l.badge || l.title, lang: l.lang }; }));
    var about = editionAbout(eds, on);
    tabMenu("text2", "Language", opts, on ? on.id : "", about ? '<div class="lx-lm-ai">' + about + "</div>" : "", function (id) {
      closePanel();
      tabNow = tabText = id ? "text2" : "text"; markTabs();
      chooseEdition(id).then(function () { relabelLang(); relayout(); tabDots(); });
    });
  }
  /* The Text tab of a journal: whose entries to read. */
  function relabelWho(k) {
    var b = tabsBar && tabsBar.querySelector('[data-tab="text"]');
    if (b) b.querySelector("span").firstChild.nodeValue = k ? k.charAt(0).toUpperCase() + k.slice(1) : "Text";
  }
  function chooseWho(k) { save(bookKey + "who", k); setWho(k); relabelWho(k); }
  function whoMenu() {
    if (langMenuBox) { closeLangMenu(true); return; }
    var opts = [{ id: "", label: "All journals" }].concat(hereKeepers().map(function (k) { return { id: k, label: k.charAt(0).toUpperCase() + k.slice(1) }; }));
    var on = load(bookKey + "who", "") || "";
    tabMenu("text", "Journal", opts, hereKeepers().indexOf(on) >= 0 ? on : "", "", function (k) { chooseWho(k); tabDots(); });
  }
  /* A short menu above a tab (one choice from a list), instead of one tab per choice. */
  function tabMenu(tab, heading, opts, curId, foot, pick) {
    langStyle();
    menuTab = tab;
    var b = tabsBar.querySelector('[data-tab="' + tab + '"]');
    langMenuBox = el("div", "lx-ui lx-langmenu", '<div class="lx-lm-h" id="lx-lm-h">' + esc(heading) + "</div>" +
      opts.map(function (o) {
        return '<button type="button" role="menuitemradio" data-ed="' + esc(o.id) + '" aria-checked="' + (o.id === curId) + '" tabindex="-1"' + (o.lang ? ' lang="' + esc(o.lang) + '"' : "") + ">" + esc(o.label) + "</button>";
      }).join("") + foot);
    langMenuBox.setAttribute("role", "menu"); langMenuBox.setAttribute("aria-labelledby", "lx-lm-h");
    document.body.appendChild(langMenuBox);
    var r = b.getBoundingClientRect(), w = langMenuBox.offsetWidth;
    langMenuBox.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
    langMenuBox.style.bottom = (innerHeight - r.top + 6) + "px";
    b.setAttribute("aria-expanded", "true");
    var items = [].slice.call(langMenuBox.querySelectorAll("[data-ed]"));
    items.forEach(function (x) {
      x.addEventListener("click", function () {
        closeLangMenu(true);
        pick(x.dataset.ed);
      });
    });
    langMenuBox.addEventListener("keydown", function (e) {
      var i = items.indexOf(document.activeElement), to = -1;
      if (e.key === "ArrowDown") to = (i + 1) % items.length;
      else if (e.key === "ArrowUp") to = (i - 1 + items.length) % items.length;
      else if (e.key === "Home") to = 0;
      else if (e.key === "End") to = items.length - 1;
      else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); closeLangMenu(true); }
      else { if (e.key === " " || e.key === "Enter") e.stopPropagation(); return; }
      e.stopPropagation();
      if (to >= 0) { e.preventDefault(); items[to].focus(); }
    });
    var cur = items.filter(function (x) { return x.getAttribute("aria-checked") === "true"; })[0] || items[0];
    setTimeout(function () { cur.focus(); }, 0);
    document.addEventListener("pointerdown", langOutside, true);
  }
  /* Back to the text at a paragraph, with a short flash so the eye finds it. */
  function backTo(p) {
    if (!p) return;
    openTab(journey && !p.getClientRects().length ? "text" : tabText);
    if (journey && !p.getClientRects().length) { save(bookKey + "who", ""); relabelWho(""); section.querySelectorAll("section.day, article.entry").forEach(function (x) { x.style.display = ""; }); relayout(); }
    setTimeout(function () {
      goTo(p);
      p.classList.add("lx-flashp");
      setTimeout(function () { p.classList.remove("lx-flashp"); }, 1800);
    }, 80);
  }
  function hereTag(now) { return now ? '<span class="lx-tp-here">On this page</span>' : ""; }
  /* Items of a layer that sit in this chapter, those on this page first, then in reading order. */
  function chapterItems(d) {
    var out = [];
    (d.items || []).forEach(function (it, i) { var p = inChapter(it.at); if (p) out.push({ it: it, i: i, p: p, now: onThisPage(p) }); });
    return out;
  }
  function nowFirst(list) { return list.filter(function (x) { return x.now; }).concat(list.filter(function (x) { return !x.now; })); }
  function mentioned(d) {
    var text = norm(section.textContent);
    return (d.items || []).map(function (it, i) { return { it: it, i: i }; }).filter(function (x) {
      return inScope(x.it, d) && (x.it.names || [x.it.name]).some(function (n) {
        return n && new RegExp("\\b" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+") + "\\b").test(text);
      });
    });
  }
  function onPage(names) {
    var list = blocks();
    for (var i = 0; i < list.length; i++) {
      if (!onThisPage(list[i])) continue;
      var t = norm(list[i].textContent);
      if (names.some(function (n) { return n && new RegExp("\\b" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+") + "\\b").test(t); })) return true;
    }
    return false;
  }
  function itemsHtml(list, row) { return list.length ? list.map(row).join("") : '<p class="lx-tp-empty">Nothing in this chapter.</p>'; }
  function hookGo(box, list) {
    box.querySelectorAll("[data-go]").forEach(function (b) { b.addEventListener("click", function () { backTo(list[+b.dataset.go].p); }); });
  }
