// Wavefront OBJ + MTL writer, plus a skeleton sidecar (OBJ itself cannot carry a rig).
import type { ExportAssets, MaterialAssets } from './common';
import type { TreeModel } from '../treeGen';

const f = (v: number) => {
  const s = String(+v.toFixed(6));
  return s === '-0' ? '0' : s;
};

export function buildOBJ(model: TreeModel, mtlName: string): string {
  const out: string[] = [];
  out.push(`# ${model.assetName} — Sylva Procedural Tree Forge`);
  out.push(`# ${model.stats.vertices} vertices, ${model.stats.triangles} triangles, ${model.stats.bones} bones (see skeleton JSON)`);
  out.push(`mtllib ${mtlName}`);
  let vOff = 1;
  for (const m of model.meshes) {
    const nv = m.positions.length / 3;
    out.push(`o ${m.name}`);
    for (let i = 0; i < nv; i++) out.push(`v ${f(m.positions[i * 3])} ${f(m.positions[i * 3 + 1])} ${f(m.positions[i * 3 + 2])}`);
    for (let i = 0; i < nv; i++) out.push(`vt ${f(m.uvs[i * 2])} ${f(m.uvs[i * 2 + 1])}`);
    for (let i = 0; i < nv; i++) out.push(`vn ${f(m.normals[i * 3])} ${f(m.normals[i * 3 + 1])} ${f(m.normals[i * 3 + 2])}`);
    out.push(`usemtl M_${model.assetName}_${m.material === 'bark' ? 'Bark' : 'Leaf'}`);
    out.push('s 1');
    const ranges = m.groups.length ? m.groups : [{ name: m.name, start: 0, count: m.indices.length }];
    for (const g of ranges) {
      out.push(`g ${g.name}`);
      for (let i = g.start; i < g.start + g.count; i += 3) {
        const a = m.indices[i] + vOff, b = m.indices[i + 1] + vOff, c = m.indices[i + 2] + vOff;
        out.push(`f ${a}/${a}/${a} ${b}/${b}/${b} ${c}/${c}/${c}`);
      }
    }
    vOff += nv;
  }
  return out.join('\n') + '\n';
}

export function buildMTL(model: TreeModel, assets: ExportAssets | null): string {
  const out: string[] = ['# Sylva Procedural Tree Forge'];
  const hasLeaf = model.meshes.some((m) => m.material === 'leaf');
  const mat = (kind: 'bark' | 'leaf', a: MaterialAssets | null) => {
    out.push('');
    out.push(`newmtl M_${model.assetName}_${kind === 'bark' ? 'Bark' : 'Leaf'}`);
    out.push('Ka 1.000 1.000 1.000');
    out.push(a ? 'Kd 1.000 1.000 1.000' : kind === 'bark' ? 'Kd 0.350 0.260 0.200' : 'Kd 0.200 0.500 0.150');
    out.push('Ks 0.050 0.050 0.050');
    out.push('Ns 8.0');
    out.push('Ni 1.45');
    out.push('d 1.0');
    out.push('illum 2');
    out.push('Pr 0.9');
    out.push('Pm 0.0');
    if (a) {
      out.push(`map_Kd ${a.albedo.file}`);
      out.push(`map_Bump -bm 1.0 ${a.normal.file}`);
      out.push(`norm ${a.normal.file}`);
      const rough = a.extras.find((e) => e.key.endsWith('.rough'));
      const ao = a.extras.find((e) => e.key.endsWith('.ao'));
      const op = a.extras.find((e) => e.key.endsWith('.opacity'));
      if (rough) out.push(`map_Pr ${rough.file}`);
      if (ao) out.push(`map_Ka ${ao.file}`);
      out.push(`disp ${a.height.file}`);
      if (op) out.push(`map_d ${op.file}`);
    }
  };
  mat('bark', assets ? assets.bark : null);
  if (hasLeaf) mat('leaf', assets ? assets.leaf : null);
  return out.join('\n') + '\n';
}

export function skeletonJSON(model: TreeModel): string {
  const b = model.bones;
  const data = {
    generator: 'Sylva Procedural Tree Forge',
    asset: model.assetName,
    units: 'meters',
    up: 'Y',
    naming: {
      root: `${model.assetName}_Root — skeleton root`,
      trunk: 'Trunk_S<segment>',
      level1: 'Limb_L1_B<branch>_S<segment> (or Frond / Stem / Cane)',
      level2: 'Branch_L2_B<branch>_S<segment>',
      level3: 'Twig_L3_B<branch>_S<segment>',
      level4: 'Sprig_L4_B<branch>_S<segment>',
      rootlet: 'Rootlet_B<root>_S<segment>',
      leaf: 'Leaf_L<level>_B<branch>_N<leaf>',
      leafCluster: 'LeafCluster_L<level>_B<branch>_S<segment>',
    },
    boneCount: b.length,
    bones: b.map((x, i) => ({
      index: i,
      name: x.name,
      parent: x.parent >= 0 ? b[x.parent].name : null,
      parentIndex: x.parent,
      kind: x.kind,
      level: x.level,
      length: +x.length.toFixed(5),
      radius: +x.radius.toFixed(5),
      head: x.head.map((v) => +v.toFixed(5)),
      localTranslation: x.localPos.map((v) => +v.toFixed(6)),
      localRotationQuat_xyzw: x.localQuat.map((v) => +v.toFixed(7)),
      worldMatrix_columnMajor: x.world.map((v) => +v.toFixed(6)),
    })),
  };
  return JSON.stringify(data, null, 1);
}
