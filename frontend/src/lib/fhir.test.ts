import { describe, expect, it } from 'vitest';
import { buildBundle } from './fhir';
import { normalizeResponse } from './normalize';
import { parseDictation } from './demoParser';
import type { Encounter, Medication, Patient } from './types';

const patient: Patient = { id: 'p1', name: 'Maria Lopez', age: 50, gender: 'female', allergies: ['Penicillin'], createdAt: '' };

describe('buildBundle', () => {
  it('reflects edited medications and vitals', () => {
    const r = parseDictation('Amoxicillin 500 mg three times daily for 7 days, BP 128 over 82');
    const meds: Medication[] = r.medications.map((m, i) => ({ ...m, id: `m${i}`, confirmed: true }));
    const enc = { id: 'e1', patientId: 'p1', allergies: [], diagnoses: ['Otitis media'], medications: meds, vitals: r.vitals } as unknown as Encounter;
    const b = buildBundle(patient, enc, { when: '2026-01-01T00:00:00Z' });
    const types = b.entry.map((e) => e.resource.resourceType);
    expect(types).toEqual(expect.arrayContaining(['Patient', 'AllergyIntolerance', 'Condition', 'Observation', 'MedicationRequest']));
    const mr = b.entry.find((e) => e.resource.resourceType === 'MedicationRequest')!.resource as { dosageInstruction: { doseAndRate: { doseQuantity: { value: number } }[] }[] };
    expect(mr.dosageInstruction[0].doseAndRate[0].doseQuantity.value).toBe(500);
  });
});

describe('normalizeResponse', () => {
  it('coerces numeric strings and null fields', () => {
    const r = normalizeResponse({
      transcript: 'x', llmConfidence: '0.82', warnings: ['w'],
      extraction: { patient: null, vitals: { heartRate: '72', temperature: null }, symptoms: [], allergies: null, diagnosis: ['Flu'],
        medications: [{ medicationName: 'A', dosageValue: '500.0', frequencyCode: 'BID', durationValue: null }] },
    });
    expect(r.confidence).toBe(0.82);
    expect(r.vitals?.heartRate).toBe(72);
    expect(r.medications[0].dosageValue).toBe(500);
    expect(r.medications[0].frequencyCode).toBe('BID');
    expect(r.allergies).toEqual([]);
    expect(r.diagnoses).toEqual(['Flu']);
  });
});
