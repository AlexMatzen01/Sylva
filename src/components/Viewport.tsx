import { useEffect, useRef, useState } from 'react';
import { Bone, Camera, Grid3x3, Layers, Lightbulb, Loader2, Maximize2, Pause, Play, Tags, Sun, TriangleAlert, Orbit, Mountain, X } from 'lucide-react';
import { BACKGROUNDS, Viewer, type ViewMode, type ViewSettings } from '@/lib/viewer';
import type { BarkTextures, LeafTextures } from '@/lib/textures';
import type { TreeModel } from '@/lib/treeGen';
import type { WindParams } from '@/lib/wind';
import { Segmented, Slider, Chip } from './ui';
import { cn } from '@/utils/cn';

interface Props {
  model: TreeModel | null;
  bark: BarkTextures | null;
  leaf: LeafTextures | null;
  view: ViewSettings;
  setView: (v: Partial<ViewSettings>) => void;
  wind: WindParams;
  frameTick: number;
  selected: number | null;
  focusTick: number;
  onPick: (bone: number) => void;
  busy: string | null;
}

const MODES: { value: ViewMode; label: string; title: string }[] = [
  { value: 'beauty', label: 'Lit', title: 'Physically based shading' },
  { value: 'albedo', label: 'Albedo', title: 'Base colour only' },
  { value: 'normals', label: 'Normals', title: 'World-space normals (includes normal map)' },
  { value: 'depth', label: 'Depth', title: 'Camera depth, near = white' },
  { value: 'levels', label: 'Rig', title: 'Colour by branch level' },
  { value: 'wire', label: 'Wire', title: 'Wireframe' },
];

function Tool({ active, onClick, title, children }: { active?: boolean; onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cn(
        'flex h-8 w-8 items-center justify-center rounded-lg border transition active:scale-95',
        active ? 'border-emerald-400/60 bg-emerald-400/20 text-emerald-200 shadow-[0_0_14px_-3px_rgba(52,211,153,.7)]' : 'border-white/10 bg-black/40 text-emerald-100/60 hover:border-white/25 hover:text-emerald-50',
      )}
    >
      {children}
    </button>
  );
}

