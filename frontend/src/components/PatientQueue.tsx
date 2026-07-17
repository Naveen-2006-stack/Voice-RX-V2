'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';
import type { Patient } from '@/types';
import { 
  User, Clock, CheckCircle2, AlertCircle, Mic2, 
  Search, Filter, ChevronRight, MoreVertical,
  HeartPulse, FileText, Trash2, Edit2
} from 'lucide-react';

interface PatientQueueProps {
  patients: Patient[];
  currentPatientId: string | null;
  onSelectPatient: (patient: Patient) => void;
  onRemovePatient: (id: string) => void;
  onNewPatient: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  filterStatus: string;
  onFilterChange: (status: string) => void;
}

const STATUS_CONFIG = {
  waiting: { label: 'Waiting', color: 'text-amber-400 bg-amber-500/10 border-amber-500/20', icon: Clock, pulse: false },
  drafting: { label: 'Dictating', color: 'text-sky-400 bg-sky-500/10 border-sky-500/20', icon: Mic2, pulse: true },
  review: { label: 'Review', color: 'text-violet-400 bg-violet-500/10 border-violet-500/20', icon: FileText, pulse: false },
  signed: { label: 'Signed', color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20', icon: CheckCircle2, pulse: false },
  flagged: { label: 'Flagged', color: 'text-rose-400 bg-rose-500/10 border-rose-500/20', icon: AlertCircle, pulse: true },
} as const;

function PatientCard({ 
  patient, 
  isCurrent, 
  onClick, 
  onRemove,
  index 
}: { 
  patient: Patient; 
  isCurrent: boolean; 
  onClick: () => void;
  onRemove: () => void;
  index: number;
}) {
  const config = STATUS_CONFIG[patient.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.waiting;
  const StatusIcon = config.icon;
  
  const initials = patient.name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
  
  return (
    <motion.div
      key={patient.id}
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 20 }}
      transition={{ delay: index * 0.05, type: 'spring', stiffness: 300, damping: 30 }}
      whileHover={{ x: 4 }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className={cn(
        'relative group flex items-center gap-3 p-3 rounded-xl cursor-pointer transition-all duration-200',
        isCurrent 
          ? 'bg-sky-500/10 border border-sky-500/30 shadow-[0_0_20px_rgba(14,165,233,0.15)]' 
          : 'bg-slate-800/50 border border-slate-700/50 hover:border-sky-500/30 hover:bg-sky-500/5',
        'overflow-hidden'
      )}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onClick()}
      aria-current={isCurrent ? 'true' : 'false'}
    >
      <div className="relative flex-shrink-0">
        <motion.div
          animate={{ scale: config.pulse ? [1, 1.1, 1] : 1 }}
          transition={{ duration: 1.5, repeat: Infinity }}
          className={cn(
            'w-11 h-11 rounded-xl flex items-center justify-center font-semibold text-sm',
            isCurrent ? 'bg-sky-500/20 border border-sky-500/30 text-sky-400' : 'bg-slate-700/50 text-slate-300'
          )}
        >
          {patient.avatar ? (
            <img src={patient.avatar} alt="" className="w-full h-full rounded-xl object-cover" />
          ) : (
            initials
          )}
        </motion.div>
        
        <AnimatePresence>
          {config.pulse && (
            <motion.div
              initial={{ scale: 0.5, opacity: 0.6 }}
              animate={{ scale: 1.5, opacity: 0 }}
              transition={{ duration: 1.5, repeat: Infinity, ease: 'easeOut' }}
              className={cn(
                'absolute -inset-1 rounded-xl border-2',
                config.color.replace('text-', 'border-').replace('bg-', 'border-')
              )}
            />
          )}
        </AnimatePresence>
      </div>
      
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <motion.span
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="font-medium text-foreground truncate"
          >
            {patient.name}
          </motion.span>
          
          <span className={cn(
            'flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border',
            config.color
          )}>
            <StatusIcon className="w-3 h-3" />
            {config.label}
          </span>
          
          {patient.status === 'flagged' && (
            <motion.div
              animate={{ scale: [1, 1.1, 1] }}
              transition={{ duration: 2, repeat: Infinity }}
              className="w-1.5 h-1.5 rounded-full bg-rose-400"
            />
          )}
        </div>
        
        <div className="flex items-center gap-3 mt-1 text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <User className="w-3 h-3" />
            {patient.age}y • {patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1)}
          </span>
          <span className="flex items-center gap-1">
            <HeartPulse className="w-3 h-3" />
            {patient.mrn}
          </span>
        </div>
      </div>
      
      <AnimatePresence>
        {isCurrent && (
          <motion.div
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            className="absolute right-3 top-1/2 -translate-y-1/2"
          >
            <ChevronRight className="w-5 h-5 text-sky-400" />
          </motion.div>
        )}
      </AnimatePresence>
      
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={(e) => { e.stopPropagation(); onRemove(); }}
          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
          aria-label="Remove patient"
        >
          <Trash2 className="w-4 h-4" />
        </motion.button>
      </div>
    </motion.div>
  );
}

function StatusIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </svg>
  );
}

export function PatientQueue({
  patients,
  currentPatientId,
  onSelectPatient,
  onRemovePatient,
  onNewPatient,
  searchQuery,
  onSearchChange,
  filterStatus,
  onFilterChange,
}: PatientQueueProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  
  const filteredPatients = patients
    .filter(p => {
      if (filterStatus !== 'all' && p.status !== filterStatus) return false;
      if (!searchQuery) return true;
      const query = searchQuery.toLowerCase();
      return p.name.toLowerCase().includes(query) || 
             p.mrn.toLowerCase().includes(query);
    })
    .sort((a, b) => {
      const statusOrder = { drafting: 0, review: 1, flagged: 2, waiting: 3, signed: 4 };
      return (statusOrder[a.status as keyof typeof statusOrder] ?? 99) - 
             (statusOrder[b.status as keyof typeof statusOrder] ?? 99);
    });

  const statusCounts = patients.reduce((acc, p) => {
    acc[p.status] = (acc[p.status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className="flex flex-col h-full bg-slate-950/50 border-r border-slate-800">
      {/* Header */}
      <div className="p-4 border-b border-slate-800">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold text-lg flex items-center gap-2">
            <User className="w-5 h-5 text-sky-400" />
            Patient Queue
            <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-400 text-xs font-mono">
              {patients.length}
            </span>
          </h2>
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={onNewPatient}
            className="p-2 rounded-xl bg-sky-500/20 text-sky-400 hover:bg-sky-500/30 transition-colors"
            aria-label="Add new patient"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </motion.button>
        </div>
        
        {/* Search */}
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search patients..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-800/50 border border-slate-700 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          />
        </div>
        
        {/* Status Filters */}
        <div className="flex gap-1 overflow-x-auto pb-2 scrollbar-hide">
          {(['all', 'drafting', 'review', 'waiting', 'flagged'] as const).map(status => {
            const count = status === 'all' ? patients.length : (statusCounts[status] || 0);
            const isActive = filterStatus === status;
            return (
              <motion.button
                key={status}
                whileTap={{ scale: 0.95 }}
                onClick={() => onFilterChange(status)}
                className={cn(
                  'flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all',
                  isActive
                    ? 'bg-sky-500 text-white shadow-[0_0_20px_rgba(14,165,233,0.4)]'
                    : 'bg-slate-800/50 text-slate-400 hover:text-white hover:bg-slate-800'
                )}
              >
                {status === 'all' ? 'All' : status.charAt(0).toUpperCase() + status.slice(1)}
                <span className={cn('ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-mono', 
                  isActive ? 'bg-white/20' : 'bg-slate-700'
                )}>
                  {count}
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>
      
      {/* Patient List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 scrollbar-hide">
        <AnimatePresence mode="popLayout">
          {filteredPatients.length === 0 ? (
            <motion.div
              key="empty"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-col items-center justify-center h-64 text-slate-500"
            >
              <User className="w-16 h-16 mb-4 opacity-30" />
              <p className="text-sm">No patients found</p>
              <p className="text-xs text-slate-600 mt-1">Adjust filters or add a new patient</p>
            </motion.div>
          ) : (
            <motion.div
              key="list"
              initial="hidden"
              animate="visible"
              variants={{
                visible: { transition: { staggerChildren: 0.04 } }
              }}
              className="space-y-1"
            >
              {filteredPatients.map((patient, i) => (
                <PatientCard
                  key={patient.id}
                  patient={patient}
                  isCurrent={currentPatientId === patient.id}
                  onClick={() => onSelectPatient(patient)}
                  onRemove={() => onRemovePatient(patient.id)}
                  index={i}
                />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      
      {/* Footer Stats */}
      <div className="p-3 border-t border-slate-800 bg-slate-950/50">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="p-2 rounded-xl bg-sky-500/10">
            <div className="font-mono text-lg text-sky-400">{statusCounts.drafting || 0}</div>
            <div className="text-[10px] text-slate-500">Dictating</div>
          </div>
          <div className="p-2 rounded-xl bg-violet-500/10">
            <div className="font-mono text-lg text-violet-400">{statusCounts.review || 0}</div>
            <div className="text-[10px] text-slate-500">In Review</div>
          </div>
          <div className="p-2 rounded-xl bg-emerald-500/10">
            <div className="font-mono text-lg text-emerald-400">{statusCounts.signed || 0}</div>
            <div className="text-[10px] text-slate-500">Completed</div>
          </div>
        </div>
      </div>
    </div>
  );
}