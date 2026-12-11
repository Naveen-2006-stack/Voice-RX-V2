'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type RecorderState =
  | 'idle' | 'requesting' | 'recording' | 'paused' | 'recorded' | 'denied' | 'unsupported' | 'error';

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];

export function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
}

export function extensionFor(mime: string): string {
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mp4') || mime.includes('aac')) return 'm4a';
  if (mime.includes('wav')) return 'wav';
  return 'webm';
}

export interface Take {
  blob: Blob;
  url: string;
  extension: string;
  durationMs: number;
}

export function useRecorder() {
  const [state, setState] = useState<RecorderState>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [take, setTake] = useState<Take | null>(null);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const accRef = useRef(0);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const discardRef = useRef(false);
  const takeUrlRef = useRef<string | null>(null);

  const stopTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  };

  const teardown = useCallback(() => {
    stopTimer();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (ctxRef.current && ctxRef.current.state !== 'closed') void ctxRef.current.close();
    ctxRef.current = null;
    setAnalyser(null);
  }, []);

  const revokeTake = useCallback(() => {
    if (takeUrlRef.current) URL.revokeObjectURL(takeUrlRef.current);
    takeUrlRef.current = null;
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setState('unsupported');
    }
    return () => {
      discardRef.current = true;
      if (recRef.current && recRef.current.state !== 'inactive') recRef.current.stop();
      teardown();
      revokeTake();
    };
  }, [teardown, revokeTake]);

  const start = useCallback(async () => {
    if (state === 'unsupported' || state === 'requesting' || state === 'recording' || state === 'paused') return;
    setErrorMessage(null);
    revokeTake();
    setTake(null);
    setState('requesting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;

      const AC: typeof AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      ctxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const node = ctx.createAnalyser();
      node.fftSize = 1024;
      node.smoothingTimeConstant = 0.8;
      src.connect(node);
      setAnalyser(node);

      const mime = pickMimeType();
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recRef.current = rec;
      chunksRef.current = [];
      discardRef.current = false;
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const durationMs = accRef.current;
        teardown();
        if (discardRef.current) {
          setState('idle');
          setElapsedMs(0);
          return;
        }
        const type = rec.mimeType || mime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        const url = URL.createObjectURL(blob);
        takeUrlRef.current = url;
        setTake({ blob, url, extension: extensionFor(type), durationMs });
        setState('recorded');
      };
      rec.onerror = () => {
        teardown();
        setErrorMessage('The recording failed unexpectedly. Please try again.');
        setState('error');
      };

      accRef.current = 0;
      startedAtRef.current = performance.now();
      setElapsedMs(0);
      rec.start(250);
      timerRef.current = setInterval(() => {
        accRef.current += performance.now() - startedAtRef.current;
        startedAtRef.current = performance.now();
        setElapsedMs(accRef.current);
      }, 200);
      setState('recording');
    } catch (e) {
      teardown();
      const name = e instanceof DOMException ? e.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') setState('denied');
      else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        setErrorMessage('No microphone was found. Connect one or use "Type instead".');
        setState('error');
      } else {
        setErrorMessage('Could not start the microphone.');
        setState('error');
      }
    }
  }, [state, teardown, revokeTake]);

  const pause = useCallback(() => {
    const rec = recRef.current;
    if (rec && rec.state === 'recording') {
      accRef.current += performance.now() - startedAtRef.current;
      stopTimer();
      rec.pause();
      setElapsedMs(accRef.current);
      setState('paused');
    }
  }, []);

  const resume = useCallback(() => {
    const rec = recRef.current;
    if (rec && rec.state === 'paused') {
      rec.resume();
      startedAtRef.current = performance.now();
      timerRef.current = setInterval(() => {
        accRef.current += performance.now() - startedAtRef.current;
        startedAtRef.current = performance.now();
        setElapsedMs(accRef.current);
      }, 200);
      setState('recording');
    }
  }, []);

  const stop = useCallback(() => {
    const rec = recRef.current;
    if (rec && rec.state !== 'inactive') {
      if (rec.state === 'recording') accRef.current += performance.now() - startedAtRef.current;
      stopTimer();
      discardRef.current = false;
      rec.stop();
    }
  }, []);

  /** Discard the in-progress recording or the finished take. */
  const discard = useCallback(() => {
    const rec = recRef.current;
    if (rec && rec.state !== 'inactive') {
      discardRef.current = true;
      rec.stop();
    } else {
      teardown();
      setState('idle');
    }
    revokeTake();
    setTake(null);
    setElapsedMs(0);
  }, [teardown, revokeTake]);

  const reset = useCallback(() => {
    if (state === 'denied' || state === 'error') setState('idle');
  }, [state]);

  return { state, elapsedMs, take, analyser, errorMessage, start, pause, resume, stop, discard, reset };
}
