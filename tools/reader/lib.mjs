// What tools/reader/reader-tests.mjs and screens.mjs share: the five sample books, the three screens, a local copy of the
// site, and a look at the page as a reader sees it. Licence: MIT, The Liber contributors.
import { createServer } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { packLiber } from "../../books/write/lib/zipwrite.mjs";

export const { chromium } = createRequire(import.meta.url)("playwright");
export const BOOKS = resolve(dirname(fileURLToPath(import.meta.url)), "../../books");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".geojson": "application/geo+json", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };

export const SIZES = {
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  tablet: { viewport: { width: 1280, height: 800 }, hasTouch: true, isMobile: true },
  laptop: { viewport: { width: 1440, height: 900 } },
};
/* chapter: long enough to turn pages in, with a chapter after it. word: found in this chapter and in later ones. */
export const PLAIN = { name: "plain", slug: "the-life-of-lazarillo-de-tormes", chapter: 3, word: "master" };
export const POEMS = { name: "poetry", slug: "the-rime-of-the-ancient-mariner", chapter: 3, word: "ship" };
export const MAPPED = { name: "map", slug: "around-the-world-in-eighty-days", chapter: 6, word: "Suez" };
export const HEARD = { name: "read to me", slug: "a-christmas-carol", chapter: 2, word: "Marley" };
export const FACING = { name: "facing pages", slug: "lewis-and-clark", chapter: 5, word: "river" };
/* This chapter has a ♪, for the check that lays a sound beside it. */
export const TUNED = { ...FACING, name: "sounds", chapter: 4 };
/* Its French folds two of this chapter's paragraphs into one. */
export const EDITIONS = { name: "beside", slug: "around-the-world-in-eighty-days", chapter: 1, word: "Fogg" };
/* This chapter begins in one region and ends in another. */
export const COLORED = { name: "page color", slug: "the-wonderful-wizard-of-oz", chapter: 11, word: "spectacles" };
/* Several pictures share a page here, so some wait for a later one. */
export const PLATES = { name: "own picture", slug: "the-wonderful-wizard-of-oz", chapter: 4, word: "Dorothy" };
/* A note on two words of its chapter's title. */
export const TITLED = { name: "title notes", slug: "the-forsyte-saga", chapter: 22, word: "Jolyon" };
export const ALL = [PLAIN, POEMS, MAPPED, HEARD, FACING];

export const file = (book, more = 0) => `ch-${String(book.chapter + more).padStart(3, "0")}.html`;
export const must = (ok, why) => { if (!ok) throw new Error(why); };

/* ---------- the site: this repo's books, all with the reader under test ---------- */

/** A quiet stand-in for the recording, long enough to seek in: an 8-bit, 4 kHz WAV of the given seconds. */
function silence(seconds) {
  const rate = 4000, b = Buffer.alloc(44 + rate * seconds, 128);
  b.write("RIFF", 0); b.writeUInt32LE(36 + rate * seconds, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(rate * seconds, 40);
  return b;
}
const QUIET = silence(2400);
/** Answers a request for part of a recording, as players ask when they jump about in it. */
function sendPart(req, res, all) {
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || ""), from = range ? +range[1] : 0, to = range && range[2] ? +range[2] : all.length - 1;
  res.writeHead(range ? 206 : 200, { "Content-Type": "audio/wav", "Accept-Ranges": "bytes", "Content-Length": to + 1 - from,
    ...(range ? { "Content-Range": `bytes ${from}-${to}/${all.length}` } : {}) }).end(all.subarray(from, to + 1));
}
/** A book packed as a .liber, the way the store hands it out, but with an old reader inside. */
async function packed(slug) {
  const dir = join(BOOKS, slug), files = new Map();
  for (const e of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    const name = join(e.parentPath, e.name).slice(dir.length + 1).split(sep).join("/");
    if (e.isFile() && !/(^|\/)\./.test(name)) files.set(name, name === "liber.js" ? "/* the reader this book was saved with */" : new Uint8Array(readFileSync(join(dir, name))));
  }
  files.set("media/film.mp4", new Uint8Array(1000).map((x, i) => i % 251));   /* stands in for a film, to be asked for in parts */
  return Buffer.from(await packLiber(files));
}
export async function serve(reader) {
  const site = { reader, base: "", close: () => server.close() };
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let at = resolve(join(BOOKS, path));
    try {
      if (!at.startsWith(BOOKS + sep)) throw new Error("outside books/");
      if (path.endsWith("/")) at = join(at, "index.html");
      const slug = /^\/([\w-]+)\.liber$/.exec(path);
      if (path === "/recording.mp3") return sendPart(req, res, QUIET);
      let body = slug ? await packed(slug[1]) : path.endsWith("/liber.js") ? site.reader : await readFile(at);
      if (path.endsWith("/layers/audio.json")) body = body.toString().replace(/https:[^"]+\.mp3/g, "/recording.mp3");
      res.writeHead(200, { "Content-Type": TYPES[extname(at)] || "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  site.base = `http://127.0.0.1:${server.address().port}`;
  return site;
}

/* ---------- what a reader sees ---------- */

/** Everything the checks look at, read from the page itself (never from the reader's own variables). */
export const look = () => {
  const main = document.querySelector("main"), box = main.getBoundingClientRect();
  const seen = (n) => [...n.getClientRects()].some((r) => r.width && r.right > box.left + 1 && r.left < box.right - 1 && r.bottom > box.top + 1 && r.top < box.bottom - 1);
  const blocks = [...document.querySelectorAll("main p[id], main figure[id]")].filter((n) => n.getClientRects().length);
  const cut = blocks.filter((n) => n.nodeName === "P" && [...n.getClientRects()].some((r) => {
    const mid = (r.left + r.right) / 2;
    return mid > box.left && mid < box.right && (r.left < box.left - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 2);
  }));
  const count = /(\d+)(?:–\d+)? \/ (\d+)/.exec(document.querySelector(".page-count")?.textContent || "");
  return { file: location.pathname.split("/").pop(), all: blocks.map((n) => n.id), seen: blocks.filter(seen).map((n) => n.id),
    cut: cut.map((n) => n.id), page: count ? +count[1] : 0, pages: count ? +count[2] : 0 };
};
/** The reader has started, its tabs have come, and the page has stopped moving. */
export async function settled(p) {
  await p.waitForSelector(".lx-bar", { timeout: 15000 });
  await p.waitForFunction(() => document.querySelector(".lx-tabs") || document.documentElement.classList.contains("lx-scroll"), null, { timeout: 15000 });
  let last = "", same = 0;
  for (let i = 0; i < 60 && same < 3; i++) {
    const now = JSON.stringify(await p.evaluate(look));
    same = now === last ? same + 1 : 0; last = now;
    await p.waitForTimeout(100);
  }
  must(same >= 3, "the page never settled");
}
/** Nothing leaves this computer: a request to anywhere but the test site fails. */
export const stayHome = (context, site) => context.route((u) => u.origin !== site.base, (r) => r.abort());
