import { Link } from 'react-router-dom';
import { ArrowRight, Clock } from 'lucide-react';
import { formatEuro } from '@shared/lib/money';
import { Badge, Card, cx } from '@/components/ui';
import { OFFERS, PAYMENT_NOTICE, type SingleOfferId } from './offers';

const BOX = 'flex flex-col gap-1 rounded-xl border p-3';

/** Choix de l'offre sur la page d'import. Le pack ouvre sa propre page. */
export function OfferPicker({
  value,
  onChange,
}: {
  value: SingleOfferId | null;
  onChange: (offer: SingleOfferId) => void;
}) {
  return (
    <Card className="space-y-3">
      <fieldset>
        <legend className="text-base font-bold">Choisissez votre offre</legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {(['essentiel', 'complet'] as const).map((id) => {
            const o = OFFERS[id];
            const selected = value === id;
            return (
              <label
                key={id}
                className={cx(
                  BOX,
                  'cursor-pointer',
                  selected
                    ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-950/40'
                    : 'border-[rgb(var(--border))] hover:surface-2',
                )}
              >
                <span className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="offre"
                    value={id}
                    checked={selected}
                    onChange={() => onChange(id)}
                    className="h-4 w-4 shrink-0 accent-brand-600"
                  />
                  <span className="font-semibold">{o.name}</span>
                  {o.recommended && (
                    <Badge tone="ok" className="sm:hidden">
                      Recommandé
                    </Badge>
                  )}
                  {/* téléphone : le prix sur la ligne du nom, pour garder le bouton de fichier en vue */}
                  <span className="ml-auto font-extrabold tabular-nums sm:hidden">{formatEuro(o.price)}</span>
                </span>
                <span className="hidden text-lg font-extrabold tabular-nums sm:block">{formatEuro(o.price)}</span>
                <span className="text-xs text-muted">{o.pitch}</span>
                {o.recommended && (
                  <Badge tone="ok" className="mt-1 hidden self-start sm:inline-flex">
                    Recommandé
                  </Badge>
                )}
              </label>
            );
          })}
          <Link to={OFFERS.pack.cta.to} className={cx(BOX, 'border-[rgb(var(--border))] hover:surface-2')}>
            <span className="flex items-center gap-2">
              <span className="font-semibold">{OFFERS.pack.name}</span>
              <span className="ml-auto font-extrabold tabular-nums sm:hidden">{formatEuro(OFFERS.pack.price)}</span>
              <ArrowRight size={16} className="text-muted sm:ml-auto" aria-hidden="true" />
            </span>
            <span className="hidden text-lg font-extrabold tabular-nums sm:block">{formatEuro(OFFERS.pack.price)}</span>
            <span className="text-xs text-muted">Plusieurs mois : {OFFERS.pack.unit}.</span>
          </Link>
        </div>
      </fieldset>
      <p className="flex items-start gap-2 text-xs text-muted">
        <Clock size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{PAYMENT_NOTICE}</span>
      </p>
    </Card>
  );
}
