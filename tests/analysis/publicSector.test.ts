import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RawExtraction } from '@shared/extraction';
import { payslipFromRaw } from '@shared/parsing/fromRaw';
import { analyzePayslip } from '@shared/analysis/engine';

/** Bulletin d'agent titulaire entièrement fictif. */
function publicPayslip() {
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
  raw.grossItems = [item('TRAITEMENT', 2000), item('IND RESIDENCE', 60), item('RMBRST TRANSPORT', 45)];
  raw.gross = 2060;
  raw.contributions = [
    line('CSG DEDUCTIBLE TIT', 2000, 6.8, null),
    line('CSG NON DED TIT', 2000, 2.4, null),
    line('RDS NON DED TIT', 2000, 0.5, null),
    line('PS CNRACL TB', 2000, 11.1, null),
    line('PP CNRACL TB', 2000, null, 37.65),
    line('PP TOTALE ALL FAM', 2000, null, 3.45),
  ];
  raw.contributionsTotal = { employee: 416, employer: 822 };
  raw.netAdjustments = [];
  raw.employerCost = null;
  raw.netSocial = null;
  raw.netTaxable = null;
  raw.netBeforeTax = 1689;
  raw.netPaid = 1689;
  raw.incomeTaxBase = null;
  raw.incomeTaxRate = null;
  raw.incomeTaxAmount = null;
  raw.cumuls = null;
  return payslipFromRaw(raw);
}

describe('bulletin de la fonction publique', () => {
  const result = analyzePayslip(publicPayslip());

  it('aucune règle du privé : ni cotisation « absente » ni ligne « non reconnue »', () => {
    expect(result.findings.map((f) => f.code)).toEqual(['FONCTION_PUBLIQUE']);
  });
  it('n’annonce que ce qui a été vérifié', () => {
    const titles = (result.passed ?? []).map((p) => p.title).join(' | ');
    expect(titles).toContain('CSG et CRDS');
    expect(titles).not.toContain('Cotisations obligatoires');
  });
});
