// Minimal zip reader for .liber files. No packages: works in Node 18+ and in modern browsers.
// readZip(bytes) -> { entries: [{ name, method, flags, size, csize, offset, index }], read(name) -> Promise<Uint8Array> }
// Licence: MIT.

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

async function inflateRaw(data) {
  if (typeof DecompressionStream === "function") {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const zlib = await import("node:zlib");
  return new Uint8Array(zlib.inflateRawSync(data));
}

export function readZip(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  // End of central directory: last 22..65557 bytes.
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
    if (u32(b, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not a zip file (no end-of-archive record)");
  const count = u16(b, eocd + 10);
  let p = u32(b, eocd + 16);
  const dec = new TextDecoder();
  const entries = [];
  for (let i = 0; i < count; i++) {
    if (u32(b, p) !== 0x02014b50) throw new Error("damaged zip (bad central directory)");
    const flags = u16(b, p + 8), method = u16(b, p + 10);
    const csize = u32(b, p + 20), size = u32(b, p + 24);
    const nlen = u16(b, p + 28), xlen = u16(b, p + 30), clen = u16(b, p + 32);
    const offset = u32(b, p + 42);
    const name = dec.decode(b.subarray(p + 46, p + 46 + nlen));
    entries.push({ name, method, flags, size, csize, offset, index: i });
    p += 46 + nlen + xlen + clen;
  }
  const byName = new Map(entries.map((e) => [e.name, e]));
  async function read(name) {
    const e = byName.get(name);
    if (!e) throw new Error(`${name}: not in the zip`);
    if (e.flags & 1) throw new Error(`${name}: encrypted`);
    const h = e.offset;
    if (u32(b, h) !== 0x04034b50) throw new Error(`${name}: damaged zip (bad local header)`);
    const start = h + 30 + u16(b, h + 26) + u16(b, h + 28);
    const data = b.subarray(start, start + e.csize);
    if (e.method === 0) return data;
    if (e.method === 8) return inflateRaw(data);
    throw new Error(`${name}: unsupported compression method ${e.method}`);
  }
  // Local header of the first entry, to check how mimetype is really stored.
  const first = entries.length ? { name: dec.decode(b.subarray(30, 30 + u16(b, 26))), method: u16(b, 8), extra: u16(b, 28) } : null;
  return { entries, read, first };
}
