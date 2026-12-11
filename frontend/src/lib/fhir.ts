import { doseText, frequencyLabel, routePhrase, sigText } from './format';
import type { Encounter, FhirBundle, FrequencyCode, Medication, Patient, Vitals } from './types';

const LOINC = 'http://loinc.org';
const UCUM = 'http://unitsofmeasure.org';

const FREQ_TIMING: Record<FrequencyCode, { frequency: number; period: number; periodUnit: string } | null> = {
  QD: { frequency: 1, period: 1, periodUnit: 'd' },
  BID: { frequency: 2, period: 1, periodUnit: 'd' },
  TID: { frequency: 3, period: 1, periodUnit: 'd' },
  QID: { frequency: 4, period: 1, periodUnit: 'd' },
  QOD: { frequency: 1, period: 2, periodUnit: 'd' },
  QHS: { frequency: 1, period: 1, periodUnit: 'd' },
  Q4H: { frequency: 1, period: 4, periodUnit: 'h' },
  Q6H: { frequency: 1, period: 6, periodUnit: 'h' },
  Q8H: { frequency: 1, period: 8, periodUnit: 'h' },
  Q12H: { frequency: 1, period: 12, periodUnit: 'h' },
  AC: null,
  PC: null,
  PRN: null,
};

const UCUM_DURATION: Record<string, string> = { day: 'd', week: 'wk', month: 'mo', hour: 'h', year: 'a' };

type Resource = Record<string, unknown>;

function observation(id: string, patientRef: string, when: string, code: string, display: string, extra: Resource): Resource {
  return {
    resourceType: 'Observation',
    id,
    status: 'preliminary',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' }] }],
    code: { coding: [{ system: LOINC, code, display }], text: display },
    subject: { reference: patientRef },
    effectiveDateTime: when,
    ...extra,
  };
}

function qty(value: number, unit: string, ucum = unit) {
  return { value, unit, system: UCUM, code: ucum };
}

export function vitalsObservations(v: Vitals | null, patientRef: string, when: string, encId: string): Resource[] {
  if (!v) return [];
  const out: Resource[] = [];
  if (v.bloodPressureSystolic !== null && v.bloodPressureDiastolic !== null) {
    out.push(
      observation(`${encId}-bp`, patientRef, when, '85354-9', 'Blood pressure panel', {
        component: [
          { code: { coding: [{ system: LOINC, code: '8480-6', display: 'Systolic blood pressure' }] }, valueQuantity: qty(v.bloodPressureSystolic, 'mmHg', 'mm[Hg]') },
          { code: { coding: [{ system: LOINC, code: '8462-4', display: 'Diastolic blood pressure' }] }, valueQuantity: qty(v.bloodPressureDiastolic, 'mmHg', 'mm[Hg]') },
        ],
      }),
    );
  }
  if (v.heartRate !== null) out.push(observation(`${encId}-hr`, patientRef, when, '8867-4', 'Heart rate', { valueQuantity: qty(v.heartRate, '/min') }));
  if (v.respiratoryRate !== null) out.push(observation(`${encId}-rr`, patientRef, when, '9279-1', 'Respiratory rate', { valueQuantity: qty(v.respiratoryRate, '/min') }));
  if (v.temperature !== null) {
    const unit = v.temperatureUnit === 'F' ? '[degF]' : 'Cel';
    out.push(observation(`${encId}-temp`, patientRef, when, '8310-5', 'Body temperature', { valueQuantity: qty(v.temperature, v.temperatureUnit === 'F' ? 'degF' : 'degC', unit) }));
  }
  if (v.oxygenSaturation !== null) out.push(observation(`${encId}-spo2`, patientRef, when, '59408-5', 'Oxygen saturation in Arterial blood by Pulse oximetry', { valueQuantity: qty(v.oxygenSaturation, '%') }));
  if (v.weight !== null) out.push(observation(`${encId}-wt`, patientRef, when, '29463-7', 'Body weight', { valueQuantity: qty(v.weight, 'kg') }));
  if (v.height !== null) out.push(observation(`${encId}-ht`, patientRef, when, '8302-2', 'Body height', { valueQuantity: qty(v.height, 'cm') }));
  if (v.bmi !== null) out.push(observation(`${encId}-bmi`, patientRef, when, '39156-5', 'Body mass index', { valueQuantity: qty(v.bmi, 'kg/m2') }));
  return out;
}

