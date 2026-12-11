'use client';

import { Braces, Check, Copy, Download, FileText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useActiveRecord } from '@/lib/active';
import { cn, copyText, downloadFile } from '@/lib/utils';

export function FhirPanel() {
  const rec = useActiveRecord();
  const [tab, setTab] = useState<'fhir' | 'transcript'>('fhir');
  const json = useMemo(() => (rec ? JSON.stringify(rec.bundle, null, 2) : ''), [rec]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    rec?.bundle.entry.forEach((e) => { const t = String(e.resource.resourceType); c[t] = (c[t] ?? 0) + 1; });
    return c;
  }, [rec]);

  const doCopy = async (text: string, what: string) => {
    if (await copyText(text)) toast.success(`${what} copied`);
    else toast.error('Copy failed');
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 p-4 pb-0">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Inspector</h2>
          {rec && <span className="text-xs text-muted-foreground">{rec.readOnly ? 'Signed record' : 'Live draft'}</span>}
        </div>
        <div role="tablist" aria-label="Inspector view" className="flex rounded-lg bg-muted p-0.5 text-xs font-medium">
          {([['fhir', 'FHIR bundle', Braces], ['transcript', 'Transcript', FileText]] as const).map(([k, label, Icon]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={cn('flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 transition-colors', tab === k ? 'bg-card text-foreground shadow-card' : 'text-muted-foreground hover:text-foreground')}>
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {!rec ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <Braces className="mb-3 h-7 w-7 text-muted-foreground/60" aria-hidden />
          <p className="text-sm font-medium">Nothing to inspect yet</p>
          <p className="mt-1 text-xs text-muted-foreground">The FHIR R4 bundle appears here after a dictation and updates as you edit medications.</p>
        </div>
      ) : tab === 'fhir' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(counts).map(([t, n]) => <span key={t} className="chip py-0.5 text-[11px]">{t} <span className="tabular-nums text-muted-foreground">×{n}</span></span>)}
          </div>
          <div className="flex gap-2">
            <button className="btn btn-sm" onClick={() => doCopy(json, 'FHIR JSON')}><Copy className="h-3.5 w-3.5" /> Copy</button>
            <button className="btn btn-sm" onClick={() => downloadFile('fhir-bundle.json', json)}><Download className="h-3.5 w-3.5" /> Download</button>
          </div>
          <pre tabIndex={0} aria-label="FHIR bundle JSON" className="scroll-thin min-h-0 flex-1 overflow-auto rounded-lg border border-border bg-subtle p-3 font-mono text-[11px] leading-relaxed">{json}</pre>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <button className="btn btn-sm self-start" disabled={!rec.encounter.transcript} onClick={() => doCopy(rec.encounter.transcript, 'Transcript')}>
            <Copy className="h-3.5 w-3.5" /> Copy transcript
          </button>
          <div tabIndex={0} className="scroll-thin min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-subtle p-3 text-sm leading-relaxed">
            {rec.encounter.transcript || <span className="text-muted-foreground">No transcript recorded (manual prescription).</span>}
          </div>
        </div>
      )}
      <p className="flex items-center gap-1.5 border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
        <Check className="h-3 w-3" aria-hidden /> FHIR R4 collection bundle built in your browser
      </p>
    </div>
  );
}
