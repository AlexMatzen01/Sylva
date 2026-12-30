// Procedural texture baking (pure typed arrays — runs in browser and Node).
import { Noise, clamp, lerp, smoothstep, hexToRgb, mixRgb, ramp3, hash2, TAU, DEG, type RGB } from './math';
import type { Params } from './params';

export interface Image2D {
  width: number;
  height: number;
  channels: 1 | 3 | 4;
  data: Uint8Array;
}

export interface BarkTextures {
  albedo: Image2D;
  normal: Image2D;
  height: Image2D;
  ao: Image2D;
  roughness: Image2D;
  orm: Image2D;
}

export interface LeafTextures {
  albedo: Image2D;
  normal: Image2D;
  height: Image2D;
  orm: Image2D;
  opacity: Image2D;
  cols: number;
  rows: number;
}

export const makeImage = (width: number, height: number, channels: 1 | 3 | 4): Image2D => ({
  width,
  height,
  channels,
  data: new Uint8Array(width * height * channels),
});

const to8 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));

/** Expand any image to RGBA (top row first). */
export function toRGBA(img: Image2D): Uint8Array {
  if (img.channels === 4) return img.data;
  const out = new Uint8Array(img.width * img.height * 4);
  const n = img.width * img.height;
  if (img.channels === 1) {
    for (let i = 0; i < n; i++) {
      const g = img.data[i];
      out[i * 4] = g; out[i * 4 + 1] = g; out[i * 4 + 2] = g; out[i * 4 + 3] = 255;
    }
  } else {
    for (let i = 0; i < n; i++) {
      out[i * 4] = img.data[i * 3]; out[i * 4 + 1] = img.data[i * 3 + 1]; out[i * 4 + 2] = img.data[i * 3 + 2]; out[i * 4 + 3] = 255;
    }
  }
  return out;
}

/** RGBA with rows reversed (bottom row first) — the layout THREE.DataTexture expects (v = 0 at row 0). */
export function toRGBAFlipped(img: Image2D): Uint8Array {
  const src = toRGBA(img);
  const out = new Uint8Array(src.length);
  const row = img.width * 4;
  for (let y = 0; y < img.height; y++) out.set(src.subarray(y * row, (y + 1) * row), (img.height - 1 - y) * row);
  return out;
}

/** Convert a tangent-space normal map between OpenGL (+Y) and DirectX (−Y) conventions. */
export function flipNormalGreen(img: Image2D): Image2D {
  const out = makeImage(img.width, img.height, img.channels);
  out.data.set(img.data);
  const c = img.channels;
  for (let i = 0; i < img.width * img.height; i++) out.data[i * c + 1] = 255 - out.data[i * c + 1];
  return out;
}

export function channelImage(img: Image2D, ch: number): Image2D {
  const out = makeImage(img.width, img.height, 1);
  const c = img.channels;
  for (let i = 0; i < img.width * img.height; i++) out.data[i] = img.data[i * c + ch];
  return out;
}

// ───────────────────────────── helpers ─────────────────────────────

function boxBlur(src: Float32Array, w: number, h: number, r: number, wrapX: boolean, wrapY: boolean): Float32Array {
  if (r < 1) return src.slice();
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const k = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let i = -r; i <= r; i++) {
      const xx = wrapX ? (i + w) % w : clamp(i, 0, w - 1);
      s += src[y * w + xx];
    }
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = s / k;
      const a = x + r + 1;
      const b = x - r;
      const xa = wrapX ? a % w : Math.min(a, w - 1);
      const xb = wrapX ? (b + w) % w : Math.max(b, 0);
      s += src[y * w + xa] - src[y * w + xb];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) {
      const yy = wrapY ? (i + h) % h : clamp(i, 0, h - 1);
      s += tmp[yy * w + x];
    }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / k;
      const a = y + r + 1;
      const b = y - r;
      const ya = wrapY ? a % h : Math.min(a, h - 1);
      const yb = wrapY ? (b + h) % h : Math.max(b, 0);
      s += tmp[ya * w + x] - tmp[yb * w + x];
    }
  }
  return out;
}

