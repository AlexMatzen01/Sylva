import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dices, Download, PanelLeft, PanelRight, Orbit } from 'lucide-react';
import { ControlPanel, type Tab } from '@/components/ControlPanel';
import { RightPanel, type RightTab } from '@/components/RightPanel';
import { Viewport } from '@/components/Viewport';
import { BARK_TEX_KEYS, DEFAULTS, LEAF_TEX_KEYS, PRESETS, SECTIONS, mergeParams, sig, type Params } from '@/lib/params';
import { generateTree, type TreeModel } from '@/lib/treeGen';
import { generateBark, generateLeaf, type BarkTextures, type LeafTextures } from '@/lib/textures';
import { buildExport, DEFAULT_EXPORT, type ExportFormat, type ExportSettings } from '@/lib/export';
import { downloadBytes } from '@/lib/export/bytes';
import { DEFAULT_VIEW, type ViewSettings } from '@/lib/viewer';
import type { WindParams } from '@/lib/wind';
import { cn } from '@/utils/cn';

const WIND_KEYS = ['windStrength', 'windDirection', 'loopSeconds', 'windTurbulence', 'windGust', 'trunkSway', 'branchFlex', 'leafFlutter'];
const TEXTURE_ONLY = new Set<string>([
  'barkType', 'barkRes', 'barkCells', 'barkStretch', 'barkDepth', 'barkWarp', 'barkContrast', 'barkRoughness', 'barkColorA', 'barkColorB', 'barkColorC',
  'barkMoss', 'mossColor', 'barkVariation', 'barkAO', 'barkSeed', 'leafShape', 'leafRes', 'leafLobes', 'leafSerration', 'leafTipSharp', 'leafVein',
  'leafColorBase', 'leafColorTip', 'leafColorVein', 'leafNormalStrength', 'leafRoughness', 'autumn',
]);
const EXCLUDED = new Set<string>([...WIND_KEYS, ...TEXTURE_ONLY]);

const geomSig = (p: Params) =>
  (Object.keys(p) as (keyof Params)[]).filter((k) => !EXCLUDED.has(k as string)).map((k) => `${String(k)}:${String(p[k])}`).join('|');

function Logo() {
  return (
    <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 via-emerald-500 to-lime-400 shadow-[0_0_24px_-4px_rgba(52,211,153,.8)]">
      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#052e1a" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 21v-7" />
        <path d="M12 14c-3.6 0-6-2.4-6-5.6C6 5.6 8.6 3 12 3s6 2.6 6 5.4c0 3.2-2.4 5.6-6 5.6Z" />
        <path d="M12 12 9 9.5M12 10.5l3-2.5M12 14l-2.5 2.2M12 15.5l2.5 1.7" />
      </svg>
    </div>
  );
}

