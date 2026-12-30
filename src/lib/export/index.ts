// Export orchestration: bakes animation, encodes textures once, packages every format.
import { prepareAssets, type ExportAssets, type NormalConvention } from './common';
import { buildFBX } from './fbx';
import { buildGltf } from './gltf';
import { buildMTL, buildOBJ, skeletonJSON } from './obj';
import { buildUSD } from './usd';
import { utf8, zip, type ZipEntry } from './bytes';
import type { BarkTextures, LeafTextures } from '../textures';
import type { TreeModel } from '../treeGen';
import { bakeWindClip, type BakedClip, type WindParams } from '../wind';

export type ExportFormat = 'glb' | 'gltf' | 'fbx' | 'usd' | 'usdz' | 'obj' | 'textures' | 'all';

export interface ExportSettings {
  includeTextures: boolean;
  includeAnimation: boolean;
  fps: number;
  normalConvention: NormalConvention;
  embedFbxTextures: boolean;
}

export const DEFAULT_EXPORT: ExportSettings = {
  includeTextures: true,
  includeAnimation: true,
  fps: 24,
  normalConvention: 'opengl',
  embedFbxTextures: true,
};

export interface ExportFile {
  name: string;
  data: Uint8Array | string;
  mime: string;
}

export interface ExportContext {
  model: TreeModel;
  bark: BarkTextures;
  leaf: LeafTextures | null;
  wind: WindParams;
  settings: ExportSettings;
}

const readme = (model: TreeModel, clip: BakedClip | null, fmt: string) => `${model.assetName} — exported by Sylva Procedural Tree Forge (${fmt})
================================================================

Units: metres · Up axis: +Y · Handedness: right-handed
Bones: ${model.stats.bones} · Branches: ${model.stats.branches} · Leaves: ${model.stats.leaves}
Triangles: ${model.stats.triangles} · Vertices: ${model.stats.vertices}
${clip ? `Animation: "${clip.name}" — ${clip.duration}s seamless loop @ ${clip.fps}fps (${clip.frames} keys, last key == first key)` : 'Animation: none'}

SKELETON NAMING
  ${model.assetName}_Root                 skeleton root (ground pivot)
  Trunk_S<nn>                    trunk chain, root → crown
  Limb_L1_B<nnn>_S<nn>           level-1 branches (Frond / Stem / Cane for palms, ferns, shrubs)
  Branch_L2_B<nnn>_S<nn>         level-2 branches
  Twig_L3_B<nnn>_S<nn>           level-3 twigs
  Sprig_L4_B<nnn>_S<nn>          level-4 sprigs
  Rootlet_B<nnn>_S<nn>           surface roots
  Leaf_L<l>_B<nnn>_N<nnn>        one bone per leaf card
  LeafCluster_L<l>_B<nnn>_S<nn>  one bone per leaf cluster (cluster rig mode)
  B = branch index within its level, S = segment (bone) index along the branch, N = leaf index on the branch.
  Every bone's local +Y axis points along its branch; bone hierarchy mirrors the branching structure.

MATERIAL CHANNELS
  BaseColor (RGBA; leaf alpha = cutout) · Normal (tangent space) · ORM (R = AO, G = roughness, B = metallic)
  Height (depth/displacement) · AO · Roughness · Opacity (leaf)
  glTF / USD always use OpenGL (+Y) normals. FBX / OBJ / loose textures follow the exporter setting.
`;

const mime = { bin: 'application/octet-stream', zip: 'application/zip', json: 'application/json', txt: 'text/plain' };

