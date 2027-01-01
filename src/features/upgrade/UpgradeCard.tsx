/**
 * Après une analyse Essentiel : proposer la comparaison avec les documents au
 * prix de l'écart, en reprenant le bulletin déjà analysé.
 */

import { useState } from 'react';
import { FileText, Loader2, Scale } from 'lucide-react';
import { Button, Card, SectionTitle } from '@/components/ui';
import type { DocSource } from '@shared/extraction';
import type { StoredAnalysis } from '@shared/analysis/types';
import { UPGRADE_CENTS } from '@shared/prices';
import { formatEuro } from '@shared/lib/money';
import { useAnalysisStore } from '@/app/store';
import { readPref } from '@/lib/prefs';
import { DocumentSlot } from '@/features/import/DocumentSlot';
import { DOC_SLOTS, PUBLIC_DOC_SLOTS } from '@/features/import/docSlots';
import { loadDocument, tailorDocuments, type LoadedDoc } from '@/features/import/docText';
import { LaunchWarning } from '@/features/import/LaunchWarning';
import { redactSensitive } from '@/features/import/redact';
import { CheckoutPanel } from '@/features/payment/CheckoutPanel';
import { NO_PAYMENT } from '@/features/payment/paymentApi';
import { usePaymentConfig } from '@/features/payment/usePaymentConfig';
import { rememberedBulletin, rememberBulletin } from './bulletinMemory';
import { requestUpgrade } from './requestUpgrade';

const PRICE = formatEuro(UPGRADE_CENTS / 100);

