import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Check,
  FileText,
  KeyRound,
  Loader2,
  RefreshCw,
  Scale,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { Button, Card, cx } from '@/components/ui';
import { useAnalysisStore } from '@/app/store';
import { CONVENTIONS } from '@shared/data/conventions';
import type { DocSource } from '@shared/extraction';
import { formatEuro } from '@shared/lib/money';
import { OfferPicker } from '@/features/offers/OfferPicker';
import {
  documentsForOffer,
  OFFERS,
  singleOfferFromParam,
  type OfferId,
} from '@/features/offers/offers';
import { DocumentSlot } from './DocumentSlot';
import { LaunchWarning } from './LaunchWarning';
import { loadDocument, tailorDocuments, type LoadedDoc } from './docText';
import { precheckPdf } from './precheck';
import { redactSensitive } from './redact';
import { requestAnalysis } from './requestAnalysis';
import { CheckoutPanel } from '@/features/payment/CheckoutPanel';
import { cancelPayment, NO_PAYMENT } from '@/features/payment/paymentApi';
import { usePaymentConfig } from '@/features/payment/usePaymentConfig';
import { readPref, writePref } from '@/lib/prefs';
import { waitInLine } from './waitInLine';
import { parseDeclared, type Declared } from '@shared/parsing/declared';

const CODE_KEY = 'paylumo.accessCode';
const CONVENTION_KEY = 'paylumo.convention';
const EFFECTIF_KEY = 'paylumo.effectif';
const REGIME_KEY = 'paylumo.regime';
const PAYMENT_KEY = 'paylumo.payment';

/** Réservation en attente d'analyse (gardée si la page est rechargée). */
type Held = { id: string; offer: OfferId };

function readHeld(): Held | null {
  try {
    return JSON.parse(readPref(PAYMENT_KEY, 'sessionStorage') || 'null') as Held | null;
  } catch {
    return null;
  }
}

const storeHeld = (held: Held | null) =>
  writePref(PAYMENT_KEY, held ? JSON.stringify(held) : '', 'sessionStorage');

const CONVENTIONS_SORTED = [...CONVENTIONS].sort((a, b) => a.label.localeCompare(b.label, 'fr'));

type Phase =
  | { s: 'idle' }
  | { s: 'checking' }
  | { s: 'ready'; file: File }
  | { s: 'redacting'; file: File }
  | { s: 'analyzing'; file: File; masked: string | null }
  /** `unmasked` : le masquage a échoué, rien n'a été envoyé. */
  | { s: 'error'; message: string; file?: File; unmasked?: boolean };

/** Les documents facultatifs de l'offre Complet (salarié du privé). */
const DOC_SLOTS: { kind: DocSource; label: string; hint: string }[] = [
  {
    kind: 'convention',
    label: 'Convention collective (PDF)',
    hint: 'Le texte, ou les extraits sur la rémunération, les primes, les congés.',
  },
  {
    kind: 'accord',
    label: 'Accord d’entreprise (PDF)',
    hint: 'Facultatif : primes, temps de travail, congés propres à votre entreprise.',
  },
  {
    kind: 'autre',
    label: 'Autre document (PDF)',
    hint: 'Par exemple le dernier barème des salaires. Évitez un document à votre nom (contrat, courrier). Sans rapport avec la paie, il n’est pas pris en compte.',
  },
];

/** Les emplacements d'un agent public : ses primes sont souvent réparties dans plusieurs textes. */
const PUBLIC_DOC_SLOTS: { kind: DocSource; label: string; hint: string }[] = [
  {
    kind: 'convention',
    label: 'Délibération sur les primes (PDF)',
    hint: 'Le régime indemnitaire voté par votre employeur (RIFSEEP, IFSE, CIA, sujétions).',
  },
  {
    kind: 'accord',
    label: 'Accord ou règlement interne (PDF)',
    hint: 'Facultatif : temps de travail, dimanches, astreintes, congés.',
  },
  {
    kind: 'autre',
    label: 'Autre document (PDF)',
    hint: 'Par exemple le barème des indemnités. Évitez un document à votre nom (arrêté individuel, courrier).',
  },
  {
    kind: 'delib2',
    label: '2e délibération (PDF)',
    hint: 'Facultatif : dimanches et jours fériés, contraintes horaires, astreintes.',
  },
  {
    kind: 'delib3',
    label: '3e délibération (PDF)',
    hint: 'Facultatif : travaux dangereux ou salissants, autres primes.',
  },
];

