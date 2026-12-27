// Smoke test a deployed Bookstream Worker against the real R2 bucket: node store/worker/smoke.mjs <base URL>
// Runs in CI after each Preview (GitHub's runners are in the US, so US-ONLY books must open).
import { readFileSync } from "node:fs";
const base = (process.argv[2] || "").replace(/\/$/, "");
if (!base) { console.error("usage: node smoke.mjs <base URL>"); process.exit(2); }
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const books = read("../catalog.json").books;
const renamed = Object.entries(read("../renamed.json").books)[0];
const usOnly = books.find((b) => b.rights);
const free = books.find((b) => !b.rights && !(b.price > 0)) || books[0];
const priced = books.find((b) => !b.rights && b.price > 0 && b.checkoutUrl && (b.preview || []).length);
const lockedCh = priced && (() => { const m = read(`../../books/${priced.slug}/book.json`); return (m.chapters.map((c) => c.file).find((f) => /^ch-\d+\.html$/.test(f) && !priced.preview.includes(f))); })();
const tile = Object.keys(read("../../books/tiles/.media.json").files).find((f) => f.endsWith(".pmtiles"));

// Reader files and book data are reused between chapters (stale-while-revalidate); the paywall is never stored.
const BOOK_CACHE = /^public, max-age=300, stale-while-revalidate=86400$/;
const checks = [
  ["/", 200, { type: /text\/html/, body: /id="keep-reading"/ }],
  ["/about", 308, { location: /\/about\/$/ }],
  ["/browse/", 200, { type: /text\/html/ }],
  ["/store.css", 200, { type: /text\/css/ }],
  ["/extensions/", 307, { location: /liberfree\.org\/extensions\/$/ }],
  [`/${free.slug}/`, 200, { type: /text\/html/ }],
  [`/books/${free.slug}/`, 200, { type: /text\/html/ }],
  [`/${free.slug}/book.json`, 200, { cors: true, cache: BOOK_CACHE }],
  [`/${free.slug}/liber.js`, 200, { type: /javascript/, cache: BOOK_CACHE }],
  [`/${free.slug}.liber`, 200, { type: /application\/vnd\.liber\+zip/, cors: true }],
  [`/${free.slug}.epub`, 200, { type: /application\/epub\+zip/, cors: true }],
  [`/tiles/${tile}`, 206, { range: "bytes=0-99", contentRange: /^bytes 0-99\// }],
  ["/opds/catalog.json", 200, { type: /application\/opds\+json/, cors: true }],
  ["/api/lightning?on=1", 200, { type: /application\/json/, body: /^\{"on":(true|false)\}$/ }],
  ["/lightning.js", 200, { type: /javascript/, cache: /^public, max-age=300$/ }],
  ["/gift.js", 200, { type: /javascript/ }],
  ["/progress.js", 200, { type: /javascript/ }],
  ["/journey/", 200, { type: /text\/html/, body: /id="journey"/ }],
  ["/gift/?c=not-a-gift", 404, { body: /Gift not found/ }],
  ["/membership/", 200, { type: /text\/html/, body: /class="levels"/ }],
  ["/terms/", 200, { type: /text\/html/, body: /Coworkers Global, Inc\./ }],
  ["/privacy/", 200, { type: /text\/html/, body: /id="your-data"/ }],
  ["/christmas/", 200, { type: /text\/html/, body: /id="xmas-card"/ }],
  ["/api/give", 405, {}], // a Sponsor's free gift: POST only
  ["/api/count", 405, {}], // daily totals per book: POST only
  ["/api/sponsor", 405, {}], // paid Sponsor plans: POST only
  usOnly && usOnly.price > 0 && [`/books/${usOnly.slug}/`, 200, { body: /^(?![\s\S]*data-gift=)/ }], // US-ONLY books can't be given
  ["/api/opds-search?query=austen", 200, { type: /application\/opds\+json/, body: /"publications"/ }],
  ["/mcp", 405, {}], // Claude connector: POST only
  ["/claude/", 200, { type: /text\/html/, body: /mastering-claude/ }], // Books view start page (resume)
  ["/no-such-page-here/", 404, { body: /Page not found/ }],
  [`/${free.slug}/no-such-chapter.html`, 404, { body: /Page not found/ }],
  renamed && [`/${renamed[0]}/`, 308, { location: new RegExp(`/${renamed[1].to}/`) }],
  usOnly && [`/${usOnly.slug}/`, 200, { type: /text\/html/ }], // US runner: open
  priced && [`/${priced.slug}/${priced.preview[0]}`, 200, { type: /text\/html/ }], // free preview chapter
  priced && lockedCh && [`/${priced.slug}/${lockedCh}`, 402, { type: /text\/html/, cache: /^private, no-store$/ }], // paywall
  priced && [`/${priced.slug}.liber`, 303, { location: new RegExp(`/books/${priced.slug}/$`) }],
  priced && [`/${priced.slug}.epub`, 303, { location: new RegExp(`/books/${priced.slug}/$`) }],
  priced && [`/api/checkout?book=${priced.slug}`, 303, { location: new RegExp(`^https://buy\\.stripe\\.com/.*client_reference_id=${priced.slug}`) }],
].filter(Boolean);

let fail = 0;
for (const [path, status, want] of checks) {
  const r = await fetch(base + path, { redirect: "manual", headers: want.range ? { range: want.range } : {} });
  const h = (k) => r.headers.get(k) || "";
  const body = want.body ? await r.text() : (await r.arrayBuffer(), "");
  const bad = [];
  if (r.status !== status) bad.push(`status ${r.status}`);
  if (want.type && !want.type.test(h("content-type"))) bad.push(`type "${h("content-type")}"`);
  if (want.location && !want.location.test(h("location"))) bad.push(`location "${h("location")}"`);
  if (want.cache && !want.cache.test(h("cache-control"))) bad.push(`cache-control "${h("cache-control")}"`);
  if (want.cors && h("access-control-allow-origin") !== "*") bad.push("no CORS");
  if (want.contentRange && !want.contentRange.test(h("content-range"))) bad.push(`content-range "${h("content-range")}"`);
  if (want.body && !want.body.test(body)) bad.push("body");
  console.log(`${bad.length ? "FAIL" : "ok  "} ${status} ${path}${bad.length ? "  (" + bad.join(", ") + ")" : ""}`);
  if (bad.length) fail++;
}
// Claude connector: tools/list names the Books entry point, and its view reads back as an MCP App.
{
  const rpc = async (method, params = {}) => (await (await fetch(base + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()).result;
  let ok = false;
  try {
    const tool = (await rpc("tools/list")).tools.find((t) => t.title === "Books");
    const view = (await rpc("resources/read", { uri: tool._meta.ui.resourceUri })).contents[0];
    ok = tool._meta["openai/ui"].entrypoints[0].type === "global" && view.mimeType === "text/html;profile=mcp-app" && view.text.includes("bookstream.global/claude/")
      && /<iframe[^>]*src="https:\/\/bookstream\.global\/claude\/"/.test(view.text)
      && (() => { new Function(view.text.split("<script>")[1].split("</script>")[0]); return true; })(); // view script must parse (12-21 hang)
  } catch {}
  console.log(`${ok ? "ok  " : "FAIL"} POST /mcp (Books entry point and view)`);
  checks.push(["/mcp POST"]);
  if (!ok) fail++;
}
console.log(fail ? `${fail} of ${checks.length} checks failed.` : `All ${checks.length} checks passed.`);
process.exit(fail ? 1 : 0);
