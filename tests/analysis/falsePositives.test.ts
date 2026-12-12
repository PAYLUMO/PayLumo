/**
 * Non-régression des fausses alertes relevées sur de vrais bulletins (cadres BTP
 * au forfait jours). Les montants ci-dessous sont INVENTÉS : seul le motif est
 * repris. Chaque cas a son pendant « la vraie anomalie reste détectée ».
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { RawExtraction } from '@shared/extraction';
import { payslipFromRaw } from '@shared/parsing/fromRaw';
import { analyzePayslip } from '@shared/analysis/engine';
import { matchCanonical } from '@shared/data/taxonomy';

type Raw = RawExtraction;
type Line = Raw['contributions'][number];

const GROSS = 3488.46;
const PAS = 108.95;
const cents = (n: number) => Math.round(n * 100) / 100;

function raw(): Raw {
  const j = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/ai/clarified-sain.raw.json'), 'utf8'));
  return RawExtraction.parse(j);
}

const line = (r: Raw, label: string) => r.contributions.find((c) => c.label === label)!;
const without = (r: Raw, ...labels: string[]) => {
  r.contributions = r.contributions.filter((c) => !labels.includes(c.label));
};

/** Recalcule totaux et nets pour que le bulletin modifié reste cohérent. */
function rebalance(r: Raw, adjustments = 0) {
  const sal = cents(r.contributions.reduce((s, c) => s + (c.employeeAmount ?? 0), 0));
  r.contributionsTotal = { employee: sal, employer: r.contributionsTotal!.employer };
  r.netSocial = cents(r.gross! - sal);
  r.netBeforeTax = cents(r.netSocial + adjustments);
  r.netPaid = cents(r.netBeforeTax - PAS);
}

/** Fixe base et taux d'une ligne, et recalcule les montants. */
function setLine(l: Line, base: number, employee: number | null, employer: number | null) {
  l.base = base;
  l.employeeRate = employee;
  l.employeeAmount = employee == null ? null : cents((base * employee) / 100);
  l.employerRate = employer;
  l.employerAmount = employer == null ? null : cents((base * employer) / 100);
}

const run = (r: Raw) => analyzePayslip(payslipFromRaw(r));
const passedIds = (r: Raw) => (run(r).passed ?? []).map((p) => p.id);

describe('retraite complémentaire au-dessus du taux standard', () => {
  it('les deux parts au-dessus : remarque « info », sans montant', () => {
    const r = raw();
    setLine(line(r, 'Complémentaire tranche 1'), GROSS, 4.2, 6.3);
    rebalance(r);

    const found = run(r).findings;
    expect(found.map((f) => [f.code, f.severity])).toEqual([['TAUX_SUPERIEUR', 'info']]);
    expect(found[0].impactEuro).toBeUndefined();
  });

  it('part salariale seule au-dessus : « à vérifier », sans montant', () => {
    const r = raw();
    setLine(line(r, 'Complémentaire tranche 1'), GROSS, 4.2, 4.72);
    rebalance(r);

    const f = run(r).findings.find((x) => x.canonical === 'RETRAITE_COMPLEMENTAIRE_T1')!;
    expect([f.code, f.severity]).toEqual(['TAUX_INCORRECT', 'avertissement']);
    expect(f.impactEuro).toBeUndefined();
  });

  it('part patronale seule au-dessus : rien à signaler au salarié', () => {
    const r = raw();
    setLine(line(r, 'Complémentaire tranche 1'), GROSS, 3.15, 6.3);
    rebalance(r);
    expect(run(r).findings).toEqual([]);
    // mais on ne prétend pas pour autant que tous les taux sont au barème
    const title = run(r).passed!.find((p) => p.id === 'ok:taux')!.title;
    expect(title).toMatch(/^\d+ taux conformes au barème 2026$/);
  });
});