function readStoredConvention(): string {
  const v = readPref(CONVENTION_KEY);
  // ignore une valeur devenue obsolète si le référentiel a changé
  return CONVENTIONS_SORTED.some((c) => c.label === v) ? v : '';
}

const selectCx =
  'mt-1 w-full rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-3 py-2 text-sm focus:outline focus:outline-2 focus:outline-brand-500';

export function ImportPage() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<Phase>({ s: 'idle' });
  const [code, setCode] = useState(() => readPref(CODE_KEY, 'sessionStorage'));
  const [convention, setConvention] = useState(readStoredConvention);
  const [docs, setDocs] = useState<Partial<Record<DocSource, LoadedDoc>>>({});
  const [docLoading, setDocLoading] = useState<DocSource | null>(null);
  const [docErrors, setDocErrors] = useState<Partial<Record<DocSource, string>>>({});
  const [accepted, setAccepted] = useState(false);
  // précisions facultatives : vides = « je ne sais pas », l'IA déduit du bulletin
  const [effectif, setEffectif] = useState(() => readPref(EFFECTIF_KEY));
  const [regime, setRegime] = useState(() => readPref(REGIME_KEY));
  const [sector, setSector] = useState('');
  const [children, setChildren] = useState('');
  const declared: Declared = parseDeclared(effectif, regime, sector, children);
  const [params] = useSearchParams();
  // aucune offre cochée d'avance : seule celle choisie sur l'accueil est reprise
  const [offer, setOffer] = useState<OfferId | null>(() =>
    singleOfferFromParam(params.get('offre')),
  );
  const { setCurrent } = useAnalysisStore();
  const pay = usePaymentConfig() ?? NO_PAYMENT;
  const [held, setHeld] = useState<Held | null>(readHeld);
  const [paying, setPaying] = useState(false);
  /** réservation utilisable pour l'offre choisie. */
  const paidFor = held && held.offer === offer ? held.id : null;
  const forget = useCallback(() => {
    storeHeld(null);
    setHeld(null);
  }, []);
  /** secondes avant le prochain essai quand le service est saturé, sinon null. */
  const [queued, setQueued] = useState<number | null>(null);
  const leftQueue = useRef(false);
  useEffect(() => {
    leftQueue.current = false;
    return () => {
      leftQueue.current = true;
    };
  }, []);

  const pickDoc = useCallback(async (kind: DocSource, file: File) => {
    setDocLoading(kind);
    setDocErrors((e) => ({ ...e, [kind]: undefined }));
    const res = await loadDocument(kind, file);
    setDocLoading(null);
    if (res.ok) setDocs((d) => ({ ...d, [kind]: res.doc }));
    else setDocErrors((e) => ({ ...e, [kind]: res.reason }));
  }, []);

  const removeDoc = useCallback((kind: DocSource) => {
    setDocs((d) => ({ ...d, [kind]: undefined }));
    setDocErrors((e) => ({ ...e, [kind]: undefined }));
  }, []);

  /** les textes qui partiront avec le bulletin, selon l'offre choisie. */
  const attached = documentsForOffer(
    offer,
    (sector === 'public' ? PUBLIC_DOC_SLOTS : DOC_SLOTS).map((slot) => docs[slot.kind]).filter((d): d is LoadedDoc => Boolean(d)),
  );
  const ready = offer !== null && sector !== '' && (sector !== 'public' || children !== '') && accepted && docLoading === null;
  /** paiement réel ouvert : le code d'accès n'existe plus. */
  const paymentOnly = !pay.codeAccepted;
  const needsCode = pay.codeRequired && code.trim() === '';
  const canLaunch = ready && (paidFor ? !needsCode : !paymentOnly && code.trim() !== '');
  const canPay = pay.enabled && ready && !needsCode && !paidFor;

  const check = useCallback(async (file: File | undefined) => {
    if (!file) return;
    setPhase({ s: 'checking' });
    const res = await precheckPdf(file);
    setPhase(
      res.ok ? { s: 'ready', file } : { s: 'error', message: res.reason ?? 'PDF non valide.' },
    );
  }, []);

  const analyze = async (file: File, paymentId: string | null = paidFor, sendUnmasked = false) => {
    setPaying(false);
    // Caviardage local (n° de sécurité sociale, adresse, IBAN) avant l'envoi.
    setPhase({ s: 'redacting', file });
    try {
      const redaction = await redactSensitive(file);
      if (redaction.failed && !sendUnmasked) {
        setPhase({
          s: 'error',
          file,
          unmasked: true,
          message:
            'Le masquage de vos données personnelles (n° de sécurité sociale, adresse, IBAN) n’a pas pu être fait sur ce fichier. Rien n’a été envoyé.' +
            (paymentId ? ' Rien n’a été débité : votre paiement reste réservé pour réessayer.' : ''),
        });
        return;
      }
      const masked = [
        redaction.nirCount > 0 && 'n° de sécurité sociale',
        redaction.addressCount > 0 && 'adresse',
        redaction.ibanCount > 0 && 'IBAN',
      ]
        .filter(Boolean)
        .join(', ');

      setPhase({ s: 'analyzing', file, masked: masked || null });
      const tailored = await tailorDocuments(attached, file);
      leftQueue.current = false;
      const outcome = await waitInLine(
        () => requestAnalysis(code.trim(), redaction.file, sector === 'public' ? null : convention || null, tailored, declared, paymentId),
        { onWait: setQueued, cancelled: () => leftQueue.current },
      );
      setQueued(null);
      if (outcome.kind === 'ok') {
        if (paymentId) forget();
        writePref(CODE_KEY, code.trim(), 'sessionStorage');
        writePref(CONVENTION_KEY, convention);
        writePref(EFFECTIF_KEY, effectif);
        writePref(REGIME_KEY, regime);
        setCurrent(outcome.analysis);
        navigate(`/resultats/${outcome.analysis.id}`);
        return;
      }
      // fichier illisible : le serveur a annulé la réservation ; paiement refusé : idem
      if (paymentId && (outcome.kind === 'payment' || outcome.kind === 'unreadable')) forget();
      setPhase({ s: 'error', message: outcome.message, file });
    } catch (err) {
      // jamais d'attente sans fin : toute panne imprévue rend la main
      console.error('Analyse interrompue :', err);
      setQueued(null);
      setPhase({ s: 'error', message: 'Une erreur inattendue a interrompu l’analyse. Réessayez.', file });
    }
  };

  const loadExample = useCallback(
    async (name: string) => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}${name}`);
        const blob = await res.blob();
        await check(new File([blob], name, { type: 'application/pdf' }));
      } catch {
        setPhase({ s: 'error', message: 'Impossible de charger l’exemple.' });
      }
    },
    [check],
  );

  const busy = phase.s === 'redacting' || phase.s === 'analyzing';
  const file =
    phase.s === 'ready' || phase.s === 'analyzing' || phase.s === 'redacting' || phase.s === 'error'
      ? phase.file
      : undefined;
  const showForm = Boolean(file) && !busy;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold sm:text-2xl">Analyser un bulletin</h1>
        <p className="mt-1 text-sm text-muted">
          Choisissez votre offre, puis importez votre fiche de paie au format PDF.
          {pay.codeRequired ? ' Un code d’accès est demandé avant l’analyse.' : ''}
        </p>
      </div>

      {!busy && <OfferPicker value={offer} onChange={setOffer} />}

      {(phase.s === 'idle' || (phase.s === 'error' && !phase.file)) && (
        <Card
          className={cx(
            'flex flex-col items-center gap-3 border-2 border-dashed py-6 text-center transition-colors sm:py-12',
            dragging
              ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/40'
              : 'border-[rgb(var(--border))]',
          )}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void check(e.dataTransfer.files?.[0]);
          }}
        >
          <span className="hidden h-14 w-14 items-center justify-center rounded-2xl bg-brand-100 text-brand-700 sm:flex dark:bg-brand-900/50 dark:text-brand-300">
            <UploadCloud size={26} />
          </span>
          <div>
            <p className="font-semibold">Glissez votre bulletin ici</p>
            <p className="text-sm text-muted">ou</p>
          </div>
          <Button onClick={() => inputRef.current?.click()}>
            <FileText size={18} />
            Choisir un fichier PDF
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = ''; // le même fichier peut être choisi à nouveau
              void check(picked);
            }}
          />
          <p className="max-w-xs text-xs text-muted">
            PDF exporté depuis votre espace RH — <strong>pas une photo ni un scan</strong>. Un
            doute ? Ouvrez le fichier et faites <strong>Ctrl+F</strong> (⌘F sur Mac) : si vous ne
            pouvez pas y rechercher de texte, c’est un scan, il ne sera pas accepté.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1 text-xs">
            <button
              type="button"
              onClick={() => void loadExample('exemple-bulletin.pdf')}
              className="text-brand-700 underline dark:text-brand-300"
            >
              Tester avec un exemple
            </button>
            <span className="text-muted">·</span>
            <button
              type="button"
              onClick={() => void loadExample('exemple-bulletin-anomalie.pdf')}
              className="text-brand-700 underline dark:text-brand-300"
            >
              exemple avec une anomalie
            </button>
          </div>
        </Card>
      )}

      {phase.s === 'checking' && (
        <Card className="flex items-center justify-center gap-2 py-10 text-brand-600 dark:text-brand-400">
          <Loader2 className="animate-spin" size={20} />
          <span className="text-sm font-medium">Vérification du fichier…</span>
        </Card>
      )}

      {phase.s === 'error' && (
        <Card className="space-y-3 border-amber-300 bg-amber-50 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <p>{phase.message}</p>
          {phase.file && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={!canLaunch}
                onClick={() => phase.file && void analyze(phase.file)}
              >
                <RefreshCw size={16} />
                Réessayer
              </Button>
              {phase.unmasked && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!canLaunch}
                  onClick={() => phase.file && void analyze(phase.file, paidFor, true)}
                >
                  Envoyer quand même, sans masquage
                </Button>
              )}
            </div>
          )}
        </Card>
      )}

      {showForm && file && (
        <Card className="space-y-4">
          <div className="flex items-center gap-2 text-sm">
            <FileText size={16} className="text-muted" />
            <span className="truncate font-medium">{file.name}</span>
            <span className="ml-auto inline-flex items-center gap-1 text-xs text-brand-700 dark:text-brand-300">
              <Check size={14} /> prêt
            </span>
          </div>

          {offer ? (
            <div className="rounded-xl surface-2 p-4">
              <span className="font-semibold">
                Votre offre : {OFFERS[offer].name} · {formatEuro(OFFERS[offer].price)}
              </span>
              <ul className="mt-3 space-y-1.5 text-sm">
                {OFFERS[offer].features.map((t) => (
                  <li key={t} className="flex gap-2">
                    <Check size={16} className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="rounded-xl border border-brand-500 bg-brand-50 p-3 text-sm font-medium dark:bg-brand-950/40">
              Choisissez une offre ci-dessus pour continuer.
            </p>
          )}

          <label className="block text-sm font-medium">
            Votre statut
            <select value={sector} onChange={(e) => setSector(e.target.value)} className={selectCx}>
              <option value="">— Choisissez —</option>
              <option value="prive">Salarié du privé</option>
              <option value="public">Agent de la fonction publique</option>
            </select>
            <span className="mt-1 block text-xs font-normal text-muted">
              {sector === 'public'
                ? 'Vous travaillez pour l’État, une mairie, un département, une région ou un hôpital public, comme titulaire ou contractuel. Le contrôle est partiel.'
                : sector === 'prive'
                  ? 'Vous travaillez pour une entreprise, une association ou un particulier, avec un contrat de droit privé.'
                  : 'Privé : entreprise, association, particulier. Public : État, mairie, département, région, hôpital public.'}
            </span>
          </label>

          {sector === 'public' && (
            <label className="block text-sm font-medium">
              Enfants à charge
              <select value={children} onChange={(e) => setChildren(e.target.value)} className={selectCx}>
                <option value="">— Choisissez —</option>
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? 'Aucun' : n}
                  </option>
                ))}
              </select>
              <span className="mt-1 block text-xs font-normal text-muted">
                Ceux pris en compte pour votre supplément familial (en principe jusqu’à 20 ans).
              </span>
            </label>
          )}

          {!paymentOnly && (
          <label className="block text-sm font-medium">
            Code d’accès
            {pay.enabled && !pay.codeRequired && (
              <span className="font-normal text-muted"> (si vous en avez un, à la place du paiement)</span>
            )}
            <div className="relative mt-1">
              <KeyRound
                size={16}
                className="pointer-events-none absolute left-3 top-2.5 text-muted"
              />
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canLaunch) void analyze(file);
                }}
                autoComplete="off"
                spellCheck={false}
                placeholder="votre code"
                className="w-full rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] py-2 pl-9 pr-3 text-sm focus:outline focus:outline-2 focus:outline-brand-500"
              />
            </div>
          </label>
          )}

          {sector !== 'public' && (
          <label className="block text-sm font-medium">
            Convention collective{' '}
            <span className="font-normal text-muted">(optionnel)</span>
            <div className="relative mt-1">
              <Scale size={16} className="pointer-events-none absolute left-3 top-2.5 text-muted" />
              <select
                value={convention}
                onChange={(e) => setConvention(e.target.value)}
                className="w-full appearance-none rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] py-2 pl-9 pr-3 text-sm focus:outline focus:outline-2 focus:outline-brand-500"
              >
                <option value="">Je ne sais pas — la détecter automatiquement</option>
                {CONVENTIONS_SORTED.map((c) => (
                  <option key={c.label} value={c.label}>
                    {c.label}
                    {c.idcc ? ` (IDCC ${c.idcc})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <span className="mt-1 block text-xs font-normal text-muted">
              Si vous ne savez pas, laissez tel quel : PayLumo essaiera de la reconnaître sur le
              bulletin lui-même.
            </span>
          </label>
          )}

          <details className="rounded-xl border border-[rgb(var(--border))] p-3">
            <summary className="cursor-pointer text-sm font-medium">
              Précisions <span className="font-normal text-muted">(facultatif, pour des contrôles plus justes)</span>
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                Effectif de l’entreprise
                <select value={effectif} onChange={(e) => setEffectif(e.target.value)} className={selectCx}>
                  <option value="">Je ne sais pas</option>
                  <option value="lt11">Moins de 11 salariés</option>
                  <option value="11-49">De 11 à 49 salariés</option>
                  <option value="gte50">50 salariés ou plus</option>
                </select>
              </label>
              <label className="block text-sm font-medium">
                Travaillez-vous en Alsace-Moselle ?
                <select value={regime} onChange={(e) => setRegime(e.target.value)} className={selectCx}>
                  <option value="">Je ne sais pas</option>
                  <option value="alsace-moselle">Oui (Bas-Rhin, Haut-Rhin, Moselle)</option>
                  <option value="general">Non</option>
                </select>
              </label>
            </div>
            <p className="mt-2 text-xs text-muted">
              Votre réponse remplace ce que PayLumo déduit du bulletin. Elle sert à choisir les bons taux
              (par exemple le FNAL selon l’effectif, la cotisation maladie locale en Alsace-Moselle).
              En cas de doute, laissez « Je ne sais pas ».
            </p>
          </details>

          {offer === 'complet' && (
            <div className="space-y-2">
              <p className="text-sm font-medium">
                {sector === 'public' ? 'Les textes de votre employeur' : 'Convention, accord et autre document'}
              </p>
              <p className="text-xs text-muted">
                PayLumo compare aussi votre bulletin à ces documents. Ils sont lus dans ce navigateur :
                seul leur texte est envoyé.
              </p>
              {(sector === 'public' ? PUBLIC_DOC_SLOTS : DOC_SLOTS).map(({ kind, label, hint }) => (
                <DocumentSlot
                  key={kind}
                  label={label}
                  hint={hint}
                  doc={docs[kind]}
                  loading={docLoading === kind}
                  error={docErrors[kind]}
                  disabled={busy}
                  onPick={(f) => void pickDoc(kind, f)}
                  onRemove={() => removeDoc(kind)}
                />
              ))}
              {attached.length === 0 && (
                <p className="rounded-xl surface-2 p-3 text-xs text-muted">
                  Sans document, le résultat sera le même qu’avec l’Essentiel. Ajoutez{' '}
                  {sector === 'public' ? 'la délibération sur les primes' : 'votre convention collective'}, ou{' '}
                  <button
                    type="button"
                    onClick={() => setOffer('essentiel')}
                    className="font-semibold text-brand-700 underline dark:text-brand-300"
                  >
                    choisissez l’Essentiel
                  </button>
                  .
                </p>
              )}
            </div>
          )}

          {offer === 'essentiel' && (
            <p className="text-xs text-muted">
              La comparaison avec{' '}
              {sector === 'public'
                ? 'les délibérations de votre employeur (primes)'
                : 'votre convention collective et votre accord d’entreprise'}{' '}
              fait partie de l’offre Complet.{' '}
              <button
                type="button"
                onClick={() => setOffer('complet')}
                className="font-semibold text-brand-700 underline dark:text-brand-300"
              >
                Passer au Complet
              </button>
            </p>
          )}

          <LaunchWarning accepted={accepted} onChange={setAccepted} />

          {paying && offer && pay.publishableKey && (
            <CheckoutPanel
              offer={offer}
              publishableKey={pay.publishableKey}
              onClose={() => setPaying(false)}
              onPaid={(id) => {
                if (held && held.id !== id) cancelPayment(held.id);
                storeHeld({ id, offer });
                setHeld({ id, offer });
                void analyze(file, id);
              }}
            />
          )}

          <div className="flex flex-wrap gap-2">
            {canPay && !paying && offer && (
              <Button onClick={() => setPaying(true)}>
                Payer {formatEuro(OFFERS[offer].price)} et analyser{pay.test ? ' (test)' : ''}
              </Button>
            )}
            {/* paiement seul : le bouton n'apparaît qu'une fois la somme réservée */}
            {(!paymentOnly || paidFor) && (
              <Button
                onClick={() => void analyze(file)}
                disabled={!canLaunch}
                variant={canPay && code.trim() === '' ? 'secondary' : undefined}
              >
                Analyser le bulletin
                {attached.length > 0 ? ' et les documents' : ''}
                {paidFor ? ' (paiement réservé)' : ''}
              </Button>
            )}
            <Button variant="ghost" onClick={() => setPhase({ s: 'idle' })}>
              Changer de fichier
            </Button>
          </div>
          {paymentOnly && !paidFor && !ready && (
            <p className="text-xs text-muted">Choisissez une offre, votre statut (et vos enfants à charge pour le public), puis cochez la case pour payer.</p>
          )}
          {offer && !pay.enabled && (
            <p className="text-xs text-muted">
              Offre {OFFERS[offer].name} à {formatEuro(OFFERS[offer].price)} : rien n’est débité
              aujourd’hui.
            </p>
          )}
          {offer && pay.enabled && (
            <p className="text-xs text-muted">
              La somme est seulement réservée sur votre carte, puis débitée si l’analyse aboutit.
              {offer === 'complet' &&
                ` Si la comparaison avec vos documents n’aboutit pas, seuls ${formatEuro(OFFERS.essentiel.price)} sont débités.`}
              {pay.test && ' Phase de test : aucune somme réelle n’est débitée.'}
            </p>
          )}

          <p className="text-xs text-muted">
            En lançant l’analyse, vous acceptez les{' '}
            <Link to="/conditions" className="underline">
              conditions générales
            </Link>{' '}
            et la{' '}
            <Link to="/confidentialite" className="underline">
              politique de confidentialité
            </Link>
            . Votre <strong>numéro de sécurité sociale, votre adresse et votre IBAN sont masqués dans ce
            navigateur</strong> avant l’envoi. <strong>PayLumo ne garde ni votre bulletin ni vos
            documents.</strong> Notre prestataire d’IA, Anthropic, les efface sous 30 jours et ne s’en
            sert pas pour entraîner ses modèles.
          </p>
        </Card>
      )}

      {busy && (
        <Card className="flex flex-col items-center gap-2 py-10 text-center">
          <Loader2 className="animate-spin text-brand-600 dark:text-brand-400" size={22} />
          <span className="font-semibold">
            {queued !== null
              ? 'File d’attente : beaucoup de demandes en ce moment'
              : phase.s === 'redacting'
              ? 'Préparation du fichier (masquage des données personnelles)…'
              : attached.length > 0
                ? 'Lecture et analyse du bulletin et des documents…'
                : 'Lecture et analyse du bulletin…'}
          </span>
          <p className="max-w-sm rounded-xl border border-amber-400 bg-amber-50 p-3 text-sm font-semibold text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
            Restez sur cette page jusqu’à la fin de l’analyse. Ne la fermez pas et gardez votre écran allumé.
          </p>
          {queued !== null && (
            <>
              <span role="status" className="text-xs text-muted">
                Nouvel essai automatique dans {queued} s.
              </span>
              <Button variant="ghost" size="sm" onClick={() => (leftQueue.current = true)}>
                Quitter la file
              </Button>
            </>
          )}
          {queued === null && phase.s === 'analyzing' && (
            <span className="text-xs text-muted">
              {phase.masked ? `Masqué avant l’envoi : ${phase.masked}. ` : ''}
              {attached.length > 0
                ? 'Souvent moins d’une minute ; avec de longs documents, jusqu’à 5 minutes.'
                : 'Cela prend généralement une vingtaine de secondes.'}
            </span>
          )}
        </Card>
      )}

      {held && !busy && (
        <p className="text-center text-xs text-muted">
          Un paiement est réservé, pas encore débité.{' '}
          <button
            type="button"
            onClick={() => {
              cancelPayment(held.id);
              forget();
            }}
            className="font-semibold text-brand-700 underline dark:text-brand-300"
          >
            Renoncer au contrat ici
          </button>
        </p>
      )}

      <Card className="flex gap-3 surface-2 text-sm text-muted">
        <ShieldCheck size={20} className="mt-0.5 shrink-0 text-brand-600 dark:text-brand-400" />
        <p>
          Le pré-contrôle et le <strong>masquage du n° de sécurité sociale, de l’adresse et de l’IBAN</strong>{' '}
          se font dans votre navigateur. Le PDF est ensuite envoyé pour être lu (IA) puis analysé,{' '}
          <strong>sans être enregistré par PayLumo</strong>. Le résultat est gardé uniquement dans ce navigateur,
          sous <em>Historique</em>. Ni votre nom, ni votre adresse, ni votre n° de sécurité sociale,
          ni votre IBAN ne sont enregistrés.
        </p>
      </Card>

    </div>
  );
}
