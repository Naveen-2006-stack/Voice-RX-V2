import type { ExtractionResult, FrequencyCode, Gender, Symptom, Vitals } from './types';

/**
 * Narrow, rule-based dictation parser used by Demo mode. It understands a small set of
 * phrasings ("Amoxicillin 500 mg three times daily for 7 days, BP 128 over 82") and nothing more.
 */

const STOP_WORDS = new Set([
  'prescribe', 'prescribed', 'start', 'started', 'give', 'given', 'take', 'taking', 'add', 'continue', 'and', 'then', 'with', 'of', 'a', 'an', 'the',
  'patient', 'is', 'on', 'for', 'to', 'at', 'dose', 'dosage', 'rx', 'plus', 'also', 'will', 'we', 'i', 'mg', 'tablet', 'tablets', 'capsule', 'capsules',
  'weight', 'height', 'bp', 'hr', 'rr', 'temp', 'about', 'around', 'approximately', 'is', 'was', 'has', 'weighs', 'pulse', 'rate',
]);

const DOSE_RE = /\b([A-Za-z][A-Za-z-]{2,})(?:\s+(?:hydrochloride|hcl|sodium|er|xr|sr))?\s+(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|units?)\b/gi;

const FREQ_RULES: [RegExp, FrequencyCode, string][] = [
  [/\b(?:every other day|alternate days?)\b/i, 'QOD', 'every other day'],
  [/\b(?:four times (?:a |per )?(?:day|daily)|qid|4 times (?:a |per )?(?:day|daily))\b/i, 'QID', 'four times daily'],
  [/\b(?:three times (?:a |per )?(?:day|daily)|tid|3 times (?:a |per )?(?:day|daily)|thrice daily)\b/i, 'TID', 'three times daily'],
  [/\b(?:twice (?:a |per )?(?:day|daily)|two times (?:a |per )?(?:day|daily)|2 times (?:a |per )?(?:day|daily)|bid|b\.i\.d)\b/i, 'BID', 'twice daily'],
  [/\b(?:at bedtime|before bed|nightly|at night|qhs)\b/i, 'QHS', 'at bedtime'],
  [/\bevery 4 hours\b/i, 'Q4H', 'every 4 hours'],
  [/\bevery 6 hours\b/i, 'Q6H', 'every 6 hours'],
  [/\bevery 8 hours\b/i, 'Q8H', 'every 8 hours'],
  [/\bevery 12 hours\b/i, 'Q12H', 'every 12 hours'],
  [/\b(?:once (?:a |per )?(?:day|daily)|one time (?:a |per )?day|every day|daily|qd|every morning|in the morning)\b/i, 'QD', 'once daily'],
  [/\b(?:as needed|prn|when needed)\b/i, 'PRN', 'as needed'],
];

const ROUTE_RULES: [RegExp, string][] = [
  [/\b(?:by mouth|orally|oral|po)\b/i, 'oral'],
  [/\b(?:topically|topical)\b/i, 'topical'],
  [/\b(?:inhaled|inhalation|inhaler)\b/i, 'inhalation'],
  [/\b(?:intravenous|iv)\b/i, 'intravenous'],
  [/\b(?:intramuscular|im)\b/i, 'intramuscular'],
];

const KNOWN_SYMPTOMS = [
  'sore throat', 'chest pain', 'shortness of breath', 'abdominal pain', 'back pain', 'runny nose', 'nasal congestion', 'loss of appetite',
  'cough', 'fever', 'headache', 'nausea', 'vomiting', 'fatigue', 'dizziness', 'diarrhea', 'rash', 'congestion', 'wheezing', 'chills', 'sneezing',
];

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fourteen: 14, twenty: 20, thirty: 30 };

function toNum(s: string): number {
  const n = Number(s);
  return Number.isFinite(n) ? n : NUMBER_WORDS[s.toLowerCase()] ?? NaN;
}

