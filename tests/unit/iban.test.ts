import { describe, expect, it } from 'vitest';
import { findIban } from '@/features/import/iban';

// numéros entièrement fictifs
describe('détection de l’IBAN', () => {
  it('collé ou par groupes de 4', () => {
    expect(findIban('Virement FR7600000000000000000000000 BIC').map((m) => m.text)).toEqual(['FR7600000000000000000000000']);
    expect(findIban('IBAN : FR76 0000 0000 0000 0000 0000 000')).toHaveLength(1);
  });
  it('pas de faux positif sur un SIRET, un code ou des montants', () => {
    expect(findIban('SIRET 00000000000000 URSSAF 000000000000000000 FR 1 234,56')).toEqual([]);
  });
});
