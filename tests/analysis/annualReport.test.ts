import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { RawExtraction } from '@shared/extraction';
import { payslipFromRaw } from '@shared/parsing/fromRaw';
import { analyzePayslip } from '@shared/analysis/engine';
import { buildAnnualReport } from '@shared/analysis/annualReport';
import type { StoredAnalysis } from '@shared/analysis/types';
import type { Finding } from '@shared/analysis/findings';
import type { DocumentReviewResult } from '@shared/analysis/documentReview';

function raw() {
  const j = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/ai/clarified-sain.raw.json'), 'utf8'));
  return RawExtraction.parse(j);
}

let seq = 0;

/** Une analyse du bulletin sain, pour un mois donné, éventuellement avec un taux faussé. */
function month(
  m: number,
  opts: { year?: number; badRate?: boolean; employer?: string; createdAt?: number; review?: DocumentReviewResult } = {},
): StoredAnalysis {
  const r = raw();
  r.period = { month: m, year: opts.year ?? 2026 };
  if (opts.employer) r.employer.name = opts.employer;
  if (opts.badRate) {
    const line = r.contributions.find((c) => c.label === 'Sécurité sociale plafonnée')!;
    line.employeeRate = 7.3;
    line.employeeAmount = Math.round(3488.46 * 7.3) / 100;
  }
  const payslip = payslipFromRaw(r);
  seq++;
  return {
    id: `a${seq}`,
    createdAt: opts.createdAt ?? seq,
    fileName: `bulletin-${m}.pdf`,
    label: `mois ${m}`,
    reader: 'ai',
    payslip,
    result: analyzePayslip(payslip),
    documentReview: opts.review,
  };
}

const withFindings = (a: StoredAnalysis, findings: Finding[]): StoredAnalysis => ({
  ...a,
  result: { ...a.result, findings },
});

const finding = (over: Partial<Finding>): Finding => ({
  id: 'x',
  code: 'TAUX_INCORRECT',
  severity: 'erreur',
  scope: 'RETRAITE',
  title: 't',
  detail: 'd',
  ...over,
});

describe('buildAnnualReport — mois et totaux', () => {
  it('classe les mois dans l’ordre et signale les mois manquants', () => {
    const r = buildAnnualReport([month(6), month(3), month(4)]);
    expect(r.months.map((m) => m.month)).toEqual([3, 4, 6]);
    expect(r.missingMonths).toEqual([{ month: 5, year: 2026 }]);
  });

  it('gère un trou à cheval sur deux années', () => {
    const r = buildAnnualReport([month(11, { year: 2025 }), month(2)]);
    expect(r.missingMonths).toEqual([
      { month: 12, year: 2025 },
      { month: 1, year: 2026 },
    ]);
    expect(r.years).toEqual([2025, 2026]);
    expect(r.months[0].ratesCompared).toBe(false); // 2025 : taux non comparés au barème 2026
  });

  it('deux bulletins du même mois : un seul compté (le plus récent), l’autre signalé', () => {
    const old = month(5, { createdAt: 1 });
    const recent = month(5, { createdAt: 2 });
    const r = buildAnnualReport([recent, old]);
    expect(r.months.map((m) => m.id)).toEqual([recent.id]);
    expect(r.excluded).toEqual([{ id: old.id, label: old.label, cause: 'doublon' }]);
    expect(r.totals.gross).toEqual({ sum: 3488.46, months: 1 });
  });

  it('totaux sur les seuls mois lus', () => {
    const r = buildAnnualReport([month(1), month(2), month(3)]);
    expect(r.totals.gross.months).toBe(3);
    expect(r.totals.gross.sum).toBeCloseTo(3488.46 * 3, 2);
    expect(r.totals.netPaid.sum).toBeCloseTo(2631.05 * 3, 2);
  });

  it('signale des employeurs différents', () => {
    const r = buildAnnualReport([month(1, { employer: 'A SARL' }), month(2, { employer: 'B SAS' })]);
    expect(r.employers.sort()).toEqual(['A SARL', 'B SAS']);
  });
});