function titleCase(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

function parseMedications(text: string): ExtractionResult['medications'] {
  const matches = Array.from(text.matchAll(DOSE_RE));
  const meds: ExtractionResult['medications'] = [];
  matches.forEach((m, i) => {
    const name = m[1];
    if (STOP_WORDS.has(name.toLowerCase())) return;
    // Clause after this dose, up to the next medication match or sentence end.
    const start = (m.index ?? 0) + m[0].length;
    const nextStart = matches[i + 1]?.index ?? text.length;
    let clause = text.slice(start, nextStart);
    const end = clause.search(/[.;\n]/);
    if (end >= 0) clause = clause.slice(0, end);

    let frequencyCode: FrequencyCode | null = null;
    let frequencyText: string | null = null;
    for (const [re, code, label] of FREQ_RULES) {
      if (re.test(clause)) {
        frequencyCode = code;
        frequencyText = label;
        break;
      }
    }
    let route: string | null = null;
    for (const [re, r] of ROUTE_RULES) {
      if (re.test(clause)) {
        route = r;
        break;
      }
    }
    const dur = clause.match(/\bfor\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|fourteen)\s+(day|week|month)s?\b/i);
    const prn = clause.match(/\b(?:as needed|prn)\s+for\s+([a-z ]{3,30}?)(?:[,.]|$|\s+and\b)/i);

    meds.push({
      medicationName: titleCase(name),
      dosageValue: Number(m[2]),
      dosageUnit: m[3].toLowerCase().replace(/^units?$/, 'units'),
      frequencyCode,
      frequencyText,
      route,
      routeText: route,
      durationValue: dur ? toNum(dur[1]) : null,
      durationUnit: dur ? dur[2].toLowerCase() : null,
      prnReason: prn ? prn[1].trim() : null,
      patientInstructions: null,
      notes: null,
      quantity: null,
      refills: null,
    });
  });
  return meds;
}

function parseVitals(text: string): Vitals | null {
  const v: Vitals = {
    bloodPressureSystolic: null, bloodPressureDiastolic: null, heartRate: null, respiratoryRate: null,
    temperature: null, temperatureUnit: null, oxygenSaturation: null, weight: null, height: null, bmi: null,
  };
  const bp =
    text.match(/\b(?:bp|blood pressure)\b[^\d]{0,15}(\d{2,3})\s*(?:\/|over)\s*(\d{2,3})/i) ||
    text.match(/\b(\d{2,3})\s*(?:\/|over)\s*(\d{2,3})\s*(?:mmhg)?/i);
  if (bp) {
    const s = Number(bp[1]);
    const d = Number(bp[2]);
    if (s >= 60 && s <= 260 && d >= 30 && d <= 160 && s > d) {
      v.bloodPressureSystolic = s;
      v.bloodPressureDiastolic = d;
    }
  }
  const hr = text.match(/\b(?:heart rate|hr|pulse)\b[^\d]{0,10}(\d{2,3})\b/i);
  if (hr) v.heartRate = Number(hr[1]);
  const rr = text.match(/\b(?:respiratory rate|resp(?:iratory)? rate|rr)\b[^\d]{0,10}(\d{1,2})\b/i);
  if (rr) v.respiratoryRate = Number(rr[1]);
  const temp = text.match(/\btemp(?:erature)?\b[^\d]{0,10}(\d{2,3}(?:\.\d)?)\s*(?:°|degrees)?\s*([cf])?\b/i);
  if (temp) {
    const t = Number(temp[1]);
    v.temperature = t;
    v.temperatureUnit = temp[2] ? (temp[2].toUpperCase() as 'C' | 'F') : t > 45 ? 'F' : 'C';
  }
  const spo2 = text.match(/\b(?:spo2|sp o2|oxygen saturation|o2 sat(?:uration)?|saturation)\b[^\d]{0,12}(\d{2,3})\b/i);
  if (spo2) v.oxygenSaturation = Number(spo2[1]);
  const wt = text.match(/\b(\d{2,3}(?:\.\d)?)\s*(kg|kilograms?|lbs?|pounds?)\b/i);
  if (wt) {
    const raw = Number(wt[1]);
    v.weight = /^(kg|kilo)/i.test(wt[2]) ? raw : Math.round(raw * 0.4536 * 10) / 10;
  }
  const any = Object.entries(v).some(([k, val]) => k !== 'temperatureUnit' && val !== null);
  return any ? v : null;
}

