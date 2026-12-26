/**
 * Calcul brut ↔ net à partir du référentiel de PayLumo, aux valeurs en vigueur à `date`.
 *
 * Ce qui est calculé : les cotisations salariales LÉGALES (retraite de base,
 * Agirc-Arrco, CEG/CET, APEC pour un cadre, CSG/CRDS) sur les bases et plafonds
 * de la période, puis le prélèvement à la source (taux par défaut de la grille officielle,
 * ou taux saisi par l'utilisateur).
 *
 * Ce qui ne l'est PAS : mutuelle et prévoyance (saisies à part), convention
 * collective, heures supplémentaires exonérées, régime Alsace-Moselle, avantages en
 * nature, ainsi que la réintégration de la part patronale de mutuelle dans le net
 * imposable. C'est donc une estimation, pas le net exact d'un bulletin.
 */

import { CSG_ABATTEMENT, tranches } from '../data/params.js';
import { currentReferential, type ResolvedReferentiel } from '../data/referentiel.js';
import type { AssietteKind, RateRef } from '../data/rates2026.js';
import { neutralPasRate } from '../data/pasGrid.js';
import { roundCents } from '../lib/money.js';

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export type Statut = 'cadre' | 'non-cadre';

export interface CalcInput {
  /** date du calcul (ISO) ; par défaut aujourd'hui. */
  date?: string;
  /** salaire brut mensuel (€). */
  grossMonthly: number;
  statut: Statut;
  /** retenues salariales mensuelles de mutuelle / prévoyance (€), à lire sur le bulletin. */
  otherDeductions?: number;
  /** taux de prélèvement à la source personnalisé (%) ; sinon taux par défaut de la grille. */
  pasRate?: number | null;
}

export interface CalcLine {
  code: string;
  label: string;
  base: number;
  rate: number;
  amount: number;
}

export interface CalcResult {
  gross: number;
  /** cotisations salariales légales, ligne par ligne. */
  lines: CalcLine[];
  /** total des cotisations salariales légales. */
  contributions: number;
  otherDeductions: number;
  netBeforeTax: number;
  /** net imposable = base du prélèvement à la source. */
  netTaxable: number;
  pasRate: number;
  /** true si le taux vient de la grille par défaut (taux « neutre »). */
  pasIsDefault: boolean;
  pas: number;
  netPaid: number;
}

interface Rule {
  code: string;
  label: string;
  assiette: AssietteKind;
  rate: number;
  abovePmssOnly: boolean;
  /** CSG non déductible / CRDS : réintégrées dans le net imposable. */
  reintegrated: boolean;
}

/** Taux par défaut de la grille en vigueur à la date du calcul. */
function neutralRate(netTaxable: number, at: ResolvedReferentiel): number {
  return at.pas ? neutralPasRate(netTaxable, at.pas.grid, at.pas.topRate) : neutralPasRate(netTaxable);
}

/** Taux de prélèvement saisi par l'utilisateur ; null : on prend la grille. */
function customRate(rate: number | null | undefined): number | null {
  return rate != null && Number.isFinite(rate) ? Math.max(0, rate) : null;
}

/** Ajoute le prélèvement à la source et le net payé à un calcul de cotisations. */
function withTax(
  partial: Omit<CalcResult, 'pasRate' | 'pasIsDefault' | 'pas' | 'netPaid'>,
  custom: number | null,
  at: ResolvedReferentiel,
): CalcResult {
  const pasRate = custom ?? neutralRate(partial.netTaxable, at);
  const pas = roundCents((Math.max(0, partial.netTaxable) * pasRate) / 100);
  return { ...partial, pasRate, pasIsDefault: custom == null, pas, netPaid: roundCents(partial.netBeforeTax - pas) };
}

/** Même calcul sans arrondi, pour le solveur net → brut. */
function paidNet(netBeforeTax: number, netTaxable: number, custom: number | null, at: ResolvedReferentiel): number {
  return netBeforeTax - (Math.max(0, netTaxable) * (custom ?? neutralRate(netTaxable, at))) / 100;
}

