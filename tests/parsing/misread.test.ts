import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RawExtraction } from '../../shared/extraction';
import { payslipFromRaw } from '../../shared/parsing/fromRaw';
import { analyzePayslip } from '../../shared/analysis/engine';

/** Bulletin sain, avec des erreurs de lecture ajoutées à la main. */
const sain = () =>
  RawExtraction.parse(JSON.parse(readFileSync('tests/fixtures/ai/clarified-sain.raw.json', 'utf8')));

const ids = (raw: ReturnType<typeof sain>) => analyzePayslip(payslipFromRaw(raw)).findings.map((f) => f.id);

describe('erreurs de lecture rattrapées sans fausse alerte', () => {
  it('prélèvement à la source : le net avant impôt pris pour la base est écarté', () => {
    const raw = sain();
    const net = raw.netTaxable!;
    raw.incomeTaxRate = 3.8;
    raw.incomeTaxAmount = Math.round(net * 3.8) / 100;
    raw.netPaid = Math.round((raw.netBeforeTax! - raw.incomeTaxAmount) * 100) / 100;
    raw.incomeTaxBase = raw.netBeforeTax;
    expect(ids(raw)).not.toContain('pas:calcul');
    expect(payslipFromRaw(raw).pas?.base).toBeUndefined();
  });

  it('prélèvement à la source : un vrai écart reste signalé', () => {
    const raw = sain();
    raw.incomeTaxRate = 3.8;
    raw.incomeTaxAmount = Math.round(raw.netTaxable! * 3.8) / 100 + 40;
    raw.netPaid = Math.round((raw.netBeforeTax! - raw.incomeTaxAmount) * 100) / 100;
    raw.incomeTaxBase = raw.netTaxable;
    expect(ids(raw)).toContain('pas:calcul');
  });

  it('mutuelle au forfait lue comme un taux : remise en parts salariale et patronale', () => {
    const raw = sain();
    const line = {
      label: 'Complémentaire santé',
      section: 'SANTE' as const,
      base: 45,
      employeeRate: 18,
      employeeAmount: 27,
      employerRate: null,
      employerAmount: null,
    };
    raw.contributions = [...raw.contributions.filter((c) => !/santé|mutuelle/i.test(c.label)), line];
    const mutuelle = payslipFromRaw(raw).contributions.find((c) => c.canonical === 'COMPLEMENTAIRE_SANTE');
    expect(mutuelle?.employee?.amount?.value).toBe(18);
    expect(mutuelle?.employer?.amount?.value).toBe(27);
    expect(ids(raw).filter((id) => id.startsWith('calc:COMPLEMENTAIRE_SANTE'))).toEqual([]);
  });

  it('régularisation imprimée sans signe : le total salarié donne le sens', () => {
    const raw = sain();
    const avant = raw.contributions.reduce((s, c) => s + Math.abs(c.employeeAmount ?? 0), 0);
    raw.contributions = [
      ...raw.contributions,
      { label: 'Complémentaire Tranche 2', section: 'RETRAITE', base: -500, employeeRate: 8.64, employeeAmount: 43.2, employerRate: null, employerAmount: 64.75 },
    ];
    raw.contributionsTotal = { employee: Math.round((avant - 43.2) * 100) / 100, employer: null };
    const line = payslipFromRaw(raw).contributions.at(-1);
    expect(line?.employee?.amount?.value).toBe(-43.2);
    expect(line?.employer?.amount?.value).toBe(-64.75);
  });

  it('régularisation sur assiette négative : les montants restent négatifs', () => {
    const raw = sain();
    const regul = {
      label: 'Complémentaire Tranche 2',
      section: 'RETRAITE' as const,
      base: -500,
      employeeRate: 8.64,
      employeeAmount: -43.2,
      employerRate: null,
      employerAmount: -64.75,
    };
    raw.contributions = [...raw.contributions, regul];
    const line = payslipFromRaw(raw).contributions.at(-1);
    expect(line?.employee?.amount?.value).toBe(-43.2);
    expect(line?.employer?.amount?.value).toBe(-64.75);
    expect(ids(raw).filter((id) => id.startsWith('calc:RETRAITE_COMPLEMENTAIRE_T2'))).toEqual([]);
  });
});
