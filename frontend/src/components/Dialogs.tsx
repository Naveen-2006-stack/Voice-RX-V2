'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { useStore } from '@/lib/store';
import type { Gender } from '@/lib/types';
import { Kbd, Modal } from './ui';

export function AddPatientDialog() {
  const open = useStore((s) => s.addPatientOpen);
  const set = useStore((s) => s.set);
  const addPatient = useStore((s) => s.addPatient);
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState<Gender>('unknown');
  const [allergies, setAllergies] = useState('');

  const close = (v: boolean) => {
    set({ addPatientOpen: v });
    if (!v) { setName(''); setAge(''); setGender('unknown'); setAllergies(''); }
  };
  const ageNum = age.trim() === '' ? null : Number(age);
  const ageInvalid = ageNum !== null && (!Number.isInteger(ageNum) || ageNum < 0 || ageNum > 120);

  return (
    <Modal open={open} onOpenChange={close} title="Add patient" description="Allergies are checked against every medication you prescribe.">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || ageInvalid) return;
          const p = addPatient({
            name: name.trim(), age: ageNum, gender,
            allergies: allergies.split(/[,;\n]/).map((a) => a.trim()).filter(Boolean),
          });
          toast.success(`${p.name} added`);
          close(false);
        }}
      >
        <div>
          <label htmlFor="np-name" className="label">Full name</label>
          <input id="np-name" className="field" value={name} onChange={(e) => setName(e.target.value)} required autoFocus autoComplete="off" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="np-age" className="label">Age</label>
            <input id="np-age" className="field tabular-nums" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value)} aria-invalid={ageInvalid} />
            {ageInvalid && <p className="mt-1 text-xs text-danger">Enter a whole number from 0 to 120.</p>}
          </div>
          <div>
            <label htmlFor="np-sex" className="label">Sex</label>
            <select id="np-sex" className="field" value={gender} onChange={(e) => setGender(e.target.value as Gender)}>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="other">Other</option>
              <option value="unknown">Not specified</option>
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="np-allergies" className="label">Allergies (comma separated)</label>
          <input id="np-allergies" className="field" value={allergies} onChange={(e) => setAllergies(e.target.value)} placeholder="Penicillin, Sulfa, NSAIDs" />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn" onClick={() => close(false)}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!name.trim() || ageInvalid}>Add patient</button>
        </div>
      </form>
    </Modal>
  );
}

const SHORTCUTS: [string[], string][] = [
  [['R'], 'Start or stop recording'],
  [['Esc'], 'Cancel recording / close dialog'],
  [['Ctrl', '↵'], 'Sign the current prescription (or process typed text)'],
  [['Ctrl', 'K'], 'Search patients'],
  [['?'], 'Show this help'],
];

export function ShortcutsDialog() {
  const open = useStore((s) => s.shortcutsOpen);
  const set = useStore((s) => s.set);
  return (
    <Modal open={open} onOpenChange={(v) => set({ shortcutsOpen: v })} title="Keyboard shortcuts" description="On macOS use ⌘ in place of Ctrl. Letter shortcuts are ignored while typing in a field.">
      <ul className="divide-y divide-border">
        {SHORTCUTS.map(([keys, label]) => (
          <li key={label} className="flex items-center justify-between gap-4 py-2.5 text-sm">
            <span>{label}</span>
            <span className="flex shrink-0 gap-1">{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
