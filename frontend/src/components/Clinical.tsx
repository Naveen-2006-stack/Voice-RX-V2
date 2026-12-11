'use client';

import { AlertTriangle, ArrowDown, ArrowUp, Check, Minus, Plus, ShieldAlert, X } from 'lucide-react';
import { useState } from 'react';
import { STATUS_LABEL, vitalTiles, type VitalStatus } from '@/lib/format';
import type { SafetyAlert, Vitals } from '@/lib/types';
import { cn } from '@/lib/utils';

const STATUS_STYLE: Record<VitalStatus, string> = {
  normal: 'bg-success-soft text-success',
  low: 'bg-warning-soft text-warning',
  elevated: 'bg-warning-soft text-warning',
  high: 'bg-danger-soft text-danger',
};

export function VitalsGrid({ vitals }: { vitals: Vitals | null }) {
  const tiles = vitalTiles(vitals);
  if (tiles.length === 0) {
    return <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">No vitals were mentioned in this dictation.</p>;
  }
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {tiles.map((t) => {
        const Icon = t.status === 'low' ? ArrowDown : t.status === 'high' || t.status === 'elevated' ? ArrowUp : t.status === 'normal' ? Check : Minus;
        return (
          <li key={t.key} className="card p-3">
            <p className="text-xs text-muted-foreground">{t.label}</p>
            <p className="mt-1 flex items-baseline gap-1">
              <span className="whitespace-nowrap text-2xl font-semibold tabular-nums tracking-tight">{t.value}</span>
              <span className="text-xs text-muted-foreground">{t.unit}</span>
            </p>
            {t.status && (
              <span className={cn('mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium', STATUS_STYLE[t.status])}>
                <Icon className="h-3 w-3" aria-hidden /> {STATUS_LABEL[t.status]}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function ChipEditor({
  label, items, onChange, placeholder, readOnly,
}: { label: string; items: string[]; onChange?: (items: string[]) => void; placeholder: string; readOnly?: boolean }) {
  const [val, setVal] = useState('');
  const id = `chip-${label.replace(/\s+/g, '-').toLowerCase()}`;
  const add = () => {
    const v = val.trim();
    if (v && onChange && !items.includes(v)) onChange([...items, v]);
    setVal('');
  };
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="flex flex-wrap gap-2">
        {items.length === 0 && readOnly && <span className="text-sm text-muted-foreground">None</span>}
        {items.map((it) => (
          <span key={it} className="chip">
            {it}
            {!readOnly && (
              <button className="-mr-1 rounded-full p-0.5 text-muted-foreground hover:bg-border hover:text-foreground" onClick={() => onChange?.(items.filter((x) => x !== it))} aria-label={`Remove ${it}`}>
                <X className="h-3 w-3" />
              </button>
            )}
          </span>
        ))}
      </div>
      {!readOnly && (
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input id={id} className="field" value={val} onChange={(e) => setVal(e.target.value)} placeholder={placeholder} />
          <button type="submit" className="btn px-3" aria-label={`Add ${label.toLowerCase()}`} disabled={!val.trim()}><Plus className="h-4 w-4" /></button>
        </form>
      )}
    </div>
  );
}

export function NotesField({ label, value, onChange, readOnly }: { label: string; value: string; onChange?: (v: string) => void; readOnly?: boolean }) {
  const id = `note-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      {readOnly ? (
        <p className="min-h-[2.25rem] whitespace-pre-wrap text-sm">{value || <span className="text-muted-foreground">None</span>}</p>
      ) : (
        <textarea id={id} rows={2} className="field resize-y" value={value} onChange={(e) => onChange?.(e.target.value)} placeholder={`Add ${label.toLowerCase()}…`} />
      )}
    </div>
  );
}

export function ReviewBanner({ confidence, warnings: allWarnings }: { confidence: number | null; warnings: string[] }) {
  // Storage notices (e.g. Supabase not configured) are not clinical issues: show them quietly.
  const isStorage = (w: string) => /^persistence/i.test(w);
  const warnings = allWarnings.filter((w) => !isStorage(w));
  const storageNotes = allWarnings.filter(isStorage);
  const needs = (confidence !== null && confidence < 0.5) || warnings.length > 0;
  if (!needs) {
    return storageNotes.length > 0 ? (
      <p className="text-xs text-muted-foreground">{storageNotes.join(' · ')}. The draft is kept in this browser.</p>
    ) : null;
  }
  return (
    <div role="alert" className="rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm text-warning">
      <div className="flex gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div>
          <p className="font-semibold">Needs review{confidence !== null && confidence < 0.5 ? ' · low AI confidence' : ''}</p>
          {warnings.length > 0 && (
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}
          {warnings.length === 0 && <p className="mt-0.5">The extraction may be incomplete. Check every field against the transcript.</p>}
        </div>
      </div>
    </div>
  );
}

export function ConfidenceMeter({ value }: { value: number }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  const tone = value < 0.5 ? 'bg-danger' : value < 0.8 ? 'bg-warning' : 'bg-success';
  return (
    <div className="flex items-center gap-2" title="Model-reported confidence">
      <span className="text-xs text-muted-foreground">AI confidence</span>
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted" role="img" aria-label={`AI confidence ${pct} percent`}>
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs font-medium tabular-nums">{pct}%</span>
    </div>
  );
}

export function SafetyAlerts({
  alerts, acknowledged, onToggle,
}: { alerts: SafetyAlert[]; acknowledged: string[]; onToggle: (id: string) => void }) {
  if (alerts.length === 0) return null;
  return (
    <section aria-label="Safety alerts" className="rounded-xl border border-danger/30 bg-danger-soft p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-danger"><ShieldAlert className="h-4 w-4" aria-hidden /> Safety alerts ({alerts.length})</h3>
      <p className="mt-0.5 text-xs text-danger/80">Signing is blocked until each alert is acknowledged or the medication is changed.</p>
      <ul className="mt-3 space-y-2">
        {alerts.map((a) => {
          const acked = acknowledged.includes(a.id);
          return (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card p-3 text-sm text-foreground">
              <div className="min-w-0 flex-1">
                <span className="mr-2 text-[11px] font-semibold uppercase tracking-wide text-danger">{a.kind === 'allergy' ? 'Allergy conflict' : 'Duplicate'}</span>
                {a.message}
              </div>
              <button className={cn('btn btn-sm', acked && 'border-success/40 text-success')} aria-pressed={acked} onClick={() => onToggle(a.id)}>
                {acked ? <><Check className="h-3.5 w-3.5" /> Acknowledged</> : 'Acknowledge'}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
