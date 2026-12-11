'use client';

import { FlaskConical, History, Keyboard, Menu, Mic, Moon, PanelRight, Stethoscope, Sun } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { signCurrent } from '@/lib/active';
import { fetchHealth } from '@/lib/api';
import { useStore } from '@/lib/store';
import { useRecorder } from '@/lib/useRecorder';
import { cn } from '@/lib/utils';
import { AddPatientDialog, ShortcutsDialog } from './Dialogs';
import { FhirPanel } from './FhirPanel';
import { HistoryView } from './HistoryView';
import { PatientSidebar } from './PatientSidebar';
import { PrintableRx } from './PrintableRx';
import { Drawer, useMediaQuery } from './ui';
import { Workspace } from './Workspace';

function StatusPill() {
  const demo = useStore((s) => s.demoMode);
  const reachable = useStore((s) => s.backendReachable);
  const health = useStore((s) => s.health);
  let label = 'Checking server';
  let tone = 'bg-muted text-muted-foreground';
  let dot = 'bg-muted-foreground';
  if (demo) { label = 'Demo mode'; tone = 'bg-warning-soft text-warning'; dot = 'bg-warning'; }
  else if (reachable === false) { label = 'Server offline'; tone = 'bg-danger-soft text-danger'; dot = 'bg-danger'; }
  else if (reachable) {
    const ai = health?.services.ai;
    if (ai === 'not_configured' || ai === 'unhealthy') { label = 'AI not configured'; tone = 'bg-warning-soft text-warning'; dot = 'bg-warning'; }
    else if (health?.status === 'degraded' || ai === 'degraded') { label = 'Degraded'; tone = 'bg-warning-soft text-warning'; dot = 'bg-warning'; }
    else { label = 'Connected'; tone = 'bg-success-soft text-success'; dot = 'bg-success'; }
  }
  return (
    <span role="status" className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium', tone)} title={health ? `API ${health.version ?? ''} · AI: ${health.services.ai ?? 'n/a'} · DB: ${health.services.database ?? 'n/a'}` : undefined}>
      <span className={cn('h-1.5 w-1.5 rounded-full', dot)} aria-hidden /> {label}
    </span>
  );
}

function Header() {
  const view = useStore((s) => s.view);
  const demo = useStore((s) => s.demoMode);
  const setDemo = useStore((s) => s.setDemoMode);
  const historyCount = useStore((s) => s.history.length);
  const set = useStore((s) => s.set);

  const toggleTheme = () => {
    const dark = !document.documentElement.classList.contains('dark');
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('voice-rx-theme', dark ? 'dark' : 'light'); } catch { /* ignore */ }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background">
      <div className="mx-auto flex h-14 max-w-[1800px] items-center gap-2 px-3 sm:px-4">
        <button className="icon-btn lg:hidden" aria-label="Open patients" onClick={() => set({ leftOpen: true })}><Menu className="h-5 w-5" /></button>
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-foreground"><Mic className="h-4 w-4" aria-hidden /></span>
          <span className="hidden text-[15px] font-semibold tracking-tight sm:block">Voice RX</span>
        </div>
        <nav aria-label="Main" className="ml-2 flex rounded-lg bg-muted p-0.5 text-sm font-medium">
          <button aria-current={view === 'workspace' ? 'page' : undefined} onClick={() => set({ view: 'workspace' })}
            className={cn('flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition-colors sm:px-3', view === 'workspace' ? 'bg-card shadow-card' : 'text-muted-foreground hover:text-foreground')}>
            <Stethoscope className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Workspace</span><span className="sr-only sm:hidden">Workspace</span>
          </button>
          <button aria-current={view === 'history' ? 'page' : undefined} onClick={() => set({ view: 'history' })}
            className={cn('flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition-colors sm:px-3', view === 'history' ? 'bg-card shadow-card' : 'text-muted-foreground hover:text-foreground')}>
            <History className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">History</span><span className="sr-only sm:hidden">History</span>
            {historyCount > 0 && <span className="rounded-full bg-accent-soft px-1.5 text-[11px] font-semibold tabular-nums text-accent-text">{historyCount}</span>}
          </button>
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <StatusPill />
          <button
            role="switch"
            aria-checked={demo}
            onClick={() => setDemo(!demo)}
            className="hidden items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted md:flex"
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden /> Demo
            <span className={cn('relative h-4 w-7 rounded-full transition-colors', demo ? 'bg-accent' : 'bg-border')} aria-hidden>
              <span className={cn('absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-all', demo ? 'left-3.5' : 'left-0.5')} />
            </span>
          </button>
          <button className="icon-btn hidden sm:inline-flex" aria-label="Keyboard shortcuts" onClick={() => set({ shortcutsOpen: true })}><Keyboard className="h-[18px] w-[18px]" /></button>
          <button className="icon-btn" aria-label="Toggle light and dark theme" onClick={toggleTheme}>
            <Sun className="hidden h-[18px] w-[18px] dark:block" /><Moon className="h-[18px] w-[18px] dark:hidden" />
          </button>
          <button className="icon-btn xl:hidden" aria-label="Open inspector" onClick={() => set({ rightOpen: true })}><PanelRight className="h-[18px] w-[18px]" /></button>
        </div>
      </div>
      <div className="border-t border-border/60 bg-subtle/60">
        <p className="mx-auto flex h-6 max-w-[1800px] items-center justify-center px-3 text-[11px] text-muted-foreground">
          AI-generated draft — clinician must verify
        </p>
      </div>
    </header>
  );
}

