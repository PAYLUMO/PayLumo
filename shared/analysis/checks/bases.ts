/**
 * Bases de cotisation différentes du brut mais légitimes, apprises sur de vrais
 * bulletins du BTP qui déclenchaient de fausses alertes.
 */

import { approxEqual } from '../../lib/money.js';
import type { ContributionLine } from '../../parsing/model.js';
import type { AnalysisContext } from '../context.js';

const same = (a: number, b: number) => approxEqual(a, b, 1);

/** Cotisations plafonnées à une tranche 1. */
export const CAPPED_CANONICALS: ReadonlySet<string> = new Set([
  'VIEILLESSE_PLAFONNEE',
  'RETRAITE_COMPLEMENTAIRE_T1',
  'CEG_T1',
]);

const readable = (l: ContributionLine) => l.base != null && l.base.confidence >= 0.6;

/**
 * Déduction forfaitaire spécifique du bâtiment : les bases valent toutes le brut
 * diminué d'un même pourcentage entier. Le taux baisse d'année en année : on le
 * lit sur le bulletin au lieu de le fixer ici.
 */
export function flatRateDeduction(ctx: AnalysisContext): { base: number; percent: number } | null {
  if (!ctx.conventionIsBTP || !ctx.grossConfident) return null;
  const codes = new Set([
    'MALADIE',
    'ACCIDENT_TRAVAIL',
    'VIEILLESSE_PLAFONNEE',
    'VIEILLESSE_DEPLAFONNEE',
    'ASSURANCE_CHOMAGE',
    'RETRAITE_COMPLEMENTAIRE_T1',
    'CEG_T1',
  ]);
  const bases = ctx.payslip.contributions
    .filter((l) => l.canonical && codes.has(l.canonical) && readable(l))
    .map((l) => l.base!.value);
  for (const base of bases) {
    if (base >= ctx.gross || bases.filter((b) => same(b, base)).length < 3) continue;
    const percent = Math.round((1 - base / ctx.gross) * 100);
    if (percent >= 1 && percent <= 10 && approxEqual(base, ctx.gross * (1 - percent / 100), 0.05)) {
      return { base, percent };
    }
  }
  return null;
}

/**
 * Cotisation répartie sur plusieurs lignes (tranches, rappel d'un mois antérieur) :
 * la base attendue se retrouve sur l'une d'elles ou sur leur somme.
 */
export function splitLinesMatch(ctx: AnalysisContext, canonical: string, expected: number): boolean {
  const bases = ctx.payslip.contributions
    .filter((l) => l.canonical === canonical && readable(l))
    .map((l) => l.base!.value);
  if (bases.length < 2 || bases.length > 8) return false;
  const tol = Math.max(1, Math.abs(expected) * 0.02);
  for (let mask = 1; mask < 1 << bases.length; mask++) {
    const sum = bases.reduce((s, b, i) => (mask & (1 << i) ? s + b : s), 0);
    if (approxEqual(sum, expected, tol)) return true;
  }
  return false;
}

/**
 * Plafond calculé sur l'année : la tranche 1 reste pleine et la tranche 2 est
 * NÉGATIVE ; les deux retombent sur le brut du mois.
 */
export function negativeTrancheCatchUp(ctx: AnalysisContext): boolean {
  const lines = ctx.payslip.contributions.filter(readable);
  const first = (codes: string[]) => lines.find((l) => codes.includes(l.canonical ?? ''))?.base!.value;
  const t1 = first(['RETRAITE_COMPLEMENTAIRE_T1', 'CEG_T1']);
  const t2 = first(['RETRAITE_COMPLEMENTAIRE_T2', 'CEG_T2']);
  return t1 != null && t2 != null && t2 < 0 && same(t1, ctx.pmss) && same(t1 + t2, ctx.gross);
}

/**
 * Plafond des mois précédents non utilisé et repris ce mois-ci : la base
 * « plafonnée » dépasse le plafond mensuel, égale la base déplafonnée, reste sous
 * le plafond cumulé depuis janvier, et aucune tranche 2 n'est calculée.
 */
export function annualCeilingCatchUp(ctx: AnalysisContext): number | null {
  const month = ctx.payslip.period.value.month;
  if (month <= 1) return null;
  const lines = ctx.payslip.contributions.filter(readable);
  if (lines.some((l) => l.canonical === 'RETRAITE_COMPLEMENTAIRE_T2' || l.canonical === 'CEG_T2')) return null;
  const uncapped = lines.find((l) => l.canonical === 'VIEILLESSE_DEPLAFONNEE')?.base!.value;
  if (uncapped == null || uncapped <= ctx.pmss + 1 || uncapped > ctx.pmss * month) return null;
  const capped = lines.filter((l) => CAPPED_CANONICALS.has(l.canonical ?? ''));
  return capped.length > 0 && capped.every((l) => same(l.base!.value, uncapped)) ? uncapped : null;
}
