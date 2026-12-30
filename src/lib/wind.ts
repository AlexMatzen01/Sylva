// Skeletal wind animation. The same solver drives the live viewport and the baked clips
// written into FBX / glTF / USD, so what you preview is exactly what you export.
import { Quaternion, Vector3 } from 'three';
import { DEG, TAU, clamp } from './math';
import type { BoneKind, TreeModel } from './treeGen';

export interface WindParams {
  windStrength: number;
  windDirection: number;
  loopSeconds: number;
  windTurbulence: number;
  windGust: number;
  trunkSway: number;
  branchFlex: number;
  leafFlutter: number;
}

const BASE_AMP: Record<BoneKind, number> = {
  root: 0, rootlet: 0, trunk: 0.011, limb: 0.03, frond: 0.034, branch: 0.048, twig: 0.066, sprig: 0.085, leaf: 0.16, leafcluster: 0.12,
};

export interface WindSolver {
  boneCount: number;
  /** local rest quaternions (x,y,z,w) per bone */
  rest: Float32Array;
  /** Writes animated local quaternions (and optionally the local-space delta quaternions). */
  sample(t: number, wp: WindParams, outLocal: Float32Array, outDelta?: Float32Array): void;
}

export function createWindSolver(model: TreeModel): WindSolver {
  const bones = model.bones;
  const n = bones.length;
  const restWorld = bones.map((b) => new Quaternion(...b.worldQuat));
  const restWorldInv = restWorld.map((q) => q.clone().invert());
  const restLocal = bones.map((b) => new Quaternion(...b.localQuat));
  const dirs = bones.map((b) => new Vector3(...b.dir));
  const rest = new Float32Array(n * 4);
  restLocal.forEach((q, i) => { rest[i * 4] = q.x; rest[i * 4 + 1] = q.y; rest[i * 4 + 2] = q.z; rest[i * 4 + 3] = q.w; });

  // number of bones per branch, so the sway amplitude doesn't depend on segment count
  const perBranch = new Map<number, number>();
  for (const b of bones) if (b.kind !== 'leaf' && b.kind !== 'leafcluster' && b.kind !== 'root') perBranch.set(b.branch, (perBranch.get(b.branch) ?? 0) + 1);
  const segFactor = bones.map((b) => {
    if (b.kind === 'leaf' || b.kind === 'leafcluster') return 1;
    const c = perBranch.get(b.branch) ?? 1;
    return clamp(Math.sqrt(6 / c), 0.45, 2.2);
  });

  const qA = new Quaternion(), qB = new Quaternion(), qT = new Quaternion(), qD = new Quaternion(), qL = new Quaternion();
  const axisA = new Vector3(), axisB = new Vector3();
  const w = new Vector3(), c = new Vector3();
  const UP = new Vector3(0, 1, 0);

  return {
    boneCount: n,
    rest,
    sample(t, wp, outLocal, outDelta) {
      const T = Math.max(0.5, wp.loopSeconds);
      const ph = (TAU * t) / T;
      const a = wp.windDirection * DEG;
      w.set(Math.cos(a), 0, Math.sin(a));
      c.set(-w.z, 0, w.x);
      const S = wp.windStrength;
      const turbK = wp.windTurbulence;
      const gustK = wp.windGust;
      for (let i = 0; i < n; i++) {
        const b = bones[i];
        const base = BASE_AMP[b.kind];
        const o = i * 4;
        if (base === 0 || S === 0) {
          outLocal[o] = rest[o]; outLocal[o + 1] = rest[o + 1]; outLocal[o + 2] = rest[o + 2]; outLocal[o + 3] = rest[o + 3];
          if (outDelta) { outDelta[o] = 0; outDelta[o + 1] = 0; outDelta[o + 2] = 0; outDelta[o + 3] = 1; }
          continue;
        }
        const isLeaf = b.kind === 'leaf' || b.kind === 'leafcluster';
        const mult = b.kind === 'trunk' ? wp.trunkSway : isLeaf ? wp.leafFlutter : wp.branchFlex;
        const hf = b.kind === 'trunk' ? 0.3 + 0.7 * b.heightN : 0.65 + 0.35 * b.heightN;
        const rnd = b.phase * TAU;
        const spatial = (b.head[0] * w.x + b.head[2] * w.z) * 0.32;
        const main = Math.sin(ph + spatial + (isLeaf ? rnd * 0.5 : rnd * 0.12));
        const gust = 1 + gustK * 0.55 * Math.sin(ph + spatial * 0.5 + 1.3);
        const amp = base * S * mult * hf * segFactor[i];
        const flutterH = isLeaf ? 4 : 3;
        const turb = turbK * (0.62 * Math.sin(flutterH * ph + rnd) + 0.38 * Math.sin((flutterH + 3) * ph + rnd * 1.7));
        const lean = amp * (0.55 + 0.45 * main) * gust + amp * turb * (isLeaf ? 1.5 : 0.55);
        const side = amp * (isLeaf ? 0.8 : 0.45) * Math.sin(2 * ph + spatial * 0.7 + rnd * 0.3);
        const twist = isLeaf ? amp * (0.8 + 1.4 * turbK) * Math.sin(5 * ph + rnd * 1.3) : 0;

        const d = dirs[i];
        axisA.crossVectors(d, w);
        if (axisA.lengthSq() < 1e-6) axisA.copy(UP);
        axisA.normalize();
        axisB.crossVectors(d, c);
        if (axisB.lengthSq() < 1e-6) axisB.copy(UP);
        axisB.normalize();
        qA.setFromAxisAngle(axisA, lean);
        qB.setFromAxisAngle(axisB, side);
        qT.setFromAxisAngle(d, twist);
        qD.copy(qT).multiply(qB).multiply(qA); // world-space delta
        // to local space of the bone: r^-1 * delta * r
        qD.premultiply(restWorldInv[i]).multiply(restWorld[i]);
        qL.copy(restLocal[i]).multiply(qD);
        outLocal[o] = qL.x; outLocal[o + 1] = qL.y; outLocal[o + 2] = qL.z; outLocal[o + 3] = qL.w;
        if (outDelta) { outDelta[o] = qD.x; outDelta[o + 1] = qD.y; outDelta[o + 2] = qD.z; outDelta[o + 3] = qD.w; }
      }
    },
  };
}

export interface BakedClip {
  name: string;
  fps: number;
  frames: number; // including the loop-closing last frame
  duration: number;
  times: number[];
  /** per-frame local quaternions (x,y,z,w) for every bone */
  local: Float32Array[];
  /** per-frame local-space delta quaternions relative to the rest pose */
  delta: Float32Array[];
}

export function bakeWindClip(model: TreeModel, wp: WindParams, fps: number, name = 'Wind_Loop'): BakedClip {
  const solver = createWindSolver(model);
  const T = Math.max(0.5, wp.loopSeconds);
  const steps = Math.max(2, Math.round(T * fps));
  const local: Float32Array[] = [];
  const delta: Float32Array[] = [];
  const times: number[] = [];
  for (let f = 0; f <= steps; f++) {
    const lt = f === steps ? 0 : (f / steps) * T; // last key repeats frame 0 so the loop is exact
    const L = new Float32Array(solver.boneCount * 4);
    const D = new Float32Array(solver.boneCount * 4);
    solver.sample(lt, wp, L, D);
    local.push(L);
    delta.push(D);
    times.push((f / steps) * T);
  }
  return { name, fps: steps / T, frames: steps + 1, duration: T, times, local, delta };
}
