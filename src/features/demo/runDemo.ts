/**
 * Démo : analyse le bulletin d'exemple embarqué, en local, sans appel serveur.
 * Réutilise le vrai pipeline (extraction + moteur d'analyse), donc reste
 * toujours cohérent avec le référentiel 2026.
 */

import type { StoredAnalysis } from '@shared/analysis/types';
import { MONTH_NAMES } from '@shared/lib/dates';

export const DEMO_ID = 'demo-exemple';

export async function runDemo(
  name: 'exemple-bulletin' | 'exemple-bulletin-anomalie' = 'exemple-bulletin-anomalie',
): Promise<StoredAnalysis> {
  const res = await fetch(`${import.meta.env.BASE_URL}${name}.pdf`);
  if (!res.ok) throw new Error('exemple introuvable');
  const buf = await res.arrayBuffer();

  const [{ readPdfText }, { extractPayslip }, { analyzePayslip }] = await Promise.all([
    import('@/features/parsing/pdf'),
    import('@shared/parsing/extract'),
    import('@shared/analysis/engine'),
  ]);

  const doc = await readPdfText(buf);
  const payslip = extractPayslip(doc);
  const result = analyzePayslip(payslip);

  const { month, year } = payslip.period.value;
  const periode = month && year ? `${MONTH_NAMES[month - 1]} ${year}` : 'exemple';

  return {
    id: name === 'exemple-bulletin' ? `${DEMO_ID}-sain` : DEMO_ID,
    createdAt: Date.now(),
    fileName: 'exemple-bulletin.pdf',
    label: `Exemple · ${periode}${payslip.employer.name ? ` · ${payslip.employer.name}` : ''}`,
    reader: 'local',
    payslip,
    result,
  };
}
