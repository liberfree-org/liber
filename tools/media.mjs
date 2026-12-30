#!/usr/bin/env node
// Pictures, plates, covers, map tiles, narration audio (mp3, m4a) and film clips (mp4) live in Cloudflare R2 (bucket liber-media),
// stored by fingerprint: sha256/ab/abcdef….jpg. Git keeps a small manifest per folder,
// .media.json, that maps each file to its fingerprint. Files there never change and are
// never deleted, so every version stays available and duplicates collapse.
//
//   node tools/media.mjs pull   [--all | <folder>…]   fetch missing files (public, no keys); --all skips the raw
//                                                     sources in tools/ unless you add --sources
//   node tools/media.mjs push   [--all | <folder>…]   fingerprint local files, upload new ones,
//                                                     update .media.json (needs R2 keys)
//   node tools/media.mjs index  [--all | <folder>…]   update .media.json only (no upload)
//   node tools/media.mjs verify [--all | <folder>…] [--remote]
//                                                     local files match their manifest;
//                                                     --remote also checks every file is in R2, and that
//                                                     audio is served with its audio type and byte ranges
//   node tools/media.mjs files  [--all | <folder>…]   print media paths on disk
//   node tools/media.mjs stage  [--all | <folder>…]   git add -f new or changed media files (a PR's first push)
//   node tools/media.mjs drop   [--all | <folder>…]   after the "Media to R2" check uploaded them: index,
//                                                     git rm --cached every media file, stage the manifests
//   node tools/media.mjs tracked [--all | <folder>…]  list media files git still tracks (exit 1 if any)
//
// MEDIA_CACHE=<dir> keeps a copy of every pulled file by fingerprint (CI caches it between runs).
//
// Folders: every book folder (books/<slug>/ with book.json), books/tiles, store/site/covers, and every
// tools/<name>/ folder that holds raw sources (plates, scans): one with a .media.json or any media file.
// Keys for push: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY (GitHub secrets).
// MEDIA_BASE overrides the public address (default https://media.bookstream.cloud).

import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const MEDIA_BASE = (process.env.MEDIA_BASE || "https://media.bookstream.cloud").replace(/\/$/, "");
export const BUCKET = "liber-media";
export const MANIFEST = ".media.json";
export const MEDIA_EXT = /\.(jpe?g|png|webp|gif|avif|pmtiles|mp3|m4a|mp4)$/i;
export const AUDIO_EXT = /\.(mp3|m4a|mp4)$/i;   /* streamed (narration, film clips): checked for type and byte ranges */
export const TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif", pmtiles: "application/vnd.pmtiles", mp3: "audio/mpeg", m4a: "audio/mp4", mp4: "video/mp4" };

/** Every folder that keeps a media manifest, relative to the repo root. Served folders (books, tiles, covers)
 *  always; raw sources in tools/<name>/ (plates, scans) only with { sources: true }, so builds never pull them. */
export function mediaFolders(root = ROOT, { sources = false } = {}) {
  const out = [];
  const books = join(root, "books");
  for (const d of readdirSync(books).sort()) {
    if (existsSync(join(books, d, "book.json"))) out.push(join("books", d));
  }
  if (existsSync(join(books, "tiles"))) out.push(join("books", "tiles"));
  if (existsSync(join(root, "store", "site", "covers"))) out.push(join("store", "site", "covers"));
  const tools = join(root, "tools");
  if (sources && existsSync(tools)) {
    for (const e of readdirSync(tools, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (!e.isDirectory() || e.name.startsWith(".") || e.name === "node_modules") continue;
      const d = join(tools, e.name);
      if (existsSync(join(d, MANIFEST)) || walk(d).length) out.push(join("tools", e.name));
    }
  }
  return out;
}

const walk = (dir, base = dir, acc = []) => {
  if (!existsSync(dir)) return acc;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, base, acc);
    else if (e.isFile() && MEDIA_EXT.test(e.name)) acc.push(relative(base, p).split(sep).join("/"));
  }
  return acc.sort();
};

export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
export const keyFor = (hash, path) => `sha256/${hash.slice(0, 2)}/${hash}${extname(path).toLowerCase()}`;
export const urlFor = (hash, path) => `${MEDIA_BASE}/${keyFor(hash, path)}`;

export function readManifest(folder) {
  const f = join(folder, MANIFEST);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).files || {} : {};
}

