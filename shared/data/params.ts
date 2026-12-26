/**
 * Paramètres légaux de paie — millésime 2026.
 *
 * Sources :
 * - Plafond de la Sécurité sociale : arrêté du 22 décembre 2025
 *   (PMSS 4 005 € / PASS 48 060 €).
 * - SMIC : revalorisation annuelle au 1er janvier 2026 (+1,18 %) → 12,02 €/h ;
 *   revalorisation automatique au 1er juin 2026 (+2,41 %) → 12,31 €/h ;
 *   relèvement anticipé au 1er décembre 2026 (+1,6 %) → 12,51 €/h, soit
 *   1 897,35 € bruts/mois (décret n° 2026-1082 du 25 novembre 2026, JO du 26 ;
 *   vu sur code.travail.gouv.fr et service-public.gouv.fr).
 * - urssaf.fr / boss.gouv.fr pour les seuils et abattements.
 *
 * ⚠️ À revérifier chaque année sur les sources officielles.
 */

export const REFERENCE_YEAR = 2026 as const;

/** Plafond mensuel de la Sécurité sociale 2026. */
export const PMSS = 4005;
/** Plafond annuel de la Sécurité sociale 2026. */
export const PASS = 48060;

/** Valeur du SMIC horaire brut selon la période (dernier seuil <= date). */
export interface SmicPeriod {
  from: string; // ISO
  horaire: number;
  mensuel151_67: number;
}

export const SMIC_2026: SmicPeriod[] = [
  { from: '2026-01-01', horaire: 12.02, mensuel151_67: 1823.03 },
  { from: '2026-06-01', horaire: 12.31, mensuel151_67: 1867.02 },
  { from: '2026-12-01', horaire: 12.51, mensuel151_67: 1897.35 },
];

export function smicAt(dateISO: string): SmicPeriod {
  const applicable = [...SMIC_2026].reverse().find((p) => dateISO >= p.from);
  return applicable ?? SMIC_2026[0];
}

/** Durée légale mensuelle (35 h/semaine). */
export const DUREE_LEGALE_MENSUELLE = 151.67;

/** CSG/CRDS : abattement d'assiette de 1,75 % (assiette = 98,25 % du brut)
 *  dans la limite de 4 PASS ; au-delà, assiette = 100 %. */
export const CSG_ABATTEMENT = 0.0175;

export interface TrancheBornes {
  t1: number; // part <= 1 PMSS
  t2: number; // part entre 1 et 8 PMSS
  tA: number;
  tB: number; // part entre 1 et 4 PMSS
}

/** Répartit une assiette mensuelle en tranches. */
export function tranches(assiette: number, pmss: number = PMSS): TrancheBornes {
  const t1 = Math.max(0, Math.min(assiette, pmss));
  const t2 = Math.max(0, Math.min(assiette, 8 * pmss) - pmss);
  const tA = t1;
  const tB = Math.max(0, Math.min(assiette, 4 * pmss) - pmss);
  return { t1, t2, tA, tB };
}
