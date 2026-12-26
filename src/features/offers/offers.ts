/**
 * Les offres présentées sur le site. Les montants viennent de `shared/prices.ts`,
 * que le serveur utilise aussi pour le paiement. Sans clés Stripe, les prix sont
 * seulement annoncés et l'analyse passe par le code d'accès.
 *
 * Chaque argument doit correspondre à une fonction réelle de l'application. En
 * particulier, la convention collective n'est comparée au bulletin que si son
 * PDF est joint : l'application ne va pas chercher le texte elle-même.
 */

import { PRICE_CENTS, type OfferId } from '@shared/prices';

export type { OfferId };

/** Offre demandée par l'adresse (`/analyser?offre=complet`), sinon aucune. */
export function singleOfferFromParam(value: string | null): OfferId | null {
  return value === 'essentiel' || value === 'complet' ? value : null;
}

/** Seul le Complet compare le bulletin aux textes joints. */
export function documentsForOffer<T>(offer: OfferId | null, documents: T[]): T[] {
  return offer === 'complet' ? documents : [];
}

export interface Offer {
  id: OfferId;
  name: string;
  /** prix annoncé, en euros. */
  price: number;
  /** ce que couvre ce prix. */
  unit: string;
  pitch: string;
  features: string[];
  cta: { label: string; to: string };
  recommended?: boolean;
}

/** Phase de test du paiement (clés de test) : aucune somme réelle n'est débitée. */
export const PAYMENT_TEST_NOTICE =
  'Phase de test : le paiement est simulé, aucune somme réelle n’est débitée.';

/** Tant que le paiement n'est pas activé sur le site. */
export const PAYMENT_NOTICE =
  'Paiement bientôt disponible : aucune somme n’est débitée aujourd’hui. Pour l’instant, les analyses se débloquent avec un code d’accès.';

export const OFFERS: Record<OfferId, Offer> = {
  essentiel: {
    id: 'essentiel',
    name: 'Essentiel',
    price: PRICE_CENTS.essentiel / 100,
    unit: '1 bulletin',
    pitch: 'Comprendre et contrôler votre mois.',
    features: [
      'Taux de cotisations comparés au barème légal en vigueur',
      'SMIC, calculs et passage du brut au net contrôlés',
      'Chaque ligne expliquée simplement',
      'Net imposable et repères pour vos déclarations',
    ],
    cta: { label: 'Analyser un bulletin', to: '/analyser?offre=essentiel' },
  },
  complet: {
    id: 'complet',
    name: 'Complet',
    price: PRICE_CENTS.complet / 100,
    unit: '1 bulletin',
    pitch: 'Vérifier votre mois avec votre convention collective.',
    features: [
      'Tout l’Essentiel',
      'Comparaison avec le PDF de votre convention collective : minima, primes, 13ᵉ mois, majorations, selon ce qu’elle prévoit',
      'Accord d’entreprise facultatif : sans lui, la comparaison se fait avec la convention seule',
      'Un autre document utile en option, par exemple le dernier barème des salaires',
      'Chaque constat cite le passage concerné',
    ],
    cta: { label: 'Analyser avec ma convention', to: '/analyser?offre=complet' },
    recommended: true,
  },
};

export const OFFER_LIST: Offer[] = [OFFERS.essentiel, OFFERS.complet];