function buildRules(statut: Statut, rates: RateRef[]): Rule[] {
  return rates.filter((r) => {
    if (r.employee?.kind !== 'fixed' || r.employee.rate <= 0) return false;
    if (r.code === 'CSG_CRDS_NON_DEDUCTIBLE') return false; // doublon fusionné de CSG non déd. + CRDS
    if (r.expected?.statut && r.expected.statut !== statut) return false;
    if (r.expected?.regime && r.expected.regime !== 'general') return false; // Alsace-Moselle non modélisé
    return true;
  }).map((r) => ({
    code: r.code,
    label: r.label,
    assiette: r.assiette,
    rate: (r.employee as { rate: number }).rate,
    abovePmssOnly: !!r.expected?.abovePmssOnly,
    reintegrated: r.code === 'CSG_NON_DEDUCTIBLE' || r.code === 'CRDS',
  }));
}

/** Assiette CSG/CRDS : 98,25 % du brut dans la limite de 4 PASS, 100 % au-delà. */
function csgBase(gross: number, at: ResolvedReferentiel): number {
  const cap = (4 * at.plafond.pass) / 12;
  return Math.min(gross, cap) * (1 - CSG_ABATTEMENT) + Math.max(0, gross - cap);
}

function baseFor(kind: AssietteKind, gross: number, at: ResolvedReferentiel): number {
  const pmss = at.plafond.pmss;
  const t = tranches(gross, pmss);
  switch (kind) {
    case 'brut_total':
      return gross;
    case 'tranche_1':
      return t.t1;
    case 'tranche_2':
      return t.t2;
    case 'tranche_1_2':
      return t.t1 + t.t2;
    case 'tranche_B':
      return t.tB;
    case 'tranche_AB':
    case 'chomage':
      return Math.min(gross, 4 * pmss);
    case 'csg':
      return csgBase(gross, at);
    case 'fnal':
    case 'none':
      return 0;
  }
}

/** Applique les règles ; `lines` est alimenté seulement si fourni (le solveur n'en a pas besoin). */
function apply(gross: number, rules: Rule[], at: ResolvedReferentiel, lines?: CalcLine[]): { total: number; reintegrated: number } {
  let total = 0;
  let reintegrated = 0;
  for (const r of rules) {
    if (r.abovePmssOnly && gross <= at.plafond.pmss) continue;
    const base = baseFor(r.assiette, gross, at);
    if (base <= 0) continue;
    const amount = (base * r.rate) / 100;
    total += amount;
    if (r.reintegrated) reintegrated += amount;
    lines?.push({ code: r.code, label: r.label, base: roundCents(base), rate: r.rate, amount: roundCents(amount) });
  }
  return { total, reintegrated };
}

const EMPTY: CalcResult = {
  gross: 0,
  lines: [],
  contributions: 0,
  otherDeductions: 0,
  netBeforeTax: 0,
  netTaxable: 0,
  pasRate: 0,
  pasIsDefault: true,
  pas: 0,
  netPaid: 0,
};

/** Brut mensuel → net avant impôt, net imposable, prélèvement à la source et net à payer. */
export function grossToNet(input: CalcInput): CalcResult {
  const gross = Math.max(0, input.grossMonthly);
  if (gross === 0) return { ...EMPTY, lines: [] };

  const other = Math.max(0, input.otherDeductions ?? 0);
  const lines: CalcLine[] = [];
  const at = currentReferential(input.date);
  const { total, reintegrated } = apply(gross, buildRules(input.statut, at.rates.rates), at, lines);

  const netBeforeTax = roundCents(gross - total - other);
  const netTaxable = roundCents(netBeforeTax + reintegrated);

  return withTax(
    { gross, lines, contributions: roundCents(total), otherDeductions: other, netBeforeTax, netTaxable },
    customRate(input.pasRate),
    at,
  );
}

export type NetKind = 'beforeTax' | 'paid';

/** Plafond de recherche : 200 000 € de brut mensuel. */
const MAX_GROSS = 200_000;

/**
 * Plus petit brut dont `netAt(brut)` atteint `target` (recherche puis affinage au
 * centime). Le net après prélèvement à la source baisse ponctuellement quand le taux
 * passe à la tranche supérieure — plusieurs bruts peuvent alors donner un net proche,
 * on retient le plus bas. `null` si la cible est hors de portée.
 */
