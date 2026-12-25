#!/usr/bin/env node
// Writes the parts every liberfree.org page shares: icons, share preview, stylesheet, header and footer.
//   node tools/site/build.mjs           write them into the pages
//   node tools/site/build.mjs --check   change nothing; fail if a page is out of date (GitHub runs this)
// A page keeps its own <title>, description and content. Between <!-- site:NAME --> and <!-- /site:NAME -->
// everything comes from here, so change it here, never in the page.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WINNERS, awardParts, awardShare, badge } from "./award.mjs";

const books = join(dirname(fileURLToPath(import.meta.url)), "../../books"), check = process.argv.includes("--check");
const HOME = "https://liberfree.org/", CODE = "https://github.com/liberfree-org/liber";

/** Every site page, and the header link it belongs under. The reader at /read/ is an app that works
 *  offline with its own look, so it takes only the head. */
export const PAGES = {
  "": "", "authors/": "authors/", "award/": "authors/", "award/rules/": "authors/", "award/enter/": "authors/", "award/winners/": "authors/", "award/judges/": "authors/", "badge/": "", "check/": "write/", "components/": "", "extensions/": "", "plugin/": "write/", "spec/": "spec/", "stores/": "",
  "write/": "write/", "write/guide/": "write/", "read/": null,
  "help/": "help/", "help/basics/": "help/", "help/iphone/": "help/", "help/android/": "help/", "help/computer/": "help/", "help/e-readers/": "help/",
};
const NAV = [["read/", "Read"], ["write/", "Write"], ["authors/", "Authors"], ["spec/", "Spec"], ["help/", "Help"]];
const FOOT = [["/check/", "Check a book"], ["/plugin/", "Claude plugin"], ["/extensions/", "Extensions"], ["/award/", "The Liber Award"], ["/components/", "Components"], ["/stores/", "Add a store"],
  [CODE, "GitHub"], [CODE + "/discussions", "Discuss"]];

// The standard paragraph on what Liber is, word for word everywhere (approved by Charlie, 2026-12-25). Start keeps a copy in dossiers/liber.md.
const ABOUT = "Liber is an open book format made of web pages. A Liber book opens in any browser, with no app and no account. Readers can send a friend a link to any sentence. Maps, notes, pictures and audio wait one tap away, so the page stays clean. Nothing is locked: readers keep the book for good, and authors keep their rights, set the price and sell it anywhere.";
const ABOUT_ON = { "": ' class="lede"', "authors/": "", "award/": "" };

const link = ([href, name], here) => `<a href="${href}"${here ? ' aria-current="true"' : ""}>${name}</a>`;

function parts(path, section, title, description) {
  const app = section === null, share = awardShare[path] || { src: "site/share.png", alt: "Liber. Free the book." };
  return {
    ...(path in ABOUT_ON ? { about: `<p${ABOUT_ON[path]}>${ABOUT}</p>` } : {}),
    head: [
      ...(app ? [] : ['<link rel="icon" href="/read/icon.svg" type="image/svg+xml">', '<link rel="apple-touch-icon" href="/read/apple-touch-icon.png">']),
      // Bookstream serves the reader page too, so that page names no address of its own.
      ...(app ? [] : [`<link rel="canonical" href="${HOME}${path}">`, `<meta property="og:url" content="${HOME}${path}">`]),
      '<meta property="og:site_name" content="Liber">', '<meta property="og:type" content="website">',
      `<meta property="og:title" content="${title}">`, `<meta property="og:description" content="${description}">`,
      `<meta property="og:image" content="${HOME}${share.src}">`, `<meta property="og:image:alt" content="${share.alt}">`, '<meta name="twitter:card" content="summary_large_image">',
      ...(app ? [] : ['<link rel="stylesheet" href="/site/site.css">', '<script defer src="/_vercel/insights/script.js"></script>']),
    ].join("\n"),
    header: `<header class="site-head"><a class="brand" href="/">LIBER</a>\n<nav aria-label="Site">${NAV.map((n) => link(["/" + n[0], n[1]], n[0] === section)).join("")}</nav></header>`,
    footer: `<footer class="site-foot">\n<nav aria-label="More">${FOOT.map((n) => link(n, n[0] === "/" + path)).join("")}</nav>
<p>Liber is an open book format. Code MIT, words CC BY 4.0, The Liber contributors. We count visits without cookies or personal data.</p>\n</footer>`,
  };
}

let stale = 0;
for (const [path, section] of Object.entries(PAGES)) {
  const file = join(books, path, "index.html"), old = readFileSync(file, "utf8");
  const need = (re, what) => { const m = re.exec(old); if (!m) throw new Error(`books/${path}index.html has no ${what}`); return m[1]; };
  const p = { ...awardParts[path], ...parts(path, section, need(/<title>([^<]+)<\/title>/, "title"), need(/<meta name="description" content="([^"]+)">/, "description")) };
  let html = old;
  for (const k of section === null ? ["head"] : Object.keys(p)) {
    const re = new RegExp(`<!-- site:${k} -->[^]*?<!-- /site:${k} -->`);
    if (!re.test(html)) throw new Error(`books/${path}index.html has no <!-- site:${k} --> part`);
    html = html.replace(re, () => `<!-- site:${k} -->\n${p[k]}\n<!-- /site:${k} -->`);
  }
  if (html === old) continue;
  stale++;
  if (check) console.error(`books/${path}index.html is out of date`); else { writeFileSync(file, html); console.log(`books/${path}index.html`); }
}
for (const w of WINNERS) {
  const file = join(books, `award/badge-${w.month}.svg`), svg = badge(w);
  if (!existsSync(join(books, `award/${w.month}.png`))) { console.error(`books/award/${w.month}.png is missing. Run: node tools/site/award-share.mjs ${w.month}`); process.exitCode = 1; }
  if (existsSync(file) && readFileSync(file, "utf8") === svg) continue;
  stale++;
  if (check) console.error(`${file} is out of date`); else writeFileSync(file, svg);
}
if (check && stale) { console.error("Run: node tools/site/build.mjs"); process.exit(1); }
console.log(check ? `${Object.keys(PAGES).length} site pages are up to date` : `${stale} pages written`);