export function buildExport(format: ExportFormat, ctx: ExportContext): ExportFile[] {
  const { model, settings } = ctx;
  const asset = model.assetName;
  const clip = settings.includeAnimation ? bakeWindClip(model, ctx.wind, settings.fps) : null;
  const assets: ExportAssets | null = settings.includeTextures ? prepareAssets(model, ctx.bark, ctx.leaf, settings.normalConvention) : null;
  const texEntries = (prefix = ''): ZipEntry[] =>
    assets ? assets.all.map((t) => ({ name: prefix + t.file, data: t.png, store: true })) : [];

  const doGlb = (): ExportFile => ({ name: `${asset}.glb`, data: buildGltf(model, { assets, animation: clip, mode: 'glb' }).main, mime: 'model/gltf-binary' });
  const doGltf = (prefix = ''): ZipEntry[] => {
    const r = buildGltf(model, { assets, animation: clip, mode: 'gltf' });
    return [
      { name: `${prefix}${asset}.gltf`, data: r.main },
      { name: `${prefix}${r.binName}`, data: r.bin!, store: true },
      ...r.files.map((f) => ({ name: prefix + f.path, data: f.data, store: true })),
      { name: `${prefix}README.txt`, data: utf8(readme(model, clip, 'glTF 2.0')) },
    ];
  };
  const fbxFiles = (prefix = ''): { entries: ZipEntry[]; fbx: Uint8Array } => {
    const embed = settings.embedFbxTextures && !!assets;
    const fbx = buildFBX(model, { assets, animation: clip, embedTextures: embed });
    const entries: ZipEntry[] = [{ name: `${prefix}${asset}.fbx`, data: fbx }];
    if (assets && !embed) entries.push(...texEntries(prefix));
    entries.push({ name: `${prefix}README.txt`, data: utf8(readme(model, clip, 'FBX 7.4 binary')) });
    return { entries, fbx };
  };
  const usdText = () => buildUSD(model, { assets, animation: clip });
  const usdEntries = (prefix = ''): ZipEntry[] => [
    { name: `${prefix}${asset}.usd`, data: utf8(usdText()) },
    ...texEntries(prefix),
    { name: `${prefix}README.txt`, data: utf8(readme(model, clip, 'USD / UsdSkel')) },
  ];
  const objEntries = (prefix = ''): ZipEntry[] => [
    { name: `${prefix}${asset}.obj`, data: utf8(buildOBJ(model, `${asset}.mtl`)) },
    { name: `${prefix}${asset}.mtl`, data: utf8(buildMTL(model, assets)) },
    ...texEntries(prefix),
    { name: `${prefix}${asset}_skeleton.json`, data: utf8(skeletonJSON(model)) },
    { name: `${prefix}README.txt`, data: utf8(readme(model, null, 'OBJ + skeleton sidecar')) },
  ];

  switch (format) {
    case 'glb':
      return [doGlb()];
    case 'gltf':
      return [{ name: `${asset}_gltf.zip`, data: zip(doGltf()), mime: mime.zip }];
    case 'fbx': {
      const { entries, fbx } = fbxFiles();
      if (entries.length === 2 && entries[0].name === `${asset}.fbx`) return [{ name: `${asset}.fbx`, data: fbx, mime: mime.bin }];
      return [{ name: `${asset}_fbx.zip`, data: zip(entries), mime: mime.zip }];
    }
    case 'usd':
      return [{ name: `${asset}_usd.zip`, data: zip(usdEntries()), mime: mime.zip }];
    case 'usdz': {
      const entries: ZipEntry[] = [
        { name: `${asset}.usda`, data: utf8(usdText()), store: true },
        ...(assets ? assets.all.filter((t) => t.file === assets.bark.albedo.file || t === assets.bark.normalGL || t === assets.bark.orm || (assets.leaf && (t === assets.leaf.albedo || t === assets.leaf.normalGL || t === assets.leaf.orm))).map((t) => ({ name: t.file, data: t.png, store: true })) : []),
      ];
      return [{ name: `${asset}.usdz`, data: zip(entries, { align: 64 }), mime: 'model/vnd.usdz+zip' }];
    }
    case 'obj':
      return [{ name: `${asset}_obj.zip`, data: zip(objEntries()), mime: mime.zip }];
    case 'textures':
      return [{ name: `${asset}_textures.zip`, data: zip([...texEntries(), { name: 'README.txt', data: utf8(readme(model, null, 'textures')) }]), mime: mime.zip }];
    case 'all': {
      const entries: ZipEntry[] = [
        { name: `GLB/${asset}.glb`, data: doGlb().data as Uint8Array, store: true },
        ...doGltf('glTF/'),
        ...fbxFiles('FBX/').entries,
        ...usdEntries('USD/'),
        ...objEntries('OBJ/'),
        ...texEntries('Textures/').map((e) => ({ ...e, name: e.name.replace('Textures/textures/', 'Textures/') })),
        { name: 'README.txt', data: utf8(readme(model, clip, 'all formats')) },
      ];
      return [{ name: `${asset}_all_formats.zip`, data: zip(entries), mime: mime.zip }];
    }
  }
}
