// Procedural tree generator: skeleton-first growth, skinned bark mesh, skinned foliage cards.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { DEG, Noise, Rng, TAU, clamp, lerp, smoothstep, hash2 } from './math';
import { levelParams, type Params } from './params';

export type BoneKind =
  | 'root' | 'rootlet' | 'trunk' | 'limb' | 'branch' | 'twig' | 'sprig' | 'frond' | 'leaf' | 'leafcluster';

export interface BoneDef {
  name: string;
  parent: number; // -1 for the skeleton root
  level: number; // 0 = trunk … ; roots/leaves use their own level numbers
  kind: BoneKind;
  branch: number; // branch id (-1 for root/leaf bones that belong to a branch by name)
  head: [number, number, number];
  dir: [number, number, number]; // rest direction (local +Y in world space)
  length: number;
  radius: number;
  worldQuat: [number, number, number, number];
  localPos: [number, number, number];
  localQuat: [number, number, number, number];
  world: number[]; // column-major 4x4, rest pose
  inverseBind: number[];
  phase: number;
  heightN: number;
}

export interface MeshGroup {
  name: string;
  start: number; // index offset
  count: number; // index count
}

export interface MeshData {
  name: string;
  material: 'bark' | 'leaf';
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  tangents: Float32Array;
  indices: Uint32Array;
  skinIndices: Uint16Array;
  skinWeights: Float32Array;
  colors: Float32Array | null;
  levels: Float32Array;
  groups: MeshGroup[];
}

export interface TreeStats {
  vertices: number;
  triangles: number;
  bones: number;
  branches: number;
  leaves: number;
  height: number;
  width: number;
  barkTriangles: number;
  leafTriangles: number;
  maxDepth: number;
}

export interface TreeModel {
  params: Params;
  assetName: string;
  bones: BoneDef[];
  meshes: MeshData[];
  stats: TreeStats;
  leafAtlas: { cols: number; rows: number };
  warnings: string[];
  bounds: { min: [number, number, number]; max: [number, number, number] };
}

class GrowBuf<T extends Float32Array | Uint16Array | Uint32Array> {
  data: T;
  n = 0;
  constructor(private ctor: { new (n: number): T }, cap = 1024) {
    this.data = new ctor(cap);
  }
  push(v: number) {
    if (this.n >= this.data.length) {
      const nd = new this.ctor(this.data.length * 2);
      (nd as unknown as { set(a: ArrayLike<number>): void }).set(this.data);
      this.data = nd;
    }
    this.data[this.n++] = v;
  }
  done(): T {
    return this.data.slice(0, this.n) as T;
  }
}

interface Branch {
  id: number;
  level: number;
  name: string;
  tag: string;
  pts: Vector3[];
  bones: number[];
  length: number;
  r0: number;
  taper: number;
  parent: Branch | null;
  isRoot: boolean;
  // ring frames (filled by mesh build, used by leaves)
  frames: { n: Vector3; b: Vector3 }[];
  sub: number;
}

interface LeafPlacement {
  branch: Branch;
  u: number;
  pos: Vector3;
  dir: Vector3;
  x: Vector3;
  z: Vector3;
  size: number;
  variant: number;
  tint: number;
  seg: number;
  index: number;
}

const UP = new Vector3(0, 1, 0);
const pad = (n: number, w: number) => String(n).padStart(w, '0');

export function sanitizeName(s: string, fallback = 'Tree') {
  let o = (s || '').trim().replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_');
  if (!o) o = fallback;
  if (/^[0-9]/.test(o)) o = '_' + o;
  return o;
}

function perpendicular(v: Vector3, out = new Vector3()): Vector3 {
  const ref = Math.abs(v.y) < 0.9 ? UP : new Vector3(1, 0, 0);
  return out.copy(ref).cross(v).normalize();
}

function shapeRatio(shape: number, ratio: number): number {
  switch (Math.round(shape)) {
    case 0: return 0.2 + 0.8 * ratio;
    case 1: return 0.2 + 0.8 * Math.sin(Math.PI * ratio);
    case 2: return 0.2 + 0.8 * Math.sin(0.5 * Math.PI * ratio);
    case 3: return 1;
    case 4: return 0.5 + 0.5 * ratio;
    case 5: return ratio <= 0.7 ? ratio / 0.7 : (1 - ratio) / 0.3;
    case 6: return 1 - 0.8 * ratio;
    case 7: return ratio <= 0.7 ? 0.5 + (0.5 * ratio) / 0.7 : 0.5 + (0.5 * (1 - ratio)) / 0.3;
    default: return 1;
  }
}

/** Uniform Catmull-Rom position + tangent on a joint polyline, s in [0, n]. */
function curvePoint(pts: Vector3[], s: number, pos: Vector3, tan: Vector3) {
  const n = pts.length - 1;
  const sc = clamp(s, 0, n);
  const j = Math.min(Math.floor(sc), n - 1);
  const f = sc - j;
  const p0 = pts[Math.max(j - 1, 0)];
  const p1 = pts[j];
  const p2 = pts[j + 1];
  const p3 = pts[Math.min(j + 2, n)];
  const f2 = f * f;
  const f3 = f2 * f;
  for (const a of ['x', 'y', 'z'] as const) {
    const a0 = p0[a], a1 = p1[a], a2 = p2[a], a3 = p3[a];
    pos[a] = 0.5 * (2 * a1 + (-a0 + a2) * f + (2 * a0 - 5 * a1 + 4 * a2 - a3) * f2 + (-a0 + 3 * a1 - 3 * a2 + a3) * f3);
    tan[a] = 0.5 * (-a0 + a2 + 2 * (2 * a0 - 5 * a1 + 4 * a2 - a3) * f + 3 * (-a0 + 3 * a1 - 3 * a2 + a3) * f2);
  }
  if (tan.lengthSq() < 1e-14) tan.copy(p2).sub(p1);
  tan.normalize();
}

