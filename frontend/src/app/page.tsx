'use client';

import dynamic from 'next/dynamic';

const VoiceRXDashboard = dynamic(
  () => import('@/components/VoiceRXDashboard').then(m => m.VoiceRXDashboard),
  { ssr: false, loading: () => (
    <div className="flex h-screen items-center justify-center bg-slate-950">
      <div className="flex flex-col items-center gap-4">
        <div className="w-16 h-16 rounded-full border-4 border-sky-500 border-t-transparent animate-spin" />
        <p className="text-sky-400 font-medium">Loading Voice RX V2...</p>
        <p className="text-xs text-slate-500">Initializing medical cockpit</p>
      </div>
    </div>
  )}
);

export default function HomePage() {
  return (
    <div className="h-screen w-full">
      <VoiceRXDashboard />
    </div>
  );
}