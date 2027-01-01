import { useEffect, useRef, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js/pure';
import { Loader2 } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import type { CheckoutItem } from '@shared/prices';
import { createCheckout } from './paymentApi';

/** Formulaire de carte hébergé par Stripe, affiché dans la page. */
export function CheckoutPanel({
  offer,
  from,
  publishableKey,
  onPaid,
  onClose,
}: {
  offer: CheckoutItem;
  /** passage au Complet : paiement Essentiel d'origine. */
  from?: string;
  publishableKey: string;
  onPaid: (sessionId: string) => void;
  onClose: () => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const paid = useRef(onPaid);
  paid.current = onPaid;
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    let destroy = () => {};
    void (async () => {
      try {
        const [stripe, session] = await Promise.all([loadStripe(publishableKey), createCheckout(offer, from)]);
        if (!stripe || cancelled) return;
        const checkout = await stripe.createEmbeddedCheckoutPage({
          clientSecret: session.clientSecret,
          onComplete: () => paid.current(session.id),
        });
        // un seul formulaire à la fois : on détruit celui devenu inutile
        if (cancelled || !holder.current) return checkout.destroy();
        checkout.mount(holder.current);
        destroy = () => checkout.destroy();
        setState('ready');
      } catch {
        if (!cancelled) setState('error');
      }
    })();
    return () => {
      cancelled = true;
      destroy();
    };
  }, [offer, from, publishableKey]);

  return (
    <Card className="space-y-3">
      {state === 'loading' && (
        <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted">
          <Loader2 className="animate-spin" size={18} /> Ouverture du paiement…
        </p>
      )}
      {state === 'error' && (
        <p className="text-sm">Le paiement n’a pas pu s’ouvrir. Rien n’a été réservé ; réessayez dans un instant.</p>
      )}
      <div ref={holder} />
      <Button variant="ghost" size="sm" onClick={onClose}>
        Annuler
      </Button>
    </Card>
  );
}
