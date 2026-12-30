// Binary FBX 7.4 writer: skinned meshes, labelled LimbNode skeleton, bind poses, materials,
// embedded textures and a baked wind animation stack. Layout follows Blender's FBX exporter.
import { Euler, Quaternion } from 'three';
import { zlibSync } from 'fflate';
import { ByteWriter, utf8 } from './bytes';
import type { ExportAssets, MaterialAssets, TexFile } from './common';
import type { MeshData, TreeModel } from '../treeGen';
import type { BakedClip } from '../wind';

type Prop =
  | { t: 'I'; v: number }
  | { t: 'L'; v: number }
  | { t: 'D'; v: number }
  | { t: 'S'; v: string }
  | { t: 'C'; v: number }
  | { t: 'R'; v: Uint8Array }
  | { t: 'i'; v: Int32Array }
  | { t: 'l'; v: BigInt64Array }
  | { t: 'f'; v: Float32Array }
  | { t: 'd'; v: Float64Array };

interface FNode {
  name: string;
  props: Prop[];
  children: FNode[];
}

const KTIME = 46186158000;
const I = (v: number): Prop => ({ t: 'I', v });
const Lg = (v: number): Prop => ({ t: 'L', v });
const D = (v: number): Prop => ({ t: 'D', v });
const S = (v: string): Prop => ({ t: 'S', v });
const Cc = (v: number): Prop => ({ t: 'C', v });
const arrD = (v: ArrayLike<number>): Prop => ({ t: 'd', v: Float64Array.from(v as ArrayLike<number>) });
const arrI = (v: ArrayLike<number>): Prop => ({ t: 'i', v: Int32Array.from(v as ArrayLike<number>) });
const arrF = (v: ArrayLike<number>): Prop => ({ t: 'f', v: Float32Array.from(v as ArrayLike<number>) });

const n = (name: string, props: Prop[] = [], children: FNode[] = []): FNode => ({ name, props, children });
const one = (name: string, p: Prop) => n(name, [p]);
const cls = (name: string, c: string) => S(`${name}\u0000\u0001${c}`);

const P = (name: string, type: string, label: string, flags: string, ...values: Prop[]) => n('P', [S(name), S(type), S(label), S(flags), ...values]);
const pNum = (name: string, v: number) => P(name, 'Number', '', 'A', D(v));
const pDouble = (name: string, v: number) => P(name, 'double', 'Number', '', D(v));
const pInt = (name: string, v: number) => P(name, 'int', 'Integer', '', I(v));
const pBool = (name: string, v: number) => P(name, 'bool', '', '', I(v));
const pEnum = (name: string, v: number) => P(name, 'enum', '', '', I(v));
const pColor = (name: string, r: number, g: number, b: number) => P(name, 'Color', '', 'A', D(r), D(g), D(b));
const pVec = (name: string, type: string, x: number, y: number, z: number, flags = 'A') => P(name, type, '', flags, D(x), D(y), D(z));
const pStr = (name: string, v: string) => P(name, 'KString', '', '', S(v));
const pTime = (name: string, v: number) => P(name, 'KTime', 'Time', '', Lg(v));

function writeProp(w: ByteWriter, p: Prop) {
  switch (p.t) {
    case 'I': w.u8(73); w.i32(p.v); return;
    case 'L': w.u8(76); w.i64(p.v); return;
    case 'D': w.u8(68); w.f64(p.v); return;
    case 'C': w.u8(67); w.u8(p.v ? 1 : 0); return;
    case 'S': { const b = utf8(p.v); w.u8(83); w.u32(b.length); w.bytes(b); return; }
    case 'R': w.u8(82); w.u32(p.v.length); w.bytes(p.v); return;
    default: {
      const arr = p.v as Int32Array | BigInt64Array | Float32Array | Float64Array;
      const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      w.u8(p.t.charCodeAt(0));
      w.u32(arr.length);
      if (bytes.length <= 128) {
        w.u32(0);
        w.u32(bytes.length);
        w.bytes(bytes);
      } else {
        const z = zlibSync(bytes, { level: 1 });
        w.u32(1);
        w.u32(z.length);
        w.bytes(z);
      }
    }
  }
}

