// Bookstream's public catalog feed, built with the store (see the Liber spec, "Catalogs (OPDS 2.0)").
// OPDS 2.0 (JSON) at /opds/catalog.json, the main feed; OPDS 1.2 (Atom) at /opds/v1/catalog.xml for older apps.
// Static files, rebuilt on every deploy. Search is the one dynamic part: /api/opds-search (api/opds-search.js).
// Only finished books are in the feed: every publication must have something to acquire (the .liber file).
// Adapted from the 7reads feed generator (Charlie's own code).
import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";

export const LIBER_TYPE = "application/vnd.liber+zip";
export const EPUB_TYPE = "application/epub+zip";
const OPDS2 = "application/opds+json";
const NAV1 = "application/atom+xml;profile=opds-catalog;kind=navigation";
const ACQ1 = "application/atom+xml;profile=opds-catalog;kind=acquisition";

const slugify = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const sortAs = (name) => { const p = name.trim().split(/\s+/); return p.length > 1 ? `${p.pop()}, ${p.join(" ")}` : name; };
const surname = (name) => name.trim().split(/\s+/).pop();
const x = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * @param o.dist       output folder (dist/)
 * @param o.base       absolute site URL for links, e.g. https://bookstream.global
 * @param o.store      store name
 * @param o.currency   ISO currency for prices
 * @param o.books      finished books: catalog.json entries merged with store data (slug, title, author, year, genres, features, price, blurb)
 * @param o.manifest   slug -> book.json
 * @param o.paths      reading paths (paths.json)
 * @param o.features   feature key -> label
 * @param o.epubs      slugs that have a classic-edition EPUB at /<slug>.epub (second acquisition link)
 * @param o.covers     folder of store covers (slug.jpg, 600 x 900)
 * @param o.searchIndex where to write the search function's index
 */
