// Makes Liber book covers: books/<slug>/images/cover.jpg (1200 x 1800) plus store copies (400/600/900, JPEG + WebP)
// in store/site/covers/<slug>.jpg (tiles, Book of the Day, OPDS thumbnails).
//
// Three styles, as a progressive fallback (Charlie, 11 Dec):
//   A "gallery"  full-bleed painting with a cream title band. Used when the art is a painting at
//                least 1000 px wide (every Standard Ebooks cover crop is 1400 x 2100).
//   B "framed"   cream paper, double rule, the art in a framed window. For engravings, small
//                scans, or when catalog/covers.json says "style": "framed".
//   C "type"     colour field and title, no art. When there is no art we may use.
// Type is EB Garamond (OFL, vendored in ./fonts). The ink colour comes from the art, so every cover differs.
//
// Where the art comes from, first match wins:
//   1. catalog/covers.json entry for the slug (a book's own period illustration, a chosen painting)
//   2. Standard Ebooks books: the public-domain painting SE chose (their CC0 crop of it), credited
//      from the SE colophon
//   3. none: type-only cover
// The credit goes into book.json as "coverArt" ({ title, artist, year, source, licence }).
//
// Usage:  node tools/covers/make-covers.mjs [slug ...] [--all] [--force] [--type-only]
//   --all        every book folder in books/ that has a book.json
//   --force      remake covers that already exist
//   --type-only  ignore art (fallback style only)
// Needs Playwright (dev only). Network only for art not yet in the cache (catalog/covers-cache/, gitignored).
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const booksDir = join(root, "books");
const cache = join(root, "catalog", "covers-cache");
const storeCovers = join(root, "store", "site", "covers");
mkdirSync(cache, { recursive: true });
mkdirSync(storeCovers, { recursive: true });

const args = process.argv.slice(2);
const force = args.includes("--force");
const typeOnly = args.includes("--type-only");
let slugs = args.filter((a) => !a.startsWith("--"));
if (args.includes("--all")) slugs = readdirSync(booksDir).filter((d) => existsSync(join(booksDir, d, "book.json")));
if (!slugs.length) { console.error("usage: node tools/covers/make-covers.mjs <slug ...> | --all [--force] [--type-only]"); process.exit(2); }

const crops = join(root, "catalog", "cover-crops.json");
const cropMap = existsSync(crops) ? JSON.parse(readFileSync(crops, "utf8")) : { about: "Where Standard Ebooks' cover crop sits in the full scan (cover.source.*), found by tools/covers/art.py locate. Lets covers be cut from the original scan at full resolution.", books: {} };
const py = (...a) => JSON.parse(execFileSync("python3", [join(here, "art.py"), ...a.map(String)], { encoding: "utf8", maxBuffer: 1 << 26 }));
const overrides = existsSync(join(root, "catalog", "covers.json")) ? JSON.parse(readFileSync(join(root, "catalog", "covers.json"), "utf8")).books : {};

// ---------- art lookup ----------
const SE_RAW = (repo, path) => `https://raw.githubusercontent.com/standardebooks/${repo}/master/${path}`;
async function fetchTo(url, dest, quiet = false) {
  if (existsSync(dest)) return true;
  const r = await fetch(url);
  if (!r.ok) { if (!quiet) console.warn(`  could not fetch ${url}: ${r.status}`); return false; }
  writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
  return true;
}
const clean = (s) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").replace(/⁠/g, "").trim();

