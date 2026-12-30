// Parameter model, defaults, UI schema and species presets.

export type LevelKey =
  | 'count' | 'whorl' | 'startT' | 'lengthRatio' | 'lengthVar' | 'angle' | 'angleTip' | 'angleVar'
  | 'spread' | 'spreadVar' | 'radiusRatio' | 'segments' | 'curve' | 'curveVar' | 'gnarl' | 'gravity' | 'taper';

export const LEVEL_KEYS: LevelKey[] = [
  'count', 'whorl', 'startT', 'lengthRatio', 'lengthVar', 'angle', 'angleTip', 'angleVar',
  'spread', 'spreadVar', 'radiusRatio', 'segments', 'curve', 'curveVar', 'gnarl', 'gravity', 'taper',
];

export type LevelFields = { [K in `l${1 | 2 | 3 | 4}_${LevelKey}`]: number };

export type LeafShape =
  | 'elliptic' | 'ovate' | 'lanceolate' | 'cordate' | 'round' | 'oak' | 'maple' | 'birch'
  | 'ginkgo' | 'needle' | 'fern' | 'blossom';

export type BarkType = 'fissured' | 'plated' | 'smooth' | 'birch' | 'shaggy' | 'ringed' | 'cracked';

export interface BaseParams {
  assetName: string;
  seed: number;
  levels: number;
  level1Label: string;
  // trunk
  trunkHeight: number; trunkRadius: number; trunkTaper: number; trunkSegments: number;
  trunkCurve: number; trunkCurveVar: number; trunkGnarl: number; trunkGravity: number;
  trunkLean: number; trunkTwist: number; trunkFlare: number; flareLength: number;
  buttressCount: number; buttress: number; trunkBulge: number; trunkBury: number;
  crownShape: number; junctionFlare: number;
  // roots
  rootCount: number; rootLength: number; rootRadius: number; rootAngle: number;
  // mesh
  radialSegments: number; radialFalloff: number; meshSubdiv: number; minBranchRadius: number;
  // leaves
  leafEnabled: boolean; leafShape: LeafShape; leafMinLevel: number; leafDensity: number; leafPerNode: number;
  leafPhyllo: number; leafStart: number; leafTerminal: boolean; leafSize: number; leafSizeVar: number;
  leafAspect: number; leafAngle: number; leafAngleVar: number; leafDroop: number; leafFacing: number;
  leafCurl: number; leafFold: number; leafTwist: number; leafWave: number; leafSegsU: number; leafSegsV: number;
  leafNormalBlend: number; leafFall: number; autumn: number; leafVariants: number; leafBoneMode: 'perLeaf' | 'perCluster';
  leafLobes: number; leafSerration: number; leafTipSharp: number; leafVein: number;
  leafColorBase: string; leafColorTip: string; leafColorVein: string; leafRes: number;
  leafNormalStrength: number; leafRoughness: number; leafMaxCount: number;
  // bark
  barkType: BarkType; barkRes: number; barkCells: number; barkStretch: number; barkDepth: number;
  barkWarp: number; barkContrast: number; barkRoughness: number; barkColorA: string; barkColorB: string;
  barkColorC: string; barkMoss: number; mossColor: string; barkVariation: number; barkTile: number;
  barkAO: number; barkSeed: number;
  // wind
  windStrength: number; windDirection: number; loopSeconds: number; windTurbulence: number;
  windGust: number; trunkSway: number; branchFlex: number; leafFlutter: number;
}

export type Params = BaseParams & LevelFields;

const levelDefaults: Record<number, Record<LevelKey, number>> = {
  1: { count: 12, whorl: 1, startT: 0.3, lengthRatio: 0.6, lengthVar: 0.2, angle: 55, angleTip: 38, angleVar: 12, spread: 137.5, spreadVar: 25, radiusRatio: 0.55, segments: 6, curve: 25, curveVar: 15, gnarl: 0.3, gravity: 0.15, taper: 0.8 },
  2: { count: 7, whorl: 1, startT: 0.2, lengthRatio: 0.55, lengthVar: 0.2, angle: 50, angleTip: 35, angleVar: 15, spread: 137.5, spreadVar: 30, radiusRatio: 0.6, segments: 5, curve: 20, curveVar: 15, gnarl: 0.35, gravity: 0.1, taper: 0.85 },
  3: { count: 6, whorl: 1, startT: 0.15, lengthRatio: 0.5, lengthVar: 0.25, angle: 50, angleTip: 35, angleVar: 15, spread: 137.5, spreadVar: 35, radiusRatio: 0.6, segments: 3, curve: 15, curveVar: 15, gnarl: 0.3, gravity: 0.05, taper: 0.9 },
  4: { count: 5, whorl: 1, startT: 0.1, lengthRatio: 0.5, lengthVar: 0.25, angle: 50, angleTip: 40, angleVar: 15, spread: 137.5, spreadVar: 35, radiusRatio: 0.6, segments: 2, curve: 10, curveVar: 15, gnarl: 0.3, gravity: 0, taper: 0.9 },
};

function buildLevels(): LevelFields {
  const out: Record<string, number> = {};
  for (let l = 1; l <= 4; l++) for (const k of LEVEL_KEYS) out[`l${l}_${k}`] = levelDefaults[l][k];
  return out as LevelFields;
}

