/**
 * Les offres présentées sur le site. Le paiement n'existe pas encore : les prix
 * sont ANNONCÉS, rien n'est débité, et l'analyse passe par le code d'accès.
 * Source unique des prix : le futur paiement devra partir d'ici.
 *
 * Chaque argument doit correspondre à une fonction réelle de l'application. En
 * particulier, la convention collective n'est comparée au bulletin que si son
 * PDF est joint : l'application ne va pas chercher le texte elle-même.
 */

import { MAX_PACK_BULLETINS } from '@shared/analysis/annualReport';

export type OfferId = 'essentiel' | 'complet' | 'pack';
/** Les offres qui portent sur un seul bulletin (le pack a sa propre page). */
export type SingleOfferId = Exclude<OfferId, 'pack'>;

/** Offre demandée par l'adresse (`/analyser?offre=complet`), sinon aucune. */
export function singleOfferFromParam(value: string | null): SingleOfferId | null {
  return value === 'essentiel' || value === 'complet' ? value : null;
}

/** Seul le Complet compare le bulletin aux textes joints. */
export function documentsForOffer<T>(offer: SingleOfferId | null, documents: T[]): T[] {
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

export const PAYMENT_NOTICE =
  'Paiement bientôt disponible : aucune somme n’est débitée aujourd’hui. Pour l’instant, les analyses se débloquent avec un code d’accès.';

export const OFFERS: Record<OfferId, Offer> = {
  essentiel: {
    id: 'essentiel',
    name: 'Essentiel',
    price: 1.99,
    unit: '1 bulletin',
    pitch: 'Comprendre et contrôler votre mois.',
    features: [
      'Taux de cotisations comparés au barème légal 2026',
      'SMIC, calculs et passage du brut au net contrôlés',
      'Chaque ligne expliquée simplement',
      'Net imposable et repères pour vos déclarations',
    ],
    cta: { label: 'Analyser un bulletin', to: '/analyser?offre=essentiel' },
  },
  complet: {
    id: 'complet',
    name: 'Complet',
    price: 4.99,
    unit: '1 bulletin',
    pitch: 'Vérifier votre mois avec votre convention collective.',
    features: [
      'Tout l’Essentiel',
      'Comparaison avec le PDF de votre convention collective : minima, primes, 13ᵉ mois, majorations, selon ce qu’elle prévoit',
      'Accord d’entreprise facultatif : sans lui, la comparaison se fait avec la convention seule',
      'Chaque constat cite le passage concerné',
    ],
    cta: { label: 'Analyser avec ma convention', to: '/analyser?offre=complet' },
    recommended: true,
  },
  pack: {
    id: 'pack',
    name: 'Pack annuel',
    price: 19.99,
    unit: `jusqu’à ${MAX_PACK_BULLETINS} bulletins`,
    pitch: 'Repérer ce qui revient d’un mois à l’autre.',
    features: [
      'Chaque bulletin analysé, avec votre convention et votre accord si vous les joignez',
      'Les écarts qui se répètent sur plusieurs mois',
      'L’évolution de votre salaire, mois par mois',
      'Le cumul des écarts chiffrés, à vérifier : ce n’est pas un montant dû',
    ],
    cta: { label: 'Préparer mon pack', to: '/pack-annuel' },
  },
};

export const OFFER_LIST: Offer[] = [OFFERS.essentiel, OFFERS.complet, OFFERS.pack];
