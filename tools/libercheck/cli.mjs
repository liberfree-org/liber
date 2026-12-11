#!/usr/bin/env node
// libercheck command line. Licence: MIT. Node 18+, no packages.
const USAGE = `libercheck: check a Liber book against the Liber spec v0.1

Usage:
  node tools/libercheck/cli.mjs <book-folder | book.liber | extension-folder> ...
  node tools/libercheck/cli.mjs --all books          every book (and its .liber) and extension in books/

Options:
  --json             machine-readable report
  --strict           warnings count as failures
  --verbose          show info notes too
  --ids <file>       ID lock: published IDs must never vanish (file is created if missing)
  --ids-dir <dir>    ID locks as <dir>/<book-folder-name>.ids.json (with --all)
  --update-ids       add new IDs to the lock (never removes one)
  --no-liber         don't check the packed .liber next to a folder
  --github           GitHub Actions annotations and job summary
  --rules            list every rule (--markdown for a table)

Exit code: 0 pass, 1 fail, 2 usage error.`;

import { existsSync, writeFileSync, readFileSync, appendFileSync, mkdirSync, statSync } from "node:fs";
import { join, basename, dirname } from "node:path";
import { formatText, RULES, rulesMarkdown, VERSION } from "./libercheck.mjs";
import { checkBook, bookFolders, extensionFolders, checkExtensionFolder } from "./node.mjs";

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
const opt = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
if (flag("--help") || flag("-h")) { console.log(USAGE); process.exit(0); }
if (flag("--version")) { console.log(VERSION); process.exit(0); }
const json = flag("--json"), strict = flag("--strict"), verbose = flag("--verbose"), github = flag("--github");
const noLiber = flag("--no-liber"), updateIds = flag("--update-ids"), markdown = flag("--markdown");
if (flag("--rules")) {
  console.log(markdown ? rulesMarkdown() : Object.entries(RULES).map(([k, [l, s]]) => `${l.padEnd(4)}  ${k.padEnd(26)} ${s}`).join("\n"));
  process.exit(0);
}
const idsFile = opt("--ids"), idsDir = opt("--ids-dir"), all = opt("--all");

const targets = [];
let booksDir = null;
if (all) {
  booksDir = all;
  for (const b of bookFolders(all)) targets.push({ path: b, type: "book" });
  for (const e of extensionFolders(all)) targets.push({ path: e, type: "extension" });
}
for (const a of args) {
  if (a.startsWith("--")) { console.error(`Unknown option ${a}\n\n${USAGE}`); process.exit(2); }
  if (!existsSync(a)) { console.error(`Not found: ${a}`); process.exit(2); }
  const isExt = statSync(a).isDirectory() && existsSync(join(a, "extension.json"));
  targets.push({ path: a.replace(/\/+$/, ""), type: isExt ? "extension" : "book" });
}
if (!targets.length) { console.error(USAGE); process.exit(2); }

// Same layout as Python json.dumps(indent=0, sort_keys=True): one ID per line, so git diffs stay readable.
const lockText = (o) => "{\n" + Object.keys(o).sort().map((k) => `${JSON.stringify(k)}: ${JSON.stringify(o[k])}`).join(",\n") + "\n}\n";

const reports = [];
const notes = [];
for (const t of targets) {
  if (t.type === "extension") {
    reports.push(await checkExtensionFolder(t.path, booksDir || dirname(dirname(t.path))));
    continue;
  }
  const lock = idsFile || (idsDir && statSync(t.path).isDirectory() ? join(idsDir, basename(t.path) + ".ids.json") : null);
  const r = await checkBook(t.path, { liber: noLiber ? false : undefined, lock, strict });
  reports.push(...r.reports);
  if (lock && r.ids && r.reports[0].status !== "fail" || (lock && r.ids && !r.lockExisted)) {
    if (!r.lockExisted) { mkdirSync(dirname(lock), { recursive: true }); writeFileSync(lock, lockText(r.ids)); notes.push(`Wrote ID lock ${lock} (${Object.keys(r.ids).length} IDs). Commit it: from now on these IDs can't vanish.`); }
    else if (updateIds) {
      const old = JSON.parse(readFileSync(lock, "utf8"));
      const added = Object.keys(r.ids).filter((k) => !(k in old));
      for (const k of Object.keys(r.ids)) old[k] = r.ids[k];
      writeFileSync(lock, lockText(old));
      notes.push(`Updated ID lock ${lock}: ${added.length} new IDs.`);
    }
  }
}

const failed = reports.filter((r) => r.status === "fail").length;
for (const r of reports) delete r.ids;
if (json) {
  console.log(JSON.stringify(reports.length === 1 ? reports[0] : { libercheck: VERSION, status: failed ? "fail" : "pass", reports }, null, 2));
} else {
  for (const r of reports) console.log(formatText(r, { verbose }) + "\n");
  for (const n of notes) console.log(n);
  if (reports.length > 1) console.log(`${failed ? "FAIL" : "PASS"}: ${reports.length - failed} of ${reports.length} passed.`);
}
if (github) {
  for (const rep of reports) for (const r of rep.results) {
    if (r.level === "info") continue;
    const base = rep.kind === "liber" ? rep.target : rep.target;
    const file = r.file && rep.kind !== "liber" ? join(base, r.file) : base;
    const esc = (s) => String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
    console.log(`::${r.level === "fail" ? "error" : "warning"} file=${esc(file)},title=libercheck ${r.rule}::${esc(`${r.message} Fix: ${r.fix}`)}`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = reports.map((r) => `| ${r.status === "pass" ? "✅ pass" : "❌ fail"} | ${r.book?.title || ""} | \`${r.target}\` | ${r.counts.fail} | ${r.counts.warn} |`);
    const detail = reports.filter((r) => r.counts.fail || r.counts.warn).map((r) => `\n**${r.book?.title || r.target}** (\`${r.target}\`)\n\n` + r.results.filter((x) => x.level !== "info").map((x) => `- ${x.level === "fail" ? "❌" : "⚠️"} \`${x.rule}\`${x.file ? ` ${x.file}` : ""}: ${x.message} *Fix:* ${x.fix}`).join("\n")).join("\n");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## libercheck\n\n| Result | Book | Target | Errors | Warnings |\n|---|---|---|---|---|\n${rows.join("\n")}\n${detail}\n`);
  }
}
process.exitCode = failed ? 1 : 0; // not process.exit(): let piped output flush