export function UpgradeCard({ analysis }: { analysis: StoredAnalysis }) {
  const { setCurrent } = useAnalysisStore();
  const pay = usePaymentConfig() ?? NO_PAYMENT;
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<File | null>(null);
  const [docs, setDocs] = useState<Partial<Record<DocSource, LoadedDoc>>>({});
  const [loading, setLoading] = useState<DocSource | null>(null);
  const [docErrors, setDocErrors] = useState<Partial<Record<DocSource, string>>>({});
  const [accepted, setAccepted] = useState(false);
  const [code, setCode] = useState(() => readPref('paylumo.accessCode', 'sessionStorage'));
  const [paying, setPaying] = useState(false);
  const [paid, setPaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const paymentOnly = !pay.codeAccepted;
  // déjà comparé, lecture de secours, ou paiement réel sans reçu d'Essentiel : rien à proposer
  if (analysis.documentReview?.status === 'ok' || analysis.reader !== 'ai' || !analysis.result.summary.canAnalyze) {
    return null;
  }
  if (paymentOnly && !analysis.receipt) return null;

  const isPublic = analysis.result.findings.some((f) => f.id === 'statut:fonction-publique');
  const slots = isPublic ? PUBLIC_DOC_SLOTS : DOC_SLOTS;
  const attached = slots.map((s) => docs[s.kind]).filter((d): d is LoadedDoc => Boolean(d));
  const remembered = rememberedBulletin(analysis.id);
  const file = remembered ?? picked;
  const ready = Boolean(file) && attached.length > 0 && accepted && loading === null && !busy;
  const needsCode = pay.codeRequired && code.trim() === '';
  const canPay = pay.enabled && Boolean(analysis.receipt) && ready && !needsCode && !paid;
  const canLaunch = ready && (paid ? !needsCode : !paymentOnly && code.trim() !== '');

  const pickDoc = async (kind: DocSource, f: File) => {
    setLoading(kind);
    setDocErrors((e) => ({ ...e, [kind]: undefined }));
    const res = await loadDocument(kind, f);
    setLoading(null);
    if (res.ok) setDocs((d) => ({ ...d, [kind]: res.doc }));
    else setDocErrors((e) => ({ ...e, [kind]: res.reason }));
  };

  const run = async (paymentId: string | null = paid) => {
    if (!file) return;
    setPaying(false);
    setBusy(true);
    setError(null);
    try {
      // un fichier rechoisi est masqué comme à la première analyse
      let bulletin = remembered;
      if (!bulletin) {
        const redaction = await redactSensitive(file);
        if (redaction.failed) {
          setError('Le masquage de vos données personnelles n’a pas pu être fait sur ce fichier. Rien n’a été envoyé.');
          return;
        }
        bulletin = redaction.file;
        rememberBulletin(analysis.id, bulletin);
      }
      const outcome = await requestUpgrade({
        code: code.trim(),
        file: bulletin,
        documents: await tailorDocuments(attached, bulletin),
        publicSector: isPublic,
        payment: paymentId,
      });
      if (outcome.kind === 'ok') {
        setCurrent({ ...analysis, documentReview: outcome.review });
        return;
      }
      if (outcome.paymentLost) setPaid(null);
      setError(outcome.message);
    } catch {
      setError('Une erreur inattendue a interrompu la comparaison. Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-3 border-2 border-brand-500">
      <SectionTitle>Aller plus loin pour {PRICE}</SectionTitle>
      <p className="flex items-start gap-2 text-sm">
        <Scale size={18} className="mt-0.5 shrink-0 text-brand-600" />
        <span>
          Comparez ce même bulletin avec{' '}
          {isPublic
            ? 'les délibérations de votre employeur : primes, dimanches, astreintes…'
            : 'votre convention collective et votre accord d’entreprise : minima, primes, majorations, congés…'}{' '}
          <span className="text-muted">Interprétation par IA, à confirmer.</span>
        </span>
      </p>

      {!open ? (
        <Button onClick={() => setOpen(true)}>Ajouter mes documents</Button>
      ) : (
        <>
          {remembered ? (
            <p className="flex items-center gap-2 text-xs text-muted">
              <FileText size={14} /> Bulletin repris : {remembered.name}
            </p>
          ) : (
            <label className="block text-sm font-medium">
              Rechoisissez le même bulletin
              <input
                type="file"
                accept="application/pdf"
                onChange={(e) => setPicked(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full text-sm"
              />
              <span className="mt-1 block text-xs font-normal text-muted">
                PayLumo ne le garde pas : il n’est plus en mémoire depuis que la page a été rechargée.
              </span>
            </label>
          )}

          {slots.map(({ kind, label, hint }) => (
            <DocumentSlot
              key={kind}
              label={label}
              hint={hint}
              doc={docs[kind]}
              loading={loading === kind}
              error={docErrors[kind]}
              disabled={busy}
              onPick={(f) => void pickDoc(kind, f)}
              onRemove={() => setDocs((d) => ({ ...d, [kind]: undefined }))}
            />
          ))}

          <LaunchWarning accepted={accepted} onChange={setAccepted} disabled={busy} />

          {!paymentOnly && (
            <label className="block text-sm font-medium">
              Code d’accès
              <input
                type="password"
                autoComplete="off"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[rgb(var(--border))] bg-[rgb(var(--surface))] px-3 py-2 text-sm"
              />
            </label>
          )}

          {paying && pay.publishableKey && (
            <CheckoutPanel
              offer="upgrade"
              from={analysis.receipt}
              publishableKey={pay.publishableKey}
              onClose={() => setPaying(false)}
              onPaid={(id) => {
                setPaid(id);
                void run(id);
              }}
            />
          )}

          {error && <p className="text-sm text-red-700 dark:text-red-300">{error}</p>}

          {busy ? (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Loader2 size={18} className="animate-spin" /> Comparaison en cours, restez sur cette page…
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {canPay && !paying && <Button onClick={() => setPaying(true)}>Payer {PRICE} et comparer</Button>}
              {canLaunch && <Button onClick={() => void run()}>Lancer la comparaison</Button>}
              {!canPay && !canLaunch && (
                <p className="text-xs text-muted">Ajoutez au moins un document et cochez la case.</p>
              )}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
