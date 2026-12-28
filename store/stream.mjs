// What a book's folder becomes when Bookstream streams it: the same book, plus the newest map code, a Home Screen manifest
// and the store's scripts on every page. Shared by build.mjs (our books) and publish-outside.mjs (books by other authors).
import { readFileSync, writeFileSync, cpSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const SYNC = '<script defer src="/shelf/sync.js"></script>';
// Bookstream's free account (quotes, notes backup and sharing): Bookstream pages only, never in book sources or .liber files.
const ACCOUNT = '<script defer src="/account.js"></script>';
// Adds one to the book's daily total (store/worker/count.js): a book page opened, its /books/ page opened, or a shared line
// opened (the reader fires liber:shared-open). Sends the book and the kind, nothing about the reader. Automated browsers
// (navigator.webdriver: our own site tests) aren't counted. Bookstream pages only, never in book sources or .liber files.
export const COUNT = '<script>(function(){if(navigator.webdriver)return;var p=location.pathname.split("/"),s=p[1]==="books";' +
  'function c(k){try{navigator.sendBeacon("/api/count",JSON.stringify({slug:s?p[2]:p[1],kind:k}))}catch(e){}}c(s?"store":"read");' +
  'document.addEventListener("liber:shared-open",function(e){c(e.detail&&e.detail.kind==="quote"?"share_quote":"share_paragraph")})})()</script>';

// The map code every book's map/ folder should carry (the queue copies the same template into new books).
export const mapTemplate = (booksDir) => join(booksDir, "around-the-world-in-eighty-days", "map");
export const MAP_CODE = ["liber-map.js", "basemap.json"];
// ---------- Home Screen ----------
// "Add to Home Screen" saves the page that is open, and every chapter is its own page. Without a manifest, iOS
// keeps the app to that one address: turning to the next chapter drops into a browser sheet with Safari's
// toolbar along the bottom. Each book's manifest opens the book's contents page and claims the whole site
// (scope "/"), so chapters, other books and the store all stay full screen; the contents page then goes
// straight on to where the reader stopped (the place liber.js keeps under "liber:/<slug>/place").
const appManifest = (b) => ({
  name: `${b.title} · Bookstream`,
  short_name: b.title,
  id: `/${b.slug}/`,
  start_url: `/${b.slug}/?app=1`,
  scope: "/",
  display: "standalone",
  background_color: "#fbf8f2",
  theme_color: "#fbf8f2",
  icons: [{ src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
});
const RESUME = `<script>(function(){try{if(!/[?&]app=1/.test(location.search))return;` +
  `var p=JSON.parse(localStorage.getItem("liber:"+location.pathname.replace(/[^/]*$/,"")+"place")||"null");` +
  `if(p&&/^ch-[0-9]+\\.html$/.test(p.file))location.replace(p.file);}catch(e){}})();</script>`;
const homeScreen = (b, f) => [
  '<link rel="manifest" href="manifest.json">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  `<meta name="apple-mobile-web-app-title" content="${esc(appManifest(b).short_name)}">`,
  '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
  ...(f === "index.html" ? [RESUME] : []),
].join("\n");

// b: { slug, title }. Copies booksDir/<slug> to dist/<slug>, ready to upload.
export function streamBook(b, booksDir, dist) {
  const out = join(dist, b.slug);
  cpSync(join(booksDir, b.slug), out, { recursive: true });
  // Every story map runs the newest map code and style, even in a book copied before a map fix landed.
  for (const f of MAP_CODE) if (existsSync(join(out, "map", f))) cpSync(join(mapTemplate(booksDir), f), join(out, "map", f));
  // A book saved to the Home Screen opens as an app (see homeScreen above).
  writeFileSync(join(out, "manifest.json"), JSON.stringify(appManifest(b), null, 2) + "\n");
  // Daily totals (COUNT) and sync on the streamed pages only; book sources and .liber files stay script-free.
  for (const f of readdirSync(out)) {
    if (!f.endsWith(".html")) continue;
    const p = join(out, f);
    // Sync across devices (only does anything once the reader has paired this device; see books/read/sync.js).
    writeFileSync(p, readFileSync(p, "utf8").replace("</head>", COUNT + "\n" + SYNC + "\n" + ACCOUNT + "\n" + homeScreen(b, f) + "\n</head>"));
  }
}
