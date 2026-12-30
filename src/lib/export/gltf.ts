// Hand-written glTF 2.0 / GLB writer: skinned meshes, named joint hierarchy, PBR materials, baked animation.
import { concat, utf8 } from './bytes';
import type { ExportAssets, MaterialAssets } from './common';
import type { MeshData, TreeModel } from '../treeGen';
import type { BakedClip } from '../wind';

export interface GltfOptions {
  assets: ExportAssets | null;
  animation: BakedClip | null;
  /** 'glb' = single binary file, 'gltf' = json + .bin + textures/*.png (separate files) */
  mode: 'glb' | 'gltf';
}

export interface GltfResult {
  /** GLB bytes, or glTF json text bytes */
  main: Uint8Array;
  /** only for mode 'gltf' */
  bin?: Uint8Array;
  files: { path: string; data: Uint8Array }[];
  binName: string;
}

const F32 = 5126, U16 = 5123, U32 = 5125;
const ARRAY_BUFFER = 34962, ELEMENT_ARRAY_BUFFER = 34963;

class BinBuilder {
  chunks: Uint8Array[] = [];
  size = 0;
  add(data: Uint8Array): { offset: number; length: number } {
    const pad = (4 - (this.size % 4)) % 4;
    if (pad) { this.chunks.push(new Uint8Array(pad)); this.size += pad; }
    const offset = this.size;
    this.chunks.push(data);
    this.size += data.length;
    return { offset, length: data.length };
  }
  finish(): Uint8Array {
    const pad = (4 - (this.size % 4)) % 4;
    if (pad) this.chunks.push(new Uint8Array(pad));
    return concat(this.chunks);
  }
}

const asBytes = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

