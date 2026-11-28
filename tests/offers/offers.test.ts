import { describe, it, expect } from 'vitest';
import { OFFER_LIST, OFFERS, PAYMENT_NOTICE } from '@/features/offers/offers';
import { MAX_PACK_BULLETINS } from '@shared/analysis/annualReport';

describe('offres annoncées', () => {
  it('les prix décidés', () => {
    expect(OFFER_LIST.map((o) => [o.id, o.price])).toEqual([
      ['essentiel', 1.99],
      ['complet', 4.99],
      ['pack', 19.99],
    ]);
  });

  it('une seule offre « Recommandé » : le Complet', () => {
    expect(OFFER_LIST.filter((o) => o.recommended).map((o) => o.id)).toEqual(['complet']);
  });

  it('chaque offre garde une raison d’être : le pack reste plus cher qu’un bulletin Complet', () => {
    expect(OFFERS.essentiel.price).toBeLessThan(OFFERS.complet.price);
    expect(OFFERS.complet.price).toBeLessThan(OFFERS.pack.price);
  });

  it('le pack annonce la même limite que celle que l’application applique', () => {
    expect(OFFERS.pack.unit).toContain(String(MAX_PACK_BULLETINS));
  });

  it('tant qu’il n’y a pas de paiement, le dire clairement', () => {
    expect(PAYMENT_NOTICE).toMatch(/aucune somme n’est débitée/);
    expect(PAYMENT_NOTICE).toMatch(/code d’accès/);
  });

  it('aucune promesse que l’application ne tient pas', () => {
    const text = OFFER_LIST.flatMap((o) => [o.pitch, ...o.features]).join(' ');
    // la convention n'est pas récupérée toute seule, et le cumul n'est pas un « dû »
    expect(text).not.toMatch(/automatique/i);
    expect(text).not.toMatch(/total (potentiellement )?dû/i);
    expect(OFFERS.complet.features.join(' ')).toMatch(/PDF de votre convention/);
  });
});
