import { create } from 'zustand';
import { persist, devtools } from 'zustand/middleware';
import type { Patient, Medication, VitalSigns, Symptom, Diagnosis } from './_types';

interface PatientQueueItem {
  id: string;
  patient: Patient;
  status: 'waiting' | 'drafting' | 'review' | 'signed' | 'archived';
  prescription?: any;
  startedAt: Date;
  updatedAt: Date;
}

interface VoiceState {
  isRecording: boolean;
  isProcessing: boolean;
  audioLevel: number;
  transcript: string;
  confidence: number;
  detectedKeywords: string[];
}

interface UIState {
  sidebarOpen: boolean;
  rightSidebarOpen: boolean;
  activeTab: 'inspector' | 'insights' | 'history';
  theme: 'dark' | 'light';
  currentPatientId: string | null;
}

interface AppState {
  // Patient Queue
  patientQueue: PatientQueueItem[];
  currentPatient: PatientQueueItem | null;
  
  // Voice
  voice: VoiceState;
  
  // UI
  ui: UIState;
  
  // Prescription Canvas
  medications: Medication[];
  vitals: VitalSigns | null;
  symptoms: Symptom[];
  diagnoses: Diagnosis[];
  clinicalNotes: string;
  
  // Actions
  addPatientToQueue: (patient: Patient) => void;
  removePatientFromQueue: (id: string) => void;
  setCurrentPatient: (id: string | null) => void;
  updatePatientStatus: (id: string, status: PatientQueueItem['status']) => void;
  
  // Voice Actions
  setRecording: (isRecording: boolean) => void;
  setProcessing: (isProcessing: boolean) => void;
  setAudioLevel: (level: number) => void;
  setTranscript: (transcript: string) => void;
  setConfidence: (confidence: number) => void;
  addDetectedKeyword: (keyword: string) => void;
  clearVoiceState: () => void;
  
  // Prescription Actions
  addMedication: (med: Medication) => void;
  updateMedication: (id: string, updates: Partial<Medication>) => void;
  removeMedication: (id: string) => void;
  confirmMedication: (id: string) => void;
  setVitals: (vitals: VitalSigns | null) => void;
  addSymptom: (symptom: Symptom) => void;
  removeSymptom: (id: string) => void;
  addDiagnosis: (diagnosis: Diagnosis) => void;
  updatePrescription: (updates: Partial<{ clinicalNotes: string }>) => void;
  
  // UI Actions
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  toggleRightSidebar: () => void;
  setActiveTab: (tab: UIState['activeTab']) => void;
  toggleTheme: () => void;
  
  // Reset
  resetSession: () => void;
}

const initialVoiceState: VoiceState = {
  isRecording: false,
  isProcessing: false,
  audioLevel: 0,
  transcript: '',
  confidence: 0,
  detectedKeywords: [],
};

const initialUIState: UIState = {
  sidebarOpen: true,
  rightSidebarOpen: true,
  activeTab: 'inspector',
  theme: 'dark',
  currentPatientId: null,
};

