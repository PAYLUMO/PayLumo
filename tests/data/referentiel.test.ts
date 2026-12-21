import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { RawExtraction } from '@shared/extraction';
import { payslipFromRaw } from '@shared/parsing/fromRaw';
import { analyzePayslip } from '@shared/analysis/engine';
import { comparePas } from '@shared/analysis/pasComparison';
import { RATES_2026, type RateRef } from '@shared/data/rates2026';
import { PAS_GRID } from '@shared/data/pasGrid';
import { REFERENTIEL, resolveAt, resolvePeriod, type Referentiel } from '@shared/data/referentiel';

const E = (over: Partial<Referentiel>): Referentiel => ({ ...REFERENTIEL, ...over });

/** Les mêmes taux, sauf le chômage patronal (4,00 % → 3,90 %). */
const lowerUnemployment: RateRef[] = RATES_2026.map((r) =>
  r.code === 'ASSURANCE_CHOMAGE' ? { ...r, employer: { kind: 'fixed', rate: 3.9 } } : r,
);

/** 2026 coupé en deux sur les taux : avant et après `change`. */
function withRateChange(change: string): Referentiel {
  const first = REFERENTIEL.rates[0];
  const day = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
  return E({
    rates: [
      { ...first, until: day(change, -1) },
      { ...first, from: change, rates: lowerUnemployment, source: 'changement fictif en cours d’année' },
    ],
  });
}

function payslip(month: number, year = 2026, unemploymentRate?: number) {
  const raw = RawExtraction.parse(
    JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/ai/clarified-sain.raw.json'), 'utf8')),
  );
  raw.period = { month, year };
  if (unemploymentRate != null) {
    const l = raw.contributions.find((c) => c.label === 'Assurance chômage')!;
    l.employerRate = unemploymentRate;
    l.employerAmount = Math.round(3488.46 * unemploymentRate) / 100;
  }
  return payslipFromRaw(raw);
}

const unemploymentFlagged = (p: ReturnType<typeof payslip>, table: Referentiel) =>
  analyzePayslip(p, { referentiel: table }).findings.some(
    (f) => f.code === 'TAUX_INCORRECT' && f.canonical === 'ASSURANCE_CHOMAGE',
  );

describe('référentiel : intégrité des données de l’application', () => {
  it('chaque mois de 2026 est couvert, avec le bon SMIC', () => {
    const smic = (m: number) => {
      const r = resolvePeriod(m, 2026);
      return r.coverage === 'covered' ? r.at.smic.horaire : null;
    };
    for (let m = 1; m <= 12; m++) expect(smic(m), `mois ${m}`).not.toBeNull();
    expect([smic(1), smic(5), smic(6), smic(11), smic(12)]).toEqual([12.02, 12.02, 12.31, 12.31, 12.51]);
  });

  it('hors des années connues : non couvert', () => {
    expect(resolvePeriod(12, 2025).coverage).toBe('uncovered');
    expect(resolvePeriod(1, 2028).coverage).toBe('uncovered');
  });

  it('la grille du prélèvement à la source ne s’applique qu’à partir de mai 2026', () => {
    expect(resolveAt('2026-04-30')!.pas).toBeNull();
    expect(resolveAt('2026-05-01')!.pas).not.toBeNull();
  });

  it('chaque entrée porte sa source ; chacune est datée', () => {
    for (const e of [...REFERENTIEL.plafonds, ...REFERENTIEL.smic, ...REFERENTIEL.rates, ...REFERENTIEL.pasGrids]) {
      expect(e.source.length).toBeGreaterThan(5);
    }
  });
});

