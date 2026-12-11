'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

interface Props {
  analyser: AnalyserNode | null;
  /** true while capturing audio; false draws a calm idle line (or a frozen one when paused). */
  active: boolean;
  className?: string;
}

/** Real-time mirrored bar waveform drawn on a canvas from an AnalyserNode. */
export function Waveform({ analyser, active, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const levelsRef = useRef<number[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const data = analyser ? new Uint8Array(analyser.fftSize) : null;
    const BAR = 3;
    const GAP = 3;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let last = 0;

    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      const style = getComputedStyle(canvas);
      const accent = `hsl(${style.getPropertyValue('--accent').trim()})`;
      const muted = `hsl(${style.getPropertyValue('--border').trim()})`;
      const count = Math.max(1, Math.floor(w / (BAR + GAP)));
      const levels = levelsRef.current;

      if (active && analyser && data && t - last > 45) {
        last = t;
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i] - 128) / 128);
        levels.push(Math.min(1, peak * 1.8));
        while (levels.length > count) levels.shift();
      }

      ctx.clearRect(0, 0, w, h);
      const mid = h / 2;
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, muted);
      grad.addColorStop(0.55, accent);
      grad.addColorStop(1, accent);
      for (let i = 0; i < count; i++) {
        const li = levels.length - count + i;
        const lvl = li >= 0 ? levels[li] ?? 0 : 0;
        const idle = active ? 0 : 0.04 + (reduce ? 0 : 0.03 * Math.sin(t / 700 + i / 3));
        const amp = Math.max(idle, lvl);
        const bh = Math.max(2, amp * (h - 6));
        const x = w - (count - i) * (BAR + GAP) + GAP;
        ctx.fillStyle = li >= 0 && lvl > 0.02 ? grad : muted;
        const r = BAR / 2;
        ctx.beginPath();
        ctx.roundRect(x, mid - bh / 2, BAR, bh, r);
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [analyser, active]);

  // Clear history when a new recording starts.
  useEffect(() => {
    if (active && !analyser) levelsRef.current = [];
  }, [active, analyser]);

  return <canvas ref={canvasRef} aria-hidden="true" className={cn('h-20 w-full', className)} />;
}