function writeNode(w: ByteWriter, node: FNode) {
  const start = w.pos;
  w.u32(0); // end offset (patched)
  w.u32(node.props.length);
  w.u32(0); // property list length (patched)
  const nm = utf8(node.name);
  w.u8(nm.length);
  w.bytes(nm);
  const ps = w.pos;
  for (const p of node.props) writeProp(w, p);
  const plen = w.pos - ps;
  for (const c of node.children) writeNode(w, c);
  if (node.children.length || node.props.length === 0 || node.name === 'AnimationStack' || node.name === 'AnimationLayer') w.zeros(13);
  w.setU32(start, w.pos);
  w.setU32(start + 8, plen);
}

const FILE_ID = new Uint8Array([0x28, 0xb3, 0x2a, 0xeb, 0xb6, 0x24, 0xcc, 0xc2, 0xbf, 0xc8, 0xb0, 0x2a, 0xa9, 0x2b, 0xfc, 0xf1]);
const FOOT_ID = new Uint8Array([0xfa, 0xbc, 0xab, 0x09, 0xd0, 0xc8, 0xd4, 0x66, 0xb1, 0x76, 0xfb, 0x83, 0x1c, 0xf7, 0x26, 0x7e]);
const FOOT_MAGIC = new Uint8Array([0xf8, 0x5a, 0x8c, 0x6a, 0xde, 0xf5, 0xd9, 0x7e, 0xec, 0xe9, 0x0c, 0xe3, 0x75, 0x8f, 0x29, 0x0b]);

function serialize(roots: FNode[], version: number): Uint8Array {
  const w = new ByteWriter(1 << 20);
  w.bytes(utf8('Kaydara FBX Binary  '));
  w.u8(0); w.u8(0x1a); w.u8(0);
  w.u32(version);
  for (const r of roots) writeNode(w, r);
  w.zeros(13);
  w.bytes(FOOT_ID);
  w.zeros(4);
  let pad = ((w.pos + 15) & ~15) - w.pos;
  if (pad === 0) pad = 16;
  w.zeros(pad);
  w.u32(version);
  w.zeros(120);
  w.bytes(FOOT_MAGIC);
  return w.result();
}

const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const eul = new Euler();
const quat = new Quaternion();
const RAD = 180 / Math.PI;
/** FBX "XYZ" rotation order == R = Rz·Ry·Rx == three.js order 'ZYX'. */
function eulerDeg(x: number, y: number, z: number, w: number): [number, number, number] {
  quat.set(x, y, z, w).normalize();
  eul.setFromQuaternion(quat, 'ZYX');
  return [eul.x * RAD, eul.y * RAD, eul.z * RAD];
}

export interface FbxOptions {
  assets: ExportAssets | null;
  animation: BakedClip | null;
  embedTextures: boolean;
}