export function computeTangents(pos: Float32Array, nrm: Float32Array, uv: Float32Array, idx: Uint32Array): Float32Array {
  const n = pos.length / 3;
  const tan1 = new Float32Array(n * 3);
  const tan2 = new Float32Array(n * 3);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    const e1x = pos[b * 3] - pos[a * 3], e1y = pos[b * 3 + 1] - pos[a * 3 + 1], e1z = pos[b * 3 + 2] - pos[a * 3 + 2];
    const e2x = pos[c * 3] - pos[a * 3], e2y = pos[c * 3 + 1] - pos[a * 3 + 1], e2z = pos[c * 3 + 2] - pos[a * 3 + 2];
    const du1 = uv[b * 2] - uv[a * 2], dv1 = uv[b * 2 + 1] - uv[a * 2 + 1];
    const du2 = uv[c * 2] - uv[a * 2], dv2 = uv[c * 2 + 1] - uv[a * 2 + 1];
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-14) continue;
    const r = 1 / det;
    const sx = (dv2 * e1x - dv1 * e2x) * r, sy = (dv2 * e1y - dv1 * e2y) * r, sz = (dv2 * e1z - dv1 * e2z) * r;
    const tx = (du1 * e2x - du2 * e1x) * r, ty = (du1 * e2y - du2 * e1y) * r, tz = (du1 * e2z - du2 * e1z) * r;
    for (const v of [a, b, c]) {
      tan1[v * 3] += sx; tan1[v * 3 + 1] += sy; tan1[v * 3 + 2] += sz;
      tan2[v * 3] += tx; tan2[v * 3 + 1] += ty; tan2[v * 3 + 2] += tz;
    }
  }
  const out = new Float32Array(n * 4);
  const N = new Vector3(), T = new Vector3(), B = new Vector3(), C = new Vector3();
  for (let i = 0; i < n; i++) {
    N.set(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]);
    T.set(tan1[i * 3], tan1[i * 3 + 1], tan1[i * 3 + 2]);
    T.addScaledVector(N, -N.dot(T));
    if (T.lengthSq() < 1e-16) perpendicular(N, T);
    T.normalize();
    B.set(tan2[i * 3], tan2[i * 3 + 1], tan2[i * 3 + 2]);
    C.crossVectors(N, T);
    const w = C.dot(B) < 0 ? -1 : 1;
    out[i * 4] = T.x; out[i * 4 + 1] = T.y; out[i * 4 + 2] = T.z; out[i * 4 + 3] = w;
  }
  return out;
}

