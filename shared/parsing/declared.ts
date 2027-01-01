/**
 * Précisions données par le client avant l'analyse (facultatives) : effectif de
 * l'entreprise et régime Alsace-Moselle. Quand elles sont renseignées, elles
 * l'emportent sur ce que l'IA déduit du bulletin ; sinon rien ne change.
 */

import type { Payslip, SocialRegime } from './model.js';

export type EffectifBand = 'lt11' | '11-49' | 'gte50';

export type Sector = 'prive' | 'public';

export interface Declared {
  sector?: Sector;
  /** enfants à charge d'un agent public (supplément familial). */
  children?: number;
  effectifBand?: EffectifBand;
  regime?: SocialRegime;
}

const BANDS: readonly string[] = ['lt11', '11-49', 'gte50'];
const REGIMES: readonly string[] = ['general', 'alsace-moselle'];

/** N'accepte que les valeurs prévues ; tout le reste est ignoré. */
export function parseDeclared(effectif: unknown, regime: unknown, sector?: unknown, children?: unknown): Declared {
  const out: Declared = {};
  if (sector === 'prive' || sector === 'public') out.sector = sector;
  const n = typeof children === 'string' && children !== '' ? Number(children) : children;
  if (out.sector === 'public' && typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 15) out.children = n;
  if (typeof effectif === 'string' && BANDS.includes(effectif)) out.effectifBand = effectif as EffectifBand;
  if (typeof regime === 'string' && REGIMES.includes(regime)) out.regime = regime as SocialRegime;
  return out;
}

/** Reporte les précisions du client sur le bulletin lu (elles priment). */
export function applyDeclared(payslip: Payslip, declared: Declared | undefined): Payslip {
  if (!declared || (!declared.effectifBand && !declared.regime && !declared.sector)) return payslip;
  return {
    ...payslip,
    declared,
    employer: declared.effectifBand
      ? {
          ...payslip.employer,
          effectifBand: declared.effectifBand,
          effectifTranche: declared.effectifBand === 'gte50' ? 'gte50' : 'lt50',
        }
      : payslip.employer,
    // le nombre d'enfants indiqué par le client prime : une erreur de l'employeur doit ressortir
    employee: {
      ...payslip.employee,
      ...(declared.regime ? { regime: declared.regime } : {}),
      ...(declared.children != null ? { enfantsSft: declared.children } : {}),
    },
  };
}
