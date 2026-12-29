// A small zip writer for browsers and Node 18+, no packages. Same layout as tools/liber-pack.mjs:
// "mimetype" first and stored, then every file in sorted order, fixed timestamps, so the same book
// always makes the same bytes. Licence: MIT, The Liber contributors.
export const LIBER_MIMETYPE = "application/vnd.liber+zip";
const enc = new TextEncoder();
const TABLE = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

async function deflateRaw(data) {
  if (typeof CompressionStream === "function") {
    const s = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  const zlib = await import("node:zlib");
  return new Uint8Array(zlib.deflateRawSync(data, { level: 9 }));
}

/** entries: [{ name, data: string | Uint8Array, store? }] -> Uint8Array */
export async function writeZip(entries, date = new Date(Date.UTC(2026, 0, 1))) {
  const dosTime = (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1);
  const dosDate = ((date.getUTCFullYear() - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();
  const parts = [], central = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const raw = typeof e.data === "string" ? enc.encode(e.data) : new Uint8Array(e.data);
    const store = e.store || /\.(jpe?g|png|webp|gif|mp3|m4a|woff2?)$/i.test(e.name);
    const body = store ? raw : await deflateRaw(raw);
    const crc = crc32(raw);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, e.name === "mimetype" ? 0 : 0x0800, true);
    h.setUint16(8, store ? 0 : 8, true); h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true);
    h.setUint32(14, crc, true); h.setUint32(18, body.length, true); h.setUint32(22, raw.length, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, body);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, e.name === "mimetype" ? 0 : 0x0800, true);
    c.setUint16(10, store ? 0 : 8, true); c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true);
    c.setUint32(16, crc, true); c.setUint32(20, body.length, true); c.setUint32(24, raw.length, true);
    c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + body.length;
  }
  const size = central.reduce((n, b) => n + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, b) => n + b.length, 0));
  let p = 0; for (const b of all) { out.set(b, p); p += b.length; }
  return out;
}

/** files: Map<path, string|Uint8Array> -> .liber bytes. prefix puts everything inside one folder (for "download the folder"). */
export function packLiber(files) {
  const names = [...files.keys()].filter((n) => n !== "mimetype").sort();
  return writeZip([{ name: "mimetype", data: LIBER_MIMETYPE, store: true }, ...names.map((name) => ({ name, data: files.get(name) }))]);
}
export function packFolder(files, folder) {
  const names = [...files.keys()].filter((n) => n !== "mimetype").sort();
  return writeZip(names.map((name) => ({ name: `${folder}/${name}`, data: files.get(name) })));
}
