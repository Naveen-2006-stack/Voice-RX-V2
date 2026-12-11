import { describe, expect, it } from 'vitest';
import { parseDictation } from './demoParser';

describe('parseDictation', () => {
  it('parses the headline sample dictation', () => {
    const r = parseDictation('Amoxicillin 500 mg three times daily for 7 days, BP 128 over 82');
    expect(r.medications).toHaveLength(1);
    const m = r.medications[0];
    expect(m.medicationName).toBe('Amoxicillin');
    expect(m.dosageValue).toBe(500);
    expect(m.dosageUnit).toBe('mg');
    expect(m.frequencyCode).toBe('TID');
    expect(m.durationValue).toBe(7);
    expect(m.durationUnit).toBe('day');
    expect(r.vitals?.bloodPressureSystolic).toBe(128);
    expect(r.vitals?.bloodPressureDiastolic).toBe(82);
  });

  it('parses multiple medications with their own frequencies', () => {
    const r = parseDictation('Ibuprofen 400 mg as needed for back pain, and Metformin 500 mg twice daily by mouth.');
    expect(r.medications.map((m) => m.medicationName)).toEqual(['Ibuprofen', 'Metformin']);
    expect(r.medications[0].frequencyCode).toBe('PRN');
    expect(r.medications[1].frequencyCode).toBe('BID');
    expect(r.medications[1].route).toBe('oral');
  });

  it('parses vitals, symptoms and follow-up', () => {
    const r = parseDictation(
      'Patient has a cough and fever. Temp 38.4, heart rate 96, SpO2 97, BP 130/85. Azithromycin 250 mg once daily for 5 days. Follow up in 1 week.',
    );
    expect(r.vitals).toMatchObject({ heartRate: 96, oxygenSaturation: 97, temperature: 38.4, temperatureUnit: 'C', bloodPressureSystolic: 130, bloodPressureDiastolic: 85 });
    expect(r.symptoms.map((s) => s.name)).toEqual(expect.arrayContaining(['cough', 'fever']));
    expect(r.followUp).toMatch(/1 week/);
  });

  it('infers Fahrenheit for high temperature values', () => {
    expect(parseDictation('Temperature 101.2').vitals?.temperatureUnit).toBe('F');
  });

  it('extracts allergies and does not treat them as medications', () => {
    const r = parseDictation('Allergic to penicillin and sulfa. Prescribe Cephalexin 500 mg four times daily for 10 days');
    expect(r.allergies).toEqual(['penicillin', 'sulfa']);
    expect(r.medications).toHaveLength(1);
    expect(r.medications[0].frequencyCode).toBe('QID');
  });

  it('extracts patient demographics', () => {
    const r = parseDictation('Patient John Smith is a 45-year-old male.');
    expect(r.patient).toEqual({ name: 'John Smith', age: 45, gender: 'male' });
  });

  it('returns nothing for unrelated text', () => {
    const r = parseDictation('The weather is lovely today.');
    expect(r.medications).toEqual([]);
    expect(r.vitals).toBeNull();
    expect(r.symptoms).toEqual([]);
  });
});
