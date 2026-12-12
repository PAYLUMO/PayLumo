/**
 * Référentiel de paie PAR PÉRIODE : plafonds, SMIC, taux de cotisations, grille
 * du prélèvement à la source. Un bulletin est contrôlé avec les valeurs en
 * vigueur À SA DATE, jamais avec « les valeurs du moment ».
 *
 * Chaque série est une liste d'entrées datées (`from`, éventuellement `until`).
 * Une valeur qui change EN COURS D'ANNÉE (SMIC, taux, grille) = une nouvelle
 * entrée avec sa date d'effet ; l'ancienne reste valable avant cette date.
 *
 * Les valeurs elles-mêmes vivent dans `params.ts`, `rates2026.ts` et `pasGrid.ts`
 * (millésime 2026). Ce module ajoute la période, la source et l'état de
 * validation. Pour l'année suivante : ajouter les entrées, ne rien effacer.
 *
 * `validated: null` = valeur relevée sur des sources officielles mais pas encore
 * relue et signée. Voir `npm run referentiel:check`.
 */

import { PASS, PMSS, SMIC_2026, type SmicPeriod } from './params.js';
import { RATES_2026, type RateRef } from './rates2026.js';
import { PAS_GRID, PAS_GRID_EFFECTIVE_FROM, PAS_GRID_TOP_RATE } from './pasGrid.js';

export interface Validation {
  by: string;
  /** date de la validation (ISO). */
  on: string;
}

export interface Dated {
  /** premier jour d'application (ISO). */
  from: string;
  /** dernier jour d'application (ISO) ; absent = jusqu'à l'entrée suivante. */
  until?: string;
  source: string;
  validated: Validation | null;
}

export interface PlafondEntry extends Dated {
  pmss: number;
  pass: number;
}
export interface SmicEntry extends Dated, SmicPeriod {}
export interface RatesEntry extends Dated {
  rates: RateRef[];
}
export interface PasGridEntry extends Dated {
  grid: ReadonlyArray<readonly [number, number]>;
  topRate: number;
}

export interface Referentiel {
  plafonds: PlafondEntry[];
  smic: SmicEntry[];
  rates: RatesEntry[];
  pasGrids: PasGridEntry[];
}

const END_2026 = '2026-12-31';

const SMIC_SOURCES = [
  'Revalorisation annuelle du 1er janvier 2026',
  'Revalorisation automatique du 1er juin 2026',
  'Décret n° 2026-1082 du 25 novembre 2026 (JO du 26) — relèvement anticipé',
];

export const REFERENTIEL: Referentiel = {
  plafonds: [
    {
      from: '2026-01-01',
      until: END_2026,
      pmss: PMSS,
      pass: PASS,
      source: 'Arrêté du 22 décembre 2025 (plafond de la Sécurité sociale 2026)',
      validated: null,
    },
  ],
  smic: SMIC_2026.map((s, i) => ({ ...s, source: SMIC_SOURCES[i] ?? 'À renseigner', validated: null })),
  rates: [
    {
      from: '2026-01-01',
      until: END_2026,
      rates: RATES_2026,
      source: 'BOSS, URSSAF, Agirc-Arrco (Chiffr’Agirc-Arrco 2026) — détail ligne par ligne : voir RATE_SOURCES',
      validated: null,
    },
  ],
  pasGrids: [
    {
      from: PAS_GRID_EFFECTIVE_FROM,
      until: END_2026,
      grid: PAS_GRID,
      topRate: PAS_GRID_TOP_RATE,
      source: 'BOFiP BOI-BAREME-000037 (version du 07/04/2026), métropole',
      validated: null,
    },
  ],
};

const covers = (e: Dated, date: string, next?: Dated) =>
  date >= e.from && (e.until ? date <= e.until : next ? date < next.from : true);

