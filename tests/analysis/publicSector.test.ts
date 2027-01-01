import { docBudget, docLabel, MAX_DOC_CHARS } from '../../shared/analysis/documentReview';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RawExtraction } from '@shared/extraction';
import { payslipFromRaw } from '@shared/parsing/fromRaw';
import { analyzePayslip } from '@shared/analysis/engine';
import { applyDeclared, parseDeclared } from '../../shared/parsing/declared';

/** Bulletin d'agent titulaire entièrement fictif. */
function publicPayslip(change: (raw: ReturnType<typeof RawExtraction.parse>) => void = () => {}) {
  const raw = RawExtraction.parse(
    JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/ai/clarified-sain.raw.json'), 'utf8')),
  );
  const item = (label: string, amount: number) => ({ ...raw.grossItems[0], label, amount, base: null, rate: null });
  const line = (label: string, base: number, employeeRate: number | null, employerRate: number | null) => ({
    ...raw.contributions[0],
    label,
    section: null,
    base,
    employeeRate,
    employeeAmount: employeeRate == null ? null : Math.round(base * employeeRate) / 100,
    employerRate,
    employerAmount: employerRate == null ? null : Math.round(base * employerRate) / 100,
  });
  raw.period = { month: 9, year: 2026 };
  raw.employee = { ...raw.employee, indiceMajore: 500, enfantsSft: 3, partTime: false, contractHours: 151.67 };
  raw.grossItems = [item('TRAITEMENT', 2461.39), item('IND RESIDENCE', 73.84), item('SUPP. FAMILIAL', 212.15), item('RMBRST TRANSPORT', 45)];
  raw.gross = 2792.38;
  raw.contributions = [
    line('CSG DEDUCTIBLE TIT', 2500, 6.8, null),
    line('CSG NON DED TIT', 2500, 2.4, null),
    line('RDS NON DED TIT', 2500, 0.5, null),
    line('PS CNRACL TB', 2461.39, 11.1, null),
    line('PP CNRACL TB', 2461.39, null, 37.65),
    line('PS RAFP', 300, 5, null),
    line('PP TOTALE ALL FAM', 2500, null, 3.45),
  ];
  raw.contributionsTotal = { employee: 530.71, employer: 1012.96 };
  raw.netAdjustments = [];
  raw.employerCost = null;
  raw.netSocial = null;
  raw.netTaxable = null;
  raw.netBeforeTax = 2261.67;
  raw.netPaid = 2261.67;
  raw.incomeTaxBase = null;
  raw.incomeTaxRate = null;
  raw.incomeTaxAmount = null;
  raw.cumuls = null;
  change(raw);
  return payslipFromRaw(raw);
}

describe('bulletin de la fonction publique', () => {
  const result = analyzePayslip(publicPayslip());

  it('aucune règle du privé : ni cotisation « absente » ni ligne « non reconnue »', () => {
    expect(result.findings.map((f) => f.code)).toEqual(['FONCTION_PUBLIQUE']);
  });
  it('taux CNRACL faux : erreur chiffrée en faveur de l’agent', () => {
    const found = analyzePayslip(
      publicPayslip((raw) => {
        const l = raw.contributions.find((c) => c.label === 'PS CNRACL TB')!;
        l.employeeRate = 12.1;
        l.employeeAmount = 297.83;
      }),
    ).findings.find((f) => f.id === 'public:taux:cnracl:employee');
    expect([found?.severity, found?.impactEuro]).toEqual(['erreur', 24.61]);
  });
  it('traitement qui ne correspond pas à l’indice : signalé', () => {
    const ids = analyzePayslip(publicPayslip((raw) => (raw.employee.indiceMajore = 520))).findings.map((f) => f.id);
    expect(ids).toContain('public:traitement');
  });
  it('supplément familial ou résidence faux : signalés', () => {
    const ids = analyzePayslip(
      publicPayslip((raw) => {
        raw.grossItems.find((i) => i.label === 'SUPP. FAMILIAL')!.amount = 112.15;
        raw.grossItems.find((i) => i.label === 'IND RESIDENCE')!.amount = 40;
      }),
    ).findings.map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(['public:sft', 'public:residence']));
  });
  it('n’annonce que ce qui a été vérifié', () => {
    const titles = (result.passed ?? []).map((p) => p.title).join(' | ');
    expect(titles).toContain('CSG et CRDS');
    expect(titles).toContain('Traitement conforme');
    expect(titles).toContain('Retraite de la fonction publique');
    expect(titles).not.toContain('Cotisations obligatoires');
  });
});

describe('statut choisi par le client', () => {
  it('« privé » sur un bulletin public : prévenu, et contrôlé d’après les cotisations', () => {
    const p = publicPayslip();
    p.declared = { sector: 'prive' };
    const ids = analyzePayslip(p).findings.map((f) => f.id);
    expect(ids).toContain('declaration:secteur');
    expect(ids).toContain('statut:fonction-publique');
    expect(ids.some((i) => i.startsWith('manquante:'))).toBe(false);
  });
  it('« public » sur un bulletin du privé : prévenu, règles du privé gardées', () => {
    const raw = RawExtraction.parse(
      JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/ai/clarified-sain.raw.json'), 'utf8')),
    );
    const p = payslipFromRaw(raw);
    p.declared = { sector: 'public' };
    const ids = analyzePayslip(p).findings.map((f) => f.id);
    expect(ids).toContain('declaration:secteur');
    expect(ids).not.toContain('statut:fonction-publique');
  });
});

describe('enfants à charge indiqués par le client', () => {
  it('priment sur le bulletin : un supplément calculé pour moins d’enfants ressort', () => {
    const p = applyDeclared(publicPayslip(), parseDeclared(null, null, 'public', '4'));
    expect(analyzePayslip(p).findings.map((f) => f.id)).toContain('public:sft');
  });
  it('ignorés hors fonction publique ou si la valeur est invalide', () => {
    expect(parseDeclared(null, null, 'prive', '2').children).toBeUndefined();
    expect(parseDeclared(null, null, 'public', 'abc').children).toBeUndefined();
    expect(parseDeclared(null, null, 'public', '0').children).toBe(0);
  });
});

describe('agent public : pas de convention collective', () => {
  it('un choix resté en mémoire est ignoré', () => {
    const { summary } = analyzePayslip(publicPayslip(), { conventionLabel: 'Syntec' });
    expect(summary.conventionLabel).toBeNull();
  });
});

describe('documents : la place se partage au-delà de trois', () => {
  it('jamais plus que le total de trois documents', () => {
    expect(docBudget(1)).toBe(MAX_DOC_CHARS);
    expect(docBudget(3)).toBe(MAX_DOC_CHARS);
    expect(docBudget(5) * 5).toBeLessThanOrEqual(3 * MAX_DOC_CHARS);
    expect(docLabel('delib2', true)).toBe('2e délibération');
  });
});
