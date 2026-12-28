import { describe, expect, it } from 'vitest';
import { cddSettlement, cdiSettlement, leavePay, legalSeverance, noticeMonths, type CdiInput } from '@shared/calc/stc';

const base: CdiInput = {
  motif: 'licenciement', entry: '2023-01-01', letter: '2025-12-31', notice: 'effectue', disabled: false,
  gross12: 24000, gross3: 6000, annualBonus: 0, monthly: 2000, excludedDays: 0, parentalDays: 0,
};
const calc = (o: Partial<CdiInput> = {}) => cdiSettlement({ ...base, ...o })!;

describe('indemnité légale de licenciement', () => {
  it('exemple de service-public : 3 ans 6 mois à 1 500 € = 1 312,50 €', () => {
    expect(legalSeverance(1500, 42)).toBe(1312.5);
  });
  it('au-delà de 10 ans : un tiers de mois', () => {
    expect(legalSeverance(2400, 144)).toBe(7600); // 10 × 600 + 2 × 800
  });
  it('le préavis entre dans l’ancienneté', () => {
    const r = calc();
    expect([r.atLetter, r.notice, r.seniority]).toEqual([36, 2, 38]);
    expect(r.severance).toBe(1583.33);
  });
  it('préavis non fait à la demande du salarié : ni compté ni payé', () => {
    const r = calc({ notice: 'refus' });
    expect([r.seniority, r.noticePay]).toEqual([36, 0]);
  });
  it('préavis dispensé : payé avec les congés payés', () => {
    const r = calc({ notice: 'dispense' });
    expect([r.noticePay, r.noticeHolidays]).toEqual([4000, 400]);
  });
  it('les absences non comptées réduisent l’ancienneté, le parental pour moitié', () => {
    expect(calc({ excludedDays: 91 }).seniority).toBe(34);
    expect(calc({ parentalDays: 182 }).seniority).toBe(34);
  });
  it('salaire de référence : le plus favorable, avec 1/12 de la prime annuelle', () => {
    const r = calc({ gross12: 25200, gross3: 6000, annualBonus: 2400 });
    expect([r.avg12, r.avg3, r.reference]).toEqual([2100, 2200, 2200]);
  });
  it('moins de 8 mois : pas d’indemnité', () => {
    const r = calc({ entry: '2025-06-01' });
    expect([r.eligible, r.severance]).toEqual([false, 0]);
  });
});

describe('inaptitude', () => {
  it('non professionnelle : préavis non payé mais compté', () => {
    const r = calc({ motif: 'inaptitude' });
    expect([r.seniority, r.noticePay, r.severance]).toEqual([38, 0, 1583.33]);
  });
  it('professionnelle : indemnité doublée, somme égale au préavis, sans ancienneté minimale', () => {
    const r = calc({ motif: 'inaptitude-pro', disabled: true });
    expect([r.severance, r.noticePay, r.noticeHolidays]).toEqual([3000, 4000, 0]);
    expect(calc({ motif: 'inaptitude-pro', entry: '2025-06-01' }).severance).toBeGreaterThan(0);
  });
});

describe('rupture conventionnelle', () => {
  it('due dès les premiers mois, sans préavis', () => {
    const r = calc({ motif: 'rupture-conv', entry: '2025-07-01', gross12: 12000 });
    expect([r.seniority, r.severance, r.noticePay]).toEqual([6, 250, 0]);
  });
});

describe('préavis légal', () => {
  it('selon l’ancienneté, doublé dans la limite de 3 mois pour un travailleur handicapé', () => {
    expect([noticeMonths(5, false), noticeMonths(6, false), noticeMonths(24, false)]).toEqual([null, 1, 2]);
    expect([noticeMonths(12, true), noticeMonths(30, true)]).toEqual([2, 3]);
  });
});

describe('congés payés et fin de CDD', () => {
  it('CDI : la plus favorable des deux méthodes', () => {
    const r = leavePay({ remaining: 13, unit: 'ouvrables', monthly: 2000, referenceGross: 26000, acquired: 30 });
    expect([r.maintien, r.dixieme, r.amount]).toEqual([1000, 1126.67, 1126.67]);
  });
  it('exemple de service-public : 18 300 € → précarité 1 830 €, congés 2 013 €', () => {
    expect(cddSettlement(18300, 10, 0)).toEqual({ precarity: 1830, leave: 2013, total: 3843 });
  });
  it('dates inversées : pas de calcul', () => {
    expect(cdiSettlement({ ...base, letter: '2022-01-01' })).toBeNull();
  });
});
