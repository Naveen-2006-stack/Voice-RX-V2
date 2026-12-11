'use client';

import { motion } from 'framer-motion';
import { AlertTriangle, FlaskConical, PenLine, Stethoscope, Trash2, UserRound } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { evaluateDraft, signCurrent, useActiveRecord } from '@/lib/active';
import { useStore } from '@/lib/store';
import type { useRecorder } from '@/lib/useRecorder';
import { cn, formatDate } from '@/lib/utils';
import { ChipEditor, ConfidenceMeter, NotesField, ReviewBanner, SafetyAlerts, VitalsGrid } from './Clinical';
import { ExportActions } from './ExportActions';
import { MedicationList } from './Medications';
import { Recorder, SampleChips } from './Recorder';
import { SectionTitle } from './ui';

function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-lg bg-muted', className)} />;
}

function ProcessingSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      {[0, 1].map((i) => (
        <div key={i} className="card space-y-3 p-4">
          <div className="flex items-center gap-3"><Skeleton className="h-9 w-9" /><Skeleton className="h-4 w-40" /></div>
          <Skeleton className="h-3 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ))}
      <div className="grid grid-cols-3 gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
    </div>
  );
}

export function PatientHeader() {
  const patient = useStore((s) => s.patients.find((p) => p.id === s.selectedPatientId));
  if (!patient) return null;
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text"><UserRound className="h-5 w-5" aria-hidden /></div>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold tracking-tight">{patient.name}</h1>
          <p className="text-sm capitalize text-muted-foreground">
            {patient.age !== null ? `${patient.age} years` : 'Age unknown'} · {patient.gender}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2" aria-label="Recorded allergies">
        <span className="eyebrow">Allergies</span>
        {patient.allergies.length === 0 ? (
          <span className="chip">None recorded</span>
        ) : (
          patient.allergies.map((a) => (
            <span key={a} className="chip border-danger/30 bg-danger-soft text-danger"><AlertTriangle className="h-3 w-3" aria-hidden /> {a}</span>
          ))
        )}
      </div>
    </header>
  );
}

function EmptyState({ name }: { name: string }) {
  const createManualDraft = useStore((s) => s.createManualDraft);
  const patientId = useStore((s) => s.selectedPatientId);
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="card flex flex-col items-center px-6 py-10 text-center">
      <div className="relative mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
        <Stethoscope className="h-7 w-7" aria-hidden />
      </div>
      <h2 className="text-base font-semibold">No dictation yet for {name}</h2>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">
        Record or type what you would say to a scribe. Voice RX turns it into an editable prescription and a FHIR bundle that you review and sign.
      </p>
      <div className="mt-5 w-full max-w-2xl"><SampleChips /></div>
      <button className="btn btn-ghost mt-4 text-muted-foreground" onClick={() => patientId && createManualDraft(patientId)}>
        <PenLine className="h-4 w-4" /> Or write a prescription manually
      </button>
    </motion.div>
  );
}

function SignBar({ canSign, reasons, onSign, onDiscard }: { canSign: boolean; reasons: string[]; onSign: () => void; onDiscard: () => void }) {
  return (
    <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 p-3 shadow-pop backdrop-blur">
      <div className="min-w-0 text-sm">
        {canSign ? (
          <p className="font-medium text-success">Ready to sign. Everything is confirmed.</p>
        ) : (
          <p className="text-muted-foreground"><span className="font-medium text-foreground">To sign:</span> {reasons.join(' · ')}</p>
        )}
      </div>
      <div className="flex items-center gap-2">
        <button className="btn btn-ghost btn-sm text-muted-foreground" onClick={onDiscard}><Trash2 className="h-3.5 w-3.5" /> Discard draft</button>
        <button className="btn btn-primary" disabled={!canSign} onClick={onSign}>
          <PenLine className="h-4 w-4" /> Sign &amp; save
        </button>
      </div>
    </div>
  );
}

function BackendBanner() {
  const demoMode = useStore((s) => s.demoMode);
  const reachable = useStore((s) => s.backendReachable);
  const health = useStore((s) => s.health);
  const setDemo = useStore((s) => s.setDemoMode);
  if (demoMode) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">
        <FlaskConical className="h-4 w-4 shrink-0" aria-hidden />
        <p><span className="font-semibold">Demo mode.</span> Dictation is parsed locally by a simple rule-based parser. Voice transcription and AI extraction are off.</p>
        <button className="btn btn-sm ml-auto shrink-0 text-foreground" onClick={() => setDemo(false)}>Turn off</button>
      </div>
    );
  }
  const aiDown = reachable && (health?.services.ai === 'not_configured' || health?.services.ai === 'unhealthy');
  if (reachable === false || aiDown) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-subtle px-4 py-3 text-sm">
        <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden />
        <p className="min-w-0 flex-1">
          <span className="font-medium">{reachable === false ? 'Voice RX server not reachable.' : 'The AI service is not configured on the server.'}</span>{' '}
          <span className="text-muted-foreground">You can still try the app in Demo mode with a local rule-based parser.</span>
        </p>
        <button className="btn btn-sm shrink-0" onClick={() => { setDemo(true); useStore.getState().set({ inputMode: 'text' }); }}>
          <FlaskConical className="h-3.5 w-3.5" /> Use Demo mode
        </button>
      </div>
    );
  }
  return null;
}

