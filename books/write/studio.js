// Liber Studio (liberfree.org/write): manuscript in, Liber book out, all on this device.
// MIT licence, The Liber contributors. The conversion lives in lib/ (shared with tools/studio/cli.mjs).
import { importManuscript, readPrevious, makeBook, packLiber, packFolder, STUDIO_VERSION } from "./lib/studio.mjs";
import { buildEpubEntries } from "./lib/epub-core.mjs";
import { writeZip } from "./lib/zipwrite.mjs";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const state = { model: null, kind: null, fileName: "", extra: new Map(), prev: null, cover: null, swatch: 0, book: null, saved: false, step: 1, builds: 0 };
/* Anonymous count for the adoption KPI "conversions that pass libercheck first time": pass or fail, which try
   this is for the manuscript, and the kind of file. No title, text, file name or address is sent. */
function countRun(rep) {
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  try { window.va("event", { name: "libercheck_run", data: { source: "studio", status: rep.status, first: state.builds === 1, input: state.kind || "unknown" } }); } catch (e) { /* counting never blocks the book */ }
}
$("ver").textContent = STUDIO_VERSION;

function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 3200); }
function status(msg, err) { const s = $("status"); s.textContent = msg; s.classList.toggle("err", !!err); }
function show(n) { for (let i = 2; i <= n; i++) $("s" + i).hidden = false; state.step = Math.max(state.step, n); }
const wordsOf = (c) => c.blocks.reduce((n, b) => n + (b.text ? b.text.split(/\s+/).filter(Boolean).length : 0), 0);

// ---------- 1. manuscript ----------
const drop = $("drop");
$("pick").addEventListener("click", (e) => { e.preventDefault(); $("file").click(); });
drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("file").click(); } });
$("file").addEventListener("change", () => { addFiles([...$("file").files]); $("file").value = ""; });
for (const ev of ["dragenter", "dragover"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); });
for (const ev of ["dragleave", "drop"]) drop.addEventListener(ev, () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]); });
document.querySelectorAll("[data-sample]").forEach((a) => a.addEventListener("click", async (e) => {
  e.preventDefault();
  status("Loading the sample…");
  const r = await fetch(a.dataset.sample);
  addFiles([new File([await r.arrayBuffer()], a.dataset.sample.split("/").pop())]);
}));

const isImage = (f) => /\.(jpe?g|png|gif|webp)$/i.test(f.name);
async function addFiles(files) {
  if (!files.length) return;
  for (const f of files.filter(isImage)) state.extra.set(f.name, { bytes: new Uint8Array(await f.arrayBuffer()), type: f.type || "image/jpeg" });
  const libers = files.filter((f) => /\.liber$/i.test(f.name));
  if (libers.length) await setPrevious(libers[0]);
  const ms = files.filter((f) => !isImage(f) && !/\.liber$/i.test(f.name))[0] || (state.fileName && files.some(isImage) ? null : null);
  if (!ms) {
    if (files.some(isImage) && state.fileName) return load(state.fileName, state.lastBytes, `Added ${files.filter(isImage).length} picture(s).`);
    if (!libers.length) status("That’s a picture. Add your manuscript (Word, Markdown or EPUB), and drop its pictures with it.", true);
    return;
  }
  await load(ms.name, new Uint8Array(await ms.arrayBuffer()));
}
async function load(name, bytes, extraMsg = "") {
  status(`Reading ${name}…`);
  try {
    const model = await importManuscript(name, bytes, state.extra);
    state.builds = 0;
    if (state.prev && model.meta.title && state.prev.manifest.title && model.meta.title.trim().toLowerCase() !== state.prev.manifest.title.trim().toLowerCase()) {
      toast(`This looks like a different book from “${state.prev.manifest.title}”, so it starts fresh with new paragraph links.`);
      state.prev = null; $("prevName").textContent = "";
    }
    state.model = model; state.kind = model.kind; state.fileName = name; state.lastBytes = bytes; state.book = null; state.saved = false;
    if (model.cover && !state.cover) state.cover = { ...model.cover, fromFile: true };
    const n = model.chapters.length, w = model.chapters.reduce((s, c) => s + wordsOf(c), 0);
    status(`${name}: ${n} chapter${n === 1 ? "" : "s"}, ${w.toLocaleString()} words. ${extraMsg}`);
    fillDetails(model.meta);
    renderChapters();
    renderPictures();
    drawCover();
    $("s4").hidden = $("s5").hidden = true;
    show(3);
    $("s2").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e) {
    console.error(e);
    status(e.message || "Sorry, that file couldn’t be read.", true);
  }
}
$("prevFile").addEventListener("change", async () => { const f = $("prevFile").files[0]; if (f) await setPrevious(f); $("prevFile").value = ""; });
async function setPrevious(f) {
  try {
    state.prev = await readPrevious(new Uint8Array(await f.arrayBuffer()));
    $("prevName").textContent = `Using ${f.name} (“${state.prev.manifest.title}”, ${state.prev.chapters.reduce((n, c) => n + c.blocks.length, 0)} paragraphs).`;
    document.querySelector(".revise").open = true;
    if (state.model && !state.model.meta.title) state.model.meta.title = state.prev.manifest.title;
    toast("Published edition added: unchanged paragraphs will keep their links.");
  } catch (e) { toast(e.message); }
}