export function generateTree(P: Params): TreeModel {
  const warnings: string[] = [];
  const rng = new Rng(P.seed * 2654435761);
  const noise = new Noise(P.seed + 991);
  const asset = sanitizeName(P.assetName);
  const levels = Math.round(clamp(P.levels, 0, 4));
  const MAX_BRANCHES = 9000;
  const MAX_BONES = 40000; // skin indices are 16-bit: keep total bones (incl. leaves) < 65536

  // ───── skeleton storage ─────
  const bones: BoneDef[] = [];
  const Wm: Matrix4[] = [];
  const Winv: Matrix4[] = [];
  const branches: Branch[] = [];
  const counters: Record<string, number> = {};

  const addBone = (o: { name: string; parent: number; level: number; kind: BoneKind; branch: number; head: Vector3; quat: Quaternion; length: number; radius: number }): number => {
    const q = o.quat.clone().normalize();
    const M = new Matrix4().compose(o.head, q, new Vector3(1, 1, 1));
    const local = o.parent >= 0 ? new Matrix4().multiplyMatrices(Winv[o.parent], M) : M.clone();
    const lp = new Vector3(), lq = new Quaternion(), ls = new Vector3();
    local.decompose(lp, lq, ls);
    lq.normalize();
    const dir = new Vector3(0, 1, 0).applyQuaternion(q);
    bones.push({
      name: o.name, parent: o.parent, level: o.level, kind: o.kind, branch: o.branch,
      head: [o.head.x, o.head.y, o.head.z], dir: [dir.x, dir.y, dir.z], length: o.length, radius: o.radius,
      worldQuat: [q.x, q.y, q.z, q.w], localPos: [lp.x, lp.y, lp.z], localQuat: [lq.x, lq.y, lq.z, lq.w],
      world: M.elements.slice(), inverseBind: new Matrix4().copy(M).invert().elements.slice(),
      phase: rng.next(), heightN: 0,
    });
    Wm.push(M);
    Winv.push(new Matrix4().copy(M).invert());
    return bones.length - 1;
  };

  const rootBone = addBone({
    name: `${asset}_Root`, parent: -1, level: -1, kind: 'root', branch: -1,
    head: new Vector3(0, 0, 0), quat: new Quaternion(), length: 0.1, radius: P.trunkRadius,
  });

  const levelNames = ['Trunk', P.level1Label || 'Limb', 'Branch', 'Twig', 'Sprig'];
  const kindOf = (level: number): BoneKind => {
    if (level === 0) return 'trunk';
    if (level === 1) return (P.level1Label === 'Frond' ? 'frond' : 'limb');
    return level === 2 ? 'branch' : level === 3 ? 'twig' : 'sprig';
  };

  interface BP { segments: number; curve: number; curveVar: number; gnarl: number; gravity: number; taper: number; twist: number; clamp: boolean }

  const childrenOf = (br: Branch, curveRng: Rng, ctx: { trunkLen: number }) => {
    const level = br.level;
    if (br.isRoot || level >= levels) return;
    const cl = level + 1;
    const lp = levelParams(P, cl);
    let count = Math.round(lp.count * (1 + curveRng.sym() * 0.12));
    if (count <= 0) return;
    const segs = br.pts.length - 1;
    const whorl = Math.max(1, Math.round(lp.whorl));
    const groups = Math.ceil(count / whorl);
    let made = 0;
    const tmpPos = new Vector3(), tmpTan = new Vector3();
    // parent frames at joints (parallel transport)
    const joints = frameJoints(br);
    for (let g = 0; g < groups && made < count; g++) {
      if (branches.length >= MAX_BRANCHES || bones.length >= MAX_BONES) {
        if (!warnings.length) warnings.push('Branch / bone budget reached — some twigs were skipped.');
        return;
      }
      const t = clamp(lp.startT + (0.995 - lp.startT) * ((g + 0.5 + 0.35 * curveRng.sym()) / groups), lp.startT, 0.995);
      const s = t * segs;
      curvePoint(br.pts, s, tmpPos, tmpTan);
      const j = Math.min(Math.floor(s), segs - 1);
      const f = s - j;
      const N0 = joints[j].n.clone().lerp(joints[j + 1].n, f);
      N0.addScaledVector(tmpTan, -N0.dot(tmpTan));
      if (N0.lengthSq() < 1e-10) perpendicular(tmpTan, N0);
      N0.normalize();
      const B0 = new Vector3().crossVectors(tmpTan, N0);
      const parentR = radiusAt(br, t);
      for (let w = 0; w < whorl && made < count; w++, made++) {
        const az = (g * lp.spread + (w * 360) / whorl + curveRng.sym() * lp.spreadVar) * DEG;
        const ang = (lerp(lp.angle, lp.angleTip, t) + curveRng.sym() * lp.angleVar) * DEG;
        const dir = tmpTan.clone().multiplyScalar(Math.cos(ang))
          .addScaledVector(N0, Math.cos(az) * Math.sin(ang))
          .addScaledVector(B0, Math.sin(az) * Math.sin(ang)).normalize();
        let len: number;
        let sc = 1;
        if (cl === 1) {
          const rel = clamp((1 - t) / Math.max(1 - lp.startT, 1e-3));
          sc = shapeRatio(P.crownShape, rel);
          len = ctx.trunkLen * lp.lengthRatio * sc;
        } else {
          sc = 1 - 0.5 * t;
          len = br.length * lp.lengthRatio * sc;
        }
        len *= 1 + curveRng.sym() * lp.lengthVar;
        let r0 = parentR * lp.radiusRatio * (0.65 + 0.35 * clamp(sc));
        r0 = Math.min(r0, parentR * 0.92);
        if (r0 < P.minBranchRadius || len < 0.02) continue;
        const boneIdx = br.bones[Math.min(Math.floor(s), segs - 1)];
        growBranch({
          level: cl, origin: tmpPos.clone(), dir, length: len + parentR * 0.85, r0, parent: br, parentBone: boneIdx,
          bp: { segments: Math.max(1, Math.round(lp.segments)), curve: lp.curve, curveVar: lp.curveVar, gnarl: lp.gnarl, gravity: lp.gravity, taper: lp.taper, twist: 0, clamp: true },
          ctx,
        });
      }
    }
  };

  const radiusAt = (b: Branch, u: number) => b.r0 * Math.max(0.025, 1 - b.taper * Math.pow(clamp(u), 0.85));

  const frameJoints = (b: Branch): { n: Vector3; b: Vector3 }[] => {
    const out: { n: Vector3; b: Vector3 }[] = [];
    const segs = b.pts.length - 1;
    const T = new Vector3();
    let N = new Vector3();
    for (let i = 0; i <= segs; i++) {
      const a = b.pts[Math.max(i - 1, 0)];
      const c = b.pts[Math.min(i + 1, segs)];
      T.subVectors(c, a);
      if (T.lengthSq() < 1e-14) T.set(0, 1, 0);
      T.normalize();
      if (i === 0) perpendicular(T, N);
      else {
        N = N.clone();
        N.addScaledVector(T, -N.dot(T));
        if (N.lengthSq() < 1e-10) perpendicular(T, N);
        N.normalize();
      }
      out.push({ n: N.clone(), b: new Vector3().crossVectors(T, N) });
    }
    return out;
  };

  const growBranch = (o: { level: number; origin: Vector3; dir: Vector3; length: number; r0: number; parent: Branch | null; parentBone: number; bp: BP; ctx: { trunkLen: number }; isRoot?: boolean }): Branch => {
    const { level, bp } = o;
    const isRoot = !!o.isRoot;
    const rr = new Rng(Math.floor(rng.next() * 4294967296));
    const segs = Math.max(1, bp.segments);
    const segLen = o.length / segs;
    const d = o.dir.clone().normalize();
    let axis = perpendicular(d).applyAxisAngle(d, rr.next() * TAU);
    const totalCurve = (bp.curve + rr.sym() * bp.curveVar) * DEG;
    const curveStep = totalCurve / segs;
    const twistStep = (bp.twist * TAU) / segs;
    const pts: Vector3[] = [o.origin.clone()];
    const dirs: Vector3[] = [];
    const gAmp = bp.gnarl * 24 * DEG * Math.sqrt(4 / segs);
    const phase = rr.next() * 100;
    for (let i = 0; i < segs; i++) {
      axis.addScaledVector(d, -axis.dot(d));
      if (axis.lengthSq() < 1e-10) perpendicular(d, axis);
      axis.normalize();
      d.applyAxisAngle(axis, curveStep);
      axis.applyAxisAngle(d, twistStep);
      if (bp.gnarl > 0) {
        const ga = perpendicular(d).applyAxisAngle(d, noise.noise3(phase + i * 0.9, level * 7.1, phase * 0.37) * TAU * 2);
        const amt = (noise.noise3(i * 0.8 + phase, 3.3, level) - 0.5) * 2 * gAmp;
        d.applyAxisAngle(ga, amt);
      }
      const tt = (i + 0.5) / segs;
      if (bp.gravity !== 0) {
        d.addScaledVector(UP, (bp.gravity * 2 / segs) * tt);
      }
      d.normalize();
      const prev = pts[i];
      const next = prev.clone().addScaledVector(d, segLen);
      if (bp.clamp && next.y < 0.04) {
        next.y = 0.04;
        const dd = next.clone().sub(prev).normalize();
        d.copy(dd);
      }
      pts.push(next);
      dirs.push(d.clone());
    }

    const id = branches.length;
    const kindName = isRoot ? 'Rootlet' : levelNames[Math.min(level, 4)];
    const ckey = isRoot ? 'r' : String(level);
    counters[ckey] = (counters[ckey] ?? -1) + 1;
    const bIdx = counters[ckey];
    const name = level === 0 && !isRoot ? 'Trunk' : isRoot ? `Rootlet_B${pad(bIdx, 3)}` : `${kindName}_L${level}_B${pad(bIdx, 3)}`;
    const branch: Branch = { id, level, name, tag: `B${pad(bIdx, 3)}`, pts, bones: [], length: o.length, r0: o.r0, taper: bp.taper, parent: o.parent, isRoot, frames: [], sub: 1 };
    branches.push(branch);

    // bones with parallel-transported frames
    let prevQuat: Quaternion;
    let prevDir: Vector3;
    if (o.parentBone >= 0) {
      prevQuat = new Quaternion(...bones[o.parentBone].worldQuat);
      prevDir = new Vector3(...bones[o.parentBone].dir);
    } else {
      prevQuat = new Quaternion();
      prevDir = new Vector3(0, 1, 0);
    }
    let parentBone = o.parentBone;
    const kind: BoneKind = isRoot ? 'rootlet' : kindOf(level);
    for (let i = 0; i < segs; i++) {
      const rot = new Quaternion().setFromUnitVectors(prevDir, dirs[i]);
      const q = rot.multiply(prevQuat).normalize();
      const bn = addBone({
        name: level === 0 && !isRoot ? `Trunk_S${pad(i, 2)}` : `${name}_S${pad(i, 2)}`,
        parent: parentBone, level: isRoot ? 1 : level, kind, branch: id, head: pts[i], quat: q,
        length: segLen, radius: radiusAt(branch, i / segs),
      });
      branch.bones.push(bn);
      parentBone = bn;
      prevQuat = q;
      prevDir = dirs[i];
    }
    childrenOf(branch, rr, o.ctx);
    return branch;
  };

  // ───── trunk ─────
  const H = Math.max(0.1, P.trunkHeight);
  const bury = P.trunkBury;
  const leanAz = rng.next() * TAU;
  const lean = P.trunkLean * DEG;
  const trunkDir = new Vector3(Math.sin(lean) * Math.cos(leanAz), Math.cos(lean), Math.sin(lean) * Math.sin(leanAz)).normalize();
  const ctx = { trunkLen: H };
  const trunk = growBranch({
    level: 0, origin: new Vector3(0, -bury, 0), dir: trunkDir, length: H + bury, r0: P.trunkRadius, parent: null, parentBone: rootBone,
    bp: { segments: Math.round(P.trunkSegments), curve: P.trunkCurve, curveVar: P.trunkCurveVar, gnarl: P.trunkGnarl, gravity: P.trunkGravity, taper: P.trunkTaper, twist: P.trunkTwist, clamp: false },
    ctx,
  });

  // ───── surface roots ─────
  for (let i = 0; i < Math.round(P.rootCount); i++) {
    const az = (i / Math.max(1, P.rootCount)) * TAU + rng.sym() * 0.35;
    const ang = (P.rootAngle + rng.sym() * 10) * DEG;
    const dir = new Vector3(Math.cos(az) * Math.cos(ang), -Math.sin(ang), Math.sin(az) * Math.cos(ang)).normalize();
    const r0 = P.trunkRadius * P.rootRadius * rng.range(0.8, 1.2) * (1 + P.trunkFlare * 0.4);
    if (r0 < P.minBranchRadius) continue;
    growBranch({
      level: 1, origin: new Vector3(trunk.pts[0].x, Math.max(0.02, r0 * 0.2), trunk.pts[0].z), dir, length: P.rootLength * rng.range(0.7, 1.3) + P.trunkRadius * 0.8, r0, parent: trunk, parentBone: trunk.bones[0],
      bp: { segments: 4, curve: 0, curveVar: 15, gnarl: 0.5, gravity: -0.22, taper: 0.92, twist: 0, clamp: false }, ctx, isRoot: true,
    });
  }

  // ───── mesh: bark ─────
  const pos = new GrowBuf(Float32Array, 4096);
  const nrm = new GrowBuf(Float32Array, 4096);
  const uvb = new GrowBuf(Float32Array, 4096);
  const skI = new GrowBuf(Uint16Array, 4096);
  const skW = new GrowBuf(Float32Array, 4096);
  const lvl = new GrowBuf(Float32Array, 1024);
  const idx = new GrowBuf(Uint32Array, 4096);
  const groups: MeshGroup[] = [];
  let vcount = 0;

  const pushVertex = (p: Vector3, n: Vector3, u: number, v: number, bi: [number, number, number, number], bw: [number, number, number, number], level: number) => {
    pos.push(p.x); pos.push(p.y); pos.push(p.z);
    nrm.push(n.x); nrm.push(n.y); nrm.push(n.z);
    uvb.push(u); uvb.push(v);
    for (let k = 0; k < 4; k++) { skI.push(bi[k]); skW.push(bw[k]); }
    lvl.push(level);
    return vcount++;
  };

  const tile = Math.max(0.05, P.barkTile);
  const cT = new Vector3(), cTan = new Vector3(), tmp = new Vector3(), tmp2 = new Vector3();

  const buildBranchMesh = (b: Branch) => {
    const segs = b.pts.length - 1;
    const effLevel = b.isRoot ? 1 : b.level;
    const sub = effLevel <= 1 ? Math.max(1, Math.round(P.meshSubdiv)) : 1;
    b.sub = sub;
    const R = segs * sub + 1;
    const rs = Math.max(3, Math.round(P.radialSegments * Math.pow(P.radialFalloff, effLevel)));
    const startIdx = idx.n;
    const centers: Vector3[] = [];
    const tans: Vector3[] = [];
    const Ns: Vector3[] = [];
    const Bs: Vector3[] = [];
    const arc: number[] = [];
    let Nprev = new Vector3();
    for (let r = 0; r < R; r++) {
      curvePoint(b.pts, r / sub, cT, cTan);
      const c = cT.clone();
      const t = cTan.clone();
      let N: Vector3;
      if (r === 0) N = perpendicular(t, new Vector3());
      else {
        N = Nprev.clone().addScaledVector(t, -Nprev.dot(t));
        if (N.lengthSq() < 1e-10) perpendicular(t, N);
        N.normalize();
      }
      Nprev = N;
      centers.push(c); tans.push(t); Ns.push(N); Bs.push(new Vector3().crossVectors(t, N));
      arc.push(r === 0 ? 0 : arc[r - 1] + c.distanceTo(centers[r - 1]));
    }
    b.frames = Ns.map((n, i) => ({ n, b: Bs[i] }));
    const hash = hash2(b.id, 17, P.seed);
    const hash2v = hash2(b.id, 41, P.seed);
    const uRep = Math.max(1, Math.round((TAU * b.r0 * (b.level === 0 ? 1 + P.trunkFlare * 0.15 : 1)) / tile));
    const uOff = hash;
    const vOff = hash2v * 3;

    // grid of positions
    const grid: Vector3[][] = [];
    const rad: number[][] = [];
    for (let r = 0; r < R; r++) {
      const u = r / (R - 1);
      const base = radiusAt(b, u);
      const row: Vector3[] = [];
      const rrow: number[] = [];
      for (let k = 0; k < rs; k++) {
        const th = (k / rs) * TAU;
        const ct = Math.cos(th), st = Math.sin(th);
        let m = 1;
        if (b.level === 0 && !b.isRoot) {
          const h = u * b.length;
          const fl = Math.exp(-h / Math.max(0.02, P.flareLength));
          const lobe = P.buttressCount > 0 ? Math.pow(0.5 + 0.5 * Math.cos(P.buttressCount * th + hash * 6), 3) : 0;
          m += P.trunkFlare * fl * (1 + P.buttress * lobe * 2);
        } else if (!b.isRoot) {
          m += P.junctionFlare * Math.pow(1 - smoothstep(0, 0.2, u), 2);
        }
        if (P.trunkBulge > 0 && effLevel <= 2) {
          const q = noise.noise3(centers[r].x * 1.7 + ct * 0.9, centers[r].y * 1.7, centers[r].z * 1.7 + st * 0.9);
          m *= 1 + (q - 0.5) * 2 * P.trunkBulge;
        }
        const rad_ = base * m;
        rrow.push(rad_);
        const p = centers[r].clone().addScaledVector(Ns[r], ct * rad_).addScaledVector(Bs[r], st * rad_);
        row.push(p);
      }
      grid.push(row);
      rad.push(rrow);
    }

    const rowStart: number[] = [];
    const lastBone = b.bones.length - 1;
    const skin = (s: number): [[number, number, number, number], [number, number, number, number]] => {
      const x = s - 0.5;
      if (x <= 0) return [[b.bones[0], 0, 0, 0], [1, 0, 0, 0]];
      if (x >= lastBone) return [[b.bones[lastBone], 0, 0, 0], [1, 0, 0, 0]];
      const a = Math.floor(x);
      const f = x - a;
      if (f <= 1e-6) return [[b.bones[a], 0, 0, 0], [1, 0, 0, 0]];
      if (f >= 1 - 1e-6) return [[b.bones[a + 1], 0, 0, 0], [1, 0, 0, 0]];
      return [[b.bones[a], b.bones[a + 1], 0, 0], [1 - f, f, 0, 0]];
    };
    for (let r = 0; r < R; r++) {
      rowStart.push(vcount);
      const [bi, bw] = skin(r / sub);
      const vtex = arc[r] / tile + vOff;
      for (let k = 0; k <= rs; k++) {
        const kk = k % rs;
        const kp = (kk + 1) % rs;
        const km = (kk - 1 + rs) % rs;
        tmp.subVectors(grid[r][kp], grid[r][km]); // dP/dtheta
        const r1 = Math.min(r + 1, R - 1);
        const r0 = Math.max(r - 1, 0);
        tmp2.subVectors(grid[r1][kk], grid[r0][kk]); // dP/ds
        const n = new Vector3().crossVectors(tmp, tmp2);
        if (n.lengthSq() < 1e-18) {
          const th = (kk / rs) * TAU;
          n.copy(Ns[r]).multiplyScalar(Math.cos(th)).addScaledVector(Bs[r], Math.sin(th));
        }
        n.normalize();
        pushVertex(grid[r][kk], n, (k / rs) * uRep + uOff, vtex, bi, bw, effLevel);
      }
    }
    for (let r = 0; r < R - 1; r++) {
      for (let k = 0; k < rs; k++) {
        const a = rowStart[r] + k;
        const bq = a + 1;
        const c = rowStart[r + 1] + k;
        const d = c + 1;
        idx.push(a); idx.push(bq); idx.push(c);
        idx.push(bq); idx.push(d); idx.push(c);
      }
    }
    // tip cap
    {
      const r = R - 1;
      const [bi, bw] = skin(segs);
      const t = tans[r];
      const ring: number[] = [];
      for (let k = 0; k <= rs; k++) ring.push(pushVertex(grid[r][k % rs], t, 0.5 + Math.cos((k / rs) * TAU) * 0.5, 0.5 + Math.sin((k / rs) * TAU) * 0.5, bi, bw, effLevel));
      const c = pushVertex(centers[r], t, 0.5, 0.5, bi, bw, effLevel);
      for (let k = 0; k < rs; k++) { idx.push(c); idx.push(ring[k]); idx.push(ring[k + 1]); }
    }
    // base cap for the trunk (buried bottom)
    if (b.level === 0 && !b.isRoot) {
      const [bi, bw] = skin(0);
      const nt = tans[0].clone().negate();
      const ring: number[] = [];
      for (let k = 0; k <= rs; k++) ring.push(pushVertex(grid[0][k % rs], nt, 0.5 + Math.cos((k / rs) * TAU) * 0.5, 0.5 + Math.sin((k / rs) * TAU) * 0.5, bi, bw, effLevel));
      const c = pushVertex(centers[0], nt, 0.5, 0.5, bi, bw, effLevel);
      for (let k = 0; k < rs; k++) { idx.push(c); idx.push(ring[k + 1]); idx.push(ring[k]); }
    }
    groups.push({ name: b.name, start: startIdx, count: idx.n - startIdx });
  };

  for (const b of branches) buildBranchMesh(b);

  const barkPositions = pos.done();
  const barkNormals = nrm.done();
  const barkUVs = uvb.done();
  const barkIdx = idx.done();
  const barkMesh: MeshData = {
    name: `${asset}_Bark`, material: 'bark', positions: barkPositions, normals: barkNormals, uvs: barkUVs,
    tangents: computeTangents(barkPositions, barkNormals, barkUVs, barkIdx), indices: barkIdx,
    skinIndices: skI.done(), skinWeights: skW.done(), colors: null, levels: lvl.done(), groups,
  };

  // ───── foliage ─────
  const placements: LeafPlacement[] = [];
  let leafMesh: MeshData | null = null;
  if (P.leafEnabled && levels >= 0) {
    let deepest = 1;
    for (const b of branches) if (!b.isRoot) deepest = Math.max(deepest, b.level);
    const minLevel = Math.min(Math.max(1, Math.round(P.leafMinLevel)), Math.max(levels, 1), deepest);
    const eligible = branches.filter((b) => !b.isRoot && b.level >= minLevel && b.level >= 1);
    // budget
    let total = 0;
    for (const b of eligible) total += Math.max(1, Math.round(P.leafDensity * b.length * (1 - P.leafStart))) * Math.round(P.leafPerNode) + (P.leafTerminal ? 1 : 0);
    const leafCap = Math.max(0, Math.min(P.leafMaxCount, 65000 - bones.length));
    const scale = Math.min(1, leafCap / Math.max(1, total));
    if (scale < 1) warnings.push(`Leaf budget capped: density scaled to ${(scale * 100).toFixed(0)}%.`);
    const lr = new Rng(P.seed * 7001 + 3);
    const variants = Math.max(1, Math.round(P.leafVariants));
    const tmpP = new Vector3(), tmpT = new Vector3();
    for (const b of eligible) {
      const segs = b.pts.length - 1;
      const nodes = Math.max(1, Math.round(P.leafDensity * scale * b.length * (1 - P.leafStart)));
      const perNode = Math.max(1, Math.round(P.leafPerNode));
      const items: { u: number; az: number; terminal: boolean }[] = [];
      for (let i = 0; i < nodes; i++) {
        const u = clamp(P.leafStart + (1 - P.leafStart) * ((i + 0.5 + lr.sym() * 0.3) / nodes), 0, 0.985);
        for (let j = 0; j < perNode; j++) items.push({ u, az: i * P.leafPhyllo + (j * 360) / perNode + lr.sym() * 10, terminal: false });
      }
      if (P.leafTerminal) items.push({ u: 1, az: 0, terminal: true });
      let nIdx = 0;
      for (const it of items) {
        if (placements.length >= leafCap) break; // hard cap (16-bit skin indices)
        // consume the random stream deterministically whether or not the leaf is dropped
        const rA = lr.sym(), rB = lr.sym(), rC = lr.next(), rD = lr.sym(), rE = lr.next(), rF = lr.next();
        if (lr.next() < P.leafFall) continue;
        const s = it.u * segs;
        curvePoint(b.pts, s, tmpP, tmpT);
        const ri = Math.round(it.u * (b.frames.length - 1));
        const fr = b.frames[clamp(ri, 0, b.frames.length - 1)];
        const N0 = fr.n.clone().addScaledVector(tmpT, -fr.n.dot(tmpT));
        if (N0.lengthSq() < 1e-10) perpendicular(tmpT, N0);
        N0.normalize();
        const B0 = new Vector3().crossVectors(tmpT, N0);
        const az = it.az * DEG;
        const ang = it.terminal ? Math.abs(rA) * 12 * DEG : (P.leafAngle + rA * P.leafAngleVar) * DEG;
        const dir = tmpT.clone().multiplyScalar(Math.cos(ang))
          .addScaledVector(N0, Math.cos(az) * Math.sin(ang)).addScaledVector(B0, Math.sin(az) * Math.sin(ang));
        // droop (gravity) / uplift
        dir.addScaledVector(UP, -P.leafDroop * 0.7);
        dir.normalize();
        // leaf frame: Y along the blade, Z = blade normal
        let lat = new Vector3().crossVectors(dir, UP);
        if (lat.lengthSq() < 1e-4) lat = N0.clone().cross(dir);
        lat.normalize();
        let zAxis = new Vector3().crossVectors(lat, dir).normalize();
        const roll = (1 - P.leafFacing) * rB * Math.PI + rD * P.leafTwist * DEG;
        lat.applyAxisAngle(dir, roll);
        zAxis.applyAxisAngle(dir, roll);
        const size = P.leafSize * (1 + (rE - 0.5) * 2 * P.leafSizeVar);
        placements.push({
          branch: b, u: it.u, pos: tmpP.clone(), dir, x: lat, z: zAxis.normalize(), size: Math.max(0.005, size),
          variant: Math.min(variants - 1, Math.floor(rF * variants)), tint: rC, seg: Math.min(Math.floor(s), segs - 1), index: nIdx++,
        });
      }
    }

    if (placements.length) {
      // crown centre for normal blending
      const centre = new Vector3();
      for (const l of placements) centre.add(l.pos);
      centre.multiplyScalar(1 / placements.length);

      // leaf bones
      const clusterBone = new Map<string, number>();
      const leafBoneOf: number[] = [];
      const cluster = P.leafBoneMode === 'perCluster';
      for (const l of placements) {
        const b = l.branch;
        const parentBone = b.bones[l.seg];
        if (cluster) {
          const key = `${b.id}:${l.seg}`;
          let bi = clusterBone.get(key);
          if (bi === undefined) {
            const q = new Quaternion(...bones[parentBone].worldQuat);
            const head = new Vector3(...bones[parentBone].head).addScaledVector(new Vector3(...bones[parentBone].dir), bones[parentBone].length * 0.5);
            bi = addBone({
              name: `LeafCluster_L${b.level}_${b.tag}_S${pad(l.seg, 2)}`,
              parent: parentBone, level: b.level + 1, kind: 'leafcluster', branch: b.id, head, quat: q, length: l.size, radius: 0.002,
            });
            clusterBone.set(key, bi);
          }
          leafBoneOf.push(bi);
        } else {
          const m = new Matrix4().makeBasis(l.x, l.dir, l.z);
          const q = new Quaternion().setFromRotationMatrix(m);
          const bi = addBone({
            name: `Leaf_L${b.level}_${b.tag}_N${pad(l.index, 3)}`,
            parent: parentBone, level: b.level + 1, kind: 'leaf', branch: b.id, head: l.pos, quat: q, length: l.size, radius: 0.002,
          });
          leafBoneOf.push(bi);
        }
      }

      // geometry
      const lp = new GrowBuf(Float32Array, 4096);
      const ln = new GrowBuf(Float32Array, 4096);
      const lu = new GrowBuf(Float32Array, 4096);
      const lc = new GrowBuf(Float32Array, 4096);
      const lsI = new GrowBuf(Uint16Array, 4096);
      const lsW = new GrowBuf(Float32Array, 4096);
      const llv = new GrowBuf(Float32Array, 1024);
      const li = new GrowBuf(Uint32Array, 4096);
      const lgroups: MeshGroup[] = [];
      const SU = Math.max(1, Math.round(P.leafSegsU));
      const SV = Math.max(1, Math.round(P.leafSegsV));
      const cols = variants >= 2 ? 2 : 1;
      const rows = variants >= 4 ? 2 : 1;
      const curl = P.leafCurl * DEG;
      const fold = Math.tan(P.leafFold * DEG);
      let vc = 0;
      const lrg = new Rng(P.seed * 911 + 7);
      let groupStart = 0;
      let groupBranch = -1;
      let groupName = '';
      const flush = () => {
        if (groupBranch >= 0 && li.n > groupStart) lgroups.push({ name: `${groupName}_Leaves`, start: groupStart, count: li.n - groupStart });
      };
      const loc: Vector3[] = [];
      const wp = new Vector3(), nCard = new Vector3(), nSph = new Vector3();
      const grid: Vector3[] = new Array((SU + 1) * (SV + 1));
      for (let g = 0; g < grid.length; g++) grid[g] = new Vector3();
      for (let li_ = 0; li_ < placements.length; li_++) {
        const l = placements[li_];
        if (l.branch.id !== groupBranch) {
          flush();
          groupBranch = l.branch.id;
          groupName = l.branch.name;
          groupStart = li.n;
        }
        const W = l.size * P.leafAspect;
        const L = l.size;
        const ph1 = lrg.next() * TAU, ph2 = lrg.next() * TAU;
        loc.length = 0;
        for (let j = 0; j <= SV; j++) {
          const v = j / SV;
          const th = curl * v;
          let y: number, z: number;
          if (Math.abs(curl) > 1e-4) { y = (L * Math.sin(th)) / curl; z = (L * (1 - Math.cos(th))) / curl; } else { y = L * v; z = 0; }
          for (let i = 0; i <= SU; i++) {
            const u = i / SU;
            const xw = (u - 0.5) * W;
            let zz = z + Math.abs(xw) * fold;
            zz += P.leafWave * W * 0.12 * Math.sin(v * 5.5 + ph1) * Math.sin(u * TAU * 1.5 + ph2) * (0.25 + 0.75 * Math.abs(u - 0.5) * 2);
            grid[j * (SU + 1) + i].set(xw, y, zz);
          }
        }
        const base = vc;
        const bi = leafBoneOf[li_];
        const vcell = l.variant;
        const cx = vcell % cols;
        const cy = Math.floor(vcell / cols);
        const bright = 0.82 + 0.18 * l.tint;
        for (let j = 0; j <= SV; j++) {
          for (let i = 0; i <= SU; i++) {
            const g = grid[j * (SU + 1) + i];
            const gu = grid[j * (SU + 1) + Math.min(i + 1, SU)];
            const gd = grid[j * (SU + 1) + Math.max(i - 1, 0)];
            const gv = grid[Math.min(j + 1, SV) * (SU + 1) + i];
            const gb = grid[Math.max(j - 1, 0) * (SU + 1) + i];
            const du = new Vector3().subVectors(gu, gd);
            const dv = new Vector3().subVectors(gv, gb);
            const nl = new Vector3().crossVectors(du, dv).normalize();
            wp.copy(l.pos).addScaledVector(l.x, g.x).addScaledVector(l.dir, g.y).addScaledVector(l.z, g.z);
            nCard.set(0, 0, 0).addScaledVector(l.x, nl.x).addScaledVector(l.dir, nl.y).addScaledVector(l.z, nl.z).normalize();
            nSph.copy(wp).sub(centre);
            if (nSph.lengthSq() < 1e-8) nSph.copy(UP);
            nSph.normalize();
            // keep the blended normal on the same side as the card normal
            if (nSph.dot(nCard) < 0) nSph.negate();
            const nf = nCard.clone().lerp(nSph, P.leafNormalBlend).normalize();
            lp.push(wp.x); lp.push(wp.y); lp.push(wp.z);
            ln.push(nf.x); ln.push(nf.y); ln.push(nf.z);
            lu.push((cx + i / SU) / cols); lu.push((cy + j / SV) / rows);
            lc.push(Math.min(1, bright * (0.96 + 0.04 * l.tint))); lc.push(bright); lc.push(Math.min(1, bright * (1.0 - 0.06 * l.tint)));
            lsI.push(bi); lsI.push(0); lsI.push(0); lsI.push(0);
            lsW.push(1); lsW.push(0); lsW.push(0); lsW.push(0);
            llv.push(l.branch.level + 1);
            vc++;
          }
        }
        for (let j = 0; j < SV; j++) {
          for (let i = 0; i < SU; i++) {
            const a = base + j * (SU + 1) + i;
            const b2 = a + 1;
            const c = a + (SU + 1);
            const d = c + 1;
            li.push(a); li.push(b2); li.push(c);
            li.push(b2); li.push(d); li.push(c);
          }
        }
      }
      flush();
      const lpos = lp.done(), lnrm = ln.done(), luv = lu.done(), lidx = li.done();
      leafMesh = {
        name: `${asset}_Leaves`, material: 'leaf', positions: lpos, normals: lnrm, uvs: luv,
        tangents: computeTangents(lpos, lnrm, luv, lidx), indices: lidx, skinIndices: lsI.done(), skinWeights: lsW.done(),
        colors: lc.done(), levels: llv.done(), groups: lgroups,
      };
    }
  }

  // ───── bounds, wind metadata, stats ─────
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const meshes: MeshData[] = [barkMesh];
  if (leafMesh) meshes.push(leafMesh);
  for (const m of meshes) {
    for (let i = 0; i < m.positions.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = m.positions[i + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }
  }
  const height = Math.max(0.1, max[1]);
  for (const b of bones) b.heightN = clamp(b.head[1] / height, 0, 1);
  let tris = 0;
  let verts = 0;
  for (const m of meshes) { tris += m.indices.length / 3; verts += m.positions.length / 3; }
  let maxDepth = 0;
  for (const b of branches) maxDepth = Math.max(maxDepth, b.level);
  const variants = Math.max(1, Math.round(P.leafVariants));
  const model: TreeModel = {
    params: P, assetName: asset, bones, meshes,
    leafAtlas: { cols: variants >= 2 ? 2 : 1, rows: variants >= 4 ? 2 : 1 },
    warnings,
    bounds: { min, max },
    stats: {
      vertices: verts, triangles: tris, bones: bones.length, branches: branches.filter((b) => !b.isRoot).length,
      leaves: placements.length, height: max[1] - Math.min(0, min[1]), width: Math.max(max[0] - min[0], max[2] - min[2]),
      barkTriangles: barkIdx.length / 3, leafTriangles: leafMesh ? leafMesh.indices.length / 3 : 0, maxDepth,
    },
  };
  return model;
}
