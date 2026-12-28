#!/usr/bin/env node
// Runs the W3C's EPUBCheck on every .epub in a folder. A warning counts as a failure. Needs Java 11+.
//   node tools/release-check/epubcheck.mjs <folder>
// Fetches EPUBCheck once into the temporary folder; EPUBCHECK_JAR=<file> uses a copy you already have.
// Node 18+, no packages. Licence: MIT, The Liber contributors.
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

const VERSION = "5.2.1";

/** Runs `work` on every item, `n` at a time. */
export async function pool(items, n, work) {
  const todo = [...items];
  await Promise.all(Array.from({ length: Math.min(n, todo.length) }, async () => { while (todo.length) await work(todo.shift()); }));
}

function jar() {
  if (process.env.EPUBCHECK_JAR) return process.env.EPUBCHECK_JAR;
  const dir = join(tmpdir(), "liber-epubcheck"), file = join(dir, `epubcheck-${VERSION}`, "epubcheck.jar");
  if (!existsSync(file)) {
    mkdirSync(dir, { recursive: true });
    const zip = join(dir, "epubcheck.zip");
    execFileSync("curl", ["-sSfL", "--retry", "3", "-o", zip, `https://github.com/w3c/epubcheck/releases/download/v${VERSION}/epubcheck-${VERSION}.zip`]);
    execFileSync("unzip", ["-qo", zip, "-d", dir]);
  }
  return file;
}

/** Checks each file; returns a map of file -> what EPUBCheck said, for the files that fail. */
export async function epubcheck(files) {
  const failed = new Map(), path = jar();
  execFileSync("java", ["-version"], { stdio: "ignore" });
  await pool(files, availableParallelism(), (f) => new Promise((done) => {
    execFile("java", ["-jar", path, "--failonwarnings", "-q", f], { maxBuffer: 1 << 26 }, (err, out, errOut) => {
      if (err) failed.set(f, (out + errOut).trim() || err.message);
      done();
    });
  }));
  return failed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  if (!dir) { console.error("usage: node tools/release-check/epubcheck.mjs <folder>"); process.exit(2); }
  const files = readdirSync(dir).filter((f) => f.endsWith(".epub")).sort().map((f) => join(dir, f));
  if (!files.length) { console.error(`No .epub files in ${dir}`); process.exit(2); }
  const failed = await epubcheck(files);
  for (const f of files) {
    if (!failed.has(f)) { console.log(`pass: ${basename(f)}`); continue; }
    console.log(failed.get(f));
    console.log(`::error::EPUBCheck failed for ${basename(f)}`);
  }
  console.log(`${files.length - failed.size} of ${files.length} pass EPUBCheck.`);
  process.exitCode = failed.size ? 1 : 0;
}