export const DEFAULTS: Params = {
  assetName: 'Tree',
  seed: 1337,
  levels: 3,
  level1Label: 'Limb',
  trunkHeight: 9, trunkRadius: 0.38, trunkTaper: 0.65, trunkSegments: 8, trunkCurve: 12, trunkCurveVar: 10,
  trunkGnarl: 0.25, trunkGravity: 0, trunkLean: 3, trunkTwist: 0.3, trunkFlare: 0.6, flareLength: 0.9,
  buttressCount: 5, buttress: 0.5, trunkBulge: 0.08, trunkBury: 0.15, crownShape: 1, junctionFlare: 0.35,
  rootCount: 5, rootLength: 1.4, rootRadius: 0.32, rootAngle: 28,
  radialSegments: 14, radialFalloff: 0.72, meshSubdiv: 2, minBranchRadius: 0.0035,
  leafEnabled: true, leafShape: 'oak', leafMinLevel: 3, leafDensity: 9, leafPerNode: 1, leafPhyllo: 137.5,
  leafStart: 0.2, leafTerminal: true, leafSize: 0.25, leafSizeVar: 0.25, leafAspect: 0.78, leafAngle: 55,
  leafAngleVar: 15, leafDroop: 0.25, leafFacing: 0.6, leafCurl: -20, leafFold: 14, leafTwist: 25, leafWave: 0.25,
  leafSegsU: 2, leafSegsV: 3, leafNormalBlend: 0.4, leafFall: 0, autumn: 0, leafVariants: 4,
  leafBoneMode: 'perLeaf', leafLobes: 7, leafSerration: 0.25, leafTipSharp: 0.4, leafVein: 0.6,
  leafColorBase: '#2d6a1e', leafColorTip: '#5da232', leafColorVein: '#a6cf72', leafRes: 512,
  leafNormalStrength: 2.5, leafRoughness: 0.55, leafMaxCount: 12000,
  barkType: 'fissured', barkRes: 1024, barkCells: 6, barkStretch: 6, barkDepth: 3, barkWarp: 0.35,
  barkContrast: 0.6, barkRoughness: 0.88, barkColorA: '#221913', barkColorB: '#5a4533', barkColorC: '#8c7660',
  barkMoss: 0.15, mossColor: '#4d6b2a', barkVariation: 0.5, barkTile: 1.6, barkAO: 0.8, barkSeed: 7,
  windStrength: 1, windDirection: 45, loopSeconds: 4, windTurbulence: 0.5, windGust: 0.5,
  trunkSway: 1, branchFlex: 1, leafFlutter: 1,
  ...buildLevels(),
};

export const mergeParams = (over: Partial<Params>): Params => ({ ...DEFAULTS, ...over });

export function levelParams(p: Params, level: number): Record<LevelKey, number> {
  const o = {} as Record<LevelKey, number>;
  for (const k of LEVEL_KEYS) o[k] = p[`l${level}_${k}` as keyof LevelFields];
  return o;
}

/** keys that influence the bark texture bake */
export const BARK_TEX_KEYS: (keyof Params)[] = [
  'barkType', 'barkRes', 'barkCells', 'barkStretch', 'barkDepth', 'barkWarp', 'barkContrast', 'barkRoughness',
  'barkColorA', 'barkColorB', 'barkColorC', 'barkMoss', 'mossColor', 'barkVariation', 'barkAO', 'barkSeed',
];
/** keys that influence the leaf texture bake */
export const LEAF_TEX_KEYS: (keyof Params)[] = [
  'leafShape', 'leafRes', 'leafLobes', 'leafSerration', 'leafTipSharp', 'leafVein', 'leafColorBase', 'leafColorTip',
  'leafColorVein', 'leafNormalStrength', 'leafRoughness', 'autumn', 'leafVariants', 'seed',
];

export const sig = (p: Params, keys: (keyof Params)[]) => keys.map((k) => String(p[k])).join('|');

// ───────────────────────────── UI schema ─────────────────────────────

export type Field =
  | { kind: 'range'; key: keyof Params; label: string; min: number; max: number; step: number; unit?: string; hint?: string; show?: (p: Params) => boolean }
  | { kind: 'select'; key: keyof Params; label: string; options: { value: string | number; label: string }[]; hint?: string; show?: (p: Params) => boolean }
  | { kind: 'color'; key: keyof Params; label: string; show?: (p: Params) => boolean }
  | { kind: 'toggle'; key: keyof Params; label: string; hint?: string; show?: (p: Params) => boolean }
  | { kind: 'text'; key: keyof Params; label: string; hint?: string }
  | { kind: 'seed'; key: keyof Params; label: string };

export interface Section {
  id: string;
  title: string;
  icon: string; // lucide icon name resolved in UI
  tab: 'structure' | 'branches' | 'foliage' | 'bark' | 'motion';
  fields: Field[];
  show?: (p: Params) => boolean;
  open?: boolean;
}

const r = (key: keyof Params, label: string, min: number, max: number, step: number, unit?: string, hint?: string): Field => ({ kind: 'range', key, label, min, max, step, unit, hint });