function searchGrossForNet(target: number, netAt: (gross: number) => number): number | null {
  if (!(target > 0)) return null;

  let hi = -1;
  for (let g = 1; g <= MAX_GROSS; g++) {
    if (netAt(g) >= target) {
      hi = g;
      break;
    }
  }
  if (hi < 0) return null;

  let lo = hi - 1;
  let up = hi;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + up) / 2;
    if (netAt(mid) >= target) up = mid;
    else lo = mid;
  }
  return roundCents(up);
}

/** Net → brut mensuel (calcul détaillé). */
export function grossFromNet(
  target: number,
  kind: NetKind,
  opts: Omit<CalcInput, 'grossMonthly'>,
): number | null {
  const at = currentReferential(opts.date);
  const rules = buildRules(opts.statut, at.rates.rates);
  const other = Math.max(0, opts.otherDeductions ?? 0);
  const custom = customRate(opts.pasRate);

  return searchGrossForNet(target, (g) => {
    const { total, reintegrated } = apply(g, rules, at);
    const nb = g - total - other;
    return kind === 'beforeTax' ? nb : paidNet(nb, nb + reintegrated, custom, at);
  });
}

// ── Taux de charges libre ────────────────────────────────────────────────────
// Remplace le détail du barème par un taux global choisi par l'utilisateur
// (par exemple le repère courant « ~22 % » plutôt que le calcul ligne à ligne).
// Seule la réintégration CSG non déductible (2,4 %) + CRDS (0,5 %) — des taux fixés
// par la loi, indépendants du débat cadre/non-cadre — reste calculée précisément,
// pour que le net imposable (et donc le prélèvement à la source) reste réaliste
// même à un taux de charges choisi librement, y compris extrême.

export interface FlatCalcInput {
  /** date du calcul (ISO) ; par défaut aujourd'hui. */
  date?: string;
  /** salaire brut mensuel (€). */
  grossMonthly: number;
  /** taux de charges salariales total, en % du brut. */
  chargeRatePct: number;
  /** retenues salariales mensuelles de mutuelle / prévoyance (€), à lire sur le bulletin. */
  otherDeductions?: number;
  /** taux de prélèvement à la source personnalisé (%) ; sinon taux par défaut de la grille. */
  pasRate?: number | null;
}

function fixedReintegrationRate(at: ResolvedReferentiel): number {
  const nonDed = at.rates.rates.find((r) => r.code === 'CSG_NON_DEDUCTIBLE')?.employee;
  const crds = at.rates.rates.find((r) => r.code === 'CRDS')?.employee;
  return (
    (nonDed?.kind === 'fixed' ? nonDed.rate : 2.4) + (crds?.kind === 'fixed' ? crds.rate : 0.5)
  );
}

/** Brut mensuel → net, à partir d'un taux de charges choisi librement plutôt que du
 *  détail du barème légal (voir `grossToNet`). */
export function grossToNetFlat(input: FlatCalcInput): CalcResult {
  const gross = Math.max(0, input.grossMonthly);
  if (gross === 0) return { ...EMPTY, lines: [] };

  const rate = clamp(input.chargeRatePct, 0, 100);
  const other = Math.max(0, input.otherDeductions ?? 0);
  const contributions = roundCents((gross * rate) / 100);
  const netBeforeTax = roundCents(gross - contributions - other);
  const at = currentReferential(input.date);
  const reintegration = roundCents((csgBase(gross, at) * fixedReintegrationRate(at)) / 100);
  const netTaxable = roundCents(netBeforeTax + reintegration);

  return withTax(
    { gross, lines: [], contributions, otherDeductions: other, netBeforeTax, netTaxable },
    customRate(input.pasRate),
    at,
  );
}

/** Net → brut mensuel, à taux de charges choisi librement. */
export function grossFromNetFlat(
  target: number,
  kind: NetKind,
  opts: Omit<FlatCalcInput, 'grossMonthly'>,
): number | null {
  const rate = clamp(opts.chargeRatePct, 0, 100);
  const other = Math.max(0, opts.otherDeductions ?? 0);
  const custom = customRate(opts.pasRate);
  const at = currentReferential(opts.date);

  return searchGrossForNet(target, (g) => {
    const nb = g - (g * rate) / 100 - other;
    if (kind === 'beforeTax') return nb;
    return paidNet(nb, nb + (csgBase(g, at) * fixedReintegrationRate(at)) / 100, custom, at);
  });
}
