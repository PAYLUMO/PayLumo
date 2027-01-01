import { tranches, type SmicPeriod, type TrancheBornes } from '../data/params.js';
import { REFERENTIEL, coveredYears, currentReferential, resolveAt, resolvePeriod, type PasGridEntry, type Referentiel } from '../data/referentiel.js';
import type { AssietteKind, RateRef, RateSpec } from '../data/rates2026.js';
import { detectConvention, findConventionByLabel, isBatimentTP } from '../data/conventions.js';
import type { Payslip } from '../parsing/model.js';

export type ConventionSource = 'user' | 'detected' | 'none';

export interface BuildContextOptions {
  /**
   * Libellé de convention choisi explicitement par l'utilisateur dans la liste
   * déroulante (prioritaire sur la détection). Beaucoup de conventions n'ont pas
   * de code IDCC confirmé — le libellé exact sert donc d'identifiant.
   */
  userConvention?: string | null;
  /** tables de référence (par défaut celles de l'application) ; injectable pour les tests. */
  referentiel?: Referentiel;
}

const PUBLIC_SECTOR = /\b(cnracl|ircantec|rafp)\b|pension civile/i;
const PRIVATE_ONLY = /^(RETRAITE_COMPLEMENTAIRE_T[12]|CEG_T[12]|ASSURANCE_CHOMAGE|APEC)$/;

export const hasPublicLines = (p: Payslip) => p.contributions.some((c) => PUBLIC_SECTOR.test(c.label));
const hasPrivateLines = (p: Payslip) => p.contributions.some((c) => PRIVATE_ONLY.test(c.canonical ?? ''));

export interface AnalysisContext {
  payslip: Payslip;
  /** année du référentiel de taux (= `referenceYear`, conservé pour compat). */
  year: number;
  referenceYear: number;
  /** année lue sur le bulletin si elle est fiable, sinon null. */
  periodYear: number | null;
  /**
   * Agent public (CNRACL, pension civile, RAFP, Ircantec) : les règles du privé ne
   * s'appliquent pas. Seules la CSG et la CRDS sont comparées au barème.
   */
  publicSector: boolean;
  /** true si le référentiel s'applique à la période du bulletin (⇒ on compare les taux). */
  periodCovered: boolean;
  /**
   * covered : une table couvre le mois ; uncovered : aucune (autre année) ;
   * mixed : une valeur change au milieu du mois, on ne compare pas.
   */
  coverage: 'covered' | 'uncovered' | 'mixed';
  /** valeurs qui changent au milieu du mois, si coverage = mixed. */
  changedMidMonth: string[];
  /** taux de cotisations en vigueur à la période du bulletin. */
  rates: RateRef[];
  /** grille du prélèvement à la source de la période, si connue. */
  pasGrid: PasGridEntry | null;
  pmss: number;
  pass: number;
  smic: SmicPeriod;
  /** date représentative de la période (ISO), pour choisir le SMIC applicable. */
  periodISO: string;
  gross: number;
  grossConfident: boolean;
  tranches: TrancheBornes;
  /** brut annualisé (× 12) — proxy pour les seuils exprimés en multiples de SMIC. */
  annualGrossEstimate: number;
  effectif: 'lt50' | 'gte50' | 'inconnu';
  /** convention collective retenue : choisie par l'utilisateur, sinon détectée sur le bulletin. */
  conventionIdcc: number | null;
  conventionLabel: string | null;
  conventionSource: ConventionSource;
  /** convention relevant du bâtiment / BTP (abattement pour frais professionnels possible). */
  conventionIsBTP: boolean;
}

