'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle, Check, FlaskConical, Keyboard, Loader2, Mic, MicOff, Pause, Play, RotateCcw, Send, Square, Trash2,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { runDictation } from '@/lib/dictation';
import { SAMPLE_DICTATIONS } from '@/lib/demoParser';
import { useStore } from '@/lib/store';
import type { useRecorder } from '@/lib/useRecorder';
import { cn } from '@/lib/utils';
import { Kbd } from './ui';
import { Waveform } from './Waveform';

type Rec = ReturnType<typeof useRecorder>;

function fmt(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const STEPS = [
  { key: 'transcribing', label: 'Transcribing audio' },
  { key: 'extracting', label: 'Extracting medications and vitals' },
  { key: 'fhir', label: 'Building FHIR bundle' },
] as const;

function ProcessingSteps() {
  const processing = useStore((s) => s.processing);
  if (!processing) return null;
  const steps = processing.hasAudio ? STEPS : STEPS.slice(1);
  const idx = steps.findIndex((s) => s.key === processing.stage);
  return (
    <div role="status" aria-live="polite" className="mx-auto w-full max-w-sm py-4">
      <p className="mb-4 text-center text-sm font-medium">Working on your dictation…</p>
      <ol className="space-y-2.5">
        {steps.map((s, i) => {
          const done = i < idx;
          const current = i === idx;
          return (
            <li key={s.key} className={cn('flex items-center gap-3 text-sm', !done && !current && 'text-muted-foreground')}>
              <span
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded-full border',
                  done && 'border-transparent bg-accent text-accent-foreground',
                  current && 'border-accent text-accent-text',
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : current ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span className="text-[11px]">{i + 1}</span>}
              </span>
              <span className={cn(current && 'font-medium')}>{s.label}{current ? '…' : done ? ' (done)' : ''}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ErrorNotice() {
  const err = useStore((s) => s.lastError);
  const demoMode = useStore((s) => s.demoMode);
  const set = useStore((s) => s.set);
  const setDemo = useStore((s) => s.setDemoMode);
  if (!err) return null;
  const canOfferDemo = !demoMode && (err.kind === 'network' || err.kind === 'ai_unavailable');
  return (
    <div role="alert" className="mt-4 rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm text-danger">
      <div className="flex gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {err.kind === 'network' ? 'Server unreachable' : err.kind === 'ai_unavailable' ? 'AI service not available' : 'Could not process dictation'}
          </p>
          <p className="mt-0.5 opacity-90">{err.message}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {canOfferDemo && (
              <button
                className="btn btn-sm border-danger/30 text-foreground"
                onClick={() => { setDemo(true); set({ lastError: null, inputMode: 'text' }); }}
              >
                <FlaskConical className="h-3.5 w-3.5" /> Switch to Demo mode
              </button>
            )}
            <button className="btn btn-ghost btn-sm text-danger" onClick={() => set({ lastError: null })}>Dismiss</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SampleChips({ onPick }: { onPick?: () => void }) {
  const set = useStore((s) => s.set);
  return (
    <div className="flex flex-wrap justify-center gap-2" aria-label="Sample dictations">
      {SAMPLE_DICTATIONS.map((t) => (
        <button
          key={t}
          className="chip max-w-full cursor-pointer text-left font-normal transition-colors hover:border-accent/50 hover:bg-accent-soft"
          onClick={() => { set({ inputMode: 'text', draftText: t }); onPick?.(); }}
        >
          <span className="shrink-0 whitespace-nowrap text-muted-foreground">Try:</span>
          <span className="min-w-0 truncate">“{t}”</span>
        </button>
      ))}
    </div>
  );
}

export function Recorder({ rec }: { rec: Rec }) {
  const mode = useStore((s) => s.inputMode);
  const text = useStore((s) => s.draftText);
  const set = useStore((s) => s.set);
  const processing = useStore((s) => s.processing);
  const demoMode = useStore((s) => s.demoMode);
  const patientId = useStore((s) => s.selectedPatientId);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const busy = !!processing;
  const { state } = rec;

  useEffect(() => {
    if (mode === 'text') textRef.current?.focus({ preventScroll: true });
  }, [mode]);

  const live = state === 'recording' || state === 'paused';
  const statusText: Record<string, string> = {
    idle: 'Ready to record',
    requesting: 'Waiting for microphone permission',
    recording: 'Recording',
    paused: 'Paused',
    recorded: 'Recording finished. Review it, then send',
    denied: 'Microphone access denied',
    unsupported: 'Recording not supported in this browser',
    error: 'Recording error',
  };

  const sendAudio = async () => {
    if (!rec.take) return;
    const ok = await runDictation({ audio: { blob: rec.take.blob, extension: rec.take.extension } });
    if (ok) rec.discard();
  };
  const sendText = async () => {
    const ok = await runDictation({ text: text.trim() });
    if (ok) set({ draftText: '' });
  };

  return (
    <section aria-label="Dictation" className="card overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">Dictation</h2>
          {demoMode && (
            <span className="chip border-warning/30 bg-warning-soft text-warning"><FlaskConical className="h-3 w-3" /> Demo parser</span>
          )}
        </div>
        <div role="tablist" aria-label="Input method" className="flex rounded-lg bg-muted p-0.5 text-xs font-medium">
          {([['voice', 'Voice', Mic], ['text', 'Type instead', Keyboard]] as const).map(([k, label, Icon]) => (
            <button
              key={k}
              role="tab"
              aria-selected={mode === k}
              disabled={busy}
              onClick={() => set({ inputMode: k })}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors',
                mode === k ? 'bg-card text-foreground shadow-card' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 py-5 sm:px-6">
        {/* Screen-reader status for all recorder state changes */}
        <p className="sr-only" role="status" aria-live="polite">{busy ? 'Processing dictation' : statusText[state]}</p>

        {busy ? (
          <ProcessingSteps />
        ) : mode === 'text' ? (
          <div>
            <label htmlFor="dictation-text" className="label">Dictation text</label>
            <textarea
              ref={textRef}
              id="dictation-text"
              rows={4}
              value={text}
              onChange={(e) => set({ draftText: e.target.value })}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && text.trim()) {
                  e.preventDefault();
                  e.stopPropagation();
                  void sendText();
                }
              }}
              placeholder="e.g. Amoxicillin 500 mg three times daily for 7 days, BP 128 over 82"
              className="field resize-y leading-relaxed"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                {demoMode ? 'Demo parser understands simple phrasing: drug dose frequency duration, BP, HR, temp, SpO₂.' : 'Sent to the Voice RX server for extraction.'}
              </p>
              <button className="btn btn-primary" disabled={!text.trim() || !patientId} onClick={() => void sendText()}>
                <Send className="h-4 w-4" /> Process dictation
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="relative">
              <Waveform analyser={rec.analyser} active={state === 'recording'} className={cn(state === 'recorded' && 'hidden')} />
              <AnimatePresence>
                {live && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="pointer-events-none absolute inset-x-0 -top-1 flex justify-center">
                    <span className="chip bg-card tabular-nums shadow-card">
                      <span className={cn('h-2 w-2 rounded-full bg-danger', state === 'recording' && 'animate-pulse')} aria-hidden />
                      {state === 'paused' ? 'Paused' : 'Recording'} · {fmt(rec.elapsedMs)}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {(state === 'idle' || state === 'requesting') && (
              <div className="flex flex-col items-center gap-3 pt-2 text-center">
                <button
                  onClick={() => void rec.start()}
                  disabled={state === 'requesting' || !patientId}
                  aria-label="Start dictation"
                  className="group relative flex h-16 w-16 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-pop transition-transform hover:scale-105 active:scale-95 disabled:opacity-60"
                >
                  <span className="absolute inset-0 -z-10 rounded-full bg-accent/30 blur-md transition-opacity group-hover:opacity-100" aria-hidden />
                  {state === 'requesting' ? <Loader2 className="h-6 w-6 animate-spin" /> : <Mic className="h-6 w-6" />}
                </button>
                <div>
                  <p className="text-sm font-medium">{state === 'requesting' ? 'Allow microphone access in your browser…' : patientId ? 'Tap to start dictating' : 'Select a patient to begin'}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Say the drug, dose, frequency and duration, plus any vitals. Press <Kbd>R</Kbd> to start or stop.
                  </p>
                </div>
              </div>
            )}

            {live && (
              <div className="flex items-center justify-center gap-3 pt-3">
                <button className="btn" onClick={state === 'recording' ? rec.pause : rec.resume}>
                  {state === 'recording' ? <><Pause className="h-4 w-4" /> Pause</> : <><Play className="h-4 w-4" /> Resume</>}
                </button>
                <button className="btn btn-primary" onClick={rec.stop}><Square className="h-4 w-4 fill-current" /> Stop</button>
                <button className="btn btn-ghost text-danger hover:bg-danger-soft" onClick={rec.discard}>
                  <Trash2 className="h-4 w-4" /> Discard <span className="hidden sm:inline-flex"><Kbd>Esc</Kbd></span>
                </button>
              </div>
            )}

            {state === 'recorded' && rec.take && (
              <div className="space-y-3">
                <div className="rounded-lg border border-border bg-subtle p-3">
                  <p className="mb-2 text-xs font-medium text-muted-foreground">Review your recording ({fmt(rec.take.durationMs)})</p>
                  <audio controls src={rec.take.url} className="h-10 w-full" aria-label="Playback of your recording" />
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button className="btn" onClick={() => { rec.discard(); void rec.start(); }}><RotateCcw className="h-4 w-4" /> Re-record</button>
                  <button className="btn btn-ghost text-danger hover:bg-danger-soft" onClick={rec.discard}><Trash2 className="h-4 w-4" /> Discard</button>
                  <button className="btn btn-primary" disabled={!patientId} onClick={() => void sendAudio()}><Send className="h-4 w-4" /> Process dictation</button>
                </div>
              </div>
            )}

            {state === 'denied' && (
              <div role="alert" className="mt-2 rounded-lg border border-warning/30 bg-warning-soft p-4 text-sm text-warning">
                <div className="flex gap-2">
                  <MicOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <div>
                    <p className="font-medium">Microphone access is blocked</p>
                    <p className="mt-0.5 opacity-90">Allow the microphone for this site in your browser’s address bar settings, then try again. You can also dictate by typing.</p>
                    <div className="mt-2 flex gap-2">
                      <button className="btn btn-sm text-foreground" onClick={() => { rec.reset(); void rec.start(); }}>Try again</button>
                      <button className="btn btn-sm text-foreground" onClick={() => set({ inputMode: 'text' })}>Type instead</button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {state === 'unsupported' && (
              <div role="alert" className="mt-2 rounded-lg border border-border bg-subtle p-4 text-sm">
                <p className="font-medium">This browser can’t record audio</p>
                <p className="mt-0.5 text-muted-foreground">Voice capture needs a modern browser on HTTPS or localhost. You can still dictate by typing.</p>
                <button className="btn btn-sm mt-2" onClick={() => set({ inputMode: 'text' })}><Keyboard className="h-3.5 w-3.5" /> Type instead</button>
              </div>
            )}

            {state === 'error' && (
              <div role="alert" className="mt-2 rounded-lg border border-danger/30 bg-danger-soft p-4 text-sm text-danger">
                <p>{rec.errorMessage ?? 'Recording failed.'}</p>
                <button className="btn btn-sm mt-2 text-foreground" onClick={() => { rec.reset(); }}>Dismiss</button>
              </div>
            )}
          </div>
        )}
        <ErrorNotice />
      </div>
    </section>
  );
}