function splitList(s: string): string[] {
  return s
    .split(/,|\band\b|;/i)
    .map((x) => x.trim().replace(/^(?:to|a|an|the)\s+/i, '').replace(/\s+/g, ' '))
    .filter((x) => x.length >= 3 && x.length <= 40 && !/^(?:no|none|known)$/i.test(x));
}

export function parseDictation(input: string): ExtractionResult {
  const text = input.replace(/\s+/g, ' ').trim();

  const allergies: string[] = [];
  const allergyRe = /\b(?:allergic to|allergy to|allergies:?|known allergies include|allergic)\s+([^.;]+)/gi;
  for (const m of text.matchAll(allergyRe)) {
    // stop the clause at vitals or prescribing phrases
    const clause = m[1].split(/\b(?:prescribe|start|bp|blood pressure|heart rate|pulse|temp)\b/i)[0];
    allergies.push(...splitList(clause));
  }

  // Remove allergy clause before looking for medications so "allergic to penicillin 500 mg" can't misparse.
  const medText = text.replace(allergyRe, ' ');
  const medications = parseMedications(medText);

  const symptoms: Symptom[] = [];
  const lower = text.toLowerCase();
  for (const s of KNOWN_SYMPTOMS) {
    if (new RegExp(`\\b${s}\\b`).test(lower) && !symptoms.some((x) => x.name.includes(s) || s.includes(x.name))) {
      symptoms.push({ name: s, severity: null, onset: null, duration: null, notes: null });
    }
  }

  const diagnoses: string[] = [];
  const dx = text.match(/\b(?:diagnos(?:is|ed with)|assessment)\s*(?:is|of|:)?\s*([^.;,]+)/i);
  if (dx) diagnoses.push(dx[1].trim());

  let patient: ExtractionResult['patient'] = null;
  const demo = text.match(/\b(\d{1,3})[- ]year[- ]old\s+(male|female|man|woman|boy|girl)?/i);
  const nameM = text.match(/\b(?:[Pp]atient(?: name)?(?: is)?|[Nn]ame is)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)\b/);
  if (demo || nameM) {
    const g = demo?.[2]?.toLowerCase();
    const gender: Gender | null = g ? (/^(male|man|boy)$/.test(g) ? 'male' : 'female') : null;
    patient = { name: nameM ? nameM[1] : null, age: demo ? Number(demo[1]) : null, gender };
  }

  const fu = text.match(/\bfollow[- ]?up\s+(?:in|after|with)?\s*([^.;]+)/i);

  return {
    patient,
    transcript: input.trim(),
    medications,
    vitals: parseVitals(text),
    symptoms,
    diagnoses,
    allergies: Array.from(new Set(allergies)),
    clinicalNotes: null,
    plan: null,
    followUp: fu ? fu[0].trim().replace(/^follow[- ]?up/i, 'Follow-up').replace(/\s+/g, ' ') : null,
    confidence: null,
    warnings: [],
    processingTimeMs: null,
  };
}

export const SAMPLE_DICTATIONS = [
  'Amoxicillin 500 mg three times daily for 7 days, BP 128 over 82',
  'Patient has a cough and fever for three days. Temp 38.4, heart rate 96, SpO2 97. Azithromycin 250 mg once daily for 5 days. Follow up in 1 week.',
  'Ibuprofen 400 mg as needed for back pain, and Metformin 500 mg twice daily. Blood pressure 142/91.',
];
