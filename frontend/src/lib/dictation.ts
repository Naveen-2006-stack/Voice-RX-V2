import { toast } from 'sonner';
import { ApiError, processDictation } from './api';
import { parseDictation } from './demoParser';
import { useStore } from './store';
import type { ExtractionResult } from './types';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface DictationSubmit {
  audio?: { blob: Blob; extension: string };
  text?: string;
}

/** Run one dictation through the backend (or the local demo parser) and store the resulting draft. */
export async function runDictation(input: DictationSubmit): Promise<boolean> {
  const store = useStore.getState();
  const patientId = store.selectedPatientId;
  if (!patientId) {
    toast.error('Select or add a patient first.');
    return false;
  }
  const demo = store.demoMode;
  const hasAudio = !!input.audio;
  store.set({ lastError: null });

  if (demo && hasAudio) {
    store.set({ lastError: { kind: 'demo_audio', message: 'Demo mode cannot transcribe audio. Use "Type instead", or turn Demo mode off to use the server.' } });
    return false;
  }

  store.set({ processing: { stage: hasAudio ? 'transcribing' : 'extracting', hasAudio } });
  const timers: ReturnType<typeof setTimeout>[] = [];
  if (!demo) {
    if (hasAudio) timers.push(setTimeout(() => useStore.getState().set({ processing: { stage: 'extracting', hasAudio } }), 2500));
    timers.push(setTimeout(() => useStore.getState().set({ processing: { stage: 'fhir', hasAudio } }), hasAudio ? 7000 : 4500));
  }

  try {
    let result: ExtractionResult;
    if (demo) {
      await wait(650);
      useStore.getState().set({ processing: { stage: 'fhir', hasAudio } });
      await wait(350);
      result = parseDictation(input.text ?? '');
    } else {
      result = await processDictation({ audio: input.audio, text: input.text, patientId });
    }
    useStore.getState().startDraft(patientId, result, demo ? 'demo' : 'api');
    const n = result.medications.length;
    toast.success(n ? `Draft ready: ${n} medication${n === 1 ? '' : 's'} extracted` : 'Draft ready, but no medications were found');
    return true;
  } catch (e) {
    const err = e instanceof ApiError ? e : null;
    useStore.getState().set({
      lastError: { kind: err?.kind ?? 'server', message: err?.message ?? 'Something went wrong while processing the dictation.' },
    });
    return false;
  } finally {
    timers.forEach(clearTimeout);
    useStore.getState().set({ processing: null });
  }
}