const levelSection = (lv: number, title: string): Section => {
  const k = (n: LevelKey) => `l${lv}_${n}` as keyof Params;
  const fields: Field[] = [];
  if (lv === 1)
    fields.push({ kind: 'select', key: 'level1Label', label: 'Bone label for level 1', options: ['Limb', 'Frond', 'Stem', 'Cane'].map((v) => ({ value: v, label: v })), hint: 'Used in skeleton bone names (e.g. Limb_L1_B001_S00).' });
  fields.push(
    r(k('count'), 'Child count', 0, lv === 1 ? 80 : 40, 1, '', 'Number of children spawned on each parent branch'),
    r(k('whorl'), 'Whorl size', 1, 12, 1, '', 'Children per node (pine whorls, palm crowns)'),
    r(k('startT'), 'Start along parent', 0, 0.98, 0.01, '', 'Where on the parent branching begins'),
    r(k('lengthRatio'), 'Length ratio', 0.03, 12, 0.01, '×', lv === 1 ? 'Relative to trunk height, scaled by crown envelope' : 'Relative to parent length'),
    r(k('lengthVar'), 'Length variance', 0, 0.9, 0.01),
    r(k('angle'), 'Angle (base)', 0, 175, 1, '°', 'Departure angle from the parent at its base'),
    r(k('angleTip'), 'Angle (tip)', 0, 175, 1, '°', 'Departure angle near the parent tip'),
    r(k('angleVar'), 'Angle variance', 0, 60, 1, '°'),
    r(k('spread'), 'Phyllotaxis', 0, 360, 0.5, '°', '137.5° = golden angle spiral, 180° = alternate'),
    r(k('spreadVar'), 'Phyllotaxis jitter', 0, 120, 1, '°'),
    r(k('radiusRatio'), 'Radius ratio', 0.03, 1, 0.01, '×'),
    r(k('segments'), 'Segments (bones)', 1, 24, 1, '', 'Each segment is one skeleton bone'),
    r(k('curve'), 'Curve', -120, 160, 1, '°', 'Total bend along the branch'),
    r(k('curveVar'), 'Curve variance', 0, 90, 1, '°'),
    r(k('gnarl'), 'Gnarl', 0, 1.5, 0.01, '', 'Random wobble'),
    r(k('gravity'), 'Tropism', -1.5, 1.5, 0.01, '', '+ reaches toward light, − droops'),
    r(k('taper'), 'Taper', 0, 1, 0.01),
  );
  return { id: `level${lv}`, title, icon: 'GitBranch', tab: 'branches', fields, show: (p) => p.levels >= lv, open: lv === 1 };
};

