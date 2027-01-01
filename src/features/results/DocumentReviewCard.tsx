import { FileText } from 'lucide-react';
import { Badge, Card, SectionTitle } from '@/components/ui';
import { docLabel, type DocumentReviewResult } from '@shared/analysis/documentReview';
import type { DocObservation } from '@shared/extraction';

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const VERDICT: Record<DocObservation['verdict'], { label: string; tone: 'warn' | 'info' | 'ok' }> = {
  ecart: { label: 'Écart', tone: 'warn' },
  a_verifier: { label: 'À vérifier', tone: 'info' },
  conforme: { label: 'Conforme', tone: 'ok' },
};

function Observation({ o, isPublic }: { o: DocObservation; isPublic?: boolean }) {
  const v = VERDICT[o.verdict];
  return (
    <li className="space-y-2 rounded-xl border border-[rgb(var(--border))] p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={v.tone}>{v.label}</Badge>
        <span className="font-semibold">{o.topic}</span>
      </div>

      <dl className="grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[9rem_1fr]">
        <dt className="text-muted">Sur votre bulletin</dt>
        <dd>
          {o.bulletinLine ? <span className="font-medium">{o.bulletinLine} · </span> : null}
          {o.onPayslip}
        </dd>
        {o.expected && (
          <>
            <dt className="text-muted">Le texte prévoit</dt>
            <dd>{o.expected}</dd>
          </>
        )}
      </dl>

      <blockquote className="border-l-2 border-[rgb(var(--border))] pl-3 text-xs text-muted">
        « {o.quote} »
        <footer className="mt-1 not-italic">
          — {capital(docLabel(o.source, isPublic))}
          {o.reference ? `, ${o.reference}` : ''}
        </footer>
      </blockquote>

      <p>{o.explanation}</p>
    </li>
  );
}

/**
 * Relecture du bulletin avec la convention collective / l'accord d'entreprise
 * fournis. C'est une interprétation par IA : chaque point cite le texte (vérifié
 * côté serveur) et le dit clairement, à part de l'audit déterministe.
 */
export function DocumentReviewCard({ review }: { review: DocumentReviewResult }) {
  const ecarts = review.observations.filter((o) => o.verdict === 'ecart').length;
  const aVerifier = review.observations.filter((o) => o.verdict === 'a_verifier').length;
  const hint = [
    ecarts > 0 && `${ecarts} écart${ecarts > 1 ? 's' : ''}`,
    aVerifier > 0 && `${aVerifier} à vérifier`,
  ]
    .filter(Boolean)
    .join(' · ');
  const truncated = review.documents.filter((d) => d.truncated);
  const unused = review.documents.filter((d) => !review.observations.some((o) => o.source === d.kind));

  return (
    <Card>
      <SectionTitle hint={hint || undefined}>Avec vos documents</SectionTitle>

      <p className="mb-3 flex items-start gap-2 text-xs text-muted">
        <FileText size={14} className="mt-0.5 shrink-0" />
        <span>
          Comparaison du bulletin avec {review.documents.length > 1 ? 'les documents' : 'le document'}{' '}
          que vous avez joint{review.documents.length > 1 ? 's' : ''} (
          {review.documents.map((d) => docLabel(d.kind, review.publicSector)).join(', ')}).{' '}
          <strong className="text-[rgb(var(--text))]">Interprétation par IA, à confirmer</strong> :
          chaque point cite le texte, mais l’IA peut se tromper. Demandez confirmation à votre
          gestionnaire de paie avant toute démarche.
        </span>
      </p>

      {review.status === 'ok' && unused.length > 0 && (
        <p className="mb-3 text-xs text-muted">
          Aucun constat tiré de : {unused.map((d) => docLabel(d.kind, review.publicSector)).join(', ')}.
          Rien d’applicable à ce bulletin n’y a été repéré.
        </p>
      )}

      {truncated.length > 0 && (
        <p className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {truncated.map((d) => capital(docLabel(d.kind, review.publicSector))).join(' et ')} :
          document long, seuls les passages repérés comme liés à la paie ont été comparés. D’autres
          dispositions peuvent s’appliquer : une absence de constat ne garantit pas la conformité.
        </p>
      )}

      {review.status === 'unavailable' ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          La comparaison avec vos documents n’a pas pu aboutir (délai dépassé ou service
          momentanément indisponible). L’analyse de base ci-dessus est complète ; vous pouvez
          relancer l’analyse pour retenter la comparaison.
        </p>
      ) : review.observations.length === 0 ? (
        <p className="rounded-xl surface-2 p-3 text-sm text-muted">
          Aucun point de vos documents ne s’applique clairement à ce bulletin — ou rien de ce qu’ils
          prévoient n’est visible sur cette fiche de paie.
        </p>
      ) : (
        <ul className="space-y-3">
          {review.observations.map((o, i) => (
            <Observation key={`${o.source}-${i}`} o={o} isPublic={review.publicSector} />
          ))}
        </ul>
      )}
    </Card>
  );
}