async function findArt(slug, book) {
  if (typeOnly) return null;
  const o = overrides[slug];
  if (o === null || o?.art === null) return null; // explicitly type-only
  if (o?.art) {
    const file = o.art.file ? join(root, o.art.file) : join(cache, slug + "-art" + (o.art.url.match(/\.(jpe?g|png)$/i)?.[0] || ".jpg"));
    if (!o.art.file && !(await fetchTo(o.art.url, file))) return null;
    return { file, credit: o.art.credit, kind: o.art.kind, layout: o.layout || {} };
  }
  const m = String(book.source || "").match(/standardebooks\.org\/ebooks\/(.+?)\/?$/);
  if (!m) return null;
  const repo = m[1].replace(/\//g, "_");
  const file = join(cache, slug + "-se.jpg");
  if (!(await fetchTo(SE_RAW(repo, "images/cover.jpg"), file))) return null;
  // SE's cover.jpg is a 1400 x 2100 re-encode, often upscaled from a smaller scan. Cut from the
  // original scan (cover.source.*) instead, at the same spot, when we can find it.
  let src = file, rect = null;
  for (const ext of ["jpg", "png"]) {
    const sf = join(cache, `${slug}-se-source.${ext}`);
    if (!(await fetchTo(SE_RAW(repo, `images/cover.source.${ext}`), sf, true))) continue;
    rect = cropMap.books[slug]?.rect || py("locate", file, sf)?.rect || null;
    if (rect) { src = sf; cropMap.books[slug] = { rect }; }
    else console.warn(`  ${slug}: could not place SE's crop in its source scan; using the crop`);
    break;
  }
  const colophonFile = join(cache, slug + "-se-colophon.xhtml");
  if (!(await fetchTo(SE_RAW(repo, "src/epub/text/colophon.xhtml"), colophonFile))) return null;
  const c = clean(readFileSync(colophonFile, "utf8"));
  const hit = c.match(/cover page is adapted from (.+?), a painting completed (?:in |circa |in the )?(.+?) by (.+?)\.\s+The cover/);
  if (!hit) { console.warn(`  ${slug}: no painting credit in SE colophon; using type-only`); return null; }
  return {
    file: src, rect, layout: o?.layout || {},
    credit: {
      title: hit[1], artist: hit[3], year: hit[2].replace(/^(circa )/, "c. "),
      source: `https://standardebooks.org/ebooks/${m[1]}`,
      licence: "public-domain",
      note: "Painting in the public domain; crop by Standard Ebooks, released CC0.",
    },
  };
}

// ---------- title layout ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function titleHtml(title) {
  // "Pride and Prejudice" -> Pride / and / Prejudice ; "The Iliad" -> The / Iliad (small italic connectors)
  const t = title.trim();
  const and = t.match(/^(\S+(?: \S+)?) (and|or) (\S+(?: \S+)?)$/i);
  if (and && t.length <= 26) return `<span class="w">${esc(and[1])}</span> <i>${esc(and[2])}</i> <span class="w">${esc(and[3])}</span>`;
  const the = t.match(/^(The|A|An) (.+)$/);
  if (the) return `<i>${esc(the[1])}</i> <span class="w">${esc(the[2])}</span>`;
  return `<span class="w">${esc(t)}</span>`;
}
const authorOf = (b) => (b.authors || []).filter((a) => !a.role || a.role === "author").map((a) => a.name).join(" & ") || "";

