/**
 * Message prêt à envoyer au service paie, construit sans IA à partir des points
 * relevés. Ton volontairement neutre : on demande une explication, on n'accuse
 * pas et on ne réclame aucune somme (un écart n'est pas forcément une erreur).
 * Aucune donnée d'identité n'est ajoutée.
 */

import { MONTH_NAMES } from '@shared/lib/dates';
import type { StoredAnalysis } from '@shared/analysis/types';

const SOURCE = {
  convention: 'convention collective',
  accord: 'accord d’entreprise',
  autre: 'document joint',
} as const;

export function payrollMessage(analysis: StoredAnalysis): string | null {
  const { payslip, result, documentReview } = analysis;
  const points: string[] = [];

  for (const f of result.findings) {
    if (f.severity === 'info') continue;
    const values = [
      f.expected ? `attendu d’après le calcul : ${f.expected}` : null,
      f.found ? `lu sur le bulletin : ${f.found}` : null,
    ].filter(Boolean);
    points.push(`${f.title}${values.length ? ` (${values.join(' ; ')})` : ''}`);
  }

  for (const o of documentReview?.observations ?? []) {
    if (o.verdict === 'conforme') continue;
    const where = [SOURCE[o.source], o.reference].filter(Boolean).join(', ');
    const line = o.bulletinLine ? ` ; ligne « ${o.bulletinLine} »` : '';
    points.push(`${o.topic}${line}. Texte concerné (${where}) : « ${o.quote} »`);
  }

  if (points.length === 0) return null;

  const { month, year } = payslip.period.value;
  const period = month && year ? ` de ${MONTH_NAMES[month - 1].toLowerCase()} ${year}` : '';
  const plural = points.length > 1;

  return [
    `Objet : question sur mon bulletin de paie${period}`,
    '',
    'Bonjour,',
    '',
    `En relisant mon bulletin de paie${period}, j’ai relevé ${plural ? 'des points' : 'un point'} que je ne m’explique pas :`,
    '',
    ...points.map((p, i) => `${i + 1}. ${p}`),
    '',
    `Pourriez-vous m’expliquer ${plural ? 'ces points' : 'ce point'}, ou m’indiquer s’il y a une correction à prévoir ?`,
    '',
    'Je vous remercie.',
    'Cordialement,',
    '[Votre nom]',
  ].join('\n');
}
