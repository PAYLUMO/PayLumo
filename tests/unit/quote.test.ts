import { describe, it, expect } from 'vitest';
import { quoteInText } from '@shared/analysis/documentReview';

// textes INVENTÉS
const TEXT = 'Barème des trajets. Zone 1 : 0 - 10 km 2,15 € Zone 2 : 10 - 20 km 3,35 € Le personnel est concerné.';

describe('preuve par citation', () => {
  it('accepte une ligne de barème courte, recopiée exactement', () => {
    expect(quoteInText('Zone 2 : 10-20 km 3,35 €', TEXT)).toBe(true);
  });

  it('refuse une ligne de barème dont le montant n’est pas dans le texte', () => {
    expect(quoteInText('Zone 2 : 10-20 km 9,99 €', TEXT)).toBe(false);
  });

  it('refuse une citation courte sans chiffres', () => {
    expect(quoteInText('le personnel est', TEXT)).toBe(false);
  });
});
