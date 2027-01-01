/**
 * Prix des offres, en CENTIMES. Source unique : l'affichage (`offers.ts`) et le
 * paiement (serveur) partent d'ici — le montant n'est jamais fourni par le navigateur.
 */
export type OfferId = 'essentiel' | 'complet';

export const PRICE_CENTS: Record<OfferId, number> = { essentiel: 199, complet: 499 };

/** Passer d'une analyse Essentiel déjà payée à l'analyse Complète : l'écart entre les deux. */
export const UPGRADE_CENTS = PRICE_CENTS.complet - PRICE_CENTS.essentiel;

/** Ce qui peut être payé : une offre, ou le complément d'une analyse déjà faite. */
export type CheckoutItem = OfferId | 'upgrade';
export const itemCents = (item: CheckoutItem): number => (item === 'upgrade' ? UPGRADE_CENTS : PRICE_CENTS[item]);

export const isOfferId = (v: unknown): v is OfferId => v === 'essentiel' || v === 'complet';
