'use client';

import { ArrowLeft, History, Pill, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { evaluateDraft, useActiveRecord } from '@/lib/active';
import { encounterSummary } from '@/lib/format';
import { useStore } from '@/lib/store';
import { cn, formatDate } from '@/lib/utils';
import { ChipEditor, NotesField, SafetyAlerts, VitalsGrid } from './Clinical';
import { ExportActions } from './ExportActions';
import { MedicationList } from './Medications';
import { SectionTitle } from './ui';

export function HistoryView() {
  const history = useStore((s) => s.history);
  const selectedId = useStore((s) => s.selectedHistoryId);
  const set = useStore((s) => s.set);
  const del = useStore((s) => s.deleteHistory);
  const [q, setQ] = useState('');
  const rec = useActiveRecord();

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return history.filter((h) => !n || encounterSummary(h.patient, h.encounter).toLowerCase().includes(n) || h.encounter.transcript.toLowerCase().includes(n));
  }, [history, q]);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">History</h1>
          <p className="text-sm text-muted-foreground">Signed prescriptions saved on this device.</p>
        </div>
        <button className="btn" onClick={() => set({ view: 'workspace' })}><ArrowLeft className="h-4 w-4" /> Back to workspace</button>
      </header>

      {history.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-14 text-center">
          <History className="mb-3 h-8 w-8 text-muted-foreground" aria-hidden />
          <h2 className="font-semibold">No signed prescriptions yet</h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">When you confirm every medication and sign a draft, it is saved here so you can reopen, print or export it.</p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <div className="space-y-3">
            <div className="relative">
              <label htmlFor="history-search" className="sr-only">Search history</label>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input id="history-search" type="search" className="field pl-9" placeholder="Search patient, drug, text" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <ul className="space-y-2" aria-label="Signed prescriptions">
              {list.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">No results.</li>}
              {list.map((h) => (
                <li key={h.id}>
                  <button
                    onClick={() => set({ selectedHistoryId: h.id })}
                    aria-current={h.id === selectedId ? 'true' : undefined}
                    className={cn('card w-full p-3 text-left transition-colors hover:bg-muted', h.id === selectedId && 'border-accent bg-accent-soft hover:bg-accent-soft')}
                  >
                    <p className="text-sm font-medium">{h.patient.name}</p>
                    <p className="text-xs text-muted-foreground">{formatDate(h.signedAt, true)}</p>
                    <p className="mt-1.5 flex items-center gap-1 truncate text-xs text-muted-foreground"><Pill className="h-3 w-3 shrink-0" aria-hidden /> {h.encounter.medications.map((m) => m.medicationName).join(', ') || 'No medications'}</p>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            {rec && rec.readOnly ? (
              <article className="space-y-6" aria-label="Signed prescription">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{rec.patient.name}</h2>
                    <p className="text-sm text-muted-foreground">Signed {formatDate(rec.signedAt!, true)} · read-only</p>
                  </div>
                  <button
                    className="btn btn-danger btn-sm"
                    onClick={() => { if (window.confirm('Delete this signed prescription from History?')) { del(rec.encounter.id); toast('Deleted from History'); } }}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
                <ExportActions rec={rec} />
                {rec.encounter.transcript && <blockquote className="rounded-xl border-l-2 border-accent bg-subtle px-4 py-3 text-sm italic text-muted-foreground">“{rec.encounter.transcript}”</blockquote>}
                <SafetyAlerts alerts={evaluateDraft(rec.patient, rec.encounter).alerts} acknowledged={rec.encounter.acknowledged} onToggle={() => undefined} />
                <section><SectionTitle>Medications</SectionTitle><MedicationList meds={rec.encounter.medications} alerts={[]} readOnly /></section>
                <section><SectionTitle>Vitals</SectionTitle><VitalsGrid vitals={rec.encounter.vitals} /></section>
                <section className="card space-y-4 p-4">
                  <ChipEditor readOnly label="Symptoms" placeholder="" items={rec.encounter.symptoms.map((s) => s.name)} />
                  <ChipEditor readOnly label="Diagnoses" placeholder="" items={rec.encounter.diagnoses} />
                  <NotesField readOnly label="Clinical notes" value={rec.encounter.clinicalNotes} />
                  <NotesField readOnly label="Plan" value={rec.encounter.plan} />
                  <NotesField readOnly label="Follow-up" value={rec.encounter.followUp} />
                </section>
              </article>
            ) : (
              <div className="card flex h-64 items-center justify-center text-sm text-muted-foreground">Select a prescription to review it.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
