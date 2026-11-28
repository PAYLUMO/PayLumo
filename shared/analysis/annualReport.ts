/**
 * Synthèse d'un « pack annuel » : jusqu'à 12 bulletins déjà analysés un par un.
 * Calcul 100 % déterministe (aucun appel IA) : ce qui revient d'un mois à
 * l'autre, l'évolution du salaire, et le cumul des écarts CHIFFRÉS.
 *
 * Prudence voulue : ce cumul n'est pas un « montant dû ». Chaque écart vient
 * d'une lecture par IA qui peut se tromper et d'un barème légal que la
 * convention ou l'accord peuvent compléter. On additionne seulement les écarts
 * sur les cotisations salariales et le SMIC ; les écarts de cohérence (brut,
 * net, prélèvement à la source) ont trop de causes normales pour être cumulés.
 */

import { roundCents } from '../lib/money.js';
import type { DocObservation, DocSource } from '../extraction.js';
import type { Finding, FindingCode, Severity } from './findings.js';
import type { StoredAnalysis } from './types.js';

export const MAX_PACK_BULLETINS = 12;

/** Seuls ces constats entrent dans le cumul en euros. */
const COUNTABLE: ReadonlySet<FindingCode> = new Set(['TAUX_INCORRECT', 'CALCUL_INCOHERENT', 'SMIC_NON_RESPECTE']);

const SEVERITY_RANK: Record<Severity, number> = { erreur: 0, avertissement: 1, info: 2 };

export interface PackMonth {
  id: string;
  label: string;
  month: number;
  year: number;
  gross: number | null;
  netPaid: number | null;
  netTaxable: number | null;
  pas: number | null;
  /** nombre de points relevés (hors simples remarques). */
  points: number;
  /** faux : bulletin d'une autre année que le barème, taux non comparés. */
  ratesCompared: boolean;
}

export type ExclusionCause = 'illisible' | 'periode_inconnue' | 'doublon';

export interface PackOccurrence {
  id: string;
  month: number;
  year: number;
  impactEuro: number | null;
}

export interface PackPoint {
  key: string;
  title: string;
  severity: Severity;
  occurrences: PackOccurrence[];
  /** somme des écarts chiffrés (> 0 : en votre faveur) ; null si rien de cumulable. */
  totalImpactEuro: number | null;
}

export interface PackDocumentPoint {
  topic: string;
  source: DocSource;
  /** observation la plus récente (celle qu'on affiche, avec sa citation). */
  latest: DocObservation;
  hasEcart: boolean;
  months: { id: string; month: number; year: number }[];
}

export interface PackTotal {
  sum: number;
  /** nombre de mois où le montant a pu être lu. */
  months: number;
}

export interface AnnualReport {
  months: PackMonth[];
  excluded: { id: string; label: string; cause: ExclusionCause }[];
  years: number[];
  missingMonths: { month: number; year: number }[];
  employers: string[];
  totals: { gross: PackTotal; netPaid: PackTotal; netTaxable: PackTotal; pas: PackTotal };
  /** points présents sur au moins 2 mois. */
  recurring: PackPoint[];
  /** points vus sur un seul mois. */
  isolated: PackPoint[];
  cumulative: { inFavour: number; against: number };
  /** constats tirés de la convention / de l'accord, regroupés par sujet. */
  documentPoints: PackDocumentPoint[];
  /** mois où la comparaison avec les documents n'a pas abouti. */
  documentReviewFailed: number;
}

const readable = (v: { value: number; confidence: number } | undefined): number | null =>
  v && v.confidence >= 0.6 && Number.isFinite(v.value) ? v.value : null;

const positive = (v: number | null): number | null => (v != null && v > 0 ? v : null);

const serial = (m: { month: number; year: number }) => m.year * 12 + (m.month - 1);

function total(values: (number | null)[]): PackTotal {
  const read = values.filter((v): v is number => v != null);
  return { sum: roundCents(read.reduce((s, v) => s + v, 0)), months: read.length };
}

/**
 * Impact cumulable d'un mois pour chaque constat. Les deux constats SMIC (horaire
 * et mensuel) décrivent le même manque : on n'en compte qu'un, le plus élevé.
 */
function countableImpacts(findings: Finding[]): Map<string, number> {
  const out = new Map<string, number>();
  let smic: { id: string; value: number } | null = null;
  for (const f of findings) {
    if (!COUNTABLE.has(f.code) || f.impactEuro == null) continue;
    if (f.code === 'SMIC_NON_RESPECTE') {
      if (!smic || f.impactEuro > smic.value) smic = { id: f.id, value: f.impactEuro };
    } else {
      out.set(f.id, f.impactEuro);
    }
  }
  if (smic) out.set(smic.id, smic.value);
  return out;
}

const topicKey = (topic: string) =>
  topic
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, '');

