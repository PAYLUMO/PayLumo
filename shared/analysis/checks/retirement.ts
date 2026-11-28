/**
 * Particularités de la retraite complémentaire, apprises sur de vrais bulletins
 * qui déclenchaient de fausses alertes.
 *
 * 1. Taux : certaines entreprises ou branches appliquent légalement un taux
 *    supérieur au taux standard Agirc-Arrco (obligation ancienne maintenue), et
 *    la répartition employeur / salarié peut différer (réglementation
 *    Agirc-Arrco, « taux de cotisations » et « répartition des cotisations »).
 * 2. Assiette : la base peut dépasser le brut du mois — typiquement dans le BTP,
 *    où l'employeur cotise aussi sur les congés payés versés par la caisse.
 */

import { approxEqual } from '../../lib/money.js';
import type { CanonicalCode } from '../../data/taxonomy.js';
import type { ContributionLine } from '../../parsing/model.js';
import type { AnalysisContext } from '../context.js';

export const COMPLEMENTARY_CODES: ReadonlySet<string> = new Set<CanonicalCode>([
  'RETRAITE_COMPLEMENTAIRE_T1',
  'RETRAITE_COMPLEMENTAIRE_T2',
]);

/** Taux patronal lu, ou à défaut déduit du montant et de la base. */
export function effectiveEmployerRate(line: ContributionLine, base: number | null): number | null {
  const rate = line.employer?.rate;
  if (rate && rate.confidence >= 0.55) return rate.value;
  const amount = line.employer?.amount;
  if (!amount || amount.confidence < 0.55 || base == null || base === 0) return null;
  return (Math.abs(amount.value) / Math.abs(base)) * 100;
}

/** Lignes assises sur la « base retraite » (tranche 1, tranche 2 ou les deux). */
export const RETIREMENT_BASE_CODES: ReadonlySet<string> = new Set<CanonicalCode>([
  'RETRAITE_COMPLEMENTAIRE_T1',
  'RETRAITE_COMPLEMENTAIRE_T2',
  'CEG_T1',
  'CEG_T2',
  'CET',
  'APEC',
]);

export interface SharedRetirementBase {
  /** base totale commune (tranche 1 + tranche 2). */
  total: number;
  /** identifie les lignes dont la base s'explique par cette base commune. */
  explains: (line: ContributionLine) => boolean;
}

const same = (a: number, b: number) => approxEqual(a, b, 1);

/**
 * Détecte une base de retraite différente du brut mais COHÉRENTE d'une ligne à
 * l'autre : au moins deux lignes de tranche 1 sur la même base, une tranche 2 qui
 * suppose une tranche 1 au plafond, et une APEC égale à la somme des deux. Une
 * base isolée ou incohérente n'est pas « expliquée » et reste signalée.
 */
export function sharedRetirementBase(ctx: AnalysisContext): SharedRetirementBase | null {
  const family = ctx.payslip.contributions.filter(
    (l) => l.canonical && RETIREMENT_BASE_CODES.has(l.canonical) && l.base && l.base.confidence >= 0.6,
  );
  const bases = (codes: string[]) =>
    family.filter((l) => codes.includes(l.canonical!)).map((l) => l.base!.value);

  const t2Bases = bases(['RETRAITE_COMPLEMENTAIRE_T2', 'CEG_T2']);
  const t2 = t2Bases.length > 0 ? t2Bases[0] : 0;
  if (t2Bases.some((b) => !same(b, t2))) return null;

  const t1Bases = bases(['RETRAITE_COMPLEMENTAIRE_T1', 'CEG_T1']);
  if (t1Bases.length < 2) return null;
  const t1 = t1Bases[0];
  if (t1Bases.some((b) => !same(b, t1))) return null;
  // une tranche 2 n'existe que si la tranche 1 est pleine
  if (t2 > 0 && !same(t1, ctx.pmss)) return null;

  const total = t1 + t2;
  // seulement si cette base dépasse le brut du mois : sinon rien à expliquer
  if (total <= ctx.gross + Math.max(1, ctx.gross * 0.02)) return null;

  const apec = bases(['APEC']);
  if (apec.some((b) => !same(b, total))) return null;

  return {
    total,
    explains: (line) => {
      if (!line.canonical || !RETIREMENT_BASE_CODES.has(line.canonical) || !line.base) return false;
      const b = line.base.value;
      return same(b, t1) || (t2 > 0 && same(b, t2)) || same(b, total);
    },
  };
}
