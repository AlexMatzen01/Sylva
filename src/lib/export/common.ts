// Shared export plumbing: encoded texture assets + material descriptions.
import { encodePNG } from './bytes';
import { flipNormalGreen, channelImage, type BarkTextures, type Image2D, type LeafTextures } from '../textures';
import type { TreeModel } from '../treeGen';

export type NormalConvention = 'opengl' | 'directx';

export interface TexFile {
  key: string;
  label: string;
  file: string; // relative path inside packages, e.g. textures/Tree_Bark_BaseColor.png
  img: Image2D;
  png: Uint8Array;
}

export interface MaterialAssets {
  name: string;
  kind: 'bark' | 'leaf';
  albedo: TexFile;
  /** normal map in the user-selected convention (FBX / OBJ / loose pack) */
  normal: TexFile;
  /** OpenGL convention normal map (glTF + USD require it) */
  normalGL: TexFile;
  /** R = ambient occlusion, G = roughness, B = metallic */
  orm: TexFile;
  height: TexFile;
  extras: TexFile[];
}

export interface ExportAssets {
  bark: MaterialAssets;
  leaf: MaterialAssets | null;
  all: TexFile[];
}

const tex = (asset: string, part: string, label: string, key: string, img: Image2D): TexFile => ({
  key, label, file: `textures/${asset}_${part}.png`, img, png: encodePNG(img),
});

export function prepareAssets(model: TreeModel, bark: BarkTextures, leaf: LeafTextures | null, convention: NormalConvention): ExportAssets {
  const a = model.assetName;
  const mk = (kind: 'bark' | 'leaf', prefix: string, albedo: Image2D, normal: Image2D, orm: Image2D, height: Image2D, extras: [string, string, string, Image2D][]): MaterialAssets => {
    const nGL = tex(a, `${prefix}_Normal`, 'Normal', `${kind}.normal`, normal);
    const nDX = convention === 'directx' ? tex(a, `${prefix}_Normal_DX`, 'Normal (DirectX)', `${kind}.normalDX`, flipNormalGreen(normal)) : nGL;
    return {
      name: `M_${a}_${kind === 'bark' ? 'Bark' : 'Leaf'}`,
      kind,
      albedo: tex(a, `${prefix}_BaseColor`, 'Base colour', `${kind}.albedo`, albedo),
      normal: nDX,
      normalGL: nGL,
      orm: tex(a, `${prefix}_ORM`, 'ORM', `${kind}.orm`, orm),
      height: tex(a, `${prefix}_Height`, 'Height / depth', `${kind}.height`, height),
      extras: extras.map(([part, label, key, img]) => tex(a, `${prefix}_${part}`, label, `${kind}.${key}`, img)),
    };
  };
  const barkMat = mk('bark', 'Bark', bark.albedo, bark.normal, bark.orm, bark.height, [
    ['AO', 'Ambient occlusion', 'ao', bark.ao],
    ['Roughness', 'Roughness', 'rough', bark.roughness],
  ]);
  const leafMat = leaf
    ? mk('leaf', 'Leaf', leaf.albedo, leaf.normal, leaf.orm, leaf.height, [
        ['Opacity', 'Opacity mask', 'opacity', leaf.opacity],
        ['Roughness', 'Roughness', 'rough', channelImage(leaf.orm, 1)],
        ['AO', 'Ambient occlusion', 'ao', channelImage(leaf.orm, 0)],
      ])
    : null;
  const all: TexFile[] = [];
  const seen = new Set<string>();
  for (const m of [barkMat, leafMat]) {
    if (!m) continue;
    for (const t of [m.albedo, m.normal, m.normalGL, m.orm, m.height, ...m.extras]) {
      if (!seen.has(t.file)) { seen.add(t.file); all.push(t); }
    }
  }
  return { bark: barkMat, leaf: leafMat, all };
}

export const baseName = (model: TreeModel) => model.assetName;
