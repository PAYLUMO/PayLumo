import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { RawExtraction } from '@shared/extraction';
import { payslipFromRaw } from '@shared/parsing/fromRaw';
import { analyzePayslip } from '@shared/analysis/engine';
import { composeGross } from '@shared/analysis/grossComposition';

type Item = RawExtraction['grossItems'][number];

function base() {
  const raw = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/ai/clarified-sain.raw.json'), 'utf8'));
  return RawExtraction.parse(raw);
}

/** Bulletin sain (brut 3 488,46 € = somme des 3 lignes) + lignes supplémentaires. */
function withItems(...extra: Partial<Item>[]) {
  const raw = base();
  for (const e of extra) {
    raw.grossItems.push({ label: 'x', kind: 'autre', base: null, rate: null, amount: 0, unit: 'euros', ...e });
  }
  return payslipFromRaw(raw);
}

const brutFinding = (p: ReturnType<typeof payslipFromRaw>) =>
  analyzePayslip(p).findings.find((f) => f.code === 'BRUT_INCOHERENT');

describe('composeGross — cas sain', () => {
  it('somme = brut : cohérent, aucune ligne écartée', () => {
    const c = composeGross(withItems());
    expect(c.coherent).toBe(true);
    expect(c.lines.every((l) => l.counted)).toBe(true);
    expect(c.hint).toBeNull();
  });
});

describe('nombres qui ne sont pas des euros (forfait jours 216…)', () => {
  it('unité déclarée « jours » par le modèle : la ligne n’est jamais conservée', () => {
    // Quel que soit son libellé : c'est l'unité déclarée qui tranche.
    const p = withItems({ label: 'Information salariale', amount: 216, unit: 'jours' });
    expect(p.grossItems.some((g) => g.label === 'Information salariale')).toBe(false);
    expect(brutFinding(p)).toBeUndefined();
  });

  it.each(['heures', 'autre'] as const)('unité « %s » : écartée', (unit) => {
    const p = withItems({ label: 'Repère', amount: 151.67, unit });
    expect(p.grossItems.some((g) => g.label === 'Repère')).toBe(false);
  });

  it.each([
    'FORFAIT JOURS',
    'Forfait annuel en jours',
    'Convention de forfait : jours annuels',
    'Jours de forfait',
    'Nombre de jours travaillés',
    'Nb jours',
  ])('même déclarée « euros », « %s » est écartée par son libellé', (label) => {
    const p = withItems({ label, amount: 216 });
    expect(p.grossItems.some((g) => g.label === label)).toBe(false);
    expect(brutFinding(p)).toBeUndefined();
  });

  it('vrais forfaits en euros : conservés', () => {
    for (const label of ['Forfait mobilités durables', 'Forfait télétravail', 'Forfait panier repas']) {
      const p = withItems({ label, amount: 50 });
      expect(p.grossItems.some((g) => g.label === label)).toBe(true);
    }
  });

  it('le nombre de jours du forfait a sa propre place et n’est pas un montant', () => {
    const raw = base();
    raw.employee.forfaitJours = 216;
    const p = payslipFromRaw(raw);
    expect(p.employee.forfaitJours).toBe(216);
    expect(p.grossItems.reduce((s, g) => s + g.amount.value, 0)).toBeCloseTo(3488.46, 2);
  });
});

describe('réconciliation arithmétique (libellé inconnu du filtre)', () => {
  it('écart exact + libellé évoquant un repère : ligne écartée du total, mais affichée', () => {
    // « Jours annuels » : ni forfait+jours, ni quantité reconnus par les filtres de libellé
    const p = withItems({ label: 'Jours annuels', amount: 216 });
    expect(p.grossItems.some((g) => g.label === 'Jours annuels')).toBe(true); // affichée

    const c = composeGross(p);
    const line = c.lines.find((l) => l.item.label === 'Jours annuels')!;
    expect(line.counted).toBe(false);
    expect(line.reason).toBe('ecart_exact');
    expect(c.coherent).toBe(true);
    expect(brutFinding(p)).toBeUndefined();
  });

  it('écart exact mais libellé sans indice : PAS écartée d’office (ce pourrait être une vraie omission)', () => {
    const p = withItems({ label: 'Prime exceptionnelle', amount: 216 });
    const c = composeGross(p);
    expect(c.lines.every((l) => l.counted)).toBe(true);
    expect(c.coherent).toBe(false);
    expect(c.hint?.items.map((i) => i.label)).toEqual(['Prime exceptionnelle']);

    // … mais le constat le dit clairement, sans prétendre à un gain en euros
    const f = brutFinding(p)!;
    expect(f.detail).toContain('correspond exactement à la ligne « Prime exceptionnelle »');
    expect(f.impactEuro).toBeUndefined();
  });

  it('un vrai forfait en euros égal à l’écart n’est pas pris pour un repère', () => {
    const p = withItems({ label: 'Forfait mobilités durables', amount: 216 });
    const c = composeGross(p);
    expect(c.lines.every((l) => l.counted)).toBe(true);
    expect(c.hint?.items).toHaveLength(1);
  });

  it('ambiguïté (deux lignes candidates pour le même écart) : on ne choisit pas au hasard', () => {
    // brut du bulletin = détail + 216 ; deux lignes de 216 pourraient chacune être « l'intruse »
    const raw = base();
    raw.gross = 3488.46 + 216;
    raw.grossItems.push(
      { label: 'Jours annuels', kind: 'autre', base: null, rate: null, amount: 216, unit: 'euros' },
      { label: 'Jours de référence', kind: 'autre', base: null, rate: null, amount: 216, unit: 'euros' },
    );
    const c = composeGross(payslipFromRaw(raw));
    expect(c.lines.every((l) => l.counted)).toBe(true);
    expect(c.hint).toBeNull();
    expect(c.coherent).toBe(false);
  });

  it('deux repères cumulés expliquent l’écart (taille 2) : tous deux écartés', () => {
    const p = withItems({ label: 'Jours annuels', amount: 216 }, { label: 'Jours de référence', amount: 20 });
    const c = composeGross(p);
    expect(c.lines.filter((l) => l.reason === 'ecart_exact')).toHaveLength(2);
    expect(c.coherent).toBe(true);
  });

  it('somme inférieure au brut : on n’écarte jamais rien', () => {
    const raw = base();
    raw.gross = 3700; // brut supérieur au détail
    const c = composeGross(payslipFromRaw(raw));
    expect(c.lines.every((l) => l.counted)).toBe(true);
    expect(c.coherent).toBe(false);
    expect(c.hint).toBeNull();
  });

  it('écart sans explication : constat « à vérifier », jamais une « anomalie » chiffrée', () => {
    const raw = base();
    raw.gross = 3400;
    const f = brutFinding(payslipFromRaw(raw))!;
    expect(f.severity).toBe('avertissement');
    expect(f.impactEuro).toBeUndefined();
  });
});
