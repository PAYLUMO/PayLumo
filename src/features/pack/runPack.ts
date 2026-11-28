/**
 * Déroulement d'un pack : les bulletins sont analysés UN PAR UN (chaque requête
 * reste dans les limites du serveur, et les documents mis en cache resservent).
 *
 * Deux règles d'argent : un bulletin déjà réussi n'est jamais relancé, et on
 * s'arrête après deux échecs de suite liés au service (panne, crédits épuisés)
 * au lieu d'enchaîner douze appels voués à échouer.
 */

import type { StoredAnalysis } from '@shared/analysis/types';
import type { AnalyzeOutcome } from '@/features/import/requestAnalysis';

export const MAX_CONSECUTIVE_FAILURES = 2;

export type PackStatus =
  | { s: 'waiting' }
  | { s: 'working'; step: 'masking' | 'analyzing' }
  | { s: 'done'; analysisId: string }
  | { s: 'failed'; message: string };

export interface PackItem {
  key: string;
  file: File;
  status: PackStatus;
}

export interface PackDeps {
  /** masquage local du n° de sécurité sociale et de l'adresse. */
  redact: (file: File) => Promise<File>;
  analyze: (file: File) => Promise<AnalyzeOutcome>;
  save: (analysis: StoredAnalysis) => Promise<void>;
}

export type PackStop = { reason: 'bad_code' | 'service'; message: string } | null;

export async function runPack(
  items: PackItem[],
  deps: PackDeps,
  onChange: (items: PackItem[]) => void,
): Promise<{ items: PackItem[]; stopped: PackStop }> {
  let current = items;
  const set = (key: string, status: PackStatus) => {
    current = current.map((it) => (it.key === key ? { ...it, status } : it));
    onChange(current);
  };

  let failuresInARow = 0;

  for (const item of items) {
    if (item.status.s === 'done') continue;

    set(item.key, { s: 'working', step: 'masking' });
    let toSend = item.file;
    try {
      toSend = await deps.redact(item.file);
    } catch {
      /* échec du masquage : même règle que l'analyse à l'unité, on envoie l'original */
    }

    set(item.key, { s: 'working', step: 'analyzing' });
    let outcome: AnalyzeOutcome;
    try {
      outcome = await deps.analyze(toSend);
    } catch {
      outcome = { kind: 'error', message: 'L’analyse a échoué. Réessayez.' };
    }

    if (outcome.kind === 'ok') {
      await deps.save(outcome.analysis);
      set(item.key, { s: 'done', analysisId: outcome.analysis.id });
      failuresInARow = 0;
      continue;
    }

    set(item.key, { s: 'failed', message: outcome.message });

    if (outcome.kind === 'bad_code') {
      return { items: current, stopped: { reason: 'bad_code', message: outcome.message } };
    }
    // « illisible » tient à ce fichier-là, pas au service : on continue.
    if (outcome.kind === 'unreadable') {
      failuresInARow = 0;
      continue;
    }
    failuresInARow++;
    if (failuresInARow >= MAX_CONSECUTIVE_FAILURES) {
      return {
        items: current,
        stopped: {
          reason: 'service',
          message:
            'Deux bulletins de suite ont échoué : le pack est mis en pause. Les bulletins déjà analysés sont conservés ; vous pourrez reprendre les autres.',
        },
      };
    }
  }

  return { items: current, stopped: null };
}