// ---------- 2. chapters ----------
function renderChapters() {
  const m = state.model;
  $("how").textContent = m.how || "";
  $("warnings").innerHTML = (m.warnings || []).map((w) => `<li>${esc(w)}</li>`).join("");
  const ol = $("chapters");
  ol.innerHTML = m.chapters.map((c, i) => `<li class="${i === 0 ? "first" : ""} ${i === m.chapters.length - 1 ? "last" : ""}" data-i="${i}">
    <input value="${esc(c.title)}" aria-label="Title of chapter ${i + 1}" maxlength="200">
    <span class="wc">${wordsOf(c).toLocaleString()} words</span>
    <button type="button" class="up" title="Move up" aria-label="Move chapter ${i + 1} up">↑</button>
    <button type="button" class="down" title="Move down" aria-label="Move chapter ${i + 1} down">↓</button>
    <button type="button" class="merge" title="Join with the chapter above" aria-label="Join chapter ${i + 1} with the one above">Join</button>
    <button type="button" class="del" title="Leave this chapter out" aria-label="Leave chapter ${i + 1} out">✕</button></li>`).join("");
}
$("chapters").addEventListener("input", (e) => { const li = e.target.closest("li"); if (li) { state.model.chapters[+li.dataset.i].title = e.target.value; state.book = null; } });
$("chapters").addEventListener("click", (e) => {
  const b = e.target.closest("button"), li = e.target.closest("li"); if (!b || !li) return;
  const cs = state.model.chapters, i = +li.dataset.i;
  if (b.classList.contains("up") && i > 0) [cs[i - 1], cs[i]] = [cs[i], cs[i - 1]];
  else if (b.classList.contains("down") && i < cs.length - 1) [cs[i + 1], cs[i]] = [cs[i], cs[i + 1]];
  else if (b.classList.contains("merge") && i > 0) {
    // Nothing is lost: the joined chapter's title stays as a heading inside the chapter above.
    cs[i - 1].blocks.push({ k: "h2", html: esc(cs[i].title), text: cs[i].title }, ...cs[i].blocks);
    cs.splice(i, 1);
  } else if (b.classList.contains("del")) {
    if (cs.length === 1) return toast("A book needs at least one chapter.");
    const gone = cs.splice(i, 1)[0];
    state.undo = { i, c: gone };
    toast(`Left out “${gone.title}”. Add the file again to bring it back.`);
  } else return;
  state.book = null;
  renderChapters();
});

