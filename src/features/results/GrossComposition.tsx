import { formatEuro, formatSignedEuro } from '@shared/lib/money';
import { composeGross, type CompositionLine } from '@shared/analysis/grossComposition';
import { Card, SectionTitle } from '@/components/ui';
import type { GrossItem, Payslip } from '@shared/parsing/model';
import { Row } from './shared';

const KIND_LABEL: Record<GrossItem['kind'], string> = {
  base: 'Salaire de base',
  prime: 'Prime',
  heures_supp: 'Heures supplémentaires',
  heures_comp: 'Heures complémentaires',
  avantage: 'Avantage en nature',
  indemnite: 'Indemnité',
  absence: 'Absence / retenue',
  autre: 'Autre élément',
};

const EXCLUSION_NOTE = {
  non_soumis: 'non soumis, hors total',
  ecart_exact: 'repère et non montant, hors total',
} as const;

function lineNote(l: CompositionLine, base?: string): string | undefined {
  const parts = [base, l.reason ? EXCLUSION_NOTE[l.reason] : undefined].filter(Boolean);
  return parts.length ? parts.join(' · ') : undefined;
}

export function GrossComposition({ payslip }: { payslip: Payslip }) {
  if (payslip.grossItems.length === 0) {
    return null;
  }

  // Même calcul que le moteur d'analyse : les lignes « non soumis » et les repères
  // qui ne sont pas des euros restent affichés mais ne comptent pas dans le total.
  const comp = composeGross(payslip);
  const positives = comp.lines.filter((l) => l.item.amount.value >= 0);
  const negatives = comp.lines.filter((l) => l.item.amount.value < 0);
  const hasExcluded = comp.lines.some((l) => l.reason);
  const hasExactExclusion = comp.lines.some((l) => l.reason === 'ecart_exact');

  return (
    <Card>
      <SectionTitle hint={`brut ${formatEuro(payslip.gross.value)}`}>
        Composition du salaire brut
      </SectionTitle>

      <div className="divide-y divide-[rgb(var(--border))]">
        {positives.map((l, idx) => {
          const i = l.item;
          const base = i.base ? `base ${formatEuro(i.base.value)}${i.rate ? ` · ${i.rate.value}` : ''}` : undefined;
          return (
            <Row
              key={`p${idx}`}
              label={i.label || KIND_LABEL[i.kind]}
              sub={lineNote(l, base)}
              value={formatEuro(i.amount.value)}
              tone="add"
            />
          );
        })}
        {negatives.map((l, idx) => (
          <Row
            key={`n${idx}`}
            label={l.item.label || KIND_LABEL[l.item.kind]}
            sub={lineNote(l)}
            value={formatSignedEuro(l.item.amount.value)}
            tone="sub"
          />
        ))}
        <Row label="Total retenu pour le brut" value={formatEuro(comp.sum)} tone="total" />
      </div>

      {hasExcluded && (
        <p className="mt-2 text-xs text-muted">
          {hasExactExclusion
            ? 'Les lignes « non soumis » sont de vraies rémunérations hors assiette du brut ; une ligne « repère » (nombre de jours, forfait…) n’est pas une somme d’argent. Ni les unes ni les autres ne sont comptées dans le total.'
            : 'Les lignes « non soumis » sont de vraies lignes de rémunération, mais ne font pas partie du salaire brut soumis à cotisations : elles ne sont pas comptées dans le total.'}
        </p>
      )}

      {!comp.coherent && (
        <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
          Différence de {formatEuro(Math.abs(comp.gap))} avec le brut affiché (
          {formatEuro(payslip.gross.value)}) — détaillée plus haut. Une ligne a pu être mal lue :
          comparez avec votre bulletin.
        </p>
      )}
    </Card>
  );
}
