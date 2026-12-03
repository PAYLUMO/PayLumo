import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarRange, CheckCircle2, Circle, KeyRound, Loader2, Plus, X, XCircle } from 'lucide-react';
import { Button, Card, SectionTitle, cx } from '@/components/ui';
import { saveAnalysis } from '@/lib/storage';
import { MAX_PACK_BULLETINS } from '@shared/analysis/annualReport';
import type { DocSource } from '@shared/extraction';
import { formatEuro } from '@shared/lib/money';
import { OFFERS, PAYMENT_NOTICE } from '@/features/offers/offers';
import { DocumentSlot } from '@/features/import/DocumentSlot';
import { LaunchWarning } from '@/features/import/LaunchWarning';
import { loadDocument, type LoadedDoc } from '@/features/import/docText';
import { precheckPdf } from '@/features/import/precheck';
import { requestAnalysis } from '@/features/import/requestAnalysis';
import { waitInLine } from '@/features/import/waitInLine';
import { runPack, type PackItem, type PackStop } from './runPack';
import { lastPackIds, packReportPath, rememberPack } from './packStorage';

const CODE_KEY = 'paylumo.accessCode';

function readStoredCode(): string {
  try {
    return sessionStorage.getItem(CODE_KEY) ?? '';
  } catch {
    return '';
  }
}

const fileKey = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;

