import { describe, it, expect } from 'vitest';
import type { DocObservation } from '@shared/extraction';
import {
  MAX_CONFORMES,
  MAX_OBSERVATIONS,
  quoteInText,
  sanitizeReview,
  type ReviewDocument,
} from '@shared/analysis/documentReview';

const CONVENTION_TEXT = `
[page 12]
Article 3.2 - Prime d'ancienneté
Les salariés bénéficient d'une prime d'ancien-
neté égale à 3 % du salaire minimum conventionnel après 3 ans de présence,
puis 1 % par année supplémentaire.
`;

const docs: ReviewDocument[] = [
  { kind: 'convention', fileName: 'ccn.pdf', text: CONVENTION_TEXT, truncated: false },
];

function obs(over: Partial<DocObservation> = {}): DocObservation {
  return {
    verdict: 'ecart',
    topic: 'Prime d’ancienneté',
    bulletinLine: 'Prime d’ancienneté',
    onPayslip: '150,00 €',
    expected: null,
    source: 'convention',
    reference: 'Article 3.2',
    quote: 'prime d’ancienneté égale à 3 % du salaire minimum conventionnel après 3 ans de présence',
    explanation: 'x',
    ...over,
  };
}

describe('quoteInText', () => {
  it('retrouve une citation malgré les sauts de ligne, césures, casse et apostrophes', () => {
    expect(
      quoteInText(
        "PRIME D'ANCIENNETÉ égale à 3 % du salaire minimum conventionnel après 3 ans",
        CONVENTION_TEXT,
      ),
    ).toBe(true);
  });

  it('refuse une citation absente du texte', () => {
    expect(quoteInText('prime d’ancienneté égale à 5 % du salaire minimum conventionnel', CONVENTION_TEXT)).toBe(false);
  });

  it('refuse une citation trop courte pour prouver quoi que ce soit', () => {
    expect(quoteInText('prime', CONVENTION_TEXT)).toBe(false);
    expect(quoteInText('', CONVENTION_TEXT)).toBe(false);
  });

  it('points de suspension : chaque segment doit exister, dans l’ordre', () => {
    expect(
      quoteInText('prime d’ancienneté égale à 3 % […] puis 1 % par année supplémentaire', CONVENTION_TEXT),
    ).toBe(true);
    // ordre inversé : le second segment précède le premier dans le texte
    expect(
      quoteInText('puis 1 % par année supplémentaire … prime d’ancienneté égale à 3 %', CONVENTION_TEXT),
    ).toBe(false);
  });
});

describe('sanitizeReview', () => {
  it('garde un constat dont la citation figure dans le bon document', () => {
    const { observations, discarded } = sanitizeReview([obs()], docs);
    expect(observations).toHaveLength(1);
    expect(discarded).toBe(0);
  });

  it('écarte un constat à citation inventée (article qui n’existe pas)', () => {
    const { observations, discarded } = sanitizeReview(
      [obs({ quote: 'les salariés perçoivent une prime de fin d’année équivalente à un mois de salaire' })],
      docs,
    );
    expect(observations).toEqual([]);
    expect(discarded).toBe(1);
  });

  it('écarte un constat attribué à un document qui n’a pas été fourni', () => {
    const { observations, discarded } = sanitizeReview([obs({ source: 'accord' })], docs);
    expect(observations).toEqual([]);
    expect(discarded).toBe(1);
  });

  it('une citation vraie pour la convention n’est pas validée par l’accord', () => {
    const both: ReviewDocument[] = [
      ...docs,
      { kind: 'accord', fileName: 'accord.pdf', text: 'Texte sans rapport avec la prime.', truncated: false },
    ];
    const { observations } = sanitizeReview([obs({ source: 'accord' })], both);
    expect(observations).toEqual([]);
  });

  it('trie les écarts avant les points à vérifier, puis les conformes', () => {
    const { observations } = sanitizeReview(
      [obs({ verdict: 'conforme', topic: 'C' }), obs({ verdict: 'a_verifier', topic: 'V' }), obs({ verdict: 'ecart', topic: 'E' })],
      docs,
    );
    expect(observations.map((o) => o.topic)).toEqual(['E', 'V', 'C']);
  });

  it(`limite à ${MAX_CONFORMES} conformes et ${MAX_OBSERVATIONS} constats au total`, () => {
    const conformes = Array.from({ length: 6 }, (_, i) => obs({ verdict: 'conforme', topic: `c${i}` }));
    expect(sanitizeReview(conformes, docs).observations).toHaveLength(MAX_CONFORMES);

    const ecarts = Array.from({ length: 20 }, (_, i) => obs({ verdict: 'ecart', topic: `e${i}` }));
    expect(sanitizeReview(ecarts, docs).observations).toHaveLength(MAX_OBSERVATIONS);
  });
});
