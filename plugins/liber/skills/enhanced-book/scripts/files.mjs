// Works out what a file is and turns it into something a book can hold. Every outside program works on a copy in a
// temporary folder: some leave lock files beside what they open, and the author's folder must never change.
// Uses what is installed (LibreOffice, pandoc, poppler, ffmpeg, ImageMagick, Calibre, or macOS's own textutil and
// sips) and says what is missing. Node 18+, no packages, no network. Licence: MIT, The Liber contributors.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, writeFileSync, openSync, readSync, closeSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { importManuscript } from "./engine/write/lib/studio.mjs";
import { writeZip } from "./engine/write/lib/zipwrite.mjs";

const EXT = {
  text: "epub docx dotx docm md markdown mdown mkd txt text html htm xhtml rtf rtfd odt ott sxw doc dot wps wpd abw pages fodt rst org tex latex textile fb2 pdf mobi azw azw3 prc lit lrf pdb scriv fountain fdx mht",
  picture: "jpg jpeg jpe jfif png gif webp avif svg svgz tif tiff bmp heic heif jp2 j2k psd psb xcf ico tga pcx ppm pgm pnm dng cr2 cr3 nef arw orf rw2 raf eps ai indd",
  audio: "mp3 m4a m4b aac wav wave flac ogg oga opus aif aiff aifc wma amr ac3 caf mka ape au",
  video: "mp4 m4v mov webm mkv avi wmv mpg mpeg mts m2ts 3gp 3g2 flv ogv vob ts",
  material: "csv tsv xls xlsx ods numbers ppt pptx odp key json yaml yml xml bib ris enw gpx kml kmz geojson srt vtt eml msg",
};
const TYPE = new Map(Object.entries(EXT).flatMap(([t, l]) => l.split(" ").map((e) => [e, t])));
export const isJunk = (n) => /^(\.|~\$|~WRL|\.~lock)|^(Thumbs\.db|ehthumbs\.db|desktop\.ini|Icon\r?|__MACOSX)$|\.(tmp|part|crdownload|lnk|url|webloc)$/i.test(n);
export const extOf = (f) => extname(f).slice(1).toLowerCase();

/** What a file is, by its first bytes when they say so, or else by its name. */
export function typeOf(path) {
  if (statSync(path).isDirectory()) return { type: "text", ext: extOf(path) };   // .rtfd, .pages, .scriv: a folder that acts as one file
  const e = extOf(path), buf = Buffer.alloc(4100), fd = openSync(path, "r"), n = readSync(fd, buf, 0, 4100, 0);
  closeSync(fd);
  const s = buf.toString("latin1", 0, n), is = (type, real) => ({ type, ext: real });
  if (/^(gdoc|gsheet|gslides|icloud)$/.test(e)) return { type: "pointer", ext: e };
  if (!n) return { type: "empty", ext: e };
  if (s.startsWith("\xff\xd8\xff")) return is("picture", "jpg");
  if (s.startsWith("\x89PNG")) return is("picture", "png");
  if (/^GIF8/.test(s)) return is("picture", "gif");
  if (s.startsWith("RIFF")) return s.slice(8, 12) === "WEBP" ? is("picture", "webp") : s.slice(8, 12) === "WAVE" ? is("audio", "wav") : is("video", "avi");
  if (s.startsWith("%PDF")) return is("text", "pdf");
  if (s.startsWith("{\\rtf")) return is("text", "rtf");
  if (s.startsWith("fLaC")) return is("audio", "flac");
  if (s.startsWith("ID3")) return is("audio", "mp3");
  if (s.slice(4, 8) === "ftyp") { const b = s.slice(8, 12); return /^(hei|hev|mif1|msf1)/.test(b) ? is("picture", "heic") : /^avi/.test(b) ? is("picture", "avif") : /^M4[AB]/.test(b) || TYPE.get(e) === "audio" ? is("audio", "m4a") : is("video", b === "qt  " ? "mov" : "mp4"); }
  if (s.startsWith("\xd0\xcf\x11\xe0")) return TYPE.has(e) ? { type: TYPE.get(e), ext: e } : is("text", "doc");
  if (s.startsWith("PK") && !TYPE.has(e)) return is("archive", "zip");
  if (TYPE.has(e)) return { type: TYPE.get(e), ext: e };
  if (/^(zip|rar|7z|tar|gz)$/.test(e)) return { type: "archive", ext: e };
  if (/<html[\s>]|<!doctype html/i.test(s)) return is("text", "html");
  return s.includes("\0") ? { type: "unknown", ext: e } : is("text", "txt");
}

