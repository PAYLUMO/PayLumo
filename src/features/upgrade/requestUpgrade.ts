/** Demande la seule comparaison avec les documents, pour un bulletin déjà analysé. */

import type { DocumentReviewResult, ReviewDocument } from '@shared/analysis/documentReview';
import { postJson } from '@/lib/api';

export type UpgradeOutcome =
  | { kind: 'ok'; review: DocumentReviewResult }
  | { kind: 'error'; message: string; /** le paiement réservé ne peut plus servir */ paymentLost?: boolean };

const MESSAGES: Record<string, string> = {
  bad_code: 'Code d’accès incorrect.',
  payment_required: 'La comparaison se lance après le paiement.',
  rate_limited: 'Trop de demandes. Réessayez dans quelques minutes.',
  bad_documents: 'Un des documents n’a pas pu être utilisé. Retirez-le puis réessayez.',
  too_large: 'Le bulletin et les documents sont trop volumineux (4 Mo au total). Retirez un document.',
};

export async function requestUpgrade(input: {
  code: string;
  file: File;
  documents: ReviewDocument[];
  publicSector: boolean;
  payment?: string | null;
}): Promise<UpgradeOutcome> {
  const bytes = new Uint8Array(await input.file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const body = JSON.stringify({
    code: input.code,
    payment: input.payment || undefined,
    pdf: btoa(bin),
    secteur: input.publicSector ? 'public' : 'prive',
    documents: input.documents.map(({ kind, fileName, text, truncated }) => ({ kind, fileName, text, truncated })),
  });
  if (body.length > 4_200_000) return { kind: 'error', message: MESSAGES.too_large };

  try {
    const res = await postJson('/api/upgrade', body);
    const data = (await res.json().catch(() => ({}))) as { documentReview?: DocumentReviewResult; error?: string };
    if (res.ok && data.documentReview) {
      if (data.documentReview.status !== 'ok') {
        return {
          kind: 'error',
          message: 'La comparaison n’a pas abouti. Rien n’a été débité ; vous pouvez réessayer.',
          paymentLost: true,
        };
      }
      return { kind: 'ok', review: data.documentReview };
    }
    if (data.error === 'payment_invalid') {
      return { kind: 'error', message: 'Ce paiement ne peut plus être utilisé. Relancez-le.', paymentLost: true };
    }
    return { kind: 'error', message: MESSAGES[data.error ?? ''] ?? 'La comparaison a échoué. Réessayez.' };
  } catch {
    return { kind: 'error', message: 'Serveur injoignable. Réessayez dans un instant.' };
  }
}