function StatusLine({ item }: { item: PackItem }) {
  const s = item.status;
  if (s.s === 'working') {
    return (
      <span className="flex items-center gap-1.5 text-brand-700 dark:text-brand-300">
        <Loader2 size={14} className="animate-spin" />
        {s.step === 'masking' ? 'Masquage des données personnelles…' : 'Lecture et analyse…'}
      </span>
    );
  }
  if (s.s === 'done') {
    return (
      <Link to={`/resultats/${s.analysisId}`} className="flex items-center gap-1.5 text-brand-700 underline dark:text-brand-300">
        <CheckCircle2 size={14} /> Analysé
      </Link>
    );
  }
  if (s.s === 'failed') {
    return (
      <span className="flex items-start gap-1.5 text-amber-800 dark:text-amber-300">
        <XCircle size={14} className="mt-0.5 shrink-0" />
        {s.message}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5 text-muted">
      <Circle size={14} /> En attente
    </span>
  );
}

/** Pack annuel : jusqu'à 12 bulletins, analysés un par un, puis un bilan sur l'année. */
export function PackPage() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [queued, setQueued] = useState<number | null>(null);
  const leftPage = useRef(false);
  useEffect(() => {
    leftPage.current = false;
    return () => {
      leftPage.current = true;
    };
  }, []);
  const [items, setItems] = useState<PackItem[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [docs, setDocs] = useState<Partial<Record<DocSource, LoadedDoc>>>({});
  const [docLoading, setDocLoading] = useState<DocSource | null>(null);
  const [docErrors, setDocErrors] = useState<Partial<Record<DocSource, string>>>({});
  const [code, setCode] = useState(readStoredCode);
  const [accepted, setAccepted] = useState(false);
  const [running, setRunning] = useState(false);
  const [stopped, setStopped] = useState<PackStop>(null);
  const [previous] = useState(lastPackIds);

  const done = items.filter((i) => i.status.s === 'done');
  const todo = items.filter((i) => i.status.s !== 'done');
  const started = items.some((i) => i.status.s !== 'waiting');

  // Fermer l'onglet en cours de pack ferait perdre le fil d'analyses déjà payées.
  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [running]);

  const addFiles = useCallback(
    async (list: FileList | null) => {
      const files = [...(list ?? [])];
      if (files.length === 0) return;
      setChecking(true);
      const problems: string[] = [];
      const known = new Set(items.map((i) => i.key));
      const added: PackItem[] = [];
      for (const file of files) {
        const key = fileKey(file);
        if (known.has(key)) {
          problems.push(`${file.name} : déjà ajouté.`);
          continue;
        }
        if (items.length + added.length >= MAX_PACK_BULLETINS) {
          problems.push(`${file.name} : ${MAX_PACK_BULLETINS} bulletins maximum par pack.`);
          continue;
        }
        const check = await precheckPdf(file);
        if (!check.ok) {
          problems.push(`${file.name} : ${check.reason ?? 'PDF non valide.'}`);
          continue;
        }
        known.add(key);
        added.push({ key, file, status: { s: 'waiting' } });
      }
      setItems((current) => [...current, ...added]);
      setRejected(problems);
      setChecking(false);
    },
    [items],
  );

  const pickDoc = async (kind: DocSource, file: File) => {
    setDocLoading(kind);
    setDocErrors((e) => ({ ...e, [kind]: undefined }));
    const res = await loadDocument(kind, file);
    setDocLoading(null);
    if (res.ok) setDocs((d) => ({ ...d, [kind]: res.doc }));
    else setDocErrors((e) => ({ ...e, [kind]: res.reason }));
  };

  const run = async () => {
    setRunning(true);
    setStopped(null);
    const attached = [docs.convention, docs.accord].filter((d): d is LoadedDoc => Boolean(d));
    const { redactSensitive } = await import('@/features/import/redact');
    const result = await runPack(
      items,
      {
        redact: async (file) => (await redactSensitive(file)).file,
        analyze: (file) =>
          waitInLine(
            () => requestAnalysis(code.trim(), file, null, attached, { cacheDocuments: true }),
            { onWait: setQueued, cancelled: () => leftPage.current },
          ),
        save: saveAnalysis,
      },
      setItems,
    );
    setQueued(null);
    setRunning(false);
    setStopped(result.stopped);

    const ids = result.items.flatMap((i) => (i.status.s === 'done' ? [i.status.analysisId] : []));
    if (ids.length > 0) {
      rememberPack(ids);
      try {
        sessionStorage.setItem(CODE_KEY, code.trim());
      } catch {
        /* stockage indisponible */
      }
    }
    if (ids.length === result.items.length) navigate(packReportPath(ids));
  };

  const doneIds = done.flatMap((i) => (i.status.s === 'done' ? [i.status.analysisId] : []));
  const canRun = todo.length > 0 && code.trim() !== '' && accepted && docLoading === null && !checking;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold sm:text-2xl">
          <CalendarRange size={22} className="text-brand-600 dark:text-brand-400" />
          Pack annuel
        </h1>
        <p className="mt-1 text-sm text-muted">
          Jusqu’à {MAX_PACK_BULLETINS} bulletins, avec votre convention collective et votre accord
          d’entreprise si vous les avez. À la fin : un bilan avec les écarts qui reviennent d’un mois
          à l’autre et l’évolution de votre salaire.
        </p>
        <p className="mt-2 text-sm">
          <strong>{formatEuro(OFFERS.pack.price)}</strong> le pack.{' '}
          <span className="text-muted">{PAYMENT_NOTICE}</span>
        </p>
        {previous.length > 0 && !started && (
          <p className="mt-2 text-sm">
            <Link to={packReportPath(previous)} className="font-medium text-brand-700 underline dark:text-brand-300">
              Revoir mon dernier bilan ({previous.length} bulletin{previous.length > 1 ? 's' : ''})
            </Link>
          </p>
        )}
      </div>

      <Card>
        <SectionTitle hint={`${items.length} / ${MAX_PACK_BULLETINS}`}>Vos bulletins</SectionTitle>
        {queued !== null && (
          <p role="status" className="mb-3 rounded-xl surface-2 p-3 text-sm">
            File d’attente : beaucoup de demandes en ce moment. Nouvel essai automatique dans {queued} s.
            Gardez cette page ouverte.
          </p>
        )}

        {items.length > 0 && (
          <ul className="mb-3 divide-y divide-[rgb(var(--border))]">
            {items.map((item) => (
              <li key={item.key} className="flex items-start gap-2 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.file.name}</p>
                  <div className="text-xs">
                    <StatusLine item={item} />
                  </div>
                </div>
                {!running && item.status.s !== 'done' && (
                  <button
                    type="button"
                    onClick={() => setItems((c) => c.filter((i) => i.key !== item.key))}
                    className="rounded-lg p-1.5 text-muted hover:surface-2"
                    aria-label={`Retirer ${item.file.name}`}
                  >
                    <X size={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {!running && items.length < MAX_PACK_BULLETINS && (
          <div
            className={cx(
              'flex flex-col items-center gap-2 rounded-xl border-2 border-dashed p-5 text-center',
              dragging ? 'border-brand-500 bg-brand-50 dark:bg-brand-950/40' : 'border-[rgb(var(--border))]',
            )}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void addFiles(e.dataTransfer.files);
            }}
          >
            <Button variant="secondary" onClick={() => inputRef.current?.click()} disabled={checking}>
              {checking ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              {checking ? 'Vérification…' : 'Ajouter des bulletins PDF'}
            </Button>
            <p className="text-xs text-muted">
              Vous pouvez en sélectionner plusieurs, ou les glisser ici.
            </p>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const files = e.target.files;
                void addFiles(files).finally(() => {
                  e.target.value = '';
                });
              }}
            />
          </div>
        )}

        {rejected.length > 0 && (
          <ul className="mt-2 space-y-1 text-xs text-amber-800 dark:text-amber-300">
            {rejected.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-2">
        <SectionTitle hint="facultatif">Convention et accord d’entreprise</SectionTitle>
        <p className="text-xs text-muted">
          Les mêmes documents servent pour tous les bulletins. Sans eux, chaque mois est vérifié avec
          l’analyse de base (barème légal, SMIC, calculs).
        </p>
        <DocumentSlot
          label="Convention collective (PDF)"
          hint="Le texte, ou les extraits sur la rémunération, les primes, les congés."
          doc={docs.convention}
          loading={docLoading === 'convention'}
          error={docErrors.convention}
          disabled={running}
          onPick={(f) => void pickDoc('convention', f)}
          onRemove={() => setDocs((d) => ({ ...d, convention: undefined }))}
        />
        <DocumentSlot
          label="Accord d’entreprise (PDF)"
          hint="Facultatif : primes, temps de travail, congés propres à votre entreprise."
          doc={docs.accord}
          loading={docLoading === 'accord'}
          error={docErrors.accord}
          disabled={running}
          onPick={(f) => void pickDoc('accord', f)}
          onRemove={() => setDocs((d) => ({ ...d, accord: undefined }))}
        />
        {!docs.convention && !docs.accord && (
          <p className="text-xs text-muted">
            Aucun document joint : le bilan ne comparera pas vos bulletins à une convention.
          </p>
        )}
      </Card>

      {stopped && (
        <Card className="border-amber-300 bg-amber-50 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {stopped.message}
        </Card>
      )}

      {running ? (
        <Card className="flex flex-col items-center gap-2 py-8 text-center" aria-live="polite">
          <Loader2 className="animate-spin text-brand-600 dark:text-brand-400" size={22} />
          <span className="font-semibold">
            {done.length} bulletin{done.length > 1 ? 's' : ''} sur {items.length} analysé
            {done.length > 1 ? 's' : ''}
          </span>
          <span className="text-xs text-muted">
            Comptez 20 à 40 secondes par bulletin. Gardez cette page ouverte.
          </span>
        </Card>
      ) : (
        todo.length > 0 && (
          <Card className="space-y-4">
            <label className="block text-sm font-medium">
              Code d’accès
              <div className="relative mt-1">
                <KeyRound size={16} className="pointer-events-none absolute left-3 top-2.5 text-muted" />
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="votre code"
                  className="w-full rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] py-2 pl-9 pr-3 text-sm focus:outline focus:outline-2 focus:outline-brand-500"
                />
              </div>
            </label>

            <LaunchWarning
              accepted={accepted}
              onChange={setAccepted}
              extra={
                <li>
                  <strong>Chaque bulletin est analysé séparément.</strong> Si l’un échoue, ceux déjà
                  analysés sont conservés et ne sont pas relancés.
                </li>
              }
            />

            <Button onClick={() => void run()} disabled={!canRun}>
              {started ? 'Reprendre' : 'Analyser'} {todo.length} bulletin{todo.length > 1 ? 's' : ''}
            </Button>
            <p className="text-xs text-muted">
              Votre numéro de sécurité sociale et votre adresse sont masqués dans ce navigateur avant
              l’envoi. Les PDF ne sont pas conservés. En lançant l’analyse, vous acceptez les{' '}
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
        )
      )}

      {!running && doneIds.length > 0 && (
        <div className="flex justify-center">
          <Button variant={todo.length > 0 ? 'secondary' : 'primary'} onClick={() => navigate(packReportPath(doneIds))}>
            Voir le bilan ({doneIds.length} bulletin{doneIds.length > 1 ? 's' : ''})
          </Button>
        </div>
      )}
    </div>
  );
}