/* ---------- outside programs ---------- */

const found = new Map();
export function has(cmd) {
  if (/^(\/|[A-Z]:)/.test(cmd)) return existsSync(cmd);
  if (!found.has(cmd)) { const r = spawnSync(process.platform === "win32" ? "where" : "which", [cmd], { encoding: "utf8" }); found.set(cmd, r.status === 0); }
  return found.get(cmd);
}
/** Tries each program in turn, in a temporary folder holding a copy; the first that makes the wanted file wins. */
let cache = null;
/** Where converted files are kept, so a rebuild doesn't convert them again. */
export function keepIn(dir) { mkdirSync(dir, { recursive: true }); cache = dir; }
function convert(path, ext, want, tries, tag = "") {
  const kept = cache && !statSync(path).isDirectory() ? join(cache, `${createHash("sha256").update(readFileSync(path)).update(tag).digest("hex").slice(0, 24)}.${want}`) : null;
  if (kept && existsSync(kept)) return new Uint8Array(readFileSync(kept));
  const made = convertNow(path, ext, want, tries);
  if (made && kept) writeFileSync(kept, made);
  return made;
}
function convertNow(path, ext, want, tries) {
  const dir = mkdtempSync(join(tmpdir(), "liber-in-")), src = `source.${ext}`, out = `result.${want}`;
  try {
    cpSync(path, join(dir, src), { recursive: true });
    for (const [cmd, args, made = out] of tries(src, out, dir)) {
      if (!has(cmd)) continue;
      spawnSync(cmd, args, { cwd: dir, encoding: "utf8", maxBuffer: 1 << 28, timeout: 1000 * 60 * 30 });
      const f = join(dir, made);
      if (existsSync(f) && statSync(f).size) return new Uint8Array(readFileSync(f));
    }
    return null;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const names = (tries) => [...new Set(tries("a", "b", "c").map((t) => ({ soffice: "LibreOffice", libreoffice: "LibreOffice", pdftotext: "poppler", magick: "ImageMagick", convert: "ImageMagick", "ebook-convert": "Calibre" })[t[0]] || (/LibreOffice/.test(t[0]) ? "LibreOffice" : t[0])))].join(" or ");
export class Missing extends Error {}

/* ---------- words ---------- */

const office = (to) => (src, out, dir) => ["soffice", "libreoffice", "/Applications/LibreOffice.app/Contents/MacOS/soffice", "C:/Program Files/LibreOffice/program/soffice.exe"].map((c) => [c, [`-env:UserInstallation=file://${dir.startsWith("/") ? "" : "/"}${dir.replace(/\\/g, "/")}/profile`, "--headless", "--convert-to", to, src], `source.${to}`]);
const WORDS = {
  docx: (src, out, dir) => [...office("docx")(src, out, dir), ["textutil", ["-convert", "docx", "-output", out, src]], ["pandoc", [src, "-o", out]]],
  viaPandoc: (src, out, dir) => [["pandoc", [src, "-o", out]], ...office("docx")(src, out, dir)],
  epub: (src, out) => [["ebook-convert", [src, out]]],
  pdf: (src, out) => [["pdftotext", ["-enc", "UTF-8", "-nopgbrk", src, out]]],
};
const td = (bytes) => { try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder(bytes[0] === 0xff || bytes[0] === 0xfe ? (bytes[0] === 0xff ? "utf-16le" : "utf-16be") : "windows-1252").decode(bytes); } };
const htmlText = (bytes) => { const cs = (Buffer.from(bytes.slice(0, 2000)).toString("latin1").match(/charset=["']?([\w-]+)/i) || [])[1]; if (cs && !/^utf-?8$/i.test(cs)) { try { return new TextDecoder(cs).decode(bytes); } catch { /* an unknown name: guess */ } } return td(bytes); };
const escX = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/** A web page (and the pictures it shows) as a small EPUB, so it goes through the same careful reader. */
async function fromHtml(path, bytes, root, used) {
  let html = htmlText(bytes);
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]?.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() || "", pics = new Map(), missing = [];
  html = html.replace(/<(script|style|nav|template)\b[\s\S]*?<\/\1>/gi, "").replace(/(<img\b[^>]*?\bsrc\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (m, pre, a, b, c) => {
    const src = a ?? b ?? c; let bytes2, ext;
    const data = src.match(/^data:image\/(png|jpe?g|gif|webp);base64,([\s\S]+)$/i);
    if (data) { bytes2 = Buffer.from(data[2], "base64"); ext = data[1].toLowerCase(); }
    else {
      let f; try { f = resolve(dirname(path), decodeURIComponent(src.split(/[?#]/)[0])); } catch { f = ""; }
      if (/^[a-z]+:/i.test(src) || !f.startsWith(resolve(root) + sep) || !existsSync(f)) { missing.push(src.slice(0, 80)); return m; }
      used.add(relative(root, f).split(sep).join("/"));
      const p = picture(f); bytes2 = p.bytes; ext = p.ext;
    }
    const name = `img-${pics.size + 1}.${ext.replace("jpeg", "jpg")}`; pics.set(name, new Uint8Array(bytes2));
    return `${pre}"${name}"`;
  });
  const body = (html.match(/<body[^>]*>([\s\S]*)<\/body>/i) || [, html.replace(/<head[\s\S]*?<\/head>/i, "")])[1];
  const at = (tag) => [...body.matchAll(new RegExp(`<${tag}[\\s>]`, "gi"))].map((m) => m.index), h1 = at("h1"), h2 = at("h2");
  let cuts = h1.length > 1 ? h1 : h2.length > 1 ? h2 : [], head = null;
  if (h1.length === 1 && cuts === h2 && h1[0] < h2[0]) head = body.slice(h1[0], h2[0]).match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1].replace(/<[^>]+>/g, "").trim();
  const parts = cuts.length ? [body.slice(0, cuts[0]), ...cuts.map((c, i) => body.slice(c, cuts[i + 1]))] : [body];
  if (head) parts[0] = parts[0].replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, "");
  const files = new Map([["META-INF/container.xml", '<container><rootfiles><rootfile full-path="b.opf"/></rootfiles></container>']]), docs = parts.filter((p) => p.replace(/<(?!img)[^>]+>/g, "").trim());
  docs.forEach((p, i) => files.set(`d${i}.xhtml`, `<html><body>${p}</body></html>`));
  for (const [n, b] of pics) files.set(n, b);
  files.set("b.opf", `<package><metadata xmlns:dc="x">${head || title ? `<dc:title>${escX(head || title)}</dc:title>` : ""}</metadata><manifest>${docs.map((_, i) => `<item id="d${i}" href="d${i}.xhtml" media-type="application/xhtml+xml"/>`).join("")}</manifest><spine>${docs.map((_, i) => `<itemref idref="d${i}"/>`).join("")}</spine></package>`);
  const model = await importManuscript("page.epub", await writeZip([...files].map(([name, data]) => ({ name, data })), new Date("2020-01-01T00:00:00Z")));
  if (missing.length) model.warnings = [...(model.warnings || []), `${missing.length} pictures on this page are not in the folder: ${missing.slice(0, 3).join(", ")}`];
  return model;
}

/** Lines of a PDF back into paragraphs. A PDF has no structure, so a person or Claude has to look this over. */
function fromPdfText(t) {
  const lines = t.replace(/\r/g, "").split("\n"), count = new Map();
  for (const l of lines) { const k = l.trim().replace(/\d+/g, "#"); if (k) count.set(k, (count.get(k) || 0) + 1); }
  const kept = lines.filter((l) => { const k = l.trim().replace(/\d+/g, "#"); return !(k === "#" || (k.length < 70 && count.get(k) > 5)); });
  const long = kept.map((l) => l.trim().length).sort((a, b) => a - b)[Math.floor(kept.length * 0.8)] || 60, out = [];
  let cur = "";
  const end = () => { if (cur.trim()) out.push(cur.trim()); cur = ""; };
  for (const l of kept) {
    const s = l.trim();
    if (!s) { if (!cur || /[.!?:”"’')\]]$/.test(cur.trim()) || cur.trim().length < long * 0.7) end(); continue; }
    if (/^(chapter|part|prologue|epilogue|book)\b.{0,40}$/i.test(s) && !/[.,;]$/.test(s.replace(/\.$/, ""))) { end(); out.push(`# ${s}`); continue; }
    cur = /[a-z]-$/.test(cur) && /^[a-z]/.test(s) ? cur.slice(0, -1) + s : cur ? `${cur} ${s}` : s;
    if (/[.!?”"]$/.test(s) && s.length < long * 0.75) end();
  }
  end();
  return out.join("\n\n");
}

/** Reads a text file of nearly any kind: { title details, chapters, pictures, warnings }, as Liber Studio makes them. */
export async function readText(path, ext, { root, used = new Set(), pictures = new Map() } = {}) {
  const bytes = (statSync(path).isDirectory() ? null : new Uint8Array(readFileSync(path)));
  if (/^(html|htm|xhtml|mht)$/.test(ext)) return fromHtml(path, bytes, root, used);
  if (/^(epub|docx|dotx|docm)$/.test(ext)) { const m = await importManuscript(ext === "epub" ? "a.epub" : "a.docx", bytes); m.converted = null; return m; }
  if (/^(md|markdown|mdown|mkd|txt|text|fountain)$/.test(ext)) {
    const t = td(bytes);
    for (const [name] of pictures) if (t.includes(`(${name}`) || t.includes(`/${name}`) || t.includes(encodeURI(name))) used.add(pictures.get(name).path);
    const extra = new Map([...pictures].filter(([, p]) => used.has(p.path)).map(([n, p]) => { const q = picture(p.full); return [n, { bytes: q.bytes, type: `image/${q.ext === "jpg" ? "jpeg" : q.ext}` }]; }));
    return importManuscript("a.md", new TextEncoder().encode(t), extra);
  }
  if (ext === "pdf") {
    const raw = convert(path, ext, "txt", WORDS.pdf);
    if (!raw) throw new Missing(`reading a PDF needs ${names(WORDS.pdf)}`);
    const text = fromPdfText(td(raw));
    if (text.split(/\s+/).length < 30) throw new Missing("this PDF is a scan: it holds pictures of pages, not words");
    const m = await importManuscript("a.md", new TextEncoder().encode(text)); m.converted = text; m.rough = true; return m;
  }
  if (/^(mobi|azw|azw3|prc|lit|lrf|pdb)$/.test(ext)) {
    const e = convert(path, ext, "epub", WORDS.epub);
    if (!e) throw new Missing(`a Kindle or other e-reader file needs ${names(WORDS.epub)}, and can't be read if it is locked. An EPUB or Word version is better`);
    return importManuscript("a.epub", e);
  }
  const way = /^(rst|org|tex|latex|textile|fb2)$/.test(ext) ? WORDS.viaPandoc : WORDS.docx, d = convert(path, ext, "docx", way);
  if (!d) throw new Missing(ext === "pages" ? "a Pages file can't be read here. In Pages, choose File › Export To › Word" : ext === "scriv" ? "a Scrivener project has to be exported: File › Compile, to Word or EPUB" : `a .${ext} file needs ${names(way)}`);
  return importManuscript("a.docx", d);
}

/* ---------- pictures, sound, film ---------- */

const flat = (out) => (extOf(out) === "jpg" ? ["-background", "white", "-flatten"] : []);
const PICS = (src, out) => [["magick", [`${src}[0]`, "-auto-orient", "-resize", "2000x2000>", ...flat(out), "-quality", "88", out]], ["convert", [`${src}[0]`, "-auto-orient", ...flat(out), "-resize", "2000x2000>", "-quality", "88", out]], ["sips", ["-s", "format", extOf(out) === "png" ? "png" : "jpeg", "-Z", "2000", src, "--out", out]], ["ffmpeg", ["-v", "error", "-i", src, "-frames:v", "1", "-vf", "scale='min(2000,iw)':-2", "-q:v", "3", out]],
  ["heif-convert", [src, out]], ["python3", ["-c", "import sys\ntry:\n import pillow_heif; pillow_heif.register_heif_opener()\nexcept ImportError: pass\nfrom PIL import Image, ImageOps\ni=ImageOps.exif_transpose(Image.open(sys.argv[1])); i.thumbnail((2000,2000)); i.convert('RGBA' if sys.argv[2].endswith('png') else 'RGB').save(sys.argv[2])", src, out]]];
const VECTOR = (src, out) => [["rsvg-convert", ["-w", "1600", "-o", out, src]], ["inkscape", [src, "-w", "1600", "-o", out]], ...PICS(src, out)];

/** A picture as a JPEG or PNG of sensible size. A small one of those two is taken as it is. */
export function picture(path) {
  const { ext } = typeOf(path), size = statSync(path).size;
  if (/^(jpg|png)$/.test(ext) && size < 1.5e6) return { bytes: new Uint8Array(readFileSync(path)), ext };
  const want = /^(svg|svgz|gif|ico|eps|ai)$/.test(ext) ? "png" : "jpg";
  const made = convert(path, ext, want, /^svgz?$/.test(ext) ? VECTOR : PICS);
  if (made) return { bytes: made, ext: want };
  if (/^(jpg|png)$/.test(ext)) return { bytes: new Uint8Array(readFileSync(path)), ext };
  throw new Missing(`a .${ext} picture needs ${names(PICS)} to become a JPEG`);
}

const probe = (path) => { const r = has("ffprobe") ? spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height:format=duration", "-of", "json", path], { encoding: "utf8" }) : null; try { return JSON.parse(r.stdout); } catch { return null; } };
export function facts(path, type) {
  if (type === "picture") {
    const r = has("identify") ? spawnSync("identify", ["-format", "%w %h\n", `${path}[0]`], { encoding: "utf8" }) : null, m = r?.stdout?.match(/^(\d+) (\d+)/);
    if (m) return { width: +m[1], height: +m[2] };
    const v = probe(path)?.streams?.find((s) => s.width); return v ? { width: v.width, height: v.height } : {};
  }
  const p = probe(path); if (!p) return {};
  const v = p.streams?.find((s) => s.codec_type === "video" && s.width);
  return { seconds: Math.round(+p.format?.duration || 0), ...(type === "video" && v ? { width: v.width, height: v.height } : {}) };
}
export function sound(path, voice) {
  const { ext } = typeOf(path);
  if (/^(mp3|m4a)$/.test(ext)) return { bytes: new Uint8Array(readFileSync(path)), ext };
  const made = convert(path, ext, "mp3", (src, out) => [["ffmpeg", ["-v", "error", "-i", src, "-vn", "-map_metadata", "-1", ...(voice ? ["-ac", "1", "-b:a", "64k"] : ["-b:a", "128k"]), out]], ["afconvert", ["-f", "m4af", "-d", "aac", src, "result.m4a"], "result.m4a"]], voice ? "voice" : "");
  if (made) return { bytes: made, ext: made[4] === 0x66 && made[5] === 0x74 ? "m4a" : "mp3" };
  throw new Missing(`a .${ext} recording needs ffmpeg to become an MP3`);
}
export function film(path) {
  const { ext } = typeOf(path), p = probe(path), v = p?.streams?.find((s) => s.codec_type === "video"), a = p?.streams?.find((s) => s.codec_type === "audio");
  const plays = ext === "mp4" && (!p || (v?.codec_name === "h264" && (!a || /^(aac|mp3)$/.test(a.codec_name)) && v.width <= 1920));
  const bytes = plays ? new Uint8Array(readFileSync(path)) : convert(path, ext, "mp4", (src, out) => [["ffmpeg", ["-v", "error", "-i", src, "-map_metadata", "-1", "-vf", "scale='min(1280,iw)':-2", "-c:v", "libx264", "-crf", "24", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out]]]);
  if (!bytes) throw new Missing(`a .${ext} film needs ffmpeg to become an MP4`);
  const still = convert(path, ext, "jpg", (src, out) => [["ffmpeg", ["-v", "error", "-ss", String(Math.min(3, (+p?.format?.duration || 0) * 0.2)), "-i", src, "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-q:v", "3", out]]]);
  if (!still) throw new Missing("a film needs ffmpeg to make the still picture shown before it plays");
  return { bytes, ext: "mp4", still };
}
