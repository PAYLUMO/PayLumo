/**
 * Lecture, dans le navigateur, d'un document complémentaire (convention
 * collective, accord d'entreprise). Seul le TEXTE part au serveur — pas le PDF :
 * ces documents sont volumineux (la requête serveur est plafonnée à 4,5 Mo) et
 * n'ont besoin d'aucun masquage, ils ne contiennent pas de données personnelles.
 */

import type { DocSource } from '@shared/extraction';
import { MAX_DOC_CHARS, type ReviewDocument } from '@shared/analysis/documentReview';

/** Taille maximale lue localement (le fichier ne quitte pas l'appareil). */
const MAX_FILE_BYTES = 40 * 1024 * 1024;
/** En dessous : pas de couche texte, c'est un scan. */
const MIN_TEXT_CHARS = 200;

export interface LoadedDoc extends ReviewDocument {
  pages: number;
  /** dernière page incluse dans le texte envoyé. */
  pagesRead: number;
}

export type LoadResult = { ok: true; doc: LoadedDoc } | { ok: false; reason: string };

export async function loadDocument(kind: DocSource, file: File): Promise<LoadResult> {
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
    return { ok: false, reason: 'Merci de sélectionner un fichier PDF.' };
  }
  if (file.size > MAX_FILE_BYTES) {
    return { ok: false, reason: 'Fichier trop volumineux (40 Mo maximum).' };
  }

  let pdf;
  try {
    const { readPdfText } = await import('@/features/parsing/pdf');
    pdf = await readPdfText(await file.arrayBuffer());
  } catch {
    return { ok: false, reason: 'PDF illisible ou endommagé.' };
  }
  if (pdf.charCount < MIN_TEXT_CHARS) {
    return {
      ok: false,
      reason:
        'Ce PDF ne contient pas de texte : c’est probablement un scan ou une photo. Utilisez la version texte du document (Ctrl+F doit y trouver des mots).',
    };
  }

  // Texte page par page, repérée par « [page N] » pour que les références
  // citées par l'analyse renvoient à une vraie page du document.
  const out: string[] = [];
  let size = 0;
  let currentPage = 0;
  let pagesRead = 0;
  let truncated = false;
  for (const line of pdf.lines) {
    const header = line.page !== currentPage ? `[page ${line.page}]\n` : '';
    const chunk = `${header}${line.text}\n`;
    if (size + chunk.length > MAX_DOC_CHARS) {
      truncated = true;
      break;
    }
    out.push(chunk);
    size += chunk.length;
    currentPage = line.page;
    pagesRead = line.page;
  }

  return {
    ok: true,
    doc: { kind, fileName: file.name.slice(0, 120), text: out.join(''), truncated, pages: pdf.pageCount, pagesRead },
  };
}
