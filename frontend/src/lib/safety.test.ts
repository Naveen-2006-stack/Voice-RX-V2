import { describe, expect, it } from 'vitest';
import { checkSafety, normalizeDrugName } from './safety';
import type { Medication } from './types';

const med = (id: string, medicationName: string): Medication => ({
  id, medicationName, dosageValue: 500, dosageUnit: 'mg', frequencyCode: 'TID', frequencyText: null, route: null, routeText: null,
  durationValue: 7, durationUnit: 'day', prnReason: null, patientInstructions: null, notes: null, quantity: null, refills: null, confirmed: false,
});

describe('checkSafety', () => {
  it('flags a direct allergy match', () => {
    const a = checkSafety([med('1', 'Amoxicillin')], ['Amoxicillin']);
    expect(a).toHaveLength(1);
    expect(a[0].kind).toBe('allergy');
  });

  it('flags drug-class conflicts (penicillin -> amoxicillin, sulfa, NSAIDs)', () => {
    expect(checkSafety([med('1', 'Amoxicillin')], ['Penicillin'])).toHaveLength(1);
    expect(checkSafety([med('1', 'Augmentin')], ['penicillins'])).toHaveLength(1);
    expect(checkSafety([med('1', 'Bactrim')], ['Sulfa'])).toHaveLength(1);
    expect(checkSafety([med('1', 'Ibuprofen')], ['NSAIDs'])).toHaveLength(1);
  });

  it('treats a specific drug allergy as its class (amoxicillin allergy -> Augmentin, ampicillin)', () => {
    expect(checkSafety([med('1', 'Augmentin')], ['Amoxicillin'])).toHaveLength(1);
    expect(checkSafety([med('1', 'Ampicillin')], ['amoxicillin'])).toHaveLength(1);
    expect(checkSafety([med('1', 'Metformin')], ['Amoxicillin'])).toEqual([]);
  });

  it('does not flag unrelated drugs', () => {
    expect(checkSafety([med('1', 'Metformin')], ['Penicillin', 'Sulfa'])).toEqual([]);
    expect(checkSafety([med('1', 'Azithromycin')], ['Penicillin'])).toEqual([]);
  });

  it('flags duplicate drugs including brand/generic synonyms', () => {
    const a = checkSafety([med('1', 'Acetaminophen'), med('2', 'Tylenol'), med('3', 'Metformin')], []);
    expect(a).toHaveLength(1);
    expect(a[0].kind).toBe('duplicate');
    expect(a[0].medicationIds).toEqual(['1', '2']);
  });

  it('returns stable ids so acknowledgements survive re-renders', () => {
    const meds = [med('1', 'Amoxicillin')];
    expect(checkSafety(meds, ['Penicillin'])[0].id).toBe(checkSafety(meds, ['Penicillin'])[0].id);
  });
});

describe('normalizeDrugName', () => {
  it('strips salts and punctuation', () => {
    expect(normalizeDrugName('Metformin HCl (Glucophage)')).toBe('metformin');
  });
});
