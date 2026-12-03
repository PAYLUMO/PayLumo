import { describe, it, expect } from 'vitest';
import {
  documentsForOffer,
  OFFER_LIST,
  OFFERS,
  PAYMENT_NOTICE,
  singleOfferFromParam,
} from '@/features/offers/offers';

describe('offres annoncées', () => {
  it('les prix décidés', () => {
    expect(OFFER_LIST.map((o) => [o.id, o.price])).toEqual([
      ['essentiel', 1.99],
      ['complet', 4.99],
    ]);
  });

  it('une seule offre « Recommandé » : le Complet', () => {
    expect(OFFER_LIST.filter((o) => o.recommended).map((o) => o.id)).toEqual(['complet']);
  });

  it('le Complet est plus cher que l’Essentiel', () => {
    expect(OFFERS.essentiel.price).toBeLessThan(OFFERS.complet.price);
  });

  it('tant qu’il n’y a pas de paiement, le dire clairement', () => {
    expect(PAYMENT_NOTICE).toMatch(/aucune somme n’est débitée/);
    expect(PAYMENT_NOTICE).toMatch(/code d’accès/);
  });

  it('le bouton de l’accueil arrive sur la page d’import avec la bonne offre cochée', () => {
    for (const id of ['essentiel', 'complet'] as const) {
      const url = new URL(OFFERS[id].cta.to, 'https://exemple.test');
      expect(url.pathname).toBe('/analyser');
      expect(singleOfferFromParam(url.searchParams.get('offre'))).toBe(id);
    }
  });

  it('sans choix (ou avec une adresse inconnue), aucune offre n’est cochée d’avance', () => {
    for (const value of [null, '', 'pack', 'premium']) expect(singleOfferFromParam(value)).toBeNull();
  });

  it('seul le Complet envoie les textes joints', () => {
    const docs = ['convention', 'accord'];
    expect(documentsForOffer('complet', docs)).toEqual(docs);
    expect(documentsForOffer('essentiel', docs)).toEqual([]);
    expect(documentsForOffer(null, docs)).toEqual([]);
  });

  it('aucune promesse que l’application ne tient pas', () => {
    const text = OFFER_LIST.flatMap((o) => [o.pitch, ...o.features]).join(' ');
    // la convention n'est pas récupérée toute seule
    expect(text).not.toMatch(/automatique/i);
    // formule jugée mauvaise : on nomme la convention et l'accord
    expect(text).not.toMatch(/vos textes/i);
    expect(OFFERS.complet.features.join(' ')).toMatch(/PDF de votre convention/);
  });
});
