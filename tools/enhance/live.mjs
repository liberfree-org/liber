#!/usr/bin/env node
// After a release: does the story map have land on it, on the live site? Publishing swaps files on the way (it once gave 20
// ancient books the modern map style, and their maps showed points on empty sea), so only the live page can answer.
//   node tools/enhance/live.mjs <slug>…  [--shots <folder>]
// Opens each book's Places page as a stranger would and looks at how much of its map is land. It repeats nothing that
// tools/release-check/live.mjs does: run that first, it says whether the book is on sale at all.
// Exits 0 when every map has land, 1 when one doesn't, 3 when nothing broke but a map could not be tried from here.
// Licence: MIT, The Liber contributors.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { BOOKS, SIZES, chromium } from "../reader/lib.mjs";

const args = process.argv.slice(2), at = args.indexOf("--shots"), shots = at >= 0 ? args.splice(at, 2)[1] : "";
const site = process.env.LIBER_SITE || "https://bookstream.global";   // another address, to try the check itself
if (!args.length || args.some((s) => !existsSync(join(BOOKS, s, "book.json")))) { console.error("usage: node tools/enhance/live.mjs <slug>… [--shots <folder>]"); process.exit(2); }
if (shots) mkdirSync(shots, { recursive: true });

/* The map without its pins, labels, and buttons: what is left is the drawing itself. */
const BARE = ".maplibregl-map *:not(canvas, .maplibregl-canvas-container) { display: none !important }";

/** How much of a picture is not sea, and how much of it is its commonest color. Runs in an empty page. */
const measure = async ([png, sea]) => {
  const bits = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), c = new OffscreenCanvas(bits.width, bits.height).getContext("2d");
  c.drawImage(bits, 0, 0);
  const edge = 20,   /* the frame and its round corners */
     d = c.getImageData(edge, edge, bits.width - 2 * edge, bits.height - 2 * edge).data, seen = new Map();
  let dry = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (!sea.some((s) => Math.abs(s[0] - d[i]) + Math.abs(s[1] - d[i + 1]) + Math.abs(s[2] - d[i + 2]) < 18)) dry++;
    const k = d[i] << 16 | d[i + 1] << 8 | d[i + 2]; seen.set(k, (seen.get(k) || 0) + 1);
  }
  return { dry: dry / (d.length / 4), flat: Math.max(...seen.values()) / (d.length / 4) };
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const SEA = "#bfd3d6";   // the sea in books/read/map/liber-map.js; a style's own water colors are added to it

const browser = await chromium.launch();
/** { state: "ok" | "FAIL" | "??" | "-", text } */
async function look(slug) {
  const book = JSON.parse(readFileSync(join(BOOKS, slug, "book.json"), "utf8")), layer = (book.layers || []).find((l) => l.id === "places");
  if (!layer) return { state: "-", text: "the book has no map" };
  const ownMap = JSON.parse(readFileSync(join(BOOKS, slug, layer.file), "utf8")).basemap?.pmtiles;
  const context = await browser.newContext({ ...SIZES.laptop, serviceWorkers: "block", reducedMotion: "reduce" }), page = await context.newPage(), got = [];
  page.on("response", (r) => got.push([new URL(r.url()).pathname, r.status()]));
  const came = (path) => got.some(([p, status]) => p.endsWith(path.replace(/^\/?/, "/")) && status < 300);
  try {
    /* The plain modern coastline stands in while tiles are slow, and would hide a map whose own land never draws. */
    if (ownMap) await context.route("**/map/coast.geojson", (route) => route.abort());
    const r = await page.goto(`${site}/${slug}/places.html`, { timeout: 30000 }).catch(() => null);
    if (!r) return { state: "??", text: "the site does not answer from here" };
    if (r.status() !== 200) return { state: r.status() === 451 ? "??" : "FAIL", text: `the Places page answered ${r.status()}` };
    const { basemap = {} } = await page.evaluate((f) => fetch(f).then((x) => x.json()), layer.file);
    const box = page.locator(".maplibregl-map").first();
    await box.waitFor({ timeout: 20000 }).catch(() => { throw new Error("no map opens on the Places page"); });
    /* The book may open on its period map or on today's: the story's own map is the Then view. */
    const then = page.locator(".lx-period-ctrl button", { hasText: /^Then$/ });
    if (await then.count() && await then.first().getAttribute("aria-pressed") !== "true") await then.first().click();
    await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
    if (shots) await box.screenshot({ path: join(shots, `${slug}.png`) });
    await page.addStyleTag({ content: BARE });
    const style = basemap.style || "map/basemap.json";
    const layers = basemap.pmtiles ? await page.evaluate((f) => fetch(f).then((x) => (x.ok ? x.json() : [])).catch(() => []), style) : [];
    const water = layers.filter((l) => l.type === "fill" && ["water", "lakes"].includes(l["source-layer"])).map((l) => l.paint?.["fill-color"]).filter((c) => /^#[0-9a-f]{6}$/i.test(c));
    let seen;
    for (let n = 0; n < 8; n++) {   /* tiles come in and fade in: look until there is land */
      await page.waitForTimeout(1000);
      const png = (await box.screenshot()).toString("base64"), blank = await context.newPage();
      seen = await blank.evaluate(measure, [png, [SEA, ...water].map(rgb)]); await blank.close();
      if (seen.dry > 0.01 && seen.flat < 0.995) break;
    }
    if (basemap.pmtiles && !came(basemap.pmtiles)) return { state: "FAIL", text: "the book's own map tiles did not load" };
    if (basemap.pmtiles && !layers.length) return { state: "FAIL", text: `the map style the book names (${style}) is not on the site` };
    if (seen.dry <= 0.01) return { state: "FAIL", text: "no land: the places stand on bare sea (does the map style fit the tiles?)" };
    if (seen.flat >= 0.995 && seen.dry > 0.01) return { state: "FAIL", text: "the map is one flat color: nothing is drawn" };
    return { state: "ok", text: `land covers ${Math.round(seen.dry * 100)}% of the map` };
  } catch (e) { return { state: "FAIL", text: e.message.split("\n")[0] }; } finally { await context.close(); }
}

const states = [], queue = [...args];
await Promise.all([1, 2, 3].map(async () => { for (let s; (s = queue.shift());) {
  let r = await look(s);
  if (r.state === "FAIL" || r.state === "??") r = await look(s);   // once more: a slow tile is not a missing coast
  states.push(r.state); console.log(`${r.state.padEnd(5)}${s}: ${r.text}`);
} }));
await browser.close();
process.exit(states.includes("FAIL") ? 1 : states.includes("??") ? 3 : 0);