/** L'entrée d'une série en vigueur à une date, ou null. */
export function entryAt<T extends Dated>(series: T[], date: string): T | null {
  const sorted = [...series].sort((a, b) => a.from.localeCompare(b.from));
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (covers(sorted[i], date, sorted[i + 1])) return sorted[i];
  }
  return null;
}

export interface ResolvedReferentiel {
  date: string;
  plafond: PlafondEntry;
  smic: SmicEntry;
  rates: RatesEntry;
  /** null : pas de grille connue à cette date (le contrôle du prélèvement est alors ignoré). */
  pas: PasGridEntry | null;
}

/** Tout ce qui s'applique à une date. `null` si le référentiel ne la couvre pas. */
export function resolveAt(date: string, ref: Referentiel = REFERENTIEL): ResolvedReferentiel | null {
  const plafond = entryAt(ref.plafonds, date);
  const smic = entryAt(ref.smic, date);
  const rates = entryAt(ref.rates, date);
  if (!plafond || !smic || !rates) return null;
  return { date, plafond, smic, rates, pas: entryAt(ref.pasGrids, date) };
}

export type PeriodResolution =
  | { coverage: 'covered'; at: ResolvedReferentiel }
  /** aucune table pour ce mois (ex. une autre année). */
  | { coverage: 'uncovered' }
  /** une valeur change au milieu du mois : on ne tranche pas. */
  | { coverage: 'mixed'; changed: string[] };

const lastDay = (year: number, month: number) =>
  `${year}-${String(month).padStart(2, '0')}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, '0')}`;

/**
 * Référentiel d'un mois de paie. Si une valeur (plafond, SMIC, taux, grille)
 * change entre le 1er et le dernier jour du mois, le résultat est `mixed` :
 * mieux vaut ne pas comparer que comparer avec la mauvaise valeur.
 */
export function resolvePeriod(month: number, year: number, ref: Referentiel = REFERENTIEL): PeriodResolution {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const a = resolveAt(first, ref);
  const b = resolveAt(lastDay(year, month), ref);
  if (!a && !b) return { coverage: 'uncovered' };
  if (!a || !b) return { coverage: 'mixed', changed: ['couverture du référentiel'] };
  const changed = (
    [
      ['plafond', a.plafond !== b.plafond],
      ['SMIC', a.smic !== b.smic],
      ['taux de cotisations', a.rates !== b.rates],
      ['grille du prélèvement à la source', a.pas !== b.pas],
    ] as const
  )
    .filter(([, diff]) => diff)
    .map(([name]) => name);
  return changed.length ? { coverage: 'mixed', changed } : { coverage: 'covered', at: a };
}

/** Sources ligne par ligne, à préciser au fil de la validation (page exacte). */
export const RATE_SOURCES: Record<string, string> = {
  RETRAITE_COMPLEMENTAIRE_T1: 'Agirc-Arrco — https://reglementation.agirc-arrco.fr/home/liste-fiche-reglementaires/listes-area/liste-de-fiches-reglementaires/taux-de-cotisations.html',
  RETRAITE_COMPLEMENTAIRE_T2: 'Agirc-Arrco — taux de cotisations (même page)',
  CEG_T1: 'Agirc-Arrco — taux de cotisations (même page)',
  CEG_T2: 'Agirc-Arrco — taux de cotisations (même page)',
  CET: 'Agirc-Arrco — taux de cotisations (même page)',
  CSG_DEDUCTIBLE: 'URSSAF — https://www.urssaf.fr/accueil/employeur/cotisations/liste-cotisations/csg-crds.html',
  CSG_NON_DEDUCTIBLE: 'URSSAF — page CSG-CRDS (même page)',
  CRDS: 'URSSAF — page CSG-CRDS (même page)',
  CSG_CRDS_NON_DEDUCTIBLE: 'URSSAF — page CSG-CRDS (même page)',
};
export const DEFAULT_RATE_SOURCE = 'URSSAF / BOSS — page exacte à renseigner';
