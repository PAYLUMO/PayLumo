import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { grossFromNet, grossFromNetFlat, grossToNet, grossToNetFlat } from '@shared/calc/grossNet';
import { neutralPasRate } from '@shared/data/pasGrid';

const base = { statut: 'non-cadre' as const };

// valeurs attendues recalculées avec le barème 2026 : la date est figée
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-15')); });
afterAll(() => { vi.useRealTimers(); });

describe('grossToNet — cotisations légales 2026', () => {
  it('2 500 € brut non-cadre : valeurs recalculées à la main', () => {
    // retraite base 6,9 % + 0,4 % ; Agirc-Arrco T1 3,15 % ; CEG T1 0,86 % ; CSG/CRDS 9,7 % de 98,25 %
    const r = grossToNet({ ...base, grossMonthly: 2500 });
    expect(r.contributions).toBeCloseTo(521.01, 1);
    expect(r.netBeforeTax).toBeCloseTo(1978.99, 1);
    // net imposable = net avant impôt + CSG non déductible (58,95) + CRDS (12,28)
    expect(r.netTaxable).toBeCloseTo(2050.22, 1);
    // base 2 050 € → tranche « 1 928 – 2 060 € » de la grille = 2,9 %
    expect(r.pasRate).toBe(2.9);
    expect(r.pasIsDefault).toBe(true);
    expect(r.pas).toBeCloseTo(59.46, 1);
    expect(r.netPaid).toBeCloseTo(1919.53, 1);
  });

  it('CET et tranche 2 seulement au-dessus du plafond de la Sécurité sociale', () => {
    const codes = (g: number) => grossToNet({ ...base, grossMonthly: g }).lines.map((l) => l.code);
    expect(codes(3000)).not.toContain('CET');
    expect(codes(3000)).not.toContain('RETRAITE_COMPLEMENTAIRE_T2');
    expect(codes(6000)).toEqual(expect.arrayContaining(['CET', 'RETRAITE_COMPLEMENTAIRE_T2', 'CEG_T2']));
  });

  it('cadre : ajoute l’APEC (0,024 %) et rien d’autre en légal', () => {
    const nc = grossToNet({ ...base, grossMonthly: 2500 });
    const c = grossToNet({ statut: 'cadre', grossMonthly: 2500 });
    expect(c.lines.some((l) => l.code === 'APEC')).toBe(true);
    expect(nc.lines.some((l) => l.code === 'APEC')).toBe(false);
    expect(nc.netBeforeTax - c.netBeforeTax).toBeCloseTo(0.6, 1);
  });

  it('assiette CSG/CRDS : 100 % au-delà de 4 PASS (16 020 €/mois)', () => {
    const csg = grossToNet({ ...base, grossMonthly: 20000 }).lines.find((l) => l.code === 'CSG_DEDUCTIBLE')!;
    expect(csg.base).toBeCloseTo(16020 * 0.9825 + 3980, 1);
  });

  it('mutuelle / prévoyance : réduit net avant impôt ET net imposable du même montant', () => {
    const a = grossToNet({ ...base, grossMonthly: 3000 });
    const b = grossToNet({ ...base, grossMonthly: 3000, otherDeductions: 40 });
    expect(a.netBeforeTax - b.netBeforeTax).toBeCloseTo(40, 2);
    expect(a.netTaxable - b.netTaxable).toBeCloseTo(40, 2);
  });

  it('taux de prélèvement personnalisé : appliqué tel quel au net imposable', () => {
    const r = grossToNet({ ...base, grossMonthly: 3000, pasRate: 7 });
    expect(r.pasIsDefault).toBe(false);
    expect(r.pasRate).toBe(7);
    expect(r.pas).toBeCloseTo((r.netTaxable * 7) / 100, 1);
    expect(grossToNet({ ...base, grossMonthly: 3000, pasRate: 0 }).pas).toBe(0);
  });

  it('brut nul ou négatif : tout à zéro', () => {
    for (const g of [0, -50]) {
      const r = grossToNet({ ...base, grossMonthly: g });
      expect([r.netBeforeTax, r.netPaid, r.pas, r.contributions]).toEqual([0, 0, 0, 0]);
    }
  });

  it('le net avant impôt croît avec le brut (pas de 250 €)', () => {
    let prev = grossToNet({ ...base, grossMonthly: 1000 }).netBeforeTax;
    for (let g = 1250; g <= 12000; g += 250) {
      const n = grossToNet({ ...base, grossMonthly: g }).netBeforeTax;
      expect(n).toBeGreaterThan(prev);
      prev = n;
    }
  });
});

describe('grille du taux par défaut (BOFiP, à compter du 1er mai 2026)', () => {
  it('bornes exactes : borne basse incluse, borne haute exclue', () => {
    expect(neutralPasRate(0)).toBe(0);
    expect(neutralPasRate(1634.99)).toBe(0);
    expect(neutralPasRate(1635)).toBe(0.5);
    expect(neutralPasRate(4018.99)).toBe(11.9);
    expect(neutralPasRate(4019)).toBe(13.8);
    expect(neutralPasRate(55557.99)).toBe(38);
    expect(neutralPasRate(55558)).toBe(43);
  });
});

