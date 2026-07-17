'use client';

import React, { useRef, useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Mic, MicOff, Loader2, CheckCircle, AlertCircle, Waves } from 'lucide-react';
import { cn, clamp, lerp, mapRange, generateId } from '@/lib/utils';

interface VoiceHUDProps {
  onStartRecording: () => void;
  onStopRecording: () => void;
  onTranscriptUpdate: (text: string) => void;
  isConnected: boolean;
  apiStatus: 'idle' | 'connecting' | 'ready' | 'error';
  className?: string;
}

const BAR_COUNT = 32;
const SMOOTHING_FACTOR = 0.15;

export function VoiceHUD({
  onStartRecording,
  onStopRecording,
  onTranscriptUpdate,
  isConnected,
  apiStatus,
  className,
}: VoiceHUDProps) {
  const [state, setState] = useState<'idle' | 'recording' | 'processing' | 'syncing' | 'error'>('idle');
  const [audioLevel, setAudioLevel] = useState(0);
  const [peakLevel, setPeakLevel] = useState(0);
  const [duration, setDuration] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [confidence, setConfidence] = useState(0);
  const [waveformData, setWaveformData] = useState<number[]>(new Array(BAR_COUNT).fill(0));
  const [recognizedCommands, setRecognizedCommands] = useState<string[]>([]);
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>();
  const durationRef = useRef<NodeJS.Timeout>();
  const audioContextRef = useRef<AudioContext>();
  const analyserRef = useRef<AnalyserNode>();
  const mediaStreamRef = useRef<MediaStream>();
  const dataArrayRef = useRef<Uint8Array>();
  const targetLevelsRef = useRef<number[]>(new Array(BAR_COUNT).fill(0));
  const currentLevelsRef = useRef<number[]>(new Array(BAR_COUNT).fill(0));
  const rafIdRef = useRef<number>();

  const startDurationTimer = useCallback(() => {
    setDuration(0);
    durationRef.current = setInterval(() => {
      setDuration(prev => prev + 1);
    }, 1000);
  }, []);

  const stopDurationTimer = useCallback(() => {
    if (durationRef.current) {
      clearInterval(durationRef.current);
      durationRef.current = undefined;
    }
  }, []);

  const animateWaveform = useCallback(() => {
    if (state !== 'recording') return;
    
    const newLevels = currentLevelsRef.current.map((level, i) => 
      lerp(level, targetLevelsRef.current[i], SMOOTHING_FACTOR)
    );
    
    currentLevelsRef.current = newLevels;
    setWaveformData([...newLevels]);
    
    if (analyserRef.current && dataArrayRef.current) {
      analyserRef.current.getByteFrequencyData(dataArrayRef.current);
      const avg = dataArrayRef.current.reduce((a, b) => a + b, 0) / dataArrayRef.current.length;
      const normalized = clamp(avg / 128, 0, 1);
      setAudioLevel(normalized);
      setPeakLevel(prev => Math.max(prev * 0.95, normalized));
    }
    
    rafIdRef.current = requestAnimationFrame(animateWaveform);
  }, [state]);

  const startRecording = async () => {
    try {
      setState('recording');
      startDurationTimer();
      animateWaveform();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate: 16000,
        },
      });

      mediaStreamRef.current = stream;
      
      const audioContext = new AudioContext({ sampleRate: 16000 });
      audioContextRef.current = audioContext;
      
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      analyserRef.current = analyser;
      
      dataArrayRef.current = new Uint8Array(analyser.frequencyBinCount);
      
      const source = audioContext.createMediaStreamSource(stream);
      source.connect(analyser);
      
      onStartRecording();
    } catch (error) {
      console.error('Failed to start recording:', error);
      setState('error');
      stopDurationTimer();
    }
  };

  const stopRecording = () => {
    setState('processing');
    stopDurationTimer();
    
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = undefined;
    }
    
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = undefined;
    }
    
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
    }
    
    setAudioLevel(0);
    setPeakLevel(0);
    
    onStopRecording();
  };

  const handleClick = () => {
    if (state === 'idle' || state === 'error') {
      startRecording();
    } else if (state === 'recording') {
      stopRecording();
    }
  };

  useEffect(() => {
    if (state === 'recording') {
      animateWaveform();
    }
    return () => {
      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
    };
  }, [state, animateWaveform]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const pulseScale = state === 'recording' ? 1 + audioLevel * 0.3 : 1;

  return (
    <div className={cn('relative', className)}>
      <AnimatePresence mode="wait">
        {state === 'idle' && (
          <motion.div
            key="idle"
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className="relative flex items-center justify-center"
            onClick={handleClick}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === ' ' && handleClick()}
            aria-label="Start voice dictation"
          >
            <motion.div
              animate={{ scale: [1, 1.05, 1] }}
              transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
              className="relative z-10"
            >
              <div className={cn(
                'relative w-20 h-20 rounded-full flex items-center justify-center',
                'bg-gradient-to-br from-slate-800 to-slate-900',
                'border border-slate-700',
                'shadow-[0_0_40px_rgba(14,165,233,0.3),0_0_80px_rgba(14,165,233,0.1)]',
                'hover:shadow-[0_0_60px_rgba(14,165,233,0.5),0_0_120px_rgba(14,165,233,0.2)]',
                'transition-all duration-300'
              )}>
                <Mic className="w-10 h-10 text-sky-400" />
                <motion.div
                  animate={{ 
                    scale: [0.8, 1.4, 0.8],
                    opacity: [0.6, 0, 0.6]
                  }}
                  transition={{ duration: 2, repeat: Infinity }}
                  className="absolute inset-0 rounded-full border-2 border-sky-400/50"
                />
              </div>
            </motion.div>
            
            <div className="absolute bottom-[-40px] left-1/2 -translate-x-1/2 text-center">
              <p className="text-xs text-slate-500 font-medium">Press to Dictate</p>
              <p className="text-[10px] text-slate-600">or press <kbd className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-400 border border-slate-700">Space</kbd></p>
            </div>
          </motion.div>
        )}

        {state === 'recording' && (
          <motion.div
            key="recording"
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 35 }}
            className="relative"
          >
            <div className="relative flex items-center justify-center">
              <canvas
                ref={canvasRef}
                width={320}
                height={160}
                className="w-[320px] h-[160px] rounded-2xl bg-slate-950/50 border border-slate-800"
                aria-label="Real-time audio waveform visualization"
              />
              
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  onClick={handleClick}
                  className={cn(
                    'relative z-10 w-20 h-20 rounded-full flex items-center justify-center',
                    'bg-gradient-to-br from-rose-600 to-rose-700',
                    'shadow-[0_0_40px_rgba(244,63,94,0.6),0_0_80px_rgba(244,63,94,0.3)]',
                    'animate-pulse-glow'
                  )}
                  aria-label="Stop recording"
                >
                  <MicOff className="w-10 h-10 text-white" />
                </motion.button>
              </div>
            </div>

            <div className="mt-6 space-y-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-400 font-mono tabular-nums">
                  {formatTime(duration)}
                </span>
                <div className="flex items-center gap-2">
                  <motion.span
                    animate={{ opacity: [0.4, 1, 0.4] }}
                    transition={{ duration: 1, repeat: Infinity }}
                    className="w-2 h-2 rounded-full bg-rose-400"
                  />
                  <span className="text-rose-400 font-medium">RECORDING</span>
                  <motion.div className="w-16 h-1 bg-slate-800 rounded-full overflow-hidden">
                    <motion.div
                      animate={{ width: `${Math.min(audioLevel * 100, 100)}%` }}
                      className="h-full bg-gradient-to-r from-rose-400 to-sky-400"
                      transition={{ duration: 0.1 }}
                    />
                  </motion.div>
                </div>
                <span className="text-slate-500 w-24 text-right">
                  {Math.round(audioLevel * 100)}%
                </span>
              </div>

              <div className="relative h-24">
                {waveformData.map((level, i) => (
                  <motion.div
                    key={i}
                    style={{
                      left: `${(i / BAR_COUNT) * 100}%`,
                      width: `${100 / BAR_COUNT * 0.7}%`,
                      height: `${Math.max(level * 100, 4)}%`,
                    }}
                    className="absolute bottom-0 bg-gradient-to-t from-sky-400 via-cyan-400 to-emerald-400 rounded-t transition-all duration-75 ease-out"
                    animate={{ height: `${Math.max(level * 100, 4)}%` }}
                    transition={{ duration: 0.08 }}
                  />
                ))}
              </div>

              <AnimatePresence mode="popLayout">
                {recognizedCommands.length > 0 && (
                  <motion.div
                    key="commands"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="flex flex-wrap gap-2 justify-center"
                  >
                    {recognizedCommands.map((cmd, i) => (
                      <motion.span
                        key={`${cmd}-${i}`}
                        initial={{ scale: 0.8 }}
                        animate={{ scale: 1 }}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/20 border border-sky-500/30 text-sky-300 text-xs font-medium"
                      >
                        <Waves className="w-3 h-3" />
                        {cmd}
                      </motion.span>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        )}

        {state === 'processing' && (
          <motion.div
            key="processing"
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 35 }}
            className="relative flex flex-col items-center"
          >
            <div className="relative w-32 h-32">
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-0 border-4 border-slate-700 rounded-full"
              />
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-0 border-4 border-transparent border-t-sky-400 border-r-sky-400 rounded-full"
              />
              <motion.div
                animate={{ scale: [1, 1.1, 1] }}
                transition={{ duration: 1.5, repeat: Infinity }}
                className="absolute inset-4 border-2 border-sky-400/30 rounded-full"
              />
              <Loader2 className="absolute inset-0 w-12 h-12 text-sky-400 mx-auto my-auto" />
            </div>

            <div className="mt-6 text-center space-y-2">
              <motion.p
                animate={{ opacity: [0.5, 1, 0.5] }}
                transition={{ duration: 1.5, repeat: Infinity }}
                className="text-sky-400 font-medium"
              >
                Processing with AI...
              </motion.p>
              <div className="w-48 h-2 bg-slate-800 rounded-full overflow-hidden">
                <motion.div
                  animate={{ width: ['0%', '100%', '0%'] }}
                  transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                  className="h-full bg-gradient-to-r from-sky-400 to-emerald-400"
                />
              </div>
              <p className="text-xs text-slate-500">Transcribing & extracting clinical data</p>
            </div>
          </motion.div>
        )}

        {state === 'syncing' && (
          <motion.div
            key="syncing"
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="relative flex flex-col items-center"
          >
            <div className="relative w-24 h-24">
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 2, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-0 border-3 border-slate-700 rounded-full"
              />
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-0 border-3 border-transparent border-t-emerald-400 border-r-emerald-400 rounded-full"
              />
              <CheckCircle className="absolute inset-0 w-10 h-10 text-emerald-400 mx-auto my-auto animate-scale-in" />
            </div>

            <div className="mt-4 text-center">
              <p className="text-emerald-400 font-medium">Syncing to EHR</p>
              <p className="text-xs text-slate-500 mt-1">Finalizing FHIR resources...</p>
            </div>
          </motion.div>
        )}

        {state === 'error' && (
          <motion.div
            key="error"
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="relative flex flex-col items-center"
          >
            <div className="relative w-24 h-24">
              <div className="absolute inset-0 bg-rose-500/20 rounded-full animate-pulse-glow" />
              <AlertCircle className="absolute inset-0 w-12 h-12 text-rose-400 mx-auto my-auto" />
            </div>

            <div className="mt-4 text-center space-y-2">
              <p className="text-rose-400 font-medium">Recording Failed</p>
              <p className="text-sm text-slate-500 max-w-xs">Unable to access microphone. Please check permissions.</p>
              <motion.button
                whileTap={{ scale: 0.95 }}
                onClick={() => setState('idle')}
                className="mt-3 px-4 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 hover:bg-slate-700 transition-colors text-sm"
              >
                Try Again
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <style jsx>{`
        @keyframes pulse-glow {
          0%, 100% { box-shadow: 0 0 40px rgba(244,63,94,0.6), 0 0 80px rgba(244,63,94,0.3); }
          50% { box-shadow: 0 0 60px rgba(244,63,94,0.8), 0 0 120px rgba(244,63,94,0.4); }
        }
        .animate-pulse-glow { animation: pulse-glow 2s ease-in-out infinite; }
        @keyframes scale-in {
          from { transform: scale(0); opacity: 0; }
          to { transform: scale(1); opacity: 1; }
        }
        .animate-scale-in { animation: scale-in 0.3s ease-out; }
      `}</style>

      <canvas
        ref={canvasRef}
        style={{ display: 'none' }}
        aria-hidden="true"
      />
    </div>
  );
}

function WaveformCanvas({ 
  waveformData, 
  audioLevel, 
  peakLevel, 
  state 
}: { 
  waveformData: number[];
  audioLevel: number;
  peakLevel: number;
  state: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
    if (!ctx) return;
    
    const dpr = window.devicePixelRatio || 1;
    const width = 320;
    const height = 160;
    
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    
    ctx.scale(dpr, dpr);
    
    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      
      const centerY = height / 2;
      const barWidth = width / BAR_COUNT;
      const barSpacing = barWidth * 0.3;
      const actualBarWidth = barWidth - barSpacing;
      
      waveformData.forEach((level, i) => {
        const x = i * barWidth + barSpacing / 2;
        const barHeight = Math.max(level * (height * 0.8), 2);
        const y = centerY - barHeight / 2;
        
        const hue = 190 + (level * 60);
        const gradient = ctx.createLinearGradient(0, centerY + barHeight/2, 0, centerY - barHeight/2);
        gradient.addColorStop(0, `hsl(${hue}, 80%, 40%)`);
        gradient.addColorStop(0.5, `hsl(${hue - 20}, 90%, 50%)`);
        gradient.addColorStop(1, `hsl(${hue - 40}, 100%, 60%)`);
        
        ctx.fillStyle = gradient;
        ctx.shadowColor = `hsl(${hue}, 80%, 50%)`;
        ctx.shadowBlur = 8;
        
        ctx.beginPath();
        ctx.roundRect(x, y, actualBarWidth, barHeight, 2);
        ctx.fill();
        
        ctx.shadowBlur = 0;
      });
      
      if (state === 'recording') {
        requestAnimationFrame(draw);
      }
    };
    
    draw();
  }, [waveformData, audioLevel, peakLevel, state]);
  
  return <canvas ref={canvasRef} className="w-full h-full" />;
}