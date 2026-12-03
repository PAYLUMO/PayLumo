import { describe, it, expect } from 'vitest';
import { maskPersonal } from '@/features/import/docText';

describe('« autre document » : masquage avant envoi', () => {
  it('masque un n° de sécurité sociale et garde le reste', () => {
    expect(maskPersonal('N° SS : 1 84 12 75 116 001 42 - prime 3 %')).toBe('N° SS : [masqué] - prime 3 %');
  });
  it('ne touche pas à un barème', () => {
    expect(maskPersonal('A1 : 20 800 € A2 : 23 000 €')).toBe('A1 : 20 800 € A2 : 23 000 €');
  });
});