export const SECTIONS: Section[] = [
  {
    id: 'general', title: 'Asset', icon: 'Sprout', tab: 'structure', open: true,
    fields: [
      { kind: 'text', key: 'assetName', label: 'Asset name', hint: 'Prefix for meshes, materials and bones' },
      { kind: 'seed', key: 'seed', label: 'Random seed' },
      r('levels', 'Branch levels', 0, 4, 1, '', 'Branching depth beyond the trunk'),
    ],
  },
  {
    id: 'trunk', title: 'Trunk', icon: 'TreeDeciduous', tab: 'structure', open: true,
    fields: [
      r('trunkHeight', 'Height', 0.1, 40, 0.05, 'm'),
      r('trunkRadius', 'Base radius', 0.01, 3, 0.005, 'm'),
      r('trunkTaper', 'Taper', 0, 1, 0.01),
      r('trunkSegments', 'Segments (bones)', 1, 32, 1),
      r('trunkCurve', 'Curve', -90, 120, 1, '°'),
      r('trunkCurveVar', 'Curve variance', 0, 90, 1, '°'),
      r('trunkGnarl', 'Gnarl', 0, 1.5, 0.01),
      r('trunkGravity', 'Tropism', -1, 1, 0.01),
      r('trunkLean', 'Lean', 0, 45, 0.5, '°'),
      r('trunkTwist', 'Spiral twist', 0, 6, 0.05, 'turns'),
      r('trunkBulge', 'Surface bulge', 0, 0.4, 0.005, '', 'Organic radius noise'),
    ],
  },
  {
    id: 'flare', title: 'Root Flare & Buttress', icon: 'Mountain', tab: 'structure',
    fields: [
      r('trunkFlare', 'Flare amount', 0, 4, 0.01),
      r('flareLength', 'Flare height', 0.05, 4, 0.01, 'm'),
      r('buttressCount', 'Buttress ridges', 0, 14, 1),
      r('buttress', 'Buttress depth', 0, 2, 0.01),
      r('trunkBury', 'Buried depth', 0, 1, 0.01, 'm'),
    ],
  },
  {
    id: 'crown', title: 'Crown Envelope', icon: 'Cloud', tab: 'structure',
    fields: [
      {
        kind: 'select', key: 'crownShape', label: 'Silhouette',
        options: [
          { value: 0, label: 'Conical' }, { value: 1, label: 'Spherical' }, { value: 2, label: 'Hemispherical' },
          { value: 3, label: 'Cylindrical' }, { value: 4, label: 'Tapered cylinder' }, { value: 5, label: 'Flame' },
          { value: 6, label: 'Inverse conical' }, { value: 7, label: 'Tend flame' },
        ],
      },
      r('junctionFlare', 'Branch collar flare', 0, 1.2, 0.01, '', 'Swelling where branches meet their parent'),
    ],
  },
  {
    id: 'roots', title: 'Surface Roots', icon: 'Shrub', tab: 'structure',
    fields: [
      r('rootCount', 'Root count', 0, 14, 1),
      r('rootLength', 'Length', 0.1, 8, 0.05, 'm'),
      r('rootRadius', 'Radius ratio', 0.05, 0.9, 0.01, '×'),
      r('rootAngle', 'Dive angle', 0, 80, 1, '°'),
    ],
  },
  {
    id: 'mesh', title: 'Mesh Quality', icon: 'Hexagon', tab: 'structure',
    fields: [
      r('radialSegments', 'Radial segments', 3, 48, 1),
      r('radialFalloff', 'Radial falloff / level', 0.3, 1, 0.01),
      r('meshSubdiv', 'Rings per bone (trunk/limbs)', 1, 6, 1),
      r('minBranchRadius', 'Min branch radius', 0.0005, 0.03, 0.0005, 'm', 'Branches thinner than this are culled'),
    ],
  },
  levelSection(1, 'Level 1 — Limbs'),
  levelSection(2, 'Level 2 — Branches'),
  levelSection(3, 'Level 3 — Twigs'),
  levelSection(4, 'Level 4 — Sprigs'),
  {
    id: 'leafShape', title: 'Leaf Shape', icon: 'Leaf', tab: 'foliage', open: true,
    fields: [
      { kind: 'toggle', key: 'leafEnabled', label: 'Generate foliage' },
      {
        kind: 'select', key: 'leafShape', label: 'Shape',
        options: [
          'elliptic', 'ovate', 'lanceolate', 'cordate', 'round', 'oak', 'maple', 'birch', 'ginkgo', 'needle', 'fern', 'blossom',
        ].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })),
      },
      r('leafSize', 'Size', 0.01, 2, 0.005, 'm'),
      r('leafSizeVar', 'Size variance', 0, 0.9, 0.01),
      r('leafAspect', 'Width / length', 0.04, 2.5, 0.01),
      r('leafLobes', 'Lobes', 3, 11, 1),
      r('leafSerration', 'Serration', 0, 1, 0.01),
      r('leafTipSharp', 'Tip sharpness', 0, 1, 0.01),
    ],
  },
  {
    id: 'leafPlace', title: 'Placement', icon: 'Spline', tab: 'foliage', open: true,
    fields: [
      r('leafMinLevel', 'Grow from level', 1, 4, 1, '', 'Foliage attaches to this level and deeper'),
      r('leafDensity', 'Density', 0.2, 80, 0.1, '/m'),
      r('leafPerNode', 'Leaves per node', 1, 8, 1),
      r('leafPhyllo', 'Phyllotaxis', 0, 360, 0.5, '°'),
      r('leafStart', 'Start along branch', 0, 0.95, 0.01),
      { kind: 'toggle', key: 'leafTerminal', label: 'Terminal leaf' },
      r('leafFall', 'Leaf fall', 0, 1, 0.01, '', 'Fraction of leaves removed (winter)'),
      r('leafMaxCount', 'Leaf budget', 500, 60000, 500, '', 'Hard cap, density scales down to fit'),
    ],
  },
  {
    id: 'leafOrient', title: 'Orientation & Form', icon: 'Move3d', tab: 'foliage',
    fields: [
      r('leafAngle', 'Angle from branch', 0, 120, 1, '°'),
      r('leafAngleVar', 'Angle variance', 0, 60, 1, '°'),
      r('leafDroop', 'Droop', -1, 1, 0.01),
      r('leafFacing', 'Face the sky', 0, 1, 0.01),
      r('leafTwist', 'Random roll', 0, 90, 1, '°'),
      r('leafCurl', 'Curl', -90, 90, 1, '°'),
      r('leafFold', 'Midrib fold', 0, 60, 1, '°'),
      r('leafWave', 'Edge wave', 0, 1, 0.01),
      r('leafSegsU', 'Width subdivisions', 1, 4, 1),
      r('leafSegsV', 'Length subdivisions', 1, 8, 1),
      r('leafNormalBlend', 'Crown normal blend', 0, 1, 0.01, '', 'Blend card normals toward the crown sphere for soft shading'),
    ],
  },
  {
    id: 'leafLook', title: 'Leaf Material & Colour', icon: 'Palette', tab: 'foliage',
    fields: [
      { kind: 'color', key: 'leafColorBase', label: 'Base colour' },
      { kind: 'color', key: 'leafColorTip', label: 'Tip colour' },
      { kind: 'color', key: 'leafColorVein', label: 'Vein colour' },
      r('autumn', 'Autumn', 0, 1, 0.01, '', 'Shifts the palette to yellow / orange / red'),
      {
        kind: 'select', key: 'leafVariants', label: 'Colour variants (atlas)',
        options: [{ value: 1, label: '1 — uniform' }, { value: 2, label: '2 — 2×1 atlas' }, { value: 4, label: '4 — 2×2 atlas' }],
      },
      r('leafVein', 'Vein strength', 0, 1, 0.01),
      r('leafNormalStrength', 'Normal strength', 0, 8, 0.1),
      r('leafRoughness', 'Roughness', 0.1, 1, 0.01),
      { kind: 'select', key: 'leafRes', label: 'Texture size', options: [256, 512, 1024].map((v) => ({ value: v, label: `${v}²` })) },
    ],
  },
  {
    id: 'bark', title: 'Bark Pattern', icon: 'Layers', tab: 'bark', open: true,
    fields: [
      {
        kind: 'select', key: 'barkType', label: 'Type',
        options: [
          { value: 'fissured', label: 'Fissured (oak)' }, { value: 'plated', label: 'Plated (pine)' }, { value: 'smooth', label: 'Smooth (beech)' },
          { value: 'birch', label: 'Papery (birch)' }, { value: 'shaggy', label: 'Shaggy (cedar)' }, { value: 'ringed', label: 'Ringed (palm)' },
          { value: 'cracked', label: 'Cracked (baobab)' },
        ],
      },
      { kind: 'select', key: 'barkRes', label: 'Texture size', options: [512, 1024, 2048].map((v) => ({ value: v, label: `${v}²` })) },
      r('barkCells', 'Cells around', 2, 24, 1, '', 'Pattern repeats around the circumference'),
      r('barkStretch', 'Vertical stretch', 0.5, 16, 0.1, '×'),
      r('barkWarp', 'Domain warp', 0, 1, 0.01),
      r('barkContrast', 'Crevice contrast', 0, 1, 0.01),
      r('barkTile', 'World tile height', 0.2, 6, 0.05, 'm', 'Controls how stretched the bark looks on the mesh'),
      r('barkSeed', 'Pattern seed', 0, 999, 1),
    ],
  },
  {
    id: 'barkSurf', title: 'Surface Maps', icon: 'Mountain', tab: 'bark',
    fields: [
      r('barkDepth', 'Normal / depth strength', 0, 8, 0.1),
      r('barkRoughness', 'Roughness', 0.1, 1, 0.01),
      r('barkAO', 'Ambient occlusion', 0, 1, 0.01),
    ],
  },
  {
    id: 'barkColor', title: 'Bark Colour', icon: 'Palette', tab: 'bark',
    fields: [
      { kind: 'color', key: 'barkColorA', label: 'Crevice' },
      { kind: 'color', key: 'barkColorB', label: 'Mid' },
      { kind: 'color', key: 'barkColorC', label: 'Ridge' },
      r('barkVariation', 'Colour variation', 0, 1, 0.01),
      r('barkMoss', 'Moss', 0, 1, 0.01),
      { kind: 'color', key: 'mossColor', label: 'Moss colour' },
    ],
  },
  {
    id: 'wind', title: 'Wind Simulation', icon: 'Wind', tab: 'motion', open: true,
    fields: [
      r('windStrength', 'Strength', 0, 3, 0.01),
      r('windDirection', 'Direction', 0, 360, 1, '°'),
      r('windGust', 'Gustiness', 0, 1, 0.01),
      r('windTurbulence', 'Turbulence', 0, 1, 0.01),
      r('loopSeconds', 'Loop length', 1, 12, 0.5, 's', 'Wind clip is a seamless loop of this length'),
    ],
  },
  {
    id: 'flex', title: 'Bone Flexibility', icon: 'Bone', tab: 'motion', open: true,
    fields: [
      r('trunkSway', 'Trunk sway', 0, 3, 0.01),
      r('branchFlex', 'Branch flex', 0, 3, 0.01),
      r('leafFlutter', 'Leaf flutter', 0, 3, 0.01),
      {
        kind: 'select', key: 'leafBoneMode', label: 'Leaf rig',
        options: [{ value: 'perLeaf', label: 'One bone per leaf' }, { value: 'perCluster', label: 'One bone per leaf cluster' }],
        hint: 'Per-leaf gives full control. Clusters reduce bone count for real-time budgets.',
      },
    ],
  },
];

