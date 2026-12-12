/**
 * Précisions données par le client avant l'analyse (facultatives) : effectif de
 * l'entreprise et régime Alsace-Moselle. Quand elles sont renseignées, elles
 * l'emportent sur ce que l'IA déduit du bulletin ; sinon rien ne change.
 */

import type { Payslip, SocialRegime } from './model.js';

export type EffectifBand = 'lt11' | '11-49' | 'gte50';

export interface Declared {
  effectifBand?: EffectifBand;
  regime?: SocialRegime;
}

const BANDS: readonly string[] = ['lt11', '11-49', 'gte50'];
const REGIMES: readonly string[] = ['general', 'alsace-moselle'];

/** N'accepte que les valeurs prévues ; tout le reste est ignoré. */
export function parseDeclared(effectif: unknown, regime: unknown): Declared {
  const out: Declared = {};
  if (typeof effectif === 'string' && BANDS.includes(effectif)) out.effectifBand = effectif as EffectifBand;
  if (typeof regime === 'string' && REGIMES.includes(regime)) out.regime = regime as SocialRegime;
  return out;
}

/** Reporte les précisions du client sur le bulletin lu (elles priment). */
export function applyDeclared(payslip: Payslip, declared: Declared | undefined): Payslip {
  if (!declared || (!declared.effectifBand && !declared.regime)) return payslip;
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
    employee: declared.regime ? { ...payslip.employee, regime: declared.regime } : payslip.employee,
  };
}
