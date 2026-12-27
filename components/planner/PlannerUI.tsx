'use client';

import { ReactNode, useEffect, useState } from 'react';
import { Check, LucideIcon, Plane } from 'lucide-react';

// Small building blocks shared by the planner steps.

export function SectionHeading({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return (
    <div className="flex items-start gap-3 mb-4">
      <span className="w-9 h-9 shrink-0 rounded-xl bg-teal-50 dark:bg-teal-400/10 text-teal-600 dark:text-teal-400 flex items-center justify-center">
        <Icon className="w-[18px] h-[18px]" />
      </span>
      <div className="min-h-9 flex flex-col justify-center">
        <h3 className="font-semibold text-slate-900 dark:text-white leading-snug">{title}</h3>
        {hint && <p className="text-sm text-slate-500 dark:text-night-muted">{hint}</p>}
      </div>
    </div>
  );
}

interface OptionCardProps {
  icon: LucideIcon;
  label: string;
  description: string;
  selected: boolean;
  onSelect: () => void;
}

export function OptionCard({ icon: Icon, label, description, selected, onSelect }: OptionCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`w-full flex items-center gap-3.5 p-4 rounded-2xl border text-left transition-colors ${selected
        ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-400/15 ring-1 ring-teal-500'
        : 'border-slate-200 dark:border-night-line bg-white dark:bg-night-inner hover:border-teal-300 dark:hover:border-teal-700'
        }`}
    >
      <Icon className={`w-5 h-5 shrink-0 ${selected ? 'text-teal-600 dark:text-teal-400' : 'text-slate-400'}`} />
      <span className="flex-1 min-w-0">
        <span className="block font-medium text-slate-900 dark:text-white">{label}</span>
        <span className="block text-sm text-slate-500 dark:text-night-muted">{description}</span>
      </span>
      <span className={`w-5 h-5 shrink-0 rounded-full border flex items-center justify-center ${selected ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 dark:border-night-edge'}`}>
        {selected && <Check className="w-3 h-3" strokeWidth={3} />}
      </span>
    </button>
  );
}

export function ToggleRow({ icon: Icon, label, description, checked, onChange }: { icon: LucideIcon; label: string; description: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-full flex items-center gap-3.5 p-4 rounded-2xl border border-slate-200 dark:border-night-line bg-white dark:bg-night-inner text-left"
    >
      <Icon className="w-5 h-5 shrink-0 text-teal-600 dark:text-teal-400" />
      <span className="flex-1 min-w-0">
        <span className="block font-medium text-slate-900 dark:text-white">{label}</span>
        <span className="block text-sm text-slate-500 dark:text-night-muted">{description}</span>
      </span>
      <span className={`w-11 h-6 shrink-0 rounded-full p-0.5 transition-colors ${checked ? 'bg-teal-600' : 'bg-slate-300 dark:bg-night-edge'}`}>
        <span className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium border transition-colors ${selected
        ? 'bg-teal-600 dark:bg-teal-700 border-teal-600 text-white'
        : 'bg-white dark:bg-night-inner border-slate-200 dark:border-night-line text-slate-700 dark:text-night-soft hover:border-teal-400'
        }`}
    >
      {selected && <Check className="w-3.5 h-3.5" />}
      {children}
    </button>
  );
}

const STEPS = ['Destinations', 'Details', 'Preferences', 'Itinerary'];

export function StepTracker({ step }: { step: number }) {
  return (
    <ol className="flex items-center max-w-2xl mx-auto mb-8" aria-label="Planning progress">
      {STEPS.map((label, i) => {
        const number = i + 1;
        const done = step > number;
        const current = step === number;
        return (
          <li key={label} aria-current={current ? 'step' : undefined} className={`flex items-center ${i > 0 ? 'flex-1' : ''}`}>
            {i > 0 && <span className={`flex-1 h-0.5 mx-2 sm:mx-3 rounded-full ${step >= number ? 'bg-teal-500' : 'bg-slate-200 dark:bg-night-line'}`} />}
            <span className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-sm font-semibold ${done || current
              ? 'bg-teal-600 dark:bg-teal-700 text-white'
              : 'bg-slate-200 dark:bg-night-line text-slate-500 dark:text-night-muted'
              } ${current ? 'ring-4 ring-teal-500/20' : ''}`}>
              {done ? <Check className="w-4 h-4" /> : number}
            </span>
            <span className={`ml-2 text-sm hidden sm:inline ${current ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-500 dark:text-night-muted'}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

const LOADING_MESSAGES = [
  'Checking the weather and local places',
  'Searching the web for things to do',
  'Planning each day',
  'Adding hotels, transport and budget',
  'Finding booking links',
];

export function LoadingPanel() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  // The server doesn't report progress, so the messages follow the usual order on a timer.
  const message = LOADING_MESSAGES[Math.min(Math.floor(seconds / 9), LOADING_MESSAGES.length - 1)];

  return (
    <div className="py-20 text-center" role="status">
      <div className="relative w-20 h-20 mx-auto mb-8">
        <span className="absolute inset-0 rounded-full border-4 border-teal-100 dark:border-night-line border-t-teal-600 dark:border-t-teal-400 animate-spin" />
        <Plane className="absolute inset-0 m-auto w-8 h-8 text-teal-600 dark:text-teal-400" />
      </div>
      <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Planning your trip</h2>
      <p className="text-slate-600 dark:text-night-soft">{message}…</p>
      <p className="mt-6 text-sm text-slate-500 dark:text-night-muted">
        {seconds}s · Usually takes 30–90 seconds. Longer trips take more time.
      </p>
    </div>
  );
}