export function buildAnnualReport(analyses: StoredAnalysis[]): AnnualReport {
  const excluded: AnnualReport['excluded'] = [];

  // Un seul bulletin par mois : en cas de doublon, l'analyse la plus récente.
  const byPeriod = new Map<number, StoredAnalysis>();
  for (const a of [...analyses].sort((x, y) => x.createdAt - y.createdAt)) {
    const period = a.payslip.period;
    if (!a.result.summary.canAnalyze) {
      excluded.push({ id: a.id, label: a.label, cause: 'illisible' });
      continue;
    }
    if (period.confidence < 0.6 || period.value.month < 1) {
      excluded.push({ id: a.id, label: a.label, cause: 'periode_inconnue' });
      continue;
    }
    const key = serial(period.value);
    const previous = byPeriod.get(key);
    if (previous) excluded.push({ id: previous.id, label: previous.label, cause: 'doublon' });
    byPeriod.set(key, a);
  }

  const kept = [...byPeriod.entries()].sort(([a], [b]) => a - b).map(([, a]) => a);

  const months: PackMonth[] = kept.map((a) => {
    const p = a.payslip;
    return {
      id: a.id,
      label: a.label,
      month: p.period.value.month,
      year: p.period.value.year,
      gross: positive(readable(p.gross)),
      netPaid: positive(readable(p.netAPayer)),
      netTaxable: positive(readable(p.netImposable)),
      pas: readable(p.pas?.amount),
      points: a.result.findings.filter((f) => f.severity !== 'info').length,
      ratesCompared: a.result.summary.periodCovered,
    };
  });

  const missingMonths: AnnualReport['missingMonths'] = [];
  for (let i = 1; i < months.length; i++) {
    for (let s = serial(months[i - 1]) + 1; s < serial(months[i]); s++) {
      missingMonths.push({ year: Math.floor(s / 12), month: (s % 12) + 1 });
    }
  }

  const employers = new Map<string, string>();
  for (const a of kept) {
    const name = a.payslip.employer.name?.trim();
    if (name) employers.set(name.toLowerCase(), name);
  }

  const points = new Map<string, PackPoint>();
  let inFavour = 0;
  let against = 0;
  for (const a of kept) {
    const { month, year } = a.payslip.period.value;
    const impacts = countableImpacts(a.result.findings);
    for (const v of impacts.values()) {
      if (v > 0) inFavour += v;
      else against += -v;
    }
    for (const f of a.result.findings) {
      if (f.severity === 'info') continue;
      const point = points.get(f.id) ?? {
        key: f.id,
        title: f.title,
        severity: f.severity,
        occurrences: [],
        totalImpactEuro: null,
      };
      point.title = f.title;
      if (SEVERITY_RANK[f.severity] < SEVERITY_RANK[point.severity]) point.severity = f.severity;
      const impact = impacts.get(f.id) ?? null;
      point.occurrences.push({ id: a.id, month, year, impactEuro: impact });
      if (impact != null) point.totalImpactEuro = roundCents((point.totalImpactEuro ?? 0) + impact);
      points.set(f.id, point);
    }
  }

  const ordered = [...points.values()].sort(
    (a, b) =>
      b.occurrences.length - a.occurrences.length ||
      Math.abs(b.totalImpactEuro ?? 0) - Math.abs(a.totalImpactEuro ?? 0) ||
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity],
  );

  const docPoints = new Map<string, PackDocumentPoint>();
  let documentReviewFailed = 0;
  for (const a of kept) {
    const review = a.documentReview;
    if (!review) continue;
    if (review.status === 'unavailable') {
      documentReviewFailed++;
      continue;
    }
    const { month, year } = a.payslip.period.value;
    for (const o of review.observations) {
      if (o.verdict === 'conforme') continue;
      const key = `${o.source}:${topicKey(o.topic)}`;
      const entry = docPoints.get(key) ?? { topic: o.topic, source: o.source, latest: o, hasEcart: false, months: [] };
      entry.latest = o;
      entry.topic = o.topic;
      entry.hasEcart ||= o.verdict === 'ecart';
      if (!entry.months.some((m) => m.id === a.id)) entry.months.push({ id: a.id, month, year });
      docPoints.set(key, entry);
    }
  }

  return {
    months,
    excluded,
    years: [...new Set(months.map((m) => m.year))],
    missingMonths,
    employers: [...employers.values()],
    totals: {
      gross: total(months.map((m) => m.gross)),
      netPaid: total(months.map((m) => m.netPaid)),
      netTaxable: total(months.map((m) => m.netTaxable)),
      pas: total(months.map((m) => m.pas)),
    },
    recurring: ordered.filter((p) => p.occurrences.length >= 2),
    isolated: ordered.filter((p) => p.occurrences.length === 1),
    cumulative: { inFavour: roundCents(inFavour), against: roundCents(against) },
    documentPoints: [...docPoints.values()].sort(
      (a, b) => Number(b.hasEcart) - Number(a.hasEcart) || b.months.length - a.months.length,
    ),
    documentReviewFailed,
  };
}
