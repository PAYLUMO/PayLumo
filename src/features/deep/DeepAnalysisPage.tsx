import { Link } from 'react-router-dom';
import { ArrowRight, Check, UserCheck } from 'lucide-react';
import { formatEuro } from '@shared/lib/money';
import { Badge, Button, Card, SectionTitle, cx } from '@/components/ui';
import {
  DEEP_OFFERS,
  bestValueOfferId,
  contactEmail,
  offerCheckoutUrl,
  perBulletinEuros,
  priceEuros,
  savingsPercent,
  type DeepOffer,
} from './offers';

const INCLUDED = [
  'Chaque ligne de votre bulletin relue par une personne, pas seulement par un algorithme.',
  'Comparaison avec votre convention collective et votre accord d’entreprise, en plus du barème légal 2026.',
  'Un compte rendu écrit : ce qui est conforme, ce qui mérite une question, et laquelle poser à votre gestionnaire de paie.',
];

const DOCUMENTS = [
  'Votre ou vos bulletins de paie, en PDF.',
  'Le nom de votre convention collective (ou son numéro IDCC, indiqué sur le bulletin) — ou le texte lui-même si vous l’avez.',
  'Votre accord d’entreprise, s’il en existe un (primes, temps de travail, congés…).',
];

function bulletinLabel(n: number): string {
  return n === 1 ? '1 bulletin' : `${n} bulletins`;
}

function OfferCard({ offer, best }: { offer: DeepOffer; best: boolean }) {
  const url = offerCheckoutUrl(offer.id);
  const saving = savingsPercent(offer);
  return (
    <Card className={cx('relative flex flex-col gap-3', best && 'border-brand-500 ring-1 ring-brand-500')}>
      {best && (
        <Badge tone="ok" className="absolute -top-2.5 right-4">
          Meilleur prix par bulletin
        </Badge>
      )}
      <h3 className="text-base font-bold">{bulletinLabel(offer.bulletins)}</h3>

      <div>
        <p className="text-3xl font-extrabold tabular-nums">{formatEuro(priceEuros(offer))}</p>
        <p className="mt-0.5 text-xs text-muted">
          {offer.bulletins === 1
            ? 'paiement unique'
            : `soit ${formatEuro(perBulletinEuros(offer))} par bulletin · ${saving} % d’économie`}
        </p>
      </div>

      <div className="mt-auto">
        {url ? (
          <a
            href={url}
            rel="noopener noreferrer"
            className={cx(
              'inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
              best
                ? 'bg-brand-600 text-white hover:bg-brand-700'
                : 'border border-[rgb(var(--border))] bg-[rgb(var(--surface))] hover:surface-2',
            )}
          >
            Commander
            <ArrowRight size={16} />
          </a>
        ) : (
          <Button variant="secondary" className="w-full" disabled>
            Bientôt disponible
          </Button>
        )}
      </div>
    </Card>
  );
}

export function DeepAnalysisPage() {
  const best = bestValueOfferId();
  const email = contactEmail(import.meta.env.VITE_DEEP_CONTACT_EMAIL);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold sm:text-2xl">
          <UserCheck size={22} className="text-brand-600 dark:text-brand-400" />
          Analyse approfondie
        </h1>
        <p className="mt-1 text-sm text-muted">
          Votre bulletin relu par une personne, avec votre convention collective et votre accord
          d’entreprise.
        </p>
      </div>

      <Card className="surface-2 text-sm">
        <p>
          L’analyse automatique compare votre bulletin au <strong>barème légal 2026</strong>. Or
          une convention collective ou un accord d’entreprise peut prévoir d’autres règles,
          parfaitement valables — un écart n’est donc pas forcément une erreur. L’analyse
          approfondie sert à trancher ces cas avec vos documents sous les yeux.
        </p>
      </Card>

      <section>
        <SectionTitle hint="sans abonnement">Choisissez votre formule</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-3">
          {DEEP_OFFERS.map((offer) => (
            <OfferCard key={offer.id} offer={offer} best={offer.id === best} />
          ))}
        </div>
      </section>

      <Card>
        <SectionTitle>Ce que vous recevez</SectionTitle>
        <ul className="space-y-2 text-sm">
          {INCLUDED.map((t) => (
            <li key={t} className="flex gap-2">
              <Check size={16} className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400" />
              <span>{t}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <SectionTitle>Ce qu’il vous faudra</SectionTitle>
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
          {DOCUMENTS.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted">
          Après le paiement, vous nous transmettez ces documents{' '}
          {email ? (
            <>
              par e-mail à{' '}
              <a href={`mailto:${email}`} className="font-medium underline">
                {email}
              </a>
            </>
          ) : (
            'par e-mail (l’adresse vous est indiquée après le paiement)'
          )}
          .
        </p>
      </Card>

      <Card className="surface-2 text-xs text-muted">
        <p>
          Information, pas conseil : l’analyse approfondie explique votre fiche et la situe par
          rapport à vos textes applicables ; elle ne remplace pas votre gestionnaire de paie ni un
          expert-comptable. Voir les{' '}
          <Link to="/conditions" className="underline">
            conditions
          </Link>{' '}
          et la{' '}
          <Link to="/confidentialite" className="underline">
            politique de confidentialité
          </Link>
          .
        </p>
      </Card>

      <p className="text-center text-sm">
        <Link to="/analyser" className="font-medium text-brand-700 hover:underline dark:text-brand-300">
          Pas besoin d’une relecture humaine ? Lancer l’analyse automatique
        </Link>
      </p>
    </div>
  );
}
