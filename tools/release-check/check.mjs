#!/usr/bin/env node
// The tests a book must pass before it is released, in one command. Prints one table and what to fix.
const USAGE = `Pre-release book tests

  node tools/release-check/check.mjs <slug>…              these books
  node tools/release-check/check.mjs --changed [commit]   books changed since a commit (default origin/main)
  node tools/release-check/check.mjs --all                every book

  --only <test,test>   run only these tests
  --skip <test,test>   leave these out
  --sample <n>         pages the phone test opens in each book (default 8, 0 = every page)
  --github             GitHub annotations
  --json               machine-readable report
  --list               what each test does

Exit code: 0 every test passed, 1 a test failed, 2 usage error, 3 nothing failed but a test could not run here.`;
// It changes nothing that git tracks. It adds the ignored build files a book needs to open: pictures and reader scripts.
// Each test is the tool GitHub or the store build runs, so the answers agree. What a book must pass is Liber's to
// decide (tools/libercheck); this file only runs the tests. Node 22+. Licence: MIT, The Liber contributors.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { createRequire } from "node:module";
import { extname, join, normalize, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { REPO, allBooks, changedFiles, isBook, touched } from "./books.mjs";
import { epubcheck, pool } from "./epubcheck.mjs";
import { checkBook } from "../libercheck/node.mjs";
import { packTo } from "../liber-pack.mjs";
import { buildEpub } from "../epub/liber2epub.mjs";

const read = (f) => JSON.parse(readFileSync(join(REPO, f), "utf8"));
const at = (...p) => join(REPO, ...p);
const CORES = availableParallelism();

/** A test that can't run on this computer (no browser, no network). Never counted as a pass. */
export class CannotRun extends Error {}

/** Runs a repo tool; resolves with its exit code and output. */
const tool = (cmd, ...args) => new Promise((done) => {
  execFile(cmd, args, { cwd: REPO, maxBuffer: 1 << 28 }, (err, out, errOut) => done({ code: err ? (typeof err.code === "number" ? err.code : -1) : 0, out: out + errOut }));
});
const lines = (text) => text.split("\n").map((l) => l.trim()).filter(Boolean);

// Each test takes the slugs and the run's settings, and returns a Map of slug -> { level, text } for books with a finding:
// "fail", "warn", or "n/a" when the test doesn't apply. The key "*" is a finding about the repository, not one book.
// Books it doesn't mention passed.
export const TESTS = [
  { id: "pictures", about: "Pictures and audio are here and match the book's .media.json", first: true, async run(slugs) {
    const found = new Map(), missing = [], fix = "Changed on purpose: node tools/media.mjs stage <folder>. By mistake: delete the file and run this again.";
    for (const s of slugs) {
      const list = existsSync(at("books", s, ".media.json")) ? read(`books/${s}/.media.json`).files : {};
      const differ = [], gone = [];
      for (const [p, hash] of Object.entries(list)) {
        const f = at("books", s, p);
        if (!existsSync(f)) gone.push(p);
        else if (createHash("sha256").update(readFileSync(f)).digest("hex") !== hash) differ.push(p);
      }
      // media.mjs pull puts the listed version over a changed file, so never run it on a book with one: it could be new work.
      if (differ.length) add(found, s, "fail", `${differ.length} files differ from .media.json, e.g. ${differ[0]}. ${fix}`);
      else if (gone.length) missing.push(s);
    }
    if (missing.length) {
      const { code, out } = await tool("node", "tools/media.mjs", "pull", ...missing.map((s) => `books/${s}`));
      if (/fetch failed|ENOTFOUND|ECONN/.test(out)) throw new CannotRun("can't reach media.bookstream.cloud to download the pictures");
      if (code) attribute(found, missing, lines(out), "node tools/media.mjs pull <folder>");
    }
    return found;
  } },
  { id: "reader", about: "The book's reader files and stylesheet match their one source", first: true, async run(slugs) {
    const found = new Map(), { code, out } = await tool("node", "tools/reader-sync.mjs", "--check");
    if (code) attribute(found, slugs, lines(out).filter((l) => l.startsWith("::error")).map(plain), "node tools/reader-sync.mjs, then commit");
    else await tool("node", "tools/reader-sync.mjs");   // in step, so this only adds the ignored scripts
    return found;
  } },
  { id: "contents", about: "Contents numbers match the toolbar's Ch. N (warns)", async run(slugs) {
    const found = new Map(), { code, out } = await tool("node", "tools/toc-numbers.mjs", "--check");
    if (code) throw new Error(out);
    for (const l of lines(out)) { const s = bookIn(l, slugs); if (s) add(found, s, "warn", plain(l)); }
    return found;
  } },
  { id: "locks", about: "The book has an ID lock, so readers' links can't break", async run(slugs) {
    const found = new Map();
    for (const s of slugs) if (!existsSync(at("catalog/ids", `${s}.ids.json`)))
      add(found, s, "fail", `No ID lock for ${s}. Run: node tools/libercheck/cli.mjs books/${s} --ids catalog/ids/${s}.ids.json and commit the file.`, `books/${s}/book.json`);
    return found;
  } },
  { id: "libercheck", pictures: true, about: "The folder and the packed .liber pass every rule of the Liber spec", async run(slugs, { tmp }) {
    const found = new Map();
    for (const s of slugs) {
      const liber = join(tmp, `${s}.liber`);
      try {
        packTo(at("books", s), liber);
        const { reports } = await checkBook(at("books", s), { liber, lock: at("catalog/ids", `${s}.ids.json`) });
        for (const rep of reports) for (const r of rep.results) if (r.level !== "info")
          add(found, s, r.level, `${r.rule}${rep.kind === "liber" ? " (.liber)" : ""}: ${r.message} Fix: ${r.fix}`, r.file && `books/${s}/${r.file}`);
      } catch (e) { add(found, s, "fail", e.message); }
      rmSync(liber, { force: true });
    }
    return found;
  } },
  { id: "epub", pictures: true, about: "The EPUB edition passes the W3C's EPUBCheck, warnings included", async run(slugs, { tmp }) {
    const found = new Map(), files = new Map();
    for (const s of slugs) {
      try { const f = join(tmp, `${s}.epub`); writeFileSync(f, buildEpub(at("books", s), {}).bytes); files.set(f, s); }
      catch (e) { add(found, s, "fail", `Can't make the EPUB: ${e.message}`); }
      await new Promise(setImmediate);   // let the other tests report in between
    }
    let failed;
    try { failed = await epubcheck([...files.keys()]); } catch (e) { throw new CannotRun(`needs Java and EPUBCheck (${lines(e.message)[0]})`); }
    for (const [f, said] of failed) add(found, files.get(f), "fail", said.replaceAll(tmp + sep, ""));
    return found;
  } },
  { id: "cover", about: "The book and the store both have its cover", async run(slugs) {
    const found = new Map(), store = existsSync(at("store/site/covers/.media.json")) ? read("store/site/covers/.media.json").files : {};
    for (const s of slugs) {
      const missing = [!read(`books/${s}/book.json`).cover && "book.json has no cover", !store[`${s}.jpg`] && !existsSync(at("store/site/covers", `${s}.jpg`)) && "no store cover"].filter(Boolean);
      if (missing.length) add(found, s, "fail", `${missing.join(", ")}. Run: node tools/covers/make-covers.mjs ${s}`);
    }
    return found;
  } },
  { id: "free-list", about: "The reader's list of free books matches the store's prices", async run() {
    const { code, out } = await tool("node", "tools/site/free-books.mjs", "--check");
    return code ? new Map([["*", [{ level: "fail", text: plain(lines(out)[0] || "failed"), file: "books/read/catalog.json" }]]]) : new Map();
  } },
  { id: "corrections", about: "Text put back by the December 2026 check is still in place", async run(slugs) {
    const found = new Map(), has = slugs.filter((s) => existsSync(at("catalog/text-check/fixes", `${s}.json`)));
    for (const s of slugs) if (!has.includes(s)) add(found, s, "n/a", "no corrections on file");
    if (!has.length) return found;
    const { code, out } = await tool("python3", "catalog/text-check/apply.py", "--check", ...has);
    if (code) for (const l of lines(out)) if (l.includes("NOT FOUND")) add(found, l.split(":")[0], "fail", `${l}. Run: python3 catalog/text-check/apply.py ${l.split(":")[0]}`);
    if (code && ![...found.values()].flat().some((f) => f.level === "fail")) throw new Error(out);
    return found;
  } },
  { id: "phone", pictures: true, about: "Opens and turns pages on a phone and an e-ink screen, with no errors and readable text", async run(slugs, { sample }) {
    try { createRequire(at("tools/bulk/smoke.mjs"))("playwright"); }
    catch { throw new CannotRun("needs Playwright: npm install --no-save --no-package-lock playwright && npx playwright install chromium"); }
    const found = new Map(), server = await serve(at("books")), root = `http://127.0.0.1:${server.address().port}`;
    const groups = []; for (let i = 0; i < slugs.length; i += 5) groups.push(slugs.slice(i, i + 5));
    try {
      await pool(groups, Math.max(1, Math.min(3, CORES - 1)), async (group) => {
        const { out } = await tool("node", "tools/bulk/smoke.mjs", root, ...group, ...(sample ? ["--sample", String(sample)] : []));
        const { passed, failed } = smokeResults(out);
        for (const s of group) {
          if (failed.has(s)) for (const text of failed.get(s)) add(found, s, "fail", text);
          else if (!passed.has(s)) add(found, s, "fail", `The phone test stopped before this book finished: ${lines(out).slice(-3).join(" ")}`);
        }
      });
    } finally { server.close(); }
    return found;
  } },
  { id: "style", about: "House style, only for books and pages Sideways wrote itself", async run(slugs) {
    const found = new Map(), own = read("tools/sideways-style/books.json");
    const whole = slugs.filter((s) => own.books[s]), pages = slugs.filter((s) => own.extras.files.some((f) => f.startsWith(`books/${s}/`)));
    for (const s of slugs) if (!whole.includes(s) && !pages.includes(s)) add(found, s, "n/a", "not our own writing");
    if (!whole.length && !pages.length) return found;
    if ((await tool("vale", "--version")).code) throw new CannotRun("needs Vale (tools/sideways-style/README.md); GitHub runs it on the pull request");
    const { code, out } = await tool("python3", "tools/sideways-style/check.py", "--no-lt");
    if (code) for (const s of [...whole, ...pages]) add(found, s, "fail", `House style errors in our own writing. See: python3 tools/sideways-style/check.py. ${lines(out).find((l) => l.includes("Vale house style")) || ""}`);
    return found;
  } },
];

export const plain = (l) => l.replace(/^::(error|warning)[^:]*::/, "");
const add = (found, slug, level, text, file) => { if (!found.has(slug)) found.set(slug, []); found.get(slug).push({ level, text, ...(file ? { file } : {}) }); };
export const bookIn = (line, slugs) => slugs.find((s) => line.split(/[\s:,='"()]+/).some((w) => w === s || w === `books/${s}` || w.startsWith(`books/${s}/`)));

/** Gives each line of a failed tool to the book it names. With no book named, it is a finding about the repository. */
export function attribute(found, slugs, said, fix) {
  const others = [];
  for (const l of said) { const s = bookIn(l, slugs); if (s) add(found, s, "fail", `${l} Fix: ${fix}`); else others.push(l); }
  if (!found.size) add(found, "*", "fail", `${others.slice(0, 5).join(" ") || "failed without a message"} Fix: ${fix}`);
}

/** tools/bulk/smoke.mjs prints "PASS slug: …" or "FAIL slug: …", then indented problems. */
export function smokeResults(out) {
  const passed = new Set(), failed = new Map();
  let now = null;
  for (const l of out.split("\n")) {
    const m = l.match(/^(PASS|FAIL) ([^:]+): /);
    if (m) { now = m[1] === "FAIL" ? m[2] : null; if (now) failed.set(now, []); else passed.add(m[2]); }
    else if (now && l.startsWith("  ")) failed.get(now).push(l.trim());
  }
  return { passed, failed };
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml" };
function serve(dir) {
  const server = createServer((req, res) => {
    let p; try { p = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)); } catch { p = ""; }
    try { const body = readFileSync(join(dir, p.endsWith("/") ? p + "index.html" : p)); res.writeHead(200, { "content-type": TYPES[extname(p)] || "application/octet-stream" }).end(body); }
    catch { res.writeHead(404).end(); }
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

/** Runs the tests; returns one result per test: { id, status, passed, note, found }. */
export async function runTests(tests, slugs, settings, say = () => {}) {
  const one = async (t) => {
    const start = Date.now();
    let r;
    try {
      const found = await t.run(slugs, settings), all = [...found].flatMap(([slug, fs]) => fs.map((f) => ({ slug, ...f })));
      const has = (level) => new Set(all.filter((f) => f.level === level).map((f) => f.slug));
      const failed = has("fail"), na = has("n/a").size;
      r = { id: t.id, status: failed.size ? "fail" : na === slugs.length ? "n/a" : has("warn").size ? "warn" : "pass",
        passed: failed.has("*") ? 0 : slugs.length - failed.size - na, of: slugs.length - na, found: all.filter((f) => f.level !== "n/a") };
    } catch (e) {
      r = e instanceof CannotRun ? { id: t.id, status: "not run", note: e.message, found: [] }
        : { id: t.id, status: "fail", passed: 0, of: slugs.length, found: [{ slug: "*", level: "fail", text: `The test itself broke: ${e.message}` }] };
    }
    r.seconds = Math.round((Date.now() - start) / 1000);
    say(r);
    return r;
  };
  const results = [];
  for (const t of tests.filter((t) => t.first)) results.push(await one(t));   // the others need the pictures and the reader
  const blind = results.some((r) => r.id === "pictures" && r.status === "not run");   // without them, these would fail or pass for the wrong reason
  results.push(...await Promise.all(tests.filter((t) => !t.first).map((t) => one(blind && t.pictures ? { ...t, run() { throw new CannotRun("needs the pictures"); } } : t))));
  return results;
}

export const exitCode = (results) => (results.some((r) => r.status === "fail") ? 1 : results.some((r) => r.status === "not run") ? 3 : 0);

async function main() {
  const args = process.argv.slice(2);
  const usage = (m) => { console.error(`${m}\n\n${USAGE}`); process.exit(2); };
  const flag = (n) => { const i = args.indexOf(n); return i >= 0 && !!args.splice(i, 1); };
  const value = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; if (!v || v.startsWith("--")) usage(`${n} needs a value`); args.splice(i, 2); return v; };
  if (flag("--help")) { console.log(USAGE); return; }
  if (flag("--list")) { for (const t of TESTS) console.log(`${t.id.padEnd(12)} ${t.about}`); return; }
  const github = flag("--github"), json = flag("--json"), all = flag("--all");
  const only = value("--only")?.split(","), skip = value("--skip")?.split(",") || [];
  const n = value("--sample"), sample = n === null ? 8 : Number(n);
  if (!Number.isInteger(sample) || sample < 0) usage("--sample needs a whole number");
  for (const id of [...(only || []), ...skip]) if (!TESTS.some((t) => t.id === id)) usage(`No test called "${id}". Tests: ${TESTS.map((t) => t.id).join(", ")}`);
  let slugs;
  const c = args.indexOf("--changed");
  if (c >= 0) {
    args.splice(c, 1);
    const base = args.length ? args.shift() : "origin/main", files = changedFiles(base);
    if (!files) usage(`No commit called ${base} here`);
    slugs = touched(files).filter(isBook);
    if (!slugs.length) { console.log(`No book changed since ${base}. Commit your work first: only committed changes count.`); return; }
  } else slugs = all ? allBooks() : [...new Set(args.map((a) => a.replace(/^books\//, "").replace(/\/+$/, "")))];
  const odd = args.find((a) => a.startsWith("--")); if (odd) usage(`Unknown option ${odd}`);
  if (!slugs.length) usage("Which books?");
  const unknown = slugs.filter((s) => !isBook(s)); if (unknown.length) usage(`No such book: ${unknown.join(", ")}`);

  const tests = TESTS.filter((t) => (!only || only.includes(t.id)) && !skip.includes(t.id));
  if (!tests.length) usage("No tests left to run");
  const tmp = mkdtempSync(join(tmpdir(), "release-check-"));
  let results;
  try { results = await runTests(tests, slugs, { tmp, sample }, (r) => json || console.error(`  ${r.id}: ${r.status} (${r.seconds}s)`)); }
  finally { rmSync(tmp, { recursive: true, force: true }); }

  if (json) console.log(JSON.stringify({ books: slugs, status: ["pass", "fail", , "incomplete"][exitCode(results)], results }, null, 2));
  else {
    console.log(`\n${slugs.length} book${slugs.length > 1 ? "s" : ""}${slugs.length <= 5 ? `: ${slugs.join(", ")}` : ""}\n`);
    for (const r of results) console.log(`${r.status.toUpperCase().padEnd(8)} ${r.id.padEnd(12)} ${r.note || (r.status === "n/a" ? "doesn't apply" : `${r.passed} of ${r.of} passed`)}`);
    for (const level of ["fail", "warn"]) {
      const list = results.flatMap((r) => r.found.filter((f) => f.level === level).map((f) => ({ ...f, id: r.id })));
      if (list.length) console.log(`\n${level === "fail" ? "Fix before release" : "Worth a look"}:`);
      for (const f of list.slice(0, 60)) console.log(`  ${f.slug === "*" ? "" : f.slug + " "}[${f.id}] ${f.text}`);
      if (list.length > 60) console.log(`  … and ${list.length - 60} more (--json lists them all)`);
    }
    const left = results.filter((r) => r.status === "not run").map((r) => r.id);
    console.log(`\n${["PASS: every test passed.", "FAIL: not ready for release.", , `INCOMPLETE: nothing failed, but not run here: ${left.join(", ")}.`][exitCode(results)]}`);
  }
  if (github) for (const r of results) for (const f of r.found) {
    const esc = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
    console.log(`::${f.level === "fail" ? "error" : "warning"} ${f.file ? `file=${esc(f.file)},` : ""}title=${r.id}::${esc(f.text)}`);
  }
  process.exitCode = exitCode(results);   // not process.exit(): let piped output flush
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
