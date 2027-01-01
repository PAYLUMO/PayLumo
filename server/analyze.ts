/**
 * Analyse serveur d'un bulletin : lecture (Claude, puis repli local) →
 * `analyzePayslip` → `StoredAnalysis`. Débloquée seulement après vérification
 * du code d'accès (voir `app.ts`).
 */

import {
  extractWithClaude,
  reviewWithDocuments,
  ClaudeBusyError,
  ClaudeRefusalError,
  ClaudeUnusableError,
} from './claude.js';
import { sanitizeReview, type DocumentReviewResult, type ReviewDocument } from '../shared/analysis/documentReview.js';
import { getNodePdfjs } from './localPdf.js';
import { extractPdfText } from '../shared/parsing/pdf-core.js';
import { extractPayslip } from '../shared/parsing/extract.js';
import { payslipFromRaw } from '../shared/parsing/fromRaw.js';
import { applyDeclared, type Declared } from '../shared/parsing/declared.js';
import { analyzePayslip } from '../shared/analysis/engine.js';
import type { StoredAnalysis } from '../shared/analysis/types.js';
import type { Payslip } from '../shared/parsing/model.js';
import { MONTH_NAMES } from '../shared/lib/dates.js';

/** Erreur « le bulletin n'est pas exploitable » (scan, mise en page inconnue). */
export class UnreadableError extends Error {}
/** Erreur transitoire (réessai possible). */
export class TransientError extends Error {}
/** Trop de monde : le navigateur patiente puis relance. */
export class BusyError extends Error {}

function makeId(): string {
  return `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildStored(
  payslip: Payslip,
  reader: 'ai' | 'local',
  fileName: string,
  conventionLabel?: string | null,
  declared?: Declared,
): StoredAnalysis {
  payslip = applyDeclared(payslip, declared);
  const result = analyzePayslip(payslip, { conventionLabel });
  const { month, year } = payslip.period.value;
  const periode = month && year ? `${MONTH_NAMES[month - 1]} ${year}` : 'Période inconnue';
  const employeur = payslip.employer.name ? ` · ${payslip.employer.name}` : '';
  return {
    id: makeId(),
    createdAt: Date.now(),
    fileName,
    label: `${periode}${employeur}`,
    reader,
    payslip,
    result,
  };
}

async function readLocal(pdfBytes: Uint8Array): Promise<Payslip> {
  const pdfjs = await getNodePdfjs();
  const doc = await extractPdfText(pdfjs, pdfBytes);
  return extractPayslip(doc);
}

/**
 * Relecture avec les documents fournis. Ne lève JAMAIS : si elle échoue (délai,
 * panne, réponse inexploitable), l'analyse de base reste valable et on le dit.
 */
async function runReview(
  pdfBase64: string,
  docs: ReviewDocument[],
  publicSector: boolean,
): Promise<DocumentReviewResult> {
  const documents = docs.map(({ kind, fileName, truncated }) => ({ kind, fileName, truncated }));
  try {
    const raw = await reviewWithDocuments(pdfBase64, docs, publicSector);
    const { observations, discarded } = sanitizeReview(raw, docs);
    return { status: 'ok', documents, observations, discarded, publicSector };
  } catch (err) {
    console.error('[review] indisponible:', err instanceof Error ? err.message : err);
    return { status: 'unavailable', documents, observations: [], discarded: 0, publicSector };
  }
}

/** Passage au Complet : seule la comparaison avec les documents est faite, le bulletin est déjà analysé. */
export const runUpgrade = (pdfBase64: string, docs: ReviewDocument[], publicSector: boolean) =>
  runReview(pdfBase64, docs, publicSector);

/**
 * @param pdfBase64 le PDF (base64 sans préfixe data:)
 * @param fileName  pour l'étiquette de l'analyse
 * @param conventionLabel libellé de convention choisi par l'utilisateur, le cas échéant
 * @param documents convention collective / accord d'entreprise joints (texte déjà extrait)
 * @param declared précisions du client (effectif, Alsace-Moselle) ; elles priment sur la lecture
 */
export async function runAnalysis(
  pdfBase64: string,
  fileName: string,
  conventionLabel?: string | null,
  documents: ReviewDocument[] = [],
  declared?: Declared,
): Promise<StoredAnalysis> {
  // La relecture part en parallèle de la lecture du bulletin : le délai total
  // reste celui de la plus lente, pas la somme.
  const review = documents.length > 0 ? runReview(pdfBase64, documents, declared?.sector === 'public') : null;
  const stored = await readAndAnalyze(pdfBase64, fileName, conventionLabel, declared);
  if (review) stored.documentReview = await review;
  if (stored.documentReview?.status === 'ok') {
    const partial = stored.result.findings.find((f) => f.id === 'statut:fonction-publique');
    if (partial) partial.detail += ' Vos documents ont aussi été comparés au bulletin (voir « Avec vos documents »), à confirmer.';
  }
  return stored;
}

async function readAndAnalyze(
  pdfBase64: string,
  fileName: string,
  conventionLabel?: string | null,
  declared?: Declared,
): Promise<StoredAnalysis> {
  const pdfBytes = Buffer.from(pdfBase64, 'base64');

  // 1. Lecture par l'IA
  try {
    const raw = await extractWithClaude(pdfBase64);
    if (!raw.isPayslip) throw new UnreadableError('le document ne semble pas être un bulletin de paie');
    const stored = buildStored(payslipFromRaw(raw), 'ai', fileName, conventionLabel, declared);
    if (!stored.result.summary.canAnalyze) {
      // l'IA a répondu mais l'extraction est trop pauvre pour analyser
      return await tryLocalOrFail(pdfBytes, fileName, conventionLabel, declared);
    }
    return stored;
  } catch (err) {
    if (err instanceof UnreadableError) {
      // l'IA affirme que ce n'est pas un bulletin — tenter quand même le local
      return await tryLocalOrFail(pdfBytes, fileName, conventionLabel, declared);
    }
    // saturation : surtout pas de repli sur la lecture locale, moins fiable
    if (err instanceof ClaudeBusyError) throw new BusyError(err.message);
    if (err instanceof ClaudeRefusalError) {
      return await tryLocalOrFail(pdfBytes, fileName, conventionLabel, declared);
    }
    if (err instanceof ClaudeUnusableError) {
      // panne transitoire probable (5xx, timeout, quota) → essayer le local ;
      // si le local échoue aussi, on renvoie une erreur transitoire (réessai gratuit)
      try {
        return await requireAnalyzable(await readLocal(pdfBytes), fileName, conventionLabel, declared);
      } catch {
        throw new TransientError(err.message);
      }
    }
    throw err;
  }
}

async function tryLocalOrFail(
  pdfBytes: Uint8Array,
  fileName: string,
  conventionLabel?: string | null,
  declared?: Declared,
): Promise<StoredAnalysis> {
  try {
    return await requireAnalyzable(await readLocal(pdfBytes), fileName, conventionLabel, declared);
  } catch (e) {
    if (e instanceof UnreadableError) throw e;
    throw new UnreadableError('lecture impossible (PDF non textuel ou mise en page non reconnue)');
  }
}

async function requireAnalyzable(
  payslip: Payslip,
  fileName: string,
  conventionLabel?: string | null,
  declared?: Declared,
): Promise<StoredAnalysis> {
  const stored = buildStored(payslip, 'local', fileName, conventionLabel, declared);
  if (!stored.result.summary.canAnalyze) {
    throw new UnreadableError('informations insuffisantes pour analyser ce bulletin');
  }
  return stored;
}