export function buildGltf(model: TreeModel, opts: GltfOptions): GltfResult {
  const bin = new BinBuilder();
  const bufferViews: Record<string, unknown>[] = [];
  const accessors: Record<string, unknown>[] = [];
  const asset = model.assetName;

  const addView = (data: Uint8Array, target?: number) => {
    const { offset, length } = bin.add(data);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: length, ...(target ? { target } : {}) });
    return bufferViews.length - 1;
  };
  const addAccessor = (view: number, componentType: number, count: number, type: string, extra: Record<string, unknown> = {}, byteOffset = 0) => {
    accessors.push({ bufferView: view, ...(byteOffset ? { byteOffset } : {}), componentType, count, type, ...extra });
    return accessors.length - 1;
  };

  // ── nodes: bone i == node i ──
  const bones = model.bones;
  const nodes: Record<string, unknown>[] = bones.map((b) => ({
    name: b.name,
    translation: b.localPos.map((v) => +v.toFixed(7)),
    rotation: normQuat(b.localQuat),
    extras: { kind: b.kind, level: b.level, branch: b.branch, length: +b.length.toFixed(5), radius: +b.radius.toFixed(5) },
  }));
  bones.forEach((b, i) => {
    if (b.parent >= 0) {
      const p = nodes[b.parent] as { children?: number[] };
      (p.children ??= []).push(i);
    }
  });
  const armatureNode = nodes.length;
  nodes.push({ name: `${asset}_Armature`, children: [0] });

  // inverse bind matrices
  const ibm = new Float32Array(bones.length * 16);
  bones.forEach((b, i) => ibm.set(b.inverseBind, i * 16));
  const ibmAcc = addAccessor(addView(asBytes(ibm)), F32, bones.length, 'MAT4');

  const skins = [{ name: `${asset}_Skeleton`, joints: bones.map((_, i) => i), skeleton: 0, inverseBindMatrices: ibmAcc }];

  // ── images / textures / materials ──
  const images: Record<string, unknown>[] = [];
  const textures: Record<string, unknown>[] = [];
  const samplers = [
    { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 },
    { magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 },
  ];
  const files: { path: string; data: Uint8Array }[] = [];
  const imageIndex = new Map<string, number>();
  const textureIndex = new Map<string, number>();
  const addTexture = (file: string, png: Uint8Array, sampler: number) => {
    const key = `${file}|${sampler}`;
    if (textureIndex.has(key)) return textureIndex.get(key)!;
    let img = imageIndex.get(file);
    if (img === undefined) {
      if (opts.mode === 'glb') images.push({ name: file.replace(/^textures\//, '').replace(/\.png$/, ''), mimeType: 'image/png', bufferView: addView(png) });
      else {
        images.push({ name: file.replace(/^textures\//, '').replace(/\.png$/, ''), uri: file });
        files.push({ path: file, data: png });
      }
      img = images.length - 1;
      imageIndex.set(file, img);
    }
    textures.push({ sampler, source: img });
    textureIndex.set(key, textures.length - 1);
    return textures.length - 1;
  };

  const materials: Record<string, unknown>[] = [];
  const matIndex = new Map<string, number>();
  const makeMaterial = (m: MaterialAssets | null, kind: 'bark' | 'leaf') => {
    const leaf = kind === 'leaf';
    const name = m ? m.name : `M_${asset}_${leaf ? 'Leaf' : 'Bark'}`;
    if (!m) {
      materials.push({ name, pbrMetallicRoughness: { baseColorFactor: leaf ? [0.2, 0.5, 0.15, 1] : [0.35, 0.26, 0.2, 1], metallicFactor: 0, roughnessFactor: 0.9 }, ...(leaf ? { alphaMode: 'MASK', alphaCutoff: 0.5, doubleSided: true } : {}) });
    } else {
      const sampler = leaf ? 1 : 0;
      const base = addTexture(m.albedo.file, m.albedo.png, sampler);
      const nrm = addTexture(m.normalGL.file, m.normalGL.png, sampler);
      const orm = addTexture(m.orm.file, m.orm.png, sampler);
      materials.push({
        name,
        pbrMetallicRoughness: {
          baseColorTexture: { index: base },
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: 0,
          roughnessFactor: 1,
          metallicRoughnessTexture: { index: orm },
        },
        normalTexture: { index: nrm, scale: 1 },
        occlusionTexture: { index: orm, strength: 1 },
        ...(leaf ? { alphaMode: 'MASK', alphaCutoff: 0.5, doubleSided: true } : { doubleSided: false }),
      });
    }
    matIndex.set(kind, materials.length - 1);
  };
  const hasLeaf = model.meshes.some((x) => x.material === 'leaf');
  makeMaterial(opts.assets ? opts.assets.bark : null, 'bark');
  if (hasLeaf) makeMaterial(opts.assets ? opts.assets.leaf : null, 'leaf');

  // ── meshes ──
  const meshes: Record<string, unknown>[] = [];
  const meshNodes: number[] = [];
  const addMesh = (m: MeshData) => {
    const nv = m.positions.length / 3;
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < m.positions.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = m.positions[i + k];
        if (v < mn[k]) mn[k] = v;
        if (v > mx[k]) mx[k] = v;
      }
    }
    mn = mn.map(Math.fround); mx = mx.map(Math.fround);
    const attrs: Record<string, number> = {};
    attrs.POSITION = addAccessor(addView(asBytes(m.positions), ARRAY_BUFFER), F32, nv, 'VEC3', { min: mn, max: mx });
    attrs.NORMAL = addAccessor(addView(asBytes(m.normals), ARRAY_BUFFER), F32, nv, 'VEC3');
    attrs.TANGENT = addAccessor(addView(asBytes(m.tangents), ARRAY_BUFFER), F32, nv, 'VEC4');
    const uv = new Float32Array(m.uvs.length);
    for (let i = 0; i < uv.length; i += 2) { uv[i] = m.uvs[i]; uv[i + 1] = 1 - m.uvs[i + 1]; }
    attrs.TEXCOORD_0 = addAccessor(addView(asBytes(uv), ARRAY_BUFFER), F32, nv, 'VEC2');
    if (m.colors) attrs.COLOR_0 = addAccessor(addView(asBytes(m.colors), ARRAY_BUFFER), F32, nv, 'VEC3');
    attrs.JOINTS_0 = addAccessor(addView(asBytes(m.skinIndices), ARRAY_BUFFER), U16, nv, 'VEC4');
    attrs.WEIGHTS_0 = addAccessor(addView(asBytes(m.skinWeights), ARRAY_BUFFER), F32, nv, 'VEC4');
    let idxAcc: number;
    if (nv <= 65535) {
      const i16 = new Uint16Array(m.indices.length);
      for (let i = 0; i < i16.length; i++) i16[i] = m.indices[i];
      idxAcc = addAccessor(addView(asBytes(i16), ELEMENT_ARRAY_BUFFER), U16, i16.length, 'SCALAR');
    } else {
      idxAcc = addAccessor(addView(asBytes(m.indices), ELEMENT_ARRAY_BUFFER), U32, m.indices.length, 'SCALAR');
    }
    meshes.push({
      name: m.name,
      primitives: [{ attributes: attrs, indices: idxAcc, material: matIndex.get(m.material) ?? 0, mode: 4 }],
      extras: { branchGroups: m.groups.length },
    });
    nodes.push({ name: m.name, mesh: meshes.length - 1, skin: 0 });
    meshNodes.push(nodes.length - 1);
  };
  for (const m of model.meshes) addMesh(m);

  // ── animation ──
  const animations: Record<string, unknown>[] = [];
  const clip = opts.animation;
  if (clip) {
    const times = new Float32Array(clip.times);
    const timeAcc = addAccessor(addView(asBytes(times)), F32, times.length, 'SCALAR', { min: [times[0]], max: [times[times.length - 1]] });
    const samplersA: Record<string, unknown>[] = [];
    const channels: Record<string, unknown>[] = [];
    const nF = clip.frames;
    const nb = bones.length;
    // pack all bone tracks into one buffer view (accessors use byteOffset)
    const moving: number[] = [];
    for (let bi = 0; bi < nb; bi++) {
      let mv = false;
      for (let f = 0; f < nF && !mv; f++) {
        const d = clip.delta[f];
        if (Math.abs(d[bi * 4]) + Math.abs(d[bi * 4 + 1]) + Math.abs(d[bi * 4 + 2]) > 1e-7) mv = true;
      }
      if (mv) moving.push(bi);
    }
    const out = new Float32Array(moving.length * nF * 4);
    moving.forEach((bi, k) => {
      for (let f = 0; f < nF; f++) {
        const q = clip.local[f];
        const x = q[bi * 4], y = q[bi * 4 + 1], z = q[bi * 4 + 2], w = q[bi * 4 + 3];
        const l = Math.hypot(x, y, z, w) || 1;
        const o = (k * nF + f) * 4;
        out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l; out[o + 3] = w / l;
      }
    });
    const view = addView(asBytes(out));
    moving.forEach((bi, k) => {
      const acc = addAccessor(view, F32, nF, 'VEC4', {}, k * nF * 16);
      samplersA.push({ input: timeAcc, output: acc, interpolation: 'LINEAR' });
      channels.push({ sampler: samplersA.length - 1, target: { node: bi, path: 'rotation' } });
    });
    animations.push({ name: clip.name, samplers: samplersA, channels });
  }

  const sceneNodes = [armatureNode, ...meshNodes];
  const json: Record<string, unknown> = {
    asset: { version: '2.0', generator: 'Sylva Procedural Tree Forge', extras: { stats: model.stats, seed: model.params.seed } },
    scene: 0,
    scenes: [{ name: asset, nodes: sceneNodes }],
    nodes,
    skins,
    meshes,
    materials,
    accessors,
    bufferViews,
    ...(images.length ? { images, textures, samplers } : {}),
    ...(animations.length ? { animations } : {}),
  };

  const binData = bin.finish();
  const binName = `${asset}.bin`;
  json.buffers = [opts.mode === 'glb' ? { byteLength: binData.length } : { byteLength: binData.length, uri: binName }];

  if (opts.mode === 'glb') {
    let js = utf8(JSON.stringify(json));
    const jpad = (4 - (js.length % 4)) % 4;
    if (jpad) { const t = new Uint8Array(js.length + jpad); t.set(js); t.fill(0x20, js.length); js = t; }
    const total = 12 + 8 + js.length + 8 + binData.length;
    const out = new Uint8Array(total);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, total, true);
    dv.setUint32(12, js.length, true);
    dv.setUint32(16, 0x4e4f534a, true);
    out.set(js, 20);
    const o = 20 + js.length;
    dv.setUint32(o, binData.length, true);
    dv.setUint32(o + 4, 0x004e4942, true);
    out.set(binData, o + 8);
    return { main: out, files: [], binName };
  }
  return { main: utf8(JSON.stringify(json, null, 1)), bin: binData, files, binName };
}

function normQuat(q: [number, number, number, number]): number[] {
  const l = Math.hypot(...q) || 1;
  return q.map((v) => +(v / l).toFixed(8));
}
