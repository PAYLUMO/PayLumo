import { usePaymentConfig } from '@/features/payment/usePaymentConfig';
import { PAYMENT_NOTICE, PAYMENT_TEST_NOTICE } from './offers';

/**
 * Texte sur l'état du paiement. Rien tant que la configuration charge, rien en
 * production réelle (paiement actif, clés réelles), un rappel en phase de test.
 */
export function usePaymentNotice(): string | null {
  const cfg = usePaymentConfig();
  if (!cfg) return null;
  if (!cfg.enabled) return PAYMENT_NOTICE;
  return cfg.test ? PAYMENT_TEST_NOTICE : null;
}