/** Height field → tangent-space normal map (OpenGL convention, +Y up in UV space). */
function heightToNormal(hf: Float32Array, w: number, h: number, strength: number, wrapX: boolean, wrapY: boolean): Image2D {
  const out = makeImage(w, h, 3);
  const S = strength * (w / 1024) * 6;
  for (let y = 0; y < h; y++) {
    const ym = wrapY ? (y - 1 + h) % h : Math.max(y - 1, 0);
    const yp = wrapY ? (y + 1) % h : Math.min(y + 1, h - 1);
    for (let x = 0; x < w; x++) {
      const xm = wrapX ? (x - 1 + w) % w : Math.max(x - 1, 0);
      const xp = wrapX ? (x + 1) % w : Math.min(x + 1, w - 1);
      const dx = (hf[y * w + xp] - hf[y * w + xm]) * 0.5;
      const dy = (hf[yp * w + x] - hf[ym * w + x]) * 0.5;
      let nx = -dx * S;
      let ny = dy * S; // row index grows downward (−v)
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const o = (y * w + x) * 3;
      out.data[o] = to8(nx * 0.5 + 0.5);
      out.data[o + 1] = to8(ny * 0.5 + 0.5);
      out.data[o + 2] = to8(nz * 0.5 + 0.5);
    }
  }
  return out;
}

function grayFromFloat(f: Float32Array, w: number, h: number): Image2D {
  const img = makeImage(w, h, 1);
  for (let i = 0; i < f.length; i++) img.data[i] = to8(f[i]);
  return img;
}

function normalize01(f: Float32Array) {
  let mn = Infinity;
  let mx = -Infinity;
  for (let i = 0; i < f.length; i++) {
    if (f[i] < mn) mn = f[i];
    if (f[i] > mx) mx = f[i];
  }
  const s = mx - mn || 1;
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - mn) / s;
}

// ───────────────────────────── bark ─────────────────────────────

