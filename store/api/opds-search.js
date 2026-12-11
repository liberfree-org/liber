// OPDS search for Bookstream's catalog feed: /api/opds-search?query=austen  (OPDS 2.0 JSON)
// and /api/opds-search?format=atom&query=austen  (OPDS 1.2 Atom, via /opds/v1/opensearch.xml).
// Reads the small static index the store build writes, so the results match the static feed exactly.
const OPDS2 = "application/opds+json";
const ACQ1 = "application/atom+xml;profile=opds-catalog;kind=acquisition";
const x = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const fs = require("fs");
const path = require("path");
let cache = null;
async function load(origin) {
  if (cache) return cache;
  // The build's index ships with the function (vercel.json includeFiles); fetching it is only a fallback.
  try {
    const dir = path.join(process.cwd(), "dist", "opds");
    cache = { index: JSON.parse(fs.readFileSync(path.join(dir, "search-index.json"), "utf8")), entries: JSON.parse(fs.readFileSync(path.join(dir, "v1", "search-entries.json"), "utf8")) };
    return cache;
  } catch {}
  const [index, entries] = await Promise.all([
    fetch(origin + "/opds/search-index.json").then((r) => r.json()),
    fetch(origin + "/opds/v1/search-entries.json").then((r) => r.json()),
  ]);
  return { index, entries };
}

module.exports = async (req, res) => {
  const origin = "https://" + (req.headers["x-forwarded-host"] || req.headers.host);
  const params = new URL(req.url, origin).searchParams;
  const query = (params.get("query") || params.get("q") || "").trim();
  const atom = params.get("format") === "atom";
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  let data;
  try { data = await load(origin); } catch { res.statusCode = 502; return res.end("Catalog unavailable"); }
  const hits = words.length ? data.index.filter((b) => words.every((w) => b.q.includes(w))) : [];
  const self = `${origin}/api/opds-search?${atom ? "format=atom&" : ""}query=${encodeURIComponent(query)}`;
  const title = query ? `Search: ${query}` : "Search";
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=300");

  if (atom) {
    res.setHeader("Content-Type", ACQ1 + "; charset=utf-8");
    return res.end(`<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/terms/" xmlns:opds="http://opds-spec.org/2010/catalog">
  <id>${x(self)}</id>
  <title>${x(title)}</title>
  <updated>${new Date().toISOString().replace(/\.\d+Z$/, "Z")}</updated>
  <author><name>Bookstream</name><uri>${x(origin)}</uri></author>
  <link rel="self" href="${x(self)}" type="${ACQ1}"/>
  <link rel="start" href="${x(origin)}/opds/v1/catalog.xml" type="application/atom+xml;profile=opds-catalog;kind=navigation"/>
${hits.map((b) => data.entries[b.s]).join("")}</feed>
`);
  }
  res.setHeader("Content-Type", OPDS2 + "; charset=utf-8");
  const feed = {
    metadata: { title, numberOfItems: hits.length },
    links: [
      { rel: "self", href: self, type: OPDS2 },
      { rel: "start", href: origin + "/opds/catalog.json", type: OPDS2 },
      { rel: "search", href: origin + "/api/opds-search{?query}", type: OPDS2, templated: true },
    ],
  };
  // OPDS 2.0 feeds can't hold an empty list, so no results is a single link back to every book.
  if (hits.length) feed.publications = hits.map((b) => b.pub);
  else feed.navigation = [{ href: origin + "/opds/all.json", type: OPDS2, title: `No books match "${query}". See all books` }];
  res.end(JSON.stringify(feed));
};