describe('grossFromNet — aller-retour', () => {
  it('net avant impôt : retrouve le brut d’origine', () => {
    for (const statut of ['non-cadre', 'cadre'] as const) {
      for (const g of [1823.03, 2500, 3123.45, 4500, 7200.8]) {
        const { netBeforeTax } = grossToNet({ statut, grossMonthly: g, otherDeductions: 25 });
        const back = grossFromNet(netBeforeTax, 'beforeTax', { statut, otherDeductions: 25 })!;
        expect(back).toBeCloseTo(g, 1);
      }
    }
  });

  it('net à payer : le brut trouvé atteint la cible, sans la dépasser de plus de quelques centimes', () => {
    for (const g of [1900, 2500, 3300, 5000, 9000]) {
      const { netPaid } = grossToNet({ ...base, grossMonthly: g });
      const back = grossFromNet(netPaid, 'paid', base)!;
      expect(back).toBeLessThanOrEqual(g + 0.01);
      const again = grossToNet({ ...base, grossMonthly: back }).netPaid;
      expect(again).toBeGreaterThanOrEqual(netPaid - 0.02);
      expect(again).toBeLessThan(netPaid + 1);
    }
  });

  it('cibles impossibles : null', () => {
    expect(grossFromNet(0, 'beforeTax', base)).toBeNull();
    expect(grossFromNet(-10, 'paid', base)).toBeNull();
    expect(grossFromNet(1e9, 'beforeTax', base)).toBeNull();
  });
});

describe('grossToNetFlat — taux de charges choisi librement', () => {
  it('22 % de 3 000 € : cotisations = brut × taux, exactement', () => {
    const r = grossToNetFlat({ grossMonthly: 3000, chargeRatePct: 22 });
    expect(r.contributions).toBe(660);
    expect(r.netBeforeTax).toBe(2340);
    // réintégration CSG non déd. (2,4 %) + CRDS (0,5 %) sur l'assiette CSG (98,25 % du brut)
    expect(r.netTaxable).toBeCloseTo(2425.48, 1);
    expect(r.pasRate).toBe(5.3); // grille officielle pour cette base
    expect(r.pasIsDefault).toBe(true);
    expect(r.netPaid).toBeCloseTo(2211.45, 1);
  });

  it('taux extrême (80 %), explicitement autorisé', () => {
    const r = grossToNetFlat({ grossMonthly: 3000, chargeRatePct: 80 });
    expect(r.contributions).toBe(2400);
    expect(r.netBeforeTax).toBe(600);
    expect(r.netPaid).toBeLessThanOrEqual(600);
  });

  it('taux hors bornes [0, 100] : ramené à la borne la plus proche', () => {
    expect(grossToNetFlat({ grossMonthly: 3000, chargeRatePct: 150 }).contributions).toBe(3000);
    expect(grossToNetFlat({ grossMonthly: 3000, chargeRatePct: -10 }).contributions).toBe(0);
  });

  it('mutuelle / prévoyance et taux de PAS personnalisé : comme en calcul détaillé', () => {
    const withOther = grossToNetFlat({ grossMonthly: 3000, chargeRatePct: 22, otherDeductions: 40 });
    expect(withOther.netBeforeTax).toBe(2300);
    expect(withOther.netPaid).toBeCloseTo(2173.57, 1);

    const custom = grossToNetFlat({ grossMonthly: 3000, chargeRatePct: 22, pasRate: 7 });
    expect(custom.pasIsDefault).toBe(false);
    expect(custom.pasRate).toBe(7);
    expect(custom.pas).toBeCloseTo(169.78, 1);
  });

  it('brut nul : tout à zéro, jamais d’erreur', () => {
    const r = grossToNetFlat({ grossMonthly: 0, chargeRatePct: 22 });
    expect([r.contributions, r.netBeforeTax, r.netPaid]).toEqual([0, 0, 0]);
  });
});

describe('grossFromNetFlat — aller-retour à taux de charges choisi', () => {
  it('retrouve le brut d’origine (net avant impôt et net à payer)', () => {
    for (const rate of [10, 22, 45, 80]) {
      for (const g of [1800, 3000, 5200]) {
        const r = grossToNetFlat({ grossMonthly: g, chargeRatePct: rate });
        expect(grossFromNetFlat(r.netBeforeTax, 'beforeTax', { chargeRatePct: rate })).toBeCloseTo(g, 1);
        const backPaid = grossFromNetFlat(r.netPaid, 'paid', { chargeRatePct: rate })!;
        expect(backPaid).toBeLessThanOrEqual(g + 0.01);
      }
    }
  });

  it('cibles impossibles : null', () => {
    expect(grossFromNetFlat(0, 'beforeTax', { chargeRatePct: 22 })).toBeNull();
    expect(grossFromNetFlat(1e9, 'beforeTax', { chargeRatePct: 22 })).toBeNull();
  });
});

describe('calculateur au fil des dates', () => {
  it('2027 : plafond 4 075 € ; nouvelle grille du prélèvement à partir de mars', () => {
    const at = (date: string) => grossToNet({ statut: 'non-cadre', grossMonthly: 6000, date });
    const t1 = (date: string) => at(date).lines.find((l) => l.code === 'VIEILLESSE_PLAFONNEE')!.base;
    expect([t1('2026-12-31'), t1('2027-01-01')]).toEqual([4005, 4075]);
    const zero = (date: string) => grossToNet({ statut: 'non-cadre', grossMonthly: 2100, date }).pasRate;
    expect(zero('2027-03-01')).toBeLessThan(zero('2027-02-28'));
  });
});
