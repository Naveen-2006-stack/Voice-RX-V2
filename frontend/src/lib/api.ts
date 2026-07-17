import { cn } from './utils';

export interface Patient {
  id: string;
  name: string;
  dateOfBirth: string;
  gender: 'male' | 'female' | 'other';
  phone?: string;
  email?: string;
  address?: string;
  mrn: string;
  allergies: string[];
  currentMedications: string[];
  insurance?: { provider: string; policyNumber: string; groupNumber?: string };
  primaryCarePhysician?: string;
}

export interface Medication {
  id: string;
  name: string;
  genericName?: string;
  dosage: string;
  dosageValue?: number;
  dosageUnit?: string;
  frequency: string;
  frequencyCode?: string;
  route: string;
  routeCode?: string;
  duration: string;
  durationValue?: number;
  durationUnit?: 'days' | 'weeks' | 'months';
  instructions: string;
  quantity: number;
  refills: number;
  indication?: string;
  status: 'draft' | 'confirmed' | 'sent' | 'filled' | 'cancelled' | 'flagged';
  confidence: number;
  fhirResource?: MedicationRequestResource;
  warnings: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface VitalSigns {
  bloodPressure?: { systolic: number; diastolic: number };
  heartRate?: number;
  respiratoryRate?: number;
  temperature?: number;
  temperatureUnit?: 'C' | 'F';
  oxygenSaturation?: number;
  weight?: number;
  weightUnit?: 'kg' | 'lbs';
  height?: number;
  heightUnit?: 'cm' | 'in';
  bmi?: number;
  recordedAt: Date;
  source: 'manual' | 'device' | 'voice';
}

export interface Symptom {
  id: string;
  name: string;
  severity: 'mild' | 'moderate' | 'severe' | 'critical';
  onset?: string;
  duration?: string;
  notes?: string;
  bodySite?: string;
  status: 'active' | 'resolved' | 'chronic';
  confidence: number;
  icd10Code?: string;
  createdAt: Date;
}

export interface Diagnosis {
  id: string;
  code: string;
  display: string;
  system: 'ICD-10' | 'SNOMED-CT';
  category: 'primary' | 'secondary' | 'rule-out';
  confidence: number;
  notes?: string;
}

export interface Prescription {
  id: string;
  patientId: string;
  providerId: string;
  encounterId?: string;
  status: 'draft' | 'pending-review' | 'signed' | 'transmitted' | 'cancelled' | 'expired';
  medications: Medication[];
  vitals: VitalSigns | null;
  symptoms: Symptom[];
  diagnoses: Diagnosis[];
  clinicalNotes: string;
  followUpInstructions?: string;
  prescribedAt?: Date;
  signedAt?: Date;
  transmittedAt?: Date;
  fhirBundle?: FHIRBundle;
  metadata: {
    voiceConfidence: number;
    processingTimeMs: number;
    modelVersion: string;
    extractionWarnings: string[];
  };
}

export interface MedicationRequestResource {
  resourceType: 'MedicationRequest';
  id: string;
  status: string;
  intent: string;
  medicationCodeableConcept: {
    coding: Array<{ system: string; code: string; display: string }>;
    text: string;
  };
  subject: { reference: string };
  authoredOn: string;
  requester: { reference: string };
  dosageInstruction: Array<{
    text: string;
    timing?: { repeat: { frequency: number; period: number; periodUnit: string } };
    route?: { coding: Array<{ system: string; code: string; display: string }> };
    doseAndRate?: Array<{ doseQuantity: { value: number; unit: string; system: string; code: string } }>;
  }>;
  dispenseRequest?: {
    quantity: { value: number; unit: string };
    numberOfRepeatsAllowed: number;
  };
}

export interface FHIRBundle {
  resourceType: 'Bundle';
  type: 'transaction';
  entry: Array<{
    fullUrl: string;
    resource: MedicationRequestResource | PatientResource | ObservationResource;
    request: { method: 'POST' | 'PUT'; url: string };
  }>;
}

export interface PatientResource {
  resourceType: 'Patient';
  id: string;
  identifier: Array<{ system: string; value: string }>;
  name: Array<{ use: 'official'; family: string; given: string[] }>;
  telecom?: Array<{ system: 'phone' | 'email'; value: string; use: 'home' | 'work' }>;
  gender: 'male' | 'female' | 'other';
  birthDate: string;
}

export interface ObservationResource {
  resourceType: 'Observation';
  id: string;
  status: 'final' | 'preliminary';
  category: Array<{ coding: Array<{ system: string; code: string; display: string }> }>;
  code: { coding: Array<{ system: string; code: string; display: string }> };
  subject: { reference: string };
  effectiveDateTime: string;
  valueQuantity?: { value: number; unit: string; system: string; code: string };
  valueCodeableConcept?: { coding: Array<{ system: string; code: string; display: string }> };
}

export interface ClinicalExtraction {
  patient?: Partial<Patient>;
  symptoms: Symptom[];
  vitals: VitalSigns | null;
  medications: Medication[];
  clinicalNotes: string;
  allergies: string[];
  diagnosis: string[];
  plan: string;
  followUp: string;
}

export interface VoiceCommand {
  type: 'patient' | 'medication' | 'vitals' | 'symptom' | 'navigation' | 'action';
  command: string;
  confidence: number;
  extractedData?: Record<string, any>;
  timestamp: Date;
}

export interface AudioVisualizationData {
  frequencyData: Uint8Array | number[];
  timeDomainData: Uint8Array | number[];
  averageLevel: number;
  peakLevel: number;
  isSpeaking: boolean;
}

export interface APIResponse<T> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string; details?: Record<string, any> };
  meta?: { requestId: string; processingTimeMs: number; version: string };
}

