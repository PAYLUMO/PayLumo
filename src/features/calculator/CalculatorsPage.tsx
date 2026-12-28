import { useSearchParams } from 'react-router-dom';
import { Calculator, CalendarDays, Clock, FileCheck, Gift } from 'lucide-react';
import { AnalysisPromo } from '@/components/AnalysisPromo';
import { cx } from '@/components/ui';
import { CalculatorPage } from './CalculatorPage';
import { Overtime, PartialMonth, Thirteenth } from './PayTools';
import { Settlement } from './Settlement';

const TOOLS = [
  { id: 'brut-net', label: 'Brut ↔ net', icon: Calculator, Component: CalculatorPage },
  { id: 'heures-sup', label: 'Heures sup', icon: Clock, Component: Overtime },
  { id: 'mois-incomplet', label: 'Mois incomplet', icon: CalendarDays, Component: PartialMonth },
  { id: '13e-mois', label: '13e mois', icon: Gift, Component: Thirteenth },
  { id: 'solde-tout-compte', label: 'Solde de tout compte', icon: FileCheck, Component: Settlement },
] as const;

/** Un seul onglet « Calculateur » regroupant les outils ; `?outil=` permet d'y renvoyer. */
export function CalculatorsPage() {
  const [params, setParams] = useSearchParams();
  const current = TOOLS.find((t) => t.id === params.get('outil')) ?? TOOLS[0];
  const { Component } = current;
  return (
    <div className="space-y-5">
      <div role="group" aria-label="Choisir un calculateur" className="grid grid-cols-5 gap-1 rounded-2xl surface-2 p-1">
        {TOOLS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === current.id}
            onClick={() => setParams({ outil: id }, { replace: true, preventScrollReset: true })}
            className={cx(
              'flex flex-col items-center gap-1 rounded-xl px-0.5 py-2 text-[11px] font-semibold leading-tight sm:text-xs',
              id === current.id ? 'bg-brand-600 text-white shadow-sm' : 'text-muted hover:bg-[rgb(var(--surface))]',
            )}
          >
            <Icon size={20} className="shrink-0" />
            {label}
          </button>
        ))}
      </div>
      <Component />
      <AnalysisPromo />
    </div>
  );
}