// ---------- 3. details, cover, pictures ----------
const form = $("details");
function fillDetails(meta) {
  form.title.value = meta.title || (state.prev && state.prev.manifest.title) || "";
  form.subtitle.value = meta.subtitle || "";
  form.authors.value = (meta.authors || []).join(", ");
  const lang = (meta.language || "en").trim();
  const opt = [...form.language.options].find((o) => o.value.toLowerCase() === lang.toLowerCase()) || [...form.language.options].find((o) => o.value === lang.slice(0, 2).toLowerCase());
  form.language.value = opt ? opt.value : "other";
  form.languageOther.value = opt ? "" : lang;
  document.querySelector(".langOther").hidden = !!opt;
  form.published.value = meta.published || String(new Date().getFullYear());
  form.description.value = meta.description || "";
  const r = String(meta.rights || "").toUpperCase();
  form.rights.value = [...form.rights.options].find((o) => o.value.toUpperCase() === r) ? [...form.rights.options].find((o) => o.value.toUpperCase() === r).value : "all-rights-reserved";
}
form.language.addEventListener("change", () => { document.querySelector(".langOther").hidden = form.language.value !== "other"; });
for (const n of ["title", "subtitle", "authors"]) form[n].addEventListener("input", () => { if (!state.cover) drawCover(); });
form.addEventListener("input", () => { state.book = null; });

const SWATCHES = [["#7a2e2a", "#f6efe3"], ["#1f3a5f", "#f3ede0"], ["#2f5d3a", "#f4efe2"], ["#1f1b16", "#e9d9b8"], ["#f1e7d3", "#3a2a1c"], ["#5b3b6b", "#f5eee6"]];
$("swatches").innerHTML = SWATCHES.map((s, i) => `<button type="button" role="radio" aria-checked="${i === 0}" aria-label="Colour ${i + 1}" style="background:${s[0]}" data-i="${i}"></button>`).join("");
$("swatches").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  state.swatch = +b.dataset.i;
  $("swatches").querySelectorAll("button").forEach((x) => x.setAttribute("aria-checked", x === b));
  state.cover = null; state.book = null; drawCover();
});
$("coverFile").addEventListener("change", async () => {
  const f = $("coverFile").files[0]; $("coverFile").value = "";
  if (!f) return;
  if (!/image\/(jpeg|png)/.test(f.type)) return toast("Please use a JPEG or PNG picture.");
  const bytes = new Uint8Array(await f.arrayBuffer());
  const img = await loadImage(URL.createObjectURL(new Blob([bytes], { type: f.type })));
  if (img.naturalWidth < 600 || img.naturalHeight < 900) toast(`That picture is small (${img.naturalWidth} × ${img.naturalHeight}). It will work, but 1200 × 1800 looks sharper.`);
  state.cover = { bytes, type: f.type }; state.book = null; drawCover();
});
$("coverClear").addEventListener("click", () => { state.cover = null; state.book = null; drawCover(); });
const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

