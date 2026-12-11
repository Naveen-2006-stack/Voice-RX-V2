'use client';

import { ClipboardCopy, Download, FileText, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { encounterSummary } from '@/lib/format';
import { useStore } from '@/lib/store';
import { copyText, downloadFile } from '@/lib/utils';
import type { ActiveRecord } from '@/lib/active';

export function printRx(rec: ActiveRecord) {
  useStore.getState().set({ printTarget: { patient: rec.patient, encounter: rec.encounter, signedAt: rec.signedAt } });
  setTimeout(() => window.print(), 80);
}

export function ExportActions({ rec, compact }: { rec: ActiveRecord; compact?: boolean }) {
  const slug = rec.patient.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'patient';
  const doCopy = async (text: string, what: string) => {
    const ok = await copyText(text);
    if (ok) toast.success(`${what} copied`);
    else toast.error('Copy failed. Your browser blocked clipboard access.');
  };
  const items = [
    { label: 'Print prescription', icon: Printer, run: () => printRx(rec), disabled: rec.encounter.medications.length === 0 },
    { label: 'Download FHIR JSON', icon: Download, run: () => downloadFile(`fhir-bundle-${slug}.json`, JSON.stringify(rec.bundle, null, 2)), disabled: false },
    { label: 'Copy transcript', icon: FileText, run: () => doCopy(rec.encounter.transcript, 'Transcript'), disabled: !rec.encounter.transcript },
    { label: 'Copy summary', icon: ClipboardCopy, run: () => doCopy(encounterSummary(rec.patient, rec.encounter), 'Summary'), disabled: false },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {items.map(({ label, icon: Icon, run, disabled }) => (
        <button key={label} className="btn btn-sm" onClick={run} disabled={disabled}>
          <Icon className="h-3.5 w-3.5" /> {compact ? label.split(' ')[0] : label}
        </button>
      ))}
    </div>
  );
}
