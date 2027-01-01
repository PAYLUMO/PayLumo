/**
 * Paiement Stripe. Principe : la somme est d'abord RÉSERVÉE sur la carte
 * (autorisation), puis débitée seulement si l'analyse a réussi. En cas d'échec,
 * la réservation est annulée ; non utilisée, elle expire d'elle-même (≈ 7 jours).
 *
 * Aucune base de données : l'état fait foi chez Stripe.
 *
 * Clés RÉELLES : seul le paiement ouvre une analyse, aucun code n'est accepté.
 *
 * Clés de TEST : les cartes de test sont publiques. Sur le site en production,
 * le code d'accès reste donc exigé en plus, sinon n'importe qui analyserait
 * gratuitement.
 */

import Stripe from 'stripe';
import { PRICE_CENTS, isOfferId, itemCents, type CheckoutItem } from '../shared/prices.js';

const ITEM_NAME: Record<CheckoutItem, string> = { essentiel: 'Essentiel', complet: 'Complet', upgrade: 'Passage au Complet' };

export interface PaymentConfig {
  enabled: boolean;
  publishableKey: string | null;
  test: boolean;
  /** true : le code d'accès reste obligatoire, même avec un paiement. */
  codeRequired: boolean;
  /** false avec des clés réelles : un code d'accès n'ouvre plus rien. */
  codeAccepted: boolean;
}

export function paymentConfig(env: NodeJS.ProcessEnv = process.env): PaymentConfig {
  // trim : un retour à la ligne collé avec la valeur dans Vercel ne doit rien casser
  const secret = (env.STRIPE_SECRET_KEY ?? '').trim();
  const publishableKey = (env.STRIPE_PUBLISHABLE_KEY ?? '').trim();
  const enabled = secret.length > 0 && publishableKey.length > 0;
  // lu sur la seule clé secrète : une configuration réelle incomplète ne rouvre pas l'accès par code
  const live = /^(sk|rk)_live_/.test(secret);
  const test = !live;
  return {
    enabled,
    publishableKey: enabled ? publishableKey : null,
    test,
    codeRequired: !live && (!enabled || env.VERCEL_ENV === 'production'),
    codeAccepted: !live,
  };
}

let client: Stripe | null = null;
function stripe(): Stripe {
  client ??= new Stripe((process.env.STRIPE_SECRET_KEY ?? '').trim());
  return client;
}
/** Pour les tests uniquement. */
export function setStripeForTests(fake: unknown): void {
  client = fake as Stripe | null;
}

/** Version du texte accepté dans `LaunchWarning`. */
const CONSENT = 'execution-immediate-v1';

export async function createCheckout(
  offer: CheckoutItem,
  /** pour un passage au Complet : le paiement Essentiel d'origine. */
  from?: string,
): Promise<{ id: string; clientSecret: string }> {
  const origin: Record<string, string> = from ? { from } : {};
  const session = await stripe().checkout.sessions.create({
    mode: 'payment',
    ui_mode: 'embedded_page',
    // on reste sur la page : le fichier choisi par le client n'est pas perdu
    redirect_on_completion: 'never',
    // la carte (Apple Pay / Google Pay compris) permet de réserver puis débiter
    allowed_payment_method_types: ['card'],
    locale: 'fr',
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'eur',
          unit_amount: itemCents(offer),
          product_data: { name: `PayLumo — ${ITEM_NAME[offer]} (1 bulletin)` },
        },
      },
    ],
    // trace de la case cochée avant le paiement (exécution immédiate, droit de rétractation)
    metadata: { offer, consent: CONSENT, ...origin },
    payment_intent_data: { capture_method: 'manual', metadata: { offer, consent: CONSENT, ...origin } },
  });
  return { id: session.id, clientSecret: session.client_secret! };
}

export interface HeldPayment {
  intentId: string;
  offer: CheckoutItem;
  amount: number;
  /** passage au Complet : paiement Essentiel d'origine. */
  from?: string;
}

async function retrieveSession(sessionId: unknown): Promise<Stripe.Checkout.Session | null> {
  if (typeof sessionId !== 'string' || !/^cs_[A-Za-z0-9_]{10,200}$/.test(sessionId)) return null;
  try {
    return await stripe().checkout.sessions.retrieve(sessionId, { expand: ['payment_intent'] });
  } catch (err) {
    if ((err as { code?: string }).code === 'resource_missing') return null;
    throw err;
  }
}

/** Un Essentiel réellement débité, pas encore complété. Rend l'identifiant du paiement, sinon null. */
export async function findUpgradable(sessionId: unknown): Promise<string | null> {
  const intent = (await retrieveSession(sessionId))?.payment_intent;
  if (!intent || typeof intent === 'string' || intent.status !== 'succeeded') return null;
  if (intent.amount_received !== PRICE_CENTS.essentiel || intent.metadata?.upgraded === 'oui') return null;
  return intent.id;
}

/** Un seul passage au Complet par analyse. Ne lève jamais : le client a déjà sa comparaison. */
export async function markUpgraded(intentId: string): Promise<void> {
  try {
    await stripe().paymentIntents.update(intentId, { metadata: { upgraded: 'oui' } });
  } catch (err) {
    console.error('[paiement] marquage impossible:', err instanceof Error ? err.message : err);
  }
}

/** La réservation liée à une session de paiement, si elle est encore utilisable. */
export async function findHeldPayment(sessionId: unknown): Promise<HeldPayment | null> {
  const session = await retrieveSession(sessionId);
  if (!session) return null;
  const intent = session.payment_intent;
  const offer = session.metadata?.offer;
  // « requires_capture » : réservé, ni encore débité ni annulé
  if (!intent || typeof intent === 'string' || intent.status !== 'requires_capture') return null;
  if (!(isOfferId(offer) || offer === 'upgrade') || intent.amount_capturable < itemCents(offer)) return null;
  return { intentId: intent.id, offer, amount: itemCents(offer), from: session.metadata?.from };
}

export async function capturePayment(intentId: string, amount: number): Promise<void> {
  await stripe().paymentIntents.capture(intentId, { amount_to_capture: amount });
}

/** Annule la réservation. Ne lève jamais : au pire elle expire seule. */
export async function releasePayment(intentId: string): Promise<void> {
  try {
    await stripe().paymentIntents.cancel(intentId);
  } catch (err) {
    console.error('[paiement] annulation impossible:', err instanceof Error ? err.message : err);
  }
}
