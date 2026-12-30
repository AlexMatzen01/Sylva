// Core numeric helpers: seeded RNG, tileable noise, colour utilities.

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0 || 1e-9));
  return t * t * (3 - 2 * t);
};
export const fract = (x: number) => x - Math.floor(x);
export const mod = (n: number, m: number) => ((n % m) + m) % m;

/** Deterministic 32-bit PRNG (mulberry32). */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = (seed >>> 0) || 0x9e3779b9;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) {
    return a + (b - a) * this.next();
  }
  /** symmetric: returns value in [-1,1] */
  sym() {
    return this.next() * 2 - 1;
  }
  int(a: number, b: number) {
    return Math.floor(this.range(a, b + 1));
  }
  chance(p: number) {
    return this.next() < p;
  }
}

export function hash2(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Tileable 2D gradient noise + Worley noise, and a non-tiling 3D value noise. */
export class Noise {
  private perm = new Uint8Array(512);
  private gx = new Float32Array(256);
  private gy = new Float32Array(256);
  private seed: number;
  constructor(seed: number) {
    this.seed = seed | 0;
    const r = new Rng(seed * 7919 + 13);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r.next() * (i + 1));
      const t = p[i];
      p[i] = p[j];
      p[j] = t;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    for (let i = 0; i < 256; i++) {
      const a = r.next() * TAU;
      this.gx[i] = Math.cos(a);
      this.gy[i] = Math.sin(a);
    }
  }

  /** gradient noise in [-1,1], periodic with integer periods (px,py) */
  noise2(x: number, y: number, px: number, py: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const x0 = mod(xi, px);
    const x1 = mod(xi + 1, px);
    const y0 = mod(yi, py);
    const y1 = mod(yi + 1, py);
    const P = this.perm;
    const g00 = P[(P[x0 & 255] + y0) & 255];
    const g10 = P[(P[x1 & 255] + y0) & 255];
    const g01 = P[(P[x0 & 255] + y1) & 255];
    const g11 = P[(P[x1 & 255] + y1) & 255];
    const d00 = this.gx[g00] * xf + this.gy[g00] * yf;
    const d10 = this.gx[g10] * (xf - 1) + this.gy[g10] * yf;
    const d01 = this.gx[g01] * xf + this.gy[g01] * (yf - 1);
    const d11 = this.gx[g11] * (xf - 1) + this.gy[g11] * (yf - 1);
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = d00 + (d10 - d00) * u;
    const b = d01 + (d11 - d01) * u;
    return (a + (b - a) * v) * 1.4142;
  }

  /** tileable fBm normalised to roughly [0,1] */
  fbm(x: number, y: number, px: number, py: number, oct = 4, gain = 0.5): number {
    let amp = 1;
    let sum = 0;
    let norm = 0;
    let fx = x;
    let fy = y;
    let ppx = px;
    let ppy = py;
    for (let i = 0; i < oct; i++) {
      sum += amp * this.noise2(fx + i * 17.3, fy + i * 31.7, ppx, ppy);
      norm += amp;
      amp *= gain;
      fx *= 2;
      fy *= 2;
      ppx *= 2;
      ppy *= 2;
    }
    return clamp((sum / norm) * 0.5 + 0.5);
  }

  /** tileable Worley. returns [F1, F2, cellId(0..1)] (distances in cell units) */
  worley(x: number, y: number, px: number, py: number, out: number[] = [0, 0, 0]): number[] {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let f1 = 9;
    let f2 = 9;
    let id = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = xi + dx;
        const cy = yi + dy;
        const wx = mod(cx, px);
        const wy = mod(cy, py);
        const hx = hash2(wx, wy, this.seed + 11);
        const hy = hash2(wx, wy, this.seed + 29);
        const ddx = cx + hx - x;
        const ddy = cy + hy - y;
        const d = Math.sqrt(ddx * ddx + ddy * ddy);
        if (d < f1) {
          f2 = f1;
          f1 = d;
          id = hash2(wx, wy, this.seed + 53);
        } else if (d < f2) f2 = d;
      }
    }
    out[0] = f1;
    out[1] = f2;
    out[2] = id;
    return out;
  }

  /** non-tiling 3D value noise in [0,1] */
  noise3(x: number, y: number, z: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const xf = x - xi;
    const yf = y - yi;
    const zf = z - zi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const w = zf * zf * (3 - 2 * zf);
    const h = (a: number, b: number, c: number) => hash2(a + c * 57, b - c * 31, this.seed + 101);
    const l = (a: number, b: number, t: number) => a + (b - a) * t;
    const c00 = l(h(xi, yi, zi), h(xi + 1, yi, zi), u);
    const c10 = l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u);
    const c01 = l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u);
    const c11 = l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u);
    return l(l(c00, c10, v), l(c01, c11, v), w);
  }
}

export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** 3-stop colour ramp, t in [0,1] */
export function ramp3(a: RGB, b: RGB, c: RGB, t: number): RGB {
  return t < 0.5 ? mixRgb(a, b, t * 2) : mixRgb(b, c, (t - 0.5) * 2);
}
