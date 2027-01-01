/**
 * Documents complémentaires (convention collective, accord d'entreprise) et
 * validation déterministe de la relecture faite par l'IA.
 *
 * L'IA interprète ici (contrairement à la transcription du bulletin) : pour que
 * ses constats restent vérifiables, chacun doit citer mot pour mot le texte
 * source. `sanitizeReview` écarte tout constat dont la citation n'existe pas
 * réellement dans le document indiqué — un constat sans preuve ne s'affiche pas.
 */

import type { DocObservation, DocSource } from '../extraction.js';

/** Plafond de texte lu par document (≈ 70 000 jetons) : coût et délai maîtrisés. */
export const MAX_DOC_CHARS = 250_000;

/** Place laissée à chaque document : au-delà de trois, ils se partagent le même total (coût et taille d'envoi). */
export const docBudget = (count: number): number =>
  Math.min(MAX_DOC_CHARS, Math.floor((3 * MAX_DOC_CHARS) / Math.max(1, count)));
/** Nombre maximal de constats conservés. */
export const MAX_OBSERVATIONS = 12;
/** Nombre maximal de constats « conforme » (les écarts passent toujours avant). */
export const MAX_CONFORMES = 3;
/** Une citation plus courte que ça (une fois normalisée) ne prouve rien. */
export const MIN_QUOTE_CHARS = 20;
/** Une ligne de barème (libellé + chiffres) est courte mais précise : « Zone 4 : 30-40 km 6,90 € ». */
export const MIN_TABLE_ROW_CHARS = 12;

const provesEnough = (s: string) =>
  s.length >= MIN_QUOTE_CHARS ||
  (s.length >= MIN_TABLE_ROW_CHARS && /[a-z]{3}/.test(s) && (s.match(/\d/g)?.length ?? 0) >= 3);

export interface ReviewDocument {
  kind: DocSource;
  fileName: string;
  text: string;
  /** vrai si le texte a été tronqué au plafond de lecture. */
  truncated: boolean;
}

const DOC_LABELS = {
  prive: { convention: 'convention collective', accord: 'accord d’entreprise', autre: 'autre document', delib2: 'autre document', delib3: 'autre document' },
  public: { convention: 'délibération (primes)', accord: 'accord ou règlement interne', autre: 'autre document', delib2: '2e délibération', delib3: '3e délibération' },
} as const;

/** Nom d'un document joint, selon que le client est agent public ou salarié du privé. */
export const docLabel = (kind: keyof (typeof DOC_LABELS)['prive'], isPublic?: boolean): string =>
  DOC_LABELS[isPublic ? 'public' : 'prive'][kind];

export interface DocumentReviewResult {
  /** documents d'un agent public (délibérations, règlement). */
  publicSector?: boolean;
  /** `unavailable` : la relecture n'a pas abouti (délai, panne) — l'analyse de base reste valable. */
  status: 'ok' | 'unavailable';
  documents: { kind: DocSource; fileName: string; truncated: boolean }[];
  observations: DocObservation[];
  /** constats écartés faute de citation vérifiable. */
  discarded: number;
}

/** minuscules, sans accents, tout ce qui n'est pas alphanumérique supprimé. */
function squash(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * La citation figure-t-elle dans le texte ? Comparaison insensible à la casse,
 * aux accents, à la ponctuation et aux sauts de ligne / césures du PDF. Les
 * points de suspension (« … », « [...] ») coupent la citation en segments qui
 * doivent chacun être présents, dans l'ordre.
 */
export function quoteInText(quote: string, text: string): boolean {
  const haystack = squash(text);
  const segments = quote
    .split(/\[?\s*(?:\.{3}|…)\s*\]?/)
    .map(squash)
    .filter((s) => s.length > 0);
  if (segments.length === 0) return false;
  if (!segments.some(provesEnough)) return false;

  let from = 0;
  for (const seg of segments) {
    // un fragment trop court (ex. « art. 3 ») ne se vérifie pas seul : ignoré
    if (seg.length < 8) continue;
    const at = haystack.indexOf(seg, from);
    if (at === -1) return false;
    from = at + seg.length;
  }
  return true;
}

const VERDICT_ORDER = { ecart: 0, a_verifier: 1, conforme: 2 } as const;

/**
 * Ne garde que les constats prouvables : un document de cette source a bien été
 * fourni et la citation y figure. Écarts d'abord, au plus {@link MAX_CONFORMES}
 * « conforme », au plus {@link MAX_OBSERVATIONS} au total.
 */
export function sanitizeReview(
  raw: DocObservation[],
  docs: ReviewDocument[],
): { observations: DocObservation[]; discarded: number } {
  const textByKind = new Map<DocSource, string>();
  for (const d of docs) textByKind.set(d.kind, d.text);

  const proven = raw.filter((o) => {
    const text = textByKind.get(o.source);
    return text !== undefined && quoteInText(o.quote, text);
  });

  const sorted = [...proven].sort((a, b) => VERDICT_ORDER[a.verdict] - VERDICT_ORDER[b.verdict]);

  let conformes = 0;
  const kept: DocObservation[] = [];
  for (const o of sorted) {
    if (kept.length >= MAX_OBSERVATIONS) break;
    if (o.verdict === 'conforme') {
      if (conformes >= MAX_CONFORMES) continue;
      conformes++;
    }
    kept.push(o);
  }
  return { observations: kept, discarded: raw.length - proven.length };
}