// ───────────────────────────── Presets ─────────────────────────────

export interface Preset {
  id: string;
  name: string;
  blurb: string;
  swatch: [string, string];
  params: Partial<Params>;
}

export const PRESETS: Preset[] = [
  {
    id: 'oak', name: 'Mighty Oak', blurb: 'Broad crown, fissured bark', swatch: ['#3f7a2a', '#5a4533'],
    params: {},
  },
  {
    id: 'birch', name: 'Silver Birch', blurb: 'Slender, papery, weeping twigs', swatch: ['#8fbf4a', '#e6e1d3'],
    params: {
      seed: 2210, trunkHeight: 12, trunkRadius: 0.17, trunkTaper: 0.75, trunkCurve: 8, trunkGnarl: 0.15, trunkSegments: 10,
      trunkFlare: 0.25, buttress: 0.1, buttressCount: 3, crownShape: 4, levels: 3, rootCount: 3, rootLength: 0.7, radialSegments: 12,
      l1_count: 16, l1_startT: 0.28, l1_lengthRatio: 0.42, l1_angle: 45, l1_angleTip: 25, l1_gravity: 0.1, l1_radiusRatio: 0.4, l1_curve: 20, l1_segments: 5,
      l2_count: 6, l2_lengthRatio: 0.55, l2_angle: 48, l2_gravity: -0.45, l2_segments: 5, l2_radiusRatio: 0.5, l2_curve: 15,
      l3_count: 5, l3_lengthRatio: 0.5, l3_gravity: -0.6, l3_segments: 3, l3_radiusRatio: 0.55,
      leafShape: 'birch', leafSize: 0.12, leafAspect: 0.8, leafDensity: 14, leafColorBase: '#3d7a22', leafColorTip: '#7bb43a', leafColorVein: '#c4e08a',
      leafDroop: 0.5, leafMinLevel: 3, leafSerration: 0.55,
      barkType: 'birch', barkColorA: '#1c1a19', barkColorB: '#d6d0c2', barkColorC: '#f4f1e8', barkCells: 4, barkStretch: 4, barkDepth: 1.6, barkMoss: 0, barkRoughness: 0.62, barkTile: 2.2, barkWarp: 0.2,
    },
  },
  {
    id: 'pine', name: 'Scots Pine', blurb: 'Tall trunk, whorled needle sprays', swatch: ['#2d5a34', '#7a4e32'],
    params: {
      seed: 88, trunkHeight: 18, trunkRadius: 0.34, trunkTaper: 0.88, trunkCurve: 14, trunkCurveVar: 6, trunkGnarl: 0.12, trunkSegments: 12,
      trunkFlare: 0.5, crownShape: 0, levels: 2, buttressCount: 6, buttress: 0.35, radialSegments: 14,
      l1_count: 64, l1_whorl: 6, l1_startT: 0.32, l1_lengthRatio: 0.34, l1_lengthVar: 0.15, l1_angle: 82, l1_angleTip: 66, l1_angleVar: 8, l1_spread: 30, l1_spreadVar: 18,
      l1_radiusRatio: 0.28, l1_segments: 6, l1_curve: 18, l1_gravity: -0.25, l1_gnarl: 0.4, l1_taper: 0.9,
      l2_count: 12, l2_startT: 0.25, l2_lengthRatio: 0.5, l2_angle: 62, l2_angleTip: 50, l2_radiusRatio: 0.45, l2_segments: 3, l2_gravity: -0.1, l2_curve: 15, l2_spread: 137.5,
      leafShape: 'needle', leafMinLevel: 2, leafSize: 0.34, leafAspect: 1, leafDensity: 4, leafPerNode: 2, leafAngle: 60, leafDroop: 0.35, leafFacing: 0.25, leafCurl: -10, leafFold: 0, leafWave: 0.05, leafTerminal: true,
      leafColorBase: '#1f4a2a', leafColorTip: '#3f7a3a', leafColorVein: '#8fb06a', leafNormalBlend: 0.6, leafSegsU: 1, leafSegsV: 2, leafStart: 0.1,
      barkType: 'plated', barkColorA: '#1a110c', barkColorB: '#4f3020', barkColorC: '#8a5a3a', barkCells: 5, barkStretch: 3.2, barkDepth: 3.4, barkMoss: 0, barkTile: 2.2,
    },
  },
  {
    id: 'spruce', name: 'Norway Spruce', blurb: 'Dense conical, drooping boughs', swatch: ['#1f4a3a', '#5b3a28'],
    params: {
      seed: 311, trunkHeight: 15, trunkRadius: 0.28, trunkTaper: 0.92, trunkCurve: 4, trunkCurveVar: 3, trunkGnarl: 0.05, trunkSegments: 12, trunkFlare: 0.35,
      crownShape: 0, levels: 2, radialSegments: 12, buttressCount: 5, buttress: 0.2,
      l1_count: 90, l1_whorl: 7, l1_startT: 0.12, l1_lengthRatio: 0.3, l1_lengthVar: 0.08, l1_angle: 88, l1_angleTip: 72, l1_angleVar: 5, l1_spread: 20, l1_gravity: -0.5, l1_radiusRatio: 0.22, l1_segments: 7, l1_curve: 12, l1_gnarl: 0.15,
      l2_count: 16, l2_startT: 0.15, l2_lengthRatio: 0.38, l2_angle: 70, l2_angleTip: 60, l2_gravity: -0.6, l2_segments: 3, l2_radiusRatio: 0.4,
      leafShape: 'needle', leafMinLevel: 2, leafSize: 0.28, leafAspect: 1, leafDensity: 4, leafPerNode: 2, leafColorBase: '#173f2b', leafColorTip: '#2f6a43', leafColorVein: '#7fa56b',
      leafAngle: 70, leafDroop: 0.5, leafCurl: -6, leafFold: 0, leafNormalBlend: 0.6, leafSegsU: 1, leafSegsV: 2,
      barkType: 'plated', barkColorA: '#241914', barkColorB: '#5a4034', barkColorC: '#8c6a56', barkCells: 7, barkStretch: 2.2, barkDepth: 3,
    },
  },
  {
    id: 'willow', name: 'Weeping Willow', blurb: 'Cascading curtains of whips', swatch: ['#9bc552', '#4d3b2a'],
    params: {
      seed: 45, trunkHeight: 6.5, trunkRadius: 0.52, trunkTaper: 0.55, trunkCurve: 18, trunkCurveVar: 12, trunkGnarl: 0.4, trunkSegments: 8, trunkFlare: 0.9,
      buttress: 0.7, buttressCount: 6, crownShape: 2, levels: 2, rootCount: 6, rootLength: 1.8,
      l1_count: 10, l1_startT: 0.55, l1_lengthRatio: 0.85, l1_angle: 48, l1_angleTip: 30, l1_gravity: 0.1, l1_segments: 7, l1_curve: 35, l1_radiusRatio: 0.5,
      l2_count: 22, l2_startT: 0.2, l2_lengthRatio: 0.95, l2_angle: 40, l2_angleTip: 25, l2_gravity: -1.3, l2_segments: 9, l2_curve: 10, l2_radiusRatio: 0.18, l2_lengthVar: 0.3, l2_gnarl: 0.15, l2_taper: 1,
      leafShape: 'lanceolate', leafMinLevel: 2, leafSize: 0.22, leafAspect: 0.3, leafDensity: 12, leafPerNode: 1, leafAngle: 70, leafDroop: 0.8, leafFacing: 0.1, leafCurl: -12, leafFold: 10,
      leafColorBase: '#5c9a2c', leafColorTip: '#a3cc4a', leafColorVein: '#d3e89a', leafSerration: 0.2, leafStart: 0.12,
      barkType: 'fissured', barkColorA: '#1d1812', barkColorB: '#4a4034', barkColorC: '#756850', barkCells: 5, barkStretch: 8, barkMoss: 0.3, barkTile: 1.4,
    },
  },
  {
    id: 'maple', name: 'Sugar Maple', blurb: 'Autumn palmate leaves', swatch: ['#d9531f', '#5b4a3c'],
    params: {
      seed: 904, trunkHeight: 8.5, trunkRadius: 0.36, trunkTaper: 0.7, crownShape: 1, levels: 3, trunkCurve: 8, trunkGnarl: 0.18, trunkFlare: 0.5,
      l1_count: 11, l1_startT: 0.32, l1_lengthRatio: 0.55, l1_angle: 52, l1_angleTip: 34, l1_gravity: 0.2,
      leafShape: 'maple', leafSize: 0.26, leafAspect: 1.0, leafLobes: 5, leafSerration: 0.35, autumn: 0.85, leafDensity: 8, leafColorBase: '#3a7a20', leafColorTip: '#6db033', leafColorVein: '#d8b45a',
      leafFacing: 0.7, leafDroop: 0.2, leafCurl: -14, leafFold: 10,
      barkType: 'fissured', barkColorA: '#1e1914', barkColorB: '#5e5246', barkColorC: '#8c7e6e', barkCells: 7, barkStretch: 5, barkDepth: 2.4, barkMoss: 0.1,
    },
  },
  {
    id: 'cherry', name: 'Cherry Blossom', blurb: 'Spring flowers on dark bark', swatch: ['#f6b8cf', '#3a2a28'],
    params: {
      seed: 1204, trunkHeight: 5.2, trunkRadius: 0.24, trunkTaper: 0.6, trunkCurve: 26, trunkCurveVar: 18, trunkGnarl: 0.4, trunkLean: 8, crownShape: 2, levels: 3, trunkFlare: 0.5, buttress: 0.3, buttressCount: 4,
      l1_count: 8, l1_startT: 0.35, l1_lengthRatio: 0.75, l1_angle: 58, l1_angleTip: 40, l1_curve: 35, l1_gnarl: 0.5, l1_gravity: 0.05, l1_radiusRatio: 0.52,
      l2_count: 6, l2_lengthRatio: 0.6, l2_gravity: -0.05, l2_gnarl: 0.4, l3_count: 5, l3_lengthRatio: 0.45, l3_gravity: -0.1,
      leafShape: 'blossom', leafSize: 0.1, leafAspect: 1, leafDensity: 20, leafPerNode: 2, leafAngle: 75, leafFacing: 0.35, leafDroop: 0.0, leafCurl: -6, leafFold: 0, leafColorBase: '#f7c6d6', leafColorTip: '#ffeef4', leafColorVein: '#e07fa0', leafLobes: 5, autumn: 0, leafVein: 0.3, leafSegsU: 2, leafSegsV: 2,
      barkType: 'smooth', barkColorA: '#1b1210', barkColorB: '#4a3732', barkColorC: '#7a625a', barkDepth: 1.2, barkMoss: 0, barkCells: 5, barkStretch: 4, barkTile: 1.2,
    },
  },
  {
    id: 'palm', name: 'Date Palm', blurb: 'Ringed trunk, arching fronds', swatch: ['#4b9a3a', '#8a6b4a'],
    params: {
      seed: 515, trunkHeight: 9.5, trunkRadius: 0.2, trunkTaper: 0.18, trunkCurve: 22, trunkCurveVar: 8, trunkGnarl: 0.05, trunkSegments: 10, trunkFlare: 1.1, flareLength: 0.6, buttress: 0.2, buttressCount: 8,
      crownShape: 3, levels: 1, level1Label: 'Frond', rootCount: 0, trunkBulge: 0.03, radialSegments: 14, trunkTwist: 0, trunkLean: 4,
      l1_count: 18, l1_whorl: 18, l1_startT: 0.985, l1_lengthRatio: 0.38, l1_lengthVar: 0.15, l1_angle: 62, l1_angleTip: 62, l1_angleVar: 22, l1_spread: 137.5, l1_spreadVar: 8,
      l1_radiusRatio: 0.12, l1_segments: 9, l1_curve: 20, l1_curveVar: 8, l1_gnarl: 0.05, l1_gravity: -1.0, l1_taper: 0.9,
      leafShape: 'lanceolate', leafMinLevel: 1, leafSize: 0.75, leafAspect: 0.085, leafDensity: 9, leafPerNode: 2, leafAngle: 62, leafAngleVar: 8, leafDroop: 0.45, leafFacing: 0.0, leafTwist: 6, leafCurl: -10, leafFold: 22, leafSerration: 0, leafStart: 0.18, leafTerminal: true,
      leafColorBase: '#2f6b24', leafColorTip: '#6aa03a', leafColorVein: '#a9cd72', leafNormalBlend: 0.15, leafSegsU: 1, leafSegsV: 4, leafWave: 0.1,
      barkType: 'ringed', barkColorA: '#2a1f16', barkColorB: '#7a6446', barkColorC: '#b09470', barkCells: 3, barkStretch: 1, barkDepth: 3, barkMoss: 0, barkTile: 0.9, barkRoughness: 0.9,
    },
  },
  {
    id: 'acacia', name: 'Savanna Acacia', blurb: 'Flat umbrella canopy', swatch: ['#8aa83a', '#6b5035'],
    params: {
      seed: 777, trunkHeight: 5.5, trunkRadius: 0.26, trunkTaper: 0.5, trunkCurve: 30, trunkCurveVar: 20, trunkGnarl: 0.5, trunkLean: 10, crownShape: 3, levels: 3, trunkFlare: 0.4, buttress: 0.3,
      l1_count: 7, l1_startT: 0.72, l1_lengthRatio: 0.7, l1_angle: 62, l1_angleTip: 50, l1_angleVar: 14, l1_gravity: 0.15, l1_curve: 30, l1_gnarl: 0.55, l1_radiusRatio: 0.6,
      l2_count: 8, l2_lengthRatio: 0.55, l2_angle: 55, l2_gravity: 0.35, l2_gnarl: 0.4, l3_count: 8, l3_lengthRatio: 0.45, l3_gravity: 0.3, l3_angle: 60,
      leafShape: 'ovate', leafSize: 0.1, leafAspect: 0.5, leafDensity: 14, leafPerNode: 2, leafFacing: 0.9, leafDroop: 0, leafColorBase: '#5a8a2a', leafColorTip: '#9bbd3e', leafColorVein: '#cfe08a', leafSerration: 0,
      barkType: 'plated', barkColorA: '#1c140e', barkColorB: '#5e4630', barkColorC: '#8e7050', barkCells: 6, barkStretch: 2, barkDepth: 3, barkMoss: 0, barkTile: 1.4,
    },
  },
  {
    id: 'baobab', name: 'Baobab', blurb: 'Massive bottle trunk, sparse crown', swatch: ['#7b9a3a', '#8a7360'],
    params: {
      seed: 21, trunkHeight: 7, trunkRadius: 1.35, trunkTaper: 0.2, trunkCurve: 4, trunkCurveVar: 3, trunkGnarl: 0.12, trunkSegments: 8, trunkFlare: 0.35, flareLength: 1.6, buttressCount: 7, buttress: 0.55, trunkBulge: 0.07, radialSegments: 28,
      crownShape: 2, levels: 3, rootCount: 7, rootLength: 3, rootRadius: 0.2, meshSubdiv: 3,
      l1_count: 9, l1_startT: 0.86, l1_lengthRatio: 0.85, l1_angle: 52, l1_angleTip: 40, l1_radiusRatio: 0.3, l1_curve: 30, l1_gnarl: 0.6, l1_segments: 6, l1_whorl: 3, l1_spread: 120,
      l2_count: 5, l2_lengthRatio: 0.6, l2_gnarl: 0.5, l2_gravity: 0.1, l3_count: 5, l3_lengthRatio: 0.55,
      leafShape: 'ovate', leafSize: 0.2, leafAspect: 0.5, leafDensity: 7, leafColorBase: '#4a7a22', leafColorTip: '#86b238', leafColorVein: '#bfdc7e', leafSerration: 0,
      barkType: 'cracked', barkColorA: '#2a221c', barkColorB: '#7b6a5a', barkColorC: '#a89684', barkCells: 14, barkStretch: 2.2, barkDepth: 2.2, barkTile: 2.4, barkMoss: 0,
    },
  },
  {
    id: 'dead', name: 'Dead Gnarl', blurb: 'Bare, twisted skeleton', swatch: ['#6a6a60', '#3a312a'],
    params: {
      seed: 666, trunkHeight: 7, trunkRadius: 0.34, trunkTaper: 0.75, trunkCurve: 40, trunkCurveVar: 30, trunkGnarl: 0.9, trunkTwist: 1.2, trunkLean: 12, crownShape: 5, levels: 4, trunkFlare: 0.9, buttress: 0.9, buttressCount: 7,
      l1_count: 10, l1_startT: 0.25, l1_lengthRatio: 0.55, l1_gnarl: 0.9, l1_curve: 55, l1_curveVar: 40, l1_angle: 62, l1_angleVar: 22,
      l2_count: 6, l2_gnarl: 0.9, l2_curve: 45, l2_angleVar: 25, l3_count: 5, l3_gnarl: 0.8, l3_curve: 35, l4_count: 4, l4_gnarl: 0.7,
      leafEnabled: false, barkType: 'cracked', barkColorA: '#17120f', barkColorB: '#554a40', barkColorC: '#8a8070', barkCells: 9, barkStretch: 3, barkDepth: 3.6, barkMoss: 0.05,
    },
  },
  {
    id: 'shrub', name: 'Flowering Shrub', blurb: 'Dense multi-stem bush', swatch: ['#4f9a32', '#6b4a35'],
    params: {
      seed: 99, minBranchRadius: 0.0012, trunkHeight: 0.55, trunkRadius: 0.04, trunkTaper: 0.4, trunkSegments: 3, trunkCurve: 8, trunkFlare: 0.2, buttress: 0, buttressCount: 0, rootCount: 0, crownShape: 1, levels: 3, radialSegments: 8, trunkBury: 0.03, flareLength: 0.1, trunkBulge: 0.04,
      l1_count: 12, l1_whorl: 6, l1_startT: 0.25, l1_lengthRatio: 3.2, l1_lengthVar: 0.25, l1_angle: 34, l1_angleTip: 22, l1_angleVar: 14, l1_radiusRatio: 0.55, l1_segments: 5, l1_curve: 18, l1_gravity: 0.1,
      l2_count: 6, l2_lengthRatio: 0.5, l2_angle: 50, l2_segments: 4, l3_count: 5, l3_lengthRatio: 0.5, l3_segments: 3,
      leafShape: 'ovate', leafSize: 0.09, leafAspect: 0.6, leafDensity: 14, leafPerNode: 2, leafAngle: 55, leafColorBase: '#2e7a2a', leafColorTip: '#5cb043', leafColorVein: '#b2dc7e', leafFacing: 0.5, leafSerration: 0.4,
      barkType: 'smooth', barkColorA: '#2a1d16', barkColorB: '#5b4130', barkColorC: '#8a6a50', barkDepth: 1.4, barkMoss: 0, barkTile: 0.5, barkCells: 3,
    },
  },
  {
    id: 'fern', name: 'Sword Fern', blurb: 'Radiating compound fronds', swatch: ['#3f9a3a', '#4a3a2a'],
    params: {
      seed: 5, trunkHeight: 0.14, trunkRadius: 0.018, trunkTaper: 0.2, trunkSegments: 2, trunkCurve: 0, trunkCurveVar: 0, trunkGnarl: 0, trunkLean: 0, trunkTwist: 0, trunkFlare: 0, buttress: 0, buttressCount: 0, rootCount: 0, levels: 1, level1Label: 'Frond', radialSegments: 6, trunkBury: 0.01, flareLength: 0.05, trunkBulge: 0, crownShape: 3,
      l1_count: 16, l1_whorl: 16, l1_startT: 0.9, l1_lengthRatio: 9, l1_lengthVar: 0.2, l1_angle: 52, l1_angleTip: 52, l1_angleVar: 16, l1_spread: 137.5, l1_spreadVar: 6, l1_radiusRatio: 0.38, l1_segments: 9, l1_curve: 10, l1_curveVar: 6, l1_gnarl: 0.05, l1_gravity: -0.9, l1_taper: 0.95,
      leafShape: 'lanceolate', leafMinLevel: 1, leafSize: 0.22, leafAspect: 0.28, leafDensity: 22, leafPerNode: 2, leafAngle: 72, leafAngleVar: 6, leafDroop: 0.1, leafFacing: 0.3, leafCurl: -8, leafFold: 18, leafSerration: 0.2, leafStart: 0.1, leafTwist: 8, leafSizeVar: 0.1, leafSegsU: 1, leafSegsV: 3, leafWave: 0.05,
      leafColorBase: '#2c7a2c', leafColorTip: '#58b040', leafColorVein: '#a4dc7a', leafNormalBlend: 0.1,
      barkType: 'smooth', barkColorA: '#2c2a1a', barkColorB: '#5a6a30', barkColorC: '#8a9a50', barkDepth: 1, barkTile: 0.4, barkMoss: 0, barkCells: 2, barkStretch: 2,
    },
  },
];

export const randomSeed = () => Math.floor(Math.random() * 99999);
