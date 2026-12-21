import { Link } from 'react-router-dom';
import { Check, Clock } from 'lucide-react';
import { formatEuro } from '@shared/lib/money';
import { Badge, Button, Card, cx } from '@/components/ui';
import { OFFER_LIST } from './offers';
import { usePaymentNotice } from './paymentNotice';

export const OFFERS_ANCHOR = 'offres';

export function OffersSection() {
  const notice = usePaymentNotice();
  return (
    <section id={OFFERS_ANCHOR} aria-labelledby="offres-titre" className="scroll-mt-24 space-y-3">
      <h2 id="offres-titre" className="text-center text-xl font-extrabold tracking-tight">
        Nos offres
      </h2>

      {notice && (
        <p
          role="note"
          className="flex items-start gap-2 rounded-xl border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100"
        >
          <Clock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </p>
      )}

      <ul className="grid gap-3 sm:grid-cols-2">
        {OFFER_LIST.map((o) => (
          <li key={o.id} className="flex">
            <Card
              className={cx(
                'flex w-full flex-col',
                o.recommended && 'ring-2 ring-brand-500',
              )}
            >
              <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">{o.name}</h3>
                {o.recommended && <Badge tone="ok">Recommandé</Badge>}
              </div>
              <p className="mt-2">
                <span className="text-2xl font-extrabold tabular-nums">{formatEuro(o.price)}</span>
              </p>
              <p className="text-xs text-muted">{o.unit}</p>
              <p className="mt-2 text-sm font-medium">{o.pitch}</p>
              <ul className="mb-4 mt-3 space-y-2">
                {o.features.map((f) => (
                  <li key={f} className="flex gap-2 text-sm text-muted">
                    <Check
                      size={15}
                      className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400"
                      aria-hidden="true"
                    />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Link to={o.cta.to} className="mt-auto">
                <Button variant={o.recommended ? 'primary' : 'secondary'} className="h-auto min-h-11 w-full py-2">
                  {o.cta.label}
                </Button>
              </Link>
            </Card>
          </li>
        ))}
      </ul>

      <p className="text-xs text-muted">
        La comparaison avec la convention et l’accord est une <strong>interprétation par IA, à
        confirmer</strong>. Pour un document très long, seuls les passages liés à la paie sont comparés, et le résultat vous le signale.
        Le nom de votre convention est normalement indiqué sur votre bulletin.
      </p>
      <p className="text-center text-sm">
        <strong>Gratuit :</strong>{' '}
        <Link to="/calculateur" className="text-brand-700 underline dark:text-brand-300">
          calculateur brut ↔ net
        </Link>
        {', '}
        <Link to="/comparateur" className="text-brand-700 underline dark:text-brand-300">
          comparateur de salaire
        </Link>{' '}
        et exemple d’analyse.
      </p>
    </section>
  );
}
