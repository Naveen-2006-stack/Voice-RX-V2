import type { Encounter, FrequencyCode, Medication, Patient, Vitals } from './types';

export const FREQUENCIES: { code: FrequencyCode; label: string }[] = [
  { code: 'QD', label: 'once daily' },
  { code: 'BID', label: 'twice daily' },
  { code: 'TID', label: 'three times daily' },
  { code: 'QID', label: 'four times daily' },
  { code: 'QOD', label: 'every other day' },
  { code: 'QHS', label: 'at bedtime' },
  { code: 'Q4H', label: 'every 4 hours' },
  { code: 'Q6H', label: 'every 6 hours' },
  { code: 'Q8H', label: 'every 8 hours' },
  { code: 'Q12H', label: 'every 12 hours' },
  { code: 'AC', label: 'before meals' },
  { code: 'PC', label: 'after meals' },
  { code: 'PRN', label: 'as needed' },
];

export const ROUTES = ['oral', 'topical', 'inhalation', 'intravenous', 'intramuscular', 'subcutaneous', 'ophthalmic', 'otic', 'nasal', 'rectal', 'sublingual'];

export function frequencyLabel(m: Pick<Medication, 'frequencyCode' | 'frequencyText'>): string | null {
  if (m.frequencyText) return m.frequencyText;
  const f = FREQUENCIES.find((x) => x.code === m.frequencyCode);
  return f ? f.label : null;
}

export function routePhrase(m: Pick<Medication, 'route' | 'routeText'>): string | null {
  const r = (m.routeText || m.route || '').toLowerCase();
  if (!r) return null;
  if (r === 'oral' || r === 'po' || r === 'by mouth') return 'by mouth';
  return r;
}

export function doseText(m: Pick<Medication, 'dosageValue' | 'dosageUnit'>): string | null {
  if (m.dosageValue === null || m.dosageValue === undefined) return null;
  return `${m.dosageValue}${m.dosageUnit ? ` ${m.dosageUnit}` : ''}`;
}

export function durationText(m: Pick<Medication, 'durationValue' | 'durationUnit'>): string | null {
  if (m.durationValue === null || m.durationValue === undefined) return null;
  const unit = (m.durationUnit || 'day').replace(/s$/, '');
  return `${m.durationValue} ${unit}${m.durationValue === 1 ? '' : 's'}`;
}

/** Human readable sig line, e.g. "Take 500 mg by mouth three times daily for 7 days". */
export function sigText(m: Medication): string {
  const parts: string[] = ['Take'];
  const dose = doseText(m);
  if (dose) parts.push(dose);
  const route = routePhrase(m);
  if (route) parts.push(route);
  const freq = frequencyLabel(m);
  if (freq) parts.push(freq);
  const dur = durationText(m);
  if (dur) parts.push(`for ${dur}`);
  if (m.prnReason) parts.push(`for ${m.prnReason}`);
  return parts.join(' ');
}

export function vitalsSummary(v: Vitals | null): string[] {
  if (!v) return [];
  const out: string[] = [];
  if (v.bloodPressureSystolic !== null && v.bloodPressureDiastolic !== null)
    out.push(`BP ${v.bloodPressureSystolic}/${v.bloodPressureDiastolic} mmHg`);
  if (v.heartRate !== null) out.push(`HR ${v.heartRate} bpm`);
  if (v.respiratoryRate !== null) out.push(`RR ${v.respiratoryRate}/min`);
  if (v.temperature !== null) out.push(`Temp ${v.temperature}°${v.temperatureUnit ?? 'C'}`);
  if (v.oxygenSaturation !== null) out.push(`SpO2 ${v.oxygenSaturation}%`);
  if (v.weight !== null) out.push(`Weight ${v.weight} kg`);
  if (v.height !== null) out.push(`Height ${v.height} cm`);
  if (v.bmi !== null) out.push(`BMI ${v.bmi}`);
  return out;
}