export function generateBark(p: Params): BarkTextures {
  const res = p.barkRes;
  const W = res;
  const H = res;
  const noise = new Noise(p.barkSeed * 131 + 17);
  const cu = Math.max(2, Math.round(p.barkCells));
  const cv = Math.max(1, Math.round(cu / Math.max(0.5, p.barkStretch)));
  const type = p.barkType;
  const contrast = p.barkContrast;

  const hf = new Float32Array(W * H);
  const mark = new Float32Array(W * H);
  const det = new Float32Array(W * H);
  const wo = [0, 0, 0];

  for (let y = 0; y < H; y++) {
    const fv = y / H;
    for (let x = 0; x < W; x++) {
      const fu = x / W;
      let X = fu * cu;
      let Y = fv * cv;
      if (p.barkWarp > 0) {
        const du = (noise.fbm(X + 3.1, Y + 1.7, cu, cv, 2) - 0.5) * p.barkWarp * 1.6;
        const dv = (noise.fbm(X + 8.3, Y + 5.9, cu, cv, 2) - 0.5) * p.barkWarp * 1.6;
        X += du;
        Y += dv;
      }
      const i = y * W + x;
      const fine = noise.fbm(X * 6, Y * 6, cu * 6, cv * 6, 2);
      det[i] = fine;
      let h = 0;
      let m = 0;
      switch (type) {
        case 'fissured': {
          const a = noise.fbm(X, Y, cu, cv, 4);
          const d = Math.abs(a - 0.5) * 2;
          const edge = 0.08 + 0.3 * (1 - contrast);
          h = smoothstep(0, edge, d);
          h = h * (0.8 + 0.2 * fine) + 0.06 * fine;
          m = (1 - smoothstep(0, edge * 0.8, d)) * 0.8;
          break;
        }
        case 'plated': {
          noise.worley(X, Y, cu, cv, wo);
          const e = wo[1] - wo[0];
          const edge = 0.05 + 0.25 * (1 - contrast);
          const plate = smoothstep(0, edge, e);
          const ph = 0.72 + 0.28 * wo[2];
          h = plate * ph * (0.82 + 0.18 * fine) + 0.04 * fine;
          m = (1 - plate) * 0.85;
          break;
        }
        case 'smooth': {
          const a = noise.fbm(X * 0.7, Y * 0.7, Math.max(1, Math.round(cu * 0.7)), Math.max(1, Math.round(cv * 0.7)), 3);
          const scars = smoothstep(0.62, 0.78, noise.fbm(X * 2, Y * 6, cu * 2, cv * 6, 2));
          h = 0.55 + (a - 0.5) * 0.5 + (fine - 0.5) * 0.14 - scars * 0.3;
          m = scars * 0.6;
          break;
        }
        case 'birch': {
          const base = 0.72 + (noise.fbm(X * 2, Y * 2, cu * 2, cv * 2, 3) - 0.5) * 0.28;
          const bars = noise.fbm(X, Y * 8, cu, cv * 8, 3);
          const thr = 0.6 - 0.1 * contrast;
          const bar = smoothstep(thr, thr + 0.09, bars);
          const peel = smoothstep(0.58, 0.66, noise.fbm(X * 0.5 + 3, Y * 4, Math.max(1, Math.floor(cu * 0.5)) , cv * 4, 2));
          h = base * (1 - 0.5 * bar) - peel * 0.12 + (fine - 0.5) * 0.06;
          m = clamp(bar * 0.95 + peel * 0.2);
          break;
        }
        case 'shaggy': {
          const fib = noise.fbm(X * 6, Y, cu * 6, cv, 4);
          const ridge = 1 - Math.abs(fib * 2 - 1);
          const layer = noise.fbm(X * 2, Y, cu * 2, cv, 3);
          h = 0.55 * Math.pow(ridge, 1.6) + 0.45 * layer;
          m = 1 - smoothstep(0.1, 0.6, ridge);
          m *= 0.7;
          break;
        }
        case 'ringed': {
          const wob = noise.fbm(X * 2, Y, cu * 2, cv, 3);
          const K = Math.max(3, cv * 5);
          const ring = 0.5 + 0.5 * Math.sin(TAU * ((Y / cv) * K + (wob - 0.5) * 0.5));
          const fib = noise.fbm(X * 8, Y, cu * 8, cv, 3);
          h = 0.62 * Math.pow(ring, 0.65) + 0.38 * fib;
          m = (1 - ring) * 0.7;
          break;
        }
        case 'cracked':
        default: {
          noise.worley(X, Y, cu, cv, wo);
          const e = wo[1] - wo[0];
          const edge = 0.03 + 0.16 * (1 - contrast);
          const blockH = smoothstep(0, edge, e);
          h = blockH * (0.7 + 0.3 * wo[2]) * (0.85 + 0.15 * fine) + 0.05 * fine;
          m = (1 - blockH) * 0.9;
          break;
        }
      }
      hf[i] = h;
      mark[i] = clamp(m);
    }
  }
  normalize01(hf);

  // ambient occlusion from cavity
  const blurR = Math.max(2, Math.round(res / 160));
  const bl = boxBlur(hf, W, H, blurR, true, true);
  const aoF = new Float32Array(W * H);
  for (let i = 0; i < aoF.length; i++) aoF[i] = 1 - clamp((bl[i] - hf[i]) * 2.6) * p.barkAO;

  // colours
  const cA = hexToRgb(p.barkColorA);
  const cB = hexToRgb(p.barkColorB);
  const cC = hexToRgb(p.barkColorC);
  const cM = hexToRgb(p.mossColor);
  const albedo = makeImage(W, H, 4);
  const rough = new Float32Array(W * H);
  const orm = makeImage(W, H, 3);
  const aoImg = makeImage(W, H, 1);
  const roughImg = makeImage(W, H, 1);
  const tintA: RGB = [0.92, 1.0, 1.08];
  const tintB: RGB = [1.08, 1.0, 0.9];
  for (let y = 0; y < H; y++) {
    const fv = y / H;
    for (let x = 0; x < W; x++) {
      const fu = x / W;
      const i = y * W + x;
      const h = hf[i];
      const t = Math.pow(h, 0.6 + 0.6 * (1 - contrast));
      let col = ramp3(cA, cB, cC, t);
      if (p.barkVariation > 0) {
        const vn = noise.fbm(fu * cu + 11.3, fv * cv + 4.1, cu, cv, 3);
        const vn2 = noise.fbm(fu * cu * 3 + 2.7, fv * cv * 3 + 9.2, cu * 3, cv * 3, 2);
        const k = (vn - 0.5) * 1.5 * p.barkVariation;
        const tint = k > 0 ? tintB : tintA;
        const ak = Math.abs(k);
        col = [col[0] * (1 + (tint[0] - 1) * ak * 2 + (vn2 - 0.5) * 0.3 * p.barkVariation), col[1] * (1 + (tint[1] - 1) * ak * 2 + (vn2 - 0.5) * 0.3 * p.barkVariation), col[2] * (1 + (tint[2] - 1) * ak * 2 + (vn2 - 0.5) * 0.3 * p.barkVariation)];
      }
      const mk = mark[i];
      col = mixRgb(col, [cA[0] * 0.8, cA[1] * 0.8, cA[2] * 0.8], mk * 0.75);
      const ao = aoF[i];
      const aoMix = 0.55 + 0.45 * ao;
      col = [col[0] * aoMix, col[1] * aoMix, col[2] * aoMix];
      let r = p.barkRoughness * (0.9 + 0.22 * (1 - h)) + det[i] * 0.04;
      if (p.barkMoss > 0) {
        const mn = noise.fbm(fu * cu + 21.7, fv * cv + 13.3, cu, cv, 4);
        const mm = smoothstep(1 - p.barkMoss * 0.75, 1 - p.barkMoss * 0.75 + 0.14, mn + (1 - h) * 0.12 + (det[i] - 0.5) * 0.12);
        const mcol = mixRgb([cM[0] * 0.55, cM[1] * 0.55, cM[2] * 0.55], cM, det[i]);
        col = mixRgb(col, mcol, mm * 0.92);
        r = lerp(r, 0.97, mm);
      }
      rough[i] = clamp(r, 0.05, 1);
      const o = i * 4;
      albedo.data[o] = to8(col[0]);
      albedo.data[o + 1] = to8(col[1]);
      albedo.data[o + 2] = to8(col[2]);
      albedo.data[o + 3] = 255;
      orm.data[i * 3] = to8(ao);
      orm.data[i * 3 + 1] = to8(rough[i]);
      orm.data[i * 3 + 2] = 0;
      aoImg.data[i] = to8(ao);
      roughImg.data[i] = to8(rough[i]);
    }
  }
  const normal = heightToNormal(hf, W, H, p.barkDepth, true, true);
  return { albedo, normal, height: grayFromFloat(hf, W, H), ao: aoImg, roughness: roughImg, orm };
}