export const useAppStore = create<AppState>()(
  devtools(
    persist(
      (set, get) => ({
        // Initial State
        patientQueue: [],
        currentPatient: null,
        voice: initialVoiceState,
        ui: initialUIState,
        medications: [],
        vitals: null,
        symptoms: [],
        diagnoses: [],
        clinicalNotes: '',
        
        // Patient Queue Actions
        addPatientToQueue: (patient) => set((state) => ({
          patientQueue: [...state.patientQueue, {
            id: crypto.randomUUID(),
            patient,
            status: 'waiting',
            startedAt: new Date(),
            updatedAt: new Date(),
          }],
        })),
        
        removePatientFromQueue: (id) => set((state) => ({
          patientQueue: state.patientQueue.filter(p => p.id !== id),
          currentPatient: state.currentPatient?.id === id ? null : state.currentPatient,
        })),
        
        setCurrentPatient: (id) => set((state) => ({
          currentPatient: id ? state.patientQueue.find(p => p.id === id) || null : null,
          ui: { ...state.ui, currentPatientId: id },
        })),
        
        updatePatientStatus: (id, status) => set((state) => ({
          patientQueue: state.patientQueue.map(p => 
            p.id === id ? { ...p, status, updatedAt: new Date() } : p
          ),
          currentPatient: state.currentPatient?.id === id 
            ? { ...state.currentPatient, status, updatedAt: new Date() } 
            : state.currentPatient,
        })),
        
        // Voice Actions
        setRecording: (isRecording) => set((state) => ({
          voice: { ...state.voice, isRecording },
        })),
        
        setProcessing: (isProcessing) => set((state) => ({
          voice: { ...state.voice, isProcessing },
        })),
        
        setAudioLevel: (audioLevel) => set((state) => ({
          voice: { ...state.voice, audioLevel },
        })),
        
        setTranscript: (transcript) => set((state) => ({
          voice: { ...state.voice, transcript },
        })),
        
        setConfidence: (confidence) => set((state) => ({
          voice: { ...state.voice, confidence },
        })),
        
        addDetectedKeyword: (keyword) => set((state) => ({
          voice: { 
            ...state.voice, 
            detectedKeywords: [...new Set([...state.voice.detectedKeywords, keyword])] 
          },
        })),
        
        clearVoiceState: () => set((state) => ({
          voice: initialVoiceState,
        })),
        
        // Prescription Actions
        addMedication: (med) => set((state) => ({
          medications: [...state.medications, med],
        })),
        
        updateMedication: (id, updates) => set((state) => ({
          medications: state.medications.map(m => m.id === id ? { ...m, ...updates, updatedAt: new Date() } : m),
        })),
        
        removeMedication: (id) => set((state) => ({
          medications: state.medications.filter(m => m.id !== id),
        })),
        
        confirmMedication: (id) => set((state) => ({
          medications: state.medications.map(m => 
            m.id === id ? { ...m, status: 'confirmed' as const } : m
          ),
        })),
        
        setVitals: (vitals) => set({ vitals }),
        
        addSymptom: (symptom) => set((state) => ({
          symptoms: [...state.symptoms, symptom],
        })),
        
        removeSymptom: (id) => set((state) => ({
          symptoms: state.symptoms.filter(s => s.id !== id),
        })),
        
        addDiagnosis: (diagnosis) => set((state) => ({
          diagnoses: [...state.diagnoses, diagnosis],
        })),
        
        updatePrescription: (updates) => set((state) => ({
          clinicalNotes: updates.clinicalNotes ?? state.clinicalNotes,
        })),
        
        // UI Actions
        toggleSidebar: () => set((state) => ({
          ui: { ...state.ui, sidebarOpen: !state.ui.sidebarOpen },
        })),
        
        setSidebarOpen: (open) => set((state) => ({
          ui: { ...state.ui, sidebarOpen: open },
        })),
        
        toggleRightSidebar: () => set((state) => ({
          ui: { ...state.ui, rightSidebarOpen: !state.ui.rightSidebarOpen },
        })),
        
        setActiveTab: (tab) => set((state) => ({
          ui: { ...state.ui, activeTab: tab },
        })),
        
        toggleTheme: () => set((state) => ({
          ui: { ...state.ui, theme: state.ui.theme === 'dark' ? 'light' : 'dark' },
        })),
        
        // Reset
        resetSession: () => set({
          currentPatient: null,
          voice: initialVoiceState,
          medications: [],
          vitals: null,
          symptoms: [],
          diagnoses: [],
          clinicalNotes: '',
        }),
      }),
      {
        name: 'voice-rx-v2-storage',
        partialize: (state) => ({
          ui: { ...state.ui, sidebarOpen: true, rightSidebarOpen: true },
          patientQueue: state.patientQueue.slice(-10),
        }),
      }
    ),
    { name: 'VoiceRX-V2' }
  )
);

// Selectors for performance
export const usePatientQueue = () => useAppStore((state) => state.patientQueue);
export const useCurrentPatient = () => useAppStore((state) => state.currentPatient);
export const useVoiceState = () => useAppStore((state) => state.voice);
export const useUIState = () => useAppStore((state) => state.ui);
export const useMedications = () => useAppStore((state) => state.medications);
export const useVitals = () => useAppStore((state) => state.vitals);
export const useSymptoms = () => useAppStore((state) => state.symptoms);
export const useDiagnoses = () => useAppStore((state) => state.diagnoses);
export const useClinicalNotes = () => useAppStore((state) => state.clinicalNotes);

// Action selectors
export const usePatientActions = () => useAppStore((state) => ({
  addPatientToQueue: state.addPatientToQueue,
  removePatientFromQueue: state.removePatientFromQueue,
  setCurrentPatient: state.setCurrentPatient,
  updatePatientStatus: state.updatePatientStatus,
}));

export const useVoiceActions = () => useAppStore((state) => ({
  setRecording: state.setRecording,
  setProcessing: state.setProcessing,
  setAudioLevel: state.setAudioLevel,
  setTranscript: state.setTranscript,
  setConfidence: state.setConfidence,
  addDetectedKeyword: state.addDetectedKeyword,
  clearVoiceState: state.clearVoiceState,
}));

export const usePrescriptionActions = () => useAppStore((state) => ({
  addMedication: state.addMedication,
  updateMedication: state.updateMedication,
  removeMedication: state.removeMedication,
  confirmMedication: state.confirmMedication,
  setVitals: state.setVitals,
  addSymptom: state.addSymptom,
  removeSymptom: state.removeSymptom,
  addDiagnosis: state.addDiagnosis,
  updatePrescription: state.updatePrescription,
}));

export const useUIActions = () => useAppStore((state) => ({
  toggleSidebar: state.toggleSidebar,
  setSidebarOpen: state.setSidebarOpen,
  toggleRightSidebar: state.toggleRightSidebar,
  setActiveTab: state.setActiveTab,
  toggleTheme: state.toggleTheme,
  resetSession: state.resetSession,
}));