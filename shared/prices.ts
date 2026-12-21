/**
 * Prix des offres, en CENTIMES. Source unique : l'affichage (`offers.ts`) et le
 * paiement (serveur) partent d'ici — le montant n'est jamais fourni par le navigateur.
 */
export type OfferId = 'essentiel' | 'complet';

export const PRICE_CENTS: Record<OfferId, number> = { essentiel: 199, complet: 499 };

export const isOfferId = (v: unknown): v is OfferId => v === 'essentiel' || v === 'complet';
