import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Dices } from 'lucide-react';
import { cn } from '@/utils/cn';

export function Slider(props: {
  label: string; value: number; min: number; max: number; step: number; unit?: string; hint?: string; def?: number;
  onChange: (v: number) => void; compact?: boolean;
}) {
  const { label, value, min, max, step, unit, hint, def, onChange } = props;
  const dec = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min || 1)) * 100));
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="group py-[3px]" title={hint}>
      <div className="flex items-center justify-between gap-2 text-[11px] leading-4">
        <label
          className="truncate text-emerald-50/70 transition-colors group-hover:text-emerald-50 select-none"
          onDoubleClick={() => def !== undefined && onChange(def)}
          title={def !== undefined ? `${hint ? hint + ' — ' : ''}double-click to reset (${def})` : hint}
        >
          {label}
        </label>
        <div className="flex items-center gap-1 shrink-0">
          <input
            type="number"
            className="num w-[58px] rounded bg-white/[0.04] px-1.5 py-[1px] text-right font-mono text-[11px] text-lime-200 outline-none ring-1 ring-transparent focus:ring-emerald-400/60"
            value={draft ?? value.toFixed(dec)}
            step={step}
            onFocus={() => setDraft(value.toFixed(dec))}
            onChange={(e) => {
              setDraft(e.target.value);
              const v = parseFloat(e.target.value);
              if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
            }}
            onBlur={() => setDraft(null)}
          />
          {unit && <span className="w-4 text-[10px] text-emerald-100/40">{unit}</span>}
        </div>
      </div>
      <input
        type="range"
        className="sl"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--p' as string]: `${pct}%` }}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

export function SelectField<T extends string | number>(props: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; hint?: string;
}) {
  const { label, value, options, onChange, hint } = props;
  return (
    <div className="py-1" title={hint}>
      <div className="mb-1 text-[11px] text-emerald-50/70">{label}</div>
      <select
        className="sel w-full rounded-md border border-white/10 bg-white/[0.04] px-2 py-1.5 pr-6 text-[12px] text-emerald-50 outline-none transition hover:border-emerald-400/40 focus:border-emerald-400/70"
        value={String(value)}
        onChange={(e) => {
          const o = options.find((x) => String(x.value) === e.target.value);
          if (o) onChange(o.value);
        }}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>{o.label}</option>
        ))}
      </select>
      {hint && <div className="mt-1 text-[10px] leading-3.5 text-emerald-100/35">{hint}</div>}
    </div>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1 text-[11px] text-emerald-50/70">
      <span>{label}</span>
      <span className="flex items-center gap-2">
        <span className="font-mono text-[10px] uppercase text-emerald-100/40">{value}</span>
        <span className="relative h-5 w-9 overflow-hidden rounded-md border border-white/20 shadow-inner" style={{ background: value }}>
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </span>
      </span>
    </label>
  );
}

export function Toggle({ label, value, onChange, hint, small }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string; small?: boolean }) {
  return (
    <button
      type="button"
      title={hint}
      onClick={() => onChange(!value)}
      className={cn('flex w-full items-center justify-between gap-3 py-1.5 text-left', small ? 'text-[11px]' : 'text-[12px]')}
    >
      <span className="text-emerald-50/75">{label}</span>
      <span className={cn('relative h-[18px] w-8 shrink-0 rounded-full transition-colors', value ? 'bg-gradient-to-r from-emerald-400 to-lime-400' : 'bg-white/10')}>
        <span className={cn('absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition-all', value ? 'left-[16px]' : 'left-[2px]')} />
      </span>
    </button>
  );
}

export function TextField({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return (
    <div className="py-1">
      <div className="mb-1 text-[11px] text-emerald-50/70">{label}</div>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-white/10 bg-white/[0.04] px-2 py-1.5 font-mono text-[12px] text-lime-100 outline-none focus:border-emerald-400/70"
      />
      {hint && <div className="mt-1 text-[10px] text-emerald-100/35">{hint}</div>}
    </div>
  );
}

export function SeedField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="py-1">
      <div className="mb-1 text-[11px] text-emerald-50/70">{label}</div>
      <div className="flex gap-1.5">
        <input
          type="number"
          value={value}
          onChange={(e) => onChange(Math.max(0, Math.floor(parseFloat(e.target.value) || 0)))}
          className="num min-w-0 flex-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1.5 font-mono text-[12px] text-lime-100 outline-none focus:border-emerald-400/70"
        />
        <button type="button" onClick={() => onChange(Math.max(0, value - 1))} className="rounded-md border border-white/10 bg-white/[0.04] px-2 text-xs text-emerald-100/70 hover:bg-white/10">−</button>
        <button type="button" onClick={() => onChange(value + 1)} className="rounded-md border border-white/10 bg-white/[0.04] px-2 text-xs text-emerald-100/70 hover:bg-white/10">+</button>
        <button
          type="button"
          onClick={() => onChange(Math.floor(Math.random() * 99999))}
          className="flex items-center gap-1 rounded-md bg-gradient-to-br from-emerald-400 to-lime-400 px-2.5 text-xs font-semibold text-emerald-950 transition hover:brightness-110 active:scale-95"
          title="Roll a new random seed"
        >
          <Dices size={14} /> Roll
        </button>
      </div>
    </div>
  );
}

export function Section({ title, icon, children, defaultOpen = false, badge }: { title: string; icon?: ReactNode; children: ReactNode; defaultOpen?: boolean; badge?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number | 'auto'>(defaultOpen ? 'auto' : 0);
  useEffect(() => {
    if (!ref.current) return;
    if (open) {
      setH(ref.current.scrollHeight);
      const t = setTimeout(() => setH('auto'), 220);
      return () => clearTimeout(t);
    }
    setH(ref.current.scrollHeight);
    const r = requestAnimationFrame(() => setH(0));
    return () => cancelAnimationFrame(r);
  }, [open]);
  return (
    <div className="glass overflow-hidden rounded-xl">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition hover:bg-white/[0.03]">
        {icon && <span className="text-emerald-300/80">{icon}</span>}
        <span className="font-display text-[12.5px] font-semibold tracking-wide text-emerald-50">{title}</span>
        {badge && <span className="ml-1 rounded bg-emerald-400/10 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300">{badge}</span>}
        <ChevronDown size={14} className={cn('ml-auto text-emerald-100/40 transition-transform', open && 'rotate-180')} />
      </button>
      <div ref={ref} style={{ height: h === 'auto' ? 'auto' : h, overflow: h === 'auto' ? 'visible' : 'hidden', transition: 'height .2s ease' }}>
        <div className="px-3 pb-3 pt-0.5">{children}</div>
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, className }: { value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn('inline-flex rounded-lg border border-white/10 bg-black/30 p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-md px-2.5 py-1 text-[11px] font-medium transition',
            value === o.value ? 'bg-gradient-to-br from-emerald-400 to-lime-400 text-emerald-950 shadow' : 'text-emerald-100/60 hover:text-emerald-50',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chip({ children, tone = 'emerald' }: { children: ReactNode; tone?: 'emerald' | 'amber' | 'sky' | 'rose' }) {
  const tones = {
    emerald: 'bg-emerald-400/10 text-emerald-300 border-emerald-400/20',
    amber: 'bg-amber-400/10 text-amber-300 border-amber-400/20',
    sky: 'bg-sky-400/10 text-sky-300 border-sky-400/20',
    rose: 'bg-rose-400/10 text-rose-300 border-rose-400/20',
  };
  return <span className={cn('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px]', tones[tone])}>{children}</span>;
}