function drawCover(cv = $("coverCanvas")) {
  const img = $("coverImg");
  if (state.cover && cv.id === "coverCanvas") {
    img.src = URL.createObjectURL(new Blob([state.cover.bytes], { type: state.cover.type }));
    img.hidden = false; cv.hidden = true; $("coverClear").hidden = false; $("swatches").hidden = true;
    $("coverWhat").textContent = state.cover.fromFile ? "Using the cover from your EPUB." : "Using your cover.";
    return;
  }
  img.hidden = true; cv.hidden = false; $("coverClear").hidden = true; $("swatches").hidden = false;
  $("coverWhat").textContent = "No cover yet, so Liber Studio makes a simple one from your title. Pick a colour:";
  const W = cv.width, H = cv.height, x = cv.getContext("2d"), [bg, fg] = SWATCHES[state.swatch], s = W / 600;
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  x.strokeStyle = fg; x.globalAlpha = .55; x.lineWidth = 2 * s; x.strokeRect(28 * s, 28 * s, W - 56 * s, H - 56 * s); x.globalAlpha = 1;
  x.fillStyle = fg; x.textAlign = "center"; x.textBaseline = "alphabetic";
  const title = form.title.value.trim() || "Your title", author = form.authors.value.trim(), sub = form.subtitle.value.trim();
  const serif = '"Iowan Old Style", Palatino, Georgia, "Times New Roman", serif';
  const wrap = (text, size, maxW) => {
    x.font = `${size}px ${serif}`; const out = []; let line = "";
    for (const w of text.split(/\s+/)) { const t = line ? line + " " + w : w; if (x.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line); return out;
  };
  let size = 72 * s, lines;
  for (; size > 30 * s; size -= 4 * s) { lines = wrap(title, size, W - 140 * s); if (lines.length <= 4 && lines.every((l) => x.measureText(l).width <= W - 140 * s)) break; }
  let y = H * 0.34 - (lines.length - 1) * size * 0.6;
  x.font = `${size}px ${serif}`;
  for (const l of lines) { x.fillText(l, W / 2, y); y += size * 1.18; }
  if (sub) { x.font = `italic ${24 * s}px ${serif}`; for (const l of wrap(sub, 24 * s, W - 160 * s).slice(0, 3)) { x.fillText(l, W / 2, y + 8 * s); y += 32 * s; } }
  x.fillRect(W / 2 - 40 * s, y + 20 * s, 80 * s, 2 * s);
  if (author) { x.font = `${30 * s}px ${serif}`; const al = wrap(author.toUpperCase(), 30 * s, W - 140 * s); let ay = H - 110 * s - (al.length - 1) * 38 * s; for (const l of al) { x.fillText(l, W / 2, ay); ay += 38 * s; } }
}
async function coverForBook() {
  if (state.cover) return { cover: state.cover, typeOnly: false };
  const cv = document.createElement("canvas"); cv.width = 1200; cv.height = 1800; cv.id = "big";
  drawCover(cv);
  const blob = await new Promise((r) => cv.toBlob(r, "image/jpeg", 0.9));
  return { cover: { bytes: new Uint8Array(await blob.arrayBuffer()), type: "image/jpeg" }, typeOnly: true };
}

function renderPictures() {
  const figs = state.model.chapters.flatMap((c) => c.blocks.filter((b) => b.k === "fig"));
  $("picsBox").hidden = !figs.length;
  $("pics").innerHTML = figs.map((b, i) => {
    const im = state.model.images.get(b.src);
    const url = im ? URL.createObjectURL(new Blob([im.bytes], { type: im.type })) : "";
    return `<div class="pic"><img src="${url}" alt=""><input data-i="${i}" value="${esc(b.alt)}" placeholder="What does this picture show?" aria-label="Description of picture ${i + 1}" maxlength="500"></div>`;
  }).join("");
  $("pics").oninput = (e) => { const i = e.target.dataset.i; if (i != null) { figs[+i].alt = e.target.value; figs[+i].text = e.target.value; state.book = null; } };
}

// ---------- 4. make and preview ----------
let assets = null;
async function getAssets() {
  if (assets) return assets;
  const [css, js] = await Promise.all([fetch("book/style.css").then((r) => r.text()), fetch("../read/liber.js").then((r) => r.text())]);
  return (assets = { styleCss: css, readerJs: js });
}
function readForm() {
  const m = state.model.meta;
  m.title = form.title.value.trim();
  m.subtitle = form.subtitle.value.trim();
  m.authors = form.authors.value.split(/\s*,\s*/).filter(Boolean);
  m.language = form.language.value === "other" ? (form.languageOther.value.trim() || "en") : form.language.value;
  m.published = (form.published.value.match(/\d{4}/) || [String(new Date().getFullYear())])[0];
  m.description = form.description.value.trim();
  m.rights = form.rights.value;
}
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.model) return;
  const btn = form.querySelector("button[type=submit]");
  btn.disabled = true; btn.textContent = "Making your book…";
  try {
    readForm();
    const a = await getAssets();
    const c = await coverForBook();
    state.book = await makeBook(state.model, { ...a, cover: c.cover, coverIsTypeOnly: c.typeOnly, prev: state.prev, slug: undefined });
    state.builds++;
    countRun(state.book.check);
    await preview(state.book);
    renderCheck(state.book);
    show(5);
    $("s4").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (err) {
    console.error(err);
    toast(err.message || "Something went wrong making the book.");
  } finally { btn.disabled = false; btn.textContent = "Make my book and preview it"; }
});

