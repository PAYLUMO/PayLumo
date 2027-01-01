/**
 * Lecture, dans le navigateur, d'un document complémentaire (convention
 * collective, accord d'entreprise). Seul le TEXTE part au serveur — pas le PDF :
 * ces documents sont volumineux (la requête serveur est plafonnée à 4,5 Mo) et
 * n'ont besoin d'aucun masquage, ils ne contiennent pas de données personnelles.
 */

import type { DocSource } from '@shared/extraction';
import { docBudget, MAX_DOC_CHARS, type ReviewDocument } from '@shared/analysis/documentReview';
import { findAddress } from './address';
import { findIban } from './iban';
import { findNir } from './nir';
import { bulletinTerms, selectPassages, type DocLine } from './selectPassages';

/** Taille maximale lue localement (le fichier ne quitte pas l'appareil). */
const MAX_FILE_BYTES = 40 * 1024 * 1024;
/** En dessous : pas de couche texte, c'est un scan. */
const MIN_TEXT_CHARS = 200;

export interface LoadedDoc extends ReviewDocument {
  pages: number;
  /** document entier, gardé dans le navigateur pour choisir les passages. */
  lines: DocLine[];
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

  // « autre document » : on ne sait pas ce qu'il contient, on masque n° SS, adresses et IBAN
  const lines = pdf.lines.map((l) => ({ page: l.page, text: kind !== 'convention' && kind !== 'accord' ? maskPersonal(l.text) : l.text }));
  const { text, excerpts } = selectPassages(lines, MAX_DOC_CHARS);
  return {
    ok: true,
    doc: { kind, fileName: file.name.slice(0, 120), text, truncated: excerpts, pages: pdf.pageCount, lines },
  };
}

/** Remplace les numéros de sécurité sociale et les adresses et les IBAN repérés par « [masqué] ». */
export function maskPersonal(text: string): string {
  const hits = [...findNir(text), ...findAddress(text), ...findIban(text)].sort((a, b) => b.index - a.index);
  let out = text;
  let limit = text.length;
  for (const h of hits) {
    if (h.end > limit) continue;
    out = `${out.slice(0, h.index)}[masqué]${out.slice(h.end)}`;
    limit = h.index;
  }
  return out;
}

/**
 * Au lancement : pour un document long, on refait la sélection en tenant compte
 * des lignes du bulletin (lu ici, dans le navigateur ; rien n'est envoyé en plus).
 */
export async function tailorDocuments(docs: LoadedDoc[], bulletin: File): Promise<LoadedDoc[]> {
  const max = docBudget(docs.length);
  const tooLong = (d: LoadedDoc) => d.truncated || d.text.length > max;
  if (!docs.some(tooLong)) return docs;
  let terms: string[] = [];
  try {
    const { readPdfText } = await import('@/features/parsing/pdf');
    const read = await readPdfText(await bulletin.arrayBuffer());
    terms = bulletinTerms(read.lines.map((l) => l.text));
  } catch {
    terms = []; // la sélection générale reste valable
  }
  return docs.map((d) => (tooLong(d) ? { ...d, truncated: true, text: selectPassages(d.lines, max, terms).text } : d));
}
