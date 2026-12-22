// liberfree.org/check: runs libercheck in the browser. Files never leave the device. MIT licence.
import { check, zipSource, memorySource, VERSION, SPEC } from "./libercheck.mjs";

const $ = (id) => document.getElementById(id);
const status = $("status"), out = $("report"), drop = $("drop");
$("ver").textContent = VERSION;
$("spec").textContent = SPEC;
// Phones and tablets can't pick folders (iOS has no folder picker): offer the .liber file only.
if (/iPhone|iPad|iPod|Android/.test(navigator.userAgent) || !("webkitdirectory" in document.createElement("input"))) $("pickFolder").hidden = true;
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

$("pickFile").addEventListener("click", (e) => { e.preventDefault(); $("file").click(); });
$("pickFolder").addEventListener("click", (e) => { e.preventDefault(); $("folder").click(); });
drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("file").click(); } });
$("file").addEventListener("change", () => { const f = $("file").files[0]; if (f) runZip(f); $("file").value = ""; });
$("folder").addEventListener("change", () => {
  const files = [...$("folder").files];
  if (files.length) runFolder(files.map((f) => ({ path: f.webkitRelativePath || f.name, file: f })));
  $("folder").value = "";
});
for (const ev of ["dragenter", "dragover"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); });
for (const ev of ["dragleave", "drop"]) drop.addEventListener(ev, () => drop.classList.remove("over"));
drop.addEventListener("drop", async (e) => {
  e.preventDefault();
  const item = [...e.dataTransfer.items].find((i) => i.kind === "file");
  const entry = item && item.webkitGetAsEntry && item.webkitGetAsEntry();
  if (entry && entry.isDirectory) {
    status.textContent = "Reading the folder…";
    runFolder(await readEntries(entry));
  } else if (e.dataTransfer.files[0]) runZip(e.dataTransfer.files[0]);
});

async function readEntries(dir) {
  const files = [];
  async function walk(d) {
    const reader = d.createReader();
    let batch;
    do {
      batch = await new Promise((res, rej) => reader.readEntries(res, rej));
      for (const en of batch) {
        if (en.isDirectory) await walk(en);
        else files.push({ path: en.fullPath.replace(/^\//, ""), file: await new Promise((res, rej) => en.file(res, rej)) });
      }
    } while (batch.length);
  }
  await walk(dir);
  return files;
}

async function runZip(file) {
  status.textContent = `Checking ${file.name}…`;
  out.innerHTML = "";
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let src;
    try { src = zipSource(file.name, bytes); }
    catch (err) { return show({ status: "fail", target: file.name, counts: { fail: 1, warn: 0, info: 0 }, results: [{ rule: "zip/readable", level: "fail", message: err.message, fix: "This is not a .liber (zip) file. Repack the book with tools/liber-pack.py." }] }); }
    show(await check(src));
  } catch (err) { status.textContent = `Couldn't check it: ${err.message}`; }
}

async function runFolder(list) {
  // Strip the top folder name so paths start inside the book.
  const tops = new Set(list.map((f) => f.path.split("/")[0]));
  const strip = tops.size === 1 && list.every((f) => f.path.includes("/"));
  const name = strip ? [...tops][0] : "folder";
  status.textContent = `Checking ${name} (${list.length} files)…`;
  out.innerHTML = "";
  const map = {};
  let bytes = 0;
  for (const { path, file } of list) {
    const p = strip ? path.slice(path.indexOf("/") + 1) : path;
    map[p] = new Uint8Array(await file.arrayBuffer());
    bytes += file.size;
  }
  const src = memorySource(name, map);
  src.bytes = bytes;
  show(await check(src));
}

/* Anonymous count for the adoption KPI "books that pass libercheck first time": pass or fail, whether this is the
   first check in this tab, and file or folder. No title, file name or content is sent; the files never leave the device. */
let runs = 0;
function countRun(rep) {
  runs++;
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  try { window.va("event", { name: "libercheck_run", data: { source: "check", status: rep.status, first: runs === 1, input: /\.liber$/i.test(String(rep.target)) ? "liber" : "folder" } }); } catch (e) { /* counting never blocks the report */ }
}

function show(rep) {
  countRun(rep);
  const pass = rep.status === "pass";
  const title = rep.book && rep.book.title ? rep.book.title : rep.target;
  const s = rep.stats;
  const headline = pass ? (rep.counts.warn ? `Passes, with ${rep.counts.warn} warning${rep.counts.warn > 1 ? "s" : ""}` : "Passes")
    : `Fails: ${rep.counts.fail} problem${rep.counts.fail > 1 ? "s" : ""} to fix`;
  const items = rep.results.map((r) => `<li><span class="lvl ${r.level}">${r.level}</span> ${r.file ? `<code>${esc(r.file)}</code>: ` : ""}${esc(r.message)}
    <span class="rule">${esc(r.rule)}</span>${r.level !== "info" ? `<span class="fix">Fix: ${esc(r.fix)}</span>` : ""}</li>`).join("");
  out.innerHTML = `<div class="verdict ${pass ? "pass" : "fail"}"><h2>${esc(headline)}</h2>
    <p><cite>${esc(title)}</cite>${rep.book && rep.book.edition ? ` · edition ${esc(rep.book.edition)}` : ""}</p>
    ${s ? `<p><small>${s.chapters} chapters · ${s.ids.toLocaleString()} paragraph IDs · ${s.words.toLocaleString()} words · ${s.layers} layers · ${s.images} images</small></p>` : ""}
    ${pass ? `<p><small>${rep.counts.warn ? "It is a valid Liber book; the warnings are worth fixing." : "A valid Liber book."} Open it in the <a href="../read/">Liber reader</a>.</small></p>` : ""}</div>
    ${items ? `<ol class="results">${items}</ol>` : ""}
    <div class="actions"><button type="button" id="dl">Download the report (JSON)</button><button type="button" id="again">Check another</button></div>`;
  status.textContent = "";
  $("dl").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(rep, null, 2)], { type: "application/json" }));
    a.download = `libercheck-${String(rep.target).replace(/[^a-z0-9.-]+/gi, "-")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $("again").addEventListener("click", () => { out.innerHTML = ""; drop.scrollIntoView({ behavior: "smooth" }); drop.focus(); });
  out.querySelector(".verdict").scrollIntoView({ behavior: "smooth", block: "start" });
}