export function writeManifest(folder, files) {
  const sorted = Object.fromEntries(Object.keys(files).sort().map((k) => [k, files[k]]));
  const body = JSON.stringify({ about: "Media for this folder, stored by sha256 in liber-media. Fetch with: node tools/media.mjs pull " + relative(ROOT, folder).split(sep).join("/"), files: sorted }, null, 1) + "\n";
  const f = join(folder, MANIFEST);
  if (!existsSync(f) || readFileSync(f, "utf8") !== body) { writeFileSync(f, body); return true; }
  return false;
}

/** Local media merged over the manifest. A file missing locally keeps its entry (it just isn't pulled). */
export function indexFolder(folder) {
  const files = { ...readManifest(folder) };
  for (const p of walk(folder)) files[p] = sha256(readFileSync(join(folder, p)));
  return files;
}

// ---- R2 (S3 API), signed with AWS Signature Version 4 ------------------------------------
const hmac = (k, s) => createHmac("sha256", k).update(s).digest();
function s3(method, key, body, headers = {}) {
  const acct = process.env.R2_ACCOUNT_ID, id = process.env.R2_ACCESS_KEY_ID, secret = process.env.R2_SECRET_ACCESS_KEY;
  if (!acct || !id || !secret) throw new Error("push needs R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY");
  const host = `${acct}.r2.cloudflarestorage.com`;
  const path = `/${BUCKET}/${key.split("/").map(encodeURIComponent).join("/")}`;
  const now = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = now.slice(0, 8);
  const payload = body ? sha256(body) : sha256("");
  const h = { ...headers, host, "x-amz-content-sha256": payload, "x-amz-date": now };
  const names = Object.keys(h).map((k) => k.toLowerCase()).sort();
  const lower = Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));
  const canonical = [method, path, "", ...names.map((n) => `${n}:${lower[n]}`), "", names.join(";"), payload].join("\n");
  const scope = `${day}/auto/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", now, scope, sha256(canonical)].join("\n");
  const kSign = hmac(hmac(hmac(hmac("AWS4" + secret, day), "auto"), "s3"), "aws4_request");
  const sig = createHmac("sha256", kSign).update(toSign).digest("hex");
  const auth = `AWS4-HMAC-SHA256 Credential=${id}/${scope}, SignedHeaders=${names.join(";")}, Signature=${sig}`;
  return fetch(`https://${host}${path}`, { method, body, headers: { ...lower, authorization: auth } });
}

async function inBucket(key) {
  const r = await s3("HEAD", key);
  if (r.status === 200) return true;
  if (r.status === 404) return false;
  throw new Error(`R2 HEAD ${key}: ${r.status}`);
}

async function upload(hash, path, buf) {
  const key = keyFor(hash, path);
  if (await inBucket(key)) return false;
  const ext = extname(path).slice(1).toLowerCase();
  const r = await s3("PUT", key, buf, { "content-type": TYPES[ext] || "application/octet-stream", "cache-control": "public, max-age=31536000, immutable" });
  if (!r.ok) throw new Error(`R2 PUT ${key}: ${r.status} ${await r.text()}`);
  return true;
}

// ---- helpers ------------------------------------------------------------------------------
async function pool(items, n, fn) {
  let i = 0;
  const next = async () => { while (i < items.length) { const it = items[i++]; await fn(it); } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, next));
}

async function fetchRetry(url, tries = 4) {
  for (let a = 1; ; a++) {
    try {
      const r = await fetch(url);
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      if (r.status === 404 || a >= tries) throw new Error(`${r.status} ${url}`);
    } catch (e) { if (a >= tries || /^404 /.test(e.message)) throw e; }
    await new Promise((res) => setTimeout(res, 500 * 2 ** a));
  }
}

// --all means every folder, raw sources in tools/ included, except for pull: `pull --all` fetches what books
// and the store serve (about 1 GB); add --sources to also fetch the raw plates and scans in tools/.
function folderArgs(args, cmd) {
  const list = args.filter((a) => !a.startsWith("--"));
  const sources = cmd !== "pull" || args.includes("--sources");
  if (args.includes("--all") || args.includes("--sources") || !list.length) return mediaFolders(ROOT, { sources }).map((f) => join(ROOT, f));
  return list.map((f) => {
    const p = resolve(f);
    if (existsSync(p)) return p;
    if (existsSync(join(ROOT, "books", f))) return join(ROOT, "books", f); // a bare slug
    if (existsSync(join(ROOT, "tools", f))) return join(ROOT, "tools", f); // a bare tools folder name
    throw new Error(`no such folder: ${f}`);
  });
}

