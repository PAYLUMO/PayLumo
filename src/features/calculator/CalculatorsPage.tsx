import { useSearchParams } from 'react-router-dom';
import { cx } from '@/components/ui';
import { CalculatorPage } from './CalculatorPage';
import { Overtime, PartialMonth, Thirteenth } from './PayTools';
import { Settlement } from './Settlement';

const TOOLS = [
  { id: 'brut-net', label: 'Brut ↔ net', Component: CalculatorPage },
  { id: 'heures-sup', label: 'Heures sup', Component: Overtime },
  { id: 'mois-incomplet', label: 'Mois incomplet', Component: PartialMonth },
  { id: '13e-mois', label: '13e mois', Component: Thirteenth },
  { id: 'solde-tout-compte', label: 'Solde de tout compte', Component: Settlement },
] as const;

/** Un seul onglet « Calculateur » regroupant les outils ; `?outil=` permet d'y renvoyer. */
export function CalculatorsPage() {
  const [params, setParams] = useSearchParams();
  const current = TOOLS.find((t) => t.id === params.get('outil')) ?? TOOLS[0];
  const { Component } = current;
  return (
    <div className="space-y-5">
      <div role="group" aria-label="Choisir un calculateur" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={t.id === current.id}
            onClick={() => setParams({ outil: t.id }, { replace: true, preventScrollReset: true })}
            className={cx(
              'rounded-xl border px-3 py-2.5 text-sm font-semibold',
              t.id === current.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-[rgb(var(--border))] hover:surface-2',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <Component />
    </div>
  );
}