// ───────────────────────────── leaves ─────────────────────────────

interface Sample {
  d: number; // signed distance-ish (+inside), in unit-square units
  vein: number; // 0..1 vein mask
  mid: number; // midrib / main structure 0..1
  stalk: number;
  round: number; // cross-section roundness (needles / pinnae)
  pucker: number; // between-vein bulge 0..1
  vp: number; // 0 (base) .. 1 (tip) for colour gradient
}

const V0 = 0.09;
const V1 = 0.985;

function capsule(px: number, py: number, ax: number, ay: number, bx: number, by: number, r0: number, r1: number, out: number[]) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1e-9;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / l2);
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  const dist = Math.hypot(px - cx, py - cy);
  const r = r0 + (r1 - r0) * t;
  out[0] = r - dist; // signed
  out[1] = dist / Math.max(r, 1e-6); // normalised radial position
  out[2] = t;
}

function halfWidth(shape: string, vp: number, lobes: number): number {
  let w = 0;
  const sp = Math.sin(Math.PI * vp);
  switch (shape) {
    case 'elliptic': w = 0.47 * Math.pow(Math.max(sp, 0), 0.8); break;
    case 'ovate': w = 0.5 * Math.pow(Math.max(Math.sin(Math.PI * Math.pow(vp, 0.78)), 0), 0.85); break;
    case 'lanceolate': w = 0.5 * Math.pow(Math.max(Math.sin(Math.PI * Math.pow(vp, 0.9)), 0), 1.15); break;
    case 'cordate': w = 0.5 * Math.pow(Math.max(Math.sin(Math.PI * Math.pow(vp, 0.68)), 0), 0.75); break;
    case 'round': w = 0.49 * Math.sqrt(Math.max(0, 1 - (2 * vp - 1) * (2 * vp - 1))); break;
    case 'birch': w = 0.5 * Math.pow(Math.max(Math.sin(Math.PI * Math.pow(vp, 0.62)), 0), 0.9); break;
    case 'oak': {
      const base = 0.5 * Math.pow(Math.max(Math.sin(Math.PI * Math.pow(vp, 0.85)), 0), 0.9);
      const lobe = Math.pow(0.5 + 0.5 * Math.cos(TAU * lobes * 0.5 * vp * 1.0 + Math.PI), 0.7);
      w = base * (0.55 + 0.45 * lobe);
      break;
    }
    default: w = 0.47 * Math.pow(Math.max(sp, 0), 0.8);
  }
  return w;
}

