'use client';

import { useMemo } from 'react';
import { buildBundle } from './fhir';
import { checkSafety } from './safety';
import { useStore } from './store';
import type { Encounter, FhirBundle, Patient, SafetyAlert } from './types';

export interface DraftEval {
  alerts: SafetyAlert[];
  unacked: SafetyAlert[];
  unconfirmed: number;
  canSign: boolean;
  reasons: string[];
}

export function evaluateDraft(patient: Patient, draft: Encounter): DraftEval {
  const alerts = checkSafety(draft.medications, [...patient.allergies, ...draft.allergies]);
  const unacked = alerts.filter((a) => !draft.acknowledged.includes(a.id));
  const unconfirmed = draft.medications.filter((m) => !m.confirmed).length;
  const reasons: string[] = [];
  if (draft.medications.length === 0) reasons.push('Add at least one medication');
  if (draft.medications.some((m) => !m.medicationName.trim())) reasons.push('Name every medication');
  if (unconfirmed > 0) reasons.push(`Confirm ${unconfirmed} medication${unconfirmed === 1 ? '' : 's'}`);
  if (unacked.length > 0) reasons.push(`Acknowledge ${unacked.length} safety alert${unacked.length === 1 ? '' : 's'}`);
  return { alerts, unacked, unconfirmed, canSign: reasons.length === 0, reasons };
}

export function signCurrent(): boolean {
  const s = useStore.getState();
  const id = s.selectedPatientId;
  if (!id) return false;
  const patient = s.patients.find((p) => p.id === id);
  const draft = s.drafts[id];
  if (!patient || !draft || !evaluateDraft(patient, draft).canSign) return false;
  const entry = s.signDraft(id);
  if (!entry) return false;
  s.set({ view: 'history', selectedHistoryId: entry.id });
  return true;
}

export interface ActiveRecord {
  patient: Patient;
  encounter: Encounter;
  bundle: FhirBundle;
  signedAt: string | null;
  readOnly: boolean;
}

/** The encounter currently in focus: the selected history entry (read-only) or the selected patient's draft. */
export function useActiveRecord(): ActiveRecord | null {
  const view = useStore((s) => s.view);
  const historyId = useStore((s) => s.selectedHistoryId);
  const history = useStore((s) => s.history);
  const patientId = useStore((s) => s.selectedPatientId);
  const patients = useStore((s) => s.patients);
  const drafts = useStore((s) => s.drafts);

  const entry = view === 'history' ? history.find((h) => h.id === historyId) : undefined;
  const patient = patients.find((p) => p.id === patientId);
  const draft = patientId ? drafts[patientId] : undefined;

  return useMemo(() => {
    if (entry) return { patient: entry.patient, encounter: entry.encounter, bundle: entry.fhirBundle, signedAt: entry.signedAt, readOnly: true };
    if (view === 'workspace' && patient && draft) {
      return { patient, encounter: draft, bundle: buildBundle(patient, draft), signedAt: null, readOnly: false };
    }
    return null;
  }, [entry, view, patient, draft]);
}