const FONT = (f) => pathToFileURL(join(here, "fonts", f)).href;
const page = (book, art) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:G;src:url(${FONT("ebg-regular.ttf")})}
@font-face{font-family:G;font-style:italic;src:url(${FONT("ebg-italic.ttf")})}
@font-face{font-family:G;font-weight:600;src:url(${FONT("ebg-semibold.ttf")})}
html,body{margin:0}body{font-family:G;-webkit-font-smoothing:antialiased}
.cv{width:600px;height:900px;position:relative;overflow:hidden;--c:#5a3a2a}
.cv.b{background:#f4ede1;color:#2b2118;text-align:center}
.b .r1{position:absolute;inset:26px;border:3px solid var(--c)}.b .r2{position:absolute;inset:40px;border:1px solid var(--c)}
.b .win{position:absolute;left:90px;right:90px;top:84px;height:450px;background-size:100% 100%;border:1px solid var(--c);box-shadow:0 0 0 8px #f4ede1,0 0 0 9px var(--c)}
.b .win.oval{border-radius:50%}
.b .tb{position:absolute;top:556px;left:60px;right:60px;height:190px;display:flex;flex-direction:column;justify-content:center}
.b .au{position:absolute;top:762px;width:100%;font-size:23px;letter-spacing:7px;text-transform:uppercase}
.b .mk{position:absolute;top:818px;width:100%;font-size:14px;letter-spacing:8px;color:var(--c)}
h1{font-weight:400;line-height:1.02;margin:0}
h1 .w{display:block;text-wrap:balance}h1 i{display:block;font-size:.5em;color:var(--c);line-height:1.15}
.cv.a{background:#222}.a .art{position:absolute;left:0;top:0;width:600px;height:616px;background:var(--img) 0 0/100% 100% no-repeat}
.a .band{position:absolute;left:0;right:0;bottom:0;height:290px;background:rgba(250,245,235,.97);border-top:6px solid var(--c);text-align:center;color:#2b2118}
.a .tb{position:absolute;top:26px;left:40px;right:40px;height:150px;display:flex;flex-direction:column;justify-content:center}
.a h1{font-weight:600;text-wrap:balance}.a h1 .w,.a h1 i{display:inline;font-size:1em;color:inherit;font-style:normal;line-height:inherit}
.a .au{position:absolute;top:196px;width:100%;font-size:23px;letter-spacing:7px;text-transform:uppercase;color:var(--c);padding:0 40px;box-sizing:border-box}
.a .mk{position:absolute;bottom:20px;width:100%;font-size:14px;letter-spacing:8px;color:#8a7a68}
.cv.c{background:var(--c);color:#f7f0e3;text-align:center}
.c .r1{position:absolute;inset:30px;border:1.5px solid rgba(247,240,227,.6)}
.c .orn{position:absolute;top:150px;width:100%;font-size:60px;opacity:.85}
.c .tb{position:absolute;top:250px;left:70px;right:70px;height:330px;display:flex;flex-direction:column;justify-content:center}
.c h1 i{color:inherit;opacity:.8}
.c .ln{position:absolute;top:620px;left:250px;width:100px;border-top:1.5px solid rgba(247,240,227,.7)}
.c .au{position:absolute;top:655px;width:100%;font-size:25px;letter-spacing:8px;text-transform:uppercase;padding:0 60px;box-sizing:border-box}
.c .mk{position:absolute;bottom:62px;width:100%;font-size:14px;letter-spacing:8px;opacity:.7}
</style></head><body>
${art?.style === "gallery"
  ? `<div class="cv a" id="cv"><div class="art" style="--img:url(${pathToFileURL(art.box).href})"></div>
  <div class="band"><div class="tb"><h1>${titleHtml(book.title)}</h1></div><div class="au">${esc(authorOf(book))}</div><div class="mk">LIBER</div></div></div>`
  : art
  ? `<div class="cv b" id="cv"><div class="r1"></div><div class="r2"></div>
  <div class="win ${art.layout.shape === "oval" ? "oval" : ""}" style="background-image:url(${pathToFileURL(art.box).href})"></div>
  <div class="tb"><h1>${titleHtml(book.title)}</h1></div><div class="au">${esc(authorOf(book))}</div><div class="mk">LIBER</div></div>`
  : `<div class="cv c" id="cv"><div class="r1"></div><div class="orn">❦</div>
  <div class="tb"><h1>${titleHtml(book.title)}</h1></div><div class="ln"></div><div class="au">${esc(authorOf(book))}</div><div class="mk">LIBER</div></div>`}
<script>
// Ink colour from the art: mean of the darker, more saturated pixels, darkened until it reads on cream.
window.ink = async (src, fallbackSeed) => {
  const hsl = (h, s, l) => "hsl(" + h + "," + s + "%," + l + "%)";
  if (!src) { let h = 7; for (const ch of fallbackSeed) h = (h * 31 + ch.charCodeAt(0)) % 360; return hsl(h, 32, 24); }
  const img = new Image(); img.src = src; await img.decode();
  const cv = document.createElement("canvas"); cv.width = 60; cv.height = 90;
  const x = cv.getContext("2d"); x.drawImage(img, 0, 0, 60, 90);
  const d = x.getImageData(0, 0, 60, 90).data; let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i+1], d[i+2]), mn = Math.min(d[i], d[i+1], d[i+2]);
    const sat = mx ? (mx - mn) / mx : 0; if (mx < 200 && sat > 0.2) { r += d[i]; g += d[i+1]; b += d[i+2]; n++; } }
  if (n < 50) return "#4a3a30"; // monochrome engraving: warm ink
  r /= n; g /= n; b /= n; const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, l = (mx + mn) / 2;
  let h = 0; const dd = mx - mn; if (dd) { const R = r/255, G = g/255, B = b/255;
    h = mx === R ? ((G - B) / dd) % 6 : mx === G ? (B - R) / dd + 2 : (R - G) / dd + 4; h = Math.round(h * 60 + 360) % 360; }
  const s = dd ? Math.min(55, Math.round(100 * dd / (1 - Math.abs(2 * l - 1)))) : 0;
  return hsl(h, Math.max(20, s), 26);
};
// Shrink the title until it fits its box.
window.fit = () => { const box = document.querySelector(".tb"), h = box.querySelector("h1");
  let size = document.querySelector(".cv.c") ? 84 : document.querySelector(".cv.a") ? 60 : 64; h.style.fontSize = size + "px";
  while ((h.scrollHeight > box.clientHeight || h.scrollWidth > box.clientWidth) && size > 30) h.style.fontSize = (size -= 2) + "px";
  const au = document.querySelector(".au"); let a = 23; while (au.scrollWidth > au.clientWidth + 1 && a > 14) au.style.fontSize = (a -= 1) + "px"; };
</script></body></html>`;

// ---------- render ----------
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
// Rendered once at 3x (1800 x 2700); art.py then makes every size from that one picture.
const SCALE = 3;
const ctx = await browser.newContext({ viewport: { width: 600, height: 900 }, deviceScaleFactor: SCALE });
const p = await ctx.newPage();
const tmp = join(cache, "_page.html");
writeFileSync(tmp, "<!doctype html><title>x</title>"); await p.goto(pathToFileURL(tmp).href);
let made = 0;
for (const slug of slugs) {
  const dir = join(booksDir, slug), bj = join(dir, "book.json");
  if (!existsSync(bj)) { console.warn(`skip ${slug}: no book.json`); continue; }
  const book = JSON.parse(readFileSync(bj, "utf8"));
  const dest = join(dir, "images", "cover.jpg");
  if (existsSync(dest) && !force) { console.log(`kept    ${slug}`); continue; }
  const art = await findArt(slug, book);
  if (art) {
    const r = await p.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); return [i.naturalWidth, i.naturalHeight]; }, pathToFileURL(art.file).href).catch(() => [0, 0]);
    // Gallery needs a painting; size is judged on the part we show (SE crops: the rect in the scan).
    const shownW = art.rect ? art.rect[2] - art.rect[0] : r[0];
    art.style = art.layout.style || (art.kind === "illustration" || (shownW < 1000 && !art.rect) || r[0] < 600 ? "framed" : "gallery");
    // Cut the art for its box at render resolution (one Lanczos resize, no browser scaling).
    const [bw, bh] = art.style === "gallery" ? [600, 616] : [420, 450];
    const pos = String(art.layout.position || "").match(/(\d+)%\s*$/);
    const focus = art.layout.focus || [0.5, pos ? +pos[1] / 100 : art.style === "gallery" ? 0.4 : 0.3];
    art.box = join(cache, `_${slug}-box.png`);
    const used = py("prep", art.file, art.box, bw * SCALE, bh * SCALE, ...(art.rect || []), ...(art.rect ? focus : [0, 0, r[0], r[1], ...focus]));
    art.detail = used.sourcePxPerPx;
  }
  writeFileSync(tmp, page(book, art));
  await p.goto(pathToFileURL(tmp).href);
  await p.evaluate(() => document.fonts.ready);
  const ink = art?.layout.ink || await p.evaluate(([src, seed]) => window.ink(src, seed), [art ? "data:image/png;base64," + readFileSync(art.box).toString("base64") : null, slug]);
  await p.evaluate((c) => { document.getElementById("cv").style.setProperty("--c", c); window.fit(); }, ink);
  mkdirSync(join(dir, "images"), { recursive: true });
  const png = join(cache, `_${slug}-render.png`);
  await p.locator("#cv").screenshot({ path: png, type: "png" });
  // Book cover 1200 x 1800; store: 400/600/900 wide, JPEG + WebP (600 JPEG is the OPDS thumbnail).
  py("encode", png, dest, storeCovers, slug);
  // book.json: cover + credit (key order kept; cover goes where it was or after "source")
  const next = {};
  for (const [k, v] of Object.entries(book)) {
    if (k === "cover" || k === "coverArt") continue;
    next[k] = v;
    if (k === "source") { next.cover = "images/cover.jpg"; next.coverArt = art ? art.credit : null; }
  }
  if (!next.cover) { next.cover = "images/cover.jpg"; next.coverArt = art ? art.credit : null; }
  writeFileSync(bj, JSON.stringify(next, null, 2) + "\n");
  // Title page shows the cover; the old SVG cover goes.
  const idx = join(dir, "index.html");
  if (existsSync(idx)) {
    let h = readFileSync(idx, "utf8");
    const img = `<img class="cover" src="images/cover.jpg" width="1200" height="1800" alt="${esc(book.title)}, by ${esc(authorOf(book))}">`;
    if (/<img class="cover"[^>]*>/.test(h)) h = h.replace(/<img class="cover"[^>]*>/, img);
    else h = h.replace(/(<header class="book-head">\n?)/, `$1  ${img}\n`);
    writeFileSync(idx, h);
  }
  if (existsSync(join(dir, "images", "cover.svg"))) rmSync(join(dir, "images", "cover.svg"));
  console.log(`made    ${slug}  ${art ? `${art.style}: ${art.credit.artist}, ${art.credit.title} (detail ${art.detail} src px/px)` : "type only"}  ink ${ink}`);
  made++;
}
await browser.close();
writeFileSync(crops, JSON.stringify(cropMap, null, 2) + "\n");
console.log(`${made} cover(s) made. Repack changed books: python3 tools/liber-pack.py books/<slug>`);