const TYPES = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", json: "application/json; charset=utf-8", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };
let swReady = null;
if ("serviceWorker" in navigator) swReady = navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready).catch(() => null);
async function preview(book) {
  const reg = swReady && await swReady;
  if (!reg || !("caches" in window)) { $("noPreview").hidden = false; $("frameWrap").hidden = true; return; }
  await caches.delete("liber-studio-preview");
  const c = await caches.open("liber-studio-preview");
  const base = new URL("preview/", location.href);
  await Promise.all([...book.files].map(([p, data]) => c.put(new URL(p, base).href, new Response(data, { headers: { "Content-Type": TYPES[p.split(".").pop().toLowerCase()] || "application/octet-stream" } }))));
  // The reader remembers your place per book: start the preview at the title page each time.
  try { for (const k of Object.keys(localStorage)) if (/preview/.test(k) && /^liber/.test(k)) localStorage.removeItem(k); } catch {}
  $("frame").src = "preview/index.html?t=" + Date.now();
  $("openTab").href = "preview/index.html";
}
document.querySelectorAll(".seg [data-size]").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".seg [data-size]").forEach((x) => x.setAttribute("aria-pressed", x === b));
  $("frameWrap").className = "frame " + b.dataset.size;
}));

// Plain-English versions of the checks an author can meet.
const AUTHOR_FIX = {
  "a11y/figure-alt": "Describe the picture in step 3 (“Describe your pictures”), then press Make my book again.",
  "content/source-branding": "Your text names Project Gutenberg or Standard Ebooks (often in a licence at the start or end). Delete that passage from your manuscript and add the file again.",
  "manifest/words": "Nothing to do: the word counts are approximate.",
  "content/chapter-size": "A very long chapter is slow on phones. Split it with Heading 1 in your manuscript.",
  "rights/public-domain": "Public domain is for old books (published 1930 or earlier). Pick another rights option or fix the year.",
  "a11y/figure-caption": "Optional: add a caption under the picture in your manuscript (Word’s Caption style, or “![description](file.jpg \"caption\")” in Markdown).",
};
function renderCheck(book) {
  const r = book.check, rep = book.report;
  const shown = r.results.filter((x) => x.level !== "info" && x.rule !== "manifest/words");
  const fails = shown.filter((x) => x.level === "fail").length;
  $("verdict").className = "verdict " + (fails ? "fail" : "pass");
  $("verdict").innerHTML = fails
    ? `<h3>Almost there: ${fails} thing${fails > 1 ? "s" : ""} to fix</h3><p>You can still download and read the book, but fix these before you share it.</p>`
    : `<h3>Your book is ready</h3><p>It passes every check in the Liber standard${shown.length ? `, with ${shown.length} suggestion${shown.length > 1 ? "s" : ""} below` : ""}.</p>`;
  const groups = new Map();
  for (const x of shown) { const g = groups.get(x.rule) || groups.set(x.rule, []).get(x.rule); g.push(x); }
  $("results").innerHTML = [...groups].map(([rule, xs]) => `<li><span class="lvl ${xs[0].level}">${xs[0].level === "fail" ? "Fix" : "Suggestion"}</span> ${esc(xs[0].message)}${xs.length > 1 ? ` <small>(and ${xs.length - 1} more like it)</small>` : ""}<span class="fix">${esc(AUTHOR_FIX[rule] || xs[0].fix)}</span></li>`).join("");
  const kept = state.prev ? ` Kept ${rep.keptIds} paragraph links from the published edition; ${rep.newIds} new paragraph${rep.newIds === 1 ? "" : "s"}${rep.removedIds ? `; ${rep.removedIds} removed (links to those open the chapter instead)` : ""}.` : "";
  $("summary").textContent = `${rep.chapters} chapters, ${rep.paragraphs.toLocaleString()} paragraphs with their own links, ${rep.words.toLocaleString()} words${rep.notes ? `, ${rep.notes} notes` : ""}${rep.pictures ? `, ${rep.pictures} pictures` : ""}.${kept}`;
}