export function medicationRequest(m: Medication, patientRef: string, when: string, status: 'draft' | 'active'): Resource {
  const dose = doseText(m);
  const timing = m.frequencyCode ? FREQ_TIMING[m.frequencyCode] : null;
  const dosage: Resource = { text: sigText(m) };
  if (m.patientInstructions) dosage.patientInstruction = m.patientInstructions;
  const route = routePhrase(m);
  if (route) dosage.route = { text: route };
  if (timing || m.durationValue !== null) {
    const repeat: Resource = { ...(timing ?? {}) };
    if (m.durationValue !== null) {
      repeat.duration = m.durationValue;
      repeat.durationUnit = UCUM_DURATION[(m.durationUnit || 'day').replace(/s$/, '')] ?? 'd';
    }
    dosage.timing = { repeat, code: { text: frequencyLabel(m) ?? undefined } };
  }
  if (m.frequencyCode === 'PRN') dosage.asNeededBoolean = true;
  if (m.prnReason) dosage.asNeededCodeableConcept = { text: m.prnReason };
  if (m.dosageValue !== null) dosage.doseAndRate = [{ doseQuantity: { value: m.dosageValue, unit: m.dosageUnit ?? undefined }, }];
  const res: Resource = {
    resourceType: 'MedicationRequest',
    id: m.id,
    status,
    intent: 'order',
    medicationCodeableConcept: { text: dose ? `${m.medicationName} ${dose}` : m.medicationName },
    subject: { reference: patientRef },
    authoredOn: when,
    dosageInstruction: [dosage],
  };
  const dispense: Resource = {};
  if (m.quantity !== null) dispense.quantity = { value: m.quantity };
  if (m.refills !== null) dispense.numberOfRepeatsAllowed = m.refills;
  if (Object.keys(dispense).length) res.dispenseRequest = dispense;
  if (m.notes) res.note = [{ text: m.notes }];
  return res;
}

/** Build a FHIR R4 collection Bundle that reflects the current (edited) encounter. */
export function buildBundle(patient: Patient, e: Encounter, opts: { signed?: boolean; when?: string } = {}): FhirBundle {
  const when = opts.when ?? new Date().toISOString();
  const patientRef = `Patient/${patient.id}`;
  const resources: Resource[] = [];

  const [family, ...givenRev] = patient.name.trim().split(/\s+/).reverse();
  resources.push({
    resourceType: 'Patient',
    id: patient.id,
    name: [{ text: patient.name, family, given: givenRev.reverse() }],
    gender: patient.gender,
    ...(patient.age !== null ? { extension: [{ url: 'urn:voice-rx:reported-age', valueInteger: patient.age }] } : {}),
  });

  const allergies = Array.from(new Set([...patient.allergies, ...e.allergies].map((a) => a.trim()).filter(Boolean)));
  allergies.forEach((a, i) =>
    resources.push({
      resourceType: 'AllergyIntolerance',
      id: `${e.id}-allergy-${i}`,
      patient: { reference: patientRef },
      code: { text: a },
    }),
  );

  e.diagnoses.forEach((d, i) =>
    resources.push({
      resourceType: 'Condition',
      id: `${e.id}-dx-${i}`,
      clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] },
      category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-category', code: 'encounter-diagnosis' }] }],
      code: { text: d },
      subject: { reference: patientRef },
      recordedDate: when,
    }),
  );

  resources.push(...vitalsObservations(e.vitals, patientRef, when, e.id));
  e.medications.forEach((m) => resources.push(medicationRequest(m, patientRef, when, opts.signed ? 'active' : 'draft')));

  return {
    resourceType: 'Bundle',
    type: 'collection',
    timestamp: when,
    meta: { tag: [{ system: 'urn:voice-rx', code: opts.signed ? 'clinician-signed' : 'ai-draft', display: opts.signed ? 'Signed by clinician' : 'AI-generated draft - not verified' }] },
    entry: resources.map((resource) => ({ fullUrl: `urn:uuid:${String(resource.id)}`, resource })),
  };
}