export function AppShell() {
  const hydrated = useStore((s) => s.hydrated);
  const view = useStore((s) => s.view);
  const leftOpen = useStore((s) => s.leftOpen);
  const rightOpen = useStore((s) => s.rightOpen);
  const set = useStore((s) => s.set);
  const isLg = useMediaQuery('(min-width: 1024px)');
  const isXl = useMediaQuery('(min-width: 1280px)');
  const rec = useRecorder();
  const recRef = useRef(rec);
  recRef.current = rec;

  useEffect(() => {
    void Promise.resolve(useStore.persist.rehydrate()).finally(() => useStore.getState().set({ hydrated: true }));
  }, []);

  // Poll backend health.
  useEffect(() => {
    let alive = true;
    let ctrl: AbortController | null = null;
    const tick = async () => {
      ctrl = new AbortController();
      const t = setTimeout(() => ctrl?.abort(), 6000);
      try {
        const h = await fetchHealth(ctrl.signal);
        if (alive) useStore.getState().set({ health: h, backendReachable: true });
      } catch {
        if (alive) useStore.getState().set({ health: null, backendReachable: false });
      } finally {
        clearTimeout(t);
      }
    };
    void tick();
    const id = setInterval(tick, 15000);
    return () => { alive = false; clearInterval(id); ctrl?.abort(); };
  }, []);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      const modalOpen = !!document.querySelector('[role="dialog"]');
      const mod = e.metaKey || e.ctrlKey;
      const st = useStore.getState();

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!window.matchMedia('(min-width: 1024px)').matches) st.set({ leftOpen: true });
        setTimeout(() => document.getElementById('patient-search')?.focus(), 60);
        return;
      }
      if (mod && e.key === 'Enter') {
        if (modalOpen || st.view !== 'workspace') return;
        e.preventDefault();
        if (signCurrent()) toast.success('Signed and saved to History');
        else toast.error('Cannot sign yet. Confirm every medication and acknowledge safety alerts.');
        return;
      }
      if (e.key === 'Escape') {
        if (modalOpen) return;
        const r = recRef.current;
        if (r.state === 'recording' || r.state === 'paused') { r.discard(); toast('Recording discarded'); }
        return;
      }
      if (mod || e.altKey || typing || modalOpen) return;
      if (e.key === '?') { e.preventDefault(); st.set({ shortcutsOpen: true }); return; }
      if (e.key.toLowerCase() === 'r') {
        if (st.processing || !st.selectedPatientId) return;
        e.preventDefault();
        const r = recRef.current;
        st.set({ view: 'workspace', inputMode: 'voice' });
        if (r.state === 'recording' || r.state === 'paused') r.stop();
        else if (r.state === 'idle' || r.state === 'recorded' || r.state === 'denied' || r.state === 'error') {
          if (r.state === 'recorded') r.discard();
          void r.start();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => { window.scrollTo(0, 0); }, [view]);

  if (!hydrated) return <div className="min-h-dvh bg-background" aria-busy="true" />;

  return (
    <>
      <div className="no-print min-h-dvh">
        <Header />
        <div className="mx-auto grid max-w-[1800px] lg:grid-cols-[18rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)_24rem]">
          {isLg && (
            <aside aria-label="Patients" className="sticky top-20 hidden h-[calc(100dvh-5rem)] border-r border-border lg:block">
              <PatientSidebar />
            </aside>
          )}
          <main id="main" className="min-w-0 px-3 py-5 sm:px-6 lg:px-8">
            <div className={cn('mx-auto', view === 'history' ? 'max-w-5xl' : 'max-w-3xl')}>{view === 'history' ? <HistoryView /> : <Workspace rec={rec} />}</div>
          </main>
          {isXl && (
            <aside aria-label="Inspector" className="sticky top-20 hidden h-[calc(100dvh-5rem)] border-l border-border xl:block">
              <FhirPanel />
            </aside>
          )}
        </div>
        {!isLg && (
          <Drawer open={leftOpen} onOpenChange={(v) => set({ leftOpen: v })} title="Patients" side="left"><PatientSidebar /></Drawer>
        )}
        {!isXl && (
          <Drawer open={rightOpen} onOpenChange={(v) => set({ rightOpen: v })} title="Inspector" side="right"><div className="h-[calc(100dvh-3.5rem)]"><FhirPanel /></div></Drawer>
        )}
        <AddPatientDialog />
        <ShortcutsDialog />
      </div>
      <PrintableRx />
    </>
  );
}
