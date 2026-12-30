// Byte-level helpers shared by all exporters: CRC32, PNG encoder, ZIP/USDZ packer, growable writer.
import { deflateSync, zlibSync } from 'fflate';
import type { Image2D } from '../textures';

const enc = new TextEncoder();
export const utf8 = (s: string) => enc.encode(s);

let CRC_TABLE: Uint32Array | null = null;
export function crc32(data: Uint8Array, seed = 0): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let c = (seed ^ 0xffffffff) >>> 0;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function concat(parts: Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** 8-bit PNG (gray / RGB / RGBA) with Sub filtering. RGB under zero alpha is preserved (no premultiply). */
export function encodePNG(img: Image2D): Uint8Array {
  const { width: w, height: h, channels: ch, data } = img;
  const colorType = ch === 1 ? 0 : ch === 3 ? 2 : 6;
  const stride = w * ch;
  const raw = new Uint8Array((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const ro = y * (stride + 1);
    const so = y * stride;
    raw[ro] = 1; // Sub
    for (let i = 0; i < stride; i++) {
      const left = i >= ch ? data[so + i - ch] : 0;
      raw[ro + 1 + i] = (data[so + i] - left) & 255;
    }
  }
  const idat = zlibSync(raw, { level: 6 });
  const chunk = (type: string, body: Uint8Array) => {
    const out = new Uint8Array(12 + body.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, body.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(body, 8);
    const crc = crc32(out.subarray(4, 8 + body.length));
    dv.setUint32(8 + body.length, crc);
    return out;
  };
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  return concat([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', new Uint8Array(0))]);
}

export interface ZipEntry {
  name: string;
  data: Uint8Array;
  /** store without compression (PNG, USDZ) */
  store?: boolean;
}

/** Minimal ZIP writer. `align` (e.g. 64) pads local headers so stored data is aligned — required by USDZ. */
export function zip(entries: ZipEntry[], opts: { align?: number } = {}): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const e of entries) {
    const name = utf8(e.name);
    const crc = crc32(e.data);
    const store = !!e.store || e.data.length < 64;
    const body = store ? e.data : deflateSync(e.data, { level: 6 });
    const method = store ? 0 : 8;
    let extra = new Uint8Array(0);
    if (opts.align) {
      let padN = (opts.align - ((offset + 30 + name.length) % opts.align)) % opts.align;
      if (padN > 0 && padN < 4) padN += opts.align;
      if (padN > 0) {
        extra = new Uint8Array(padN);
        const edv = new DataView(extra.buffer);
        edv.setUint16(0, 0x1986, true);
        edv.setUint16(2, padN - 4, true);
      }
    }
    const lh = new Uint8Array(30 + name.length + extra.length);
    const dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true);
    dv.setUint16(8, method, true);
    dv.setUint16(10, dosTime, true);
    dv.setUint16(12, dosDate, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, body.length, true);
    dv.setUint32(22, e.data.length, true);
    dv.setUint16(26, name.length, true);
    dv.setUint16(28, extra.length, true);
    lh.set(name, 30);
    lh.set(extra, 30 + name.length);
    parts.push(lh, body);

    const ch = new Uint8Array(46 + name.length);
    const cdv = new DataView(ch.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0x0800, true);
    cdv.setUint16(10, method, true);
    cdv.setUint16(12, dosTime, true);
    cdv.setUint16(14, dosDate, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, body.length, true);
    cdv.setUint32(24, e.data.length, true);
    cdv.setUint16(28, name.length, true);
    cdv.setUint32(42, offset, true);
    ch.set(name, 46);
    central.push(ch);
    offset += lh.length + body.length;
  }
  const cd = concat(central);
  const end = new Uint8Array(22);
  const edv = new DataView(end.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(8, entries.length, true);
  edv.setUint16(10, entries.length, true);
  edv.setUint32(12, cd.length, true);
  edv.setUint32(16, offset, true);
  return concat([...parts, cd, end]);
}

/** Growable little-endian byte writer. */
export class ByteWriter {
  buf: Uint8Array;
  dv: DataView;
  pos = 0;
  constructor(cap = 1 << 16) {
    this.buf = new Uint8Array(cap);
    this.dv = new DataView(this.buf.buffer);
  }
  private ensure(n: number) {
    if (this.pos + n <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < this.pos + n) cap *= 2;
    const nb = new Uint8Array(cap);
    nb.set(this.buf);
    this.buf = nb;
    this.dv = new DataView(nb.buffer);
  }
  u8(v: number) { this.ensure(1); this.buf[this.pos++] = v; }
  i16(v: number) { this.ensure(2); this.dv.setInt16(this.pos, v, true); this.pos += 2; }
  u32(v: number) { this.ensure(4); this.dv.setUint32(this.pos, v, true); this.pos += 4; }
  i32(v: number) { this.ensure(4); this.dv.setInt32(this.pos, v, true); this.pos += 4; }
  i64(v: number | bigint) { this.ensure(8); this.dv.setBigInt64(this.pos, BigInt(v), true); this.pos += 8; }
  f32(v: number) { this.ensure(4); this.dv.setFloat32(this.pos, v, true); this.pos += 4; }
  f64(v: number) { this.ensure(8); this.dv.setFloat64(this.pos, v, true); this.pos += 8; }
  bytes(b: Uint8Array) { this.ensure(b.length); this.buf.set(b, this.pos); this.pos += b.length; }
  zeros(n: number) { this.ensure(n); this.buf.fill(0, this.pos, this.pos + n); this.pos += n; }
  setU32(at: number, v: number) { this.dv.setUint32(at, v, true); }
  result(): Uint8Array { return this.buf.slice(0, this.pos); }
}

export function downloadBytes(name: string, data: Uint8Array | string, mime = 'application/octet-stream') {
  const blob = new Blob([typeof data === 'string' ? data : (data as unknown as BlobPart)], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