export function buildOpds(o) {
  const { dist, base, store, currency, manifest, paths, features } = o;
  const epubs = o.epubs || new Set();
  const books = [...o.books].sort((a, b) => a.title.replace(/^(The|A|An) /, "").localeCompare(b.title.replace(/^(The|A|An) /, "")));
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const u = (p) => base + p;
  const hasCover = (b) => existsSync(join(o.covers, b.slug + ".jpg"));
  const missing = books.filter((b) => !hasCover(b)).map((b) => b.slug);
  if (missing.length) console.warn(`opds: no cover for ${missing.join(", ")} (run node tools/covers/make-covers.mjs <slug>). Feed lists them without a cover.`);

  // ---------- the lists every feed is cut from ----------
  const genres = new Map(), authors = new Map(), feats = new Map();
  for (const b of books) {
    for (const g of b.genres) (genres.get(g) || genres.set(g, []).get(g)).push(b);
    (authors.get(b.author) || authors.set(b.author, []).get(b.author)).push(b);
    for (const f of b.features) if (features[f]) (feats.get(f) || feats.set(f, []).get(f)).push(b);
  }
  const bySlug = new Map(books.map((b) => [b.slug, b]));
  const livePaths = paths.map((p) => ({ ...p, books: p.steps.map((s) => bySlug.get(s.book)).filter(Boolean) })).filter((p) => p.books.length);
  const authorList = [...authors].sort((a, b) => surname(a[0]).localeCompare(surname(b[0])));
  const genreList = [...genres].sort((a, b) => a[0].localeCompare(b[0]));
  const SORTS = [["title", "Title", books], ["author", "Author", [...books].sort((a, b) => surname(a.author).localeCompare(surname(b.author)) || a.title.localeCompare(b.title))], ["oldest", "Oldest first", [...books].sort((a, b) => a.year - b.year)]];

  // ---------- OPDS 2.0 ----------
  const v2 = (p) => u(`/opds/${p}.json`);
  const link = (rel, href, extra = {}) => ({ rel, href, type: OPDS2, ...extra });
  const top = (self) => [
    link("self", self),
    link("start", v2("catalog")),
    { rel: "search", href: u("/api/opds-search{?query}"), type: OPDS2, templated: true },
    { rel: "alternate", href: u("/"), type: "text/html", title: store },
  ];

  const pub = (b, note) => {
    const m = manifest.get(b.slug) || {};
    const translators = (m.authors || []).filter((a) => a.role === "translator").map((a) => ({ name: a.name, sortAs: sortAs(a.name) }));
    const metadata = {
      "@type": "http://schema.org/Book",
      identifier: m.id || `urn:bookstream:${b.slug}`,
      title: b.title,
      sortAs: b.title.replace(/^(The|A|An) /, ""),
      author: { name: b.author, sortAs: sortAs(b.author), links: [{ href: v2(`author/${slugify(b.author)}`), type: OPDS2 }] },
      ...(translators.length ? { translator: translators } : {}),
      publisher: b.outside ? b.outside.publisher : store,
      language: m.language || b.lang || "en",
      // OPDS 2.0 wants a full date; only the year is known, so 1 January stands in (as other catalogs do).
      ...(b.year >= 1000 ? { published: `${b.year}-01-01` } : {}),
      ...(/^\d{4}-\d\d-\d\d$/.test(m.edition || "") ? { modified: m.edition + "T00:00:00Z" } : {}),
      description: [note, b.blurb || b.summary].filter(Boolean).join(" "),
      subject: b.genres.map((g) => ({ name: g, code: slugify(g), links: [{ href: v2(`genre/${slugify(g)}`), type: OPDS2 }] })),
    };
    const liber = { href: u(`/${b.slug}.liber`), type: LIBER_TYPE, title: "Liber book (.liber)" };
    const links = b.price > 0
      ? [{ rel: "http://opds-spec.org/acquisition/buy", href: u(`/books/${b.slug}/`), type: "text/html", title: "Buy",
          properties: { price: { value: b.price / 100, currency }, indirectAcquisition: [{ type: LIBER_TYPE }] } }]
      : [{ rel: "http://opds-spec.org/acquisition/open-access", ...liber },
        ...(epubs.has(b.slug) ? [{ rel: "http://opds-spec.org/acquisition/open-access", href: u(`/${b.slug}.epub`), type: EPUB_TYPE, title: "Classic edition (EPUB)" }] : [])];
    links.push(
      { rel: "alternate", href: u(`/${b.slug}/`), type: "text/html", title: "Read in your browser" },
      { rel: "related", href: u(`/books/${b.slug}/`), type: "text/html", title: "About this edition" },
    );
    const images = [];
    if (hasCover(b)) images.push({ href: u(`/covers/${b.slug}.jpg`), type: "image/jpeg", width: 600, height: 900 });
    if (images.length && m.cover) images.push({ href: u(`/${b.slug}/${m.cover}`), type: m.cover.endsWith(".svg") ? "image/svg+xml" : m.cover.endsWith(".png") ? "image/png" : "image/jpeg", ...(m.cover.endsWith(".jpg") ? { width: 1200, height: 1800 } : {}) });
    return { metadata, links, ...(images.length ? { images } : {}) };
  };

  const facets = (active) => [
    { metadata: { title: "Sort" }, links: SORTS.map(([k, label, list]) => link(active === "sort:" + k ? "self" : undefined, v2(k === "title" ? "all" : `all-by-${k}`), { title: label, properties: { numberOfItems: list.length } })) },
    { metadata: { title: "Genre" }, links: genreList.map(([g, bs]) => link(active === "genre:" + g ? "self" : undefined, v2(`genre/${slugify(g)}`), { title: g, properties: { numberOfItems: bs.length } })) },
    ...(feats.size ? [{ metadata: { title: "Features" }, links: [...feats].map(([f, bs]) => link(active === "feature:" + f ? "self" : undefined, v2(`feature/${f}`), { title: features[f], properties: { numberOfItems: bs.length } })) }] : []),
  ].map((g) => ({ ...g, links: g.links.map((l) => (l.rel ? l : (({ rel, ...r }) => r)(l))) }));

  const files = new Map(); // path -> object
  const feed = (path, title, body, extra = {}) => files.set(path, { metadata: { title, ...(body.publications ? { numberOfItems: body.publications.length } : {}), modified: now, ...extra }, links: top(v2(path)), ...body });

  // Root: navigation, then groups (paths, then every book).
  const nav = [
    link(undefined, v2("all"), { title: "All books", properties: { numberOfItems: books.length } }),
    ...(livePaths.length ? [link(undefined, v2("paths"), { title: "Reading paths", properties: { numberOfItems: livePaths.length } })] : []),
    link(undefined, v2("genres"), { title: "Genres", properties: { numberOfItems: genreList.length } }),
    link(undefined, v2("authors"), { title: "Authors", properties: { numberOfItems: authorList.length } }),
  ].map(({ rel, ...r }) => r);
  const groups = [
    ...livePaths.map((p) => ({
      metadata: { title: `Reading path: ${p.title}`, numberOfItems: p.books.length },
      links: [link("self", v2(`path/${p.slug}`), { title: p.title })],
      publications: p.books.map((b) => pub(b)),
    })),
    { metadata: { title: "Available now", numberOfItems: books.length }, links: [link("self", v2("all"), { title: "All books" })], publications: books.map((b) => pub(b)) },
  ];
  feed("catalog", `${store}: books that are yours to keep`, { navigation: nav, groups }, { description: "DRM-free Liber books. Every book is a .liber file you keep; it opens in any web browser and any Liber reader." });

  for (const [k, label, list] of SORTS) feed(k === "title" ? "all" : `all-by-${k}`, `All books (${label.toLowerCase()})`, { facets: facets("sort:" + k), publications: list.map((b) => pub(b)) });
  for (const [g, bs] of genreList) feed(`genre/${slugify(g)}`, g, { facets: facets("genre:" + g), publications: bs.map((b) => pub(b)) });
  for (const [f, bs] of feats) feed(`feature/${f}`, features[f], { facets: facets("feature:" + f), publications: bs.map((b) => pub(b)) });
  feed("genres", "Genres", { navigation: genreList.map(([g, bs]) => ({ href: v2(`genre/${slugify(g)}`), type: OPDS2, title: g, properties: { numberOfItems: bs.length } })) });
  feed("authors", "Authors", { navigation: authorList.map(([a, bs]) => ({ href: v2(`author/${slugify(a)}`), type: OPDS2, title: a, properties: { numberOfItems: bs.length } })) });
  for (const [a, bs] of authorList) feed(`author/${slugify(a)}`, a, { publications: bs.map((b) => pub(b)) });
  if (livePaths.length) {
    feed("paths", "Reading paths", { navigation: livePaths.map((p) => ({ href: v2(`path/${p.slug}`), type: OPDS2, title: p.title, properties: { numberOfItems: p.books.length } })) },
      { description: "Books in the order to read them. Paths list the books that are ready; more join as they are published." });
    for (const p of livePaths) {
      const why = new Map(p.steps.map((s, i) => [s.book, `Book ${i + 1} of ${p.steps.length} on this path: ${s.why}`]));
      feed(`path/${p.slug}`, p.title, { publications: p.books.map((b) => pub(b, why.get(b.slug))) },
        { description: `${p.books.length} of ${p.steps.length} books ready. The full path: ${base}/paths/${p.slug}/` });
    }
  }
  for (const [path, obj] of files) {
    const f = join(dist, "opds", path + ".json");
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, JSON.stringify(obj, null, 1));
  }

  // ---------- OPDS 1.2 (Atom), for apps that predate 2.0 ----------
  const v1 = (p) => u(`/opds/v1/${p}.xml`);
  const head = (path, title, kind, extra = "") => `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/terms/" xmlns:opds="http://opds-spec.org/2010/catalog" xmlns:thr="http://purl.org/syndication/thread/1.0">
  <id>${x(v1(path))}</id>
  <title>${x(title)}</title>
  <updated>${now}</updated>
  <icon>${x(u("/favicon.svg"))}</icon>
  <author><name>${x(store)}</name><uri>${x(base)}</uri></author>
  <link rel="self" href="${x(v1(path))}" type="${kind}"/>
  <link rel="start" href="${x(v1("catalog"))}" type="${NAV1}"/>
  <link rel="search" href="${x(u("/opds/v1/opensearch.xml"))}" type="application/opensearchdescription+xml"/>
${extra}`;
  const navEntry = (path, title, content, kind, n) => `  <entry>
    <title>${x(title)}</title>
    <id>${x(v1(path))}</id>
    <updated>${now}</updated>
    <content type="text">${x(content)}</content>
    <link rel="subsection" href="${x(v1(path))}" type="${kind}"${n != null ? ` thr:count="${n}"` : ""}/>
  </entry>
`;
  const entry = (b, note) => {
    const m = manifest.get(b.slug) || {};
    const acq = b.price > 0
      ? `    <link rel="http://opds-spec.org/acquisition/buy" href="${x(u(`/books/${b.slug}/`))}" type="text/html"><opds:price currencycode="${currency}">${(b.price / 100).toFixed(2)}</opds:price><opds:indirectAcquisition type="${LIBER_TYPE}"/></link>\n`
      : `    <link rel="http://opds-spec.org/acquisition/open-access" href="${x(u(`/${b.slug}.liber`))}" type="${LIBER_TYPE}" title="Liber book (.liber)"/>\n`
        + (epubs.has(b.slug) ? `    <link rel="http://opds-spec.org/acquisition/open-access" href="${x(u(`/${b.slug}.epub`))}" type="${EPUB_TYPE}" title="Classic edition (EPUB)"/>\n` : "");
    const img = hasCover(b) ? `    <link rel="http://opds-spec.org/image" href="${x(u(`/covers/${b.slug}.jpg`))}" type="image/jpeg"/>\n    <link rel="http://opds-spec.org/image/thumbnail" href="${x(u(`/covers/${b.slug}.jpg`))}" type="image/jpeg"/>\n` : "";
    return `  <entry>
    <title>${x(b.title)}</title>
    <id>${x(m.id || `urn:bookstream:${b.slug}`)}</id>
    <updated>${/^\d{4}-\d\d-\d\d$/.test(m.edition || "") ? m.edition + "T00:00:00Z" : now}</updated>
    <author><name>${x(b.author)}</name><uri>${x(v1(`author/${slugify(b.author)}`))}</uri></author>
    <dc:language>${x(m.language || "en")}</dc:language>
    <dc:issued>${x(b.year)}</dc:issued>
    <dc:publisher>${x(b.outside ? b.outside.publisher : store)}</dc:publisher>
${b.genres.map((g) => `    <category term="${x(slugify(g))}" label="${x(g)}"/>\n`).join("")}    <summary type="text">${x([note, b.blurb || b.summary].filter(Boolean).join(" "))}</summary>
${img}${acq}    <link rel="alternate" href="${x(u(`/${b.slug}/`))}" type="text/html" title="Read in your browser"/>
    <link rel="related" href="${x(v1(`author/${slugify(b.author)}`))}" type="${ACQ1}" title="More by ${x(b.author)}"/>
  </entry>
`;
  };
  const facet1 = (active) => [
    ...SORTS.map(([k, label]) => [k === "title" ? "all" : `all-by-${k}`, label, "Sort", "sort:" + k]),
    ...genreList.map(([g]) => [`genre/${slugify(g)}`, g, "Genre", "genre:" + g]),
    ...[...feats].map(([f]) => [`feature/${f}`, features[f], "Features", "feature:" + f]),
  ].map(([p, t, grp, key]) => `  <link rel="http://opds-spec.org/facet" href="${x(v1(p))}" type="${ACQ1}" title="${x(t)}" opds:facetGroup="${grp}"${key === active ? ' opds:activeFacet="true"' : ""}/>\n`).join("");
  const xml = new Map();
  xml.set("catalog", head("catalog", `${store}: books that are yours to keep`, NAV1)
    + navEntry("all", "All books", `All ${books.length} books, A to Z.`, ACQ1, books.length)
    + (livePaths.length ? navEntry("paths", "Reading paths", "Books in the order to read them.", NAV1, livePaths.length) : "")
    + navEntry("genres", "Genres", "Browse by genre.", NAV1, genreList.length)
    + navEntry("authors", "Authors", "Browse by author.", NAV1, authorList.length) + "</feed>\n");
  for (const [k, label, list] of SORTS) { const p = k === "title" ? "all" : `all-by-${k}`; xml.set(p, head(p, `All books (${label.toLowerCase()})`, ACQ1, facet1("sort:" + k)) + list.map((b) => entry(b)).join("") + "</feed>\n"); }
  for (const [g, bs] of genreList) xml.set(`genre/${slugify(g)}`, head(`genre/${slugify(g)}`, g, ACQ1, facet1("genre:" + g)) + bs.map((b) => entry(b)).join("") + "</feed>\n");
  for (const [f, bs] of feats) xml.set(`feature/${f}`, head(`feature/${f}`, features[f], ACQ1, facet1("feature:" + f)) + bs.map((b) => entry(b)).join("") + "</feed>\n");
  xml.set("genres", head("genres", "Genres", NAV1) + genreList.map(([g, bs]) => navEntry(`genre/${slugify(g)}`, g, `${bs.length} ${bs.length === 1 ? "book" : "books"}`, ACQ1, bs.length)).join("") + "</feed>\n");
  xml.set("authors", head("authors", "Authors", NAV1) + authorList.map(([a, bs]) => navEntry(`author/${slugify(a)}`, a, `${bs.length} ${bs.length === 1 ? "book" : "books"}`, ACQ1, bs.length)).join("") + "</feed>\n");
  for (const [a, bs] of authorList) xml.set(`author/${slugify(a)}`, head(`author/${slugify(a)}`, a, ACQ1) + bs.map((b) => entry(b)).join("") + "</feed>\n");
  if (livePaths.length) {
    xml.set("paths", head("paths", "Reading paths", NAV1) + livePaths.map((p) => navEntry(`path/${p.slug}`, p.title, `${p.books.length} of ${p.steps.length} books ready.`, ACQ1, p.books.length)).join("") + "</feed>\n");
    for (const p of livePaths) {
      const why = new Map(p.steps.map((s, i) => [s.book, `Book ${i + 1} of ${p.steps.length} on this path: ${s.why}`]));
      xml.set(`path/${p.slug}`, head(`path/${p.slug}`, p.title, ACQ1) + p.books.map((b) => entry(b, why.get(b.slug))).join("") + "</feed>\n");
    }
  }
  for (const [path, text] of xml) {
    const f = join(dist, "opds", "v1", path + ".xml");
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, text);
  }
  writeFileSync(join(dist, "opds", "v1", "opensearch.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
  <ShortName>${x(store)}</ShortName>
  <Description>Search ${x(store)} by title, author or genre.</Description>
  <InputEncoding>UTF-8</InputEncoding>
  <OutputEncoding>UTF-8</OutputEncoding>
  <Url type="${ACQ1}" template="${x(u("/api/opds-search"))}?format=atom&amp;query={searchTerms}"/>
</OpenSearchDescription>
`);
  // The search function's index (api/_opds-index.json, gitignored): match text plus the ready-made 2.0 and 1.2 entries.
  writeFileSync(o.searchIndex, JSON.stringify({
    index: books.map((b) => ({ s: b.slug, q: [b.title, b.author, ...b.genres, ...b.features.map((f) => features[f] || f)].join(" ").toLowerCase(), pub: pub(b) })),
    entries: Object.fromEntries(books.map((b) => [b.slug, entry(b)])),
  }));

  return { v2: files.size, v1: xml.size, books: books.length, paths: livePaths.length };
}