export function buildContext(
  payslip: Payslip,
  forcedYear?: number,
  opts: BuildContextOptions = {},
): AnalysisContext {
  const { month, year: py } = payslip.period.value;
  const periodConfident = payslip.period.confidence >= 0.6 && py > 2000 && py < 2100;
  const periodYear = periodConfident ? py : null;
  const table = opts.referentiel ?? REFERENTIEL;
  // période illisible : on suppose les valeurs en vigueur aujourd'hui
  const fallbackDate = forcedYear ? `${forcedYear}-01-01` : currentReferential().date;
  const periodISO = month && py ? `${py}-${String(month).padStart(2, '0')}-01` : fallbackDate;
  const resolution =
    periodYear != null && month >= 1 && month <= 12
      ? resolvePeriod(month, periodYear, table)
      : resolveAt(periodISO, table)
        ? ({ coverage: 'covered', at: resolveAt(periodISO, table)! } as const)
        : ({ coverage: 'uncovered' } as const);
  const periodCovered = resolution.coverage === 'covered';
  // valeurs de repli quand rien ne couvre la période (les contrôles sont coupés)
  const at =
    resolution.coverage === 'covered' ? resolution.at : (resolveAt(periodISO, table) ?? resolveAt(fallbackDate, table));
  if (!at) throw new Error('Référentiel vide : aucune table pour la période de référence.');
  // année affichée : celle du bulletin si on la couvre, sinon la dernière connue
  const referenceYear =
    forcedYear ??
    (resolution.coverage !== 'uncovered' ? Number(periodISO.slice(0, 4)) : coveredYears(table).at(-1)!);
  const gross = payslip.gross.value;
  // Les lignes du bulletin priment sur la réponse du client ; sa réponse « public »
  // ne compte seule que si aucune cotisation propre au privé n'apparaît.
  const publicSector =
    hasPublicLines(payslip) || (payslip.declared?.sector === 'public' && !hasPrivateLines(payslip));

  let conventionIdcc: number | null = null;
  let conventionLabel: string | null = null;
  let conventionSource: ConventionSource = 'none';
  // un agent public n'a pas de convention collective
  const chosen = opts.userConvention && !publicSector ? findConventionByLabel(opts.userConvention) : undefined;
  if (chosen) {
    conventionIdcc = chosen.idcc;
    conventionLabel = chosen.label;
    conventionSource = 'user';
  } else {
    const detected = publicSector ? null : detectConvention(payslip.employer.convention);
    if (detected) {
      conventionIdcc = detected.idcc;
      conventionLabel = detected.label;
      conventionSource = 'detected';
    }
  }

  return {
    payslip,
    year: referenceYear,
    referenceYear,
    periodYear: periodCovered ? null : periodYear,
    periodCovered,
    coverage: resolution.coverage,
    changedMidMonth: resolution.coverage === 'mixed' ? resolution.changed : [],
    publicSector,
    rates: publicSector ? at.rates.rates.filter((r) => r.category === 'CSG_CRDS') : at.rates.rates,
    pasGrid: at.pas,
    pmss: at.plafond.pmss,
    pass: at.plafond.pass,
    smic: at.smic,
    periodISO,
    gross,
    grossConfident: payslip.gross.confidence >= 0.6 && gross > 0,
    tranches: tranches(gross, at.plafond.pmss),
    annualGrossEstimate: gross * 12,
    effectif: payslip.employer.effectifTranche ?? 'inconnu',
    conventionIdcc,
    conventionLabel,
    conventionSource,
    conventionIsBTP: isBatimentTP(conventionLabel) || isBatimentTP(payslip.employer.convention),
  };
}

/** Fiche d'une cotisation dans les taux de la période du bulletin. */
export function rateOf(ctx: AnalysisContext, code: string | undefined): RateRef | undefined {
  return code ? ctx.rates.find((r) => r.code === code) : undefined;
}

/** Base d'assiette attendue (€/mois) pour un type d'assiette. `null` si non modélisable. */
export function expectedBase(kind: AssietteKind, ctx: AnalysisContext): number | null {
  const { tranches: tr, gross, pmss } = ctx;
  switch (kind) {
    case 'brut_total':
      return gross;
    case 'tranche_1':
      return tr.t1;
    case 'tranche_2':
      return tr.t2;
    case 'tranche_1_2':
      return tr.t1 + tr.t2;
    case 'tranche_B':
      return tr.tB;
    case 'tranche_AB':
      return Math.min(gross, 4 * pmss);
    case 'chomage':
      return Math.min(gross, 4 * pmss);
    case 'fnal':
      return ctx.effectif === 'lt50' ? tr.t1 : ctx.effectif === 'gte50' ? gross : null;
    case 'csg':
      return ctx.payslip.csgCrds?.base?.value ?? Math.round(gross * 0.9825 * 100) / 100;
    case 'none':
      return null;
  }
}

/** Taux attendu (en %) pour un côté donné, ou `null` si variable / non déterminable. */
export function resolveRate(spec: RateSpec | undefined, ctx: AnalysisContext): number | null {
  if (!spec) return null;
  switch (spec.kind) {
    case 'fixed':
      return spec.rate;
    case 'min':
      return spec.rate; // on compare « au moins »
    case 'variable':
      return null;
    case 'range':
      return spec.typical;
    case 'either':
      return spec.standard;
    case 'smic_threshold': {
      const annualSmic = ctx.smic.mensuel151_67 * 12;
      return ctx.annualGrossEstimate <= annualSmic * spec.smicMultiple ? spec.low : spec.high;
    }
    case 'effectif_threshold':
      if (ctx.effectif === 'lt50') return spec.lt50;
      if (ctx.effectif === 'gte50') return spec.gte50;
      return null; // effectif inconnu → on ne tranche pas
  }
}

/** true si la cotisation est attendue sur ce bulletin. */
export function isExpected(ref: RateRef, ctx: AnalysisContext): boolean {
  if (!ref.expected) return false;
  const { statut, regime } = ctx.payslip.employee;
  if (ref.expected.statut && ref.expected.statut !== statut) return false;
  if (ref.expected.regime && ref.expected.regime !== regime) return false;
  if (ref.expected.abovePmssOnly && ctx.gross <= ctx.pmss) return false;
  return true;
}