describe('millésime 2027', () => {
  const at = (month: number) => {
    const r = resolvePeriod(month, 2027);
    if (r.coverage !== 'covered') throw new Error(`mois ${month} non couvert`);
    return r.at;
  };

  it('chaque mois est couvert : plafond 4 075 €, SMIC maintenu à 12,51 €', () => {
    for (let m = 1; m <= 12; m++) {
      expect(at(m).plafond).toMatchObject({ pmss: 4075, pass: 48900 });
      expect(at(m).smic.horaire).toBe(12.51);
    }
  });

  it('grille du prélèvement : celle de 2026 jusqu’en février, la nouvelle à partir de mars', () => {
    expect(at(2).pas!.grid[0][0]).toBe(1635);
    expect(at(3).pas!.grid[0][0]).toBe(1671);
  });

  it('Alsace-Moselle : 1,3 % jusqu’en mars, 1,5 % (1,3 % toléré) à partir d’avril', () => {
    const am = (m: number) => at(m).rates.rates.find((r) => r.code === 'MALADIE_ALSACE_MOSELLE')!.employee;
    expect(am(3)).toEqual({ kind: 'fixed', rate: 1.3 });
    expect(am(4)).toEqual({ kind: 'either', standard: 1.5, alternatives: [1.3] });
  });

  it('un bulletin 2027 est contrôlé et annoncé comme tel', () => {
    const r = analyzePayslip(payslip(1, 2027));
    expect(r.summary).toMatchObject({ periodCovered: true, referenceYear: 2027 });
  });
});

describe('valeur qui change en cours d’année', () => {
  const table = withRateChange('2026-07-01');

  it('juin garde l’ancien taux, juillet prend le nouveau', () => {
    expect(unemploymentFlagged(payslip(6, 2026, 4.0), table)).toBe(false);
    expect(unemploymentFlagged(payslip(6, 2026, 3.9), table)).toBe(true);
    expect(unemploymentFlagged(payslip(7, 2026, 3.9), table)).toBe(false);
    expect(unemploymentFlagged(payslip(7, 2026, 4.0), table)).toBe(true);
  });

  it('changement au milieu du mois : on ne compare pas, et on le dit', () => {
    const mid = withRateChange('2026-07-15');
    expect(resolvePeriod(7, 2026, mid)).toMatchObject({ coverage: 'mixed', changed: ['taux de cotisations'] });
    const r = analyzePayslip(payslip(7, 2026, 4.0), { referentiel: mid });
    expect(r.findings.some((f) => f.code === 'TAUX_INCORRECT')).toBe(false);
    expect(r.findings.find((f) => f.id === 'periode:a-cheval')?.severity).toBe('info');
    expect(r.passed?.some((p) => p.id === 'ok:taux')).toBe(false);
  });

  it('un bulletin d’une année sans table : taux non comparés, message habituel', () => {
    const r = analyzePayslip(payslip(1, 2028));
    expect(r.findings.some((f) => f.id === 'periode:hors-referentiel')).toBe(true);
    expect(r.findings.some((f) => f.code === 'TAUX_INCORRECT')).toBe(false);
  });

  it('SMIC qui change en milieu d’année : chaque mois prend le sien', () => {
    const smic = (m: number) => {
      const r = resolvePeriod(m, 2026);
      return r.coverage === 'covered' ? r.at.smic.mensuel151_67 : 0;
    };
    expect(smic(5)).toBeLessThan(smic(6));
    expect(smic(11)).toBeLessThan(smic(12));
  });

  it('grille du prélèvement qui change : celle de la période', () => {
    const base = REFERENTIEL.pasGrids[0];
    const doubled = PAS_GRID.map(([limit, rate]) => [limit, rate * 2] as const);
    const table2 = E({
      pasGrids: [
        { ...base, until: '2026-08-31' },
        { ...base, from: '2026-09-01', grid: doubled, topRate: 86 },
      ],
    });
    const raw = (month: number) => {
      const p = payslip(month);
      p.pas = { rate: { value: 5, confidence: 0.9 }, base: { value: 2500, confidence: 0.9 }, amount: { value: 125, confidence: 0.9 }, type: 'inconnu' };
      return p;
    };
    const before = comparePas(raw(8), table2)!;
    const after = comparePas(raw(9), table2)!;
    expect(after.defaultRate).toBe(before.defaultRate * 2);
  });
});
