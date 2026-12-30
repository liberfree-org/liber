// The picture a shared reading-path link shows: the path's title, its goal and its covers, 1200 x 630 (LinkedIn, X, iMessage,
// Slack). Drawn at every build with the Chrome that GitHub's runners have, driven over its DevTools socket, so there is no
// package to install and a changed path or cover gets a new picture by itself. Without Chrome it draws nothing and says so,
// and the page keeps the first book's cover: a picture must never stop a deploy.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const CHROMES = [process.env.CHROME, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/opt/pw-browsers/chromium"];
const MOST = 5; // covers in one picture
const fonts = new URL("../tools/covers/fonts/", import.meta.url).href;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const html = (p, covers) => `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: EBG; src: url("${fonts}ebg-semibold.ttf"); font-weight: 600; }
@font-face { font-family: EBG; src: url("${fonts}ebg-regular.ttf"); font-weight: 400; }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; padding: 48px 64px; background: #0f1418; color: #e9eef1; font-family: EBG, serif; display: flex; flex-direction: column; overflow: hidden; }
.k { font-size: 28px; color: #3fb5ad; }
h1 { font-size: 66px; line-height: 1.06; font-weight: 600; margin: 8px 0 10px; text-wrap: balance; }
.g { font-size: 31px; line-height: 1.25; color: #b9c4cb; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.c { flex: 1; min-height: 0; margin-top: 28px; display: flex; gap: 20px; }
.c img { height: 100%; max-height: 330px; aspect-ratio: 2/3; max-width: 198px; object-fit: contain; object-position: left top; border-radius: 3px; }
.few img { max-width: 220px; }
</style><p class="k">Bookstream · Reading path</p><h1>${esc(p.title)}</h1><p class="g">${esc(p.goal || "")}</p>
<div class="c${covers.length < 5 ? " few" : ""}">${covers.map((c) => `<img src="${pathToFileURL(c).href}">`).join("")}</div>`;

/** Draws one picture per item: { path, covers: [file], out: file }. Returns a Map of path slug to a short fingerprint. */
export async function drawPathPictures(items) {
  const done = new Map();
  const chrome = CHROMES.find((f) => f && existsSync(f));
  if (!chrome) { console.warn("::warning::Path pictures: no Chrome here, so path links show the first book's cover."); return done; }
  const dir = mkdtempSync(join(tmpdir(), "path-pictures-"));
  const child = spawn(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files", "--remote-debugging-port=0", `--user-data-dir=${join(dir, "profile")}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  let ws;
  const late = (ms, what) => new Promise((_, no) => setTimeout(() => no(new Error(`${what} took over ${ms / 1000} s`)), ms).unref());
  try {
    const address = await Promise.race([late(30000, "starting Chrome"), new Promise((yes, no) => {
      let log = "";
      child.on("error", no);
      child.on("exit", (code) => no(new Error(`Chrome stopped (${code}): ${log.slice(-300)}`)));
      child.stderr.on("data", (d) => { log += d; const m = /DevTools listening on (ws:\S+)/.exec(log); if (m) yes(m[1]); });
    })]);
    ws = new WebSocket(address);
    await new Promise((yes, no) => { ws.onopen = yes; ws.onerror = () => no(new Error("Chrome's DevTools socket did not open")); });
    let n = 0, sessionId;
    const waiting = new Map();
    ws.onmessage = ({ data }) => { const m = JSON.parse(data); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.yes(m.result); } };
    const call = (method, params = {}) => Promise.race([late(30000, method), new Promise((yes, no) => { waiting.set(++n, { yes, no }); ws.send(JSON.stringify({ id: n, method, params, sessionId })); })]);
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    ({ sessionId } = await call("Target.attachToTarget", { targetId, flatten: true }));
    await call("Emulation.setDeviceMetricsOverride", { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
    const file = join(dir, "picture.html");
    for (const { path, covers, out } of items) {
      const code = html(path, covers.slice(0, MOST));
      writeFileSync(file, code);
      // A new address each time, so the wait below can't be answered by the page before it.
      const url = `${pathToFileURL(file).href}?${path.slug}`;
      await call("Page.navigate", { url });
      const { result } = await call("Runtime.evaluate", { awaitPromise: true, returnByValue: true, expression: `(async () => {
        if (document.readyState !== "complete") await new Promise((r) => addEventListener("load", r));
        await document.fonts.ready;
        return location.href === ${JSON.stringify(url)} && document.images.length > 0 && [...document.images].every((i) => i.naturalWidth > 0);
      })()` });
      if (result.value !== true) throw new Error(`${path.slug}: a cover didn't load`);
      const { data } = await call("Page.captureScreenshot", { format: "jpeg", quality: 86 });
      const jpg = Buffer.from(data, "base64");
      writeFileSync(out, jpg);
      done.set(path.slug, createHash("sha256").update(jpg).digest("hex").slice(0, 10));
    }
    console.log(`Path pictures: ${done.size} drawn`);
  } catch (e) {
    console.warn(`::warning::Path pictures: ${done.size} of ${items.length} drawn, then: ${e.message}. The others show the first book's cover.`);
  } finally {
    ws?.close();
    if (child.exitCode === null && child.signalCode === null) { const gone = new Promise((r) => child.once("exit", r)); child.kill("SIGKILL"); await gone; }
    // Chrome's helper processes can still be writing here for a moment. A temporary folder left behind is harmless.
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { console.log(`Path pictures: left ${dir} behind (${e.code})`); }
  }
  return done;
}
