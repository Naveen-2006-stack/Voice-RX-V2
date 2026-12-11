import type { ExtractionResult, FrequencyCode, Gender, Symptom, Vitals } from './types';
import { num, str } from './utils';

const FREQ = new Set(['QD', 'BID', 'TID', 'QID', 'QOD', 'QHS', 'PRN', 'AC', 'PC', 'Q4H', 'Q6H', 'Q8H', 'Q12H']);

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const strList = (v: unknown): string[] =>
  arr(v).map((x) => (typeof x === 'string' ? x : isObj(x) ? str(x.name ?? x.text ?? x.display) : null)).filter((x): x is string => !!x && !!x.trim());

export function normalizeVitals(v: unknown): Vitals | null {
  if (!isObj(v)) return null;
  const out: Vitals = {
    bloodPressureSystolic: num(v.bloodPressureSystolic),
    bloodPressureDiastolic: num(v.bloodPressureDiastolic),
    heartRate: num(v.heartRate),
    respiratoryRate: num(v.respiratoryRate),
    temperature: num(v.temperature),
    temperatureUnit: str(v.temperatureUnit)?.toUpperCase() === 'F' ? 'F' : str(v.temperatureUnit) ? 'C' : null,
    oxygenSaturation: num(v.oxygenSaturation),
    weight: num(v.weight),
    height: num(v.height),
    bmi: num(v.bmi),
  };
  const any = Object.entries(out).some(([k, val]) => k !== 'temperatureUnit' && val !== null);
  if (out.temperature !== null && !out.temperatureUnit) out.temperatureUnit = 'C';
  return any ? out : null;
}

function gender(v: unknown): Gender | null {
  const g = str(v)?.toLowerCase();
  if (!g) return null;
  return g === 'male' || g === 'female' || g === 'other' || g === 'unknown' ? g : 'unknown';
}

/** Convert the backend process-dictation JSON into our internal shape. Defensive about nulls/strings. */
export function normalizeResponse(json: unknown): ExtractionResult {
  const root = isObj(json) ? json : {};
  const ex = isObj(root.extraction) ? root.extraction : {};
  const p = isObj(ex.patient) ? ex.patient : null;

  const medications = arr(ex.medications)
    .filter(isObj)
    .map((m) => {
      const fc = str(m.frequencyCode)?.toUpperCase() ?? null;
      return {
        medicationName: str(m.medicationName) ?? 'Unnamed medication',
        dosageValue: num(m.dosageValue),
        dosageUnit: str(m.dosageUnit),
        frequencyCode: (fc && FREQ.has(fc) ? fc : null) as FrequencyCode | null,
        frequencyText: str(m.frequencyText),
        route: str(m.route),
        routeText: str(m.routeText),
        durationValue: num(m.durationValue),
        durationUnit: str(m.durationUnit),
        prnReason: str(m.prnReason),
        patientInstructions: str(m.patientInstructions),
        notes: str(m.notes),
        quantity: num(m.quantity),
        refills: num(m.refills),
      };
    });

  const symptoms: Symptom[] = arr(ex.symptoms).map((s) =>
    isObj(s)
      ? { name: str(s.name) ?? '', severity: str(s.severity), onset: str(s.onset), duration: str(s.duration), notes: str(s.notes) }
      : { name: str(s) ?? '', severity: null, onset: null, duration: null, notes: null },
  ).filter((s) => s.name);

  const warnings = strList(root.warnings);
  return {
    patient: p ? { name: str(p.name), age: num(p.age), gender: gender(p.gender) } : null,
    transcript: str(root.transcript) ?? '',
    medications,
    vitals: normalizeVitals(ex.vitals),
    symptoms,
    diagnoses: strList(ex.diagnosis ?? ex.diagnoses),
    allergies: strList(ex.allergies),
    clinicalNotes: str(ex.clinicalNotes),
    plan: str(ex.plan),
    followUp: str(ex.followUp),
    confidence: num(root.llmConfidence),
    warnings,
    processingTimeMs: num(root.processingTimeMs),
  };
}
