import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bone, Box, ChevronDown, ChevronRight, Copy, Crosshair, Download, FileArchive, FileBox, Image as ImageIcon, Loader2, Package, Search, Workflow, Film, Check,
} from 'lucide-react';
import type { BarkTextures, Image2D, LeafTextures } from '@/lib/textures';
import { toRGBA } from '@/lib/textures';
import type { BoneKind, TreeModel } from '@/lib/treeGen';
import { DEFAULT_EXPORT, type ExportFormat, type ExportSettings } from '@/lib/export';
import { encodePNG, downloadBytes } from '@/lib/export/bytes';
import { Chip, Segmented, SelectField, Toggle } from './ui';
import { cn } from '@/utils/cn';

export type RightTab = 'rig' | 'maps' | 'export';

// ───────────────────────── Rig outliner ─────────────────────────

interface BNode {
  id: number;
  name: string;
  kind: BoneKind;
  level: number;
  bones: number[];
  leaves: number[];
  children: BNode[];
  parent: number;
}

const KIND_COLORS: Record<string, string> = {
  root: '#f8fafc', trunk: '#f59e0b', rootlet: '#a16207', limb: '#fb923c', frond: '#4ade80', branch: '#facc15', twig: '#a3e635', sprig: '#2dd4bf',
  leaf: '#34d399', leafcluster: '#22d3ee',
};

function buildTree(model: TreeModel) {
  const nodes = new Map<number, BNode>();
  const isLeaf = (k: BoneKind) => k === 'leaf' || k === 'leafcluster';
  model.bones.forEach((b, i) => {
    if (b.kind === 'root') return;
    let n = nodes.get(b.branch);
    if (!n) {
      n = { id: b.branch, name: '', kind: isLeaf(b.kind) ? 'twig' : b.kind, level: b.level, bones: [], leaves: [], children: [], parent: -1 };
      nodes.set(b.branch, n);
    }
    if (isLeaf(b.kind)) n.leaves.push(i);
    else {
      n.bones.push(i);
      n.kind = b.kind;
      n.level = b.level;
    }
  });
  const top: BNode[] = [];
  const parentOf = new Map<number, number>();
  for (const n of nodes.values()) {
    if (!n.bones.length) continue;
    n.name = model.bones[n.bones[0]].name.replace(/_S\d+$/, '');
    const pb = model.bones[n.bones[0]].parent;
    const pBranch = pb >= 0 && model.bones[pb].kind !== 'root' ? model.bones[pb].branch : -1;
    n.parent = pBranch;
    parentOf.set(n.id, pBranch);
    if (pBranch >= 0 && nodes.get(pBranch)) nodes.get(pBranch)!.children.push(n);
    else top.push(n);
  }
  return { top, nodes, parentOf };
}

const Row = memo(function Row({ i, name, kind, selected, depth, onSelect }: { i: number; name: string; kind: string; selected: boolean; depth: number; onSelect: (i: number) => void }) {
  return (
    <button
      id={`bone-row-${i}`}
      type="button"
      onClick={() => onSelect(i)}
      className={cn('flex w-full items-center gap-1.5 rounded px-1.5 py-[2px] text-left font-mono text-[10.5px] transition', selected ? 'bg-amber-400/20 text-amber-100 ring-1 ring-amber-400/50' : 'text-emerald-100/70 hover:bg-white/[0.06]')}
      style={{ paddingLeft: 6 + depth * 10 }}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: KIND_COLORS[kind] ?? '#fff' }} />
      <span className="truncate">{name}</span>
    </button>
  );
});