export function Workspace({ rec }: { rec: ReturnType<typeof useRecorder> }) {
  const patient = useStore((s) => s.patients.find((p) => p.id === s.selectedPatientId));
  const processing = useStore((s) => s.processing);
  const { updateDraft, updateMedication, addMedication, removeMedication, discardDraft } = useStore.getState();
  const active = useActiveRecord();
  const [newMedId, setNewMedId] = useState<string | null>(null);

  if (!patient) {
    return (
      <div className="card flex flex-col items-center px-6 py-16 text-center">
        <UserRound className="mb-3 h-8 w-8 text-muted-foreground" aria-hidden />
        <h2 className="font-semibold">Select a patient</h2>
        <p className="mt-1 text-sm text-muted-foreground">Choose someone from the list, or add a new patient, to start a dictation.</p>
      </div>
    );
  }

  const draft = active && !active.readOnly ? active.encounter : null;
  const ev = draft ? evaluateDraft(patient, draft) : null;
  const pid = patient.id;

  return (
    <div className="space-y-5">
      <PatientHeader />
      <BackendBanner />
      <Recorder rec={rec} />

      {processing && <ProcessingSkeleton />}

      {!processing && !draft && <EmptyState name={patient.name} />}

      {!processing && draft && ev && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6" key={draft.id}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Prescription draft</h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>{formatDate(draft.createdAt, true)}</span>
                <span className="chip py-0.5">{draft.source === 'api' ? 'AI extraction' : draft.source === 'demo' ? 'Demo parser' : 'Manual'}</span>
                {draft.processingTimeMs !== null && <span className="tabular-nums">{(draft.processingTimeMs / 1000).toFixed(1)} s</span>}
              </p>
            </div>
            {draft.confidence !== null && <ConfidenceMeter value={draft.confidence} />}
          </div>

          <ReviewBanner confidence={draft.confidence} warnings={draft.warnings} />

          {draft.transcript && (
            <blockquote className="rounded-xl border-l-2 border-accent bg-subtle px-4 py-3 text-sm italic text-muted-foreground">“{draft.transcript}”</blockquote>
          )}

          <SafetyAlerts
            alerts={ev.alerts}
            acknowledged={draft.acknowledged}
            onToggle={(id) => updateDraft(pid, { acknowledged: draft.acknowledged.includes(id) ? draft.acknowledged.filter((x) => x !== id) : [...draft.acknowledged, id] })}
          />

          <section aria-labelledby="meds-h">
            <SectionTitle aside={<span className="text-xs text-muted-foreground tabular-nums">{draft.medications.filter((m) => m.confirmed).length} of {draft.medications.length} confirmed</span>}>
              <span id="meds-h">Medications</span>
            </SectionTitle>
            <MedicationList
              meds={draft.medications}
              alerts={ev.alerts}
              newId={newMedId}
              onChange={(id, patch) => updateMedication(pid, id, patch)}
              onRemove={(id) => removeMedication(pid, id)}
              onAdd={() => setNewMedId(addMedication(pid))}
            />
          </section>

          <section aria-labelledby="vitals-h">
            <SectionTitle><span id="vitals-h">Vitals</span></SectionTitle>
            <VitalsGrid vitals={draft.vitals} />
          </section>

          <section aria-labelledby="clin-h" className="card space-y-4 p-4">
            <SectionTitle><span id="clin-h">Clinical picture</span></SectionTitle>
            <ChipEditor label="Symptoms" placeholder="Add a symptom" items={draft.symptoms.map((s) => s.name)}
              onChange={(items) => updateDraft(pid, { symptoms: items.map((n) => draft.symptoms.find((s) => s.name === n) ?? { name: n, severity: null, onset: null, duration: null, notes: null }) })} />
            <ChipEditor label="Diagnoses" placeholder="Add a diagnosis" items={draft.diagnoses} onChange={(diagnoses) => updateDraft(pid, { diagnoses })} />
            <ChipEditor label="Allergies mentioned" placeholder="Add an allergy" items={draft.allergies} onChange={(allergies) => updateDraft(pid, { allergies })} />
            <NotesField label="Clinical notes" value={draft.clinicalNotes} onChange={(clinicalNotes) => updateDraft(pid, { clinicalNotes })} />
            <NotesField label="Plan" value={draft.plan} onChange={(plan) => updateDraft(pid, { plan })} />
            <NotesField label="Follow-up" value={draft.followUp} onChange={(followUp) => updateDraft(pid, { followUp })} />
          </section>

          {active && (
            <section aria-labelledby="exp-h">
              <SectionTitle><span id="exp-h">Export</span></SectionTitle>
              <ExportActions rec={active} />
            </section>
          )}

          <SignBar
            canSign={ev.canSign}
            reasons={ev.reasons}
            onDiscard={() => { discardDraft(pid); toast('Draft discarded'); }}
            onSign={() => { if (signCurrent()) toast.success('Signed and saved to History'); }}
          />
        </motion.div>
      )}

    </div>
  );
}
