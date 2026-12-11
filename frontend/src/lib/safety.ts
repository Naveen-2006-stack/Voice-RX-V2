import type { Medication, SafetyAlert } from './types';

/** Allergy class -> member drug names (generic + common brands). Deliberately small and conservative. */
export const ALLERGY_CLASSES: Record<string, string[]> = {
  penicillin: ['penicillin', 'amoxicillin', 'ampicillin', 'augmentin', 'amoxicillin-clavulanate', 'flucloxacillin', 'dicloxacillin', 'piperacillin', 'nafcillin', 'oxacillin'],
  sulfa: ['sulfamethoxazole', 'trimethoprim-sulfamethoxazole', 'bactrim', 'septra', 'sulfadiazine', 'sulfasalazine', 'co-trimoxazole', 'cotrimoxazole'],
  nsaid: ['ibuprofen', 'naproxen', 'diclofenac', 'ketorolac', 'meloxicam', 'celecoxib', 'indomethacin', 'aspirin', 'advil', 'motrin', 'aleve'],
  cephalosporin: ['cephalexin', 'cefuroxime', 'cefazolin', 'ceftriaxone', 'cefdinir', 'cefixime', 'cefpodoxime', 'keflex'],
  macrolide: ['azithromycin', 'clarithromycin', 'erythromycin', 'zithromax'],
  fluoroquinolone: ['ciprofloxacin', 'levofloxacin', 'moxifloxacin', 'ofloxacin', 'cipro'],
  opioid: ['codeine', 'morphine', 'oxycodone', 'hydrocodone', 'tramadol', 'fentanyl', 'hydromorphone'],
  statin: ['atorvastatin', 'simvastatin', 'rosuvastatin', 'pravastatin', 'lovastatin'],
};

const CLASS_ALIASES: Record<string, string> = {
  penicillins: 'penicillin',
  'penicillin-class': 'penicillin',
  sulfonamide: 'sulfa',
  sulfonamides: 'sulfa',
  'sulfa drugs': 'sulfa',
  nsaids: 'nsaid',
  'anti-inflammatories': 'nsaid',
  cephalosporins: 'cephalosporin',
  macrolides: 'macrolide',
  quinolones: 'fluoroquinolone',
  fluoroquinolones: 'fluoroquinolone',
  opioids: 'opioid',
  opiates: 'opioid',
  statins: 'statin',
};

/** Brand/generic synonyms collapsed to a canonical name for duplicate detection. */
const SYNONYMS: Record<string, string> = {
  tylenol: 'acetaminophen',
  paracetamol: 'acetaminophen',
  advil: 'ibuprofen',
  motrin: 'ibuprofen',
  aleve: 'naproxen',
  glucophage: 'metformin',
  lipitor: 'atorvastatin',
  zocor: 'simvastatin',
  norvasc: 'amlodipine',
  zestril: 'lisinopril',
  prinivil: 'lisinopril',
  keflex: 'cephalexin',
  zithromax: 'azithromycin',
  cipro: 'ciprofloxacin',
  amoxil: 'amoxicillin',
};

export function normalizeDrugName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/\b(hydrochloride|hcl|sodium|potassium|besylate|maleate|tartrate|succinate|er|xr|sr|tablets?|capsules?)\b/g, ' ')
    .replace(/[^a-z\- ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return SYNONYMS[base] ?? base;
}

function classFor(allergy: string): string | null {
  const a = allergy.toLowerCase().trim();
  if (CLASS_ALIASES[a]) return CLASS_ALIASES[a];
  for (const key of Object.keys(ALLERGY_CLASSES)) {
    if (new RegExp(`\\b${key}s?\\b`).test(a)) return key;
  }
  // A specific drug allergy (e.g. "Amoxicillin") implies its whole class (e.g. Augmentin).
  const drug = normalizeDrugName(allergy);
  for (const [key, members] of Object.entries(ALLERGY_CLASSES)) {
    if (members.includes(drug)) return key;
  }
  return null;
}

function stem(s: string): string {
  return s.toLowerCase().replace(/[^a-z]/g, '');
}

/**
 * Returns safety alerts for a medication list against known allergies:
 *  - allergy conflicts (direct name match or same drug class)
 *  - duplicate drugs within the list
 */
export function checkSafety(medications: Medication[], allergies: string[]): SafetyAlert[] {
  const alerts: SafetyAlert[] = [];
  const cleanAllergies = Array.from(new Set(allergies.map((a) => a.trim()).filter(Boolean)));

  for (const med of medications) {
    const name = normalizeDrugName(med.medicationName);
    if (!name) continue;
    for (const allergy of cleanAllergies) {
      const a = allergy.toLowerCase();
      const cls = classFor(allergy);
      const direct = a.length >= 3 && (name.includes(a) || a.includes(name));
      const sameClass =
        cls !== null &&
        ALLERGY_CLASSES[cls].some((d) => name === d || name.includes(d) || (d.length > 5 && stem(d) === stem(name)));
      if (direct || sameClass) {
        alerts.push({
          id: `allergy:${med.id}:${stem(allergy)}`,
          kind: 'allergy',
          medicationIds: [med.id],
          message: direct && !sameClass
            ? `${med.medicationName} matches the recorded allergy "${allergy}".`
            : `${med.medicationName} belongs to the ${cls} class; patient has a recorded "${allergy}" allergy.`,
        });
        break;
      }
    }
  }

  const seen = new Map<string, Medication>();
  for (const med of medications) {
    const name = normalizeDrugName(med.medicationName);
    if (!name) continue;
    const first = seen.get(name);
    if (first) {
      alerts.push({
        id: `duplicate:${first.id}:${med.id}`,
        kind: 'duplicate',
        medicationIds: [first.id, med.id],
        message: `${med.medicationName} appears more than once in this prescription.`,
      });
    } else {
      seen.set(name, med);
    }
  }
  return alerts;
}
