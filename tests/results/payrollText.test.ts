import { describe, it, expect } from 'vitest';
import { payrollMessage } from '@/features/results/payrollText';
import type { StoredAnalysis } from '@shared/analysis/types';

const analysis = (findings: object[], observations: object[] = []) =>
  ({
    payslip: { period: { value: { month: 6, year: 2026 } } },
    result: { findings },
    documentReview: { observations },
  }) as unknown as StoredAnalysis;

const finding = { severity: 'erreur', title: 'Taux à vérifier', expected: '6,90 %', found: '7,30 %', impactEuro: 13.95 };

describe('message au service paie', () => {
  it('liste les points sans réclamer de somme ni accuser', () => {
    const m = payrollMessage(analysis([finding]))!;
    expect(m).toContain('juin 2026');
    expect(m).toContain('1. Taux à vérifier (attendu d’après le calcul : 6,90 % ; lu sur le bulletin : 7,30 %)');
    expect(m).not.toMatch(/13,95|erreur de votre|vous me devez|remboursement/i);
  });

  it('reprend les points tirés des documents, pas les conformes', () => {
    const base = { topic: 'Prime', source: 'convention', quote: 'La prime est de 3 %.', reference: 'art. 4', bulletinLine: null };
    const m = payrollMessage(analysis([], [{ ...base, verdict: 'a_verifier' }, { ...base, topic: 'Congés', verdict: 'conforme' }]))!;
    expect(m).toContain('convention collective, art. 4');
    expect(m).not.toContain('Congés');
  });

  it('rien à signaler (ou simples remarques) : pas de message', () => {
    expect(payrollMessage(analysis([{ ...finding, severity: 'info' }]))).toBeNull();
  });
});
