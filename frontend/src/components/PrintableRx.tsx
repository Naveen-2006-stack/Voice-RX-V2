'use client';

import { useEffect } from 'react';
import { sigText, vitalsSummary } from '@/lib/format';
import { useStore } from '@/lib/store';
import { formatDate } from '@/lib/utils';

/** Plain, high-contrast prescription page. Only visible when printing. */
export function PrintableRx() {
  const target = useStore((s) => s.printTarget);
  const set = useStore((s) => s.set);

  useEffect(() => {
    const clear = () => set({ printTarget: null });
    window.addEventListener('afterprint', clear);
    return () => window.removeEventListener('afterprint', clear);
  }, [set]);

  if (!target) return null;
  const { patient, encounter, signedAt } = target;
  const allergies = Array.from(new Set([...patient.allergies, ...encounter.allergies]));
  const vitals = vitalsSummary(encounter.vitals);
  const unsigned = !signedAt;

  return (
    <div className="print-only text-black" style={{ fontFamily: 'Georgia, "Times New Roman", serif' }} aria-hidden="true">
      <div style={{ borderBottom: '2px solid #000', paddingBottom: 8, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h1 style={{ fontSize: 26, fontWeight: 700, margin: 0 }}>℞ Prescription</h1>
        <span style={{ fontSize: 13 }}>{formatDate(signedAt ?? new Date().toISOString())}</span>
      </div>

      <table style={{ width: '100%', fontSize: 14, marginBottom: 16 }}>
        <tbody>
          <tr><td style={{ width: 110, color: '#444' }}>Patient</td><td><strong>{patient.name}</strong>{patient.age !== null ? `, ${patient.age} y` : ''}, {patient.gender}</td></tr>
          <tr><td style={{ color: '#444' }}>Allergies</td><td>{allergies.length ? allergies.join(', ') : 'None recorded'}</td></tr>
          {encounter.diagnoses.length > 0 && <tr><td style={{ color: '#444' }}>Diagnosis</td><td>{encounter.diagnoses.join('; ')}</td></tr>}
          {vitals.length > 0 && <tr><td style={{ color: '#444' }}>Vitals</td><td>{vitals.join(' · ')}</td></tr>}
        </tbody>
      </table>

      <ol style={{ paddingLeft: 20, fontSize: 15, lineHeight: 1.5 }}>
        {encounter.medications.map((m) => (
          <li key={m.id} style={{ marginBottom: 14, breakInside: 'avoid' }}>
            <strong>{m.medicationName}{m.dosageValue !== null ? ` ${m.dosageValue}${m.dosageUnit ? ` ${m.dosageUnit}` : ''}` : ''}</strong>
            <div>Sig: {sigText(m)}</div>
            {(m.quantity !== null || m.refills !== null) && (
              <div style={{ fontSize: 13, color: '#333' }}>
                {m.quantity !== null ? `Dispense: ${m.quantity}` : ''}{m.quantity !== null && m.refills !== null ? ' · ' : ''}{m.refills !== null ? `Refills: ${m.refills}` : ''}
              </div>
            )}
            {m.patientInstructions && <div style={{ fontSize: 13, color: '#333' }}>Instructions: {m.patientInstructions}</div>}
          </li>
        ))}
      </ol>

      {encounter.followUp && <p style={{ fontSize: 14 }}>Follow-up: {encounter.followUp}</p>}

      <div style={{ marginTop: 56, display: 'flex', gap: 40, fontSize: 13 }}>
        <div style={{ flex: 1 }}>
          <div style={{ borderTop: '1px solid #000', paddingTop: 4 }}>Prescriber signature</div>
        </div>
        <div style={{ width: 180 }}>
          <div style={{ borderTop: '1px solid #000', paddingTop: 4 }}>Date</div>
        </div>
      </div>

      <p style={{ marginTop: 40, fontSize: 11, color: '#333', borderTop: '1px solid #999', paddingTop: 8 }}>
        {unsigned && <strong>UNSIGNED DRAFT. </strong>}AI-generated draft — verify before use. Prepared with Voice RX; the prescriber is responsible for confirming every item.
      </p>
    </div>
  );
}
