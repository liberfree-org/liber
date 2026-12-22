// Bookstream connector for Claude: a bare-bones MCP server at /mcp (Streamable HTTP, stateless, no sign-in).
//
// One tool, "Books", marked as a global entry point, so Claude shows a "Books" tile in its Library
// ("Make something new") once a person adds https://bookstream.global/mcp as a custom connector.
// The tool opens one MCP App view (ui://bookstream/books), which frames bookstream.global/claude/ (resumes the last page read there, else the Mastering Claude path).
// Docs: https://claude.com/docs/connectors/building/mcp-apps/entry-points
//
// No reader data, no Supabase, no secrets. Sign-in, owned books and the Liber reader come later.

const PROTOCOL = "2025-06-18";
const SUPPORTED = ["2025-11-25", "2025-06-18", "2025-03-26"];
const VIEW = "ui://bookstream/books";
const MIME = "text/html;profile=mcp-app"; // RESOURCE_MIME_TYPE in @modelcontextprotocol/ext-apps
// Claude's sandbox origin: first 32 hex of SHA-256("https://bookstream.global/mcp") + ".claudemcpcontent.com".
const UI_DOMAIN = "6a70437c1a4574aebbbe2b59e4907e43.claudemcpcontent.com";

const TOOL = {
  name: "open_books",
  title: "Books",
  description: "Open Bookstream's Books view.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, openWorldHint: false },
  _meta: {
    ui: { resourceUri: VIEW },
    "openai/ui": { entrypoints: [{ type: "global" }] },
  },
};