export default function App() {
  const [params, setParams] = useState<Params>(DEFAULTS);
  const [presetId, setPresetId] = useState('oak');
  const [view, setViewState] = useState<ViewSettings>(DEFAULT_VIEW);
  const [exportSettings, setExportSettings] = useState<ExportSettings>(DEFAULT_EXPORT);
  const [model, setModel] = useState<TreeModel | null>(null);
  const [bark, setBark] = useState<BarkTextures | null>(null);
  const [leaf, setLeaf] = useState<LeafTextures | null>(null);
  const [genMs, setGenMs] = useState(0);
  const [bakes, setBakes] = useState<string[]>([]);
  const [tab, setTab] = useState<Tab>('species');
  const [rightTab, setRightTab] = useState<RightTab>('rig');
  const [selected, setSelected] = useState<number | null>(null);
  const [frameTick, setFrameTick] = useState(0);
  const [focusTick, setFocusTick] = useState(0);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [last, setLast] = useState<{ name: string; size: number; ms: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pane, setPane] = useState<'controls' | 'view' | 'right'>('view');

  const paramsRef = useRef(params);
  paramsRef.current = params;

  const setParam = useCallback((key: keyof Params, v: Params[keyof Params]) => {
    setParams((p) => ({ ...p, [key]: v }) as Params);
  }, []);
  const setView = useCallback((v: Partial<ViewSettings>) => setViewState((s) => ({ ...s, ...v })), []);

  // ── geometry + skeleton ──
  const gsig = geomSig(params);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const t0 = performance.now();
        const m = generateTree(paramsRef.current);
        setGenMs(performance.now() - t0);
        setModel(m);
        setError(null);
      } catch (e) {
        setError(`Generation failed: ${(e as Error).message}`);
      }
    }, 55);
    return () => clearTimeout(t);
  }, [gsig]);

  // ── textures ──
  const bake = useCallback((label: string, fn: () => void) => {
    setBakes((b) => [...b, label]);
    setTimeout(() => {
      try { fn(); } catch (e) { setError(`Texture bake failed: ${(e as Error).message}`); }
      setBakes((b) => { const i = b.indexOf(label); return i < 0 ? b : [...b.slice(0, i), ...b.slice(i + 1)]; });
    }, 24);
  }, []);
  const barkSig = sig(params, BARK_TEX_KEYS);
  useEffect(() => {
    const t = setTimeout(() => bake('Baking bark maps…', () => setBark(generateBark(paramsRef.current))), 220);
    return () => clearTimeout(t);
  }, [barkSig, bake]);
  const leafSig = sig(params, LEAF_TEX_KEYS);
  useEffect(() => {
    const t = setTimeout(() => bake('Baking leaf atlas…', () => setLeaf(generateLeaf(paramsRef.current))), 220);
    return () => clearTimeout(t);
  }, [leafSig, bake]);

  const wind = useMemo<WindParams>(() => ({
    windStrength: params.windStrength, windDirection: params.windDirection, loopSeconds: params.loopSeconds, windTurbulence: params.windTurbulence,
    windGust: params.windGust, trunkSway: params.trunkSway, branchFlex: params.branchFlex, leafFlutter: params.leafFlutter,
  }), [params.windStrength, params.windDirection, params.loopSeconds, params.windTurbulence, params.windGust, params.trunkSway, params.branchFlex, params.leafFlutter]);

  // ── actions ──
  const applyPreset = useCallback((id: string) => {
    const pr = PRESETS.find((p) => p.id === id);
    if (!pr) return;
    setParams((p) => ({ ...mergeParams(pr.params), assetName: p.assetName, ...Object.fromEntries(WIND_KEYS.map((k) => [k, p[k as keyof Params]])) }) as Params);
    setPresetId(id);
    setSelected(null);
    setTimeout(() => setFrameTick((t) => t + 1), 200);
  }, []);

  const mutate = useCallback(() => {
    setParams((p) => {
      const next = { ...p } as Record<string, unknown>;
      for (const s of SECTIONS) {
        if (s.tab !== 'structure' && s.tab !== 'branches' && s.tab !== 'foliage') continue;
        for (const f of s.fields) {
          if (f.kind !== 'range') continue;
          const key = String(f.key);
          if (['levels', 'seed', 'leafMaxCount', 'radialSegments', 'meshSubdiv', 'minBranchRadius', 'leafSegsU', 'leafSegsV', 'leafMinLevel', 'trunkSegments'].includes(key) || key.endsWith('_segments') || key.endsWith('_whorl')) continue;
          const cur = p[f.key] as number;
          const span = f.max - f.min;
          let v = cur + (Math.random() * 2 - 1) * span * 0.07;
          v = Math.min(f.max, Math.max(f.min, v));
          v = Math.round(v / f.step) * f.step;
          next[key] = +v.toFixed(4);
        }
      }
      next.seed = Math.floor(Math.random() * 99999);
      return next as unknown as Params;
    });
  }, []);

  const reset = useCallback(() => applyPreset(presetId), [applyPreset, presetId]);

  const savePreset = useCallback(() => {
    const blob = JSON.stringify({ format: 'sylva-tree', version: 1, params: paramsRef.current }, null, 2);
    downloadBytes(`${paramsRef.current.assetName || 'tree'}_settings.json`, blob, 'application/json');
  }, []);
  const loadPreset = useCallback((file: File) => {
    file.text().then((t) => {
      try {
        const j = JSON.parse(t);
        const src = (j.params ?? j) as Partial<Params>;
        setParams(mergeParams(src));
        setPresetId('');
        setTimeout(() => setFrameTick((x) => x + 1), 200);
      } catch {
        setError('That file is not a valid Sylva settings JSON.');
      }
    });
  }, []);

  const onPick = useCallback((b: number) => {
    setSelected(b);
    setRightTab('rig');
  }, []);

  const doExport = useCallback((fmt: ExportFormat) => {
    if (!model) return;
    const needsTex = exportSettings.includeTextures;
    if (needsTex && (!bark || (model.stats.leaves > 0 && !leaf))) {
      setError('Textures are still baking — try again in a moment.');
      return;
    }
    if (needsTex && bakes.length) {
      setError('Textures are still baking — try again in a moment.');
      return;
    }
    setExporting(fmt);
    setError(null);
    setTimeout(() => {
      try {
        const t0 = performance.now();
        const files = buildExport(fmt, { model, bark: bark!, leaf: model.stats.leaves > 0 ? leaf : null, wind, settings: exportSettings });
        let total = 0;
        for (const f of files) {
          downloadBytes(f.name, f.data, f.mime);
          total += typeof f.data === 'string' ? f.data.length : f.data.length;
        }
        setLast({ name: files.map((f) => f.name).join(', '), size: total, ms: performance.now() - t0 });
      } catch (e) {
        console.error(e);
        setError(`Export failed: ${(e as Error).message}`);
      } finally {
        setExporting(null);
      }
    }, 60);
  }, [model, bark, leaf, wind, exportSettings, bakes.length]);

  const busy = bakes.length ? bakes[bakes.length - 1] : null;

  return (
    <div className="app-bg flex h-full flex-col text-[13px]">
      <header className="flex items-center gap-3 border-b border-white/[0.07] px-4 py-2.5">
        <Logo />
        <div className="leading-tight">
          <div className="font-display text-[17px] font-bold tracking-[0.12em] text-white">SYLVA</div>
          <div className="text-[10.5px] tracking-wide text-emerald-200/50">Procedural tree &amp; foliage forge · rigged for real-time and VFX</div>
        </div>
        <div className="ml-4 hidden items-center gap-1.5 xl:flex">
          {['GLB', 'glTF', 'FBX', 'USD', 'USDZ', 'OBJ'].map((f) => (
            <span key={f} className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-emerald-200/70">{f}</span>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="hidden items-center gap-2 text-[11px] text-emerald-100/50 md:flex">
            <span className={cn('h-2 w-2 rounded-full', bakes.length ? 'animate-pulse bg-amber-400' : 'bg-emerald-400')} />
            {bakes.length ? 'baking…' : `ready · ${genMs.toFixed(0)} ms`}
          </div>
          <button type="button" onClick={() => setParam('seed', Math.floor(Math.random() * 99999))} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[12px] font-medium text-emerald-50 transition hover:bg-white/10 active:scale-95">
            <Dices size={14} /> <span className="hidden sm:inline">Reseed</span>
          </button>
          <button type="button" onClick={() => { setRightTab('export'); setPane('right'); }} className="flex items-center gap-1.5 rounded-lg bg-gradient-to-br from-emerald-400 to-lime-400 px-3.5 py-1.5 text-[12px] font-semibold text-emerald-950 shadow-[0_0_24px_-6px_rgba(163,230,53,.8)] transition hover:brightness-110 active:scale-95">
            <Download size={14} /> Export
          </button>
        </div>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-[336px_minmax(0,1fr)_368px]">
        <aside className={cn('glass min-h-0 overflow-hidden rounded-2xl lg:block', pane === 'controls' ? 'block' : 'hidden')}>
          <ControlPanel tab={tab} setTab={setTab} params={params} presetId={presetId} setParam={setParam} applyPreset={applyPreset} mutate={mutate} reset={reset} savePreset={savePreset} loadPreset={loadPreset} />
        </aside>
        <section className={cn('min-h-0 lg:block', pane === 'view' ? 'block' : 'hidden')}>
          <Viewport
            model={model} bark={bark} leaf={leaf} view={view} setView={setView} wind={wind} frameTick={frameTick}
            selected={selected} focusTick={focusTick} onPick={onPick} busy={busy}
          />
        </section>
        <aside className={cn('glass min-h-0 overflow-hidden rounded-2xl lg:block', pane === 'right' ? 'block' : 'hidden')}>
          <RightPanel
            tab={rightTab} setTab={setRightTab} model={model} bark={bark} leaf={leaf} selected={selected}
            onSelect={(i) => { setSelected(i); setFocusTick((t) => t + 1); }} onFocus={() => setFocusTick((t) => t + 1)}
            exportSettings={exportSettings} setExportSettings={setExportSettings} onExport={doExport} exporting={exporting} last={last} error={error}
          />
        </aside>
      </main>

      {error && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2">
          <div className="pointer-events-auto pop flex items-center gap-3 rounded-xl border border-rose-400/30 bg-rose-950/80 px-4 py-2.5 text-[12px] text-rose-100 shadow-2xl backdrop-blur">
            {error}
            <button type="button" className="text-rose-200/70 hover:text-white" onClick={() => setError(null)}>dismiss</button>
          </div>
        </div>
      )}

      <nav className="grid grid-cols-3 border-t border-white/10 bg-black/40 lg:hidden">
        {([['controls', 'Controls', PanelLeft], ['view', 'Viewport', Orbit], ['right', 'Rig · Maps · Export', PanelRight]] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setPane(id)} className={cn('flex items-center justify-center gap-1.5 py-2.5 text-[11px]', pane === id ? 'text-emerald-300' : 'text-emerald-100/50')}>
            <Icon size={14} /> {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
