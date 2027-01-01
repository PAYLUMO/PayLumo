/**
 * Envoie le bulletin au serveur pour lecture + analyse, débloqué par un code
 * d'accès. Le PDF n'est pas conservé côté serveur ; le résultat est mis en
 * cache dans ce navigateur (voir l'appelant).
 */

import type { StoredAnalysis } from '@shared/analysis/types';
import type { ReviewDocument } from '@shared/analysis/documentReview';
import type { Declared } from '@shared/parsing/declared';
import { postJson } from '@/lib/api';

/** Les fonctions serverless de Vercel refusent les corps de requête de plus de 4,5 Mo. */
const MAX_BODY_CHARS = 4_200_000;

const tooLarge = (withDocuments: boolean): AnalyzeOutcome => ({
  kind: 'error',
  message: withDocuments
    ? 'Le bulletin et les documents sont trop volumineux pour être envoyés ensemble (4 Mo au total). Retirez un document ou joignez seulement les extraits utiles.'
    : 'Ce bulletin est trop volumineux pour être envoyé (environ 3 Mo au maximum). Exportez-le à nouveau depuis votre espace RH, ou gardez seulement les pages du bulletin.',
});

export type AnalyzeOutcome =
  | { kind: 'ok'; analysis: StoredAnalysis }
  | { kind: 'bad_code'; message: string }
  | { kind: 'retry'; message: string }
  | { kind: 'busy'; message: string }
  | { kind: 'unreadable'; message: string }
  | { kind: 'payment'; message: string }
  | { kind: 'error'; message: string };

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export async function requestAnalysis(
  code: string,
  file: File,
  conventionLabel?: string | null,
  documents: ReviewDocument[] = [],
  /** précisions facultatives du client (effectif, Alsace-Moselle). */
  declared: Declared = {},
  /** identifiant de la session de paiement, le cas échéant. */
  payment?: string | null,
): Promise<AnalyzeOutcome> {
  let pdfBase64: string;
  try {
    pdfBase64 = toBase64(await file.arrayBuffer());
  } catch {
    return { kind: 'error', message: 'Impossible de lire le fichier. Réessayez.' };
  }

  const body = JSON.stringify({
    code,
    payment: payment || undefined,
    pdf: pdfBase64,
    fileName: file.name,
    convention: conventionLabel || null,
    effectif: declared.effectifBand ?? null,
    regime: declared.regime ?? null,
    secteur: declared.sector ?? null,
    enfants: declared.children ?? null,
    documents: documents.map(({ kind, fileName, text, truncated }) => ({ kind, fileName, text, truncated })),
  });
  if (body.length > MAX_BODY_CHARS) return tooLarge(documents.length > 0);

  let res: Response;
  try {
    res = await postJson('/api/analyze', body);
  } catch {
    return { kind: 'retry', message: 'Serveur injoignable. Réessayez dans un instant.' };
  }

  if (res.ok) {
    try {
      return { kind: 'ok', analysis: (await res.json()) as StoredAnalysis };
    } catch {
      return { kind: 'retry', message: 'La réponse du serveur est arrivée incomplète. Réessayez.' };
    }
  }

  let error: string | undefined;
  try {
    ({ error } = (await res.json()) as { error?: string });
  } catch {
    /* pas de corps JSON */
  }

  switch (error) {
    case 'bad_code':
      return { kind: 'bad_code', message: 'Code d’accès incorrect.' };
    case 'payment_required':
      return { kind: 'error', message: 'L’analyse se lance après le paiement. Rechargez la page puis réessayez.' };
    case 'payment_invalid':
    case 'payment_offer':
      return { kind: 'payment', message: 'Ce paiement ne peut plus être utilisé. Relancez le paiement ; rien n’a été débité pour cette tentative.' };
    case 'retry':
      return { kind: 'retry', message: 'La lecture a échoué temporairement. Réessayez.' };
    case 'busy':
      return { kind: 'busy', message: 'Beaucoup de demandes en ce moment. Réessayez dans quelques minutes.' };
    case 'unreadable':
      return {
        kind: 'unreadable',
        message:
          'Ce bulletin n’a pas pu être lu (scan, photo ou mise en page non reconnue). Essayez le PDF exporté depuis votre espace RH.',
      };
    case 'rate_limited':
      return { kind: 'retry', message: 'Trop de demandes. Réessayez dans quelques minutes.' };
    case 'bad_documents':
      return {
        kind: 'error',
        message: 'Un des documents complémentaires n’a pas pu être utilisé. Retirez-le puis réessayez.',
      };
    case 'too_large':
      return tooLarge(documents.length > 0);
    case 'not_pdf':
    case 'empty':
    case 'missing_pdf':
      return { kind: 'error', message: 'Fichier PDF non valide.' };
    default:
      // réponses de l'hébergeur, sans corps JSON
      if (res.status === 413) return tooLarge(documents.length > 0);
      if (res.status >= 502 && res.status <= 504) {
        return { kind: 'retry', message: 'Le serveur a mis trop de temps à répondre. Réessayez.' };
      }
      return { kind: 'error', message: `Erreur serveur (${res.status}).` };
  }
}
