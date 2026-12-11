'use client';

import { Check, Clock, PenLine, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { patientStatus, useStore } from '@/lib/store';
import type { PatientStatus } from '@/lib/types';
import { cn, initials } from '@/lib/utils';
import { Kbd } from './ui';

const STATUS: Record<PatientStatus, { label: string; icon: typeof Clock; cls: string }> = {
  waiting: { label: 'Waiting', icon: Clock, cls: 'bg-muted text-muted-foreground' },
  drafting: { label: 'Drafting', icon: PenLine, cls: 'bg-accent-soft text-accent-text' },
  signed: { label: 'Signed', icon: Check, cls: 'bg-success-soft text-success' },
};

export function PatientSidebar() {
  const patients = useStore((s) => s.patients);
  const drafts = useStore((s) => s.drafts);
  const history = useStore((s) => s.history);
  const selected = useStore((s) => s.selectedPatientId);
  const view = useStore((s) => s.view);
  const selectPatient = useStore((s) => s.selectPatient);
  const set = useStore((s) => s.set);
  const [q, setQ] = useState('');

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return patients.filter((p) => !needle || p.name.toLowerCase().includes(needle) || p.allergies.some((a) => a.toLowerCase().includes(needle)));
  }, [patients, q]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Patients</h2>
          <button className="btn btn-sm" onClick={() => set({ addPatientOpen: true })}><Plus className="h-3.5 w-3.5" /> Add</button>
        </div>
        <div className="relative">
          <label htmlFor="patient-search" className="sr-only">Search patients</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            id="patient-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search patients"
            className="field pl-9 pr-10"
            autoComplete="off"
          />
          <span className="absolute right-2.5 top-1/2 hidden -translate-y-1/2 sm:block"><Kbd>⌘K</Kbd></span>
        </div>
      </div>
      <ul className="scroll-thin min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-4" aria-label="Patients">
        {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No patients match “{q}”.</li>}
        {list.map((p) => {
          const st = STATUS[patientStatus(p.id, drafts, history)];
          const active = p.id === selected && view === 'workspace';
          return (
            <li key={p.id}>
              <button
                onClick={() => { selectPatient(p.id); set({ leftOpen: false }); }}
                aria-current={active ? 'true' : undefined}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted',
                  active && 'bg-accent-soft hover:bg-accent-soft',
                )}
              >
                <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold', active ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground')}>
                  {initials(p.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  <span className="block truncate text-xs capitalize text-muted-foreground">
                    {p.age !== null ? `${p.age}y` : '—'} · {p.gender}{p.allergies.length ? ` · ${p.allergies.length} allerg${p.allergies.length === 1 ? 'y' : 'ies'}` : ''}
                  </span>
                </span>
                <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium', st.cls)}>
                  <st.icon className="h-3 w-3" aria-hidden /> {st.label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