export function buildFBX(model: TreeModel, opts: FbxOptions): Uint8Array {
  let nextId = 1_000_000;
  const newId = () => nextId++;
  const objects: FNode[] = [];
  const conns: FNode[] = [];
  const counts: Record<string, number> = {};
  const count = (k: string) => { counts[k] = (counts[k] ?? 0) + 1; };
  const connOO = (child: number, parent: number) => conns.push(n('C', [S('OO'), Lg(child), Lg(parent)]));
  const connOP = (child: number, parent: number, prop: string) => conns.push(n('C', [S('OP'), Lg(child), Lg(parent), S(prop)]));
  const asset = model.assetName;

  // ── skeleton ──
  const bones = model.bones;
  const armatureId = newId();
  const armAttr = newId();
  objects.push(n('NodeAttribute', [Lg(armAttr), cls(`${asset}_Armature`, 'NodeAttribute'), S('Null')], [one('TypeFlags', S('Null'))]));
  count('NodeAttribute');
  objects.push(n('Model', [Lg(armatureId), cls(`${asset}_Armature`, 'Model'), S('Null')], [
    one('Version', I(232)),
    n('Properties70', [], [pInt('DefaultAttributeIndex', 0), pEnum('InheritType', 1), pVec('Lcl Translation', 'Lcl Translation', 0, 0, 0), pVec('Lcl Rotation', 'Lcl Rotation', 0, 0, 0), pVec('Lcl Scaling', 'Lcl Scaling', 1, 1, 1)]),
    one('MultiLayer', I(0)), one('MultiTake', I(0)), one('Shading', Cc(1)), one('Culling', S('CullingOff')),
  ]));
  count('Model');
  connOO(armAttr, armatureId);
  connOO(armatureId, 0);

  const boneIds: number[] = [];
  bones.forEach((b) => {
    const id = newId();
    const attr = newId();
    boneIds.push(id);
    const pre = eulerDeg(...b.localQuat);
    objects.push(n('NodeAttribute', [Lg(attr), cls(b.name, 'NodeAttribute'), S('LimbNode')], [
      n('Properties70', [], [pDouble('Size', Math.max(0.01, Math.min(0.2, b.length * 0.25)))]),
      one('TypeFlags', S('Skeleton')),
    ]));
    objects.push(n('Model', [Lg(id), cls(b.name, 'Model'), S('LimbNode')], [
      one('Version', I(232)),
      n('Properties70', [], [
        pBool('RotationActive', 1),
        pEnum('InheritType', 1),
        pInt('DefaultAttributeIndex', 0),
        pVec('PreRotation', 'Vector3D', pre[0], pre[1], pre[2], ''),
        pVec('Lcl Translation', 'Lcl Translation', b.localPos[0], b.localPos[1], b.localPos[2]),
        pVec('Lcl Rotation', 'Lcl Rotation', 0, 0, 0),
        pVec('Lcl Scaling', 'Lcl Scaling', 1, 1, 1),
      ]),
      one('MultiLayer', I(0)), one('MultiTake', I(0)), one('Shading', Cc(1)), one('Culling', S('CullingOff')),
    ]));
    count('NodeAttribute');
    count('Model');
    connOO(attr, id);
  });
  bones.forEach((b, i) => connOO(boneIds[i], b.parent >= 0 ? boneIds[b.parent] : armatureId));

  // ── materials & textures ──
  const matIds = new Map<string, number>();
  const addMaterial = (m: MaterialAssets) => {
    const mid = newId();
    matIds.set(m.kind, mid);
    objects.push(n('Material', [Lg(mid), cls(m.name, 'Material'), S('')], [
      one('Version', I(102)),
      one('ShadingModel', S('phong')),
      one('MultiLayer', I(0)),
      n('Properties70', [], [
        pColor('EmissiveColor', 0, 0, 0), pNum('EmissiveFactor', 0), pColor('AmbientColor', 0.2, 0.2, 0.2),
        pColor('DiffuseColor', 1, 1, 1), pNum('DiffuseFactor', 1), pNum('TransparencyFactor', 0), pNum('Opacity', 1),
        pColor('SpecularColor', 0.1, 0.1, 0.1), pNum('SpecularFactor', 0.2),
        pNum('Shininess', 8), pNum('ShininessExponent', 8), pColor('ReflectionColor', 0, 0, 0), pNum('ReflectionFactor', 0),
      ]),
    ]));
    count('Material');
    const addTex = (t: TexFile, prop: string, alphaSource: string) => {
      const tid = newId();
      const vid = newId();
      const tname = `${asset}_${t.label.replace(/[^A-Za-z0-9]/g, '')}_${m.kind}`;
      objects.push(n('Texture', [Lg(tid), cls(tname, 'Texture'), S('')], [
        one('Type', S('TextureVideoClip')),
        one('Version', I(202)),
        one('TextureName', S(`Texture::${tname}`)),
        n('Properties70', [], [
          P('UVSet', 'KString', '', '', S('UVMap')), pBool('UseMaterial', 1),
          pEnum('WrapModeU', 0), pEnum('WrapModeV', 0), pEnum('CurrentMappingType', 0),
        ]),
        one('Media', S(`Video::${tname}`)),
        one('FileName', S(t.file)),
        one('RelativeFilename', S(t.file)),
        n('ModelUVTranslation', [D(0), D(0)]),
        n('ModelUVScaling', [D(1), D(1)]),
        one('Texture_Alpha_Source', S(alphaSource)),
        n('Cropping', [I(0), I(0), I(0), I(0)]),
      ]));
      const vchildren: FNode[] = [
        one('Type', S('Clip')),
        n('Properties70', [], [P('Path', 'KString', 'XRefUrl', '', S(t.file))]),
        one('UseMipMap', I(0)),
        one('Filename', S(t.file)),
        one('RelativeFilename', S(t.file)),
      ];
      if (opts.embedTextures) vchildren.push(one('Content', { t: 'R', v: t.png }));
      objects.push(n('Video', [Lg(vid), cls(tname, 'Video'), S('Clip')], vchildren));
      count('Texture');
      count('Video');
      connOO(vid, tid);
      connOP(tid, mid, prop);
    };
    addTex(m.albedo, 'DiffuseColor', m.kind === 'leaf' ? 'Alpha_Black' : 'None');
    addTex(m.normal, 'NormalMap', 'None');
  };
  if (opts.assets) {
    addMaterial(opts.assets.bark);
    if (opts.assets.leaf) addMaterial(opts.assets.leaf);
  } else {
    for (const kind of ['bark', 'leaf'] as const) {
      if (kind === 'leaf' && !model.meshes.some((m) => m.material === 'leaf')) continue;
      const mid = newId();
      matIds.set(kind, mid);
      objects.push(n('Material', [Lg(mid), cls(`M_${asset}_${kind === 'bark' ? 'Bark' : 'Leaf'}`, 'Material'), S('')], [
        one('Version', I(102)), one('ShadingModel', S('phong')), one('MultiLayer', I(0)),
        n('Properties70', [], [pColor('DiffuseColor', kind === 'bark' ? 0.35 : 0.2, kind === 'bark' ? 0.26 : 0.5, kind === 'bark' ? 0.2 : 0.15), pNum('Opacity', 1)]),
      ]));
      count('Material');
    }
  }

  // ── meshes + skins ──
  const poseNodesBase = bones.map((b, i) => ({ id: boneIds[i], matrix: b.world }));
  const buildMesh = (mesh: MeshData) => {
    const gid = newId();
    const mid = newId();
    const nv = mesh.positions.length / 3;
    const ni = mesh.indices.length;
    const polyIdx = new Int32Array(ni);
    for (let i = 0; i < ni; i += 3) {
      polyIdx[i] = mesh.indices[i];
      polyIdx[i + 1] = mesh.indices[i + 1];
      polyIdx[i + 2] = -mesh.indices[i + 2] - 1;
    }
    const normals = new Float64Array(ni * 3);
    for (let i = 0; i < ni; i++) {
      const v = mesh.indices[i];
      normals[i * 3] = mesh.normals[v * 3];
      normals[i * 3 + 1] = mesh.normals[v * 3 + 1];
      normals[i * 3 + 2] = mesh.normals[v * 3 + 2];
    }
    const uvIdx = new Int32Array(ni);
    for (let i = 0; i < ni; i++) uvIdx[i] = mesh.indices[i];
    objects.push(n('Geometry', [Lg(gid), cls(mesh.name, 'Geometry'), S('Mesh')], [
      one('GeometryVersion', I(124)),
      one('Vertices', arrD(mesh.positions)),
      one('PolygonVertexIndex', { t: 'i', v: polyIdx }),
      n('LayerElementNormal', [I(0)], [
        one('Version', I(101)), one('Name', S('')), one('MappingInformationType', S('ByPolygonVertex')),
        one('ReferenceInformationType', S('Direct')), one('Normals', { t: 'd', v: normals }),
      ]),
      n('LayerElementUV', [I(0)], [
        one('Version', I(101)), one('Name', S('UVMap')), one('MappingInformationType', S('ByPolygonVertex')),
        one('ReferenceInformationType', S('IndexToDirect')), one('UV', arrD(mesh.uvs)), one('UVIndex', { t: 'i', v: uvIdx }),
      ]),
      n('LayerElementMaterial', [I(0)], [
        one('Version', I(101)), one('Name', S('')), one('MappingInformationType', S('AllSame')),
        one('ReferenceInformationType', S('IndexToDirect')), one('Materials', arrI([0])),
      ]),
      n('Layer', [I(0)], [
        one('Version', I(100)),
        n('LayerElement', [], [one('Type', S('LayerElementNormal')), one('TypedIndex', I(0))]),
        n('LayerElement', [], [one('Type', S('LayerElementMaterial')), one('TypedIndex', I(0))]),
        n('LayerElement', [], [one('Type', S('LayerElementUV')), one('TypedIndex', I(0))]),
      ]),
    ]));
    objects.push(n('Model', [Lg(mid), cls(mesh.name, 'Model'), S('Mesh')], [
      one('Version', I(232)),
      n('Properties70', [], [
        pEnum('InheritType', 1), pInt('DefaultAttributeIndex', 0),
        pVec('Lcl Translation', 'Lcl Translation', 0, 0, 0), pVec('Lcl Rotation', 'Lcl Rotation', 0, 0, 0), pVec('Lcl Scaling', 'Lcl Scaling', 1, 1, 1),
      ]),
      one('MultiLayer', I(0)), one('MultiTake', I(0)), one('Shading', Cc(1)), one('Culling', S('CullingOff')),
    ]));
    count('Geometry');
    count('Model');
    connOO(gid, mid);
    connOO(mid, 0);
    const matId = matIds.get(mesh.material);
    if (matId !== undefined) connOO(matId, mid);

    // skin clusters
    const clusterIdx = new Map<number, number[]>();
    const clusterW = new Map<number, number[]>();
    for (let v = 0; v < nv; v++) {
      for (let s = 0; s < 4; s++) {
        const w = mesh.skinWeights[v * 4 + s];
        if (w <= 1e-6) continue;
        const b = mesh.skinIndices[v * 4 + s];
        let ia = clusterIdx.get(b);
        if (!ia) { ia = []; clusterIdx.set(b, ia); clusterW.set(b, []); }
        ia.push(v);
        clusterW.get(b)!.push(w);
      }
    }
    const skinId = newId();
    objects.push(n('Deformer', [Lg(skinId), cls(`${asset}_Skin`, 'Deformer'), S('Skin')], [
      one('Version', I(101)), one('Link_DeformAcuracy', D(50)),
    ]));
    count('Deformer');
    connOO(skinId, gid);
    const usedBones = [...clusterIdx.keys()].sort((a, b) => a - b);
    for (const b of usedBones) {
      const cid = newId();
      const inv = bones[b].inverseBind; // inverse(boneWorld) * meshWorld(identity)
      objects.push(n('Deformer', [Lg(cid), cls(bones[b].name, 'SubDeformer'), S('Cluster')], [
        one('Version', I(100)),
        n('UserData', [S(''), S('')]),
        one('Indexes', arrI(clusterIdx.get(b)!)),
        one('Weights', arrD(clusterW.get(b)!)),
        one('Transform', arrD(inv)),
        one('TransformLink', arrD(bones[b].world)),
        one('TransformAssociateModel', arrD(IDENT)),
      ]));
      count('Deformer');
      connOO(cid, skinId);
      connOO(boneIds[b], cid);
    }
    // bind pose
    const poseId = newId();
    const nodes: FNode[] = [
      n('PoseNode', [], [one('Node', Lg(mid)), one('Matrix', arrD(IDENT))]),
      n('PoseNode', [], [one('Node', Lg(armatureId)), one('Matrix', arrD(IDENT))]),
      ...poseNodesBase.map((pn) => n('PoseNode', [], [one('Node', Lg(pn.id)), one('Matrix', arrD(pn.matrix))])),
    ];
    objects.push(n('Pose', [Lg(poseId), cls(mesh.name, 'Pose'), S('BindPose')], [
      one('Type', S('BindPose')), one('Version', I(100)), one('NbPoseNodes', I(nodes.length)), ...nodes,
    ]));
    count('Pose');
  };
  for (const m of model.meshes) buildMesh(m);

  // ── animation ──
  const clip = opts.animation;
  let stackName = '';
  let stopTime = 0;
  if (clip) {
    stackName = clip.name;
    stopTime = Math.round(clip.duration * KTIME);
    const stackId = newId();
    const layerId = newId();
    objects.push(n('AnimationStack', [Lg(stackId), cls(stackName, 'AnimStack'), S('')], [
      n('Properties70', [], [pTime('LocalStart', 0), pTime('LocalStop', stopTime), pTime('ReferenceStart', 0), pTime('ReferenceStop', stopTime)]),
    ]));
    objects.push(n('AnimationLayer', [Lg(layerId), cls('BaseLayer', 'AnimLayer'), S('')], []));
    count('AnimationStack');
    count('AnimationLayer');
    connOO(layerId, stackId);
    const keyTimes = new BigInt64Array(clip.frames);
    for (let f = 0; f < clip.frames; f++) keyTimes[f] = BigInt(Math.round(clip.times[f] * KTIME));
    const flags = arrI([4 | (1 << 8) | (1 << 13) | (1 << 14)]);
    const attrData = arrF([0, 0, 9.419963346924634e-30, 0]);
    const nF = clip.frames;
    const X = new Float32Array(nF), Y = new Float32Array(nF), Z = new Float32Array(nF);
    for (let bi = 0; bi < bones.length; bi++) {
      let moving = false;
      for (let f = 0; f < nF && !moving; f++) {
        const d = clip.delta[f];
        if (Math.abs(d[bi * 4]) + Math.abs(d[bi * 4 + 1]) + Math.abs(d[bi * 4 + 2]) > 1e-7) moving = true;
      }
      if (!moving) continue;
      for (let f = 0; f < nF; f++) {
        const d = clip.delta[f];
        const e = eulerDeg(d[bi * 4], d[bi * 4 + 1], d[bi * 4 + 2], d[bi * 4 + 3]);
        if (f > 0) {
          for (let k = 0; k < 3; k++) {
            const prev = k === 0 ? X[f - 1] : k === 1 ? Y[f - 1] : Z[f - 1];
            while (e[k] - prev > 180) e[k] -= 360;
            while (e[k] - prev < -180) e[k] += 360;
          }
        }
        X[f] = e[0]; Y[f] = e[1]; Z[f] = e[2];
      }
      const cn = newId();
      objects.push(n('AnimationCurveNode', [Lg(cn), cls('R', 'AnimCurveNode'), S('')], [
        n('Properties70', [], [pNum('d|X', 0), pNum('d|Y', 0), pNum('d|Z', 0)]),
      ]));
      count('AnimationCurveNode');
      connOO(cn, layerId);
      connOP(cn, boneIds[bi], 'Lcl Rotation');
      const chans: [string, Float32Array][] = [['d|X', X], ['d|Y', Y], ['d|Z', Z]];
      for (const [ch, vals] of chans) {
        const cid = newId();
        objects.push(n('AnimationCurve', [Lg(cid), cls('', 'AnimCurve'), S('')], [
          one('Default', D(vals[0])), one('KeyVer', I(4008)),
          one('KeyTime', { t: 'l', v: keyTimes }), one('KeyValueFloat', { t: 'f', v: vals.slice() }),
          one('KeyAttrFlags', flags), one('KeyAttrDataFloat', attrData), one('KeyAttrRefCount', arrI([nF])),
        ]));
        count('AnimationCurve');
        connOP(cid, cn, ch);
      }
    }
  }

  // ── header, settings, definitions ──
  const now = new Date();
  const fps = clip ? clip.fps : 24;
  const timeMode = Math.abs(fps - 24) < 1e-3 ? 11 : Math.abs(fps - 30) < 1e-3 ? 6 : Math.abs(fps - 60) < 1e-3 ? 3 : 14;
  const root: FNode[] = [];
  root.push(n('FBXHeaderExtension', [], [
    one('FBXHeaderVersion', I(1003)), one('FBXVersion', I(7400)), one('EncryptionType', I(0)),
    n('CreationTimeStamp', [], [
      one('Version', I(1000)), one('Year', I(now.getFullYear())), one('Month', I(now.getMonth() + 1)), one('Day', I(now.getDate())),
      one('Hour', I(now.getHours())), one('Minute', I(now.getMinutes())), one('Second', I(now.getSeconds())), one('Millisecond', I(0)),
    ]),
    one('Creator', S('Sylva Procedural Tree Forge')),
    n('SceneInfo', [S('SceneInfo::GlobalInfo'), S('UserData')], [
      one('Type', S('UserData')), one('Version', I(100)),
      n('MetaData', [], [one('Version', I(100)), one('Title', S(asset)), one('Subject', S('Procedural tree with labelled skeleton')), one('Author', S('Sylva')), one('Keywords', S('tree;skeleton;skinned')), one('Revision', S('1')), one('Comment', S(''))]),
      n('Properties70', [], [pStr('DocumentUrl', ''), pStr('SrcDocumentUrl', ''), P('Original', 'Compound', '', ''), P('LastSaved', 'Compound', '', '')]),
    ]),
  ]));
  root.push(one('FileId', { t: 'R', v: FILE_ID }));
  root.push(one('CreationTime', S('1970-01-01 10:00:00:000')));
  root.push(one('Creator', S('Sylva Procedural Tree Forge')));
  root.push(n('GlobalSettings', [], [
    one('Version', I(1000)),
    n('Properties70', [], [
      pInt('UpAxis', 1), pInt('UpAxisSign', 1), pInt('FrontAxis', 2), pInt('FrontAxisSign', 1), pInt('CoordAxis', 0), pInt('CoordAxisSign', 1),
      pInt('OriginalUpAxis', -1), pInt('OriginalUpAxisSign', 1),
      pDouble('UnitScaleFactor', 100), pDouble('OriginalUnitScaleFactor', 100),
      P('AmbientColor', 'ColorRGB', 'Color', '', D(0), D(0), D(0)),
      pStr('DefaultCamera', 'Producer Perspective'),
      pEnum('TimeMode', timeMode), pTime('TimeSpanStart', 0), pTime('TimeSpanStop', stopTime || KTIME), pDouble('CustomFrameRate', fps),
    ]),
  ]));
  root.push(n('Documents', [], [
    one('Count', I(1)),
    n('Document', [Lg(4_000_000), S(asset), S('Scene')], [
      n('Properties70', [], [P('SourceObject', 'object', '', ''), pStr('ActiveAnimStackName', stackName)]),
      one('RootNode', Lg(0)),
    ]),
  ]));
  root.push(n('References'));
  const defs: FNode[] = [one('Version', I(100)), one('Count', I(1 + Object.values(counts).reduce((a, b) => a + b, 0)))];
  defs.push(n('ObjectType', [S('GlobalSettings')], [one('Count', I(1))]));
  for (const [k, c] of Object.entries(counts)) defs.push(n('ObjectType', [S(k)], [one('Count', I(c))]));
  root.push(n('Definitions', [], defs));
  root.push(n('Objects', [], objects));
  root.push(n('Connections', [], conns));
  const takes: FNode[] = [one('Current', S(stackName))];
  if (clip) {
    takes.push(n('Take', [S(stackName)], [
      one('FileName', S(`${stackName}.tak`)),
      n('LocalTime', [Lg(0), Lg(stopTime)]),
      n('ReferenceTime', [Lg(0), Lg(stopTime)]),
    ]));
  }
  root.push(n('Takes', [], takes));
  return serialize(root, 7400);
}
