/**
 * Attente quand le service d'IA est saturé : on patiente puis on relance, au lieu
 * d'afficher un échec. Ce n'est PAS une file ordonnée entre utilisateurs (il
 * faudrait un stockage partagé) : chaque navigateur attend de son côté.
 */

import type { AnalyzeOutcome } from './requestAnalysis';

/** attentes successives, en secondes (environ 4 minutes au total). */
export const QUEUE_DELAYS = [10, 20, 30, 45, 60, 60];

export interface QueueOptions {
  /** secondes restantes avant le prochain essai ; null pendant un essai. */
  onWait: (seconds: number | null) => void;
  /** vrai si l'utilisateur a quitté la file ou la page. */
  cancelled: () => boolean;
  sleep?: (ms: number) => Promise<void>;
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function waitInLine(
  attempt: () => Promise<AnalyzeOutcome>,
  { onWait, cancelled, sleep = pause }: QueueOptions,
): Promise<AnalyzeOutcome> {
  const left: AnalyzeOutcome = { kind: 'error', message: 'Vous avez quitté la file d’attente.' };
  let outcome = await attempt();
  for (const delay of QUEUE_DELAYS) {
    if (outcome.kind !== 'busy') break;
    // décalage aléatoire : tout le monde ne revient pas à la même seconde
    for (let s = delay + Math.floor(Math.random() * 5); s > 0; s--) {
      if (cancelled()) return left;
      onWait(s);
      await sleep(1000);
    }
    if (cancelled()) return left;
    onWait(null);
    outcome = await attempt();
  }
  onWait(null);
  return outcome;
}
