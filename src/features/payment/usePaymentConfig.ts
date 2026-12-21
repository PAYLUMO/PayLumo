import { useEffect, useState } from 'react';
import { fetchPaymentConfig, type PaymentConfig } from './paymentApi';

let cached: Promise<PaymentConfig> | null = null;

/** Configuration du paiement, demandée une seule fois par visite. `null` tant qu'elle charge. */
export function usePaymentConfig(): PaymentConfig | null {
  const [cfg, setCfg] = useState<PaymentConfig | null>(null);
  useEffect(() => {
    let alive = true;
    cached ??= fetchPaymentConfig();
    void cached.then((c) => {
      if (alive) setCfg(c);
    });
    return () => {
      alive = false;
    };
  }, []);
  return cfg;
}
