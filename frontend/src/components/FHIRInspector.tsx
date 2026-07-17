'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import type { Medication, VitalSigns, Symptom, Diagnosis } from '@/types';
import { 
  Brain, Zap, AlertTriangle, CheckCircle2, FileCode, 
  Eye, EyeOff, Copy, ChevronDown, ChevronUp,
  Pill, HeartPulse, Stethoscope, ClipboardList,
  ExternalLink, RefreshCw
} from 'lucide-react';

interface FHIRInspectorProps {
  medications: Medication[];
  vitals: VitalSigns | null;
  symptoms: Symptom[];
  diagnoses: Diagnosis[];
  confidence: number;
  processingTime: number;
  onCopyFHIR: (resource: any) => void;
  onValidateResource: (resource: any) => void;
}

const SEVERITY_COLORS = {
  mild: 'text-sky-400 bg-sky-500/10',
  moderate: 'text-amber-400 bg-amber-500/10',
  severe: 'text-rose-400 bg-rose-500/10',
  critical: 'text-rose-500 bg-rose-500/20 animate-pulse-glow',
};

function ConfidenceBadge({ confidence, label }: { confidence: number; label: string }) {
  const color = confidence >= 0.9 ? 'emerald' : confidence >= 0.75 ? 'amber' : 'rose';
  return (
    <motion.span
      initial={{ scale: 0.8, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      className={cn(
        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-medium',
        `text-${color}-400 bg-${color}-500/10 border border-${color}-500/20`
      )}
    >
      <span className="font-mono text-lg">{Math.round(confidence * 100)}%</span>
      <span className="text-xs uppercase tracking-wide">{label}</span>
    </motion.span>
  );
}

function CollapsibleSection({ 
  title, 
  icon, 
  children, 
  count, 
  color = 'sky',
  defaultOpen = true 
}: { 
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  count: number;
  color?: string;
  defaultOpen?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  
  return (
    <div className="glass rounded-2xl border overflow-hidden">
      <motion.button
        whileTap={{ scale: 0.99 }}
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'w-full flex items-center justify-between p-4',
          `hover:bg-${color}-500/5`
        )}
      >
        <div className="flex items-center gap-3">
          <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center', `bg-${color}-500/20 text-${color}-400`)}>
            {icon}
          </div>
          <div>
            <h3 className="font-medium">{title}</h3>
            <p className="text-xs text-slate-500">{count} resource{count !== 1 ? 's' : ''}</p>
          </div>
        </div>
        <motion.div
          animate={{ rotate: isOpen ? 180 : 0 }}
          className="text-slate-400"
        >
          <ChevronDown className="w-5 h-5" />
        </motion.div>
      </motion.button>
      
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="border-t border-slate-700/50 p-4"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MedicationFHIRView({ medication }: { medication: Medication }) {
  const [showRaw, setShowRaw] = useState(false);
  
  const fhirResource = medication.fhirResource || {
    resourceType: 'MedicationRequest',
    status: medication.status === 'confirmed' ? 'active' : 'draft',
    intent: 'order',
    medicationCodeableConcept: {
      text: medication.name,
      coding: [{
        system: 'http://www.nlm.nih.gov/research/umls/rxnorm',
        display: medication.name,
      }],
    },
    dosageInstruction: [{
      text: medication.instructions,
      timing: medication.frequencyCode ? {
        repeat: {
          frequency: parseInt(medication.frequencyCode) || 1,
          period: 1,
          periodUnit: 'd',
        }
      } : undefined,
      route: medication.routeCode ? {
        coding: [{
          system: 'http://snomed.info/sct',
          code: medication.routeCode,
        }]
      } : undefined,
      doseAndRate: [{
        doseQuantity: {
          value: medication.dosageValue || 0,
          unit: medication.dosageUnit || '',
          system: 'http://unitsofmeasure.org',
          code: medication.dosageUnit || '',
        }
      }],
    }],
    dispenseRequest: {
      quantity: { value: medication.quantity, unit: 'tablets' },
      numberOfRepeatsAllowed: medication.refills,
    },
  };
  
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Pill className="w-4 h-4 text-sky-400" />
          <span className="font-mono text-sm">{medication.name}</span>
          <ConfidenceBadge confidence={medication.confidence} label="AI" />
        </div>
        <div className="flex items-center gap-1">
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => setShowRaw(!showRaw)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50"
            title={showRaw ? 'Hide JSON' : 'View JSON'}
          >
            {showRaw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => navigator.clipboard.writeText(JSON.stringify(fhirResource, null, 2))}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50"
            title="Copy FHIR JSON"
          >
            <Copy className="w-4 h-4" />
          </motion.button>
        </div>
      </div>
      
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-800/50">
          <Zap className="w-4 h-4 text-sky-400" />
          <div>
            <p className="text-xs text-slate-400">Dosage</p>
            <p className="font-mono">{medication.dosage}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-800/50">
          <HeartPulse className="w-4 h-4 text-sky-400" />
          <div>
            <p className="text-xs text-slate-400">Frequency</p>
            <p className="font-mono">{medication.frequency}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-800/50">
          <Stethoscope className="w-4 h-4 text-sky-400" />
          <div>
            <p className="text-xs text-slate-400">Route</p>
            <p className="font-mono">{medication.route}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-800/50">
          <ClipboardList className="w-4 h-4 text-sky-400" />
          <div>
            <p className="text-xs text-slate-400">Duration</p>
            <p className="font-mono">{medication.duration}</p>
          </div>
        </div>
      </div>
      
      <AnimatePresence>
        {showRaw && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-3 p-3 rounded-xl bg-slate-900/50 border border-slate-700 font-mono text-[11px] text-slate-300 overflow-x-auto max-h-64"
          >
            <pre>{JSON.stringify(fhirResource, null, 2)}</pre>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function VitalsFHIRView({ vitals }: { vitals: VitalSigns }) {
  const observations = [
    vitals.bloodPressure && {
      code: '8480-6',
      display: 'Systolic Blood Pressure',
      value: vitals.bloodPressure.systolic,
      unit: 'mmHg',
    },
    vitals.bloodPressure && {
      code: '8462-4',
      display: 'Diastolic Blood Pressure',
      value: vitals.bloodPressure.diastolic,
      unit: 'mmHg',
    },
    vitals.heartRate && {
      code: '8867-4',
      display: 'Heart Rate',
      value: vitals.heartRate,
      unit: '/min',
    },
    vitals.temperature && {
      code: '8310-5',
      display: 'Body Temperature',
      value: vitals.temperature,
      unit: vitals.temperatureUnit || 'F',
    },
    vitals.oxygenSaturation && {
      code: '2708-6',
      display: 'Oxygen Saturation',
      value: vitals.oxygenSaturation,
      unit: '%',
    },
    vitals.respiratoryRate && {
      code: '9279-1',
      display: 'Respiratory Rate',
      value: vitals.respiratoryRate,
      unit: '/min',
    },
  ].filter(Boolean);
  
  return (
    <div className="space-y-2">
      {observations.map((obs, i) => (
        <motion.div
          key={`${obs?.code}-${i}`}
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: i * 0.03 }}
          className="flex items-center justify-between p-3 rounded-xl bg-slate-800/50 border border-slate-700/50"
        >
          <div className="flex items-center gap-3">
            <HeartPulse className="w-4 h-4 text-emerald-400" />
            <div>
              <p className="font-mono text-sm">{obs?.display}</p>
              <p className="text-xs text-slate-400">LOINC: {obs?.code}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="font-mono text-lg text-emerald-400">{obs?.value}</p>
            <p className="text-xs text-slate-400">{obs?.unit}</p>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

function SymptomsFHIRView({ symptoms }: { symptoms: Symptom[] }) {
  return (
    <div className="space-y-2">
      {symptoms.map((symptom, i) => (
        <motion.div
          key={symptom.id}
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: i * 0.03 }}
          className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/50"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 flex-1">
              <span className={cn('w-2 h-2 rounded-full mt-1.5', SEVERITY_COLORS[symptom.severity])} />
              <div>
                <p className="font-medium">{symptom.name}</p>
                <p className="text-xs text-slate-400 flex items-center gap-2">
                  <span className={cn('px-1.5 py-0.5 rounded text-[10px] font-medium', SEVERITY_COLORS[symptom.severity])}>
                    {symptom.severity}
                  </span>
                  {symptom.duration && <span>Duration: {symptom.duration}</span>}
                  {symptom.onset && <span>Onset: {symptom.onset}</span>}
                  {symptom.icd10Code && <span className="font-mono">ICD-10: {symptom.icd10Code}</span>}
                </p>
              </div>
            </div>
            <ConfidenceBadge confidence={symptom.confidence} label="AI" />
          </div>
        </motion.div>
      ))}
    </div>
  );
}

function DiagnosesFHIRView({ diagnoses }: { diagnoses: Diagnosis[] }) {
  if (diagnoses.length === 0) return null;
  
  return (
    <div className="space-y-2">
      {diagnoses.map((dx, i) => (
        <motion.div
          key={dx.id}
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: i * 0.03 }}
          className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/50"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-violet-400" />
              <div>
                <p className="font-medium">{dx.display}</p>
                <p className="text-xs text-slate-400 flex items-center gap-2">
                  <span className="font-mono">{dx.system}: {dx.code}</span>
                  <span className={cn(
                    'px-1.5 py-0.5 rounded text-[10px] font-medium',
                    dx.category === 'primary' && 'bg-sky-500/20 text-sky-400',
                    dx.category === 'secondary' && 'bg-violet-500/20 text-violet-400',
                    dx.category === 'rule-out' && 'bg-amber-500/20 text-amber-400',
                  )}>
                    {dx.category}
                  </span>
                </p>
              </div>
            </div>
            <ConfidenceBadge confidence={dx.confidence} label="AI" />
          </div>
        </motion.div>
      ))}
    </div>
  );
}

export function FHIRInspector({
  medications,
  vitals,
  symptoms,
  diagnoses,
  confidence,
  processingTime,
  onCopyFHIR,
  onValidateResource,
}: FHIRInspectorProps) {
  const [activeTab, setActiveTab] = useState<'inspector' | 'insights' | 'history'>('inspector');
  
  return (
    <div className="flex flex-col h-full bg-slate-950/50 border-l border-slate-800">
      {/* Header */}
      <div className="p-4 border-b border-slate-800">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold text-lg flex items-center gap-2">
            <Brain className="w-5 h-5 text-sky-400" />
            FHIR Inspector
          </h2>
          <div className="flex items-center gap-2">
            <ConfidenceBadge confidence={confidence} label="Overall" />
          </div>
        </div>
        
        {/* Tab Navigation */}
        <div className="flex gap-1 bg-slate-800/50 rounded-xl p-1">
          {(['inspector', 'insights', 'history'] as const).map(tab => (
            <motion.button
              key={tab}
              whileTap={{ scale: 0.97 }}
              onClick={() => setActiveTab(tab)}
              className={cn(
                'flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-all',
                activeTab === tab
                  ? 'bg-sky-500 text-white shadow-[0_0_15px_rgba(14,165,233,0.3)]'
                  : 'text-slate-400 hover:text-white hover:bg-slate-700/50'
              )}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </motion.button>
          ))}
        </div>
      </div>
      
      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <AnimatePresence mode="wait">
          {activeTab === 'inspector' && (
            <motion.div
              key="inspector"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              <CollapsibleSection
                title="Medications"
                icon={<Pill className="w-5 h-5" />}
                count={medications.length}
                color="sky"
              >
                {medications.map(med => (
                  <MedicationFHIRView key={med.id} medication={med} />
                ))}
              </CollapsibleSection>
              
              {vitals && (
                <CollapsibleSection
                  title="Vital Signs"
                  icon={<HeartPulse className="w-5 h-5" />}
                  count={Object.keys(vitals).filter(k => vitals[k as keyof VitalSigns]).length}
                  color="emerald"
                >
                  <VitalsFHIRView vitals={vitals} />
                </CollapsibleSection>
              )}
              
              {symptoms.length > 0 && (
                <CollapsibleSection
                  title="Symptoms"
                  icon={<AlertTriangle className="w-5 h-5" />}
                  count={symptoms.length}
                  color="amber"
                >
                  <SymptomsFHIRView symptoms={symptoms} />
                </CollapsibleSection>
              )}
              
              <CollapsibleSection
                title="Diagnoses"
                icon={<ClipboardList className="w-5 h-5" />}
                count={diagnoses.length}
                color="violet"
                defaultOpen={false}
              >
                <DiagnosesFHIRView diagnoses={diagnoses} />
              </CollapsibleSection>
            </motion.div>
          )}
          
          {activeTab === 'insights' && (
            <motion.div
              key="insights"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              <div className="glass rounded-2xl border p-4">
                <h3 className="font-medium mb-3 flex items-center gap-2">
                  <Zap className="w-5 h-5 text-amber-400" />
                  AI Insights
                </h3>
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/20">
                    <p className="text-sm text-sky-300">
                      <strong>Processing Time:</strong> {processingTime}ms
                    </p>
                    <p className="text-sm text-sky-300 mt-1">
                      <strong>Model:</strong> Llama 3.1 70B Versatile
                    </p>
                  </div>
                  
                  {medications.some(m => m.warnings.length > 0) && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20">
                      <p className="text-sm text-rose-300 font-medium">⚠ Validation Warnings</p>
                      <ul className="mt-2 space-y-1 text-xs text-rose-400">
                        {medications.flatMap(m => m.warnings).map((w, i) => (
                          <li key={i}>• {w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  
                  {symptoms.some(s => s.severity === 'critical' || s.severity === 'severe') && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 animate-pulse-glow">
                      <p className="text-sm text-rose-300 font-medium">🚨 Critical Symptoms Detected</p>
                      <p className="text-xs text-rose-400 mt-1">
                        {symptoms.filter(s => s.severity === 'critical' || s.severity === 'severe').map(s => s.name).join(', ')}
                      </p>
                    </div>
                  )}
                </div>
              </div>
              
              <div className="glass rounded-2xl border p-4">
                <h3 className="font-medium mb-3 flex items-center gap-2">
                  <ExternalLink className="w-5 h-5 text-violet-400" />
                  FHIR Bundle Preview
                </h3>
                <div className="font-mono text-[11px] text-slate-300 bg-slate-900/50 p-3 rounded-xl max-h-64 overflow-auto">
                  <pre>{`{
  "resourceType": "Bundle",
  "type": "transaction",
  "entry": [
    ${medications.map(m => `{
      "resource": {
        "resourceType": "MedicationRequest",
        "status": "${m.status === 'confirmed' ? 'active' : 'draft'}",
        "medicationCodeableConcept": { "text": "${m.name}" },
        "dosageInstruction": [{ "text": "${m.instructions}" }]
      },
      "request": { "method": "POST", "url": "MedicationRequest" }
    }`).join(',\n    ')}
  ]
}`}</pre>
                </div>
              </div>
            </motion.div>
          )}
          
          {activeTab === 'history' && (
            <motion.div
              key="history"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-2"
            >
              <div className="glass rounded-2xl border p-4">
                <h3 className="font-medium mb-3">Recent Actions</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-800/50">
                    <RefreshCw className="w-4 h-4 text-sky-400" />
                    <span>Session started</span>
                    <span className="ml-auto text-slate-500 text-xs">Just now</span>
                  </div>
                  {medications.length > 0 && (
                    <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-800/50">
                      <Pill className="w-4 h-4 text-emerald-400" />
                      <span>{medications.length} medication{medications.length !== 1 ? 's' : ''} extracted</span>
                      <span className="ml-auto text-slate-500 text-xs">Auto</span>
                    </div>
                  )}
                  {symptoms.length > 0 && (
                    <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-800/50">
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                      <span>{symptoms.length} symptom{symptoms.length !== 1 ? 's' : ''} identified</span>
                      <span className="ml-auto text-slate-500 text-xs">Auto</span>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      
      {/* Footer Actions */}
      <div className="p-4 border-t border-slate-800 bg-slate-950/50">
        <div className="flex gap-2">
          <motion.button
            whileTap={{ scale: 0.98 }}
            className="flex-1 py-2.5 rounded-xl bg-sky-500/20 border border-sky-500/30 text-sky-400 hover:bg-sky-500/30 font-medium flex items-center justify-center gap-2"
          >
            <FileCode className="w-4 h-4" />
            Export Bundle
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.98 }}
            className="flex-1 py-2.5 rounded-xl bg-slate-700/50 border border-slate-600 text-slate-300 hover:bg-slate-700 font-medium flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Validate
          </motion.button>
        </div>
      </div>
    </div>
  );
}