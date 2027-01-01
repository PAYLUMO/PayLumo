import type { DocSource } from '@shared/extraction';

/** Les documents facultatifs de l'offre Complet (salarié du privé). */
export const DOC_SLOTS: { kind: DocSource; label: string; hint: string }[] = [
  {
    kind: 'convention',
    label: 'Convention collective (PDF)',
    hint: 'Le texte, ou les extraits sur la rémunération, les primes, les congés.',
  },
  {
    kind: 'accord',
    label: 'Accord d’entreprise (PDF)',
    hint: 'Facultatif : primes, temps de travail, congés propres à votre entreprise.',
  },
  {
    kind: 'autre',
    label: 'Autre document (PDF)',
    hint: 'Par exemple le dernier barème des salaires. Évitez un document à votre nom (contrat, courrier). Sans rapport avec la paie, il n’est pas pris en compte.',
  },
];

/** Les emplacements d'un agent public : ses primes sont souvent réparties dans plusieurs textes. */
export const PUBLIC_DOC_SLOTS: { kind: DocSource; label: string; hint: string }[] = [
  {
    kind: 'convention',
    label: 'Délibération sur les primes (PDF)',
    hint: 'Le régime indemnitaire voté par votre employeur (RIFSEEP, IFSE, CIA, sujétions).',
  },
  {
    kind: 'accord',
    label: 'Accord ou règlement interne (PDF)',
    hint: 'Facultatif : temps de travail, dimanches, astreintes, congés.',
  },
  {
    kind: 'autre',
    label: 'Autre document (PDF)',
    hint: 'Par exemple le barème des indemnités. Évitez un document à votre nom (arrêté individuel, courrier).',
  },
  {
    kind: 'delib2',
    label: '2e délibération (PDF)',
    hint: 'Facultatif : dimanches et jours fériés, contraintes horaires, astreintes.',
  },
  {
    kind: 'delib3',
    label: '3e délibération (PDF)',
    hint: 'Facultatif : travaux dangereux ou salissants, autres primes.',
  },
];