function RigPanel({ model, selected, onSelect, onFocus }: { model: TreeModel | null; selected: number | null; onSelect: (i: number) => void; onFocus: () => void }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');
  const [copied, setCopied] = useState(false);
  const tree = useMemo(() => (model ? buildTree(model) : null), [model]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    model?.bones.forEach((b) => { c[b.kind] = (c[b.kind] ?? 0) + 1; });
    return c;
  }, [model]);

  useEffect(() => {
    if (!model || !tree || selected === null || !model.bones[selected]) return;
    const b = model.bones[selected];
    if (b.kind === 'root') return;
    const next = new Set(open);
    let id = b.branch;
    if (b.kind === 'leaf' || b.kind === 'leafcluster') next.add(`l${id}`);
    while (id >= 0) {
      next.add(`b${id}`);
      id = tree.parentOf.get(id) ?? -1;
    }
    setOpen(next);
    const t = setTimeout(() => document.getElementById(`bone-row-${selected}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, model]);

  const toggle = (k: string) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const renderNode = (n: BNode, depth: number): React.ReactNode => {
    const key = `b${n.id}`;
    const isOpen = open.has(key);
    const lk = `l${n.id}`;
    return (
      <div key={key}>
        <button type="button" onClick={() => toggle(key)} className="flex w-full items-center gap-1 rounded px-1 py-[3px] text-left transition hover:bg-white/[0.06]" style={{ paddingLeft: 2 + depth * 10 }}>
          {isOpen ? <ChevronDown size={12} className="shrink-0 text-emerald-100/50" /> : <ChevronRight size={12} className="shrink-0 text-emerald-100/50" />}
          <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: KIND_COLORS[n.kind] }} />
          <span className="truncate font-mono text-[11px] font-medium text-emerald-50">{n.name}</span>
          <span className="ml-auto shrink-0 pl-1 font-mono text-[9px] text-emerald-100/35">{n.bones.length}b{n.leaves.length ? ` · ${n.leaves.length}🍃` : ''}{n.children.length ? ` · ${n.children.length}↳` : ''}</span>
        </button>
        {isOpen && model && (
          <div>
            {n.bones.map((bi) => <Row key={bi} i={bi} name={model.bones[bi].name} kind={model.bones[bi].kind} selected={selected === bi} depth={depth + 2} onSelect={onSelect} />)}
            {n.leaves.length > 0 && (
              <div>
                <button type="button" onClick={() => toggle(lk)} className="flex w-full items-center gap-1 rounded px-1 py-[2px] text-left text-[10.5px] text-emerald-300/80 hover:bg-white/[0.06]" style={{ paddingLeft: 2 + (depth + 2) * 10 }}>
                  {open.has(lk) ? <ChevronDown size={11} /> : <ChevronRight size={11} />} Leaf bones ({n.leaves.length})
                </button>
                {open.has(lk) && n.leaves.slice(0, 80).map((bi) => <Row key={bi} i={bi} name={model.bones[bi].name} kind={model.bones[bi].kind} selected={selected === bi} depth={depth + 4} onSelect={onSelect} />)}
                {open.has(lk) && n.leaves.length > 80 && <div className="px-6 py-1 text-[10px] text-emerald-100/35">… {n.leaves.length - 80} more (use search)</div>}
              </div>
            )}
            {n.children.map((c) => renderNode(c, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  if (!model || !tree) return <div className="p-6 text-center text-xs text-emerald-100/40">Generating…</div>;
  const sel = selected !== null ? model.bones[selected] : null;
  const results = q.trim().length >= 2 ? model.bones.map((b, i) => ({ b, i })).filter((x) => x.b.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 150) : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-2 px-3 pt-3">
        <div className="flex flex-wrap gap-1">
          {Object.entries(counts).map(([k, v]) => (
            <span key={k} className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-emerald-100/80">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: KIND_COLORS[k] }} />{k} <b className="text-lime-200">{v}</b>
            </span>
          ))}
        </div>
        <div className="relative">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-2.5 text-emerald-100/40" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search bones… (e.g. Twig_L3_B012)" className="w-full rounded-lg border border-white/10 bg-white/[0.04] py-2 pl-8 pr-2 font-mono text-[11px] text-emerald-50 outline-none placeholder:text-emerald-100/30 focus:border-emerald-400/60" />
        </div>
      </div>

      <div className="scroll mt-2 min-h-0 flex-1 overflow-auto px-2 pb-2">
        {results ? (
          <div>
            <div className="px-1 pb-1 text-[10px] text-emerald-100/40">{results.length} match{results.length === 1 ? '' : 'es'}</div>
            {results.map(({ b, i }) => <Row key={i} i={i} name={b.name} kind={b.kind} selected={selected === i} depth={0} onSelect={onSelect} />)}
          </div>
        ) : (
          <div className="min-w-max">
            <Row i={0} name={model.bones[0].name} kind="root" selected={selected === 0} depth={0} onSelect={onSelect} />
            {tree.top.map((n) => renderNode(n, 1))}
          </div>
        )}
      </div>

      <div className="border-t border-white/[0.07] bg-black/20 p-3">
        {sel ? (
          <div className="pop">
            <div className="mb-1 flex items-center gap-2">
              <Bone size={14} className="text-amber-300" />
              <span className="truncate font-mono text-[12px] font-semibold text-amber-100">{sel.name}</span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono text-[10px] text-emerald-100/55">
              <span>kind <b className="text-emerald-100">{sel.kind}</b></span>
              <span>level <b className="text-emerald-100">{sel.level}</b></span>
              <span>length <b className="text-emerald-100">{sel.length.toFixed(3)} m</b></span>
              <span>radius <b className="text-emerald-100">{sel.radius.toFixed(3)} m</b></span>
              <span className="col-span-2 truncate">parent <b className="text-emerald-100">{sel.parent >= 0 ? model.bones[sel.parent].name : '—'}</b></span>
              <span className="col-span-2">head <b className="text-emerald-100">{sel.head.map((v) => v.toFixed(2)).join(', ')}</b></span>
            </div>
            <div className="mt-2 flex gap-1.5">
              <button type="button" onClick={onFocus} className="flex flex-1 items-center justify-center gap-1 rounded-md border border-white/10 bg-white/5 py-1.5 text-[11px] text-emerald-50 transition hover:bg-white/10"><Crosshair size={12} /> Focus</button>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(sel.name); setCopied(true); setTimeout(() => setCopied(false), 1200); }} className="flex flex-1 items-center justify-center gap-1 rounded-md border border-white/10 bg-white/5 py-1.5 text-[11px] text-emerald-50 transition hover:bg-white/10">
                {copied ? <Check size={12} className="text-lime-300" /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy name'}
              </button>
            </div>
          </div>
        ) : (
          <div className="text-[11px] leading-4 text-emerald-100/45">Click any branch or leaf in the viewport — or a row above — to inspect its bone. Every bone is named <span className="font-mono text-emerald-200">Kind_L&lt;level&gt;_B&lt;branch&gt;_S&lt;segment&gt;</span>.</div>
        )}
      </div>
    </div>
  );
}

// ───────────────────────── Texture maps ─────────────────────────

const canvasCache = new WeakMap<Image2D, HTMLCanvasElement>();
function bitmapFor(img: Image2D): HTMLCanvasElement {
  let c = canvasCache.get(img);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const rgba = toRGBA(img);
  const id = new ImageData(new Uint8ClampedArray(rgba), img.width, img.height);
  c.getContext('2d')!.putImageData(id, 0, 0);
  canvasCache.set(img, c);
  return c;
}

function ImageCanvas({ img, size, tile = 1, className }: { img: Image2D; size: number; tile?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext('2d')!;
    const px = size * (window.devicePixelRatio > 1 ? 2 : 1);
    cv.width = px;
    cv.height = px;
    ctx.clearRect(0, 0, px, px);
    ctx.imageSmoothingQuality = 'high';
    const src = bitmapFor(img);
    const t = Math.max(1, tile);
    for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) ctx.drawImage(src, (x * px) / t, (y * px) / t, px / t, px / t);
  }, [img, size, tile]);
  return <canvas ref={ref} className={className} style={{ width: size, height: size }} />;
}

interface MapDef { id: string; label: string; img: Image2D; note: string; alpha?: boolean }

function MapsPanel({ bark, leaf, onExport, exporting }: { bark: BarkTextures | null; leaf: LeafTextures | null; onExport: (f: ExportFormat) => void; exporting: ExportFormat | null }) {
  const [set, setSet] = useState<'bark' | 'leaf'>('bark');
  const [sel, setSel] = useState('albedo');
  const [tile, setTile] = useState(1);
  const maps: MapDef[] = useMemo(() => {
    if (set === 'bark' && bark) return [
      { id: 'albedo', label: 'Albedo', img: bark.albedo, note: 'sRGB base colour' },
      { id: 'normal', label: 'Normal', img: bark.normal, note: 'Tangent space · OpenGL' },
      { id: 'height', label: 'Depth / Height', img: bark.height, note: 'Displacement source' },
      { id: 'ao', label: 'Ambient occlusion', img: bark.ao, note: 'Cavity AO' },
      { id: 'rough', label: 'Roughness', img: bark.roughness, note: 'Linear' },
      { id: 'orm', label: 'ORM packed', img: bark.orm, note: 'R=AO G=Rough B=Metal' },
    ];
    if (set === 'leaf' && leaf) return [
      { id: 'albedo', label: 'Albedo + alpha', img: leaf.albedo, note: 'RGBA cut-out atlas', alpha: true },
      { id: 'normal', label: 'Normal', img: leaf.normal, note: 'Tangent space · OpenGL' },
      { id: 'height', label: 'Depth / Height', img: leaf.height, note: 'Veins & surface relief' },
      { id: 'opacity', label: 'Opacity mask', img: leaf.opacity, note: 'Alpha as greyscale' },
      { id: 'orm', label: 'ORM packed', img: leaf.orm, note: 'R=AO G=Rough B=Metal' },
    ];
    return [];
  }, [set, bark, leaf]);
  const cur = maps.find((m) => m.id === sel) ?? maps[0];
  const name = (m: MapDef) => `${set}_${m.id}.png`;
  return (
    <div className="scroll h-full overflow-y-auto p-3">
      <div className="mb-3 flex items-center justify-between">
        <Segmented value={set} onChange={(v) => { setSet(v); setSel('albedo'); }} options={[{ value: 'bark', label: 'Bark' }, { value: 'leaf', label: 'Leaf atlas' }]} />
        <button type="button" onClick={() => onExport('textures')} disabled={!!exporting} className="flex items-center gap-1 rounded-lg bg-gradient-to-br from-emerald-400 to-lime-400 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-950 transition hover:brightness-110 disabled:opacity-50">
          <FileArchive size={12} /> All maps .zip
        </button>
      </div>
      {!cur ? (
        <div className="glass flex h-48 items-center justify-center rounded-xl text-xs text-emerald-100/40"><Loader2 size={14} className="mr-2 animate-spin" /> Baking maps…</div>
      ) : (
        <>
          <div className="glass pop overflow-hidden rounded-xl p-2">
            <div className={cn('mx-auto w-fit overflow-hidden rounded-lg', cur.alpha && 'checker')}>
              <ImageCanvas img={cur.img} size={290} tile={set === 'bark' ? tile : 1} />
            </div>
            <div className="mt-2 flex items-center justify-between px-1">
              <div>
                <div className="font-display text-[12px] font-semibold text-emerald-50">{cur.label}</div>
                <div className="text-[10px] text-emerald-100/45">{cur.img.width}×{cur.img.height} · {cur.note}</div>
              </div>
              <div className="flex items-center gap-1.5">
                {set === 'bark' && (
                  <Segmented value={String(tile)} onChange={(v) => setTile(parseInt(v))} options={[{ value: '1', label: '1×' }, { value: '2', label: '2×2' }, { value: '3', label: '3×3' }]} />
                )}
                <button type="button" title="Download PNG" onClick={() => downloadBytes(name(cur), encodePNG(cur.img), 'image/png')} className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-white/5 text-emerald-50 transition hover:bg-white/15"><Download size={13} /></button>
              </div>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {maps.map((m) => (
              <button key={m.id} type="button" onClick={() => setSel(m.id)} className={cn('group overflow-hidden rounded-lg border p-1 text-left transition', cur.id === m.id ? 'border-emerald-400/70 bg-emerald-400/10' : 'border-white/10 bg-white/[0.03] hover:border-white/25')}>
                <div className={cn('overflow-hidden rounded', m.alpha && 'checker')}><ImageCanvas img={m.img} size={92} className="block w-full" /></div>
                <div className="mt-1 truncate px-0.5 text-[10px] text-emerald-100/70">{m.label}</div>
              </button>
            ))}
          </div>
        </>
      )}
      <p className="mt-3 text-[10px] leading-4 text-emerald-100/40">
        Bark tiles seamlessly around the trunk. The leaf atlas packs colour variants side by side; each leaf card samples its own cell, so autumn colour mixes survive every export format.
      </p>
    </div>
  );
}

// ───────────────────────── Export ─────────────────────────

const FORMATS: { id: ExportFormat; name: string; ext: string; tag: string; desc: string; icon: typeof Box; tone: string }[] = [
  { id: 'glb', name: 'GLB', ext: '.glb', tag: 'Real-time', desc: 'Binary glTF 2.0 · skinned meshes, named joint hierarchy, PBR, baked wind clip. Unity, Unreal, Godot, Blender, three.js.', icon: Box, tone: 'from-emerald-400/25 to-emerald-400/5' },
  { id: 'gltf', name: 'glTF', ext: '.gltf + .bin', tag: 'Real-time', desc: 'Separate JSON, binary buffer and PNG textures (zip). Easy to hand-edit or stream.', icon: Package, tone: 'from-teal-400/25 to-teal-400/5' },
  { id: 'fbx', name: 'FBX', ext: '.fbx', tag: 'Real-time', desc: 'Binary FBX 7.4 · LimbNode skeleton, skin clusters, bind pose, embedded textures, animation stack. Maya, Max, Unreal, Unity.', icon: FileBox, tone: 'from-amber-400/25 to-amber-400/5' },
  { id: 'usd', name: 'USD', ext: '.usd + textures', tag: 'VFX', desc: 'UsdSkel skeleton + SkelAnimation + UsdPreviewSurface (zip). Houdini, Omniverse, Blender, usdview.', icon: Workflow, tone: 'from-sky-400/25 to-sky-400/5' },
  { id: 'usdz', name: 'USDZ', ext: '.usdz', tag: 'VFX', desc: 'Single-file aligned USD package for Apple Quick Look, Reality Composer and Omniverse.', icon: Package, tone: 'from-indigo-400/25 to-indigo-400/5' },
  { id: 'obj', name: 'OBJ', ext: '.obj + .mtl', tag: 'Static', desc: 'Per-branch groups, MTL with PBR maps, plus a skeleton JSON sidecar (OBJ itself cannot hold a rig).', icon: Box, tone: 'from-rose-400/25 to-rose-400/5' },
  { id: 'textures', name: 'Texture pack', ext: '.zip', tag: 'Maps', desc: 'BaseColor, Normal, Height/Depth, AO, Roughness, ORM and Opacity PNGs for bark and leaf.', icon: ImageIcon, tone: 'from-lime-400/25 to-lime-400/5' },
  { id: 'all', name: 'Everything', ext: '.zip', tag: 'All', desc: 'GLB + glTF + FBX + USD + OBJ + textures in one organised archive.', icon: FileArchive, tone: 'from-fuchsia-400/25 to-fuchsia-400/5' },
];

function ExportPanel(props: {
  model: TreeModel | null; settings: ExportSettings; setSettings: (s: ExportSettings) => void;
  onExport: (f: ExportFormat) => void; exporting: ExportFormat | null; last: { name: string; size: number; ms: number } | null; error: string | null;
}) {
  const { model, settings, setSettings, onExport, exporting, last, error } = props;
  const set = <K extends keyof ExportSettings>(k: K, v: ExportSettings[K]) => setSettings({ ...settings, [k]: v });
  return (
    <div className="scroll h-full overflow-y-auto p-3">
      <div className="glass mb-3 rounded-xl p-3">
        <div className="mb-1 flex items-center gap-1.5 font-display text-[12px] font-semibold text-emerald-50"><Film size={14} className="text-lime-300" /> Export options</div>
        <Toggle label="Include textures" value={settings.includeTextures} onChange={(v) => set('includeTextures', v)} small />
        <Toggle label="Bake wind animation clip (seamless loop)" value={settings.includeAnimation} onChange={(v) => set('includeAnimation', v)} small />
        <Toggle label="Embed textures inside FBX" value={settings.embedFbxTextures} onChange={(v) => set('embedFbxTextures', v)} small hint="Off = FBX is zipped together with a textures folder" />
        <div className="grid grid-cols-2 gap-2">
          <SelectField label="Animation rate" value={settings.fps} onChange={(v) => set('fps', Number(v))} options={[{ value: 12, label: '12 fps' }, { value: 24, label: '24 fps' }, { value: 30, label: '30 fps' }, { value: 60, label: '60 fps' }]} />
          <SelectField label="Normal maps (FBX / OBJ)" value={settings.normalConvention} onChange={(v) => set('normalConvention', v as ExportSettings['normalConvention'])} options={[{ value: 'opengl', label: 'OpenGL (+Y)' }, { value: 'directx', label: 'DirectX (−Y)' }]} />
        </div>
        <button type="button" onClick={() => setSettings({ ...DEFAULT_EXPORT })} className="mt-1 text-[10px] text-emerald-100/40 underline-offset-2 hover:text-emerald-100 hover:underline">Reset options</button>
      </div>

      {model && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          <Chip>{model.stats.bones.toLocaleString()} bones</Chip>
          <Chip tone="sky">{model.stats.triangles.toLocaleString()} tris</Chip>
          <Chip tone="amber">{settings.includeAnimation ? 'clip baked' : 'no clip'}</Chip>
          <Chip tone="rose">Y-up · metres</Chip>
        </div>
      )}

      <div className="space-y-2">
        {FORMATS.map((f) => {
          const Icon = f.icon;
          const busy = exporting === f.id;
          return (
            <div key={f.id} className={cn('relative overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br p-3 transition hover:border-white/25', f.tone)}>
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-black/30"><Icon size={18} className="text-emerald-100" /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-[14px] font-bold text-white">{f.name}</span>
                    <span className="font-mono text-[10px] text-emerald-100/60">{f.ext}</span>
                    <span className="ml-auto rounded bg-black/30 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-200/80">{f.tag}</span>
                  </div>
                  <p className="mt-0.5 text-[10.5px] leading-4 text-emerald-50/60">{f.desc}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={!model || !!exporting}
                onClick={() => onExport(f.id)}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-black/40 py-2 text-[12px] font-semibold text-emerald-50 ring-1 ring-white/10 transition hover:bg-emerald-400 hover:text-emerald-950 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-black/40 disabled:hover:text-emerald-50"
              >
                {busy ? <><Loader2 size={14} className="animate-spin" /> Building…</> : <><Download size={14} /> Export {f.name}</>}
              </button>
            </div>
          );
        })}
      </div>

      {last && (
        <div className="pop mt-3 flex items-center gap-2 rounded-lg border border-lime-400/30 bg-lime-400/10 px-3 py-2 text-[11px] text-lime-100">
          <Check size={14} className="shrink-0" />
          <span className="truncate font-mono">{last.name}</span>
          <span className="ml-auto shrink-0 text-lime-200/70">{(last.size / 1048576).toFixed(2)} MB · {(last.ms / 1000).toFixed(1)}s</span>
        </div>
      )}
      {error && <div className="mt-3 rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-[11px] text-rose-200">{error}</div>}
    </div>
  );
}

// ───────────────────────── container ─────────────────────────

export function RightPanel(props: {
  tab: RightTab; setTab: (t: RightTab) => void; model: TreeModel | null; bark: BarkTextures | null; leaf: LeafTextures | null;
  selected: number | null; onSelect: (i: number) => void; onFocus: () => void;
  exportSettings: ExportSettings; setExportSettings: (s: ExportSettings) => void; onExport: (f: ExportFormat) => void;
  exporting: ExportFormat | null; last: { name: string; size: number; ms: number } | null; error: string | null;
}) {
  const { tab, setTab } = props;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1 border-b border-white/[0.06] p-2">
        <Segmented
          className="w-full [&>button]:flex-1"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'rig', label: <span className="flex items-center justify-center gap-1"><Bone size={12} /> Skeleton</span> },
            { value: 'maps', label: <span className="flex items-center justify-center gap-1"><ImageIcon size={12} /> Maps</span> },
            { value: 'export', label: <span className="flex items-center justify-center gap-1"><Download size={12} /> Export</span> },
          ]}
        />
      </div>
      <div className="min-h-0 flex-1">
        {tab === 'rig' && <RigPanel model={props.model} selected={props.selected} onSelect={props.onSelect} onFocus={props.onFocus} />}
        {tab === 'maps' && <MapsPanel bark={props.bark} leaf={props.leaf} onExport={props.onExport} exporting={props.exporting} />}
        {tab === 'export' && <ExportPanel model={props.model} settings={props.exportSettings} setSettings={props.setExportSettings} onExport={props.onExport} exporting={props.exporting} last={props.last} error={props.error} />}
      </div>
    </div>
  );
}
