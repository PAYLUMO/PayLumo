/**
 * Offres de l'analyse approfondie (relue par une personne). Source unique des
 * prix : la page de vente, la carte d'accueil et les conditions s'en servent.
 *
 * Le paiement passe par des liens de paiement Stripe (« Payment Links ») créés
 * dans le tableau de bord Stripe et fournis par variables d'environnement —
 * aucune clé ni logique de paiement dans le code. Sans lien configuré, l'offre
 * s'affiche mais n'est pas achetable.
 */

export type DeepOfferId = 'solo' | 'trio' | 'annual';

export interface DeepOffer {
  id: DeepOfferId;
  bulletins: number;
  priceCents: number;
}

export const DEEP_OFFERS: readonly DeepOffer[] = [
  { id: 'solo', bulletins: 1, priceCents: 1999 },
  { id: 'trio', bulletins: 3, priceCents: 4999 },
  { id: 'annual', bulletins: 12, priceCents: 9999 },
];

const UNIT_PRICE_CENTS = DEEP_OFFERS[0].priceCents;

export function priceEuros(offer: DeepOffer): number {
  return offer.priceCents / 100;
}

/** Prix moyen par bulletin, en euros (arrondi au centime). */
export function perBulletinEuros(offer: DeepOffer): number {
  return Math.round(offer.priceCents / offer.bulletins) / 100;
}

/** Économie par rapport à l'achat à l'unité, en % entier (0 pour l'offre unitaire). */
export function savingsPercent(offer: DeepOffer): number {
  const unitTotal = UNIT_PRICE_CENTS * offer.bulletins;
  return Math.round((1 - offer.priceCents / unitTotal) * 100);
}

/** Le meilleur prix par bulletin parmi les offres. */
export function bestValueOfferId(): DeepOfferId {
  return DEEP_OFFERS.reduce((best, o) => (perBulletinEuros(o) < perBulletinEuros(best) ? o : best)).id;
}

/** Une URL de paiement n'est retenue que si c'est une URL https valide. */
export function checkoutUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Adresse e-mail de réception des documents, si configurée. */
export function contactEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
}

export function offerCheckoutUrl(id: DeepOfferId): string | null {
  const env = import.meta.env;
  switch (id) {
    case 'solo':
      return checkoutUrl(env.VITE_DEEP_LINK_SOLO);
    case 'trio':
      return checkoutUrl(env.VITE_DEEP_LINK_TRIO);
    case 'annual':
      return checkoutUrl(env.VITE_DEEP_LINK_ANNUAL);
  }
}