export function Viewport(props: Props) {
  const { model, bark, leaf, view, setView, wind, frameTick, selected, focusTick, onPick, busy } = props;
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const [fps, setFps] = useState(0);
  const [scenePanel, setScenePanel] = useState(false);
  const first = useRef(true);
  const [ctxLost, setCtxLost] = useState(false);

  useEffect(() => {
    let v: Viewer;
    try {
      v = new Viewer(host.current!);
    } catch {
      setCtxLost(true);
      return;
    }
    viewer.current = v;
    v.onFps = (f) => setFps(f);
    v.onPick = (b) => pickRef.current(b);
    return () => {
      v.dispose();
      viewer.current = null;
      first.current = true;
    };
  }, []);

  useEffect(() => {
    if (!model || !viewer.current) return;
    viewer.current.setModel(model);
    if (first.current) {
      viewer.current.frame();
      first.current = false;
    }
  }, [model]);

  useEffect(() => { viewer.current?.setTextures(bark, leaf); }, [bark, leaf]);
  useEffect(() => { viewer.current?.setSettings(view); }, [view]);
  useEffect(() => { viewer.current?.setWind(wind); }, [wind]);
  useEffect(() => { if (frameTick > 0) viewer.current?.frame(); }, [frameTick]);
  useEffect(() => { viewer.current?.setSelected(selected); }, [selected]);
  useEffect(() => { if (selected !== null && focusTick > 0) viewer.current?.focusBone(selected); }, [focusTick]); // eslint-disable-line react-hooks/exhaustive-deps

  const shot = () => {
    const url = viewer.current?.screenshot();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${model?.assetName ?? 'tree'}_render.png`;
    a.click();
  };

  const s = model?.stats;
  const heavy = s && s.bones > 8000;
  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-white/10 shadow-[0_20px_80px_-20px_rgba(0,0,0,.8)]">
      <div ref={host} className="absolute inset-0" />
      {ctxLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-8 text-center text-sm text-emerald-100/70">
          WebGL is unavailable in this browser, so the live viewport can't start. Generation and export still work.
        </div>
      )}

      {/* top-left: view modes */}
      <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
        <Segmented value={view.mode} options={MODES} onChange={(m) => setView({ mode: m })} className="glass-strong" />
      </div>

      {/* top-right: tools */}
      <div className="absolute right-3 top-3 flex items-center gap-1.5">
        <Tool title={view.playWind ? 'Pause wind' : 'Play wind'} active={view.playWind} onClick={() => setView({ playWind: !view.playWind })}>
          {view.playWind ? <Pause size={15} /> : <Play size={15} />}
        </Tool>
        <Tool title="Show skeleton" active={view.showSkeleton} onClick={() => setView({ showSkeleton: !view.showSkeleton })}><Bone size={15} /></Tool>
        <Tool title="Bone labels" active={view.showLabels} onClick={() => setView({ showLabels: !view.showLabels })}><Tags size={15} /></Tool>
        <Tool title="Shadows" active={view.shadows} onClick={() => setView({ shadows: !view.shadows })}><Sun size={15} /></Tool>
        <Tool title="Ground" active={view.ground} onClick={() => setView({ ground: !view.ground })}><Mountain size={15} /></Tool>
        <Tool title="Grid" active={view.grid} onClick={() => setView({ grid: !view.grid })}><Grid3x3 size={15} /></Tool>
        <Tool title="Auto-orbit" active={view.autoRotate} onClick={() => setView({ autoRotate: !view.autoRotate })}><Orbit size={15} /></Tool>
        <div className="mx-0.5 h-5 w-px bg-white/10" />
        <Tool title="Frame tree" onClick={() => viewer.current?.frame()}><Maximize2 size={15} /></Tool>
        <Tool title="Save render (PNG)" onClick={shot}><Camera size={15} /></Tool>
        <Tool title="Scene & lighting" active={scenePanel} onClick={() => setScenePanel((v) => !v)}><Lightbulb size={15} /></Tool>
      </div>

      {view.showLabels && (
        <div className="glass-strong pop absolute right-3 top-14 w-56 rounded-xl p-3">
          <Slider label="Label depth (levels)" value={view.labelLevels} min={0} max={4} step={1} onChange={(v) => setView({ labelLevels: v })} />
          <p className="mt-1 text-[10px] leading-4 text-emerald-100/40">Shows the first bone of every branch up to this level. Use “Show skeleton” for the full rig.</p>
        </div>
      )}

      {scenePanel && (
        <div className="glass-strong pop absolute bottom-14 right-3 w-64 rounded-xl p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-display text-[12px] font-semibold text-emerald-50">Scene & lighting</span>
            <button type="button" onClick={() => setScenePanel(false)} className="text-emerald-100/40 hover:text-emerald-50"><X size={14} /></button>
          </div>
          <div className="mb-2 grid grid-cols-4 gap-1.5">
            {Object.entries(BACKGROUNDS).map(([k, b]) => (
              <button key={k} type="button" title={b.label} onClick={() => setView({ background: k })}
                className={cn('h-8 rounded-md border transition', view.background === k ? 'border-emerald-300 ring-1 ring-emerald-300/60' : 'border-white/10 hover:border-white/30')}
                style={{ background: `linear-gradient(180deg, ${b.top}, ${b.bottom})` }} />
            ))}
          </div>
          <Slider label="Sun azimuth" value={view.sunAzimuth} min={0} max={360} step={1} unit="°" def={40} onChange={(v) => setView({ sunAzimuth: v })} />
          <Slider label="Sun elevation" value={view.sunElevation} min={3} max={89} step={1} unit="°" def={48} onChange={(v) => setView({ sunElevation: v })} />
          <Slider label="Sun intensity" value={view.sunIntensity} min={0} max={8} step={0.05} def={3.2} onChange={(v) => setView({ sunIntensity: v })} />
          <Slider label="Environment" value={view.envIntensity} min={0} max={2.5} step={0.01} def={0.7} onChange={(v) => setView({ envIntensity: v })} />
          <Slider label="Exposure" value={view.exposure} min={0.2} max={3} step={0.01} def={1} onChange={(v) => setView({ exposure: v })} />
          <Slider label="Normal-map strength" value={view.bumpScale} min={0} max={3} step={0.01} def={1} onChange={(v) => setView({ bumpScale: v })} />
          <Slider label="Wind playback speed" value={view.windSpeed} min={0} max={3} step={0.05} def={1} onChange={(v) => setView({ windSpeed: v })} />
        </div>
      )}

      {/* bottom-left: stats */}
      {s && (
        <div className="absolute bottom-3 left-3 flex flex-wrap items-center gap-1.5">
          <Chip><Layers size={10} /> {s.triangles.toLocaleString()} tris</Chip>
          <Chip tone="sky">{s.vertices.toLocaleString()} verts</Chip>
          <Chip tone={heavy ? 'amber' : 'emerald'}><Bone size={10} /> {s.bones.toLocaleString()} bones</Chip>
          <Chip tone="emerald">{s.branches.toLocaleString()} branches</Chip>
          <Chip tone="emerald">{s.leaves.toLocaleString()} leaves</Chip>
          <Chip tone="sky">{s.height.toFixed(1)} m tall</Chip>
          <Chip tone="amber">{fps.toFixed(0)} fps</Chip>
        </div>
      )}
      {heavy && (
        <div className="absolute bottom-12 left-3 flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-950/60 px-2.5 py-1.5 text-[11px] text-amber-200 backdrop-blur">
          <TriangleAlert size={13} /> High bone count — switch Leaf rig to “per cluster” or lower the leaf density for real-time budgets.
        </div>
      )}

      {busy && (
        <div className="pop absolute left-1/2 top-16 -translate-x-1/2">
          <div className="glass-strong relative flex items-center gap-2 overflow-hidden rounded-full px-4 py-2 text-[12px] text-emerald-100">
            <span className="shimmer absolute inset-0" />
            <Loader2 size={14} className="animate-spin text-emerald-300" />
            <span className="relative">{busy}</span>
          </div>
        </div>
      )}
    </div>
  );
}
