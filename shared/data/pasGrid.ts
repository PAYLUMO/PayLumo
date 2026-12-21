/**
 * Grille des taux par défaut (« taux neutre ») du prélèvement à la source —
 * contribuables domiciliés en métropole ou hors de France.
 *
 * Source : BOFiP-Impôts, BOI-BAREME-000037 (version du 07/04/2026), § I —
 * « Grille des taux par défaut … à compter du 1er mai 2026 » (limites relevées de
 * 0,9 % par l'article 4 de la loi de finances pour 2026, n° 2026-103).
 * https://bofip.impots.gouv.fr/bofip/11255-PGP.html/identifiant=BOI-BAREME-000037-20260407
 *
 * ⚠️ Grille à revérifier à chaque évolution (elle est indexée). Les grilles
 * Guadeloupe / Martinique / La Réunion et Guyane / Mayotte ne sont pas modélisées.
 */

export const PAS_GRID_EFFECTIVE_FROM = '2026-05-01';

/** [borne haute exclue de la base mensuelle de prélèvement (€), taux (%)] — la dernière tranche est ouverte. */
export const PAS_GRID: ReadonlyArray<readonly [number, number]> = [
  [1635, 0],
  [1698, 0.5],
  [1807, 1.3],
  [1928, 2.1],
  [2060, 2.9],
  [2170, 3.5],
  [2315, 4.1],
  [2738, 5.3],
  [3135, 7.5],
  [3571, 9.9],
  [4019, 11.9],
  [4690, 13.8],
  [5624, 15.8],
  [7037, 17.9],
  [8789, 20],
  [12200, 24],
  [16523, 28],
  [25937, 33],
  [55558, 38],
];

/** Taux au-delà de la dernière borne (base ≥ 55 558 €). */
export const PAS_GRID_TOP_RATE = 43;

/**
 * Grille 2027 (métropole) : loi de finances pour 2027, texte définitif T.A. n° 413
 * du 18 décembre 2026, article 2. Applicable aux revenus perçus à compter du
 * premier jour du troisième mois suivant la promulgation : 1er mars 2027 si la loi
 * est promulguée en décembre 2026. ⚠️ Date à confirmer à la promulgation.
 */
export const PAS_GRID_2027_EFFECTIVE_FROM = '2027-03-01';

export const PAS_GRID_2027: ReadonlyArray<readonly [number, number]> = [
  [1671, 0],
  [1735, 0.5],
  [1847, 1.3],
  [1970, 2.1],
  [2105, 2.9],
  [2218, 3.5],
  [2366, 4.1],
  [2798, 5.3],
  [3204, 7.5],
  [3650, 9.9],
  [4107, 11.9],
  [4793, 13.8],
  [5748, 15.8],
  [7192, 17.9],
  [8982, 20],
  [12468, 24],
  [16887, 28],
  [26508, 33],
  [56780, 38],
];

/** Taux par défaut applicable à une base mensuelle de prélèvement (= net imposable du mois), en %. */
export function neutralPasRate(
  baseMensuelle: number,
  grid: ReadonlyArray<readonly [number, number]> = PAS_GRID,
  topRate: number = PAS_GRID_TOP_RATE,
): number {
  for (const [limit, rate] of grid) if (baseMensuelle < limit) return rate;
  return topRate;
}
