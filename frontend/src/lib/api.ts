import { normalizeResponse } from './normalize';
import type { ExtractionResult, HealthInfo } from './types';

export const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');

export type ApiErrorKind = 'network' | 'ai_unavailable' | 'server' | 'bad_request';

export class ApiError extends Error {
  constructor(message: string, public kind: ApiErrorKind, public status?: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthInfo> {
  const res = await fetch(`${API_URL}/health`, { signal, cache: 'no-store' });
  if (!res.ok) throw new ApiError(`Health check failed (${res.status})`, 'server', res.status);
  const j = await res.json();
  return {
    status: String(j.status ?? 'unknown'),
    version: j.version,
    services: {
      ai: j.services?.ai,
      database: j.services?.database,
      groq: j.services?.groq,
    },
  };
}

export interface DictationInput {
  audio?: { blob: Blob; extension: string };
  text?: string;
  patientId?: string;
  language?: string;
}

export async function processDictation(input: DictationInput): Promise<ExtractionResult> {
  const form = new FormData();
  if (input.audio) form.append('audio_file', input.audio.blob, `dictation.${input.audio.extension}`);
  else if (input.text) form.append('text_transcript', input.text);
  if (input.patientId) form.append('patient_id', input.patientId);
  form.append('language', input.language ?? 'en');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120_000);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/v2/process-dictation`, { method: 'POST', body: form, signal: ctrl.signal });
  } catch (e) {
    const aborted = e instanceof DOMException && e.name === 'AbortError';
    throw new ApiError(
      aborted ? 'The server took too long to respond.' : `Cannot reach the Voice RX server at ${API_URL}.`,
      'network',
    );
  } finally {
    clearTimeout(timer);
  }

  let body: Record<string, unknown> | null = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON error body */
  }
  if (!res.ok || (body && body.success === false)) {
    const msg =
      (body && (typeof body.error === 'string' ? body.error : typeof body.detail === 'string' ? body.detail : null)) ||
      `Server error (${res.status})`;
    const kind: ApiErrorKind = res.status === 503 ? 'ai_unavailable' : res.status >= 400 && res.status < 500 ? 'bad_request' : 'server';
    throw new ApiError(msg, kind, res.status);
  }
  return normalizeResponse(body);
}