describe('arrondis et cotisations regroupées', () => {
  it('APEC imprimée « 0,02 % » (taux réel 0,024 %) : calcul accepté', () => {
    const r = raw();
    line(r, 'APEC').employeeRate = 0.02;
    expect(run(r).findings.some((f) => f.code === 'CALCUL_INCOHERENT')).toBe(false);
  });

  it('un vrai écart de calcul sur l’APEC reste signalé', () => {
    const r = raw();
    line(r, 'APEC').employeeRate = 0.02;
    line(r, 'APEC').employeeAmount = 1.6;
    expect(run(r).findings.some((f) => f.code === 'CALCUL_INCOHERENT')).toBe(true);
  });

  it('contributions purement patronales non détaillées : pas « manquantes »', () => {
    const r = raw();
    without(r, 'Allocations familiales', 'AGS', 'Contribution solidarité autonomie', 'FNAL');
    expect(run(r).findings.filter((f) => f.code === 'COTISATION_MANQUANTE')).toEqual([]);
  });

  it('une cotisation avec part salariale absente reste « manquante »', () => {
    const r = raw();
    without(r, 'APEC');
    rebalance(r);
    expect(run(r).findings.some((f) => f.code === 'COTISATION_MANQUANTE' && f.canonical === 'APEC')).toBe(true);
  });

  it('AGS fondue dans la ligne chômage (4,25 %) : taux accepté', () => {
    const r = raw();
    without(r, 'AGS');
    setLine(line(r, 'Assurance chômage'), GROSS, null, 4.25);
    expect(run(r).findings).toEqual([]);
  });

  it('prévoyance des cadres libellée « incapacité, invalidité, décès »', () => {
    const r = raw();
    line(r, 'Prévoyance cadres tranche A').label = 'Complémentaire Incapacité Invalidité Décès';
    expect(run(r).findings.filter((f) => f.code === 'COTISATION_MANQUANTE')).toEqual([]);
  });

  it.each([
    ['Famille-Sécurité Sociale', 'FAMILLE', 'ALLOCATIONS_FAMILIALES'],
    ['Contribution solidarité', 'AUTRES', 'CSA'],
    ['Supplémentaire Tranche 1', 'RETRAITE', 'RETRAITE_SUPPLEMENTAIRE'],
  ] as const)('libellé « %s » reconnu', (label, section, code) => {
    expect(matchCanonical(label, { section, statut: 'cadre', regime: 'general' })?.code).toBe(code);
  });
});

describe('base de retraite supérieure au brut du mois (caisse de congés payés)', () => {
  /** Tranche 1 au plafond + tranche 2 : base commune 4 505 € pour un brut de 3 488,46 €. */
  function btp(): Raw {
    const r = raw();
    setLine(line(r, 'Complémentaire tranche 1'), 4005, 3.15, 4.72);
    setLine(line(r, 'CEG tranche 1'), 4005, 0.86, 1.29);
    setLine(line(r, 'APEC'), 4505, 0.024, 0.036);
    const extra = (label: string, base: number, employee: number, employer: number) => {
      const l: Line = {
        label, section: 'RETRAITE', base: null,
        employeeRate: null, employeeAmount: null, employerRate: null, employerAmount: null,
      };
      setLine(l, base, employee, employer);
      r.contributions.push(l);
    };
    extra('Complémentaire tranche 2', 500, 8.64, 12.95);
    extra('CEG tranche 2', 500, 1.08, 1.62);
    extra('CET tranche 1', 4005, 0.14, 0.21);
    rebalance(r);
    return r;
  }

  it('lignes cohérentes entre elles : une seule remarque « info »', () => {
    const found = run(btp()).findings;
    expect(found.map((f) => [f.id, f.severity])).toEqual([['assiette:retraite', 'info']]);
  });

  it('une ligne qui ne suit pas la base commune reste « à vérifier »', () => {
    const r = btp();
    setLine(line(r, 'CET tranche 1'), 5200, 0.14, 0.21);
    rebalance(r);
    expect(run(r).findings.some((f) => f.id === 'assiette:CET' && f.severity === 'avertissement')).toBe(true);
  });

  it('une base isolée au-dessus du brut n’est pas « expliquée »', () => {
    const r = raw();
    setLine(line(r, 'CEG tranche 1'), 4005, 0.86, 1.29);
    rebalance(r);
    const f = run(r).findings.find((x) => x.canonical === 'CEG_T1')!;
    expect(f.code).toBe('ASSIETTE_SUSPECTE');
    expect(f.severity).not.toBe('info');
  });
});