// The view: the "Mastering Claude" reading path from bookstream.global in a full-size frame (Charlie 12-21: "open with
// this page"), plus the MCP Apps handshake (ui/initialize, then ui/notifications/initialized). Plain JS, no SDK.
const START = "https://bookstream.global/claude/"; // resume() below: last page read, else the Mastering Claude path
const HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Books</title>
<style>
  html,body{margin:0;height:100%;background:#fff}
  iframe{display:block;width:100%;height:100vh;min-height:760px;border:0}
</style></head>
<body><iframe title="Books" src="${START}" allow="fullscreen; autoplay; clipboard-write"></iframe>
<script>
(function () {
  var host = window.parent, id = 1, KEY = "bookstream:last";
  // Resume: the page itself remembers where the reader was (resume() below). In case the browser won't give the
  // framed page storage, this view keeps a copy too and passes it along as ?to=.
  // The iframe already has its src in the HTML, so the store shows even if this script can't run (PR 400 left it
  // empty and the view hung on "Opening Bookstream", 12-21). Only swap it when there is a saved page.
  var last = null; try { last = localStorage.getItem(KEY); } catch (e) {}
  if (last) { try { document.querySelector("iframe").src = "${START}?to=" + encodeURIComponent(last); } catch (e) {} }
  function send(m) { host.postMessage(Object.assign({ jsonrpc: "2.0" }, m), "*"); }
  window.addEventListener("message", function (e) {
    var m = e.data;
    // From the framed store page (store/build.mjs FRAMED): open checkout or another site in the browser.
    if (m && m.bookstream === "open-link" && e.origin === "https://bookstream.global" && typeof m.url === "string" && m.url.indexOf("https://") === 0) {
      send({ id: ++id, method: "ui/open-link", params: { url: m.url } });
      return;
    }
    if (m && m.bookstream === "at" && e.origin === "https://bookstream.global" && typeof m.path === "string") {
      try { localStorage.setItem(KEY, m.path); } catch (err) {}
      return;
    }
    if (!m || m.jsonrpc !== "2.0") return;
    if (m.id === 1 && (m.result || m.error)) {
      send({ method: "ui/notifications/initialized", params: {} });
      send({ method: "ui/notifications/size-changed", params: { height: 800 } });
    }
  });
  send({ id: 1, method: "ui/initialize", params: {
    appInfo: { name: "Bookstream Books", version: "0.3.1" },
    appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] },
    protocolVersion: "2026-01-26"
  } });
})();
</script></body></html>`;

const RESOURCE = {
  uri: VIEW,
  name: "books",
  title: "Books",
  mimeType: MIME,
  _meta: { ui: {
    domain: UI_DOMAIN, prefersBorder: false, availableDisplayModes: ["inline", "fullscreen"],
    csp: { frameDomains: ["https://bookstream.global"] },
  } },
};

function result(id, value) { return { jsonrpc: "2.0", id, result: value }; }
function failure(id, code, message) { return { jsonrpc: "2.0", id: id ?? null, error: { code, message } }; }

function answer(msg) {
  const { id, method, params } = msg || {};
  if (typeof method !== "string") return failure(id, -32600, "Invalid request");
  if (id === undefined || id === null) return null; // a notification: no reply
  switch (method) {
    case "initialize": {
      const asked = params && params.protocolVersion;
      return result(id, {
        protocolVersion: SUPPORTED.includes(asked) ? asked : PROTOCOL,
        capabilities: {
          tools: { listChanged: false },
          resources: { listChanged: false },
          extensions: { "io.modelcontextprotocol/ui": {} },
        },
        serverInfo: { name: "bookstream", title: "Bookstream", version: "0.2.0", websiteUrl: "https://bookstream.global/" },
        instructions: "Bookstream is a bookstore at bookstream.global. The Books tool opens the Books view.",
      });
    }
    case "ping": return result(id, {});
    case "tools/list": return result(id, { tools: [TOOL] });
    case "tools/call": {
      if (!params || params.name !== TOOL.name) return failure(id, -32602, "Unknown tool");
      return result(id, { content: [{ type: "text", text: "Opened Books." }], structuredContent: {}, _meta: TOOL._meta });
    }
    case "resources/list": return result(id, { resources: [RESOURCE] });
    case "resources/templates/list": return result(id, { resourceTemplates: [] });
    case "resources/read": {
      if (!params || params.uri !== VIEW) return failure(id, -32602, "Unknown resource");
      return result(id, { contents: [{ uri: VIEW, mimeType: MIME, text: HTML, _meta: RESOURCE._meta }] });
    }
    case "prompts/list": return result(id, { prompts: [] });
    default: return failure(id, -32601, "Method not found");
  }
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-allow-headers": "content-type, accept, authorization, mcp-protocol-version, mcp-session-id, last-event-id",
  "access-control-expose-headers": "mcp-session-id",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } });
}

export async function mcp(request) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  // Stateless server: no server-to-client stream, no sessions to end.
  if (request.method !== "POST") return new Response("Method not allowed.\n", { status: 405, headers: { allow: "POST, OPTIONS", ...CORS } });
  let body;
  try { body = await request.json(); } catch { return json(failure(null, -32700, "Parse error"), 400); }
  if (Array.isArray(body)) {
    const out = body.map(answer).filter(Boolean);
    return out.length ? json(out) : new Response(null, { status: 202, headers: CORS });
  }
  const out = answer(body);
  return out ? json(out) : new Response(null, { status: 202, headers: CORS });
}

// ---------- resume where the reader left off (Charlie 12-21) ----------
// Every HTML page loaded in a frame (Sec-Fetch-Dest: iframe) saves its address in bookstream.global's storage, which
// the browser keeps per top-level site, so only pages read inside Claude count. /claude/ (the view's start page)
// sends the reader back there. The Liber reader keeps its own place inside a book.
const LAST = "bookstream:claude:last";
const HOME = "/paths/mastering-claude/";

export function resume() {
  const html = `<!doctype html><meta charset="utf-8"><title>Bookstream</title><meta name="robots" content="noindex">
<script>var p=null;try{p=localStorage.getItem(${JSON.stringify(LAST)})}catch(e){}
if(!p)p=new URLSearchParams(location.search).get("to");
location.replace(p&&p.charAt(0)==="/"&&p.charAt(1)!=="/"&&p.indexOf("/claude/")!==0?p:${JSON.stringify(HOME)});</script>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

const NOTE = `<script>(function(){var p=location.pathname+location.search+location.hash;try{localStorage.setItem(${JSON.stringify(LAST)},p)}catch(e){}` +
  `try{if(parent!==self)parent.postMessage({bookstream:"at",path:p},"*")}catch(e){}})()</script>`;

export function remember(request, response) {
  if (request.headers.get("sec-fetch-dest") !== "iframe" || request.method !== "GET" || response.status !== 200) return response;
  if (!/^text\/html/i.test(response.headers.get("content-type") || "") || new URL(request.url).pathname === "/claude/") return response;
  return new HTMLRewriter().on("head", { element(e) { e.append(NOTE, { html: true }); } }).transform(response);
}