// ---------- 5. download ----------
function save(bytes, name, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  state.saved = true;
}
async function ensureBook() { if (!state.book) { form.requestSubmit(); toast("Your changes are being applied first. Press download again in a moment."); return null; } return state.book; }
$("dlLiber").addEventListener("click", async () => { const b = await ensureBook(); if (b) save(await packLiber(b.files), `${b.slug}.liber`, "application/vnd.liber+zip"); });
$("dlFolder").addEventListener("click", async () => { const b = await ensureBook(); if (b) save(await packFolder(b.files, b.slug), `${b.slug}-web.zip`, "application/zip"); });
$("dlEpub").addEventListener("click", async () => {
  const b = await ensureBook(); if (!b) return;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const get = (f) => b.files.get(f);
  const src = { slug: b.slug, has: (f) => b.files.has(f), text: (f) => { const d = get(f); return typeof d === "string" ? d : dec.decode(d); }, bytes: (f) => { const d = get(f); return typeof d === "string" ? enc.encode(d) : d; } };
  const e = buildEpubEntries(src, { web: null, authorEdition: true, publisher: b.manifest.authors.map((a) => a.name).join(", ") });
  save(await writeZip(e.entries, e.date), `${b.slug}.epub`, "application/epub+zip");
});
window.addEventListener("beforeunload", (e) => { if (state.model && !state.saved) { e.preventDefault(); e.returnValue = ""; } });

// ---------- feedback ----------
const NOTE_API = "https://hxoagtvagflcnkedhasl.supabase.co/rest/v1/feedback", NOTE_KEY = "sb_publishable_7t3f-6kOy1rO5jDcrWRzQw_IkZ8-5ic";
const fb = $("fb"), fbForm = $("fbForm");
document.querySelectorAll("[data-fb]").forEach((b) => b.addEventListener("click", () => { if (fb.showModal) fb.showModal(); else fb.setAttribute("open", ""); setTimeout(() => fbForm.message.focus(), 50); }));
$("fbCancel").addEventListener("click", () => fb.close());
fbForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const send = fbForm.querySelector("button[type=submit]");
  if (fbForm.website.value) { fb.close(); return toast("Thanks, sent."); }
  const last = +(localStorage.getItem("liber:studio-note") || 0);
  if (Date.now() - last < 60000) return toast("Please wait a minute before sending another.");
  let msg = fbForm.message.value.trim();
  if (msg.length < 3) return toast("Please write a few words.");
  if (fbForm.context.checked) {
    const ctx = [`step ${state.step}`, state.kind && `${state.kind} manuscript`, state.model && `${state.model.chapters.length} chapters`, state.book && (state.book.check.status === "pass" ? "check passed" : "check failed"), state.prev && "revision"].filter(Boolean).join(", ");
    msg = `[Liber Studio · ${ctx}]\n\n${msg}`;
  } else msg = `[Liber Studio]\n\n${msg}`;
  send.disabled = true; send.textContent = "Sending…";
  try {
    const r = await fetch(NOTE_API, { method: "POST", headers: { apikey: NOTE_KEY, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ kind: "note", message: msg.slice(0, 4000), email: fbForm.email.value.trim() || null, page: (location.origin + location.pathname).slice(0, 500), device: fbForm.context.checked ? navigator.userAgent.slice(0, 400) : null }) });
    if (!r.ok) throw new Error(r.status);
    localStorage.setItem("liber:studio-note", Date.now());
    fbForm.reset(); fb.close(); toast("Thank you. Your feedback is sent.");
  } catch { toast("Couldn’t send just now. Please try again, or use the GitHub links."); }
  finally { send.disabled = false; send.textContent = "Send"; }
});
drawCover();

if (location.hash === "#feedback") setTimeout(() => document.querySelector("[data-fb]").click(), 300);
