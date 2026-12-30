// Bookstream (bookstream.global) as one Cloudflare Worker. It replaces the Vercel project: vercel.json's redirects,
// headers and rewrites, the routing middleware (store/middleware.js) and the functions in store/api/.
//
// Order, as on Vercel: redirects, trailing slash, the gate (retired editions, rights 451, paywall, branded 404),
// /api/ endpoints, then files: the store's static assets (store/dist), then the book files on R2, then the 404.
//
// Bindings (store/wrangler.jsonc): ASSETS (store/dist, run_worker_first, html_handling and not_found_handling "none"),
// BOOKS (R2 bucket bookstream-books). Vars: STORE_ENV ("production" or "preview"; unset on a local run), PURCHASES_URL.
// SUBMISSIONS (private R2 bucket bookstream-submissions: books members send for review, worker/submit.js; never served).
// Secrets: PASS_SECRET, PASS_KEY, STRIKE_API_KEY (Lightning, worker/lightning.js).
import { gate } from "./gate.js";
import { api } from "./api.js";
import { fromAssets, fromR2 } from "./files.js";
import { notFound } from "./pages.js";
import { giftPage } from "./gift.js";
import { cleanUp } from "./submit.js";
import { mcp, resume, remember } from "./mcp.js";

// vercel.json "redirects".
const REDIRECTS = { "/extensions/": "https://liberfree.org/extensions/", "/extensions/index.html": "https://liberfree.org/extensions/" };

// vercel.json "headers", in order (a later rule wins for the same header).
const OPDS_JSON = { "content-type": "application/opds+json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "public, max-age=0, must-revalidate" };
// Reader files and book data (/<slug>/liber.js, book.json, journey/route.json): after 5 minutes the browser still uses
// its copy at once and checks for a newer one in the background, so the next chapter doesn't wait on the network.
// Never .html, .liber or .epub (the purchase gate answers those), nor the store's own scripts (/store.js, /shelf/).
const BOOK_FILE = /^\/(?!shelf\/|opds\/|covers\/)[^/]+\/.+\.(?:js|mjs|css|json|geojson)$/;
const HEADERS = [
  [/\.(js|mjs|css)$/, { "cache-control": "public, max-age=300" }],
  [BOOK_FILE, { "cache-control": "public, max-age=300, stale-while-revalidate=86400" }],
  [/\.liber$/, { "access-control-allow-origin": "*" }],
  [/\.epub$/, { "content-type": "application/epub+zip", "access-control-allow-origin": "*" }],
  [/^\/[^/]+\/book\.json$/, { "access-control-allow-origin": "*" }],
  [/^\/shelf\/sw\.js$/, { "cache-control": "no-cache" }],
  [/^\/opds\/.*\.json$/, OPDS_JSON],
  [/^\/opds\/v1\/.*\.xml$/, { "content-type": "application/atom+xml;profile=opds-catalog; charset=utf-8", "access-control-allow-origin": "*" }],
  [/^\/opds\/v1\/opensearch\.xml$/, { "content-type": "application/opensearchdescription+xml; charset=utf-8" }],
  [/^\/covers\//, { "access-control-allow-origin": "*", "cache-control": "public, max-age=86400, stale-while-revalidate=604800" }],
  [/^\/about\.json$/, { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" }],
];

function withHeaders(response, pathname) {
  const rules = HEADERS.filter(([re]) => re.test(pathname));
  if (!rules.length) return response;
  const r = new Response(response.body, response);
  for (const [, h] of rules) for (const [k, v] of Object.entries(h)) r.headers.set(k, v);
  return r;
}

async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const { pathname } = url;
  if (REDIRECTS[pathname]) return Response.redirect(REDIRECTS[pathname], 307);
  if (pathname.startsWith("/api/")) return api(request, env, url, ctx);
  // Claude connector (worker/mcp.js). Before the trailing-slash redirect: MCP clients POST to /mcp exactly.
  if (pathname === "/mcp" || pathname === "/mcp/") return mcp(request);
  // The Books view's start page: reopen the last page read inside Claude, else the Mastering Claude path.
  if (pathname === "/claude/") return resume();
  // trailingSlash: true. An address without a file extension gets its slash (308), as Vercel did.
  if (!pathname.endsWith("/") && !/\.[^/]*$/.test(pathname)) {
    url.pathname += "/";
    return Response.redirect(url.toString(), 308);
  }
  // The gift page (worker/gift.js) is made per gift, not a file.
  if (pathname === "/gift/" && (request.method === "GET" || request.method === "HEAD")) return giftPage(request, env, url);
  const stop = await gate(request, env, url);
  if (stop) return stop;
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed.\n", { status: 405, headers: { allow: "GET, HEAD" } });
  // Vercel Web Analytics isn't on Cloudflare: answer its script cheaply instead of with the 404 page.
  if (pathname.startsWith("/_vercel/")) return new Response("", { status: 200, headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=86400" } });
  const file = (await fromAssets(request, env, url)) || (await fromR2(request, env, url));
  return file ? withHeaders(file, pathname) : notFound();
}

// On every response, as Vercel sent them: HSTS (two years), and UTF-8 named for HTML, CSS and JS.
const TEXT = /^(text\/html|text\/css|text\/javascript|application\/javascript)\s*$/i;
function finish(response) {
  const r = new Response(response.body, response);
  r.headers.set("strict-transport-security", "max-age=63072000");
  const type = r.headers.get("content-type") || "";
  if (TEXT.test(type)) r.headers.set("content-type", type.trim() + "; charset=utf-8");
  return r;
}

export default {
  // Pages opened inside the Books view (a frame) note where the reader is, so the next open resumes there.
  fetch: async (request, env, ctx) => remember(request, finish(await handle(request, env, ctx))),
  // Once a day (wrangler.jsonc, triggers): delete the files of withdrawn books.
  scheduled: (event, env) => cleanUp(env),
};
