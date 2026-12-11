export type Gender = 'male' | 'female' | 'other' | 'unknown';
export type FrequencyCode =
  | 'QD' | 'BID' | 'TID' | 'QID' | 'QOD' | 'QHS' | 'PRN' | 'AC' | 'PC'
  | 'Q4H' | 'Q6H' | 'Q8H' | 'Q12H';

export type PatientStatus = 'waiting' | 'drafting' | 'signed';

export interface Patient {
  id: string;
  name: string;
  age: number | null;
  gender: Gender;
  allergies: string[];
  createdAt: string;
}

export interface Medication {
  id: string;
  medicationName: string;
  dosageValue: number | null;
  dosageUnit: string | null;
  frequencyCode: FrequencyCode | null;
  frequencyText: string | null;
  route: string | null;
  routeText: string | null;
  durationValue: number | null;
  durationUnit: string | null;
  prnReason: string | null;
  patientInstructions: string | null;
  notes: string | null;
  quantity: number | null;
  refills: number | null;
  confirmed: boolean;
}

export interface Vitals {
  bloodPressureSystolic: number | null;
  bloodPressureDiastolic: number | null;
  heartRate: number | null;
  respiratoryRate: number | null;
  temperature: number | null;
  temperatureUnit: 'C' | 'F' | null;
  oxygenSaturation: number | null;
  weight: number | null;
  height: number | null;
  bmi: number | null;
}

export interface Symptom {
  name: string;
  severity: string | null;
  onset: string | null;
  duration: string | null;
  notes: string | null;
}

export type EncounterSource = 'api' | 'demo' | 'manual';

/** An editable encounter draft for one patient. */
export interface Encounter {
  id: string;
  patientId: string;
  createdAt: string;
  source: EncounterSource;
  transcript: string;
  medications: Medication[];
  vitals: Vitals | null;
  symptoms: Symptom[];
  diagnoses: string[];
  /** Allergies mentioned in the dictation (in addition to the patient record). */
  allergies: string[];
  clinicalNotes: string;
  plan: string;
  followUp: string;
  confidence: number | null;
  warnings: string[];
  processingTimeMs: number | null;
  acknowledged: string[];
}

export interface SignedEncounter {
  id: string;
  signedAt: string;
  patient: Patient;
  encounter: Encounter;
  fhirBundle: FhirBundle;
}

export interface ExtractionResult {
  patient: {
    name: string | null;
    age: number | null;
    gender: Gender | null;
  } | null;
  transcript: string;
  medications: Omit<Medication, 'id' | 'confirmed'>[];
  vitals: Vitals | null;
  symptoms: Symptom[];
  diagnoses: string[];
  allergies: string[];
  clinicalNotes: string | null;
  plan: string | null;
  followUp: string | null;
  confidence: number | null;
  warnings: string[];
  processingTimeMs: number | null;
}

export interface FhirBundle {
  resourceType: 'Bundle';
  type: string;
  timestamp?: string;
  entry: { fullUrl?: string; resource: Record<string, unknown> }[];
  [key: string]: unknown;
}

export type ServiceState = 'healthy' | 'degraded' | 'unhealthy' | 'not_configured' | 'disabled';

export interface HealthInfo {
  status: string;
  version?: string;
  services: { ai?: ServiceState; database?: ServiceState; groq?: ServiceState };
}

export type SafetyAlertKind = 'allergy' | 'duplicate';

export interface SafetyAlert {
  id: string;
  kind: SafetyAlertKind;
  medicationIds: string[];
  message: string;
}
