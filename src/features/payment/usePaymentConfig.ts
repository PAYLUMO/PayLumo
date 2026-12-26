import { useEffect, useState } from 'react';
import { fetchPaymentConfig, NO_PAYMENT, type PaymentConfig } from './paymentApi';

let cached: Promise<PaymentConfig> | null = null;

/** Configuration du paiement, demandée une fois par visite (redemandée après un échec). `null` tant qu'elle charge. */
export function usePaymentConfig(): PaymentConfig | null {
  const [cfg, setCfg] = useState<PaymentConfig | null>(null);
  useEffect(() => {
    let alive = true;
    cached ??= fetchPaymentConfig().then((c) => {
      if (c === NO_PAYMENT) cached = null;
      return c;
    });
    void cached.then((c) => {
      if (alive) setCfg(c);
    });
    return () => {
      alive = false;
    };
  }, []);
  return cfg;
}