// ---- commands -----------------------------------------------------------------------------
export async function pull(folders, { quiet = false } = {}) {
  const jobs = [];
  for (const folder of folders) {
    for (const [p, hash] of Object.entries(readManifest(folder))) {
      const f = join(folder, p);
      if (existsSync(f) && sha256(readFileSync(f)) === hash) continue;
      jobs.push({ f, p, hash });
    }
  }
  let bytes = 0, cached = 0;
  const cache = process.env.MEDIA_CACHE;
  await pool(jobs, 16, async ({ f, p, hash }) => {
    const c = cache && join(cache, keyFor(hash, p));
    let buf = c && existsSync(c) ? readFileSync(c) : null;
    if (buf && sha256(buf) === hash) cached++;
    else {
      buf = await fetchRetry(urlFor(hash, p));
      if (sha256(buf) !== hash) throw new Error(`fingerprint mismatch for ${f}`);
      bytes += buf.length;
      if (c) { mkdirSync(dirname(c), { recursive: true }); writeFileSync(c, buf); }
    }
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, buf);
  });
  if (!quiet) console.log(`pull: ${jobs.length} files placed (${cached} from MEDIA_CACHE, ${(bytes / 1e6).toFixed(1)} MB downloaded) across ${folders.length} folders`);
  return jobs.length;
}

export async function push(folders) {
  let changed = 0, uploaded = 0, bytes = 0;
  const jobs = [];
  for (const folder of folders) {
    const files = indexFolder(folder);
    if (writeManifest(folder, files)) changed++;
    for (const [p, hash] of Object.entries(files)) {
      const f = join(folder, p);
      if (existsSync(f)) jobs.push({ f, p, hash });
    }
  }
  const seen = new Set();
  await pool(jobs, 16, async ({ f, p, hash }) => {
    const key = keyFor(hash, p);
    if (seen.has(key)) return;
    seen.add(key);
    const buf = readFileSync(f);
    if (await upload(hash, p, buf)) { uploaded++; bytes += buf.length; }
  });
  console.log(`push: ${uploaded} new files uploaded (${(bytes / 1e6).toFixed(1)} MB), ${changed} manifests changed, ${seen.size} files checked`);
}

export function index(folders) {
  let changed = 0;
  for (const folder of folders) if (writeManifest(folder, indexFolder(folder))) changed++;
  console.log(`index: ${changed} manifests changed`);
  return changed;
}

/** Thousands of requests: retry a dropped connection ("fetch failed") or a server error (5xx) a few times before calling
 *  it a problem. Anything else, such as a 404 for a missing file, is an answer and comes back at once. */
async function patientFetch(url, options) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, options);
      if (r.status >= 500) throw new Error(String(r.status));
      return r;
    }
    catch (e) { if (i >= 3) throw e; await new Promise((ok) => setTimeout(ok, 1000 * 2 ** i)); }
  }
}

