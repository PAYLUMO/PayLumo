import { describe, it, expect } from 'vitest';
import { smicAt } from '@shared/data/params';

describe('smicAt — SMIC 2026 par période', () => {
  it.each([
    ['2026-01-01', 12.02, 1823.03],
    ['2026-05-31', 12.02, 1823.03],
    ['2026-06-01', 12.31, 1867.02],
    ['2026-11-30', 12.31, 1867.02],
    ['2026-12-01', 12.51, 1897.35], // relèvement anticipé, décret n° 2026-1082 du 25 novembre 2026
    ['2026-12-31', 12.51, 1897.35],
  ])('%s → %s €/h, %s € bruts/mois', (date, horaire, mensuel) => {
    const s = smicAt(date);
    expect(s.horaire).toBe(horaire);
    expect(s.mensuel151_67).toBe(mensuel);
  });

  it('le mensuel officiel correspond à l’horaire × 151,6667 h (35 h × 52 / 12)', () => {
    for (const date of ['2026-01-01', '2026-06-01', '2026-12-01']) {
      const s = smicAt(date);
      expect(s.mensuel151_67).toBeCloseTo((s.horaire * 35 * 52) / 12, 2);
    }
  });
});
