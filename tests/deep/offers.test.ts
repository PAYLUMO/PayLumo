import { describe, it, expect } from 'vitest';
import {
  DEEP_OFFERS,
  bestValueOfferId,
  checkoutUrl,
  contactEmail,
  perBulletinEuros,
  priceEuros,
  savingsPercent,
} from '@/features/deep/offers';

const byId = (id: string) => DEEP_OFFERS.find((o) => o.id === id)!;

describe('offres de l’analyse approfondie', () => {
  it('prix affichés : 19,99 € / 49,99 € / 99,99 € pour 1 / 3 / 12 bulletins', () => {
    expect(DEEP_OFFERS.map((o) => [o.bulletins, priceEuros(o)])).toEqual([
      [1, 19.99],
      [3, 49.99],
      [12, 99.99],
    ]);
  });

  it('prix par bulletin recalculé au centime', () => {
    expect(perBulletinEuros(byId('solo'))).toBe(19.99);
    expect(perBulletinEuros(byId('trio'))).toBe(16.66);
    expect(perBulletinEuros(byId('annual'))).toBe(8.33);
  });

  it('économie par rapport à l’achat à l’unité', () => {
    expect(savingsPercent(byId('solo'))).toBe(0);
    expect(savingsPercent(byId('trio'))).toBe(17); // 49,99 vs 3 × 19,99 = 59,97
    expect(savingsPercent(byId('annual'))).toBe(58); // 99,99 vs 12 × 19,99 = 239,88
  });

  it('le meilleur prix par bulletin est la formule de 12', () => {
    expect(bestValueOfferId()).toBe('annual');
  });
});

describe('checkoutUrl', () => {
  it('accepte uniquement une URL https valide', () => {
    expect(checkoutUrl('https://buy.stripe.com/test_abc123')).toBe('https://buy.stripe.com/test_abc123');
    expect(checkoutUrl('  https://buy.stripe.com/x  ')).toBe('https://buy.stripe.com/x');
  });

  it('refuse le vide, le http, le texte libre et les schémas dangereux', () => {
    for (const bad of [undefined, null, '', '   ', 'http://buy.stripe.com/x', 'buy.stripe.com/x', 'javascript:alert(1)', 42]) {
      expect(checkoutUrl(bad)).toBeNull();
    }
  });
});

describe('contactEmail', () => {
  it('valide une adresse e-mail plausible', () => {
    expect(contactEmail('contact@exemple.fr')).toBe('contact@exemple.fr');
    expect(contactEmail(' contact@exemple.fr ')).toBe('contact@exemple.fr');
  });

  it('refuse le vide et les valeurs mal formées', () => {
    for (const bad of [undefined, '', 'pas-un-mail', 'a@b', 'a b@c.fr']) {
      expect(contactEmail(bad)).toBeNull();
    }
  });
});