export function encounterSummary(patient: Patient, e: Encounter): string {
  const lines: string[] = [];
  lines.push(`Patient: ${patient.name}${patient.age !== null ? `, ${patient.age}y` : ''}, ${patient.gender}`);
  const allergies = Array.from(new Set([...patient.allergies, ...e.allergies]));
  lines.push(`Allergies: ${allergies.length ? allergies.join(', ') : 'none recorded'}`);
  if (e.symptoms.length) lines.push(`Symptoms: ${e.symptoms.map((s) => s.name).join(', ')}`);
  const v = vitalsSummary(e.vitals);
  if (v.length) lines.push(`Vitals: ${v.join('; ')}`);
  if (e.diagnoses.length) lines.push(`Diagnosis: ${e.diagnoses.join('; ')}`);
  if (e.medications.length) {
    lines.push('Medications:');
    e.medications.forEach((m, i) => lines.push(`  ${i + 1}. ${m.medicationName} - ${sigText(m)}`));
  }
  if (e.clinicalNotes) lines.push(`Notes: ${e.clinicalNotes}`);
  if (e.plan) lines.push(`Plan: ${e.plan}`);
  if (e.followUp) lines.push(`Follow-up: ${e.followUp}`);
  lines.push('', 'AI-generated draft - clinician must verify.');
  return lines.join('\n');
}

export type VitalStatus = 'normal' | 'low' | 'elevated' | 'high';

export interface VitalTile {
  key: string;
  label: string;
  value: string;
  unit: string;
  status: VitalStatus | null;
}

const rank: Record<VitalStatus, number> = { normal: 0, low: 1, elevated: 1, high: 2 };
const worst = (a: VitalStatus, b: VitalStatus) => (rank[a] >= rank[b] ? a : b);

function band(v: number, lowBelow: number, highAbove: number, elevatedAbove?: number): VitalStatus {
  if (v < lowBelow) return 'low';
  if (v > highAbove) return 'high';
  if (elevatedAbove !== undefined && v > elevatedAbove) return 'elevated';
  return 'normal';
}

export function bpStatus(sys: number, dia: number): VitalStatus {
  const s: VitalStatus = sys < 90 ? 'low' : sys >= 140 ? 'high' : sys >= 130 ? 'elevated' : 'normal';
  const d: VitalStatus = dia < 60 ? 'low' : dia >= 90 ? 'high' : dia >= 80 ? 'elevated' : 'normal';
  return worst(s, d);
}

export function vitalTiles(v: Vitals | null): VitalTile[] {
  if (!v) return [];
  const t: VitalTile[] = [];
  if (v.bloodPressureSystolic !== null && v.bloodPressureDiastolic !== null) {
    t.push({
      key: 'bp', label: 'Blood pressure', unit: 'mmHg',
      value: `${v.bloodPressureSystolic}/${v.bloodPressureDiastolic}`,
      status: bpStatus(v.bloodPressureSystolic, v.bloodPressureDiastolic),
    });
  }
  if (v.heartRate !== null) t.push({ key: 'hr', label: 'Heart rate', unit: 'bpm', value: String(v.heartRate), status: band(v.heartRate, 60, 100) });
  if (v.respiratoryRate !== null) t.push({ key: 'rr', label: 'Resp. rate', unit: '/min', value: String(v.respiratoryRate), status: band(v.respiratoryRate, 12, 20) });
  if (v.temperature !== null) {
    const c = v.temperatureUnit === 'F' ? ((v.temperature - 32) * 5) / 9 : v.temperature;
    t.push({ key: 'temp', label: 'Temperature', unit: `°${v.temperatureUnit ?? 'C'}`, value: String(v.temperature), status: band(c, 36.1, 38, 37.5) });
  }
  if (v.oxygenSaturation !== null) {
    t.push({ key: 'spo2', label: 'SpO₂', unit: '%', value: String(v.oxygenSaturation), status: v.oxygenSaturation < 95 ? 'low' : 'normal' });
  }
  if (v.weight !== null) t.push({ key: 'wt', label: 'Weight', unit: 'kg', value: String(v.weight), status: null });
  if (v.height !== null) t.push({ key: 'ht', label: 'Height', unit: 'cm', value: String(v.height), status: null });
  if (v.bmi !== null) t.push({ key: 'bmi', label: 'BMI', unit: 'kg/m²', value: String(v.bmi), status: v.bmi < 18.5 ? 'low' : v.bmi >= 30 ? 'high' : v.bmi >= 25 ? 'elevated' : 'normal' });
  return t;
}

export const STATUS_LABEL: Record<VitalStatus, string> = {
  normal: 'Normal',
  low: 'Low',
  elevated: 'Elevated',
  high: 'High',
};
