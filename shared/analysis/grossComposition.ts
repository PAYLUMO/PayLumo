/**
 * Composition du salaire brut : quelles lignes de rémunération comptent dans le
 * total comparé au brut affiché, et lesquelles non. Source UNIQUE de ce calcul :
 * le moteur d'analyse (`checks/coherence.ts`) et l'écran « Composition du salaire
 * brut » s'en servent tous les deux — deux sommes recalculées séparément finissent
 * toujours par diverger.
 *
 * Trois façons d'écarter une ligne du total (elle reste affichée, annotée) :
 * 1. le bulletin la marque « non soumis » (vraie rémunération, hors assiette du brut) ;
 * 2. la réconciliation arithmétique : la somme dépasse le brut d'un montant égal,
 *    au centime, à une ou deux lignes dont le libellé évoque un repère (jours,
 *    forfait, nombre…) — typiquement le nombre de jours d'un forfait jours lu
 *    comme des euros, quel que soit son libellé exact.
 * Sans indice sur le libellé, une ligne exactement égale à l'écart n'est PAS écartée
 * (ce pourrait être une vraie omission de l'employeur) : on la signale seulement.
 */

import { approxEqual, roundCents } from '../lib/money.js';
import { isNonSoumisLabel, looksNonMonetary } from '../parsing/summaryLabels.js';
import type { GrossItem, Payslip } from '../parsing/model.js';

const MIN_CONFIDENCE = 0.5;
/** Écart toléré pour qu'un montant « corresponde exactement » à l'écart (en euros). */
const EXACT_EUR = 0.02;
/** On ne cherche de combinaison que sur un nombre raisonnable de lignes. */
const MAX_SEARCH_LINES = 20;

export type ExclusionReason = 'non_soumis' | 'ecart_exact';

export interface CompositionLine {
  item: GrossItem;
  /** entre dans le total comparé au brut. */
  counted: boolean;
  reason?: ExclusionReason;
}

export interface GrossComposition {
  lines: CompositionLine[];
  /** somme des lignes comptées (euros). */
  sum: number;
  gross: number;
  /** somme − brut. */
  gap: number;
  tolerance: number;
  /** la somme correspond au brut, à la tolérance près. */
  coherent: boolean;
  /**
   * Ligne(s) dont le montant égale exactement l'écart, mais sans indice qu'il
   * s'agisse d'un repère : signalées, jamais écartées d'office.
   */
  hint: { items: GrossItem[]; amount: number } | null;
}

const cents = (v: number): number => Math.round(v * 100);

/** Combinaisons de `size` indices parmi `n`. */
function* combinations(n: number, size: number): Generator<number[]> {
  const idx: number[] = [];
  function* rec(start: number): Generator<number[]> {
    if (idx.length === size) {
      yield [...idx];
      return;
    }
    for (let i = start; i < n; i++) {
      idx.push(i);
      yield* rec(i + 1);
      idx.pop();
    }
  }
  yield* rec(0);
}

/** Plus petites combinaisons de lignes dont la somme égale `target` (au centime). */
function findExplainingSubsets(lines: CompositionLine[], target: number): number[][] {
  const counted = lines.map((l, i) => ({ l, i })).filter((x) => x.l.counted);
  if (counted.length === 0 || counted.length > MAX_SEARCH_LINES) return [];
  const targetCents = cents(target);
  const tolCents = Math.round(EXACT_EUR * 100);

  for (let size = 1; size <= Math.min(3, counted.length); size++) {
    const found: number[][] = [];
    for (const combo of combinations(counted.length, size)) {
      const total = combo.reduce((s, k) => s + cents(counted[k].l.item.amount.value), 0);
      if (Math.abs(total - targetCents) <= tolCents) found.push(combo.map((k) => counted[k].i));
    }
    if (found.length > 0) return found; // on s'arrête à la plus petite taille qui explique l'écart
  }
  return [];
}

export function composeGross(payslip: Payslip): GrossComposition {
  const gross = payslip.gross.value;
  const lines: CompositionLine[] = payslip.grossItems.map((item) => {
    const nonSoumis = isNonSoumisLabel(item.label);
    return {
      item,
      counted: item.amount.confidence >= MIN_CONFIDENCE && !nonSoumis,
      reason: nonSoumis ? 'non_soumis' : undefined,
    };
  });

  const total = () => roundCents(lines.filter((l) => l.counted).reduce((s, l) => s + l.item.amount.value, 0));
  const tolerance = Math.max(0.05, Math.abs(gross) * 0.005);
  let sum = total();
  let hint: GrossComposition['hint'] = null;

  // Réconciliation : seulement quand le brut est fiable et que les lignes le dépassent.
  if (payslip.gross.confidence >= 0.6 && gross > 0 && !approxEqual(sum, gross, tolerance) && sum > gross) {
    const gap = roundCents(sum - gross);
    const subsets = findExplainingSubsets(lines, gap);
    const withSignal = subsets.filter((s) => s.every((i) => looksNonMonetary(lines[i].item.label)));
    if (withSignal.length === 1) {
      for (const i of withSignal[0]) {
        lines[i].counted = false;
        lines[i].reason = 'ecart_exact';
      }
      sum = total();
    } else if (subsets.length === 1) {
      hint = { items: subsets[0].map((i) => lines[i].item), amount: gap };
    }
  }

  return {
    lines,
    sum,
    gross,
    gap: roundCents(sum - gross),
    tolerance,
    coherent: approxEqual(sum, gross, tolerance),
    hint,
  };
}
