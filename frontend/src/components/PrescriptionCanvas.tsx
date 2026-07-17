'use client';

import React, { useRef, useEffect, useCallback, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import type { Medication, VitalSigns, Symptom, Diagnosis } from '@/types';
import { 
  Pill, HeartPulse, AlertTriangle, CheckCircle2, XCircle, 
  ChevronDown, ChevronUp, Edit2, Trash2, Flag, 
  Stethoscope, ClipboardList, Brain, Zap
} from 'lucide-react';

interface PrescriptionCanvasProps {
  medications: Medication[];
  onUpdateMedication: (id: string, updates: Partial<Medication>) => void;
  onRemoveMedication: (id: string) => void;
  onConfirmMedication: (id: string) => void;
  vitals: VitalSigns | null;
  onUpdateVitals: (vitals: Partial<VitalSigns>) => void;
  symptoms: Symptom[];
  onRemoveSymptom: (id: string) => void;
  diagnoses: Diagnosis[];
  clinicalNotes: string;
  onUpdateNotes: (notes: string) => void;
  isProcessing: boolean;
  confidence: number;
  onSignAndSend: () => Promise<void>;
  canSign: boolean;
}

const FREQUENCY_OPTIONS = ['QD', 'BID', 'TID', 'QID', 'QOD', 'QHS', 'PRN', 'AC', 'PC', 'Q4H', 'Q6H', 'Q8H', 'Q12H'];
const ROUTE_OPTIONS = ['PO', 'IV', 'IM', 'SC', 'SUBQ', 'SL', 'PR', 'INH', 'TOP', 'NASAL', 'OPHTH', 'OTIC', 'TRANSDERM'];
const DURATION_UNITS = ['days', 'weeks', 'months'];

const MEDICATION_DEFAULTS: Omit<Medication, 'id' | 'createdAt' | 'updatedAt' | 'fhirResource' | 'warnings'> = {
  name: '',
  dosage: '',
  frequency: 'BID',
  route: 'PO',
  duration: '7 days',
  instructions: '',
  quantity: 30,
  refills: 0,
  indication: '',
  status: 'draft',
  confidence: 0,
};

function EditableField({ 
  value, 
  onChange, 
  placeholder = '',
  type = 'text',
  options,
  className,
  icon,
  warning = false,
  confidence = 1,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: 'text' | 'number' | 'select';
  options?: string[];
  className?: string;
  icon?: React.ReactNode;
  warning?: boolean;
  confidence?: number;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectRef = useRef<HTMLSelectElement>(null);
  
  useEffect(() => {
    if (isEditing) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
        selectRef.current?.focus();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [isEditing]);
  
  const handleBlur = () => setIsEditing(false);
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleBlur();
    if (e.key === 'Escape') {
      handleBlur();
    }
  };
  
  const confidenceColor = confidence >= 0.9 ? 'text-emerald-400' : confidence >= 0.75 ? 'text-amber-400' : 'text-rose-400';
  
  return (
    <div className={cn('relative group', className)}>
      {isEditing ? (
        <>
          {type === 'select' && options ? (
            <select
              ref={selectRef}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              className={cn(
                'w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none',
                'focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20',
                warning && 'border-amber-500/50 bg-amber-500/5',
                'transition-colors'
              )}
            >
              {options.map(opt => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          ) : (
            <input
              ref={inputRef}
              type={type}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onBlur={handleBlur}
              onKeyDown={handleKeyDown}
              placeholder={placeholder}
              className={cn(
                'w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none',
                'focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20',
                warning && 'border-amber-500/50 bg-amber-500/5',
                'transition-colors'
              )}
            />
          )}
        </>
      ) : (
        <motion.div
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.99 }}
          onClick={() => setIsEditing(true)}
          className={cn(
            'rounded-xl border px-3 py-2 text-sm transition-all duration-200',
            'hover:border-sky-500/50 hover:bg-sky-500/5',
            'cursor-text select-none',
            warning && 'border-amber-500/50 bg-amber-500/5 animate-pulse-glow-subtle',
            !warning && 'border-slate-700 bg-slate-800/50'
          )}
        >
          <div className="flex items-center gap-2">
            {icon && <span className="text-slate-400">{icon}</span>}
            <span className={cn(
              'font-mono font-medium',
              warning ? 'text-amber-300' : 'text-foreground'
            )}>
              {value || <span className="text-slate-500 italic">{placeholder}</span>}
            </span>
            <motion.span
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              className={cn('text-xs font-mono', confidenceColor)}
            >
              {Math.round(confidence * 100)}%
            </motion.span>
          </div>
        </motion.div>
      )}
      
      {warning && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="absolute -bottom-6 left-0 right-0 flex items-center gap-1 px-1"
        >
          <AlertTriangle className="w-3 h-3 text-amber-400" />
          <span className="text-xs text-amber-300">Low confidence - verify</span>
        </motion.div>
      )}
    </div>
  );
}

function MedicationCard({ 
  med, 
  onUpdate, 
  onRemove, 
  onConfirm,
  index,
}: {
  med: Medication;
  onUpdate: (updates: Partial<Medication>) => void;
  onRemove: () => void;
  onConfirm: () => void;
  index: number;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  
  return (
    <motion.div
      ref={cardRef}
      key={med.id}
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: -100, scale: 0.9 }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      className={cn(
        'relative glass rounded-2xl border p-5 transition-all duration-300',
        'hover:border-sky-500/30 hover:shadow-[0_0_30px_rgb(14_165_233/0.1)]',
        med.status === 'flagged' && 'border-rose-500/50 bg-rose-500/5',
        med.status === 'confirmed' && 'border-emerald-500/30 bg-emerald-500/5',
        med.status === 'draft' && 'border-slate-700'
      )}
      style={{ '--delay': `${index * 50}ms` }}
    >
      <AnimatePresence>
        {med.status === 'flagged' && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            className="absolute -top-2 -right-2 flex items-center gap-1 px-2 py-1 rounded-full bg-rose-500/20 border border-rose-500/30"
          >
            <Flag className="w-3 h-3 text-rose-400" />
            <span className="text-xs text-rose-300 font-medium">Review</span>
          </motion.div>
        )}
      </AnimatePresence>
      
      <div className="flex items-start gap-4">
        <motion.div
          animate={{ rotate: isExpanded ? 180 : 0 }}
          className="flex-shrink-0 w-10 h-10 rounded-xl bg-sky-500/20 flex items-center justify-center text-sky-400"
          onClick={() => setIsExpanded(!isExpanded)}
        >
          <Pill className="w-5 h-5" />
        </motion.div>
        
        <div className="flex-1 min-w-0 space-y-3">
          <div className="flex items-center gap-3 flex-wrap">
            <EditableField
              value={med.name}
              onChange={(v) => onUpdate({ name: v })}
              placeholder="Medication name"
              icon={<Pill className="w-4 h-4" />}
              warning={med.confidence < 0.75}
              confidence={med.confidence}
              className="flex-1 min-w-[200px]"
            />
            
            <div className="flex items-center gap-2 flex-wrap">
              <EditableField
                value={med.dosage}
                onChange={(v) => onUpdate({ dosage: v })}
                placeholder="500mg"
                type="text"
                icon={<Zap className="w-3 h-3" />}
                warning={med.confidence < 0.75}
                confidence={med.confidence}
                className="w-28"
              />
              <span className="text-slate-500 text-sm">/</span>
              <EditableField
                value={med.frequency}
                onChange={(v) => onUpdate({ frequency: v })}
                type="select"
                options={FREQUENCY_OPTIONS}
                icon={<HeartPulse className="w-3 h-3" />}
                warning={med.confidence < 0.75}
                confidence={med.confidence}
                className="w-20"
              />
            </div>
          </div>
          
          <AnimatePresence>
            {isExpanded && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="space-y-3 pt-2 border-t border-slate-700/50"
              >
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <EditableField
                    value={med.route}
                    onChange={(v) => onUpdate({ route: v })}
                    type="select"
                    options={ROUTE_OPTIONS}
                    placeholder="Route"
                    icon={<Stethoscope className="w-3 h-3" />}
                    confidence={med.confidence}
                  />
                  <EditableField
                    value={med.duration}
                    onChange={(v) => onUpdate({ duration: v })}
                    placeholder="7 days"
                    icon={<ClipboardList className="w-3 h-3" />}
                    confidence={med.confidence}
                  />
                  <EditableField
                    value={String(med.quantity)}
                    onChange={(v) => onUpdate({ quantity: parseInt(v) || 0 })}
                    type="number"
                    placeholder="Qty"
                    icon={<Brain className="w-3 h-3" />}
                    confidence={med.confidence}
                  />
                  <EditableField
                    value={String(med.refills)}
                    onChange={(v) => onUpdate({ refills: parseInt(v) || 0 })}
                    type="number"
                    placeholder="Refills"
                    icon={<Zap className="w-3 h-3" />}
                    confidence={med.confidence}
                  />
                </div>
                
                <EditableField
                  value={med.instructions}
                  onChange={(v) => onUpdate({ instructions: v })}
                  placeholder="Patient instructions (auto-expanded from shorthand)"
                  icon={<ClipboardList className="w-4 h-4" />}
                  confidence={med.confidence}
                  className="w-full"
                />
                
                <EditableField
                  value={med.indication}
                  onChange={(v) => onUpdate({ indication: v })}
                  placeholder="Indication / PRN reason"
                  icon={<AlertTriangle className="w-3 h-3" />}
                  confidence={med.confidence}
                  className="w-full"
                />
              </motion.div>
            )}
          </AnimatePresence>
          
          <div className="flex items-center gap-2 pt-2">
            <motion.span
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              className={cn(
                'px-2 py-0.5 rounded-full text-xs font-medium flex items-center gap-1',
                med.status === 'confirmed' && 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30',
                med.status === 'flagged' && 'bg-rose-500/20 text-rose-400 border border-rose-500/30',
                med.status === 'draft' && 'bg-slate-700/50 text-slate-400 border border-slate-600/50',
              )}
            >
              {med.status === 'confirmed' && <CheckCircle2 className="w-3 h-3" />}
              {med.status === 'flagged' && <XCircle className="w-3 h-3" />}
              {med.status === 'draft' && <Brain className="w-3 h-3" />}
              {med.status.charAt(0).toUpperCase() + med.status.slice(1)}
            </motion.span>
            
            <div className="flex-1" />
            
            {med.status === 'draft' && (
              <motion.button
                whileTap={{ scale: 0.95 }}
                onClick={onConfirm}
                className="px-3 py-1.5 rounded-xl bg-sky-500/20 border border-sky-500/30 text-sky-400 hover:bg-sky-500/30 text-sm font-medium flex items-center gap-1.5 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                Confirm
              </motion.button>
            )}
            
            {med.status !== 'draft' && (
              <motion.button
                whileTap={{ scale: 0.95 }}
                onClick={onRemove}
                className="px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 text-sm font-medium flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Remove
              </motion.button>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function VitalsCard({ vitals, onUpdate }: { vitals: VitalSigns | null; onUpdate: (v: Partial<VitalSigns>) => void }) {
  const vitalFields = [
    { key: 'bloodPressure', label: 'BP', unit: 'mmHg', icon: HeartPulse, value: vitals?.bloodPressure ? `${vitals.bloodPressure.systolic}/${vitals.bloodPressure.diastolic}` : '' },
    { key: 'heartRate', label: 'HR', unit: 'bpm', icon: HeartPulse, value: vitals?.heartRate?.toString() || '' },
    { key: 'temperature', label: 'Temp', unit: vitals?.temperatureUnit || 'F', icon: Stethoscope, value: vitals?.temperature?.toString() || '' },
    { key: 'oxygenSaturation', label: 'SpO₂', unit: '%', icon: HeartPulse, value: vitals?.oxygenSaturation?.toString() || '' },
    { key: 'respiratoryRate', label: 'RR', unit: '/min', icon: Stethoscope, value: vitals?.respiratoryRate?.toString() || '' },
    { key: 'weight', label: 'Weight', unit: vitals?.weightUnit || 'kg', icon: Stethoscope, value: vitals?.weight?.toString() || '' },
  ];
  
  return (
    <div className="glass rounded-2xl border p-5 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-400">
          <HeartPulse className="w-5 h-5" />
        </div>
        <h3 className="font-semibold">Vital Signs</h3>
        <span className="ml-auto text-xs text-slate-500">Auto-extracted</span>
      </div>
      
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {vitalFields.map(({ key, label, unit, icon: Icon, value }) => (
          <motion.div
            key={key}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.1 }}
            className="flex items-center gap-3 p-3 rounded-xl bg-slate-800/50 border border-slate-700/50"
          >
            <Icon className="w-5 h-5 text-emerald-400" />
            <div className="flex-1 min-w-0">
              <p className="text-xs text-slate-400 font-medium">{label}</p>
              <EditableField
                value={value}
                onChange={(v) => onUpdate({ [key]: v } as any)}
                placeholder={`--`}
                type="text"
                className="w-full -mt-1"
              />
            </div>
            {value && <span className="text-xs text-slate-500">{unit}</span>}
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function SymptomsCard({ symptoms, onRemove }: { symptoms: Symptom[]; onRemove: (id: string) => void }) {
  if (symptoms.length === 0) return null;
  
  return (
    <div className="glass rounded-2xl border p-5 space-y-3">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center text-amber-400">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <h3 className="font-semibold">Symptoms ({symptoms.length})</h3>
      </div>
      
      <AnimatePresence>
        {symptoms.map((symptom, i) => (
          <motion.div
            key={symptom.id}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ delay: i * 0.05 }}
            className="flex items-center gap-3 p-3 rounded-xl bg-slate-800/50 border border-slate-700/50"
          >
            <motion.div
              animate={{ scale: [1, 1.1, 1] }}
              transition={{ duration: 2, repeat: Infinity, delay: i * 0.2 }}
              className={cn(
                'w-2 h-2 rounded-full flex-shrink-0',
                symptom.severity === 'critical' && 'bg-rose-500 animate-pulse-glow',
                symptom.severity === 'severe' && 'bg-rose-500',
                symptom.severity === 'moderate' && 'bg-amber-500',
                symptom.severity === 'mild' && 'bg-sky-500'
              )}
            />
            <div className="flex-1 min-w-0">
              <p className="font-medium truncate">{symptom.name}</p>
              <p className="text-xs text-slate-400 flex items-center gap-2">
                <span className={cn(
                  'px-1.5 py-0.5 rounded text-[10px] font-medium',
                  symptom.severity === 'critical' && 'bg-rose-500/20 text-rose-400',
                  symptom.severity === 'severe' && 'bg-rose-500/20 text-rose-400',
                  symptom.severity === 'moderate' && 'bg-amber-500/20 text-amber-400',
                  symptom.severity === 'mild' && 'bg-sky-500/20 text-sky-400',
                )}>
                  {symptom.severity}
                </span>
                {symptom.duration && <span>Duration: {symptom.duration}</span>}
                {symptom.onset && <span>Onset: {symptom.onset}</span>}
              </p>
            </div>
            <motion.button
              whileTap={{ scale: 0.8 }}
              onClick={() => onRemove(symptom.id)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
            >
              <XCircle className="w-4 h-4" />
            </motion.button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function ClinicalNotesCard({ notes, onChange }: { notes: string; onChange: (n: string) => void }) {
  return (
    <div className="glass rounded-2xl border p-5 space-y-3">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-violet-500/20 flex items-center justify-center text-violet-400">
          <ClipboardList className="w-5 h-5" />
        </div>
        <h3 className="font-semibold">Clinical Notes</h3>
      </div>
      
      <textarea
        value={notes}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Additional clinical notes, plan, follow-up instructions..."
        rows={4}
        className="w-full bg-slate-800/50 border border-slate-700 rounded-xl px-4 py-3 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 outline-none resize-none font-mono"
      />
    </div>
  );
}

export function PrescriptionCanvas({
  medications,
  onUpdateMedication,
  onRemoveMedication,
  onConfirmMedication,
  vitals,
  onUpdateVitals,
  symptoms,
  onRemoveSymptom,
  diagnoses,
  clinicalNotes,
  onUpdateNotes,
  isProcessing,
  confidence,
  onSignAndSend,
  canSign,
}: PrescriptionCanvasProps) {
  const [showAddMed, setShowAddMed] = useState(false);
  
  const handleAddMedication = useCallback(() => {
    const newMed: Medication = {
      ...MEDICATION_DEFAULTS,
      id: `med-${Date.now()}`,
      createdAt: new Date(),
      updatedAt: new Date(),
      warnings: [],
    };
    onUpdateMedication(newMed.id, newMed);
    setShowAddMed(false);
  }, [onUpdateMedication]);
  
  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          {/* Medications Section */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-500/20 flex items-center justify-center text-sky-400">
                  <Pill className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-semibold">Medications</h2>
                  <p className="text-sm text-slate-400">{medications.filter(m => m.status !== 'draft').length} confirmed • {medications.filter(m => m.status === 'draft').length} draft</p>
                </div>
              </div>
              <motion.button
                whileTap={{ scale: 0.95 }}
                onClick={() => setShowAddMed(true)}
                className="px-4 py-2 rounded-xl bg-sky-500/20 border border-sky-500/30 text-sky-400 hover:bg-sky-500/30 text-sm font-medium flex items-center gap-2 transition-colors"
              >
                <Zap className="w-4 h-4" />
                Add Medication
              </motion.button>
            </div>
            
            <AnimatePresence>
              {medications.length === 0 ? (
                <motion.div
                  key="empty"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="glass rounded-2xl border p-12 text-center"
                >
                  <Pill className="w-12 h-12 text-slate-600 mx-auto mb-4" />
                  <p className="text-slate-400">No medications added yet</p>
                  <p className="text-sm text-slate-500 mt-1">Start dictating or click "Add Medication"</p>
                </motion.div>
              ) : (
                <motion.div
                  key="list"
                  initial="hidden"
                  animate="visible"
                  variants={{
                    visible: { transition: { staggerChildren: 0.05 } }
                  }}
                  className="space-y-3"
                >
                  {medications.map((med, i) => (
                    <MedicationCard
                      key={med.id}
                      med={med}
                      onUpdate={(updates) => onUpdateMedication(med.id, updates)}
                      onRemove={() => onRemoveMedication(med.id)}
                      onConfirm={() => onConfirmMedication(med.id)}
                      index={i}
                    />
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </section>
          
          {/* Vitals Section */}
          {vitals && (
            <section>
              <VitalsCard vitals={vitals} onUpdate={onUpdateVitals} />
            </section>
          )}
          
          {/* Symptoms Section */}
          {symptoms.length > 0 && (
            <section>
              <SymptomsCard symptoms={symptoms} onRemove={onRemoveSymptom} />
            </section>
          )}
          
          {/* Clinical Notes */}
          <section>
            <ClinicalNotesCard notes={clinicalNotes} onChange={onUpdateNotes} />
          </section>
        </motion.div>
      </div>
      
      {/* Sign & Send Footer */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="border-t border-slate-700/50 p-4 bg-slate-950/50 backdrop-blur-xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <motion.div
                animate={{ scale: [1, 1.2, 1] }}
                transition={{ duration: 2, repeat: Infinity }}
                className={cn(
                  'w-3 h-3 rounded-full',
                  confidence >= 0.9 && 'bg-emerald-400',
                  confidence >= 0.75 && confidence < 0.9 && 'bg-amber-400',
                  confidence < 0.75 && 'bg-rose-400'
                )}
              />
              <span className="text-sm font-mono text-slate-300">
                AI Confidence: {Math.round(confidence * 100)}%
              </span>
            </div>
            
            {medications.some(m => m.status === 'flagged') && (
              <motion.span
                animate={{ opacity: [0.5, 1, 0.5] }}
                transition={{ duration: 1.5, repeat: Infinity }}
                className="px-2 py-1 rounded-full bg-rose-500/20 border border-rose-500/30 text-rose-400 text-xs font-medium"
              >
                ⚠ {medications.filter(m => m.status === 'flagged').length} flagged
              </motion.span>
            )}
          </div>
          
          <motion.button
            whileTap={{ scale: 0.98 }}
            whileHover={{ scale: 1.02 }}
            onClick={onSignAndSend}
            disabled={!canSign || isProcessing}
            className={cn(
              'px-8 py-3 rounded-xl text-base font-semibold flex items-center gap-3 transition-all',
              'shadow-lg shadow-sky-500/25',
              canSign && !isProcessing
                ? 'bg-sky-500 text-white hover:bg-sky-500/90'
                : 'bg-slate-700 text-slate-500 cursor-not-allowed'
            )}
          >
            <CheckCircle2 className="w-5 h-5" />
            {isProcessing ? (
              <>
                <span>Signing...</span>
                <motion.span
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity }}
                  className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full"
                />
              </>
            ) : (
              'Sign & Send to Pharmacy'
            )}
          </motion.button>
        </div>
      </motion.div>
      
      {/* Add Medication Modal */}
      <AnimatePresence>
        {showAddMed && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
            onClick={() => setShowAddMed(false)}
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 20 }}
              className="glass rounded-2xl border w-full max-w-md p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">Add New Medication</h3>
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  onClick={() => setShowAddMed(false)}
                  className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/50"
                >
                  <XCircle className="w-5 h-5" />
                </motion.button>
              </div>
              
              <div className="space-y-3">
                <EditableField
                  value=""
                  onChange={(v) => {}}
                  placeholder="Medication name (e.g., Metformin)"
                  autoFocus
                />
                <div className="grid grid-cols-2 gap-3">
                  <EditableField value="" onChange={() => {}} placeholder="Dosage" type="text" />
                  <EditableField value="BID" onChange={() => {}} type="select" options={FREQUENCY_OPTIONS} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <EditableField value="PO" onChange={() => {}} type="select" options={ROUTE_OPTIONS} />
                  <EditableField value="7 days" onChange={() => {}} placeholder="Duration" />
                </div>
                <EditableField value="" onChange={() => {}} placeholder="Patient instructions" />
                <div className="grid grid-cols-2 gap-3">
                  <EditableField value="30" onChange={() => {}} type="number" placeholder="Quantity" />
                  <EditableField value="0" onChange={() => {}} type="number" placeholder="Refills" />
                </div>
              </div>
              
              <div className="flex gap-3 pt-2">
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setShowAddMed(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-700/50 border border-slate-600 text-slate-300 hover:bg-slate-700 font-medium"
                >
                  Cancel
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  onClick={handleAddMedication}
                  className="flex-1 py-2.5 rounded-xl bg-sky-500 text-white hover:bg-sky-500/90 font-medium"
                >
                  Add Medication
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}