export interface DictationRequest {
  audioReference?: string;
  textTranscript?: string;
  patientId?: string;
  encounterId?: string;
  doctorId?: string;
  language?: string;
  enableSelfCorrection?: boolean;
}

export interface DictationResponse {
  success: boolean;
  extraction: ClinicalExtraction;
  fhirBundle?: FHIRBundle;
  patient?: PatientResource;
  medicationRequests: MedicationRequestResource[];
  observations: ObservationResource[];
  warnings: string[];
  processingTimeMs: number;
  llmConfidence: number;
  errors: string[];
}

export type TabType = 'inspector' | 'insights' | 'history';
export type PatientStatus = 'waiting' | 'drafting' | 'review' | 'signed' | 'archived';
export type RecordingState = 'idle' | 'recording' | 'processing' | 'syncing' | 'error';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
    public details?: Record<string, any>
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
  const url = `${baseUrl}/api${endpoint}`;
  
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(
      error.message || 'API request failed',
      response.status,
      error.code || 'API_ERROR',
      error.details
    );
  }
  
  return response.json();
}

export const api = {
  dictation: {
    process: (data: DictationRequest) => apiRequest<DictationResponse>('/v2/process-dictation', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
    processAudio: (formData: FormData) => fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'}/api/v2/process-dictation`, {
      method: 'POST',
      body: formData,
    }).then(res => res.json()),
  },
  patients: {
    list: (doctorId: string) => apiRequest<Patient[]>(`/v2/patients?doctor_id=${doctorId}`),
    get: (id: string, doctorId: string) => apiRequest<Patient>(`/v2/patients/${id}?doctor_id=${doctorId}`),
    search: (doctorId: string, query: string) => apiRequest<Patient[]>(`/v2/patients/search?doctor_id=${doctorId}&q=${encodeURIComponent(query)}`),
  },
  medications: {
    list: (patientId: string, doctorId: string) => apiRequest<MedicationRequestResource[]>(`/v2/patients/${patientId}/medications?doctor_id=${doctorId}`),
  },
  health: () => apiRequest<{ status: string; services: Record<string, string> }>('/health'),
  metrics: () => apiRequest<any>('/v2/metrics'),
};