describe('buildAnnualReport — erreurs récurrentes et cumul', () => {
  it('un même écart sur 3 mois est récurrent, avec le cumul des 3 impacts', () => {
    const list = [month(1, { badRate: true }), month(2, { badRate: true }), month(3, { badRate: true }), month(4)];
    const r = buildAnnualReport(list);
    const point = r.recurring.find((p) => p.key === 'taux:VIEILLESSE_PLAFONNEE:employee')!;
    expect(point.occurrences.map((o) => o.month)).toEqual([1, 2, 3]);
    const monthly = point.occurrences[0].impactEuro!;
    expect(monthly).toBeGreaterThan(10);
    expect(point.totalImpactEuro).toBeCloseTo(monthly * 3, 2);
    expect(r.cumulative.inFavour).toBeCloseTo(monthly * 3, 2);
    expect(r.cumulative.against).toBe(0);
  });

  it('un écart vu une seule fois n’est pas récurrent', () => {
    const r = buildAnnualReport([month(1, { badRate: true }), month(2)]);
    expect(r.recurring).toEqual([]);
    expect(r.isolated.map((p) => p.key)).toContain('taux:VIEILLESSE_PLAFONNEE:employee');
  });

  it('les écarts de cohérence (brut, net, PAS) ne sont jamais cumulés en euros', () => {
    const f = [
      finding({ id: 'pas:calcul', code: 'PAS_INCOHERENT', severity: 'avertissement', impactEuro: 50 }),
      finding({ id: 'brut:composition', code: 'BRUT_INCOHERENT', severity: 'avertissement', impactEuro: 500 }),
    ];
    const r = buildAnnualReport([withFindings(month(1), f), withFindings(month(2), f)]);
    expect(r.cumulative).toEqual({ inFavour: 0, against: 0 });
    expect(r.recurring.every((p) => p.totalImpactEuro === null)).toBe(true);
  });

  it('SMIC horaire et mensuel décrivent le même manque : compté une fois', () => {
    const f = [
      finding({ id: 'smic:horaire', code: 'SMIC_NON_RESPECTE', impactEuro: 40 }),
      finding({ id: 'smic:mensuel', code: 'SMIC_NON_RESPECTE', impactEuro: 45 }),
    ];
    const r = buildAnnualReport([withFindings(month(1), f)]);
    expect(r.cumulative.inFavour).toBe(45);
  });

  it('sépare ce qui est en faveur et en défaveur au lieu de les compenser', () => {
    const r = buildAnnualReport([
      withFindings(month(1), [finding({ impactEuro: 30 })]),
      withFindings(month(2), [finding({ impactEuro: -10 })]),
    ]);
    expect(r.cumulative).toEqual({ inFavour: 30, against: 10 });
  });

  it('les simples remarques ne sont pas des points', () => {
    const r = buildAnnualReport([
      withFindings(month(1), [finding({ severity: 'info', code: 'LIGNE_INCONNUE' })]),
    ]);
    expect(r.recurring).toEqual([]);
    expect(r.isolated).toEqual([]);
    expect(r.months[0].points).toBe(0);
  });
});

describe('buildAnnualReport — convention et accord', () => {
  const review = (topic: string, verdict: 'ecart' | 'a_verifier' | 'conforme'): DocumentReviewResult => ({
    status: 'ok',
    documents: [{ kind: 'convention', fileName: 'ccn.pdf', truncated: false }],
    discarded: 0,
    observations: [
      {
        verdict,
        topic,
        bulletinLine: null,
        onPayslip: 'x',
        expected: null,
        source: 'convention',
        reference: null,
        quote: 'q',
        explanation: 'e',
      },
    ],
  });

  it('regroupe un même sujet d’un mois à l’autre malgré les variantes d’écriture', () => {
    const r = buildAnnualReport([
      month(1, { review: review('Prime d’ancienneté', 'a_verifier') }),
      month(2, { review: review("Prime d'ancienneté (article 12)", 'ecart') }),
      month(3, { review: review('Titres-restaurant', 'conforme') }),
    ]);
    expect(r.documentPoints).toHaveLength(1);
    expect(r.documentPoints[0].months.map((m) => m.month)).toEqual([1, 2]);
    expect(r.documentPoints[0].hasEcart).toBe(true);
  });

  it('compte les mois où la comparaison n’a pas abouti', () => {
    const failed: DocumentReviewResult = { status: 'unavailable', documents: [], observations: [], discarded: 0 };
    expect(buildAnnualReport([month(1, { review: failed }), month(2)]).documentReviewFailed).toBe(1);
  });
});
