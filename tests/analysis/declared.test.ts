import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { RawExtraction } from '@shared/extraction';
import { payslipFromRaw } from '@shared/parsing/fromRaw';
import { applyDeclared, parseDeclared, type Declared } from '@shared/parsing/declared';
import { analyzePayslip } from '@shared/analysis/engine';
import { valued } from '@shared/parsing/model';

function base() {
  return payslipFromRaw(
    RawExtraction.parse(
      JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures/ai/clarified-sain.raw.json'), 'utf8')),
    ),
  );
}

/** Salaire de 5 000 € (au-dessus du plafond) avec une ligne FNAL au taux et à la base donnés. */
function withFnal(rate: number, fnalBase: number, declared?: Declared) {
  const p = base();
  p.gross = valued(5000, 0.9);
  const l = p.contributions.find((c) => c.canonical === 'FNAL')!;
  l.base = valued(fnalBase, 0.9);
  l.employer = { rate: valued(rate, 0.9), amount: valued(Math.round(fnalBase * rate) / 100, 0.9) };
  // la fiche d’exemple indique 24 salariés : sans réponse du client, on la rend « inconnue »
  p.employer = { ...p.employer, effectifTranche: 'inconnu' };
  return applyDeclared(p, declared);
}
const fnal = (p: ReturnType<typeof base>) =>
  analyzePayslip(p).findings.filter((f) => f.canonical === 'FNAL').map((f) => f.id);

describe('précisions du client', () => {
  it('n’accepte que les valeurs prévues', () => {
    expect(parseDeclared('11-49', 'alsace-moselle')).toEqual({ effectifBand: '11-49', regime: 'alsace-moselle' });
    expect(parseDeclared('beaucoup', 'ailleurs')).toEqual({});
    expect(parseDeclared(null, undefined)).toEqual({});
  });

  it('priment sur la lecture, et ne changent rien sans réponse', () => {
    const p = base();
    expect(applyDeclared(p, {})).toBe(p);
    const q = applyDeclared(p, { effectifBand: 'gte50', regime: 'alsace-moselle' });
    expect(q.employer.effectifTranche).toBe('gte50');
    expect(q.employee.regime).toBe('alsace-moselle');
    expect(applyDeclared(p, { effectifBand: '11-49' }).employer.effectifTranche).toBe('lt50');
  });
});

describe('FNAL selon l’effectif', () => {
  it('moins de 50 : 0,10 % sur la tranche 1 (4 005 €) est juste', () => {
    expect(fnal(withFnal(0.1, 4005, { effectifBand: '11-49' }))).toEqual([]);
  });
  it('moins de 50 avec 0,50 % : signalé', () => {
    expect(fnal(withFnal(0.5, 4005, { effectifBand: '11-49' }))).toContain('taux:FNAL:employer');
  });
  it('50 et plus : 0,50 % sur la totalité est juste', () => {
    expect(fnal(withFnal(0.5, 5000, { effectifBand: 'gte50' }))).toEqual([]);
  });
  it('50 et plus avec une base plafonnée : base à vérifier', () => {
    expect(fnal(withFnal(0.5, 4005, { effectifBand: 'gte50' }))).toContain('assiette:FNAL');
  });
  it('effectif inconnu : ni taux ni base ne sont contestés (avant : fausse alerte au-dessus du plafond)', () => {
    expect(fnal(withFnal(0.1, 4005))).toEqual([]);
    expect(fnal(withFnal(0.5, 5000))).toEqual([]);
  });
});

describe('Alsace-Moselle', () => {
  const alsaceLine = () => {
    const p = base();
    p.contributions.push({
      label: 'Cotisation maladie Alsace-Moselle',
      canonical: 'MALADIE_ALSACE_MOSELLE',
      category: 'SANTE',
      base: valued(3488.46, 0.9),
      employee: { rate: valued(1.3, 0.9), amount: valued(45.35, 0.9) },
    });
    return p;
  };

  it('« non » alors que le bulletin a la ligne locale : à vérifier, sans accuser', () => {
    const f = analyzePayslip(applyDeclared(alsaceLine(), { regime: 'general' })).findings.find(
      (x) => x.code === 'DECLARATION_DIFFERENTE',
    );
    expect(f?.severity).toBe('avertissement');
  });

  it('« oui » sans la ligne locale : la cotisation manquante est signalée', () => {
    const r = analyzePayslip(applyDeclared(base(), { regime: 'alsace-moselle' }));
    expect(r.findings.some((x) => x.code === 'COTISATION_MANQUANTE' && x.canonical === 'MALADIE_ALSACE_MOSELLE')).toBe(true);
  });

  it('« oui » avec la ligne locale : rien à signaler à ce sujet', () => {
    const r = analyzePayslip(applyDeclared(alsaceLine(), { regime: 'alsace-moselle' }));
    expect(r.findings.some((x) => x.code === 'DECLARATION_DIFFERENTE')).toBe(false);
  });

  it('sans réponse : comportement habituel', () => {
    const r = analyzePayslip(alsaceLine());
    expect(r.findings.some((x) => x.code === 'DECLARATION_DIFFERENTE')).toBe(false);
  });
});
