// Serving files: the store pages from the Worker's static assets (store/dist), then the book files from the
// R2 bucket bookstream-books through the BOOKS binding (this replaces Vercel's rewrites to files.bookstream.cloud).

const decode = (p) => { try { return decodeURIComponent(p); } catch (e) { return p; } };
// /pride-and-prejudice/ -> pride-and-prejudice/index.html, as vercel.json's rewrites did.
const fileFor = (pathname) => decode(pathname).replace(/^\//, "") + (pathname.endsWith("/") ? "index.html" : "");

export async function fromAssets(request, env, url) {
  const u = new URL(url);
  u.pathname = "/" + fileFor(url.pathname).split("/").map(encodeURIComponent).join("/");
  const r = await env.ASSETS.fetch(new Request(u, request));
  return r.status === 404 ? null : r;
}

// Fallback types for objects uploaded without one (publish-books sets them for .liber, .epub, tiles and glyphs).
const TYPES = { html: "text/html; charset=utf-8", json: "application/json", js: "text/javascript", css: "text/css", svg: "image/svg+xml",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif",
  mp3: "audio/mpeg", m4a: "audio/mp4", mp4: "video/mp4", ogg: "audio/ogg", geojson: "application/geo+json",
  liber: "application/vnd.liber+zip", epub: "application/epub+zip", pmtiles: "application/vnd.pmtiles", pbf: "application/x-protobuf" };

function objectHeaders(obj, key) {
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set("etag", obj.httpEtag);
  h.set("accept-ranges", "bytes");
  if (!h.has("content-type")) h.set("content-type", TYPES[(key.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase()] || "application/octet-stream");
  if (!h.has("cache-control")) h.set("cache-control", "public, max-age=300");
  return h;
}

// Range requests matter: map tiles (pmtiles) and audio read byte ranges, and must get 206.
export async function fromR2(request, env, url) {
  const key = fileFor(url.pathname);
  if (!key || key.includes("..")) return null;
  if (request.method === "HEAD") {
    const head = await env.BOOKS.head(key);
    if (!head) return null;
    const h = objectHeaders(head, key);
    h.set("content-length", String(head.size));
    return new Response(null, { headers: h });
  }
  let obj;
  try {
    obj = await env.BOOKS.get(key, { range: request.headers, onlyIf: request.headers });
  } catch (e) {
    // An unsatisfiable range (past the end of the file).
    const head = await env.BOOKS.head(key);
    if (!head) return null;
    return new Response(null, { status: 416, headers: { "content-range": `bytes */${head.size}` } });
  }
  if (!obj) return null;
  const h = objectHeaders(obj, key);
  if (!("body" in obj) || !obj.body) {
    // A precondition answered: If-None-Match / If-Modified-Since -> 304, If-Match / If-Unmodified-Since -> 412.
    const notModified = request.headers.has("if-none-match") || request.headers.has("if-modified-since");
    return new Response(null, { status: notModified ? 304 : 412, headers: h });
  }
  if (request.headers.has("range") && obj.range) {
    const r = obj.range;
    const suffix = r.suffix != null;
    const offset = suffix ? obj.size - r.suffix : r.offset || 0;
    const length = suffix ? r.suffix : r.length ?? obj.size - offset;
    h.set("content-range", `bytes ${offset}-${offset + length - 1}/${obj.size}`);
    h.set("content-length", String(length));
    return new Response(obj.body, { status: 206, headers: h });
  }
  h.set("content-length", String(obj.size));
  return new Response(obj.body, { headers: h });
}