export async function verify(folders, { remote = false } = {}) {
  const problems = [];
  const all = [];
  for (const folder of folders) {
    const man = readManifest(folder);
    const rel = relative(ROOT, folder).split(sep).join("/");
    for (const p of walk(folder)) {
      if (!man[p]) problems.push(`${rel}/${p}: not in ${MANIFEST} (run: node tools/media.mjs index ${rel})`);
      else if (sha256(readFileSync(join(folder, p))) !== man[p]) problems.push(`${rel}/${p}: changed since ${MANIFEST} (run: node tools/media.mjs index ${rel})`);
    }
    for (const [p, hash] of Object.entries(man)) all.push({ p, hash, rel });
  }
  let audio = 0;
  if (remote) {
    const files = new Map(all.map((it) => [urlFor(it.hash, it.p), it])), dropped = [];
    const check = async ([url, { p, rel }]) => {
      const r = await patientFetch(url, { method: "HEAD" });
      if (r.status !== 200) { problems.push(`${rel}/${p}: ${r.status} at ${url}`); return; }
      // Narration is streamed: players seek with byte ranges, and Safari won't play audio without them.
      if (AUDIO_EXT.test(p)) {
        const want = TYPES[extname(p).slice(1).toLowerCase()];
        const type = r.headers.get("content-type") || "";
        const g = await patientFetch(url, { headers: { range: "bytes=0-1" } });
        audio++;
        if (!type.startsWith(want)) problems.push(`${rel}/${p}: served as "${type}", not ${want}, at ${url}`);
        if (g.status !== 206) problems.push(`${rel}/${p}: a byte-range request got ${g.status}, not 206, at ${url}`);
        else await g.arrayBuffer();
      }
    };
    await pool([...files], 24, (f) => check(f).catch(() => dropped.push(f)));
    // In a rush of 10,000 requests a few connections stay dropped through every retry. Ask for those again, a few at a
    // time, in up to three rounds with a pause between. A file that is really missing answers 404 and is a problem at once.
    let left = dropped, last = new Map();
    for (let round = 1; left.length && round <= 3; round++) {
      console.log(`verify: ${left.length} files asked for again after dropped connections or server errors`);
      if (round > 1) await new Promise((ok) => setTimeout(ok, 15000));
      const again = [];
      await pool(left, 3, (f) => check(f).catch((e) => { again.push(f); last.set(f, e); }));
      left = again;
    }
    for (const f of left) { const e = last.get(f); problems.push(`${f[1].rel}/${f[1].p}: ${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ""} at ${f[0]}`); }
  }
  for (const m of problems) console.error(m);
  console.log(`verify: ${all.length} manifest entries in ${folders.length} folders${remote ? `, ${audio} audio files checked for type and byte ranges` : ""}, ${problems.length} problems`);
  return problems.length === 0;
}

// Git: pictures and audio are not tracked (see .gitignore). A pull request can carry new ones for one round:
// "stage" adds them on purpose, the "Media to R2" check uploads them, then "drop" takes them back out
// of git (they stay on disk) and records them in .media.json, so they never reach main.
const git = (args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 });

export function stage(folders) {
  const add = [];
  for (const folder of folders) {
    const man = readManifest(folder);
    const rel = relative(ROOT, folder).split(sep).join("/");
    for (const p of walk(folder)) if (man[p] !== sha256(readFileSync(join(folder, p)))) add.push(`${rel}/${p}`);
  }
  for (let i = 0; i < add.length; i += 200) git(["add", "-f", "--", ...add.slice(i, i + 200)]);
  console.log(`stage: ${add.length} new or changed media files added to git for upload (then run: node tools/media.mjs drop)`);
  return add;
}

export function tracked(folders) {
  const rels = folders.map((f) => relative(ROOT, f).split(sep).join("/"));
  if (!rels.length) return [];
  const out = [];
  for (let i = 0; i < rels.length; i += 200) out.push(...git(["ls-files", "-z", "--", ...rels.slice(i, i + 200)]).split("\0").filter((f) => MEDIA_EXT.test(f)));
  return out;
}

export function drop(folders) {
  index(folders);
  const t = tracked(folders);
  for (let i = 0; i < t.length; i += 200) git(["rm", "-q", "--cached", "--", ...t.slice(i, i + 200)]);
  for (let i = 0; i < folders.length; i += 200) git(["add", "-f", "--", ...folders.slice(i, i + 200).map((f) => join(f, MANIFEST)).filter(existsSync)]);
  console.log(`drop: ${t.length} media files taken out of git (still on disk), manifests staged`);
  return t.length;
}

export function files(folders) {
  const out = [];
  for (const folder of folders) {
    const rel = relative(ROOT, folder).split(sep).join("/");
    for (const p of walk(folder)) out.push(`${rel}/${p}`);
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...args] = process.argv.slice(2);
  try {
    const folders = cmd ? folderArgs(args, cmd) : [];
    if (cmd === "pull") await pull(folders);
    else if (cmd === "push") await push(folders);
    else if (cmd === "index") index(folders);
    else if (cmd === "verify") process.exit((await verify(folders, { remote: args.includes("--remote") })) ? 0 : 1);
    else if (cmd === "files") console.log(files(folders).join("\n"));
    else if (cmd === "stage") stage(folders);
    else if (cmd === "drop") drop(folders);
    else if (cmd === "tracked") { const t = tracked(folders); if (t.length) console.log(t.join("\n")); process.exit(t.length ? 1 : 0); }
    else { console.error("usage: node tools/media.mjs pull|push|index|verify|files|stage|drop|tracked [--all [--sources] | <folder>…]"); process.exit(2); }
  } catch (e) { console.error(`media: ${e.message}`); process.exit(1); }
}