function evalLeaf(shape: string, x: number, v: number, P: Params, s: Sample, noise: Noise, seedOff: number): void {
  const ser = P.leafSerration;
  const tip = P.leafTipSharp;
  const lobes = Math.round(P.leafLobes);
  s.vein = 0; s.mid = 0; s.stalk = 0; s.round = 0; s.pucker = 0.5; s.vp = clamp((v - V0) / (V1 - V0));
  const cap = [0, 0, 0];
  if (shape === 'maple' || shape === 'ginkgo' || shape === 'blossom') {
    let px = x / 0.5;
    let py = (v - 0.1) / 0.88;
    let th: number;
    let r = 0;
    let veinA = 0;
    if (shape === 'blossom') { py = (v - 0.5) / 0.5; }
    if (shape === 'ginkgo') { py = (v - 0.06) / 0.9; }
    const rho = Math.hypot(px, py);
    th = Math.atan2(px, py);
    let d: number;
    if (shape === 'maple') {
      const n = Math.max(3, lobes);
      const half = 80 * DEG;
      const ph = (th / (2 * half)) * (n - 1) + (n - 1) / 2;
      const tri = 1 - Math.abs(2 * (ph + 0.5 - Math.floor(ph + 0.5)) - 1);
      const prof = Math.pow(clamp(tri), 0.85 + 0.6 * (1 - tip));
      const centre = Math.max(0.45, 1 - 0.38 * Math.abs(th) / half);
      const fan = smoothstep(half + 0.35, half - 0.05, Math.abs(th));
      const env = smoothstep(Math.PI * 0.99, Math.PI * 0.62, Math.abs(th));
      const lobeR = (0.3 + 0.7 * prof) * centre * 0.94;
      r = lerp(0.4, lobeR, fan) * env;
      r += ser * 0.025 * ((((th * 22) % 1) + 1) % 1 - 0.5) * smoothstep(0.1, 0.4, r);
      d = (r - rho) * 0.34;
      // radial veins to each lobe tip
      const k = Math.abs(ph - Math.round(ph)) * (2 * half) / (n - 1);
      const dv = rho * Math.abs(k) * 0.5;
      veinA = (1 - smoothstep(0.003, 0.011, dv)) * smoothstep(0.02, 0.1, rho) * (1 - smoothstep(r * 0.82, r * 0.98, rho));
      const k2 = Math.abs(ph * 2 - Math.round(ph * 2)) * (half) / (n - 1);
      veinA = Math.max(veinA, 0.55 * (1 - smoothstep(0.002, 0.008, rho * k2 * 0.5)) * smoothstep(0.25, 0.4, rho) * (1 - smoothstep(r * 0.7, r * 0.92, rho)));
      s.mid = (1 - smoothstep(0.004, 0.014, Math.abs(x))) * smoothstep(0.0, 0.1, v - 0.1) * (1 - smoothstep(0.7, 0.9, rho));
    } else if (shape === 'ginkgo') {
      const thMax = 74 * DEG;
      const cleft = 1 - 0.24 * Math.exp(-Math.pow(th / 0.07, 2));
      r = 0.97 * cleft * (0.93 + 0.07 * Math.cos(th * 16));
      const dr = (r - rho) * 0.4;
      const da = (thMax - Math.abs(th)) * Math.max(rho, 0.05) * 0.5;
      d = Math.min(dr, da);
      const ph = th / thMax * 14;
      veinA = (1 - smoothstep(0.02, 0.1, Math.abs(ph - Math.round(ph)) * 0.11 * rho * 4)) * smoothstep(0.05, 0.2, rho) * 0.9;
      s.mid = 0;
    } else {
      // blossom: five petals around centre
      const pk = Math.abs(Math.cos(2.5 * th));
      r = 0.94 * (0.3 + 0.7 * Math.pow(pk, 0.55)) * (1 - 0.15 * Math.pow(pk, 28));
      d = (r - rho) * 0.4;
      veinA = (1 - smoothstep(0.004, 0.02, Math.abs(Math.sin(2.5 * th)) * rho * 0.4)) * smoothstep(0.1, 0.25, rho) * (1 - smoothstep(r * 0.8, r, rho)) * 0.7;
      s.mid = 1 - smoothstep(0.08, 0.16, rho); // stamen cluster
    }
    d += (noise.noise2(x * 30 + seedOff, v * 30, 64, 64) * 0.003);
    s.d = d;
    s.vein = clamp(veinA);
    s.pucker = clamp(0.5 + 0.5 * Math.cos(th * 10) * (1 - s.vein));
    if (shape !== 'blossom') {
      // petiole
      capsule(x, v, 0, 0, 0, 0.14, 0.014, 0.011, cap);
      if (cap[0] > d) { s.d = cap[0]; s.stalk = 1; s.vein = 0; s.mid = 1; }
    }
    return;
  }

  if (shape === 'needle') {
    const n = clamp(lobes * 2 + 6, 8, 26);
    let best = -1;
    let bestRound = 0;
    let bestT = 0;
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      const a = lerp(-0.62, 0.62, f) + (hash2(i, 3, seedOff) - 0.5) * 0.12;
      const L = 0.8 + 0.17 * hash2(i, 9, seedOff);
      const bow = (hash2(i, 5, seedOff) - 0.5) * 0.25;
      const bx = 0;
      const by = 0.05;
      const mx = bx + Math.sin(a + bow) * L * 0.5;
      const my = by + Math.cos(a + bow) * L * 0.5;
      const ex = bx + Math.sin(a * 1.1 + bow * 2) * L;
      const ey = by + Math.cos(a * 1.1 + bow * 2) * L;
      capsule(x, v, bx, by, mx, my, 0.019, 0.016, cap);
      let d1 = cap[0];
      let rr = cap[1];
      let tt = cap[2] * 0.5;
      capsule(x, v, mx, my, ex, ey, 0.016, 0.003, cap);
      if (cap[0] > d1) { d1 = cap[0]; rr = cap[1]; tt = 0.5 + cap[2] * 0.5; }
      if (d1 > best) { best = d1; bestRound = rr; bestT = tt; }
    }
    s.d = best;
    s.round = clamp(1 - bestRound * bestRound);
    s.mid = 1 - smoothstep(0, 0.25, bestRound);
    s.vp = clamp(0.15 + bestT * 0.85);
    s.vein = s.mid * 0.5;
    s.pucker = s.round;
    // sheath at the base
    capsule(x, v, 0, 0, 0, 0.09, 0.03, 0.026, cap);
    if (cap[0] > s.d) { s.d = cap[0]; s.stalk = 1; s.round = 0.6; }
    return;
  }

  if (shape === 'fern') {
    const pairs = clamp(lobes + 6, 9, 17);
    // rachis
    const rx = (vv: number) => 0.035 * Math.sin(vv * Math.PI * 0.9);
    let best = -1;
    let round = 0;
    let isRachis = 0;
    let tAcc = 0;
    // rachis as polyline (8 segs)
    for (let k = 0; k < 8; k++) {
      const v0 = 0.02 + (k / 8) * 0.96;
      const v1 = 0.02 + ((k + 1) / 8) * 0.96;
      capsule(x, v, rx(v0), v0, rx(v1), v1, 0.011 * (1 - 0.55 * (k / 8)), 0.011 * (1 - 0.55 * ((k + 1) / 8)), cap);
      if (cap[0] > best) { best = cap[0]; round = cap[1]; isRachis = 1; tAcc = v0; }
    }
    for (let i = 0; i < pairs; i++) {
      const t = 0.1 + 0.86 * ((i + 0.5) / pairs);
      const L = 0.04 + 0.44 * Math.pow(1 - Math.pow((t - 0.1) / 0.86, 1.5), 0.9);
      const hw = 0.032 * (1 - 0.45 * ((t - 0.1) / 0.86));
      for (let side = -1; side <= 1; side += 2) {
        const phi = 1.05 - 0.25 * t + (hash2(i, side, seedOff) - 0.5) * 0.12;
        const ax = rx(t);
        const ay = t;
        const mx = ax + side * Math.sin(phi) * L * 0.55;
        const my = ay + Math.cos(phi) * L * 0.55;
        const ex = ax + side * Math.sin(phi * 0.95) * L;
        const ey = ay + Math.cos(phi * 0.8) * L + 0.01;
        capsule(x, v, ax, ay, mx, my, 0.01, hw, cap);
        let d1 = cap[0]; let rr = cap[1]; const t1 = cap[2];
        capsule(x, v, mx, my, ex, ey, hw, 0.003, cap);
        if (cap[0] > d1) { d1 = cap[0]; rr = cap[1]; }
        if (d1 > best) { best = d1; round = rr; isRachis = 0; tAcc = t + t1 * 0.02; }
      }
    }
    s.d = best;
    s.round = clamp(1 - round * round);
    s.mid = isRachis ? 1 - smoothstep(0, 0.5, round) : (1 - smoothstep(0, 0.2, round)) * 0.8;
    s.vein = s.mid * 0.7;
    s.vp = clamp(tAcc);
    s.pucker = s.round;
    return;
  }

  // profile-based shapes
  const vp = s.vp;
  let w = halfWidth(shape, vp, lobes);
  // acuminate tip
  w *= 1 - tip * 0.85 * Math.pow(smoothstep(0.62, 1, vp), 1.2);
  // serration
  const teeth = shape === 'birch' ? 22 : 16;
  const serAmt = shape === 'birch' ? Math.max(ser, 0.15) : ser;
  w += serAmt * 0.02 * ((((vp * teeth) % 1) + 1) % 1 - 0.5) * 2 * smoothstep(0.02, 0.12, w);
  w = Math.max(w, 0);
  const ax = Math.abs(x);
  let dEdge = w - ax;
  const w2 = halfWidth(shape, Math.min(vp + 0.01, 1), lobes) * (1 - tip * 0.85 * Math.pow(smoothstep(0.62, 1, Math.min(vp + 0.01, 1)), 1.2));
  const dw = (w2 - w) / (0.01 * (V1 - V0));
  dEdge /= Math.sqrt(1 + dw * dw);
  if (shape === 'cordate' && vp < 0.2) dEdge = Math.min(dEdge, ax - (0.2 - vp) * 0.5);
  const dEnds = Math.min(vp, 1 - vp) * (V1 - V0);
  let d = Math.min(dEdge, dEnds + 0.004);
  d += noise.noise2(x * 30 + seedOff, v * 30, 64, 64) * 0.003;

  // veins
  const nV = shape === 'lanceolate' ? 11 : 8;
  const midW = 0.012 * (1 - 0.65 * vp) + 0.002;
  const mid = 1 - smoothstep(midW * 0.4, midW * 1.3, ax);
  const ph = nV * (vp - 0.42 * ax / 0.5);
  const fr = ph - Math.floor(ph);
  const dd = Math.abs(fr - 0.5) / nV;
  const sv = (1 - smoothstep(0.003, 0.0095, dd)) * smoothstep(0.015, 0.07, ax) * smoothstep(0.0, 0.05, w - ax) * smoothstep(0, 0.06, vp) * (1 - smoothstep(0.85, 1, vp));
  s.mid = mid * smoothstep(0, 0.02, vp) * (1 - smoothstep(0.9, 1, vp));
  s.vein = clamp(Math.max(s.mid, sv * 0.8));
  s.pucker = clamp((0.5 + 0.5 * Math.cos(TAU * ph)) * (1 - s.vein));
  s.d = d;
  // petiole stalk
  capsule(x, v, 0, 0, 0, V0 + 0.03, 0.013, 0.01, cap);
  if (cap[0] > s.d) { s.d = cap[0]; s.stalk = 1; s.mid = 1; s.vein = 0; }
}

