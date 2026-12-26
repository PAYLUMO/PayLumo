/**
 * Fausses alertes relevées sur de vrais bulletins du BTP (ouvriers et cadres).
 * Les montants sont INVENTÉS : seul le motif est repris. Chaque cas a son
 * pendant « la vraie anomalie reste détectée ».
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { RawExtraction } from '@shared/extraction';
import { payslipFromRaw } from '@shared/parsing/fromRaw';
import { analyzePayslip } from '@shared/analysis/engine';

type Line = RawExtraction['contributions'][number];

function raw(): RawExtraction {
  const j = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/ai/clarified-sain.raw.json'), 'utf8'));
  return RawExtraction.parse(j);
}

const cents = (n: number) => Math.round(n * 100) / 100;
const run = (r: RawExtraction) => analyzePayslip(payslipFromRaw(r)).findings;
const alerts = (r: RawExtraction) => run(r).filter((f) => f.severity !== 'info');

function setBase(l: Line, base: number) {
  l.base = base;
  if (l.employeeRate != null) l.employeeAmount = cents((base * l.employeeRate) / 100);
  if (l.employerRate != null) l.employerAmount = cents((base * l.employerRate) / 100);
}

const BASE_LABELS = /maladie|accident|vieillesse|tranche 1|ch[oô]mage|plafonn/i;

describe('abattement forfaitaire du bâtiment', () => {
  const withDeduction = (convention: string, factor: number) => {
    const r = raw();
    r.employer.convention = convention;
    for (const c of r.contributions) {
      if (BASE_LABELS.test(c.label) && c.base === r.gross) setBase(c, cents(r.gross! * factor));
    }
    return run(r).filter((f) => f.code === 'ASSIETTE_SUSPECTE');
  };

  it('bases réduites d’un pourcentage entier dans le BTP : une seule remarque', () => {
    const found = withDeduction('Ouvriers des Travaux Publics', 0.93);
    expect(found.map((f) => [f.id, f.severity])).toEqual([['assiette:abattement', 'info']]);
  });

  it('hors BTP : toujours signalé', () => {
    expect(withDeduction('Commerce de détail', 0.93).some((f) => f.severity === 'avertissement')).toBe(true);
  });

  it('réduction qui n’est pas un pourcentage entier : toujours signalée', () => {
    const found = withDeduction('Ouvriers des Travaux Publics', 0.9137);
    expect(found.some((f) => f.severity === 'avertissement')).toBe(true);
  });
});

describe('lignes de rémunération et de CSG', () => {
  it('« BRUT IJSS / MALADIE » reste une ligne du brut', () => {
    const r = raw();
    r.grossItems.push({ ...r.grossItems[0], label: 'BRUT IJSS / MALADIE', amount: -100 });
    expect(payslipFromRaw(r).grossItems.map((g) => g.label)).toContain('BRUT IJSS / MALADIE');
  });

  it('une reprise rangée dans le brut est déplacée seulement si le brut retombe juste', () => {
    const r = raw();
    r.grossItems.push({ ...r.grossItems[0], label: 'REP. AVANTAGES NATURES', amount: -100 });
    const p = payslipFromRaw(r);
    expect(p.grossItems.map((g) => g.label)).not.toContain('REP. AVANTAGES NATURES');
    expect(p.netAdjustments).toEqual([{ label: 'REP. AVANTAGES NATURES', amount: -100 }]);
  });

  it('CSG/CRDS à 9,7 % à côté de la ligne à 2,9 % : heures supplémentaires, pas d’écart', () => {
    const r = raw();
    const main = r.contributions.find((c) => /non d[ée]ductible/i.test(c.label))!;
    r.contributions.push({ ...main, base: 30, employeeRate: 9.7, employeeAmount: 2.91 });
    expect(run(r).filter((f) => f.code === 'TAUX_INCORRECT')).toEqual([]);
  });

  it('CSG/CRDS à 9,7 % sur la ligne principale : signalé', () => {
    const r = raw();
    const main = r.contributions.find((c) => /non d[ée]ductible/i.test(c.label))!;
    main.employeeRate = 9.7;
    main.employeeAmount = cents((main.base! * 9.7) / 100);
    expect(alerts(r).some((f) => f.code === 'TAUX_INCORRECT')).toBe(true);
  });
});

describe('plafond repris sur l’année', () => {
  const overCeiling = (month: number) => {
    const r = raw();
    r.period = { month, year: 2026 };
    r.gross = 6000;
    for (const c of r.contributions) if (BASE_LABELS.test(c.label)) setBase(c, 6000);
    return run(r);
  };

  it('en cours d’année, sans tranche 2 : remarque, pas d’alerte sur le plafond', () => {
    const found = overCeiling(9);
    expect(found.filter((f) => f.code === 'PLAFOND_DEPASSE').map((f) => f.severity)).toEqual(['info']);
  });

  it('en janvier, rien à reprendre : alerte', () => {
    expect(overCeiling(1).some((f) => f.code === 'PLAFOND_DEPASSE' && f.severity === 'avertissement')).toBe(true);
  });
});

describe('prélèvement à la source avec ligne de régularisation', () => {
  const withTax = (amount: number, netPaidGap: number) => {
    const r = raw();
    r.incomeTaxBase = 1000;
    r.incomeTaxRate = 2;
    r.incomeTaxAmount = amount;
    r.netPaid = cents(r.netBeforeTax! - netPaidGap);
    return payslipFromRaw(r).pas?.amount?.value;
  };

  it('le montant retenu est celui qui sépare les deux nets', () => {
    expect(withTax(45, 20)).toBe(20);
  });

  it('écart qui ne correspond pas au taux : la lecture est conservée', () => {
    expect(withTax(45, 31)).toBe(45);
  });
});
