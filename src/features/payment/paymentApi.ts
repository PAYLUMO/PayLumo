import type { OfferId } from '@shared/prices';

const API = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';

export interface PaymentConfig {
  enabled: boolean;
  publishableKey: string | null;
  test: boolean;
  codeRequired: boolean;
}

/** Sans réponse du serveur : pas de paiement, accès par code comme avant. */
export const NO_PAYMENT: PaymentConfig = { enabled: false, publishableKey: null, test: true, codeRequired: true };

export async function fetchPaymentConfig(): Promise<PaymentConfig> {
  try {
    const res = await fetch(`${API}/api/payment/config`);
    if (!res.ok) return NO_PAYMENT;
    const cfg = (await res.json()) as PaymentConfig;
    return typeof cfg.enabled === 'boolean' ? cfg : NO_PAYMENT;
  } catch {
    return NO_PAYMENT;
  }
}

export async function createCheckout(offer: OfferId): Promise<{ id: string; clientSecret: string }> {
  const res = await fetch(`${API}/api/payment/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ offer }),
  });
  if (!res.ok) throw new Error(`paiement indisponible (${res.status})`);
  return (await res.json()) as { id: string; clientSecret: string };
}

/** Annule une réservation devenue inutile (changement d'offre). Sans attendre. */
export function cancelPayment(id: string): void {
  void fetch(`${API}/api/payment/cancel`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  }).catch(() => {});
}
