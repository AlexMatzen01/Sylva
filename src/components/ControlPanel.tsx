import { useRef, type ReactNode } from 'react';
import {
  Activity, Bone, Cloud, Dices, GitBranch, Hexagon, Layers, Leaf, Mountain, Move3d, Palette, RotateCw, Save, Shuffle, Spline, Sprout,
  TreeDeciduous, Upload, Wind, Trees, Sparkles, type LucideIcon,
} from 'lucide-react';
import { DEFAULTS, PRESETS, SECTIONS, type Field, type Params } from '@/lib/params';
import { ColorField, Section, SelectField, SeedField, Slider, TextField, Toggle } from './ui';
import { cn } from '@/utils/cn';

const ICONS: Record<string, LucideIcon> = {
  Sprout, TreeDeciduous, Mountain, Cloud, Shrub: Sprout, Hexagon, GitBranch, Leaf, Spline, Move3d, Palette, Layers, Wind, Bone,
};

export type Tab = 'species' | 'structure' | 'branches' | 'foliage' | 'bark' | 'motion';

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'species', label: 'Species', icon: Trees },
  { id: 'structure', label: 'Trunk', icon: TreeDeciduous },
  { id: 'branches', label: 'Branches', icon: GitBranch },
  { id: 'foliage', label: 'Foliage', icon: Leaf },
  { id: 'bark', label: 'Bark', icon: Layers },
  { id: 'motion', label: 'Motion', icon: Wind },
];

interface Props {
  tab: Tab;
  setTab: (t: Tab) => void;
  params: Params;
  presetId: string;
  setParam: (key: keyof Params, v: Params[keyof Params]) => void;
  applyPreset: (id: string) => void;
  mutate: () => void;
  reset: () => void;
  savePreset: () => void;
  loadPreset: (file: File) => void;
}

function renderField(f: Field, p: Params, set: Props['setParam']): ReactNode {
  if ('show' in f && f.show && !f.show(p)) return null;
  const key = String(f.key);
  switch (f.kind) {
    case 'range':
      return (
        <Slider key={key} label={f.label} value={p[f.key] as number} min={f.min} max={f.max} step={f.step} unit={f.unit} hint={f.hint}
          def={DEFAULTS[f.key] as number} onChange={(v) => set(f.key, v)} />
      );
    case 'select':
      return <SelectField key={key} label={f.label} hint={f.hint} value={p[f.key] as string | number} options={f.options as { value: string | number; label: string }[]} onChange={(v) => set(f.key, v as never)} />;
    case 'color':
      return <ColorField key={key} label={f.label} value={p[f.key] as string} onChange={(v) => set(f.key, v)} />;
    case 'toggle':
      return <Toggle key={key} label={f.label} hint={f.hint} value={p[f.key] as boolean} onChange={(v) => set(f.key, v)} />;
    case 'text':
      return <TextField key={key} label={f.label} hint={f.hint} value={p[f.key] as string} onChange={(v) => set(f.key, v)} />;
    case 'seed':
      return <SeedField key={key} label={f.label} value={p[f.key] as number} onChange={(v) => set(f.key, v)} />;
  }
}

export function ControlPanel(props: Props) {
  const { tab, setTab, params, presetId, setParam, applyPreset, mutate, reset, savePreset, loadPreset } = props;
  const fileRef = useRef<HTMLInputElement>(null);
  const sections = SECTIONS.filter((s) => s.tab === tab && (!s.show || s.show(params)));
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid grid-cols-6 gap-0.5 border-b border-white/[0.06] px-2 pb-2 pt-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                'group flex flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-[9.5px] font-medium tracking-wide transition',
                active ? 'bg-gradient-to-b from-emerald-400/20 to-emerald-400/5 text-emerald-200 shadow-[inset_0_0_0_1px_rgba(52,211,153,.35)]' : 'text-emerald-100/50 hover:bg-white/5 hover:text-emerald-100',
              )}
            >
              <Icon size={15} className={cn('transition', active && 'drop-shadow-[0_0_6px_rgba(52,211,153,.7)]')} />
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto px-2.5 py-2.5">
        {tab === 'species' && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {PRESETS.map((pr) => (
                <button
                  key={pr.id}
                  type="button"
                  onClick={() => applyPreset(pr.id)}
                  className={cn(
                    'group relative overflow-hidden rounded-xl border p-2.5 text-left transition',
                    presetId === pr.id ? 'border-emerald-400/60 bg-emerald-400/10 shadow-[0_0_24px_-6px_rgba(52,211,153,.5)]' : 'border-white/8 bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]',
                  )}
                >
                  <div className="mb-2 h-7 rounded-md" style={{ background: `linear-gradient(115deg, ${pr.swatch[0]}, ${pr.swatch[1]})` }} />
                  <div className="font-display text-[12px] font-semibold text-emerald-50">{pr.name}</div>
                  <div className="text-[10px] leading-3.5 text-emerald-100/45">{pr.blurb}</div>
                </button>
              ))}
            </div>
            <div className="glass rounded-xl p-3">
              <div className="mb-2 flex items-center gap-1.5 font-display text-[12px] font-semibold text-emerald-50"><Sparkles size={14} className="text-lime-300" /> Genetics</div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={mutate} className="flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-br from-emerald-400 to-lime-400 px-2 py-2 text-[11px] font-semibold text-emerald-950 transition hover:brightness-110 active:scale-[.97]">
                  <Shuffle size={13} /> Mutate DNA
                </button>
                <button type="button" onClick={() => setParam('seed', Math.floor(Math.random() * 99999))} className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-2 text-[11px] font-medium text-emerald-50 transition hover:bg-white/10 active:scale-[.97]">
                  <Dices size={13} /> New seed
                </button>
                <button type="button" onClick={reset} className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-2 text-[11px] font-medium text-emerald-50 transition hover:bg-white/10 active:scale-[.97]">
                  <RotateCw size={13} /> Reset species
                </button>
                <button type="button" onClick={savePreset} className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-2 text-[11px] font-medium text-emerald-50 transition hover:bg-white/10 active:scale-[.97]">
                  <Save size={13} /> Save .json
                </button>
                <button type="button" onClick={() => fileRef.current?.click()} className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/15 bg-transparent px-2 py-2 text-[11px] font-medium text-emerald-100/70 transition hover:border-emerald-400/50 hover:text-emerald-50">
                  <Upload size={13} /> Load settings .json
                </button>
                <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) loadPreset(f); e.target.value = ''; }} />
              </div>
              <p className="mt-2 text-[10px] leading-4 text-emerald-100/40">
                Every slider supports typing exact values · double-click a slider label to reset it to the default.
              </p>
            </div>
            <div className="glass rounded-xl p-3 text-[11px] leading-5 text-emerald-100/55">
              <div className="mb-1 flex items-center gap-1.5 font-display text-[12px] font-semibold text-emerald-50"><Activity size={14} className="text-emerald-300" /> How it works</div>
              Growth is skeleton-first: every branch segment becomes a labelled bone, bark and leaf cards are skinned to those bones, and the same bone solver drives the live wind preview and the baked animation in every export.
            </div>
          </>
        )}

        {tab !== 'species' &&
          sections.map((s) => {
            const Icon = ICONS[s.icon] ?? Sprout;
            return (
              <Section key={s.id} title={s.title} icon={<Icon size={14} />} defaultOpen={!!s.open} badge={s.tab === 'branches' ? `L${s.id.replace('level', '')}` : undefined}>
                {s.fields.map((f) => renderField(f, params, setParam))}
              </Section>
            );
          })}
      </div>
    </div>
  );
}
