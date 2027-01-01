import type { CheckoutItem } from '@shared/prices';
import { apiUrl, postJson } from '@/lib/api';

export interface PaymentConfig {
  enabled: boolean;
  publishableKey: string | null;
  test: boolean;
  codeRequired: boolean;
  codeAccepted: boolean;
}

/** Sans réponse du serveur : pas de paiement, accès par code comme avant. */
export const NO_PAYMENT: PaymentConfig = { enabled: false, publishableKey: null, test: true, codeRequired: true, codeAccepted: true };

export async function fetchPaymentConfig(): Promise<PaymentConfig> {
  try {
    const res = await fetch(apiUrl('/api/payment-config'));
    if (!res.ok) return NO_PAYMENT;
    const cfg = (await res.json()) as PaymentConfig;
    return typeof cfg.enabled === 'boolean' ? cfg : NO_PAYMENT;
  } catch {
    return NO_PAYMENT;
  }
}

export async function createCheckout(offer: CheckoutItem, from?: string): Promise<{ id: string; clientSecret: string }> {
  const res = await postJson('/api/payment-session', JSON.stringify({ offer, consent: true, from }));
  if (!res.ok) throw new Error(`paiement indisponible (${res.status})`);
  return (await res.json()) as { id: string; clientSecret: string };
}

/** Annule une réservation devenue inutile (changement d'offre). Sans attendre. */
export function cancelPayment(id: string): void {
  void postJson('/api/payment-cancel', JSON.stringify({ id })).catch(() => {});
}
