'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Check, Pencil, Pill, Plus, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { FREQUENCIES, ROUTES, doseText, durationText, sigText } from '@/lib/format';
import type { FrequencyCode, Medication, SafetyAlert } from '@/lib/types';
import { cn } from '@/lib/utils';

const UNITS = ['mg', 'mcg', 'g', 'ml', 'units', 'IU', 'puffs', 'drops'];
const DURATION_UNITS = ['day', 'week', 'month'];

const toNum = (v: string): number | null => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v));

interface CardProps {
  med: Medication;
  index: number;
  alerts: SafetyAlert[];
  readOnly?: boolean;
  startEditing?: boolean;
  onChange?: (patch: Partial<Medication>) => void;
  onRemove?: () => void;
}

function Field({ label, id, children, className }: { label: string; id: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}</label>
      {children}
    </div>
  );
}

export function MedicationCard({ med, index, alerts, readOnly, startEditing, onChange, onRemove }: CardProps) {
  const [editing, setEditing] = useState(!!startEditing);
  const set = (patch: Partial<Medication>) => onChange?.(patch);
  const p = `med-${med.id}`;
  const hasAlert = alerts.length > 0;

  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.2 }}
      className={cn(
        'card list-none p-4',
        med.confirmed && 'border-success/40',
        hasAlert && !med.confirmed && 'border-danger/40',
      )}
      aria-label={`Medication ${index + 1}: ${med.medicationName || 'unnamed'}`}
    >
      <div className="flex items-start gap-3">
        <div className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', med.confirmed ? 'bg-success-soft text-success' : 'bg-accent-soft text-accent-text')}>
          {med.confirmed ? <Check className="h-4 w-4" aria-hidden /> : <Pill className="h-4 w-4" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h4 className="text-[15px] font-semibold">{med.medicationName || 'Unnamed medication'}</h4>
            {doseText(med) && <span className="chip tabular-nums">{doseText(med)}</span>}
            {med.confirmed && <span className="chip border-success/30 bg-success-soft text-success"><Check className="h-3 w-3" aria-hidden /> Confirmed</span>}
            {hasAlert && <span className="chip border-danger/30 bg-danger-soft text-danger"><AlertTriangle className="h-3 w-3" aria-hidden /> Safety alert</span>}
          </div>
          {!editing && (
            <>
              <p className="mt-1 text-sm">{sigText(med)}</p>
              <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                {durationText(med) && <div className="flex gap-1"><dt>Duration</dt><dd className="font-medium tabular-nums text-foreground">{durationText(med)}</dd></div>}
                {med.quantity !== null && <div className="flex gap-1"><dt>Qty</dt><dd className="font-medium tabular-nums text-foreground">{med.quantity}</dd></div>}
                {med.refills !== null && <div className="flex gap-1"><dt>Refills</dt><dd className="font-medium tabular-nums text-foreground">{med.refills}</dd></div>}
              </dl>
              {med.patientInstructions && <p className="mt-2 text-xs text-muted-foreground">Instructions: {med.patientInstructions}</p>}
              {med.notes && <p className="mt-1 text-xs text-muted-foreground">Notes: {med.notes}</p>}
            </>
          )}
        </div>
      </div>

      {editing && !readOnly && (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-6">
          <Field label="Medication" id={`${p}-name`} className="col-span-2 sm:col-span-3">
            <input id={`${p}-name`} className="field" value={med.medicationName} onChange={(e) => set({ medicationName: e.target.value })} placeholder="e.g. Amoxicillin" />
          </Field>
          <Field label="Dose" id={`${p}-dose`} className="sm:col-span-1">
            <input id={`${p}-dose`} className="field tabular-nums" inputMode="decimal" value={med.dosageValue ?? ''} onChange={(e) => set({ dosageValue: toNum(e.target.value) })} />
          </Field>
          <Field label="Unit" id={`${p}-unit`} className="sm:col-span-2">
            <select id={`${p}-unit`} className="field" value={med.dosageUnit ?? ''} onChange={(e) => set({ dosageUnit: e.target.value || null })}>
              <option value="">-</option>
              {Array.from(new Set([...UNITS, ...(med.dosageUnit ? [med.dosageUnit] : [])])).map((u) => <option key={u}>{u}</option>)}
            </select>
          </Field>
          <Field label="Frequency" id={`${p}-freq`} className="col-span-2 sm:col-span-3">
            <select
              id={`${p}-freq`}
              className="field"
              value={med.frequencyCode ?? ''}
              onChange={(e) => {
                const code = (e.target.value || null) as FrequencyCode | null;
                set({ frequencyCode: code, frequencyText: FREQUENCIES.find((f) => f.code === code)?.label ?? null });
              }}
            >
              <option value="">Not specified</option>
              {FREQUENCIES.map((f) => <option key={f.code} value={f.code}>{f.label} ({f.code})</option>)}
            </select>
          </Field>
          <Field label="Route" id={`${p}-route`} className="col-span-2 sm:col-span-3">
            <select id={`${p}-route`} className="field" value={med.route ?? ''} onChange={(e) => set({ route: e.target.value || null, routeText: e.target.value || null })}>
              <option value="">Not specified</option>
              {Array.from(new Set([...ROUTES, ...(med.route ? [med.route] : [])])).map((r) => <option key={r}>{r}</option>)}
            </select>
          </Field>
          <Field label="Duration" id={`${p}-dur`} className="sm:col-span-2">
            <input id={`${p}-dur`} className="field tabular-nums" inputMode="numeric" value={med.durationValue ?? ''} onChange={(e) => set({ durationValue: toNum(e.target.value) })} />
          </Field>
          <Field label="Duration unit" id={`${p}-durunit`} className="sm:col-span-2">
            <select id={`${p}-durunit`} className="field" value={(med.durationUnit ?? 'day').replace(/s$/, '')} onChange={(e) => set({ durationUnit: e.target.value })}>
              {DURATION_UNITS.map((u) => <option key={u}>{u}</option>)}
            </select>
          </Field>
          <Field label="Quantity" id={`${p}-qty`} className="sm:col-span-1">
            <input id={`${p}-qty`} className="field tabular-nums" inputMode="numeric" value={med.quantity ?? ''} onChange={(e) => set({ quantity: toNum(e.target.value) })} />
          </Field>
          <Field label="Refills" id={`${p}-ref`} className="sm:col-span-1">
            <input id={`${p}-ref`} className="field tabular-nums" inputMode="numeric" value={med.refills ?? ''} onChange={(e) => set({ refills: toNum(e.target.value) })} />
          </Field>
          <Field label="As needed for (optional)" id={`${p}-prn`} className="col-span-2 sm:col-span-6">
            <input id={`${p}-prn`} className="field" value={med.prnReason ?? ''} onChange={(e) => set({ prnReason: e.target.value || null })} placeholder="e.g. back pain" />
          </Field>
          <Field label="Patient instructions" id={`${p}-ins`} className="col-span-2 sm:col-span-6">
            <input id={`${p}-ins`} className="field" value={med.patientInstructions ?? ''} onChange={(e) => set({ patientInstructions: e.target.value || null })} placeholder="e.g. Take with food" />
          </Field>
        </div>
      )}

      {!readOnly && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {editing ? (
            <button className="btn btn-sm" onClick={() => setEditing(false)}><Check className="h-3.5 w-3.5" /> Done editing</button>
          ) : (
            <button className="btn btn-sm" onClick={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" /> Edit</button>
          )}
          {med.confirmed ? (
            <button className="btn btn-sm" onClick={() => set({ confirmed: false })}><Undo2 className="h-3.5 w-3.5" /> Unconfirm</button>
          ) : (
            <button
              className="btn btn-primary btn-sm"
              disabled={!med.medicationName.trim()}
              onClick={() => { setEditing(false); set({ confirmed: true }); }}
            >
              <Check className="h-3.5 w-3.5" /> Confirm
            </button>
          )}
          <button className="btn btn-danger btn-sm ml-auto" onClick={onRemove} aria-label={`Remove ${med.medicationName || 'medication'}`}>
            <Trash2 className="h-3.5 w-3.5" /> Remove
          </button>
        </div>
      )}
    </motion.li>
  );
}

interface ListProps {
  meds: Medication[];
  alerts: SafetyAlert[];
  readOnly?: boolean;
  newId?: string | null;
  onChange?: (id: string, patch: Partial<Medication>) => void;
  onRemove?: (id: string) => void;
  onAdd?: () => void;
}

export function MedicationList({ meds, alerts, readOnly, newId, onChange, onRemove, onAdd }: ListProps) {
  return (
    <div>
      {meds.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No medications were extracted. Add one manually, or dictate again.
        </div>
      ) : (
        <ul className="space-y-3">
          <AnimatePresence initial={false}>
            {meds.map((m, i) => (
              <MedicationCard
                key={m.id}
                med={m}
                index={i}
                readOnly={readOnly}
                startEditing={m.id === newId}
                alerts={alerts.filter((a) => a.medicationIds.includes(m.id))}
                onChange={(patch) => onChange?.(m.id, patch)}
                onRemove={() => onRemove?.(m.id)}
              />
            ))}
          </AnimatePresence>
        </ul>
      )}
      {!readOnly && onAdd && (
        <button className="btn mt-3 w-full border-dashed bg-transparent shadow-none" onClick={onAdd}>
          <Plus className="h-4 w-4" /> Add medication manually
        </button>
      )}
    </div>
  );
}
