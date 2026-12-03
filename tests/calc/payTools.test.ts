import { describe, it, expect } from 'vitest';
import { overtimePay, partialMonthPay, thirteenthMonth } from '@shared/calc/payTools';

describe('heures supplémentaires', () => {
  it('8 h à +25 % et 2 h à +50 % pour 12 € de l’heure', () => {
    expect(overtimePay(12, 8, 2)).toEqual({ at25: 120, at50: 36, total: 156 });
  });
});

describe('mois incomplet', () => {
  it('arrivée le 15 juin 2026 : 12 jours sur 22', () => {
    expect(partialMonthPay(2200, '2026-06-15', '2026-06-30')).toEqual({ worked: 12, total: 22, amount: 1200 });
  });
  it('dates inversées ou sur deux mois : pas de calcul', () => {
    expect(partialMonthPay(2200, '2026-06-20', '2026-06-10')).toBeNull();
    expect(partialMonthPay(2200, '2026-06-20', '2026-07-10')).toBeNull();
  });
});

describe('13e mois en jours calendaires', () => {
  it('année complète', () => {
    expect(thirteenthMonth(2000, 2026, '2026-01-01', '2026-12-31', 0)!.amount).toBe(2000);
  });
  it('arrivée au 1er juillet : 184 jours sur 365', () => {
    expect(thirteenthMonth(3650, 2026, '2026-07-01', '2026-12-31', 0)!.amount).toBe(1840);
  });
  it('les absences non payées sont déduites', () => {
    expect(thirteenthMonth(3650, 2026, '2026-01-01', '2026-12-31', 10)!.amount).toBe(3550);
  });
  it('année bissextile', () => {
    expect(thirteenthMonth(100, 2028, '2028-01-01', '2028-12-31', 0)!.yearDays).toBe(366);
  });
});
