import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { buildBundle } from './fhir';
import { uid } from './utils';
import type {
  Encounter, ExtractionResult, Gender, HealthInfo, Medication, Patient, PatientStatus, SignedEncounter,
} from './types';

const SEED_PATIENTS: Patient[] = [
  { id: 'pt-seed-1', name: 'Maria Gonzalez', age: 54, gender: 'female', allergies: ['Penicillin'], createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pt-seed-2', name: 'James Okafor', age: 41, gender: 'male', allergies: [], createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'pt-seed-3', name: 'Aiko Tanaka', age: 7, gender: 'female', allergies: ['Sulfa'], createdAt: '2026-01-01T00:00:00.000Z' },
];

export type View = 'workspace' | 'history';

interface PersistedState {
  patients: Patient[];
  selectedPatientId: string | null;
  drafts: Record<string, Encounter>;
  history: SignedEncounter[];
  demoMode: boolean;
}

interface Actions {
  addPatient: (p: { name: string; age: number | null; gender: Gender; allergies: string[] }) => Patient;
  selectPatient: (id: string) => void;
  setDemoMode: (v: boolean) => void;
  startDraft: (patientId: string, result: ExtractionResult, source: 'api' | 'demo') => void;
  createManualDraft: (patientId: string) => void;
  updateDraft: (patientId: string, patch: Partial<Encounter>) => void;
  updateMedication: (patientId: string, medId: string, patch: Partial<Medication>) => void;
  addMedication: (patientId: string) => string;
  removeMedication: (patientId: string, medId: string) => void;
  discardDraft: (patientId: string) => void;
  signDraft: (patientId: string) => SignedEncounter | null;
  deleteHistory: (id: string) => void;
}

interface UiState {
  hydrated: boolean;
  view: View;
  selectedHistoryId: string | null;
  health: HealthInfo | null;
  backendReachable: boolean | null;
  leftOpen: boolean;
  rightOpen: boolean;
  shortcutsOpen: boolean;
  addPatientOpen: boolean;
  inputMode: 'voice' | 'text';
  draftText: string;
  processing: { stage: 'transcribing' | 'extracting' | 'fhir'; hasAudio: boolean } | null;
  lastError: { message: string; kind: 'network' | 'ai_unavailable' | 'server' | 'bad_request' | 'demo_audio' } | null;
  printTarget: { patient: Patient; encounter: Encounter; signedAt: string | null } | null;
  set: (patch: Partial<Omit<UiState, 'set'>>) => void;
}

export type Store = PersistedState & Actions & UiState;

const blankMed = (): Medication => ({
  id: uid('med'), medicationName: '', dosageValue: null, dosageUnit: 'mg', frequencyCode: null, frequencyText: null,
  route: 'oral', routeText: 'oral', durationValue: null, durationUnit: 'day', prnReason: null, patientInstructions: null,
  notes: null, quantity: null, refills: null, confirmed: false,
});

function emptyEncounter(patientId: string, source: Encounter['source']): Encounter {
  return {
    id: uid('enc'), patientId, createdAt: new Date().toISOString(), source, transcript: '', medications: [], vitals: null,
    symptoms: [], diagnoses: [], allergies: [], clinicalNotes: '', plan: '', followUp: '', confidence: null, warnings: [],
    processingTimeMs: null, acknowledged: [],
  };
}

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      patients: SEED_PATIENTS,
      selectedPatientId: SEED_PATIENTS[0].id,
      drafts: {},
      history: [],
      demoMode: false,

      hydrated: false,
      view: 'workspace',
      selectedHistoryId: null,
      health: null,
      backendReachable: null,
      leftOpen: false,
      rightOpen: false,
      shortcutsOpen: false,
      addPatientOpen: false,
      inputMode: 'voice',
      draftText: '',
      processing: null,
      lastError: null,
      printTarget: null,
      set: (patch) => set(patch),

      addPatient: (p) => {
        const patient: Patient = { id: uid('pt'), createdAt: new Date().toISOString(), ...p };
        set((s) => ({ patients: [patient, ...s.patients], selectedPatientId: patient.id, view: 'workspace' }));
        return patient;
      },
      selectPatient: (id) => set({ selectedPatientId: id, view: 'workspace' }),
      setDemoMode: (v) => set({ demoMode: v }),

      startDraft: (patientId, r, source) => {
        const enc: Encounter = {
          ...emptyEncounter(patientId, source),
          transcript: r.transcript,
          medications: r.medications.map((m) => ({ ...m, id: uid('med'), confirmed: false })),
          vitals: r.vitals,
          symptoms: r.symptoms,
          diagnoses: r.diagnoses,
          allergies: r.allergies,
          clinicalNotes: r.clinicalNotes ?? '',
          plan: r.plan ?? '',
          followUp: r.followUp ?? '',
          confidence: r.confidence,
          warnings: r.warnings,
          processingTimeMs: r.processingTimeMs,
        };
        set((s) => ({ drafts: { ...s.drafts, [patientId]: enc } }));
      },
      createManualDraft: (patientId) =>
        set((s) => ({ drafts: { ...s.drafts, [patientId]: { ...emptyEncounter(patientId, 'manual'), medications: [blankMed()] } } })),
      updateDraft: (patientId, patch) =>
        set((s) => (s.drafts[patientId] ? { drafts: { ...s.drafts, [patientId]: { ...s.drafts[patientId], ...patch } } } : s)),
      updateMedication: (patientId, medId, patch) =>
        set((s) => {
          const d = s.drafts[patientId];
          if (!d) return s;
          // Any content edit un-confirms the medication; toggling `confirmed` itself is explicit.
          const reset = 'confirmed' in patch ? {} : { confirmed: false };
          return {
            drafts: { ...s.drafts, [patientId]: { ...d, medications: d.medications.map((m) => (m.id === medId ? { ...m, ...patch, ...reset } : m)) } },
          };
        }),
      addMedication: (patientId) => {
        const m = blankMed();
        set((s) => {
          const d = s.drafts[patientId] ?? emptyEncounter(patientId, 'manual');
          return { drafts: { ...s.drafts, [patientId]: { ...d, medications: [...d.medications, m] } } };
        });
        return m.id;
      },
      removeMedication: (patientId, medId) =>
        set((s) => {
          const d = s.drafts[patientId];
          if (!d) return s;
          return { drafts: { ...s.drafts, [patientId]: { ...d, medications: d.medications.filter((m) => m.id !== medId) } } };
        }),
      discardDraft: (patientId) =>
        set((s) => {
          const drafts = { ...s.drafts };
          delete drafts[patientId];
          return { drafts };
        }),
      signDraft: (patientId) => {
        const s = get();
        const draft = s.drafts[patientId];
        const patient = s.patients.find((p) => p.id === patientId);
        if (!draft || !patient) return null;
        const signedAt = new Date().toISOString();
        const entry: SignedEncounter = {
          id: draft.id,
          signedAt,
          patient,
          encounter: draft,
          fhirBundle: buildBundle(patient, draft, { signed: true, when: signedAt }),
        };
        const drafts = { ...s.drafts };
        delete drafts[patientId];
        set({ drafts, history: [entry, ...s.history], selectedHistoryId: entry.id });
        return entry;
      },
      deleteHistory: (id) =>
        set((s) => ({ history: s.history.filter((h) => h.id !== id), selectedHistoryId: s.selectedHistoryId === id ? null : s.selectedHistoryId })),
    }),
    {
      name: 'voice-rx-v2',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (s): PersistedState => ({
        patients: s.patients, selectedPatientId: s.selectedPatientId, drafts: s.drafts, history: s.history, demoMode: s.demoMode,
      }),
    },
  ),
);

export function patientStatus(patientId: string, drafts: Record<string, Encounter>, history: SignedEncounter[]): PatientStatus {
  if (drafts[patientId]) return 'drafting';
  if (history.some((h) => h.patient.id === patientId)) return 'signed';
  return 'waiting';
}
