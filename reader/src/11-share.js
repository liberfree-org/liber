  /* ---------- share a paragraph or a quote ---------- */
  var bookTitle = (document.title.split(" · ")[1] || document.title);
  var author = "";
  /* The book's byline: book.json "byline" if it has one (a short credit for many hands:
     "Dickens, Gaskell, Wilde and others"), else "A and B", "A, B and C", "A, B and others".
     In an anthology each story can say its own author: see byline(). */
  function setAuthor(m) {
    var names = ((m && m.authors) || []).filter(function (a) { return !a.role || a.role === "author"; })
      .map(function (a) { return a.name; });
    author = m && typeof m.byline === "string" && m.byline ? m.byline : names.length > 3 ? names.slice(0, 2).join(", ") + " and others"
      : names.length > 2 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names.join(" and ");
  }
  /* Who wrote the words on this page. In an anthology a chapter (story, essay, poem) can name its
     own author in book.json ("author": "Charles Dickens", or a list); quote cards, share text and
     the lock screen use it. Anywhere else, the book's byline. */
  function byline() {
    var c = isChapter && manifest && (manifest.chapters || []).filter(function (x) { return x.file === file; })[0];
    var a = c && c.author;
    if (Array.isArray(a)) a = a.length > 2 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a.join(" and ");
    return a || author;
  }