const AUTUMN: RGB[] = [hexToRgb('#d9b82a'), hexToRgb('#d9741f'), hexToRgb('#b32a1a')];
function autumnColor(green: RGB, a: number): RGB {
  if (a <= 0) return green;
  if (a < 0.34) return mixRgb(green, AUTUMN[0], a / 0.34);
  if (a < 0.67) return mixRgb(AUTUMN[0], AUTUMN[1], (a - 0.34) / 0.33);
  return mixRgb(AUTUMN[1], AUTUMN[2], clamp((a - 0.67) / 0.33));
}

export function generateLeaf(p: Params): LeafTextures {
  const res = p.leafRes;
  const variants = Math.max(1, Math.round(p.leafVariants));
  const cols = variants >= 2 ? 2 : 1;
  const rows = variants >= 4 ? 2 : 1;
  const W = res * cols;
  const H = res * rows;
  const noise = new Noise(p.seed * 31 + 5);
  const seedOff = p.seed % 97;
  const shape = p.leafShape;

  const N = res * res;
  const dF = new Float32Array(N);
  const alpha = new Float32Array(N);
  const veinF = new Float32Array(N);
  const midF = new Float32Array(N);
  const stalkF = new Float32Array(N);
  const hf = new Float32Array(N);
  const vpF = new Float32Array(N);
  const speck = new Float32Array(N);
  const s: Sample = { d: 0, vein: 0, mid: 0, stalk: 0, round: 0, pucker: 0, vp: 0 };
  const veinK = p.leafVein;

  for (let y = 0; y < res; y++) {
    const v = 1 - (y + 0.5) / res;
    for (let x = 0; x < res; x++) {
      const xx = (x + 0.5) / res - 0.5;
      evalLeaf(shape, xx, v, p, s, noise, seedOff);
      const i = y * res + x;
      const a = clamp(0.5 + s.d * res * 0.9);
      alpha[i] = a;
      dF[i] = s.d;
      veinF[i] = s.vein * veinK;
      midF[i] = s.mid;
      stalkF[i] = s.stalk;
      vpF[i] = s.vp;
      speck[i] = noise.fbm(x / res * 12, y / res * 12, 12, 12, 3);
      const roundShape = shape === 'needle' || shape === 'fern';
      const edge = smoothstep(0, roundShape ? 0.012 : 0.07, s.d);
      let h = 0.55 * edge;
      if (roundShape) h = 0.7 * Math.sqrt(clamp(s.round)) * edge + 0.1 * edge;
      h += 0.16 * s.pucker * veinK * (1 - s.stalk);
      h -= 0.32 * s.vein * veinK * (roundShape ? 0.4 : 1);
      h += (speck[i] - 0.5) * 0.05;
      hf[i] = h * (a > 0.01 ? 1 : 0);
    }
  }
  // normalise height
  normalize01(hf);

  // shared maps (tiled into the atlas)
  const nrm = heightToNormal(hf, res, res, p.leafNormalStrength, false, false);
  const blur = boxBlur(hf, res, res, Math.max(2, Math.round(res / 64)), false, false);
  const albedo = makeImage(W, H, 4);
  const normal = makeImage(W, H, 3);
  const height = makeImage(W, H, 1);
  const orm = makeImage(W, H, 3);
  const opacity = makeImage(W, H, 1);

  const base0 = hexToRgb(p.leafColorBase);
  const tip0 = hexToRgb(p.leafColorTip);
  const vein0 = hexToRgb(p.leafColorVein);
  const brown: RGB = [0.35, 0.22, 0.1];
  const isBlossom = shape === 'blossom';

  for (let vi = 0; vi < cols * rows; vi++) {
    const cx = vi % cols;
    const cyFromBottom = Math.floor(vi / cols);
    const k = variants === 1 ? 0.5 : vi / (variants - 1);
    const aut = variants === 1 ? p.autumn : clamp(p.autumn * (0.5 + 0.7 * k));
    const bright = variants === 1 ? 1 : 0.94 + 0.12 * ((vi * 37) % 7) / 6;
    const base = isBlossom ? base0 : autumnColor(base0, aut);
    const tipC = isBlossom ? tip0 : autumnColor(tip0, clamp(aut + 0.08));
    const veinC = isBlossom ? vein0 : autumnColor(vein0, aut * 0.55);
    const originX = cx * res;
    const originYTop = (rows - 1 - cyFromBottom) * res;
    for (let y = 0; y < res; y++) {
      for (let x = 0; x < res; x++) {
        const i = y * res + x;
        const vp = vpF[i];
        let col: RGB = mixRgb(base, tipC, smoothstep(0, 1, vp));
        const sp = (speck[i] - 0.5);
        const br = bright * (1 + sp * 0.22);
        col = [col[0] * br, col[1] * br, col[2] * br];
        col = mixRgb(col, veinC, clamp(veinF[i] * 0.55 + midF[i] * 0.4 * (isBlossom ? 0 : 1)));
        // edge darkening / autumn browning
        const edge = 1 - smoothstep(0, 0.045, dF[i]);
        col = mixRgb(col, [col[0] * 0.72, col[1] * 0.74, col[2] * 0.7], edge * 0.6);
        if (aut > 0.3 && !isBlossom) col = mixRgb(col, brown, edge * (aut - 0.3) * 0.7);
        if (stalkF[i] > 0.5) col = mixRgb(col, [0.42, 0.45, 0.2], 0.55);
        if (isBlossom) {
          const c = clamp(midF[i]);
          col = mixRgb(col, [0.95, 0.78, 0.25], c);
          // soft pink deepening towards the centre
          col = mixRgb(col, [col[0] * 0.92, col[1] * 0.72, col[2] * 0.8], (1 - smoothstep(0.0, 0.55, vp)) * 0.35 * (1 - c));
        }
        const o = ((originYTop + y) * W + originX + x) * 4;
        albedo.data[o] = to8(col[0]);
        albedo.data[o + 1] = to8(col[1]);
        albedo.data[o + 2] = to8(col[2]);
        albedo.data[o + 3] = to8(alpha[i] < 0.04 ? 0 : alpha[i]);
        const q = (originYTop + y) * W + originX + x;
        opacity.data[q] = albedo.data[o + 3];
        height.data[q] = to8(hf[i]);
        normal.data[q * 3] = nrm.data[i * 3];
        normal.data[q * 3 + 1] = nrm.data[i * 3 + 1];
        normal.data[q * 3 + 2] = nrm.data[i * 3 + 2];
        const ao = clamp(0.78 + 0.22 * (1 - clamp((blur[i] - hf[i]) * 3)) - 0.12 * (1 - vp) * 0.5);
        const rr = clamp(p.leafRoughness * (0.92 + 0.16 * sp) + veinF[i] * 0.06, 0.05, 1);
        orm.data[q * 3] = to8(ao);
        orm.data[q * 3 + 1] = to8(rr);
        orm.data[q * 3 + 2] = 0;
      }
    }
  }
  return { albedo, normal, height, orm, opacity, cols, rows };
}