describe('plafond de la Sécurité sociale', () => {
  it('base entre le brut et le plafond : rattrapage, simple remarque', () => {
    const r = raw();
    setLine(line(r, 'Sécurité sociale plafonnée'), 3700, 6.9, 8.55);
    rebalance(r);
    const found = run(r).findings;
    expect(found.map((f) => [f.code, f.severity])).toEqual([['ASSIETTE_SUSPECTE', 'info']]);
  });

  it('en janvier il n’y a rien à rattraper : « à vérifier »', () => {
    const r = raw();
    r.period = { month: 1, year: 2026 };
    setLine(line(r, 'Sécurité sociale plafonnée'), 3700, 6.9, 8.55);
    rebalance(r);
    expect(run(r).findings.find((f) => f.canonical === 'VIEILLESSE_PLAFONNEE')!.severity).toBe('avertissement');
  });

  it('base au-dessus du plafond : toujours signalée', () => {
    const r = raw();
    setLine(line(r, 'Sécurité sociale plafonnée'), 4300, 6.9, 8.55);
    rebalance(r);
    expect(run(r).findings.some((f) => f.code === 'PLAFOND_DEPASSE' && f.severity !== 'info')).toBe(true);
  });
});

describe('retenues après cotisations (titres-restaurant…)', () => {
  const ticket = { label: 'Ticket restaurant', amount: -61.5 };

  it('retenue lue : le passage du brut au net est cohérent', () => {
    const r = raw();
    r.netAdjustments = [ticket];
    rebalance(r, ticket.amount);
    r.netSocial = null;
    expect(run(r).findings.some((f) => f.code === 'NET_INCOHERENT')).toBe(false);
    expect(passedIds(r)).toContain('ok:brut-net');
  });

  it('retenue non lue mais net social concordant : pas d’alerte', () => {
    const r = raw();
    rebalance(r, ticket.amount);
    expect(run(r).findings.some((f) => f.code === 'NET_INCOHERENT')).toBe(false);
  });

  it('écart inexpliqué sans net social concordant : toujours signalé', () => {
    const r = raw();
    rebalance(r, ticket.amount);
    r.netSocial = null;
    expect(run(r).findings.some((f) => f.id === 'net:brut-to-net')).toBe(true);
  });

  it('l’impôt ou un total rangés là par erreur sont écartés', () => {
    const r = raw();
    r.netAdjustments = [
      ticket,
      { label: 'Prélèvement à la source', amount: -PAS },
      { label: 'Net à payer avant impôt', amount: 2678.5 },
      { label: 'Total des retenues', amount: -809.96 },
    ];
    expect(payslipFromRaw(r).netAdjustments).toEqual([ticket]);
  });
});

describe('taux réduits maladie / allocations familiales (supprimés en 2026 sauf exonérations)', () => {
  const rateOf = (r: Raw, label: string, rate: number) => {
    const l = line(r, label);
    l.employerRate = rate;
    l.employerAmount = cents((GROSS * rate) / 100);
  };
  const flagged = (r: Raw, code: string) =>
    run(r).findings.some((f) => f.code === 'TAUX_INCORRECT' && f.canonical === code);

  it('le taux plein est la règle en 2026', () => {
    const r = raw();
    rateOf(r, 'Sécurité sociale - Maladie Maternité Invalidité Décès', 13);
    rateOf(r, 'Allocations familiales', 5.25);
    expect(flagged(r, 'MALADIE')).toBe(false);
    expect(flagged(r, 'ALLOCATIONS_FAMILIALES')).toBe(false);
  });

  it('le taux réduit reste accepté (certaines exonérations)', () => {
    const r = raw();
    rateOf(r, 'Sécurité sociale - Maladie Maternité Invalidité Décès', 7);
    rateOf(r, 'Allocations familiales', 3.45);
    expect(flagged(r, 'MALADIE')).toBe(false);
    expect(flagged(r, 'ALLOCATIONS_FAMILIALES')).toBe(false);
  });

  it('un autre taux est toujours signalé', () => {
    const r = raw();
    rateOf(r, 'Sécurité sociale - Maladie Maternité Invalidité Décès', 10);
    expect(flagged(r, 'MALADIE')).toBe(true);
  });
});
