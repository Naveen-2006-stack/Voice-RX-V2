'use client';

import React, { useEffect, useCallback, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useAppStore, usePatientActions, useVoiceActions, usePrescriptionActions, useUIActions } from '@/lib/store';
import { VoiceHUD } from '@/components/VoiceHUD';
import { PrescriptionCanvas } from '@/components/PrescriptionCanvas';
import { PatientQueue } from '@/components/PatientQueue';
import { FHIRInspector } from '@/components/FHIRInspector';
import { 
  Menu, X, Mic2, Send, Save, Download, 
  RotateCcw, Layout, HelpCircle, Bell, Moon, Sun
} from 'lucide-react';
import toast from 'sonner';

export function VoiceRXDashboard() {
  // Store selectors
  const patientQueue = useAppStore(state => state.patientQueue);
  const currentPatient = useAppStore(state => state.currentPatient);
  const medications = useAppStore(state => state.medications);
  const vitals = useAppStore(state => state.vitals);
  const symptoms = useAppStore(state => state.symptoms);
  const diagnoses = useAppStore(state => state.diagnoses);
  const clinicalNotes = useAppStore(state => state.clinicalNotes);
  const voice = useAppStore(state => state.voice);
  const ui = useAppStore(state => state.ui);
  const confidence = useAppStore(state => state.confidence || 0.95);
  const processingTime = useAppStore(state => state.processingTime || 0);
  const isProcessing = useAppStore(state => state.isProcessing || false);
  
  // Actions
  const { setCurrentPatient, addPatientToQueue, removePatientFromQueue, updatePatientStatus } = usePatientActions();
  const { setRecording, setProcessing, setTranscript, setConfidence, clearVoiceState, addDetectedKeyword } = useVoiceActions();
  const { updateMedication, removeMedication, confirmMedication, setVitals, addSymptom, updatePrescription, addMedication } = usePrescriptionActions();
  const { toggleSidebar, toggleRightSidebar, setActiveTab, toggleTheme } = useUIActions();
  
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | string>('all');
  const [showShortcuts, setShowShortcuts] = useState(false);
  
  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      
      if (e.code === 'Space' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        if (voice.isRecording || voice.isProcessing) {
          setProcessing(false);
          setRecording(false);
        } else {
          setRecording(true);
        }
      }
      
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
      }
      
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handleSignAndSend();
      }
      
      if ((e.metaKey || e.ctrlKey) && e.key === 'b') {
        e.preventDefault();
        toggleSidebar();
      }
      
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'T') {
        e.preventDefault();
        toggleTheme();
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [voice.isRecording, voice.isProcessing, setRecording, setProcessing, toggleSidebar, toggleTheme]);
  
  // Simulate transcript during recording
  useEffect(() => {
    if (!voice.isRecording) return;
    
    const mockTranscripts = [
      "Patient Sarah Johnson, 42 year old female",
      "Chief complaint: chest pain for 2 hours",
      "Blood pressure 130 over 85, heart rate 72",
      "Prescribe Metformin 500 milligrams twice daily",
      "Route: PO, Duration: 30 days, Quantity 60",
      "Also prescribe Lisinopril 10 milligrams once daily",
      "Patient has penicillin allergy",
    ];
    
    let index = 0;
    const interval = setInterval(() => {
      if (index < mockTranscripts.length) {
        setTranscript(prev => prev + (prev ? ' ' : '') + mockTranscripts[index]);
        index++;
      } else {
        clearInterval(interval);
      }
    }, 2000);
    
    return () => clearInterval(interval);
  }, [voice.isRecording, setTranscript]);
  
  // Simulate processing completion
  useEffect(() => {
    if (voice.isProcessing && !isProcessing) {
      const timer = setTimeout(() => {
        setProcessing(false);
        setConfidence(0.94);
        
        // Add mock extracted data
        const mockMeds = [
          { name: 'Metformin', dosage: '500mg', frequency: 'BID', route: 'PO', duration: '30 days', instructions: 'Take 500mg by mouth twice daily for 30 days', quantity: 60, refills: 2, confidence: 0.96 },
          { name: 'Lisinopril', dosage: '10mg', frequency: 'QD', route: 'PO', duration: '30 days', instructions: 'Take 10mg by mouth once daily for 30 days', quantity: 30, refills: 1, confidence: 0.92 },
        ];
        
        mockMeds.forEach((med, i) => {
          addMedication({
            id: `med-${Date.now()}-${i}`,
            ...med,
            dosageValue: parseInt(med.dosage),
            dosageUnit: 'mg',
            frequencyCode: med.frequency,
            routeCode: med.route,
            durationValue: 30,
            durationUnit: 'days',
            indication: '',
            status: 'draft',
            warnings: [],
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        });
        
        setVitals({
          bloodPressure: { systolic: 130, diastolic: 85 },
          heartRate: 72,
          temperature: 98.6,
          temperatureUnit: 'F',
          oxygenSaturation: 98,
          respiratoryRate: 16,
          weight: 70,
          weightUnit: 'kg',
        });
        
        addSymptom({
          id: 'symptom-1',
          name: 'Chest Pain',
          severity: 'moderate',
          onset: '2 hours ago',
          duration: '2 hours',
          notes: 'Sharp, substernal',
          status: 'active',
          confidence: 0.89,
          createdAt: new Date(),
        });
        
        addDetectedKeyword('Prescribe:');
        addDetectedKeyword('Patient:');
        
        toast.success('Dictation processed successfully', {
          description: 'Extracted 2 medications, 1 symptom, and vitals',
        });
      }, 2000);
      return () => clearTimeout(timer);
    }
  }, [voice.isProcessing, isProcessing, setProcessing, setConfidence, addMedication, setVitals, addSymptom, addDetectedKeyword]);
  
  const handleSelectPatient = useCallback((patient: any) => {
    setCurrentPatient(patient.id);
    updatePatientStatus(patient.id, 'drafting');
    clearVoiceState();
  }, [setCurrentPatient, updatePatientStatus, clearVoiceState]);
  
  const handleNewPatient = useCallback(() => {
    const newPatient = {
      id: `patient-${Date.now()}`,
      name: 'New Patient',
      age: 0,
      gender: 'other' as const,
      mrn: `MRN-${Date.now().toString().slice(-6)}`,
      status: 'waiting' as const,
      lastVisit: new Date().toISOString().split('T')[0],
      allergies: [],
      medications: [],
    };
    addPatientToQueue(newPatient);
    setCurrentPatient(newPatient.id);
  }, [addPatientToQueue, setCurrentPatient]);
  
  const handleSignAndSend = useCallback(async () => {
    if (!currentPatient || medications.length === 0) {
      toast.error('No prescription to sign');
      return;
    }
    
    const unconfirmedMeds = medications.filter(m => m.status === 'draft');
    if (unconfirmedMeds.length > 0) {
      toast.warning('Please confirm all medications before signing');
      return;
    }
    
    toast.loading('Signing prescription...', { id: 'signing' });
    
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    medications.forEach(m => {
      if (m.status === 'confirmed') {
        updateMedication(m.id, { status: 'sent' });
      }
    });
    
    updatePatientStatus(currentPatient.id, 'signed');
    
    toast.success('Prescription sent to pharmacy', { 
      id: 'signing',
      description: `${medications.length} medication(s) transmitted via FHIR` 
    });
  }, [currentPatient, medications, updateMedication, updatePatientStatus]);
  
  const canSign = currentPatient && medications.length > 0 && medications.every(m => m.status !== 'draft');
  
  return (
    <div className="flex h-screen bg-slate-950 overflow-hidden">
      {/* Left Sidebar - Patient Queue */}
      <AnimatePresence mode="wait">
        {ui.sidebarOpen && (
          <motion.aside
            key="sidebar-open"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 360, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 40 }}
            className="flex flex-col overflow-hidden"
            style={{ width: 360 }}
          >
            <PatientQueue
              patients={patientQueue}
              currentPatientId={currentPatient?.id || null}
              onSelectPatient={handleSelectPatient}
              onRemovePatient={removePatientFromQueue}
              onNewPatient={handleNewPatient}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              filterStatus={filterStatus}
              onFilterChange={setFilterStatus}
            />
          </motion.aside>
        )}
        
        {!ui.sidebarOpen && (
          <motion.div
            key="sidebar-closed"
            initial={{ width: 0 }}
            animate={{ width: 56 }}
            exit={{ width: 0 }}
            className="flex flex-col bg-slate-950/50 border-r border-slate-800"
            style={{ width: 56 }}
          >
            <div className="p-3">
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={() => toggleSidebar()}
                className="w-full p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/50"
              >
                <Layout className="w-6 h-6" />
              </motion.button>
            </div>
            <div className="flex-1 flex items-center justify-center">
              <div className="w-8 h-8 rounded-xl bg-sky-500/20 flex items-center justify-center">
                <Mic2 className="w-5 h-5 text-sky-400" />
              </div>
            </div>
            <div className="p-2 border-t border-slate-800">
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={() => toggleSidebar()}
                className="w-full p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/50"
              >
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="13 19 19 13 13 7" />
                </svg>
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* Main Content - Center Canvas */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Bar */}
        <header className="flex items-center justify-between h-16 px-4 border-b border-slate-800 bg-slate-950/50 backdrop-blur-xl">
          <div className="flex items-center gap-4">
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={() => toggleSidebar()}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/50 lg:hidden"
            >
              <Menu className="w-5 h-5" />
            </motion.button>
            
            <div className="hidden sm:flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 to-sky-600 flex items-center justify-center">
                <Mic2 className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="font-semibold text-lg">Voice RX V2</h1>
                <p className="text-xs text-slate-500">AI-Powered Prescription Platform</p>
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-800/50 border border-slate-700">
              <span className="text-xs text-slate-400">Dr. Smith</span>
              <div className="w-2 h-2 rounded-full bg-emerald-400" />
            </div>
            
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={toggleTheme}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/50"
            >
              {ui.theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </motion.button>
            
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={() => setShowShortcuts(true)}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/50"
            >
              <HelpCircle className="w-5 h-5" />
            </motion.button>
          </div>
        </header>
        
        {/* Voice HUD + Prescription Canvas */}
        <div className="flex-1 flex overflow-hidden">
          <div className="flex-1 flex flex-col min-w-0">
            {/* Voice HUD Section */}
            <div className="p-6 pb-0">
              <VoiceHUD
                onStartRecording={() => { setRecording(true); setProcessing(false); }}
                onStopRecording={() => { setRecording(false); setProcessing(true); }}
                onTranscriptUpdate={setTranscript}
                isConnected={true}
                apiStatus="ready"
              />
            </div>
            
            {/* Prescription Canvas */}
            <div className="flex-1 min-h-0">
              <PrescriptionCanvas
                medications={medications}
                onUpdateMedication={updateMedication}
                onRemoveMedication={removeMedication}
                onConfirmMedication={confirmMedication}
                vitals={vitals}
                onUpdateVitals={setVitals}
                symptoms={symptoms}
                onRemoveSymptom={(id) => {}}
                diagnoses={diagnoses}
                clinicalNotes={clinicalNotes}
                onUpdateNotes={(n) => updatePrescription({ clinicalNotes: n })}
                isProcessing={isProcessing}
                confidence={confidence}
                onSignAndSend={handleSignAndSend}
                canSign={canSign}
              />
            </div>
          </div>
        </div>
      </main>
      
      {/* Right Sidebar - FHIR Inspector */}
      <AnimatePresence mode="wait">
        {ui.rightSidebarOpen && (
          <motion.aside
            key="right-sidebar-open"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 420, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 400, damping: 40 }}
            className="flex flex-col overflow-hidden"
            style={{ width: 420 }}
          >
            <FHIRInspector
              medications={medications}
              vitals={vitals}
              symptoms={symptoms}
              diagnoses={diagnoses}
              confidence={confidence}
              processingTime={processingTime}
              onCopyFHIR={() => {}}
              onValidateResource={() => {}}
            />
          </motion.aside>
        )}
        
        {!ui.rightSidebarOpen && (
          <motion.div
            key="right-sidebar-closed"
            initial={{ width: 0 }}
            animate={{ width: 48 }}
            exit={{ width: 0 }}
            className="flex flex-col bg-slate-950/50 border-l border-slate-800"
            style={{ width: 48 }}
          >
            <div className="flex-1 flex flex-col items-center justify-center gap-4 p-2">
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={() => setActiveTab('inspector')}
                className={cn('p-2 rounded-xl transition-colors', ui.activeTab === 'inspector' ? 'bg-sky-500/20 text-sky-400' : 'text-slate-400 hover:bg-slate-800/50')}
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 2a10 10 0 1 0 10 10" />
                  <path d="M12 6v6l4 2" />
                </svg>
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={() => setActiveTab('insights')}
                className={cn('p-2 rounded-xl transition-colors', ui.activeTab === 'insights' ? 'bg-sky-500/20 text-sky-400' : 'text-slate-400 hover:bg-slate-800/50')}
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                </svg>
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={() => setActiveTab('history')}
                className={cn('p-2 rounded-xl transition-colors', ui.activeTab === 'history' ? 'bg-sky-500/20 text-sky-400' : 'text-slate-400 hover:bg-slate-800/50')}
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M1 4v16" />
                  <path d="M3 4h18" />
                  <path d="M3 8h16" />
                  <path d="M3 12h16" />
                  <path d="M3 16h16" />
                  <path d="M3 20h16" />
                </svg>
              </motion.button>
            </div>
            <div className="p-2 border-t border-slate-800">
              <motion.button
                whileTap={{ scale: 0.9 }}
                onClick={() => toggleRightSidebar()}
                className="w-full p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/50"
              >
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="13 19 19 13 13 7" />
                </svg>
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* Keyboard Shortcuts Modal */}
      <AnimatePresence>
        {showShortcuts && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            onClick={() => setShowShortcuts(false)}
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              className="glass rounded-2xl border w-full max-w-md p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">Keyboard Shortcuts</h3>
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  onClick={() => setShowShortcuts(false)}
                  className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50"
                >
                  <X className="w-5 h-5" />
                </motion.button>
              </div>
              
              <div className="space-y-3 text-sm">
                {[
                  ['Space', 'Start/Stop Recording'],
                  ['Cmd+Enter', 'Sign & Send Prescription'],
                  ['Cmd+K', 'Search Patients'],
                  ['Cmd+B', 'Toggle Sidebar'],
                  ['Cmd+Shift+T', 'Toggle Theme'],
                  ['Cmd+→', 'Next Patient'],
                  ['Cmd+←', 'Previous Patient'],
                ].map(([key, action]) => (
                  <div key={key} className="flex items-center justify-between p-2 rounded-xl bg-slate-800/50">
                    <kbd className="px-2 py-1 rounded bg-slate-700 border border-slate-600 text-xs font-mono text-slate-300">
                      {key}
                    </kbd>
                    <span className="text-slate-300">{action}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}